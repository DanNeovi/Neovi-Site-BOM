# Site BOM website

The public Monroe catalog is published from `site/` with GitHub Pages.
It reads the latest revision from the Monroe Google Sheet and is read-only.
Shared editing belongs in the signed-in WorkNeovi SiteBOM editor, with access
for the owner and named editors. See `docs/live-site-bom.md` for the current
deployment status and sync design.
It starts with all items across Site Setup, Foundation, Panels, and Finishing.
The checked-in HTML is a fallback snapshot of the generated HTML in
`G:\My Drive\SiteBOM`; the Drive folder remains the source for complete exports.
Franklin and Santa Rita project exports are excluded from this Monroe page.
Search, phase views, item details, printing, and the progress CSV work on the
public page. Once the WorkNeovi writer credential is configured and verified,
shared edits will save to the Sheet and appear on the public page when reloaded.

The Pages workflow embeds a verified shared revision twice per hour so the
catalog can show that revision even if the browser cannot reach Google. Check
the displayed revision and saved time when browsing a fallback copy.

The local processor automatically creates a private source review report and
change log. People apply approved changes through WorkNeovi. See
[the live BOM guide](docs/live-site-bom.md) for the conflict workflow.
The public `editor.html` is a handoff page. The signed-in WorkNeovi editor
source stays in `web/`.
