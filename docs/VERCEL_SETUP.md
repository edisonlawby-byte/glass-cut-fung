# Google-only deployment

The project uses GitHub and Vercel with Google as the identity provider. No third-party database or authentication vendor is required.

## Google setup

In Google Cloud Console, create or select a project. Configure Google Auth Platform branding and audience for the Glass Cut & Profit app. Create an OAuth client with application type Web application. Add https://fung.edisonlawby.com as an authorized JavaScript origin. The app uses Google's JavaScript callback, so it does not need a redirect URI or client secret. If Google requires test users, add the admin and intended user or publish the consent configuration when appropriate.

Copy the public OAuth client ID into the Vercel environment variable GOOGLE_CLIENT_ID. Never use someone else's client ID. Add the same authorized origin if the domain changes.

## Vercel configuration

Connect a private Vercel Blob store. Set APP_ORIGIN to https://fung.edisonlawby.com, ADMIN_EMAIL to edisonlawby@gmail.com, and SESSION_SECRET to a random value with at least 32 characters. BLOB_READ_WRITE_TOKEN is supplied by the store connection. Set GOOGLE_CLIENT_ID after creating the Google OAuth client. Redeploy after environment changes. Login is unavailable until configuration is complete.

vercel.json builds with node build.js and serves dist. api/app.js remains a separate Vercel Function. Use the custom domain to sign in because requests from other origins are rejected.

## Register users

The designated admin signs in as before. Any other verified Google account signs in with its own account and automatically receives an independent workspace. No application-level approval is required. Existing approved Fung records stay with the original Google identity. Google itself must allow the account to sign in; if the OAuth audience is still in testing mode, configure external production access in Google Cloud Console as appropriate.

## Import old device data

Use the same browser and domain that held the old records. Open the intended workspace, enable editing if viewing it as admin, open Settings and select Import previous device records. Review counts before confirming. The old browser copy is retained. Download independent JSON backups periodically. JSON includes all workspace data, while CSV exports sales for Excel.

## Verification

Run npm ci, npm test and npm run build. Then verify the real Google sign-in on the deployed custom domain, automatic registration, isolation between users, saving across reloads and an export. Test snapshot restore with sample data before importing real records. Server tests use a simulated store and injected Google verifier. No visual browser testing is claimed.

## Cutting and costs

Layouts found are ranked by completeness, fewer new sheets and less scrap. The yield display measures the generated plan and does not prove a global minimum. Incomplete plans cannot be saved as complete sales, and missing prices leave profit pending. Reused glass is treated as already purchased on an earlier job. Blade costs remain a manual part of Other costs until the friend supplies a replacement price and lifetime basis through Feedback.
