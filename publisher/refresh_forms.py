"""Resolve RegFund's reviewed form numbers against every page of the official SEC index."""
import argparse
from collections import defaultdict
from datetime import date
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import Request, urlopen

INDEX = "https://www.sec.gov/submit-filings/forms-index"
AGENT = "RegFund research library (https://regfund.org/support/)"
VEHICLES = {"Mutual Fund", "Closed-End Fund", "BDC"}


class FormsPage(HTMLParser):
    """Read only the numbered rows of the SEC's Forms List table."""
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = None
        self.field = None
        self.link = False
        self.next_page = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "a" and a.get("aria-label") == "Next page":
            self.next_page = a.get("href")
        if tag == "tr":
            self.row = {}
        elif self.row is not None and tag == "td":
            headers = a.get("headers", "")
            self.field = {"view-field-release-number-table-column": "number",
                          "view-field-display-title-table-column": "title",
                          "view-field-date-table-column": "updated"}.get(headers)
        elif self.row is not None and tag == "a" and self.field == "title" and "url" not in self.row:
            self.row["url"] = a.get("href", "")
            self.link = True
        elif self.row is not None and tag == "time" and self.field == "updated":
            self.row["revisionDate"] = a.get("datetime", "")

    def handle_data(self, text):
        if self.row is not None and self.field and (self.field != "title" or self.link):
            self.row[self.field] = self.row.get(self.field, "") + text

    def handle_endtag(self, tag):
        if tag == "a":
            self.link = False
        elif tag == "td":
            self.field = None
        elif tag == "tr":
            if self.row and self.row.get("number", "").strip():
                self.rows.append({k: " ".join(v.split()) for k, v in self.row.items()})
            self.row = None


def official_pdf(url):
    parts = urlsplit(url)
    return (parts.scheme == "https" and parts.netloc.lower() in {"www.sec.gov", "sec.gov"}
            and parts.path.lower().endswith(".pdf") and not parts.fragment)


def check_catalog(forms):
    if not isinstance(forms, list) or not forms:
        raise ValueError("Missing reviewed SEC forms")
    seen = set()
    for form in forms:
        n = form["number"].upper()
        if (not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)*", n) or n in seen
                or form["id"] != "form-" + n.lower() or not form["summary"]
                or not form["title"] or not form["updated"] or not official_pdf(form["url"])
                or form["sourceURL"] != INDEX or not form["vehicles"]
                or not set(form["vehicles"]) <= VEHICLES):
            raise ValueError("Invalid reviewed SEC form: " + n)
        seen.add(n)
    return seen


def fetch_page(n):
    time.sleep(.25)
    url = INDEX + "?page=" + str(n)
    with urlopen(Request(url, headers={"User-Agent": AGENT, "Accept": "text/html"}), timeout=25) as response:
        if (urlsplit(response.geturl()).hostname != "www.sec.gov"
                or response.headers.get_content_type() != "text/html"):
            raise ValueError("Unexpected SEC index response")
        content = response.read(2_000_001)
        if len(content) > 2_000_000:
            raise ValueError("Unexpected SEC index page size")
        return content.decode("utf-8")


def resolve(forms, fetch=fetch_page):
    required = check_catalog(forms)
    options = defaultdict(list)
    for n in range(40):
        page = FormsPage()
        page.feed(fetch(n))
        page.close()
        if not page.rows:
            raise ValueError(f"No SEC form rows on index page {n}")
        for row in page.rows:
            number = row["number"].upper()
            if number not in required:
                continue
            url = urljoin(INDEX, row.get("url", ""))
            # The index also retains superseded versions, including legacy Form 24F-2.
            if "legacy" in (urlsplit(url).path + " " + row.get("title", "")).lower():
                continue
            if not official_pdf(url) or not row.get("title") or not row.get("updated"):
                raise ValueError("Incomplete or non-SEC form entry: " + number)
            date.fromisoformat(row.get("revisionDate", ""))
            options[number].append(dict(row, url=url))
        if not page.next_page:
            break
        target = urlsplit(urljoin(INDEX, page.next_page))
        if (target.scheme != "https" or target.netloc != "www.sec.gov" or target.path != urlsplit(INDEX).path
                or parse_qs(target.query).get("page") != [str(n+1)]):
            raise ValueError("Unexpected SEC pagination")
    else:
        raise ValueError("SEC forms index exceeded page limit")
    missing = sorted(required - options.keys())
    if missing:
        raise ValueError("Official forms missing from SEC index: " + ", ".join(missing))
    updated = []
    for form in forms:
        rows = options[form["number"].upper()]
        # Overlapping dates or multiple active versions require a review, not a guess.
        if len({(row["url"], row["revisionDate"], row["title"]) for row in rows}) != 1:
            raise ValueError("Ambiguous current SEC edition: " + form["number"])
        row = rows[0]
        title = re.sub(r"\s*\(PDF\)\s*$", "", row["title"], flags=re.I)
        updated.append(dict(form, url=row["url"], title=title, updated=row["updated"]))
    return updated


def write_json(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.chmod(f.name, 0o644)
    os.replace(f.name, path)


def refresh(resources, state, offline=False):
    nav_path = resources / "navigation.json"
    nav = json.loads(nav_path.read_bytes())
    baseline = nav["forms"]
    check_catalog(baseline)
    cache = state / "forms.json"
    previous = json.loads(cache.read_bytes()) if cache.exists() else []
    if previous:
        check_catalog(previous)
    # Editorially reviewed summaries and coverage always come from the current baseline.
    prior = {r["id"]: r for r in previous}
    rows = []
    for form in baseline:
        saved = prior.get(form["id"], form)
        rows.append(dict(form, **{k: saved[k] for k in ("title", "url", "updated")}))
    verified = False
    if not offline:
        # All forms resolve successfully before either the published edition or cache is replaced.
        try:
            updated = resolve(rows)
        except (OSError, ValueError) as error:
            warning = f"SEC forms refresh was incomplete. Retained the last verified links; editorial review may be needed. {error}"
            if os.environ.get("GITHUB_ACTIONS") == "true":
                safe = warning.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
                print("::warning title=SEC Forms refresh::" + safe, flush=True)
            else:
                print(warning, file=sys.stderr, flush=True)
        else:
            rows = updated
            write_json(cache, rows)
            verified = True
            print(f"Verified {len(rows)} forms against the live SEC index.", flush=True)
    else:
        print(f"Offline replay of {len(rows)} previously reviewed SEC forms.", flush=True)
    nav["forms"] = rows
    if rows != baseline:
        write_json(nav_path, nav)
    return verified


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resources", type=Path)
    parser.add_argument("state", type=Path)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    try:
        refresh(args.resources, args.state, args.offline)
    except (OSError, ValueError, KeyError) as error:
        print(f"SEC forms refresh failed; retaining the last published directory: {error}", file=sys.stderr)
        raise SystemExit(1)
