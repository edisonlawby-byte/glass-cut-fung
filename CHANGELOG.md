# Changelog

## v9 — automatic Google registration
- Verified Google users sign in without approval, with separate workspaces.
- Existing admin and approved Fung identities and records are preserved.
- Admin lists all registered accounts and can manage backups and feedback.

## v8 — two-account Vercel deployment
- Fixed admin and fung logins with private Vercel Blob storage and server permissions.
- Password recovery, server backups, downloaded exports and admin feedback replies.
- Clearer order introduction, yield breakdown, leftover savings and ranked layouts.
- Missing prices leave estimated profit pending and incomplete plans cannot be recorded as completed sales.
- Explicit import preserves previous device records.
- Requires the Vercel setup described in docs/VERCEL_SETUP.md.


## v6 — 17 Nov 2026
- New price setup per glass type: buy price per m² ↔ per sheet, margin % ↔ selling price per m²; order prices follow automatically.
- Fixed: markup had no effect when the per-sheet buy price was empty.
- Fixed: a false "Updated from another device" message when the app opened.

## v5 — 17 Nov 2026
- 💬 Feedback (idea / problem / question) with owner status and replies in Admin.
- Update notices: a "New version available — Refresh" banner driven by `meta/app`.

## v4 — 17 Nov 2026
- Private workspace per user saved to their Claude account; auto-save; sync across devices.
- Admin tab (owner only): list users, open or edit their data, backups, copy data.
- Hourly backups (last 8) with restore; copy or restore data as text; device-only fallback.
- Automatic piece price = selling price per m² × area, rounded up (default Rp 50).

## v3 — 17 Nov 2026
- Explicit ⚡ OPTIMIZE! with empty sheets beforehand; suggestion cards (least waste, fewer cuts, biggest leftover, leftovers first, new only).
- Leftover storage, offcut suggestions when saving a sale, using leftovers in new jobs.
- Collapsible order rows; the order starts with one item.

## v2 — 17 Nov 2026
- Order / Cut plan / Stock / Sales tabs; client request drives sheets needed vs stock.
- IDR currency, unit dropdown (mm / cm / m / inch), My products quick add.

## v1 — 17 Nov 2026
- First version: panels + stock sheets, guillotine optimizer, layouts, profit and sales log.
