"""Merge the macOS publisher's verified cached text into the staged rule archive."""
import json
from pathlib import Path
import sqlite3
import sys
import zlib

resources, state = map(Path, sys.argv[1:])
docs = json.loads((state / "archive-index.json").read_text())
with sqlite3.connect(resources / "rulearchive.sqlite") as db:
    for url, key in sorted(docs.items()):
        text = (state / "article-text" / key).read_bytes()
        packed = zlib.compressobj(level=9, wbits=-15)
        blob = packed.compress(text) + packed.flush()
        db.execute("INSERT OR IGNORE INTO documents(url,length,body) VALUES(?,?,?)", (url, len(text), blob))
