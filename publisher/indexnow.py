"""Notify IndexNow only for changes between published RegFund research editions.

Run with the previous and current regfund-data checkout directories. No HTTP
requests without --send. Never use a publisher/source URL as a submission URL.
"""
import argparse
from datetime import datetime, timedelta
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import time
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

HOST = "regfund.org"
BASE = "https://" + HOST
NY = ZoneInfo("America/New_York")
FEEDS = ("rulemaking", "orders", "transactions", "news")
READERS = FEEDS + ("sources", "forms", "regulations", "authorities", "history")
# Keep these selection filters aligned with the website's practice-centers.mjs.
TOPICS = {
    "interval-funds": r"interval funds?|23c-3\b",
    "tender-offer-funds": r"tender offer funds?|issuer tender offers?|13e-4\b|schedule to\b",
    "bdc-co-investment": r"co[- ]?invest(?:ment|ing)",
    "closed-end-fund-share-classes": r"multiple share class(?:es)?|18f-3\b",
    "fund-mergers": r"fund mergers?|17a-8\b|form n-14\b",
    "rule-18f-4": r"18f-4\b|derivatives risk management|use of derivatives by registered",
    "rule-2a-5": r"2a-5\b|31a-4\b|fair value determinations?|fund valuation",
    "sec-filing-requirements": r"EDGAR filer manual|form (?:N-(?:1A|2|14|PORT|CEN|CSR|PX|MFP|RN|23c-3)|10-[KQ]|8-K)\b",
}
GRANTS = {"bdc-co-investment": ("Co-investment", "BDC"),
          "closed-end-fund-share-classes": ("Multiple share classes", "CEF")}


def fields(row, names):
    return tuple(row.get(key) for key in names.split())


def topic_items(rows, slug):
    result = []
    def select(items, limit=None, grants=False):
        for r in sorted(items, key=lambda row: row.get("date", ""), reverse=True)[:limit]:
            result.append(fields(r, "id title date stage kind citation") + (r.get("links") if grants else None,))
    def matches(row):
        return re.search(TOPICS[slug], " ".join(row.get(k) or "" for k in ("title", "formalTitle", "summary")), re.I)
    if slug in GRANTS:
        kind, vehicle = GRANTS[slug]
        select((r for r in rows["orders"] if r["kind"] == kind and vehicle in r["vehicles"]
                and any(re.match(r"final order\b", link["title"], re.I) and
                        re.match(r"https://(?:www\.)?sec\.gov/", link["url"])
                        for link in r["links"])), grants=True)
    elif slug == "fund-mergers":
        select(rows["transactions"], 10)
    select((r for r in rows["rulemaking"] if matches(r)), 5)
    if slug not in GRANTS:
        select((r for r in rows["news"] if matches(r) and
                not re.fullmatch("(proposed|final) rule", r["kind"], re.I)), 4)
    return result


def weekly_items(rows, today):
    first = (today - timedelta(days=6)).isoformat()
    seen = set()
    for section in FEEDS + ("sources",):
        for r in rows[section]:
            if section == "rulemaking":
                for date in r.get("milestones", []):
                    if date["date"] >= today.isoformat():
                        yield r["id"], r["title"], date
            if not first <= r.get("date", "") <= today.isoformat():
                continue
            if section == "sources" and not re.search("guidance|interpret|faq|staff|compliance guide|no.action", r["kind"], re.I):
                continue
            keys = {r["url"].split("#")[0], (r["date"], (r.get("formalTitle") or r["title"]).strip().lower())}
            if seen & keys:
                continue
            seen.update(keys)
            seen.update(link["url"].split("#")[0] for link in r.get("links", []))
            yield fields(r, "id title date url kind summary citation")


def canonical_rows(section, rows):
    # The website redirects fund and filing detail routes to the SEC. Its
    # sitemaps drop reserved provisions, thin sources and duplicate originals.
    if section == "sources":
        chosen = {}
        for r in rows:
            weight = (8 * bool(r.get("detail")) + 4 * bool(r.get("summary")) +
                      2 * bool(r.get("citation") or re.search(r"(IC|IA|33|34)-\d", r["kind"])) + bool(r.get("date")))
            key = r["title"].strip(), r["url"]
            if key not in chosen or (-weight, r["id"]) < chosen[key][:2]:
                chosen[key] = (-weight, r["id"], r)
        rows = [r for _, _, r in chosen.values() if r.get("detail") or r.get("summary")]
    return {r["id"]: r for r in rows if not re.search(r"(?:\[reserved\]|^reserved)\.?$", r["title"].strip(), re.I)}


@lru_cache(maxsize=12)
def shard(root, ref, group):
    if not re.fullmatch(r"\./data/" + group + r"/[a-z0-9-]+-[0-9a-f]{20}\.json", ref):
        raise ValueError("Invalid publication shard")
    return json.loads((root / ref).read_bytes())


