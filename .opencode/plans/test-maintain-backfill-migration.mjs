#!/usr/bin/env node
// ONE-TIME migration (owner Option B, 2026-12-26) — RETIRE after use.
//
// The 2026-11-26 date-stamp backfill REWROTE ~1,109 legacy test files (mtime -> Nov 26)
// while leaving their OLDER real maintenance dates in the `@maintained-by-ai` marker.
// Under the owner's pure mtime-vs-marker rule those read as "changed since maintained"
// and would false-queue — but the only change was test-maintain's OWN backfill write.
//
// This script re-stamps JUST those backfill artifacts (stale AND mtime local date ==
// 2026-11-26) to a date+TIME baseline so they stop false-queuing. The 3 genuine
// post-backfill changes (mtime AFTER Nov 26) are deliberately LEFT ALONE and queue
// naturally for real re-maintenance. Already-optimized files (fresh Dec date+time
// markers, not stale) are never touched.
//
// Re-stamp = replace the date token right after `@maintained-by-ai` on the marker line
// with the current LOCAL date+time, preserving any trailing `: <annotation>`. Writing
// the file sets mtime ~= the stamped time, so the file is immediately not-stale.
//
// Usage:
//   node .opencode/plans/test-maintain-backfill-migration.mjs --dry-run   # inspect only
//   node .opencode/plans/test-maintain-backfill-migration.mjs             # apply
//
// Record of what this did: .opencode/plans/test-maintain-queue-model.md + the ledger.

import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DRY_RUN = process.argv.includes('--dry-run');
const BACKFILL_DATE = '2026-11-26'; // the date-stamp backfill day (mtime of the artifacts)
const MARKER = '@maintained-by-ai';
// Anti-tamper guard comment (owner ruling 2026-12-26) — kept in sync with
// test-maintain-guard-comment-migration.mjs and the test-maintain command's step (e).
const GUARD = '// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.';
const BUFFER_MS = 60 * 1000; // same buffer the builder uses

// Walk src/ for test files.
const testFiles = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.test\.jsx?$/.test(entry)) testFiles.push(full);
  }
})('src');
testFiles.sort();

const MARKER_RE = /@maintained-by-ai\s+(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?/;
const localDate = (ms) => new Date(ms).toLocaleDateString('en-CA'); // YYYY-MM-DD
const localTime = (ms) => new Date(ms).toTimeString().slice(0, 8); // HH:MM:SS

const targets = []; // backfill artifacts to re-stamp
const genuine = []; // genuine post-backfill changes — LEFT ALONE
let alreadyTimed = 0; // date+time markers (already precise) — never touched

for (const file of testFiles) {
  let date = null;
  let time = null;
  let markerFound = false;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.includes(MARKER)) {
      markerFound = true;
      const m = line.match(MARKER_RE);
      if (m) { date = m[1]; time = m[2] || null; }
      break;
    }
  }
  if (!markerFound || !date) continue; // unmarked/dateless: none exist, but be safe

  const mtimeMs = statSync(file).mtimeMs;
  const mDate = localDate(mtimeMs);

  // Stale under the owner's PURE rule (mirrors the builder exactly).
  let stale;
  if (time) {
    const [Y, M, D] = date.split('-').map(Number);
    const [h, mi, s] = time.split(':').map(Number);
    stale = mtimeMs > new Date(Y, M - 1, D, h, mi, s).getTime() + BUFFER_MS;
    if (stale) alreadyTimed++;
  } else {
    stale = mDate > date;
  }
  if (!stale) continue; // not stale — already optimized / consistent. Leave alone.

  if (mDate === BACKFILL_DATE) targets.push(file);
  else genuine.push({ file, mDate, marker: date });
}

console.log(`test files: ${testFiles.length}`);
console.log(`backfill artifacts to RE-STAMP (mtime==${BACKFILL_DATE}, stale): ${targets.length}`);
console.log(`genuine post-backfill changes (LEFT ALONE, will queue): ${genuine.length}`);
for (const g of genuine) console.log(`  genuine: ${g.file}  (mtime ${g.mDate}, marker ${g.marker})`);
if (alreadyTimed) console.log(`NOTE ${alreadyTimed} stale date+time files seen (unexpected — inspect)`);

if (DRY_RUN) {
  console.log('\n--dry-run: no files written.');
  process.exit(0);
}

// Apply: re-stamp each target's marker date -> current LOCAL date+time baseline.
let stamped = 0;
for (const file of targets) {
  const now = Date.now();
  const stamp = `${localDate(now)} ${localTime(now)}`;
  const lines = readFileSync(file, 'utf8').split('\n');
  let idx = lines.findIndex((l) => l.includes(MARKER));
  if (idx === -1) { console.error(`SKIP (no marker line): ${file}`); continue; }
  // Ensure the anti-tamper guard comment sits directly above the marker (owner ruling 2026-12-26 —
  // every marker writer must write the guard; idempotent).
  if (!(idx > 0 && lines[idx - 1].trim() === GUARD)) { lines.splice(idx, 0, GUARD); idx += 1; }
  const replaced = lines[idx].replace(/(@maintained-by-ai\s+)\d{4}-\d{2}-\d{2}/, `$1${stamp}`);
  if (replaced === lines[idx]) { console.error(`SKIP (date token not replaced): ${file}`); continue; }
  lines[idx] = replaced;
  writeFileSync(file, lines.join('\n'));
  stamped++;
}
console.log(`\nre-stamped ${stamped}/${targets.length} backfill artifacts to a date+time baseline.`);
console.log('Next: re-run test-maintain-delta-queue.mjs — QUEUE should drop to the genuine count.');
