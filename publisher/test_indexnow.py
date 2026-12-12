import hashlib
import io
import json
from datetime import date, timedelta
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import indexnow as ix

TODAY = date(2026, 12, 11)


def row(section, key, **fields):
    return {**dict(section=section, id=key, title=key, date=TODAY.isoformat(), kind="Example",
                   url="https://www.sec.gov/test/" + key, links=[]), **fields}


def edition(root, rows):
    def save(group, section, value):
        body = json.dumps(value).encode()
        ref = "./data/%s/%s-%s.json" % (group, section, hashlib.sha256(body).hexdigest()[:20])
        target = root / ref
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        return ref
    (root / "data").mkdir(parents=True, exist_ok=True)
    catalog = {"sections": {}, "revision": root.name}
    for section, items in rows.items():
        details = {r["id"]: r["detail"] for r in items if r.get("detail")}
        ref = save("reader", section, details)
        values = [dict(r, detail=ref) if r.get("detail") else r for r in items]
        catalog["sections"][section] = {"count": len(values), "path": save("sections", section, values)}
    (root / "data/catalog.json").write_text(json.dumps(catalog))


class ChangeTests(unittest.TestCase):
    def compare(self, before, after, since=TODAY):
        with tempfile.TemporaryDirectory() as temp:
            a, b = Path(temp) / "a", Path(temp) / "b"
            edition(a, before)
            edition(b, after)
            paths, revision = ix.changed_paths(a, b, since, TODAY)
            self.assertEqual(revision, "b")
            self.assertEqual(paths, sorted(set(paths)))
            return set(paths)

    def test_only_public_canonical_paths(self):
        rows = {"news": [row("news", "news:A", title="Interval funds update")],
                "filings": [row("filings", "EDGAR")], "funds": [row("funds", "funds:x")],
                "search": [row("search", "Private")], "saved": [row("saved", "Private")],
                "forms": [row("forms", "form-n-1a")],
                "regulations": [row("regulations", "reserved", title="[Reserved]")],
                "authorities": [row("authorities", "../saved")]}
        self.assertEqual(self.compare(rows, rows), set())
        self.assertEqual(self.compare({}, rows), {
            "/news/", "/activity/", "/this-week/", "/topics/interval-funds/", "/read/news/news%3AA/",
            "/funds/", "/filings/", "/forms/", "/read/forms/form-n-1a/", "/authorities/", "/regulations/"})

    def test_real_reader_diffs_and_source_representatives(self):
        a = row("sources", "a", title="Shared", summary="Short")
        b = dict(a, id="b", detail={"text": "Original"})
        c = row("sources", "c", detail={"text": "Unchanged"})
        d = row("sources", "d")
        before = {"sources": [a, b, c, d]}
        self.assertEqual(self.compare({}, before), {"/sources/", "/read/sources/b/", "/read/sources/c/"})
        self.assertEqual(self.compare(before, {"sources": [a, dict(b, detail={"text": "New"}), c, d]}),
                         {"/read/sources/b/"})

    def test_specific_order_tracker(self):
        grant = row("orders", "orders:812-100", kind="Co-investment", vehicles=["BDC"],
                    links=[{"url": "https://www.sec.gov/example.pdf", "title": "Final order"}])
        expected = {"/activity/", "/this-week/", "/orders/", "/read/orders/orders%3A812-100/",
                    "/topics/bdc-co-investment/"}
        self.assertEqual(self.compare({}, {"orders": [grant]}), expected)
        self.assertEqual(self.compare({"orders": [grant]}, {}), expected)
        self.assertNotIn("/topics/bdc-co-investment/", self.compare({}, {"orders": [dict(grant, links=[])]}))

    def test_expiry_and_weekly_rollover(self):
        rule = row("rulemaking", "r", stage="Proposed", title="Rule 18f-4",
                   date="2025-12-11", expires=TODAY.isoformat())
        old = {"rulemaking": [rule]}
        self.assertEqual(self.compare(old, old), set())
        self.assertEqual(self.compare(old, {}, TODAY - timedelta(days=1)),
                         {"/rulemaking/", "/activity/", "/proposals/", "/read/rulemaking/r/", "/topics/rule-18f-4/"})
        news = {"news": [row("news", "news:1", date="2026-12-04")]}
        self.assertEqual(self.compare(news, news, TODAY - timedelta(days=1)), {"/this-week/"})

    @patch("indexnow.urlopen")
    def test_send_is_gated_and_bounded(self, fetch):
        key = "example-key"
        ix.send([], "b", key)
        fetch.assert_not_called()
        response = io.BytesIO()
        response.status = 202
        fetch.side_effect = [io.BytesIO(b'{"revision":"b"}'), io.BytesIO(key.encode()), response]
        ix.send(["/news/"], "b", key)
        request = fetch.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.indexnow.org/indexnow")
        self.assertEqual(json.loads(request.data),
                         {"host": "regfund.org", "key": key, "urlList": ["https://regfund.org/news/"]})
        fetch.side_effect = [io.BytesIO(b'{"revision":"b"}'), io.BytesIO(key.encode()),
                             HTTPError("", 429, "Rate limited", {}, None)]
        with self.assertRaises(HTTPError):
            ix.send(["/news/"], "b", key)
        self.assertEqual(fetch.call_count, 6)

    @patch("indexnow.time.sleep")
    @patch("indexnow.urlopen")
    def test_stale_catalog_never_submitted(self, fetch, sleep):
        fetch.side_effect = lambda *a, **kw: io.BytesIO(b'{"revision":"previous"}')
        with self.assertRaises(RuntimeError):
            ix.send(["/news/"], "b", "example-key")
        self.assertTrue(all(args[0] == "https://regfund.org/data/catalog.json"
                            for args, kw in fetch.call_args_list))


if __name__ == "__main__":
    unittest.main()
