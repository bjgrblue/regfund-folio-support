#!/usr/bin/env bash
# Run from a checked-out main branch of the static publishing repository.
set -euo pipefail
if [[ $# -ne 1 ]]; then echo "Usage: $0 /path/to/RegFund Folio/Resources" >&2; exit 2; fi
resources="$(cd "$1" && pwd)"
repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo"
if [[ "$(git branch --show-current)" != main ]]; then echo 'Check out main before publishing an editorial update.' >&2; exit 1; fi
if [[ -n "$(git status --porcelain)" ]]; then echo 'Commit or set aside existing working tree changes before publishing.' >&2; exit 1; fi
git pull --ff-only origin main
PYTHONDONTWRITEBYTECODE=1 python3 publisher/update_editorial.py "$resources"
git add -A -- publisher/editorial.json publisher/editorial-objects
if ! git diff --cached --quiet; then
  git commit -m 'Update RegFund editorial resources'
fi
git push origin main
