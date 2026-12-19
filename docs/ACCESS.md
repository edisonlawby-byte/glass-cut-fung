# Account access

The Vercel version has exactly two accounts, admin and fung. Roles are fixed in lib/server.js. There is no public registration and no first-user promotion.

Fung can read and save only ws/fung and submit or read his own feedback. Admin can view both workspaces, export records, restore snapshots, reply to feedback and reset Fung's password. Frontend view mode prevents accidental edits when Admin opens Fung's workspace. Server access controls apply even if someone modifies the browser interface.

Vercel Functions authenticate requests using signed, Secure, HttpOnly, SameSite=Strict cookies. Requests must originate from APP_ORIGIN and use JSON. Sessions expire after twelve hours. Password changes invalidate existing sessions for that account. Login attempts are limited in persistent storage to eight attempts per account per fifteen-minute window.

Private Vercel Blob stores the two workspaces, feedback, scrypt password overrides, recovery history, snapshots and attempt counters. No Blob credential is sent to the browser. Conditional writes protect the single store against concurrent updates. Each workspace also has a revision. A stale save receives a conflict, leaves browser work available for download and requires a reload before further saves.

Snapshots are generated on the server. Fung cannot write snapshot paths, restore backups, set roles or reply to feedback. Initial passwords are provisioned as Vercel secrets by the project owner. There are no hardcoded or default credentials.

Old device-only records require explicit import into the intended account. Signing out clears the app's in-memory business records. The legacy browser copy is preserved until the owner removes it separately.

See VERCEL_SETUP.md for setup and recovery. Automated checks cover account isolation, cross-site requests, password resets, session expiry, stale saves, backup restoration and feedback permissions. Real Vercel integration must be checked after the private Blob store and secrets are connected.
