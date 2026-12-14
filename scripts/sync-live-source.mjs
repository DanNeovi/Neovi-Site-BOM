import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceItemsHash } from '../src/live-source-hash.mjs';
import { indexItems, observedChanges, reviewSource } from '../src/live-bom-review.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(root, 'config/live-site-endpoint.json'), 'utf8'));
if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(config.url ?? '')) {
  throw new Error('Configure the live Google Apps Script endpoint first.');
}
const drive = process.env.SITE_BOM_DRIVE_ROOT ||
  (process.platform === 'win32' ? 'G:\\My Drive\\SiteBOM' : '');
if (!drive && !process.env.SITE_BOM_DRIVE_HTML) throw new Error('Set SITE_BOM_DRIVE_ROOT for this processor.');
const sourcePath = process.env.SITE_BOM_DRIVE_HTML || path.join(drive, 'NeoviBOM.html');
const destination = process.env.SITE_BOM_REVIEW_DIR || path.join(drive || path.dirname(sourcePath), '_Internal', 'Live BOM Review');
const history = path.join(destination, 'History');
const html = await fs.readFile(sourcePath, 'utf8');
const match = html.match(/<script id="snapshot" type="application\/json">([\s\S]*?)<\/script>/);
if (!match) throw new Error('The Drive HTML has no Site BOM snapshot.');
const snapshot = JSON.parse(match[1]);
indexItems(snapshot.items);
const endpoint = new URL(config.url);
endpoint.searchParams.set('mode', 'read');
async function readShared() {
  const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
    .catch(() => null);
  if (response) {
    if (!response.ok) throw new Error('Google Sheet read failed: ' + response.status);
    return response.json();
  }
  // Use the host HTTP client when Node cannot connect through its network stack.
  const { stdout } = await promisify(execFile)('curl', [
    '--fail', '--silent', '--show-error', '--location', '--proto', '=https',
    '--proto-redir', '=https', '--max-time', '20', endpoint.href,
  ], { maxBuffer: 12_000_000, windowsHide: true });
  return JSON.parse(stdout);
}
const live = await readShared();
if (!Number.isSafeInteger(live.revision) || live.revision < 1 || !Number.isFinite(Date.parse(live.updatedAt))) {
  throw new Error('Google Sheet did not return a valid shared revision.');
}
indexItems(live.items);
const hash = sourceItemsHash(snapshot.items);
const stateFile = path.join(destination, 'Last observed.json');
const previous = await fs.readFile(stateFile, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (previous && live.revision < previous.revision) throw new Error('Shared BOM returned an older revision. Try again.');
const questions = reviewSource(live.items, snapshot.items);
const now = new Date().toISOString();
const changed = !previous || previous.revision !== live.revision || previous.hash !== hash;
const changes = changed ? {
  checkedAt: now, revision: live.revision, savedAt: live.updatedAt, actor: live.actor ?? null,
  previousRevision: previous?.revision ?? null, sourceFile: path.basename(sourcePath), sourceHash: hash,
  sharedChanges: previous ? observedChanges(previous.liveItems, live.items) : [],
  sourceChanges: previous ? observedChanges(previous.sourceItems, snapshot.items) : [],
  questions,
} : null;

async function writeAtomic(file, contents) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, contents, 'utf8');
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

