# Live Monroe Site BOM editor

The live editor keeps the **editable master** in the native Google Sheet
[Monroe Site BOM Live](https://docs.google.com/spreadsheets/d/1jzAxrOuChKzcCWCpYyI1FnN-D40pR_G1Pc30s1Cz46c/edit).
The Sheet and static export package are together in `G:\My Drive\SiteBOM`;
GitHub Pages is a read-only view. Shared editing is moving to the signed-in
WorkNeovi editor. The Sheet moved into that folder on 2026-11-05. Raw model
and drawing files remain outside the public GitHub repository.
The SiteBOM Drive folder is owner-only. The live Sheet has an unlisted
anyone-with-link viewer permission; it is not discoverable in Drive search.
Folder access is not granted across the company by default.

The Sheet starts with 301 Monroe items and 167 category paths from the October
25 Drive HTML export. Each save creates a new hidden `State_vN` tab; the visible
`Read Me` sheet explains the storage. `Meta` points at the current revision.
The bound Apps Script project is named **Monroe Site BOM Live API**. Its source
is versioned in `apps-script/LiveSiteBom.gs`.

## What editors can change

- Rename, add, remove, and drag items; change phases, work areas, groups,
  categories, units, listed and site quantities, checkoffs, specification,
  vendor, part number, owner, procurement method, and notes. Type category
  levels with ` > `; a slash inside a category name is ordinary text.
- Add, rename, and remove category paths; drag an item onto a category or
  another item. An empty category is stored but appears publicly after it
  contains an item. Category names display alphabetically.
- Edit additional item fields through the advanced JSON editor. These fields
  appear in **All item fields** on the public page. The permanent `lineId`
  cannot change because it joins source exports and revision history. Formula
  and evidence edits need review before purchasing.
- Form changes are applied automatically on Save or when selecting another
  item. If both the form and JSON have pending edits, apply one first so no
  edits are silently discarded.
- Restore a prior revision. Saves use the current revision number to reject
  conflicting edits; refresh and reconcile rather than overwriting another
  person's work.

The website loads the latest Sheet revision on page open. The WorkNeovi editor
uses the signed-in session; its backend derives the audit actor and sends a
private 64-character writer token to Apps Script after the writer is enabled.
The writer token stays with the signed-in editor backend and Apps Script. Apps
Script stores only a salted hash of the token and rejects anonymous writes.
The public site still exposes BOM data to any visitor, so do not put secrets
in item fields.

## Deployment and verification

The public web app is deployed at
`https://script.google.com/macros/s/AKfycbwAFM2SkdjoHYeUa_cEXY9WplqhjNyk5qbE1AsjA-mKXjDF2j0IEOYgvTqFOvQxxCbB/exec`.
On 2026-11-01, a direct public API read returned revision 6 with 301 items
and 167 categories. At that time, the Drive HTML and live Sheet had the same
301 item IDs and planning estimates, with two Sheet item descriptions or
specifications changed through the editor. On 2026-11-05, the live API returned
revision 8 with 300 items and 167 categories. The `site/index.html` fallback
has the same 300 item IDs; three live items have field differences from that
fallback (SHEET-001, SHEET-002, and SHEET-036).
`Meta.sourceHash` still uses the prior whole-HTML method, so its difference
from the current Drive file does not by itself prove a BOM item change. A
live website save has not been verified in that historical audit. On
2026-11-09, the WorkNeovi TEST viewer loaded revision 11 with 300 items, and
the GitHub Pages update removed the public PIN form. The Apps Script `/exec`
deployment now runs version 2 with token-only write authorization; a read
returned revision 11, 300 items, and 167 categories, and a legacy PIN-only
request was rejected. The writer token hash is not configured yet, so writes
remain disabled. Saving through WorkNeovi has not been verified. Source rows
reach the Sheet only after the writer token is configured on Apps Script and
the processor host and a reversible save and restore pass.

For migration to WorkNeovi-authenticated editing, the PIN-free public page and
Apps Script version 2 deployment are complete. The following credential and
write checks remain:

The deployed `Code.gs` retains the JSONP `doGet(e)`/`output_(value, e)` path
used by the current viewer and its strict
`siteBomCallback_[A-Za-z0-9]{8,64}` callback validation. Its token migration
was applied as a narrow patch to the live script.

1. A fresh 32-byte random writer token is already stored privately for the
   WorkNeovi TEST server and export sync. In the bound Apps Script project,
   open **Project Settings → Script
   properties**. Add `SITE_BOM_SETUP_WRITER_TOKEN` with this value, then run
   `configureWriterToken` once. It deletes the clear-text setup property and
   stores a salted hash. Do not put the value in chat, browser code, or Git.
2. Run `testReadState` from the editor. Grant access only to this bound Sheet
   if Google's authorization screen shows that scope. The test should report
   the current revision, at least 300 items, and at least 100 categories.
3. The existing **Web app** deployment runs version 2: execute as the owner;
   access **Anyone** for public reads. The same `/exec` URL remains in
   `config/live-site-endpoint.json`. The old six-digit PIN was rejected by the
   deployed version. The GitHub Pages editor now redirects to WorkNeovi.
4. Verify writes with an isolated TEST workbook and its own Apps Script web-app
   deployment and writer credential. Compare the configured TEST endpoint
   against the production read endpoint before enabling the TEST writer. The
   WorkNeovi TEST hostname can use the shared live Sheet, so a hostname check
   alone is insufficient. With TEST pointed at the isolated workbook, enable
   `SITE_BOM_WRITER_READY=1`, save one reversible change, verify readback and
   the revision activity entry, then restore and confirm the original data.
   Check that an anonymous user and a signed-in user without editing access
   receive a denial.
5. In Apps Script run `retireLegacyPin` to delete old PIN properties. Check for
   and disable any older public web-app deployments that still accept a PIN.
6. Release the WorkNeovi editor to production only after the TEST write and
   restore checks and the separate production release checks pass.

The Apps Script URL is public configuration. Never commit the writer token,
Script Properties, OAuth tokens, or the local encrypted token file.

## Automated source review

When a Monroe export is available, the processor reads it and the current shared
revision. It matches permanent line IDs and creates a private queue at
`G:\My Drive\SiteBOM\_Internal\Live BOM Review\Review.md`. The scheduled
Windows intake checks new exports and runs this comparison every 15 minutes
when the user session and Drive mount are available. The review can also be
run with `python scripts/review-shared-bom.py`. The manual command shares
the local review lock with the scheduled processor. Automated source review uses the read endpoint and
produces no Sheet writes. Use `--private-only` for processing without the
shared read.

The queue gives conflicts, missing rows or quantities, and new evidence their
own questions. A saved site quantity takes precedence when comparing the
published row. For example, a saved 50 mud mats and an export that says 30
remain 50 in the BOM and surface a question about the 30. A blank stays unknown,
zero stays zero, and different units go to review. Manually added rows
without a usable quantity also get a question. The report shows the phase
and work area so repeated item names can be identified by their row IDs.

Before the editor is verified, the report links to the public catalog and
leaves row IDs as plain text. Once production editing is released, verify that
its read and write paths use the same shared workbook as the source review.
Then set `SITE_BOM_REVIEW_EDITOR_URL` to
`https://workneovi.co/apps/site-bom/editor` to enable item links. Use the
source references and the existing row notes to record the reason for a decision.

The private `History` folder records when a shared revision or source hash
changed, with before and after values and the available revision timestamp and
actor. Repeated checks of the same revision and export leave the report and change
history alone. An observation can cover several
intervening revisions. The new Apps Script records each save and restore in its
own hidden state tab, with actor, timestamp, affected row IDs and changed
fields. The editor shows activity summaries once that Apps Script version and
the updated editor are deployed. Existing revisions remain restorable.

The public catalog can read the Sheet directly. Its Pages workflow also embeds
the current shared revision on publication and is scheduled twice per hour.
That hosted copy remains usable when a browser cannot reach Google. If the
workflow cannot fetch a valid revision, it fails before replacing the hosted
copy.

## Proposed next improvements

1. Put a **Needs review** tab next to the shared table. Show the saved value,
   proposed value, evidence link and question in one row. Offer **Keep site
   value**, **Accept evidence**, and **Ask for clarification**. Remember each
   decision against that evidence version so unchanged evidence stops returning
   to the open queue. Reopen it if the cited source, quantity, unit or scope changes.
2. Give each quantity a purpose. Track planned need, requested quantity,
   ordered quantity and received quantity independently, with the unit displayed
   beside each. For the mud-mat example, the row could retain a request for 50
   alongside a drawing count of 30 and show who approved the request and why.
   Require a short reason when accepting a proposal, removing a row, or
   overriding a quantity.
3. Index documents automatically and attach a specific file revision, sheet or
   page to each extracted candidate. Flag superseded drawings, ambiguous IDs,
   mismatched units, different scopes and missing source evidence before asking
   for approval. Keep Monroe's reviewed quantities independent of the other
   project exports.
4. Give authorized users an in-app history filtered by project, item and date.
   Show field-level before and after values and a revision comparison before
   restore. Keep an explicit connection status and verify a reversible save,
   readback and restore in TEST before enabling the shared writer on a live site.
