# RegFund content publication

GitHub Actions refreshes the public research feeds every four hours, on a push to main, and on manual dispatch. GitHub Pages must use **GitHub Actions** as its source. The runner uses a universal Intel and Apple Silicon macOS 15 binary built from the same feed parsers as the app. Both clients receive a single validated edition. Pages uploads only the explicit public asset list and generated content.

From a clean checkout of the public publishing repository, publish reviewed changes from the private app with one command:

```sh
publisher/publish-editorial.sh "/absolute/path/to/RegFund Folio/Resources"
```

The command validates the 15 public resources, shares existing content-addressed files where possible, and pushes the new editorial manifest and any missing objects to main. Edit the source resources once in the private workspace. To stage the same publication for review without pushing, run `python3 publisher/update_editorial.py "/absolute/path/to/RegFund Folio/Resources"`.

Each run restores the previous successful inventory from the dedicated `regfund-inventory` branch. Its first run uses the reviewed baseline alongside the last verified feed inventory checked into `publisher/bootstrap`. A failed upstream source keeps its saved records. A validation failure stops the deployment. The detached state worktree includes source text and prior immutable data for open readers. The runner uses the repository's built-in token to update that branch and the Pages deployment, with no credentials needed for the SEC sources.

For an offline replay on macOS 15 or later, run `python3 publisher/cloud.py --state /tmp/regfund-state --output /tmp/regfund-public --offline` with a fresh output directory. Python must include SQLite FTS5. Regenerate the runner binary from the private native parser sources when those parsers change. UI assets in the public repository are maintained separately from editorial resources.

News keeps the original source title and URL. Add reviewed headlines, short summaries, filing details and source links to `news_briefs.json`, keyed by Federal Register document number or full SEC press release URL. For missing abstracts, the refresh checks the single-document Register text and GovInfo, or the SEC press release. Successful extractions are reused only for the same URL, title and publication date. Unsupported items stay linked to their source and retry on later runs. Offline builds make no requests. Run the publisher tests with `python3 -B -m unittest discover -s publisher`.
