#!/usr/bin/env python3
"""Publish the web catalog from one snapshot of the native RegFund Resources directory."""
import argparse
from collections import defaultdict
from datetime import date, datetime
import hashlib
from html import escape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import unicodedata
from urllib.parse import urlencode, urlsplit
from zoneinfo import ZoneInfo
import zlib


SECTIONS = ("authorities", "regulations", "sources", "rulemaking", "news", "history", "funds", "orders", "transactions", "filings", "forms")
VEHICLES = {"broad": "All funds", "closed": "Registered closed-end funds", "bdc": "BDCs", "open": "Open-end funds",
            "etf": "ETFs", "interval": "Interval funds", "tender": "Tender offer funds", "mutual": "Open-end mutual funds"}
READER_TAGS = frozenset("div span b i strong em td tr a sup th details summary br small table sub p thead tbody tfoot ol ul li".split())
SHARD_BYTES = 260_000


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def digest(value):
    return hashlib.sha256(value).hexdigest()[:20]


def public_url(url):
    if not isinstance(url, str) or not url or any(ord(c) < 32 for c in url):
        return ""
    try:
        parsed = urlsplit(url)
        hostname = parsed.hostname
        # Browsers treat backslashes as URL separators. Keep the same destination
        # when Python validates the URL and the browser later follows it.
        valid = (parsed.scheme in ("https", "http") and hostname and not parsed.username
                 and not parsed.password and not re.search(r"[\s\\]", parsed.netloc)
                 and parsed.port != 0)
    except ValueError:
        return ""
    return url if valid else ""


def tokens(s):
    s = unicodedata.normalize("NFKD", s).lower()
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.findall(r"[^\W_]+", s)


def term_bucket(term):
    # Same calculation runs in catalog-search.js. Ordinals use Unicode code points.
    chars = list(term[:2])
    return str((ord(chars[0]) * 31 + (ord(chars[1]) if len(chars) > 1 else 0)) % 127)


def link(title, url):
    if not public_url(url):
        raise ValueError(f"Invalid publisher link for {title!r}: {url!r}")
    return {"title": title, "url": url}


def labels(**items):
    return [{"label": key, "value": str(value)} for key, value in items.items() if value is not None and value != ""]


class ReaderHTML(HTMLParser):
    """Allow the static markup used in the bundled legal reader, filtering publisher links."""
    def __init__(self, record_id):
        super().__init__(convert_charrefs=True)
        self.record_id = record_id
        self.output = []
        self.blocked = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "iframe", "object"):
            self.blocked += 1
        if self.blocked or tag not in READER_TAGS:
            return
        keep = []
        for key, value in attrs:
            if value is None:
                continue
            if tag == "a" and key == "href":
                if not public_url(value):
                    raise ValueError(f"{self.record_id}: invalid inline publisher URL: {value!r}")
                keep.append(("href", value))
            elif tag == "a" and key == "title":
                keep.append(("title", value))
            elif key == "id" and re.fullmatch(r"[A-Za-z][\w-]{0,99}", value):
                keep.append(("id", value))
            elif tag in ("th", "td") and key in ("rowspan", "colspan") and re.fullmatch(r"[1-9]\d?", value):
                keep.append((key, value))
        self.output.append("<" + tag + "".join(f' {k}="{escape(v, quote=True)}"' for k, v in keep) + ">")

    def handle_endtag(self, tag):
        if self.blocked:
            if tag in ("script", "style", "iframe", "object"):
                self.blocked -= 1
        elif tag in READER_TAGS and tag != "br":
            self.output.append(f"</{tag}>")

    def handle_data(self, value):
        if not self.blocked:
            self.output.append(escape(value, quote=False))


