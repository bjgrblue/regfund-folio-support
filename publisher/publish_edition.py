#!/usr/bin/env python3
"""Publish the exact app resources as an immutable, hash-verified offline edition."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile

FILES = (
    "amendments.json", "edition.json", "excerpts.json", "exemptive-orders.json",
    "filingSearches.json", "library.sqlite", "navigation.json", "news.json",
    "proposalVehicles.json", "recentTransactions.json", "rulearchive.sqlite",
    "rulemaking.json", "ruleStatutes.json", "sources.sqlite", "topFunds.json",
)

def checksum(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(512 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def publish(resources, output):
    objects = output / "objects"
    objects.mkdir(parents=True, exist_ok=True)
    files = {}
    for name in sorted(FILES):
        src = resources / name
        if name.endswith(".json"):
            json.loads(src.read_bytes())
        else:
            # A live WAL has data that would be lost when publishing one file.
            if Path(str(src) + "-wal").is_file() and Path(str(src) + "-wal").stat().st_size:
                raise ValueError(f"Checkpoint {name} before publishing it")
            with sqlite3.connect(src.resolve().as_uri() + "?mode=ro&immutable=1", uri=True) as con:
                if con.execute("PRAGMA quick_check").fetchone() != ("ok",):
                    raise ValueError(f"Invalid SQLite edition: {name}")
        digest = checksum(src)
        size = src.stat().st_size
        if not 0 < size <= 160 * 1024**2:
            raise ValueError(f"Unsupported size for {name}: {size}")
        files[name] = {"sha256": digest, "bytes": size}
        dest = objects / digest
        if dest.exists() and dest.stat().st_size == size and checksum(dest) == digest:
            continue
        with tempfile.NamedTemporaryFile(dir=objects, delete=False) as stream:
            temp = Path(stream.name)
        try:
            shutil.copyfile(src, temp)
            if checksum(temp) != digest:
                raise ValueError(f"Source changed during publication: {name}")
            temp.chmod(0o644)
            os.replace(temp, dest)
        finally:
            temp.unlink(missing_ok=True)
    stamp = "".join(f"{n} {f['sha256']} {f['bytes']}\n" for n, f in files.items())
    revision = hashlib.sha256(stamp.encode()).hexdigest()
    with tempfile.NamedTemporaryFile(mode="w", dir=output, delete=False, encoding="utf-8") as stream:
        json.dump({"schema": 1, "revision": revision, "files": files}, stream, sort_keys=True, separators=(",", ":"))
        stream.write("\n")
        temp = Path(stream.name)
    temp.chmod(0o644)
    os.replace(temp, output / "manifest.json")
    return revision

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--resources", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    args = p.parse_args()
    print("Native RegFund content edition", publish(args.resources, args.output))
