#!/usr/bin/env python3
"""Stage the canonical app Resources for publication in the static repository."""
import argparse
import json
import os
from pathlib import Path
import tempfile

from publish_edition import FILES, publish, checksum

def stage(resources):
    publisher = Path(__file__).resolve().parent
    reviewed = publisher / "editorial-objects"
    reviewed.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=publisher) as temporary:
        build = Path(temporary)
        revision = publish(resources, build)
        manifest = json.loads((build / "manifest.json").read_bytes())
        keep = set()
        for name in FILES:
            item = manifest["files"][name]
            key = item["sha256"]
            shared = publisher.parent / "data/native/objects" / key
            if shared.is_file() and shared.stat().st_size == item["bytes"] and checksum(shared) == key:
                continue
            if item["bytes"] >= 100 * 1024 * 1024:
                raise ValueError(f"{name} exceeds GitHub's single-file repository limit")
            staged = reviewed / key
            if not staged.is_file() or checksum(staged) != key:
                os.replace(build / "objects" / key, staged)
            keep.add(key)
        pending = build / "next.json"
        pending.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
        os.replace(pending, publisher / "editorial.json")
        for file in reviewed.iterdir():
            if file.is_file() and file.name not in keep:
                file.unlink()
        print(f"Staged {len(FILES)} editorial inputs at {revision}, with {len(keep)} supplemental objects.")

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resources", type=Path)
    stage(parser.parse_args().resources)
