# Google account access

Google is the only login provider. Google tokens are verified on the server using Google's official library, including audience, issuer and expiry checks. Login requests are bound to an expiring signed nonce cookie. The client never chooses its role.

The verified account edisonlawby@gmail.com is Admin. Its first Google subject is bound permanently to that role. Everyone else registers as pending and receives no session or access to business records. Admin approves one registration as the business user. Later strangers stay pending, and an existing approved user cannot be silently replaced.

Admin can view records, download JSON and sales CSV, reply to feedback and restore snapshots. Fung can access only his business workspace. Admin opens that workspace in view mode and explicitly enables editing.

App sessions use Secure, HttpOnly, SameSite=Strict cookies and expire after twelve hours. Requests must come from APP_ORIGIN. There are no app passwords or password reset endpoints. Account recovery uses Google.

Private Vercel Blob holds workspaces, pending registrations, identity bindings, feedback and up to eight snapshots per workspace. Conditional writes and per-workspace revisions reject conflicting saves. Snapshots are taken as saves occur, at most once an hour, plus manual admin snapshots. Before restoring, the current state is backed up.

Old browser records require an explicit import in the intended workspace. The old browser copy is preserved. Automated checks cover admin assignment, pending registration, approval, separation, forged credentials, origin checks, concurrent saves, feedback and restoration. Live Google integration needs a configured OAuth client.
