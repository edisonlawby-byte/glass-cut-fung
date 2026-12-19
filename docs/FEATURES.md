> Vercel v8 replaces the Claude-specific hosting, access and storage behavior described below. See [VERCEL_SETUP.md](VERCEL_SETUP.md) and [ACCESS.md](ACCESS.md) for the current account system.

# Glass Cut & Profit — Feature Specification

This document lists every function of the app as agreed during development, so future changes can be checked against it. Terms in *italics* are the words used on screen.

---

## 1. Purpose

A phone-first tool for a small glass-cutting business:

1. Take a **client's order** (pieces and sizes).
2. **Optimize** how those pieces are cut from stock glass sheets and from stored leftover pieces.
3. Show how many **sheets are needed** compared with stock, and what the job **earns**.
4. Record the job as a **sale**, update stock, and **store reusable offcuts**.
5. Track **revenue and profit** over time.
6. Let several people use it, each with **private data**, while the **owner (admin)** can see and repair everyone's data.

Default settings: currency **IDR (Rp)**, unit **cm**, glass **5mm Clear 244 × 122 cm**.

---

## 2. Screens (bottom navigation)

| Tab | Who sees it | What it is for |
|---|---|---|
| *Order* | everyone | Enter the client request |
| *Cut plan* | everyone | Optimize and view cutting layouts, profit, save as sale |
| *Stock* | everyone | Glass types and prices, leftover storage, saved products |
| *Sales* | everyone | Sales history and profit reports |
| *Admin* | **owner only** | Manage all users' data, backups and feedback |

Header buttons: save status, 💬 *Feedback*, ⚙ *Settings*.

---

## 3. Order (client request)

- **Client details:** *Client*, *Date*, *Note*. *New order* clears the order (tap twice to confirm).
- **Pieces to cut:**
  - The order starts with a single *Item 1*; *+ Add piece* sits directly below the list.
  - Each piece has an optional name, *Length × Width*, *Glass* type, *Qty* (− / + stepper) and price.
  - A finished piece collapses to a one-line row (name, size, glass, qty stepper, line total). Tap the row to edit it, and tap *✓ Done* to collapse it again.
  - ☆ saves the piece to *My products*. × removes it.
- **Pricing:**
  - Choose *Per piece* or *Per m²*.
  - **Automatic price (AUTO):** price per piece = the glass type's selling price per m² × piece area, rounded up to the rounding step in Settings (default Rp 50). Example: 100 × 25 cm at Rp 95.000/m² = Rp 23.750. The working is shown under the field.
  - Typing a price switches that piece to a **manual** price. *↺ use auto* switches it back.
  - The automatic price updates when the size, glass type or glass price changes.
- **Quick add:** buttons for each saved product. Tapping one adds the piece, or adds 1 to its quantity if it's already in the order.
- **Other costs** (labour, delivery…) are taken off the job profit.
- **Summary bar** above the navigation: number of pieces, m², revenue, and profit once the order has been optimized. Tap it to open *Cut plan*.

---

## 4. Cut plan

### 4.1 Before optimizing
- *Which glass to use?*: **✦ New sheets only** or **↺ Leftovers + new**.
  - With leftovers on, the stored leftover pieces that match the order's glass types are listed with checkboxes, so you choose which ones this job may use.
  - *+ Add leftover glass from a previous project* adds a leftover piece on the spot.
- Large **⚡ OPTIMIZE!** button at the top, showing pieces, m² and glass types.
- Until you optimize, the page shows an **empty sheet** for each glass type.
- If the order, glass or settings change after optimizing, a warning asks you to optimize again.

### 4.2 Suggestions
After *OPTIMIZE!* several layouts are offered as cards. Each card shows new sheets, leftovers used, % used, number of cuts and the area to keep:

| Option | Goal |
|---|---|
| ♻ *Least waste* | Fewest sheets, with offcuts kept together in one place |
| ✂ *Fewer cuts* | Fastest to cut, using the same glass where possible |
| ▣ *Biggest leftover* | Leaves the largest reusable piece |
| ↺ *Use leftovers first* | Uses stored leftovers before new sheets (leftover mode only) |
| ✦ *New glass only* | Ignores leftovers, for comparison (leftover mode only) |

Options that produce the same layout are merged into one card.

### 4.3 Result for the chosen suggestion
- **Tiles:** *New sheets*, *Glass used %*, *Profit* with margin, *Leftover to keep*.
- **Glass you need:** for each glass type, sheets needed against *Sheets in stock*:
  - green *In stock ✓ (40 → 38 left)*
  - red *Short N* with the cost of buying the missing sheets
  - *stock not tracked* if no stock number was entered
  - Leftovers used are listed as *Free ✓ (already paid)*.
  - Pieces bigger than any sheet are flagged.
