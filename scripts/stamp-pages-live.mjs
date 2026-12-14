import fs from 'node:fs/promises';
import { indexItems } from '../src/live-bom-review.mjs';

const [page, stateFile] = process.argv.slice(2);
if (!page || !stateFile) throw new Error('Provide the Pages index and a verified Apps Script read.');
const live = JSON.parse(await fs.readFile(stateFile, 'utf8'));
if (!Number.isSafeInteger(live.revision) || live.revision < 1 ||
    !Number.isFinite(Date.parse(live.updatedAt)) || !Array.isArray(live.categories)) {
  throw new Error('Apps Script did not return a valid published revision.');
}
indexItems(live.items);
const html = await fs.readFile(page, 'utf8');
const pattern = /(<script id="snapshot" type="application\/json">)([\s\S]*?)(<\/script>)/;
const packageSnapshot = html.match(pattern);
if (!packageSnapshot) throw new Error('The Pages index has no embedded catalog.');
const snapshot = JSON.parse(packageSnapshot[2]);
if (snapshot.publishedRevision > live.revision) throw new Error('The Sheet returned an older revision.');
snapshot.items = live.items;
// Only existing public item data and revision metadata belong in the site artifact.
snapshot.publishedRevision = live.revision;
snapshot.publishedAt = live.updatedAt;
const json = JSON.stringify(snapshot).replaceAll('<', '\\u003c');
await fs.writeFile(page, html.replace(pattern, (_whole, start, _old, end) => start + json + end));
console.log(`Prepared public Site BOM revision ${live.revision} with ${live.items.length} items.`);
