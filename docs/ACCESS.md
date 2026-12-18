# Admin / user separation

## How it works

The app runs as a Claude artifact and stores data with the artifact platform's `db` capability. Access is decided **on the server** by the rules in [`capabilities.json`](../capabilities.json), not by the page's code. Hiding the Admin tab is only a convenience; the rules are what actually protect the data.

| Path | What's stored | Owner (admin) | Each other user |
|---|---|---|---|
| `ws/<userId>` | That user's whole workspace (stock, prices, order, leftovers, products, sales, settings) | read + write **all** | read + write **own only** |
| `bk/<userId>` and `bk/<userId>/snaps/s0…s7` | Backup index and up to 8 hourly snapshots | read + write all | own only |
| `fb/<userId>` | That user's feedback items (status, owner reply) | read + write all | own only |
| `meta/app` | App version and release notes for update notices | read + write | read only |

Each prefix rule (`ws`, `bk`, `fb`) is set to `owner`, so nobody except the artifact's owner can see other people's documents. The `{self}` rule gives each signed-in user at Contributor level or higher read and write access to their own document. An Editor holds `admin` level, which is still below `owner`, so even an Editor can't read other users' data.

## Who can save

On a personal plan, people outside your organization can only write if they are:
1. **invited by email as Editor**, and
2. the artifact is **not also shared by public link** (otherwise outside visitors drop to view-only).

Viewers, Commenters, public-link visitors and signed-out visitors can't save to the server. The app detects this and switches to device-only mode with an explanation.

## Inviting someone
1. Open the artifact and tap **Share**.
2. Set General access to invited people only (public link off).
3. Invite them by email as **Editor**.
4. They open the link signed in to Claude, and their own empty workspace is created.

## Verification

**Automated test.** `tests/separation.test.py` runs the real page in headless Chrome against a mock store (`tests/mock-claude.js`) that enforces the same rules. It checks 16 things. Result on 18 Dec 2026: **16/16 passed**.

- A user has no Admin tab, sees only their own data, can't read, list or write anyone else's workspace or feedback, and can't change `meta/app`.
- The owner sees every user and all feedback, can open and edit a user's data (edits go into that user's workspace, not the owner's), and their own data stays untouched while doing so.
- View-only and signed-out visitors fall back to device-only mode.

**Live check on the real database (18 Dec 2026),** using the platform's role emulation:
- As **owner**: `ws` lists both workspaces (owner + one invited user).
- As **admin/Editor level**: `ws` lists only the caller's own workspace; the other user's document is invisible.
- As **Contributor level**: `fb` lists nothing that isn't the caller's own.

## Caveats
- An Editor can publish new versions of the page, including looser rules. Only invite people you trust.
- The owner (and Claude, acting for the owner) can read every workspace. That is the intended recovery path.
- A copy hosted outside Claude (e.g. GitHub Pages) has no `db` or `user` capability, so it runs in device-only mode with no separation. Running standalone would need a separate backend (e.g. Firebase Auth + Firestore rules mirroring the table above).