await fs.mkdir(history, { recursive: true });
let latestActivity = previous?.latestActivity ?? null;
if (previous && !latestActivity) {
  const initialEvent = [previous.revision, previous.hash, 'initial'].join('-') + '.json';
  if (await fs.stat(path.join(history, initialEvent)).then(entry => entry.isFile()).catch(() => false)) {
    latestActivity = initialEvent;
  }
}
if (changes) {
  // The immediately preceding observation is part of the key so a changed export
  // returning to a previous state can still generate a new event.
  const eventKey = [live.revision, hash, previous?.checkedAt?.replaceAll(/\W/g, '') ?? 'initial'].join('-');
  latestActivity = eventKey + '.json';
  const eventFile = path.join(history, latestActivity);
  // A failed run can safely regenerate the same observation from the old state.
  await writeAtomic(eventFile, JSON.stringify(changes, null, 2) + '\n');
}
const cell = value => String(value ?? '').replaceAll('|', '\\|').replaceAll(/[\r\n]+/g, ' ');
const show = (entry, unit) => entry ? cell([entry.value, unit].filter(value => value != null).join(' ')) + ' (' + cell(entry.basis) + ')' : 'Unknown';
const headings = {
  'quantity-conflict': 'Quantity conflicts',
  'unit': 'Unit conflicts',
  'new-row': 'New source items',
  'missing-source': 'Missing source rows',
  'new-quantity': 'New quantity evidence',
  'missing-quantity': 'Missing quantity evidence',
};
const sections = Object.entries(headings).flatMap(([type, title]) => {
  const rows = questions.filter(question => question.type === type);
  if (!rows.length) return [];
  return [`## ${title} (${rows.length})`, '',
    '| Item | Saved in Site BOM | Found in export | Question |',
    '| --- | --- | --- | --- |',
    ...rows.map(q => {
      const label = cell(q.id);
      const item = type === 'new-row' ? label : `[${label}](https://workneovi.co/apps/site-bom/editor#${encodeURIComponent(q.id)})`;
      const detail = q.evidenceDetails ? ` · ${cell(q.evidenceDetails).slice(0, 160)}` : '';
      return `| ${item} · ${cell(q.name)} | ${show(q.saved, q.liveUnit)} | ${show(q.evidence, q.sourceUnit)}${detail} | ${cell(q.question)} |`;
    }), ''];
});
const activity = changes ?? (latestActivity
  ? await fs.readFile(path.join(history, path.basename(latestActivity)), 'utf8').then(JSON.parse)
  : null);
const localDate = new Intl.DateTimeFormat('en-US', {
  timeZone: process.env.SITE_BOM_TIME_ZONE || 'America/Los_Angeles',
  dateStyle: 'medium', timeStyle: 'short',
});
const reportDate = value => localDate.format(new Date(value));
const changeSections = activity ? [
  '## Latest recorded activity', '',
  `Observed ${reportDate(activity.checkedAt)} · revision ${activity.revision}` +
    (activity.previousRevision ? ` · previous observation ${activity.previousRevision}` : ' · first observation'),
  '', `[Open the complete activity record](History/${latestActivity})`, '',
  ...(activity.previousRevision ? [['Shared BOM', activity.sharedChanges], ['Export evidence', activity.sourceChanges]].flatMap(([label, entries]) => [
    `### ${label} (${entries.length} items)`, '',
    ...(entries.length ? entries.slice(0, 15).map(entry => {
      const detail = entry.changes?.map(change => {
        if (change.field === 'monroeEstimate') {
          return `estimate ${change.previous?.quantity ?? 'unknown'} → ${change.current?.quantity ?? 'unknown'}`;
        }
        const value = input => input == null ? 'unknown' : cell(input).slice(0, 100);
        return `${change.field} ${value(change.previous)} → ${value(change.current)}`;
      }).join(', ');
      return `- ${entry.type} ${cell(entry.id)} · ${cell(entry.name)}${detail ? ' · ' + detail : ''}`;
    }) : ['No changes recorded since the prior observation.']),
    ...(entries.length > 15 ? ['Additional changes are in the complete activity record.'] : []), '',
  ]) : ['This observation establishes the baseline for future comparisons.', '']),
] : [];
const reviewedAt = changes ? now : previous.checkedAt;
const report = ['# Monroe Site BOM review', '',
  `Shared revision **${live.revision}** · saved ${reportDate(live.updatedAt)} · first observed with this export ${reportDate(reviewedAt)} (${localDate.resolvedOptions().timeZone})`,
  `Source export **${cell(path.basename(sourcePath))}**`, '',
  'Check the listed questions against the source and your site requirements. Use the WorkNeovi editor to save decisions. The processor only reads the shared BOM.', '',
  'The History folder records observed source and shared changes. If revisions were skipped between checks, use the editor revision history for individual saves.', '',
  ...(sections.length ? sections : ['No quantity or source questions found.', '']),
  ...changeSections,
].join('\n');
const reviewFile = path.join(destination, 'Review.md');
const priorReport = await fs.readFile(reviewFile, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
if (priorReport !== report) await writeAtomic(reviewFile, report);
if (changes) {
  await writeAtomic(stateFile, JSON.stringify({
    revision: live.revision, checkedAt: now, hash, latestActivity, liveItems: live.items, sourceItems: snapshot.items,
  }) + '\n');
}
console.log(`Site BOM review: revision ${live.revision}, ${questions.length} questions. ${changed ? 'Recorded a new observation.' : 'Source and revision unchanged.'}`);
