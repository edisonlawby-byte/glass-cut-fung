# Glass Cut & Profit

A phone-friendly glass cutting and resource management app for two accounts.

- edisonlawby@gmail.com signs in with Google as Admin.
- The friend registers with Google and gets business access after Admin approval.

The website runs on Vercel. A Vercel Function authenticates users and saves data in private Vercel Blob storage. GitHub holds the source code only.

Run npm ci, npm test and npm run build. The build generates dist/index.html. Vercel configuration lives in vercel.json.

Read docs/VERCEL_SETUP.md before deploying. This release requires a private Blob connection and account secrets in Vercel. Google is the only sign-in option. No app passwords are used.

The optimizer compares layouts, prioritizes complete orders and reuses stored glass. Blade costs can be included under Other costs while Feedback establishes a future wear calculation.

Archived files are never used by the build.