def load(root, catalog, section, today):
    entry = catalog["sections"].get(section)
    if not entry:
        return []
    rows = shard(root, entry["path"], "sections")
    if len(rows) != entry["count"] or any(r["section"] != section for r in rows):
        raise ValueError("Invalid published section")
    return [r for r in rows if not r.get("expires") or r["expires"] > today.isoformat()]


def reader_changed(old, new, before, after):
    if not before or not after:
        return True
    if before == after:
        return False
    # A change to one record can move dozens of other records to a new shard.
    def content(root, row):
        detail = shard(root, row["detail"], "reader")[row["id"]] if row.get("detail") else None
        return {**row, "detail": detail}
    return content(old, before) != content(new, after)


def changed_paths(old, new, since, today):
    previous, current = (json.loads((root / "data/catalog.json").read_bytes()) for root in (old, new))
    paths = set()
    a, b = {}, {}
    for section in READERS + ("funds", "filings"):
        if section not in FEEDS + ("sources",) and previous["sections"].get(section) == current["sections"].get(section):
            continue
        a[section] = load(old, previous, section, since)
        b[section] = load(new, current, section, today)
        if a[section] == b[section]:
            continue
        if section not in READERS:
            continue
        before, after = (canonical_rows(section, edition[section]) for edition in (a, b))
        for key in before.keys() | after.keys():
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.,(): —-]*", key):
                continue
            encoded = quote(key, safe="()")
            if len(encoded) <= 768 and reader_changed(old, new, before.get(key), after.get(key)):
                paths.add(f"/read/{section}/{encoded}/")
    for edition in (a, b):
        edition["proposals"] = [r for r in edition["rulemaking"] if r.get("stage") == "Proposed"]
        edition["activity"] = sorted((r for s in ("news", "rulemaking", "orders", "transactions") for r in edition[s]),
                                     key=lambda row: row["date"], reverse=True)
    def listing(rows):
        return [fields(r, "id title url date kind summary formalTitle citation authority vehicles category netAssets") for r in rows]
    for section in a:
        if listing(a[section]) != listing(b[section]):
            paths.add("/" + section + "/")
    for slug in TOPICS:
        if topic_items(a, slug) != topic_items(b, slug):
            paths.add("/topics/" + slug + "/")
    if list(weekly_items(a, since)) != list(weekly_items(b, today)):
        paths.add("/this-week/")
    def coverage(catalog):
        return (catalog.get("libraryEdition", {}).get("retrieved"), catalog.get("amendmentEdition", {}).get("through"),
                fields(catalog.get("fundEdition", {}), "cutoff candidates"), catalog.get("counts", {}).get("funds"))
    if coverage(previous) != coverage(current):
        paths.add("/about/")
    return sorted(paths), current["revision"]


def send(paths, revision, key):
    if not paths:
        return
    if not re.fullmatch("[a-zA-Z0-9-]{8,128}", key):
        raise ValueError("Missing or invalid REGFUND_INDEXNOW_KEY")
    # Wait for the raw delivery cache to propagate. Never publish credentials,
    # inventory, searches or private reader state to a remote endpoint.
    for attempt in range(13):
        try:
            with urlopen(BASE + "/data/catalog.json", timeout=10) as response:
                if json.load(response)["revision"] == revision:
                    break
        except (URLError, TimeoutError, ValueError):
            pass
        if attempt < 12:
            time.sleep(30)
    else:
        raise RuntimeError("Public catalog did not reach the new revision")
    with urlopen(f"{BASE}/{key}.txt", timeout=10) as response:
        if response.read(256).decode().strip() != key:
            raise ValueError("Missing IndexNow verification file")
    for start in range(0, len(paths), 10000):
        batch = [BASE + path for path in paths[start:start + 10000]]
        data = json.dumps({"host": HOST, "key": key, "urlList": batch}).encode()
        req = Request("https://api.indexnow.org/indexnow", data=data,
                      headers={"Content-Type": "application/json; charset=utf-8"})
        with urlopen(req, timeout=20) as response:
            if response.status not in (200, 202):
                raise RuntimeError("Unexpected IndexNow status")
            note = "key validation pending" if response.status == 202 else "received"
            print(f"IndexNow HTTP {response.status}, {len(batch)} URLs, {note}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("current", type=Path)
    parser.add_argument("--since", type=datetime.fromisoformat, help="Previous publication timestamp")
    parser.add_argument("--send", action="store_true")
    args = parser.parse_args()
    now = datetime.now(NY)
    paths, revision = changed_paths(args.previous, args.current, (args.since or now).astimezone(NY).date(), now.date())
    print(f"{len(paths)} changed public URLs for edition {revision}")
    if args.send:
        try:
            send(paths, revision, os.environ.get("REGFUND_INDEXNOW_KEY", ""))
        except (OSError, ValueError, RuntimeError) as exc:
            # No immediate retries on throttling. Sitemaps remain available.
            print(f"::warning::IndexNow unavailable ({getattr(exc, 'code', type(exc).__name__)}). Publication is unaffected.")
            raise SystemExit(1)
    else:
        for path in paths:
            print(BASE + path)
