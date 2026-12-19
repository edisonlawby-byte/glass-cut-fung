# Deploying Glass Cut & Profit

This update uses GitHub and Vercel only. It replaces Claude authentication and storage.

## Connect storage first

In the Vercel project, open Storage and create a Vercel Blob store with private access. Connect it to this project's Production environment. This supplies BLOB_READ_WRITE_TOKEN. Public Blob storage is unsuitable for these records.

## Set the account secrets

Open project Settings, then Environment Variables. Add these for Production.

| Name | Value |
| --- | --- |
| APP_ORIGIN | https://fung.edisonlawby.com |
| ADMIN_PASSWORD | A unique password you choose, 12–128 characters |
| USER_PASSWORD | A different password for Fung, 12–128 characters |
| SESSION_SECRET | A random secret of at least 32 characters |

Mark secrets as Sensitive if that setting is available. Never commit them to GitHub. Share Fung's password with him privately.

Only the APP_ORIGIN address accepts logins and writes. Use the custom domain after deployment. Logging in from a different .vercel.app address is intentionally rejected.

Optionally provision ADMIN_PASSWORD_HASH and USER_PASSWORD_HASH instead of plain password environment variables. Generate each using npm run password on your own machine. Password changes made inside the app are saved as scrypt hashes in private storage and take precedence over the initial environment passwords. If the admin loses access after changing their password, the project owner can rotate SESSION_SECRET, remove the admin override in private storage after taking an independent backup, and reset the configured admin password. This requires trusted project-owner access, not a public reset link.

## Upload and deploy

Merge the supplied source files into the GitHub repository. Preserve unrelated existing files. vercel.json sets the build command to node build.js and output directory to dist. Vercel installs the locked dependency and builds the page. No rewrite sends /api/app to index.html.

No default passwords are shipped. When setup is incomplete the app shows a sign-in screen with a setup message and refuses data access.

## First use

Sign in using admin and ADMIN_PASSWORD. Fung signs in using fung and USER_PASSWORD. Admin opens the recovery dashboard. Fung opens his order form. Both accounts are active. Neither can create more accounts.

The admin dashboard lists both accounts even before records are saved. Open Fung to view his workspace, then choose Enable editing only when you want to change it. Download all records as JSON or sales as CSV from this dashboard. JSON includes stock, leftovers, settings, orders, products and sales. CSV is intended for Excel.

## Preserve existing device records

The current deployed version saves records under glasscut-local-v4 in browser storage. This update leaves that copy untouched. Sign in on the same browser and origin where those records were entered. Open the intended workspace, open Settings and choose Import previous device records. Review the sales and leftover counts before confirming. The browser copy is retained. If importing into Fung's workspace as admin, enable editing first.

Records entered on a different domain or browser are separate. Export them there first. Imports never run automatically and never merge financial records silently.

## Recovery

Admin can reset Fung's password from the dashboard. This invalidates his existing sessions and preserves records. Either account can change its own password with its current password.

The server keeps up to eight snapshots per workspace. A snapshot is taken before a save when the previous snapshot is at least an hour old. This happens only when someone saves, not on a timer while the app is idle. Admin can create a manual snapshot or restore one. Restoration first saves the current workspace. These snapshots are stored in the same private Blob store, so keep independent downloaded JSON exports as well.

## Checks before inviting Fung

Run npm ci, npm test and npm run build. Test each login on the deployed custom domain. Save a small sample order, reload and check it persists. Confirm Fung does not see Admin. Confirm Admin can download Fung's records. Try password recovery and a backup restore using sample records, then import the real data. Local tests use a simulated store. A real private Blob connection still needs this deployed verification.

## Changes in this update

- Two fixed accounts, server-enforced roles, secure HTTP-only session cookies and persistent login throttling.
- Server-side revision checks prevent an older browser tab from silently overwriting newer records.
- Simpler order introduction, leftovers enabled for new orders, measured yield and comparisons between generated layouts.
- Incomplete cutting plans cannot be saved as completed sales. Missing prices leave job profit pending.
- Downloadable sales CSV and full workspace JSON, with spreadsheet formula protection for text fields.
- Feedback sent to admin, status updates and replies.
- Large device-only banner removed. Failed server saves show a useful error and a download option instead.
- Blade replacement remains a manual component of Other costs until Fung supplies a price and lifetime basis through Feedback. No wear rate is assumed.

The optimizer searches for good layouts. It does not prove a global minimum. Yield percentages describe the generated layout. Profit is the incremental job estimate, with reused glass treated as already purchased in an earlier job. It is not a full accounting valuation of inventory.
