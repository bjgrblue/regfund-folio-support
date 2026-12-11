import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import refresh_forms as forms


def record(number):
    return {"number": number, "id": "form-" + number.lower(), "url": "https://www.sec.gov/files/prior.pdf",
            "title": "Prior title", "updated": "Jan. 2024", "sourceURL": forms.INDEX,
            "summary": "Reviewed applicability.", "vehicles": ["Mutual Fund"]}


def page(entries, next_page=None):
    content = "<table>" + "".join(
        '<tr><td headers="view-field-release-number-table-column">' + number + '</td>' +
        '<td headers="view-field-display-title-table-column"><a href="' + url + '">' + title + ' (PDF)</a></td>' +
        '<td headers="view-field-date-table-column"><time datetime="2026-06-01">June 2026</time></td></tr>'
        for number, url, title in entries) + "</table>"
    return content + (f'<a aria-label="Next page" href="?page={next_page}">Next</a>' if next_page else "")


class RefreshTests(unittest.TestCase):
    def test_revised_url_and_stable_id(self):
        reviewed = [record("24F-2"), record("N-PORT")]
        pages = [page([("24F-2", "/files/form24f-2-legacy.pdf", "Annual notice"),
                       ("24F-2", "/files/revised-notice-2026.pdf", "Revised annual notice")], 1),
                 page([("N-PORT", "/files/report.PDF", "Updated portfolio form"),
                       ("N-4", "/files/uit.pdf", "Unrelated fund")])]
        refreshed = forms.resolve(reviewed, pages.__getitem__)
        self.assertEqual([f["id"] for f in refreshed], ["form-24f-2", "form-n-port"])
        self.assertEqual(refreshed[0]["url"], "https://www.sec.gov/files/revised-notice-2026.pdf")
        self.assertEqual(refreshed[0]["summary"], reviewed[0]["summary"])
        self.assertEqual(refreshed[1]["title"], "Updated portfolio form")

    def test_reject_partial_ambiguous_or_external(self):
        for entries in ([("N-4", "/files/uit.pdf", "Unrelated fund")],
                        [("N-PORT", "/files/a.pdf", "A"), ("N-PORT", "/files/b.pdf", "B")],
                        [("N-PORT", "https://outside.invalid/a.pdf", "A")]):
            with self.subTest(entries=entries), self.assertRaises(ValueError):
                forms.resolve([record("N-PORT")], lambda _: page(entries))

    def test_failed_refresh_preserves_navigation_and_last_good_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            resources = Path(tmp)/"resources"
            state = Path(tmp)/"state"
            resources.mkdir()
            state.mkdir()
            target = resources/"navigation.json"
            cache = state/"forms.json"
            initial = [record("N-PORT")]
            target.write_text(json.dumps({"sections": [], "forms": initial}))
            cache.write_text(json.dumps(initial))
            originals = [target.read_bytes(), cache.read_bytes()]
            with patch.object(forms, "resolve", side_effect=ValueError("partial")):
                self.assertFalse(forms.refresh(resources, state))
            self.assertEqual(originals, [target.read_bytes(), cache.read_bytes()])
            newer = [dict(initial[0], title="Revised official title", url="https://www.sec.gov/files/new.pdf")]
            cache.write_text(json.dumps(newer))
            forms.refresh(resources, state, offline=True)
            self.assertEqual(json.loads(target.read_bytes())["forms"], newer)


if __name__ == "__main__":
    unittest.main()
