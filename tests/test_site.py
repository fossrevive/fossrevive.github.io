#!/usr/bin/env python3
"""Validate FOSSRevive landing page HTML, zero-CDN invariant, JSON data & sync script."""
from __future__ import annotations

import json
import pathlib
import re
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import sync_catalog


class TestLandingPage(unittest.TestCase):
    def test_zero_external_cdn_or_cookies(self) -> None:
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertNotRegex(html, r'(?:src|href)=["\']https?://(?:cdn|fonts\.googleapis|unpkg|jsdelivr|cdnjs)')
        self.assertNotIn('googletagmanager', html.lower())
        self.assertNotIn('google-analytics', html.lower())
        self.assertNotIn('document.cookie', (ROOT / 'app.js').read_text(encoding='utf-8'))
        # Verify local asset links exist
        for asset in re.findall(r'(?:src|href)="([^":#]+)"', html):
            self.assertTrue((ROOT / asset).is_file(), f'Missing local asset: {asset}')

    def test_catalog_has_all_7_apps_and_new_package_ids(self) -> None:
        cat = json.loads((ROOT / 'data' / 'catalog.json').read_text(encoding='utf-8'))
        apps = cat['apps']
        self.assertEqual(len(apps), 7)
        pkg_ids = {a['package_id'] for a in apps}
        self.assertIn('io.github.fossrevive.madhumangal', pkg_ids)
        self.assertIn('io.github.fossrevive.assistant', pkg_ids)
        self.assertIn('io.github.fossrevive.qr', pkg_ids)
        self.assertIn('io.github.fossrevive.stt', pkg_ids)
        self.assertIn('io.github.fossrevive.toggles', pkg_ids)
        self.assertIn('io.github.fossrevive.datalab', pkg_ids)
        self.assertIn('io.github.fossrevive.keyboard.uk', pkg_ids)

    def test_support_json_has_no_invented_upi_id(self) -> None:
        sup = json.loads((ROOT / 'data' / 'support.json').read_text(encoding='utf-8'))
        self.assertIn('upi_id', sup)
        self.assertIn('payee_name', sup)
        self.assertIn('note', sup)
        self.assertEqual(sup['upi_id'], '')

    def test_obtainium_json_has_all_7_apps(self) -> None:
        obt = json.loads((ROOT / 'data' / 'fossrevive-obtainium.json').read_text(encoding='utf-8'))
        self.assertEqual(len(obt['apps']), 7)
        ids = {a['id'] for a in obt['apps']}
        self.assertIn('io.github.fossrevive.datalab.dev', ids)
        self.assertIn('io.github.fossrevive.keyboard.uk.dev', ids)

    def test_sync_catalog_merge_logic(self) -> None:
        cat = json.loads((ROOT / 'data' / 'catalog.json').read_text(encoding='utf-8'))
        off = {'io.github.fossrevive.madhumangal.beta': {'version': '0.2.9-beta.1', 'changelog': 'Beta bump'}}
        dev = {'io.github.fossrevive.datalab.dev': {'version': '0.1.5-dev.2', 'changelog': 'Embedding stats'}}
        merged = sync_catalog.merge_catalog(cat, off, dev, fingerprint='AA11 BB22')
        self.assertEqual(merged['fingerprint_sha256'], 'AA11 BB22')
        mm = next(a for a in merged['apps'] if a['id'] == 'madhumangal')
        dl = next(a for a in merged['apps'] if a['id'] == 'madhu-datalab')
        self.assertEqual(mm['version'], '0.2.9-beta.1')
        self.assertEqual(mm['channel'], 'official')
        self.assertEqual(dl['version'], '0.1.5-dev.2')
        self.assertEqual(dl['channel'], 'dev')

    def test_required_links_and_sections_present(self) -> None:
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        for expected in (
            'https://t.me/fossrevive',
            'mailto:fossrevive@proton.me',
            'data/fossrevive-obtainium.json',
            'Configure your real UPI ID' if False else 'id="upiCard"',
            'id="shareBtn"',
            'id="themeToggle"',
            'id="ecosystem"',
        ):
            self.assertIn(expected, html)


if __name__ == '__main__':
    unittest.main()
