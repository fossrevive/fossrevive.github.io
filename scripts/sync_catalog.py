#!/usr/bin/env python3
"""Sync data/catalog.json from live FOSSRevive F-Droid index-v2.json feeds (stdlib urllib only)."""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import re
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT / 'data' / 'catalog.json'
OFFICIAL_URL = 'https://fossrevive.github.io/fdroid-repo/repo/index-v2.json'
DEV_URL = 'https://fossrevive.github.io/fdroid-repo/dev/repo/index-v2.json'
INDEX_HTML_URL = 'https://fossrevive.github.io/fdroid-repo/'


def _fetch_text(url: str, timeout: float = 15.0) -> str:
    req = urllib.request.Request(url, headers={'User-Agent': 'fossrevive-site-sync/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode('utf-8', errors='replace')


def extract_latest_from_index(index_data: dict[str, Any]) -> dict[str, dict[str, str]]:
    """Extract {pkg_id: {version, changelog}} from F-Droid index-v2.json."""
    out: dict[str, dict[str, str]] = {}
    packages = index_data.get('packages')
    if not isinstance(packages, dict):
        return out
    for pkg_id, entry in packages.items():
        versions = entry.get('versions') if isinstance(entry, dict) else None
        if not isinstance(versions, dict) or not versions:
            continue
        best_code = -1
        best_name = ''
        best_whats_new = ''
        for ver_info in versions.values():
            if not isinstance(ver_info, dict):
                continue
            man = ver_info.get('manifest') or {}
            code = int(man.get('versionCode') or 0)
            if code >= best_code:
                best_code = code
                best_name = str(man.get('versionName') or '')
                wn = ver_info.get('whatsNew') or {}
                if isinstance(wn, dict):
                    best_whats_new = str(wn.get('en-US') or next(iter(wn.values()), '')).strip()
        if best_name:
            out[str(pkg_id)] = {'version': best_name, 'changelog': best_whats_new}
    return out


def merge_catalog(
    catalog: dict[str, Any],
    official_pkgs: dict[str, dict[str, str]],
    dev_pkgs: dict[str, dict[str, str]],
    fingerprint: str = '',
) -> dict[str, Any]:
    """Merge live version/changelog metadata into static catalog without dropping fallback entries."""
    updated = json.loads(json.dumps(catalog))
    if fingerprint:
        updated['fingerprint_sha256'] = fingerprint
    updated['generated_utc'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    for app in updated.get('apps', []):
        cand_ids = [
            app.get('package_id', ''),
            app.get('beta_package_id', ''),
            app.get('dev_package_id', ''),
            # Legacy fallback aliases during package migration soak
            app.get('package_id', '').replace('datalab', 'dbviewer').replace('keyboard.uk', 'unexpectednext'),
            app.get('dev_package_id', '').replace('datalab', 'dbviewer').replace('keyboard.uk', 'unexpectednext'),
        ]
        hit_off = next((official_pkgs[cid] for cid in cand_ids if cid and cid in official_pkgs), None)
        hit_dev = next((dev_pkgs[cid] for cid in cand_ids if cid and cid in dev_pkgs), None)
        chosen = hit_off or hit_dev
        if chosen:
            app['version'] = chosen['version']
            if chosen.get('changelog'):
                app['changelog'] = chosen['changelog'][:240]
        if hit_off and hit_dev:
            app['channel'] = 'official+dev'
        elif hit_off:
            app['channel'] = 'official'
        elif hit_dev:
            app['channel'] = 'dev'
    return updated


def main() -> int:
    catalog = json.loads(CATALOG_PATH.read_text(encoding='utf-8'))
    official_pkgs: dict[str, dict[str, str]] = {}
    dev_pkgs: dict[str, dict[str, str]] = {}
    fp = ''
    try:
        official_pkgs = extract_latest_from_index(json.loads(_fetch_text(OFFICIAL_URL)))
    except Exception as exc:
        print(f'WARN official fetch failed: {exc}')
    try:
        dev_pkgs = extract_latest_from_index(json.loads(_fetch_text(DEV_URL)))
    except Exception as exc:
        print(f'WARN dev fetch failed: {exc}')
    try:
        html = _fetch_text(INDEX_HTML_URL)
        m = re.search(r'([0-9A-F]{4}(?:\s+[0-9A-F]{4}){15})', html)
        if m:
            fp = m.group(1)
    except Exception as exc:
        print(f'WARN fingerprint fetch failed: {exc}')

    merged = merge_catalog(catalog, official_pkgs, dev_pkgs, fp)
    CATALOG_PATH.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Synced {len(merged.get("apps", []))} apps (official={len(official_pkgs)}, dev={len(dev_pkgs)})')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
