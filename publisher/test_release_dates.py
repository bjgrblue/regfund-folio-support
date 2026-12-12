import unittest
from datetime import date
from export_catalog import release_dates


class ReleaseTests(unittest.TestCase):
    def test_explicit_dates_only(self):
        page = 'https://www.sec.gov/rules-regulations/2026/11/s7-2026-39'
        def parse(field, stage='Proposed', url=page):
            text = 'SUMMARY: Notice. DATES: ' + field + ' ADDRESSES: Electronic comments.'
            return release_dates(text, stage, url, date(2026, 11, 19))
        field = 'Comments should be submitted on or before January 19, 2027.'
        self.assertEqual(parse(field), [{'date':'2027-01-19', 'kind':'comments', 'url':page}])
        self.assertEqual(parse('This rule is effective February 4, 2027.', 'Adopted')[0]['kind'], 'effective')
        for value in [field.replace('19', '33'), field * 2 + ' except as noted.',
                      field.replace('2027', '2025'), field + ' ' + field,
                      'Comments must be received 60 days after publication.', '[INSERT DATE]']:
            self.assertEqual(parse(value), [])
        self.assertEqual(parse(field, url='https://example.org/'), [])
        self.assertEqual(parse(field, 'Adopted'), [])
        self.assertEqual(parse('Effective date: December 1, 2026. Compliance dates vary.', 'Adopted'), [])
