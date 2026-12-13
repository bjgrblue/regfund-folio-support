"""Pair the original news title with a separate headline, summary and filing context."""
from html import unescape
from http.client import HTTPException
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

import notice_source


REVIEWED = json.loads(Path(__file__).with_suffix(".json").read_bytes())
CACHE = "news-briefs.json"


def document_number(url):
    parts = urlsplit(url)
    if parts.scheme == "https" and parts.netloc == "www.federalregister.gov":
        match = re.match(r"^/documents/\d{4}/\d\d/\d\d/([0-9]{4}-[0-9]{4,6})(?:/|$)", parts.path)
        if match:
            return match[1]
    return None


def subject(row, category=""):
    """Keep 'Notice' as the document filter while identifying the type of notice."""
    title = row["title"]
    if row["kind"] != "Notice":
        return row["kind"]
    if title.startswith("Agency Information Collection Activities;"):
        if "Submission for OMB Review" in title:
            return "Notice · OMB review"
        if "Comment Request" in title:
            return "Notice · Request for comment"
        return "Notice · Information collection"
    if title.startswith("Self-Regulatory Organizations;"):
        return "Notice · Self-regulatory organization"
    if category and category != "Notice of application":
        return "Notice · " + category
    return category or "Notice"


def news_heading(row, category, brief):
    if brief.get("headline"):
        return brief["headline"]
    title = row["title"]
    # Preserve the complete formal title even for long procedural headings.
    if title.startswith("Agency Information Collection Activities;") and "Extension:" in title:
        rule = title.split("Extension:", 1)[1].strip()
        if rule and len(rule) <= 85:
            return rule + " paperwork renewal"
    if title.startswith("Self-Regulatory Organizations;"):
        parts = title.split(";")
        if len(parts) >= 3 and parts[1].strip() and parts[2].strip():
            return parts[1].strip() + " · " + parts[2].strip()
    if category == "Notice of application" and row.get("summary"):
        if re.search(r"\bco-invest\b", row["summary"], re.I) and re.search(r"\baffiliated\b", row["summary"], re.I):
            return re.sub(r",? et al\.?$", "", title, flags=re.I) + " · Affiliated co-investments"
    return title


def press_summary(url):
    # Truncated SEC RSS teasers sometimes omit the first complete sentence.
    if not re.fullmatch(r"https://www\.sec\.gov/newsroom/press-releases/[A-Za-z0-9_-]+/?", url):
        return None
    try:
        html = notice_source._read(url)
    except (OSError, ValueError, HTTPException):
        return None
    main = re.search(r"<main\b[^>]*>(.*?)</main>", html, re.I | re.S)
    if main:
        for p in re.findall(r"<p\b[^>]*>(.*?)</p>", main[1], re.I | re.S):
            text = " ".join(unescape(re.sub(r"<[^>]+>", "", p)).split()).split(" — ")[-1]
            if re.match(r"(?:The )?(?:U\.S\. )?(?:Securities and Exchange Commission|SEC)\b", text):
                summary = notice_source._sentence(text)
                if summary:
                    return {"summary": summary}
    return None


def enrich(edition, cached, offline=False):
    """Cache only successful extractions. Recheck unresolved items on later refreshes."""
    keep = {}
    missing = 0
    for row in edition["items"]:
        url, title, day = row["url"], row["title"], row["day"]
        number = document_number(url)
        brief = REVIEWED.get(number or url, {})
        summary = (brief.get("summary") or row.get("summary") or "").strip()
        if not summary or summary.rstrip(".").casefold() == title.rstrip(".").casefold():
            prior = cached.get(url, {})
            found = None
            if prior.get("title") == title and prior.get("day") == day:
                found = prior.get("brief")
            if not found and not offline:
                found = notice_source.fetch_brief(number, day) if number else press_summary(url)
            if found and found.get("summary") and found["summary"] != title:
                keep[url] = {"title": title, "day": day, "brief": found}
                brief = {**found, **brief}
                summary = found["summary"]
            else:
                missing += 1
                summary = ""
                print(f"News summary pending for {number or url}")
        if summary:
            row["summary"] = summary
        else:
            row.pop("summary", None)
        if "vehicles" in brief:
            row["vehicles"] = brief["vehicles"]
        category = subject(row, brief.get("category", ""))
        row["newsType"] = category
        row["headline"] = news_heading(row, category, brief)
        row["newsLabels"] = brief.get("labels", {})
        row["newsLinks"] = brief.get("links", [])
    print(f"News summaries: {len(edition['items']) - missing} of {len(edition['items'])} available.")
    return keep


def refresh(merged, live, offline=False):
    path = merged / "news.json"
    edition = json.loads(path.read_bytes())
    cache = live / CACHE
    previous = json.loads(cache.read_bytes()) if cache.is_file() else {}
    saved = enrich(edition, previous, offline)
    cache.write_text(json.dumps(saved, sort_keys=True, ensure_ascii=False) + "\n")
    path.write_text(json.dumps(edition, sort_keys=True, ensure_ascii=False, separators=(",", ":")) + "\n")
