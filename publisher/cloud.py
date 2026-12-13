#!/usr/bin/env python3
"""Publish the browser and native editions from the same reviewed and live inventory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

import news_briefs
import publish_edition
import refresh_forms

PUBLISHER = Path(__file__).resolve().parent
ROOT = PUBLISHER.parent
# Keep settings, compiled tools, inventory, and future repository files out of Pages.
STATIC = (
    ".nojekyll", "index.html", "website.js", "catalog-search.js", "reader-navigation.js", "styles.css", "reader-info.css",
    "privacy/index.html", "support/index.html", "assets/regfund-mark.png", "assets/reading-room.jpg",
    "assets/credits.txt", "assets/fonts/DM-Sans-400.woff2", "assets/fonts/DM-Sans-600.woff2",
    "assets/fonts/Instrument-Serif-400.woff2", "assets/fonts/dmsans-OFL.txt",
    "assets/fonts/instrumentserif-OFL.txt",
)
STATE_FILES = (
    "transactions.json", "orders.json", "live/news.json", "Rulemaking/catalogue.json",
    "previous-reviewed-ids.json", "suppressed-reviewed-ids.json",
)
ARCHIVED_DOCUMENT = re.compile(r"[0-9a-f]{64}\.lzfse")
SHARD = re.compile(r"(?:sections|search|reader|terms)/[A-Za-z0-9-]+-([0-9a-f]{20})\.json")


def regular(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError(f"Expected regular file: {path}")
    return path


def read(path):
    return json.loads(regular(path).read_bytes())


def materialize(resources):
    edition = read(PUBLISHER / "editorial.json")
    files = edition["files"]
    if edition.get("schema") != 1 or set(files) != set(publish_edition.FILES):
        raise ValueError("Editorial manifest must contain all supported resources")
    stamp = ""
    for name, ref in sorted(files.items()):
        digest, size = ref["sha256"], ref["bytes"]
        if not re.fullmatch(r"[0-9a-f]{64}", digest) or not 0 < size <= 160 * 1024**2:
            raise ValueError(f"Invalid editorial reference: {name}")
        source = ROOT / "data/native/objects" / digest
        if not source.is_file():
            source = PUBLISHER / "editorial-objects" / digest
        if regular(source).stat().st_size != size or publish_edition.checksum(source) != digest:
            raise ValueError(f"Editorial object unavailable or corrupt: {name}")
        shutil.copyfile(source, resources / name)
        stamp += f"{name} {digest} {size}\n"
    if hashlib.sha256(stamp.encode()).hexdigest() != edition["revision"]:
        raise ValueError("Invalid editorial revision")


def inventory(source, target):
    """Only persist feed records and verified source text. Regenerate temporary archive exports."""
    target.mkdir(parents=True, exist_ok=True)
    for name in STATE_FILES:
        read(source / name)
        dest = target / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / name, dest)
    saved_news = source / news_briefs.CACHE
    if saved_news.is_file():
        shutil.copyfile(regular(saved_news), target / saved_news.name)
    saved_forms = source / "forms.json"
    if saved_forms.exists():
        refresh_forms.check_catalog(read(saved_forms))
        shutil.copyfile(saved_forms, target / saved_forms.name)
    documents = source / "Rulemaking"
    for path in documents.iterdir():
        if ARCHIVED_DOCUMENT.fullmatch(path.name):
            shutil.copyfile(regular(path), target / "Rulemaking" / path.name)


def copy_previous(previous, public):
    """Keep one prior immutable edition for readers whose open tab predates this run."""
    for folder in ("reader", "sections", "terms", "search", "native/objects"):
        base = previous / folder
        if not base.exists():
            continue
        for f in base.iterdir():
            rel = f"{folder}/{f.name}"
            if folder == "native/objects":
                if not re.fullmatch(r"[0-9a-f]{64}", f.name):
                    continue
                expected = f.name
            else:
                ref = SHARD.fullmatch(rel)
                if not ref:
                    continue
                expected = ref.group(1)
            if not publish_edition.checksum(regular(f)).startswith(expected):
                raise ValueError(f"Inconsistent historical object: {rel}")
            dest = public / "data" / rel
            if not dest.exists():
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, dest)


def validate_site(site):
    data = site / "data"
    catalog = read(data / "catalog.json")
    native = read(data / "native/manifest.json")
    if set(native["files"]) != set(publish_edition.FILES) or not catalog["revision"]:
        raise ValueError("Incomplete publication")
    # Check the search index, each term table, every section, and every detail path used by its rows.
    validated = set()
    def shard(ref):
        if not ref.startswith("./data/"):
            raise ValueError(f"Unexpected shard path: {ref}")
        filename = ref[len("./data/"):]
        match = SHARD.fullmatch(filename)
        if not match:
            raise ValueError(f"Invalid shard name: {filename}")
        path = regular(data / filename)
        if filename not in validated:
            if not publish_edition.checksum(path).startswith(match.group(1)):
                raise ValueError(f"Shard checksum mismatch: {filename}")
            validated.add(filename)
        return path
    search = catalog["search"]
    rows = read(shard(search["index"]))
    if len(rows) != sum(section["count"] for section in catalog["sections"].values()):
        raise ValueError("Search and section record counts differ")
    for section in catalog["sections"].values():
        values = read(shard(section["path"]))
        if len(values) != section["count"]:
            raise ValueError("Section record count differs from catalog")
        for item in values:
            if item.get("detail"):
                shard(item["detail"])
    for value in read(shard(search["terms"])).values():
        shard(value)
    for ref in native["files"].values():
        path = regular(data / "native/objects" / ref["sha256"])
        if path.stat().st_size != ref["bytes"] or publish_edition.checksum(path) != ref["sha256"]:
            raise ValueError(f"Native resource checksum mismatch: {path}")
    navigation = read(data / "native/objects" / native["files"]["navigation.json"]["sha256"])
    if catalog["navigation"] != navigation["sections"] or [
            s["id"] for s in navigation["sections"][-3:]] != ["forms", "history", "saved"]:
        raise ValueError("Browser and native section order must agree and end with Forms, History, Saved")
    forms = navigation["forms"]
    refresh_forms.check_catalog(forms)
    browser_forms = read(shard(catalog["sections"]["forms"]["path"]))
    if [(r["id"], r["url"], r["vehicles"], r["summary"], r["formalTitle"], r["formUpdated"]) for r in browser_forms] != [
            (r["id"], r["url"], r["vehicles"], r["summary"], r["title"], r["updated"]) for r in forms]:
        raise ValueError("Web and native SEC forms differ")
    receipt = {name: publish_edition.checksum(data / name) for name in ("catalog.json", "native/manifest.json")}
    (data / "publication.json").write_text(json.dumps(receipt, sort_keys=True) + "\n")
    print(f"Validated {len(rows):,} records, {len(validated)} reader/search shards, {len(native['files'])} native resources.")


def run(args):
    state, public = args.state.resolve(), args.output.resolve()
    if state == public or state in public.parents or public in state.parents:
        raise ValueError("Choose independent state and output directories")
    public.mkdir(parents=True, exist_ok=True)
    if any(public.iterdir()):
        raise ValueError(f"Output must be empty: {public}")
    # A new branch is empty. An existing branch must contain a valid complete inventory.
    previous = state / "inventory"
    if not previous.exists() and any(e.name != ".git" for e in state.iterdir()):
        raise ValueError("Existing publisher branch is missing its inventory")
    with tempfile.TemporaryDirectory(prefix="regfund-publisher-") as tmp:
        scratch = Path(tmp)
        source = scratch / "editorial"
        source.mkdir()
        materialize(source)
        live = scratch / "state"
        inventory(previous if previous.exists() else PUBLISHER / "bootstrap", live)
        merged = scratch / "merged"
        shutil.copytree(source, merged)
        env = dict(os.environ, REGFUND_RESOURCES=str(source), REGFUND_STATE=str(live))
        cmd = [str(PUBLISHER / "bin/refresh-feeds"), str(merged)]
        if args.offline:
            cmd.append("--offline")
        subprocess.run(cmd, env=env, check=True)
        subprocess.run([sys.executable, str(PUBLISHER / "merge_archive.py"), str(merged), str(live)], check=True)
        news_briefs.refresh(merged, live, args.offline)
        refresh_forms.refresh(merged, live, args.offline)
        data = public / "data"
        subprocess.run([sys.executable, str(PUBLISHER / "export_catalog.py"), "--resources", str(merged),
                        "--output", str(data)], check=True)
        publish_edition.publish(merged, data / "native")
        for name in STATIC + tuple(x for x in ("CNAME", "site.css") if (ROOT / x).exists()):
            dest = public / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(regular(ROOT / name), dest)
        validate_site(public)
        # A fresh deployment contains this and the immediately preceding immutable objects.
        # Preserve only hashes rather than histories of live catalog/manifests or arbitrary repository data.
        current_hashes = sorted(p.relative_to(data).as_posix() for p in data.rglob("*")
                                if p.is_file() and (SHARD.fullmatch(p.relative_to(data).as_posix())
                                or p.parent == data / "native/objects"))
        # Most payloads never change and already exist on main. Store only differences on the state branch.
        next_objects = scratch / "last-objects"
        next_objects.mkdir()
        for key in current_hashes:
            dest = next_objects / key
            if not (ROOT / "data" / key).exists():
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(data / key, dest)
        copy_previous(ROOT / "data", public)
        copy_previous(state / "last-objects", public)
        # Only the subsequent Git commit makes this staged state visible to another run.
        next_inventory = scratch / "next-inventory"
        inventory(live, next_inventory)
        for old, new in [(previous, next_inventory), (state / "last-objects", next_objects)]:
            if old.exists():
                shutil.rmtree(old)
            shutil.copytree(new, old)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", required=True, type=Path, help="Persistent inventory worktree")
    parser.add_argument("--output", required=True, type=Path, help="Fresh empty Pages artifact directory")
    parser.add_argument("--offline", action="store_true", help="Replay saved inventory without network requests")
    args = parser.parse_args()
    args.state.mkdir(parents=True, exist_ok=True)
    run(args)
