# Glass Cut & Profit

A phone-first web app for a small glass business. It takes client orders, optimizes how pieces are cut from glass sheets and stored leftovers, checks the stock needed, works out prices and profit, and keeps a sales log. Each user's data is private, and the owner gets an admin view.

**Live app:** runs as a Claude artifact (private link, shared by email invite). The data lives in the artifact's database, not in this repo.

## Docs
- [`docs/FEATURES.md`](docs/FEATURES.md): full feature specification and change-request log
- [`docs/ACCESS.md`](docs/ACCESS.md): how the admin / user separation works and how it was verified
- [`CHANGELOG.md`](CHANGELOG.md): version history

## Project layout
```
src/optimizer.js      Cutting optimizer (guillotine + strip/knapsack, leftovers, offcut merging)
src/app.js            The app: UI, pricing, storage, backups, admin, feedback, update notices
src/style.css         Styles (light + dark)
src/seed-state.json   Starter data for the owner's first visit
capabilities.json     Claude artifact capabilities and db access rules (the security model)
build.js              Combines src/ into dist/index.html
dist/index.html       The single self-contained page that is published
tests/                Mock of Claude's db/user capabilities + end-to-end separation test
```

## Build
```bash
node build.js              # writes dist/index.html
```
The build of this commit is byte-identical to the live published page (version 6).

## Test
```bash
pip install playwright && python -m playwright install chromium
node build.js && python tests/separation.test.py
```

## Releasing a new version
1. Make the change in `src/`, and raise `APP_VERSION` in `src/app.js`.
2. `node build.js`, then run the tests.
3. Publish `dist/index.html` to the artifact. If the rules changed, declare `capabilities.json` first.
4. Write `meta/app` = `{ "version": <new>, "notes": "<what changed>" }` so open pages show the Refresh banner.
5. Update `CHANGELOG.md` and `docs/FEATURES.md`.

## Running outside Claude
Opening `dist/index.html` directly or from GitHub Pages works in **device-only mode** (data saved in the browser, with no logins, admin or feedback). Accounts and separation need Claude's artifact platform, or a replacement backend.
