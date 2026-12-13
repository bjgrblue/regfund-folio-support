"""Recover missing SEC news abstracts from single-document Federal Register text."""
from datetime import date
from html import unescape
from http.client import HTTPException
import json
import re
from urllib.request import Request, urlopen


def _read(url):
    request = Request(url, headers={"User-Agent": "RegFund research library (https://regfund.org/support/)"})
    with urlopen(request, timeout=6) as response:
        # Only the opening sections are used, even for long releases.
        return response.read(256 * 1024).decode("utf-8", errors="replace")


def fetch_brief(document_number, publication_date=None):
    """Use the feed date when available. Leave unsupported or unavailable items for retry."""
    if not isinstance(document_number, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{4,6}", document_number):
        return None
    root = "https://www.federalregister.gov"
    if publication_date is None:
        try:
            metadata = json.loads(_read(f"{root}/api/v1/documents/{document_number}.json"))
            if not isinstance(metadata, dict) or metadata.get("document_number") != document_number:
                return None
            publication_date = metadata.get("publication_date")
        except (OSError, HTTPException, ValueError):
            return None
    try:
        day = date.fromisoformat(publication_date).isoformat()
    except (TypeError, ValueError):
        return None
    # The Register often publishes this text before the corresponding GovInfo page.
    for url in (f"{root}/documents/full_text/text/{day.replace('-', '/')}/{document_number}.txt",
                f"https://www.govinfo.gov/content/pkg/FR-{day}/html/{document_number}.htm"):
        try:
            brief = extract_brief(_read(url), document_number)
        except (OSError, HTTPException, ValueError):
            continue
        if brief:
            return brief
    return None


def _sentence(text, limit=390):
    """Keep a complete sentence, avoiding citations, abbreviations and incomplete teasers."""
    for end in re.finditer(r'\.[”"]?(?=\s+(?:[A-Z]|[a-z]\.|-{4,})|$)', text[:limit + 10]):
        sentence = text[:end.end()]
        if re.search(r'\b(?:[A-Z]|Inc|No|Co|Ltd|Corp|Sec|et al|seq)\.$', sentence):
            continue
        if (not 40 <= len(sentence) <= limit or sentence.count("(") != sentence.count(")")
                or re.search(r"----|\.{2}|https?://|@|<|>|\ufffd|Exhibit 5|available (?:at|on)", sentence)):
            return None
        return sentence
    return None


def _collection(text):
    match = re.search(r"Agency Information Collection Activities; (Submission for OMB Review|Proposed Collection); "
                      r"Comment Request; Extension:\s*(.{3,160}?) Upon Written Request", text, re.I)
    if not match:
        return None
    stage, subject = match.groups()
    subject = subject.replace("-- ", " — ").rstrip(".")
    if stage.lower().startswith("submission"):
        summary = f"The SEC asked OMB to renew the information collection for {subject}."
    else:
        summary = f"The SEC requested comments on renewing the information collection for {subject}."
    # Prefer a sentence about the specific rule over the PRA boilerplate or statutory background.
    if re.fullmatch(r"(?:Rule|Form) [\w-]+", subject):
        for start in re.finditer(rf"\b{re.escape(subject)} (?:requires|permits|allows|is used|provides)\b", text):
            detail = _sentence(text[start.start():], 325 - len(summary))
            if detail:
                summary += " " + detail
                break
    return {"category": "Information collection", "summary": summary}


def _exchange(text):
    """Use filing status from the heading, never a discussion of a different filing in the body."""
    heading = text.split("Pursuant to", 1)[0][:1300]
    if re.search(r"; (?:Notice of Filing and )?Order (?:Approving|Granting (?:Accelerated )?Approval)", heading, re.I):
        status = "The SEC approved the proposed change."
    elif re.search(r"; Notice of Filing and Immediate Effectiveness", heading, re.I):
        status = "The filing took effect immediately."
    elif re.search(r"; Notice of (?:a )?Filing of (?:a )?Proposed Rule Change", heading, re.I):
        status = "The SEC published the proposal for comment."
    else:
        return None
    for marker in (r"Terms of Substance of the Proposed Rule Change", r"\b1\. Purpose"):
        start = re.search(marker + r"\s+", text, re.I)
        if start:
            detail = _sentence(text[start.end():], 275)
            if detail and re.search(r"\b(?:proposes|seeks|proposal|proposed rule change)\b", detail, re.I):
                return {"category": "Self-regulatory organization", "summary": f"{detail} {status}"}
    return None


def extract_brief(html, document_number):
    # Both FR's .txt and GovInfo's .htm wrap GPO text in <pre>. Reject interstitials,
    # other agencies and mismatched or combined documents before extracting anything.
    pre = re.search(r"<pre\b[^>]*>(.*?)(?:</pre>|$)", html, re.I | re.S)
    if not pre:
        return None
    text = unescape(re.sub(r"<[^>]+>", "", pre[1]))
    text = re.sub(r"\[\[Page\s+[\d,]+\]\]|\\\d+\\", "", text)
    text = re.sub(r"(?<=\w)-[ \t]*\n\s*(?=[a-z])", "-", text)
    text = " ".join(text.split()).replace(chr(96) * 2, "“").replace("''", "”")
    if (re.findall(r"\[FR Doc No:\s*([^\]]+)\]", text) != [document_number]
            or "SECURITIES AND EXCHANGE COMMISSION" not in text[:650]):
        return None
    if "Agency Information Collection Activities;" in text[:800]:
        return _collection(text)
    if "Self-Regulatory Organizations;" in text[:800]:
        return _exchange(text)
    month = re.search(r"applications for deregistration under section 8\(f\) of the Investment Company Act "
                      r"of 1940 for the month of ([A-Z][a-z]+ \d{4})\.", text, re.I)
    if month:
        return {"category": "Deregistration applications",
                "summary": f"The SEC listed funds seeking deregistration under Section 8(f) of the Investment "
                           f"Company Act in its {month[1]} notice."}
    application = re.search(r"\bSummary of (?:the )?Application:\s*", text, re.I)
    marker = application or re.search(r"\bSUMMARY:\s*", text, re.I)
    if marker:
        lead = re.split(r"\b(?:Applicants?|Filing Dates?|DATES|ADDRESSES|Hearing or Notification of Hearing):",
                        text[marker.end():], maxsplit=1, flags=re.I)[0].strip()
        if application:
            # Drop only the defined names for the share classes in multi-class ETF applications.
            lead = re.sub(r" \((?:an “ETF Class,”|each such class, (?:a )?“Mutual Fund Class,”) "
                          r"and such shares, “(?:ETF|Mutual Fund) Shares[,”]+"
                          r"(?: and each such fund, a “Multi-Class ETF Fund”)?\)", "", lead)
        summary = _sentence(lead)
        if summary:
            return ({"category": "Notice of application", "summary": summary}
                    if application else {"summary": summary})
    return None
