import json
import unittest
from unittest.mock import patch

from notice_source import extract_brief, fetch_brief


NUMBER = "2026-12345"


def document(body):
    return f"<pre>[FR Doc No: {NUMBER}]\nSECURITIES AND EXCHANGE COMMISSION\n{body}</pre>"


APPLICATION = document("ACTION: Notice. SUMMARY OF APPLICATION: Applicants request permission "
                       "for certain closed-\nend funds to co-invest with affiliated entities.\\1\\ "
                       "APPLICANTS: Example Fund, Inc. Hearing or Notification of Hearing: "
                       "An order granting the requested relief will be issued unless a hearing is ordered.")


class NoticeSourceTests(unittest.TestCase):
    def test_requested_relief_is_not_an_approval(self):
        self.assertEqual(extract_brief(APPLICATION, NUMBER), {
            "category": "Notice of application",
            "summary": "Applicants request permission for certain closed-end funds to co-invest with affiliated entities.",
        })

    def test_collection_stage(self):
        def brief(stage):
            body = (f"Agency Information Collection Activities; {stage}; Comment Request; Extension: "
                    "Rule 18f-4 Upon Written Request, Copies Available From: SEC. "
                    "Rule 18f-4 permits a fund to use derivatives under certain conditions. More text.")
            return extract_brief(document(body), NUMBER)["summary"]
        self.assertIn("requested comments", brief("Proposed Collection"))
        self.assertIn("asked OMB", brief("Submission for OMB Review"))
        self.assertIn("derivatives", brief("Proposed Collection"))
        self.assertNotIn("More text", brief("Proposed Collection"))

    def test_sro_stage_comes_from_heading(self):
        def brief(stage):
            body = (f"Self-Regulatory Organizations; Example Exchange; {stage} a Proposed Rule Change "
                    "Pursuant to Section 19(b). Terms of Substance of the Proposed Rule Change "
                    "The Exchange proposes to introduce additional expiration dates for ETF options. "
                    "a. Background. Order Approving a Previous Change.")
            return extract_brief(document(body), NUMBER)["summary"]
        self.assertTrue(brief("Notice of Filing of").endswith("options. The SEC published the proposal for comment."))
        self.assertIn("took effect immediately", brief("Notice of Filing and Immediate Effectiveness of"))
        self.assertIn("approved", brief("Order Granting Approval of"))

    def test_skip_wrong_document_or_incomplete_notice(self):
        self.assertIsNone(extract_brief(APPLICATION, "2026-54321"))
        self.assertIsNone(extract_brief(APPLICATION.replace("SECURITIES", "OTHER"), NUMBER))
        self.assertIsNone(extract_brief(document("SUMMARY: The requested order would permit a fund to use..."), NUMBER))
        self.assertIsNone(extract_brief(document("ACTION: Notice. Applicants: Example Fund."), NUMBER))

    @patch("notice_source._read")
    def test_network_fallback(self, read):
        read.side_effect = [TimeoutError(), APPLICATION]
        self.assertIn("co-invest", fetch_brief(NUMBER, "2026-12-01")["summary"])
        self.assertEqual(read.call_args.args[0], f"https://www.govinfo.gov/content/pkg/FR-2026-12-01/html/{NUMBER}.htm")
        read.side_effect = [OSError(), TimeoutError()]
        self.assertIsNone(fetch_brief(NUMBER, "2026-12-01"))

    @patch("notice_source._read")
    def test_missing_date_and_invalid_input(self, read):
        self.assertIsNone(fetch_brief("invalid"))
        self.assertIsNone(fetch_brief(NUMBER, "2026-13-01"))
        read.assert_not_called()
        read.side_effect = [json.dumps({"document_number": NUMBER, "publication_date": "2026-12-01"}), APPLICATION]
        self.assertIn("co-invest", fetch_brief(NUMBER)["summary"])
        self.assertTrue(read.call_args.args[0].endswith(f"/2026/12/01/{NUMBER}.txt"))


if __name__ == "__main__":
    unittest.main()
