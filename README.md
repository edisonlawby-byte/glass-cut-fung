# Glass Cut & Profit

A phone-friendly glass cutting and resource management app for two accounts.

- admin manages support, exports and recovery.
- fung manages his business workspace.

The website runs on Vercel. A Vercel Function authenticates users and saves data in private Vercel Blob storage. GitHub holds the source code only.

Run npm ci, npm test and npm run build. The build generates dist/index.html. Vercel configuration lives in vercel.json.

Read docs/VERCEL_SETUP.md before deploying. This release requires a private Blob connection and account secrets in Vercel. It cannot authenticate using Claude.

Account preview.html is a separate demonstration with fictional data and mocked requests. It is not part of the production build and does not exercise server security. Enter admin or fung and any test password there. No real data belongs in the preview.

The optimizer compares generated cutting layouts, prioritizing complete orders and fewer new sheets. Saved leftovers carry forward when recording a sale. Profit estimates include new glass and manually entered other costs. Blade costs can be entered under Other costs while feedback establishes a future wear calculation.

Archived source files are historical copies and are never read by the build.