- **Job profit:** revenue − new glass cost − other costs = profit. Leftovers cost Rp 0. Also shows *Scrap value* (offcuts too small to keep).
- **✓ Save as sale** (see §7).
- **Sheet layouts:** one card per sheet. Identical sheets are grouped as *same cut ×N*, and leftovers are labelled *↺ reused*.
  - Pieces are coloured per order line and labelled with their width (top) and height (left), plus the name if there's room.
  - **Offcuts to keep:** teal dashed outline labelled *keep L×W*.
  - **Scrap:** hatched.
  - A cut list (e.g. *8× Item 1 42.5×32.5*), *Keep:* sizes, and counts of pieces and cuts.
  - Tap a sheet to enlarge it, with − / + zoom.
- **Per piece table:** glass cost per piece (sheet cost shared by area, waste included) and profit per piece.
- *🔍 Still too much waste? Search deeper* runs a longer search.

### 4.4 Optimizer rules (`src/optimizer.js`)
- **Guillotine cuts only.** Glass is scored and snapped edge to edge, so every cut runs right across the piece being cut.
- Two methods run, and the better result is kept:
  1. **Strip/shelf packing** with a knapsack fill for each strip (rows of pieces, with stacking inside a column), tried both horizontally and vertically, with look-ahead on the first strip.
  2. **Guillotine heuristics:** 6 sort orders × 4 fit rules × 6 split rules, plus a random-swap local search.
- Fills sheet by sheet, choosing the fullest layout from any method.
- Options: blade/cut thickness (kerf), edge trim on each side, allow rotation (off for patterned glass).
- **Leftovers** are tried before new sheets (priority tiers) and cost nothing.
- Touching free areas are **merged** into larger offcuts. Only offcuts at least *Keep leftovers at least* wide (default 10 cm) count as reusable.
- Ranking: fewest unplaced pieces → least **new** glass area → least total area → then depends on the goal (waste: concentration; cuts: cut count; biggest leftover: largest free rectangle).
- Reference result for the original test order (5 sizes, 40 pieces, 244×122 sheets): **2 sheets, first sheet 95.4% used**. The previous tool managed 94%.

---

## 5. Stock

### 5.1 New glass sheets (per glass type)
- *Glass spec* (thickness / colour / type, e.g. "5mm Clear"), *Sheet length × width*, and *Sheets in stock* (stepper; blank = not tracked).
- **Prices, in the order agreed with the user:**
  1. **① Buy price (harga beli):** *Per m²* and *Per sheet*. Type either one and the other is calculated from the sheet size. Calculated fields have a dashed border.
  2. **② Margin & selling price (harga jual):** *Margin %* and *Selling price / m²*. Type either one and the other is calculated.
     - Margin % is added on top of the buy price: Rp 40.000 + 30% = Rp 52.000/m².
  3. A summary line shows the full calculation and the profit per m².
  4. **③ Order prices** = selling price × piece area (automatic, see §3).
- Stock value (sheets × buy price per sheet) is shown in the section header.

### 5.2 Leftover glass (offcut storage)
- Stored automatically when a sale is saved (see §7), or added by hand.
- Each piece has a glass type, *Length × Width*, *Pieces* (qty), a note (where it came from, chips…) and a date.
- Collapsed rows; tap one to edit.
- **Odd shapes:** enter the largest clean rectangle that can still be cut from the piece.
- Header shows the total leftover area.

### 5.3 My products
- Sizes you sell often: name, L × W, glass type, and an optional *Fixed price* (leave empty to use the automatic m² price).
- They appear as quick-add buttons on *Order*.

---

## 6. Sales

- Tiles: *Total revenue*, *Total profit* with margin, *This month*, *Costs* (new sheets used).
- *By month* bar chart of revenue and profit over the last 12 months.
- *Sales log*: client, date, items, revenue, cost and profit. *Edit* and *Delete* (tap twice to confirm).
- *+ Add* records a sale by hand.
- *Copy as CSV* copies the log for pasting into Excel or Google Sheets.

---

## 7. Save as sale (from Cut plan)

The form opens filled in from the chosen layout: client, date, items (with unit), revenue, glass cost, other costs and new sheets used. Everything can be edited. Toggles:
- **Take new sheets out of stock** (when stock is tracked)
- **Remove used leftovers from storage**
- **Leftover glass to keep:** every reusable offcut is listed with a checkbox and an editable L × W. *+ Add another piece* adds one. Ticked pieces go to leftover storage, noted "From <client> <date>".
- **Start a new empty order after saving**