def release_dates(text, stage, page, issued):
    """Use only an explicit calendar date in the official release's DATES field."""
    if not re.fullmatch(r"https://www\.sec\.gov/rules-regulations/[a-zA-Z0-9/-]+", page):
        return []
    front = " ".join(text[:12000].replace("\0", " ").split())
    match = re.search(r"\bDATES: (.{1,1300}?)(?= (?:ADDRESSES|FOR FURTHER INFORMATION CONTACT|SUPPLEMENTARY INFORMATION):)", front)
    if not match:
        return []
    field = match[1]
    # Leave ranges, placeholders, exceptions and staggered schedules to the reader.
    if re.search(r"\[|\b(?:except|unless|earlier|later|whichever|different|extended)\b", field, re.I):
        return []
    rules = {
        "Proposed": ("comments", r"Comments (?:should|must) be (?:submitted|received) (?:on or before|by) "),
        "Adopted": ("effective", r"(?:Effective date: |This rule is effective (?:on )?|are effective |Effective )")
    }
    if stage not in rules:
        return []
    kind, prefix = rules[stage]
    dates = re.findall(r"\b" + prefix + r"([A-Z][a-z]+ [0-9]{1,2}, 20[0-9]{2})\.(?= |$)", field)
    if len(dates) != 1 or (stage == "Adopted" and re.search(r"compliance date", field, re.I)):
        return []
    try:
        day = datetime.strptime(dates[0], "%B %d, %Y").date()
    except ValueError:
        return []
    if day < issued:
        return []
    return [{"kind": kind, "date": day.isoformat(), "url": page}]


