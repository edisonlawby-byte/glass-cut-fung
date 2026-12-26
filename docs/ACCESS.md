# Google account access

Google is the only login provider. Google tokens are verified on the server using Google's official library, including audience, issuer and expiry checks. Login requests are bound to an expiring signed nonce cookie. The client never chooses its role.

The verified account edisonlawby@gmail.com is Admin. Its first Google subject is bound permanently to that role. Every other verified Google identity automatically receives a separate private workspace keyed to its stable Google subject. No approval is required. The previously approved Fung identity retains its existing workspace; an unbound legacy workspace is reserved for admin recovery, never auto-assigned. Former pending registrants receive new workspaces on sign-in.

Admin can view records, download JSON and sales CSV, reply to feedback and restore snapshots. Regular users can access only their own workspaces. Admin opens another workspace in view mode and explicitly enables editing.

App sessions use Secure, HttpOnly, SameSite=Strict cookies and expire after twelve hours. Requests must come from APP_ORIGIN. There are no app passwords or password reset endpoints. Account recovery uses Google.

Private Vercel Blob holds workspaces, identity bindings, feedback and up to eight snapshots per workspace. Conditional writes and per-workspace revisions reject conflicting saves. Snapshots are taken as saves occur, at most once an hour, plus manual admin snapshots. Before restoring, the current state is backed up.

Old browser records require an explicit import in the intended workspace. The old browser copy is preserved. Automated checks cover admin assignment, automatic registration, legacy account preservation, separation, forged credentials, origin checks, concurrent saves, feedback and restoration. Live Google integration needs a configured OAuth client.