After saving, the app opens *Sales* and saves straight away.

---

## 8. Settings (⚙)

- *Currency*: IDR (default), TWD, USD, SGD, MYR, JPY. Changing it only changes the symbol; prices are not converted. Money uses the local format (Rp 1.500.000).
- *Measurement unit*: mm, cm, m or inch. Sizes are stored in mm and converted on screen, so switching unit never loses accuracy.
- *Cut thickness*, *Edge trim / side*, *Keep leftovers at least this wide*, *Round automatic piece prices up to* (none / 1 / 10 / 50 / 100 / 500 / 1.000), *Allow rotating pieces*.
- *Your data*: *Backups & restore*, *Copy data as text*.
- The app version is shown at the bottom.

---

## 9. Accounts, saving and backups

- Every signed-in user has a **private workspace** saved to their Claude account. It saves automatically about one second after a change, so there is no Save button. The status shows *✓ Saved*, *Saving…* or *⚠ Not saved — will retry* (tap to retry).
- New users start with a **clean template**: no products, prices or sales.
- **Several devices:** changes made on another device appear automatically, applied once you stop typing.
- **Backups:** a snapshot is taken at most once an hour, and the last **8** are kept. Each user can restore their own from Settings; the owner can restore anyone's. Restoring backs up the current data first, so a restore can be undone.
- **Copy data as text / Restore from text** for a manual backup.
- **Device-only mode:** used when not signed in, when the person lacks save permission, or when storage can't be reached. A yellow banner explains why, and data is kept on the device.
- **Size limit:** one workspace document can hold up to 256 KB. The app warns at about 200 KB (copy old sales to Excel and clear them).

---

## 10. Admin (owner only)

- **Feedback** inbox at the top, with a count of new items on the tab badge (see §11).
- **People using this app:** each person's name, last saved time, size, number of sales, revenue, glass types and leftovers.
  - *Open*: work inside that person's data. A banner says *You're managing <name>'s data*, with *Back to mine*. Edits save into their account.
  - *Backups*: list and restore that person's snapshots.
  - *Copy data*: copy their data as text.
- **Give someone access:** step-by-step instructions (see `docs/ACCESS.md`).

---

## 11. Feedback

- 💬 in the header. Types: *💡 Idea*, *🐞 Problem*, *❓ Question*, plus the text. The current page is attached automatically.
- Users see their own feedback with its status and the owner's replies.
- The owner sees everyone's feedback in Admin and can set *New / Planned / Done ✓ / Won't do* and write a reply.
- To process feedback, tell Claude **"read user feedback and improve"**. Claude reads the `fb/*` documents directly.

---

## 12. Update notices

- The page contains `APP_VERSION` (currently **6**). The database document `meta/app` holds `{version, notes}`.
- When `meta/app.version` is higher than the running page's version, open pages show a green banner: *New version available — <notes> — Refresh*. Unsaved changes are saved before reloading, and *✓ Updated to the latest version* appears afterwards.
- **For every release:** raise `APP_VERSION` in `src/app.js`, build, publish, then write `meta/app` with the new version and notes.

---

## 13. Change requests log (from users)

| Date | Request | Result |
|---|---|---|
| 17 Nov | Show money in IDR; unit dropdown (mm/cm/m) | Done |
| 17 Nov | Enter the client request; the app calculates the stock needed | *Order* tab and *Glass you need* check |
| 17 Nov | Start with one item; Add piece below it | Done, with collapsible rows |
| 17 Nov | Empty sheets until *OPTIMIZE!*, button at the top | Done |
| 17 Nov | More optimize options | Suggestion cards (§4.2) |
| 17 Nov | Leftover storage; edit leftover spec; use leftover glass from old projects | §5.2, §4.1, §7 |
| 17 Nov | Friend: price per piece calculated automatically | Automatic m² price (§3) |
| 17 Nov | Separate front end (users) and back end (admin) | Private workspaces and Admin tab |
| 17 Nov | Feedback area for users | §11 |
| 17 Nov | Notify users when an update needs a refresh | §12 |
| 17 Nov | Friend: markup did nothing; enter buy price per m² → per sheet; margin → selling price → order | §5.1 (v6) |

---

## 14. Known limits

- Offcuts are stored as rectangles only.
- The admin/user separation is provided by Claude's artifact platform (see `docs/ACCESS.md`). A copy of `dist/index.html` hosted anywhere else runs in device-only mode, with no logins or admin.
- Editors can publish new versions of the page itself, so only trusted people should be invited.
