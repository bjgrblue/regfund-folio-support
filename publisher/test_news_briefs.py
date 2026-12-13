import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from export_catalog import Catalog
from news_briefs import enrich, refresh


def item(number="2026-25380", title="Crescent Capital BDC, Inc., et al."):
    return {"title": title, "kind": "Notice", "source": "Federal Register", "day": "2026-12-14",
            "url": "https://www.federalregister.gov/documents/2026/12/14/" + number + "/crescent-capital-bdc-inc-et-al"}


class NewsBriefTests(unittest.TestCase):
    def test_application_web_and_native(self):
        with tempfile.TemporaryDirectory() as folder:
            tmp = Path(folder)
            raw = item()
            (tmp / "news.json").write_text(json.dumps({"items": [raw]}))
            refresh(tmp, tmp, True)
            catalog = Catalog(tmp, tmp, None)
            catalog.news()
            row, = catalog.records
            self.assertEqual(row["id"], "news:03502be25987adf03923")
            self.assertEqual(row["formalTitle"], raw["title"])
            self.assertEqual(row["newsType"], "Notice of application")
            self.assertIn("seeks", row["title"])
            self.assertIn("Rule 17d-1", row["summary"])
            self.assertNotEqual(row["title"], row["summary"])
            self.assertIn("BDCs", row["vehicles"])
            self.assertIn("Registered closed-end funds", row["vehicles"])
            self.assertEqual(row["summary"], json.loads((tmp / "news.json").read_bytes())["items"][0]["summary"])
            self.assertEqual(row["links"][0]["url"], "https://www.sec.gov/file/ic-36425")
            self.assertIn({"label":"File number", "value":"812-15879"}, row["labels"])

    def test_current_gaps(self):
        items = [item(n, "Agency Information Collection Activities; " + status) for n, status in
                 [("2026-25177", "Submission for OMB Review"), ("2026-25175", "Comment Request"),
                  ("2026-25176", "Comment Request"), ("2026-25016", ""), ("2026-25017", "")]]
        enrich({"items": items}, {}, True)
        for row, keyword in zip(items, ["expedited", "derivatives", "exchange offers", "common stock", "trustees"]):
            self.assertIn(keyword, row["summary"])
            self.assertNotEqual(row["summary"], row["headline"])
        self.assertIn("OMB review", items[0]["newsType"])
        self.assertIn("Request for comment", items[1]["newsType"])

    @patch("news_briefs.notice_source.fetch_brief")
    def test_replay_and_retry(self, fetch):
        def edition():
            return {"items": [item("2026-99990", "Example Fund")]}
        fetch.return_value = None
        first = edition()
        self.assertEqual(enrich(first, {}), {})
        self.assertNotIn("summary", first["items"][0])
        fetch.return_value = {"summary": "Applicants request permission to co-invest with affiliated funds.",
                              "category": "Notice of application"}
        cache = enrich(edition(), {})
        saved = edition()
        enrich(saved, cache, True)
        self.assertEqual(saved["items"][0]["newsType"], "Notice of application")
        self.assertIn("co-invest", saved["items"][0]["summary"])
        self.assertEqual(fetch.call_count, 2)
        changed = edition()
        changed["items"][0]["title"] = "Corrected title"
        enrich(changed, cache, True)
        self.assertNotIn("summary", changed["items"][0])

    @patch("news_briefs.notice_source._read")
    def test_press_and_reviewed_priority(self, read):
        read.return_value = "<main><p>The SEC today announced requirements for registered funds. Next sentence.</p></main>"
        row = dict(item(), url="https://www.sec.gov/newsroom/press-releases/2026-000-news", kind="Press release")
        enrich({"items":[row]}, {})
        self.assertEqual(row["summary"], "The SEC today announced requirements for registered funds.")
        row["summary"] = "Reviewed text."
        enrich({"items":[row, dict(item(), url="https://example.org/fake")]}, {})
        read.assert_called_once()
        self.assertEqual(row["summary"], "Reviewed text.")