class Catalog:
    def __init__(self, resources, output, as_of):
        self.resources = resources
        self.output = output
        self.as_of = as_of
        self.sections = {name: [] for name in SECTIONS}
        self.records = []
        self.record_ids = set()
        self.readers = {}
        self.reader_sizes = {}
        self.postings = defaultdict(list)
        self.metadata = {}

    def read(self, name):
        return json.loads((self.resources / (name + ".json")).read_bytes())

    def write(self, stem, obj, manifest=False):
        content = encoded(obj)
        name = "catalog.json" if manifest else f"{stem}-{digest(content)}.json"
        path = self.output / name
        if manifest or not path.is_file():
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
                temp.write(content)
                temp_name = temp.name
            os.chmod(temp_name, 0o644)
            os.replace(temp_name, path)
        return "./data/" + name

    def record(self, section, id, title, kind, url, summary="", **metadata):
        if id in self.record_ids or not public_url(url):
            raise ValueError(f"Duplicate id or invalid URL in {section}: {id} {url}")
        record = {"id": id, "title": title, "section": section, "kind": kind, "summary": summary,
                  "url": url, "date": "", "citation": "", "collection": "", "authority": "",
                  "vehicles": [], "tags": [], "labels": [], "links": [], **metadata}
        index = len(self.records)
        self.record_ids.add(id)
        self.records.append(record)
        self.sections[section].append(record)
        return index, record

    def add_body(self, index, terms):
        for term in set(terms):
            if term and len(term) <= 128:
                self.postings[term].append(index)

    def add_detail(self, record, detail):
        section = record["section"]
        readers = self.readers.setdefault(section, {})
        size = len(encoded(detail))
        if readers and self.reader_sizes.get(section, 0) + size > SHARD_BYTES:
            self.flush(section)
            readers = self.readers[section]
        readers[record["id"]] = (record, detail)
        self.reader_sizes[section] = self.reader_sizes.get(section, 0) + size

    def flush(self, section):
        pending = self.readers[section]
        path = self.write("reader/" + section, {k: detail for k, (_, detail) in pending.items()})
        for record, _ in pending.values():
            record["detail"] = path
        self.readers[section] = {}
        self.reader_sizes[section] = 0

    def db(self, name):
        conn = sqlite3.connect((self.resources / (name + ".sqlite")).resolve().as_uri() + "?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    @staticmethod
    def unpack(row):
        unpacked = zlib.decompress(row["body"], -15)
        if len(unpacked) != row["length"]:
            raise ValueError("Source archive length mismatch")
        return unpacked.decode("utf-8")

    def library(self):
        edition = self.read("edition")
        groups = self.read("ruleStatutes")
        self.metadata["ruleStatutes"] = groups
        parts = defaultdict(list)
        selected = defaultdict(list)
        for group in groups:
            for part in group["parts"] + group["sharedParts"]:
                parts["17 CFR · Part " + part["number"]].append(group["title"])
            for rule in group["selectedRules"]:
                selected["cfr-" + rule.lower()].append(group["title"])
        self.metadata["libraryEdition"] = {k: edition[k] for k in ("retrieved", "collections", "collectionAuthorities", "anchors", "historyLinks")}
        with self.db("library") as db:
            for row in db.execute("SELECT d.*, search.body FROM documents d JOIN search ON search.rowid=d.rowid ORDER BY d.rowid"):
                group = "regulations" if row["kind"] == "Regulation" else "authorities"
                idx, rec = self.record(group, row["key"], row["title"], row["kind"], row["url"],
                                       citation=row["citation"], authority=row["authority_name"], collection=row["collection"],
                                       tags=[row["alias"]] if row["alias"] else [])
                if group == "regulations":
                    rec["statutes"] = list(dict.fromkeys(parts[row["collection"]] + selected[row["key"].lower()] + [rec["authority"]]))
                self.add_body(idx, tokens(row["body"]))
                parser = ReaderHTML(row["key"])
                parser.feed(row["html"])
                parser.close()
                references = [link(a["kind"] + " · " + a["title"], a["url"]) for a in json.loads(row["links"])]
                self.add_detail(rec, {"html": "".join(parser.output), "links": references, "labels": labels(Edition=row["edition"])})
            if len(self.records) != edition["count"]:
                raise ValueError("The library count does not match edition.json")

    def sources(self):
        indexes = {}
        with self.db("sources") as db:
            for row in db.execute("SELECT s.*,d.length,d.body FROM sources s LEFT JOIN documents d ON d.url=s.url ORDER BY s.id"):
                idx, rec = self.record("sources", "sources:" + digest(row["url"].encode()), row["title"],
                                       row["kind"], row["read_url"] or row["url"], date=row["date"],
                                       links=[link("Publisher’s original", row["url"])])
                indexes[row["id"]] = idx
                if row["body"]:
                    self.add_detail(rec, {"text": self.unpack(row), "links": rec["links"]})
            # The native app holds compact word/document pairs for over 500 sources whose full text stays at the publisher.
            db.execute("CREATE VIRTUAL TABLE temp.terms USING fts5vocab('main','source_words','instance')")
            for word, doc in db.execute("SELECT term,doc FROM temp.terms"):
                if word and len(word) <= 128:
                    self.postings[word].append(indexes[doc])

    def rulemaking(self):
        vehicles = self.read("proposalVehicles")
        self.metadata["proposalVehicles"] = vehicles
        suggestions_file = self.resources / "proposalSuggestions.json"
        suggestions = json.loads(suggestions_file.read_bytes()) if suggestions_file.is_file() else {}
        self.metadata["proposalSuggestions"] = suggestions
        with self.db("rulearchive") as db:
            archives = {row["url"]: self.unpack(row) for row in db.execute("SELECT * FROM documents")}
        for r in sorted(self.read("rulemaking"), key=lambda item: item["issued"], reverse=True):
            issued = date.fromisoformat(r["issued"])
            try:
                expiry = issued.replace(year=issued.year + 1)
            except ValueError:
                expiry = issued.replace(year=issued.year + 1, day=28)
            if not issued <= self.as_of < expiry:
                continue
            reasons = vehicles.get(r["id"], suggestions.get(r["id"], {}))
            refs = []
            texts = []
            for doc in r["documents"]:
                refs.append(link(doc["role"], doc["url"]))
                if doc.get("alternate") and doc["alternate"] != doc["url"]:
                    refs.append(link(doc["role"] + " · alternate text", doc["alternate"]))
                text = archives.get(doc["url"]) or archives.get(doc.get("alternate"))
                if text:
                    texts.append(doc["role"] + "\n\n" + text)
            idx, rec = self.record("rulemaking", "rulemaking:" + r["id"], r["title"], r["stage"], r["page"],
                                   r["summary"], date=r["issued"], stage=r["stage"], citation=r["id"], expires=expiry.isoformat(),
                                   suggested=bool(reasons) and r["id"] not in vehicles,
                                   vehicles=[VEHICLES.get(k, k) for k in reasons], tags=r["numbers"],
                                   links=refs, source="SEC", labels=labels(**{"Release numbers": ", ".join(r["numbers"])}))
            for text in texts:
                if text.startswith("Release\n\n"):
                    dates = release_dates(text, r["stage"], r["page"], issued)
                    if dates:
                        rec["milestones"] = dates
                    break
            if texts or reasons:
                body = "\n\n".join(texts)
                self.add_body(idx, tokens(body))
                self.add_detail(rec, {"text": body, "labels": rec["labels"] + labels(**{VEHICLES.get(k,k):v for k,v in reasons.items()}), "links": refs})

    def news(self):
        edition = self.read("news")
        self.metadata["newsChecked"] = edition.get("checked")
        self.metadata["newsFailed"] = edition.get("failed", [])
        for r in sorted(edition["items"], key=lambda item: item["day"], reverse=True):
            summary = r.get("summary") or ""
            self.record("news", "news:" + digest(r["url"].encode()), r.get("headline") or r["title"], r["kind"], r["url"],
                        summary, date=r["day"], formalTitle=r["title"], vehicles=[VEHICLES.get(k,k) for k in r.get("vehicles",[])],
                        source=r["source"], listedVehicles=[VEHICLES.get(k,k) for k in r.get("listedVehicles",[])],
                        listedReason=r.get("listedReason",""), newsType=r.get("newsType", r["kind"]),
                        labels=labels(Publisher=r["source"], **r.get("newsLabels", {})),
                        links=[link(x["title"], x["url"]) for x in r.get("newsLinks", [])])

    def amendments(self):
        a = self.read("amendments")
        self.metadata["amendmentEdition"] = {k:v for k,v in a.items() if k != "records"}
        for r in sorted(a["records"], key=lambda rec: rec["date"], reverse=True):
            refs = [link(title, r[k]) for k,title in (("source","Enacted law"),("history","Congressional history"),("report","Committee report")) if r.get(k)]
            changes = r["changes"]
            acts = [a["acts"][k] for k in changes]
            text = "\n\n".join(f'{a["acts"][k]}\n{v["summary"]}' + ("\n" + v["note"] if v.get("note") else "") +
                              ("\n" + ", ".join(v["sections"]) if v.get("sections") else "") for k,v in changes.items())
            idx, rec = self.record("history", "history:" + r["id"], r["title"], "Enacted law", r["source"],
                                   next((v["summary"] for v in changes.values()), ""), date=r["date"], year=int(r["date"][:4]),
                                   citation="Public Law " + r["id"], tags=acts, links=refs, labels=labels(Congress=r["congress"], Bill=r["bill"]))
            self.add_body(idx, tokens(text))
            self.add_detail(rec, {"text": text, "links": refs, "labels": rec["labels"], "changes": changes})

    def funds(self):
        directory = self.read("topFunds")
        self.metadata["fundEdition"] = {k:v for k,v in directory.items() if k != "funds"}
        for f in sorted(directory["funds"],key=lambda f:f["rank"]):
            series, cik, accession = f["series"], f["cik"], f["accession"]
            if series:
                filings = "https://www.sec.gov/cgi-bin/browse-edgar?" + urlencode({"CIK":series,"action":"getcompany"})
            else:
                filings = "https://www.sec.gov/edgar/browse/?" + urlencode({"CIK":cik})
            source = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession.replace("-","")}/{accession}-index.htm'
            self.record("funds", "funds:" + (series or cik), f["name"], f["vehicle"], filings,
                        date=f["date"], tags=[*f["tickers"],cik,series], vehicles=[f["vehicle"]], **{k:f[k] for k in ("rank","vehicleRank","netAssets","category","vehicle","tickers","form","filed","accession","cik","series")},
                        links=[link("EDGAR filings", filings),link("Source filing · "+f["form"],source)],
                        labels=labels(**{"Net assets (USD)":f'${f["netAssets"]:,}',"Vehicle rank":f["vehicleRank"],"Asset category":f["category"],"Report date":f["date"],"Ticker symbols":", ".join(f["tickers"]),"CIK":cik,"Series":series}))

    def orders_transactions(self):
        for o in sorted(self.read("exemptive-orders"),key=lambda r:r["issued"], reverse=True):
            order = next((d for d in reversed(o["documents"]) if d["kind"].lower() in {"final order","order"}),None)
            if not order:
                raise ValueError("Exemptive matter has no final order: " + o["file"])
            links = [link(d["kind"]+" · "+d["reference"]+" · "+d["date"], d["url"]) for d in o["documents"]]
            self.record("orders","orders:"+o["file"],o["title"],o["topic"],order["url"],o["summary"],
                        date=o["issued"], citation=o["file"], vehicles=o["vehicles"], tags=[o["topic"]],
                        labels=labels(Applicants=o["applicants"], **{"Application file":o["file"]}), links=links)
        for t in sorted(self.read("recentTransactions"),key=lambda r:r["date"], reverse=True):
            refs = [link(doc["title"],doc["url"]) for doc in t["links"]]
            self.record("transactions","transactions:"+t["id"],t["title"],t["stage"],refs[0]["url"],t["summary"],
                        date=t["date"], vehicles=[t["vehicle"]], source=t["source"], stage=t["stage"],links=refs,labels=labels(Source=t["source"]))

    def filing_searches(self):
        for item in self.read("filingSearches"):
            source = item["url"]
            self.record("filings", "filings:" + digest(source.encode()), item["title"], "EDGAR", source,
                        item["detail"], source="SEC", links=[link("Open SEC search",source)])

    def forms(self, forms):
        for form in forms:
            idx, _ = self.record(
                "forms", form["id"], "Form " + form["number"], "SEC form", form["url"], form["summary"],
                formalTitle=form["title"], formNumber=form["number"], formUpdated=form["updated"],
                vehicles=form["vehicles"], source="SEC", links=[link("SEC Forms Index", form["sourceURL"])],
            )
            self.add_body(idx, tokens(" ".join([form["number"], form["title"], form["summary"], *form["vehicles"]])))

    def export(self):
        self.library()
        self.sources()
        self.rulemaking()
        self.news()
        self.amendments()
        self.funds()
        self.orders_transactions()
        self.filing_searches()
        navigation = self.read("navigation")
        self.forms(navigation["forms"])
        for section,pending in self.readers.items():
            if pending:
                self.flush(section)
        sections = {name: {"count": len(values), "path":self.write("sections/"+name,values)} for name,values in self.sections.items()}
        buckets = defaultdict(dict)
        for term, indices in self.postings.items():
            ordered = sorted(set(indices))
            # Delta coding reduces the size of common words without excluding them.
            buckets[term_bucket(term)][term] = [n - prev for n,prev in zip(ordered, [-1, *ordered])]
        bucket_urls = {key:self.write("terms/"+key, dict(sorted(values.items()))) for key,values in sorted(buckets.items())}
        index_path = self.write("search/records", self.records)
        counts = {key:len(records) for key,records in self.sections.items()}
        counts["library"] = counts["authorities"] + counts["regulations"]
        dates = [self.metadata["libraryEdition"]["retrieved"],self.metadata["amendmentEdition"]["through"],self.metadata["fundEdition"]["cutoff"]]
        dates.extend(r["date"] for group in ("news","rulemaking","orders","transactions") for r in self.sections[group] if r["date"])
        manifest = {"schema":1,"updated":max(dates),"counts":counts, "sections":sections,
                    "search":{"index":index_path,"terms":self.write("search/terms",bucket_urls)},
                    "navigation":navigation["sections"],"excerpts":self.read("excerpts"), "highlights":{k:self.sections[k][:4] for k in ("news","rulemaking","orders","transactions")},
                    **self.metadata}
        manifest["revision"] = digest(encoded(manifest))
        self.write("catalog",manifest,manifest=True)
        print(f'Published {len(self.records):,} records, {counts["library"]:,} legal provisions, {len(self.postings):,} full-text terms. Revision {manifest["revision"]}.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resources", required=True, type=Path, help="The native app's complete Resources snapshot")
    parser.add_argument("--output", required=True, type=Path, help="The website data directory")
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(ZoneInfo("America/New_York")).date(),
                        help="Reference date for the rolling 12-month SEC release window (YYYY-MM-DD)")
    args=parser.parse_args()
    Catalog(args.resources,args.output,args.as_of).export()


if __name__ == "__main__":
    main()
