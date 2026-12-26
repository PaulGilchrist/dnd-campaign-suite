#!/usr/bin/env node
// Rebuilds the test-maintain queue from each test file's mtime vs its
// `@maintained-by-ai` marker, per OWNER RULING 2026-12-26.
//
// RULING: "git commit should NEVER count as a change." The owner commits constantly
// as bookkeeping — preserving file content byte-for-byte — verified empirically: a
// commit leaves a file's mtime UNTOUCHED, a real edit advances it. So the queue's
// change signal is mtime vs the marker timestamp. Because the maintenance lane stamps
// the marker as its LAST write, a file's mtime equals its marker time right after
// maintenance; any LATER mtime bump can only be an OUTSIDE touch (another model
// adding/editing a test, a bug-fix pass, the owner) — exactly the trigger we want.
// The old commit-date sweep + STAMP_COMMIT_SUBJECTS exclusion patch are GONE: they
// re-queued 334 maintained files after one record commit (batch #445, 4de7f774d).
//
// MODEL A (owner-confirmed 2026-12-26). A test file under src/ is queued when ANY of:
//   1. no `@maintained-by-ai` marker token at all;
//   2. the marker token carries no date (dateless);
//   3. DATE+TIME marker (`YYYY-MM-DD HH:MM:SS`) AND mtime > marker timestamp + BUFFER
//      (60s — absorbs the marker's 1-second resolution + capture-to-write skew ONLY;
//      a marker stamped last means mtime ~= marker time, so the buffer stays tiny).
//      This is the OWNER'S IDEA and the steady-state rule: pure mtime, git-free, and
//      it catches an external edit whether or not it was already committed.
//   4. DATE-ONLY marker AND mtime's LOCAL DATE > the marker date — the PURE rule at
//      date granularity (NO dirty check). A commit never touches mtime, and a genuine
//      outside edit advances mtime whether or not it was later committed, so mtime alone
//      is the honest change signal. Same-day legacy edits can't be resolved at date
//      granularity — accepted; each file upgrades to the precise date+time rule the
//      moment it is re-maintained. (History: the 2026-11-26 date-stamp backfill once made
//      ~1,109 clean legacy files read stale — mtime = backfill day, older markers. A
//      one-time migration re-stamped those to a date+time baseline; see
//      test-maintain-queue-model.md. Only genuine later changes re-queue them now.)
//
// Priority sort: marker ascending (undated/unmarked first), then age descending.
// Usage: node .opencode/plans/test-maintain-delta-queue.mjs
// Design + origin: .opencode/plans/test-maintain-date-stamp.md + owner ruling 2026-12-26.

import { writeFileSync, readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MARKER = '@maintained-by-ai';
const BUFFER_MS = 60 * 1000; // 60s — marker-timestamp resolution + write skew ONLY.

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

// Marker regex: date, then an OPTIONAL immediately-following time. A trailing
// annotation (em-dash prose) is ignored; the time group only matches `[ T]HH:MM:SS`
// directly after the date, so annotations never false-match a time.
const MARKER_RE = /@maintained-by-ai\s+(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?/;

const rows = testFiles.map((file) => {
  let markerFound = false;
  let date = null;
  let time = null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.includes(MARKER)) {
      markerFound = true;
      const m = line.match(MARKER_RE);
      if (m) { date = m[1]; time = m[2] || null; }
      break; // first line carrying the token wins
    }
  }
  return { file, markerFound, date, time };
});

// Local-time helpers (the marker is stamped in LOCAL time; compare like-for-like).
const localDate = (ms) => new Date(ms).toLocaleDateString('en-CA'); // YYYY-MM-DD
const localTime = (ms) => new Date(ms).toTimeString().slice(0, 8);   // HH:MM:SS
const localDateTime = (ms) => `${localDate(ms)} ${localTime(ms)}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

const queue = [];
for (const { file, markerFound, date, time } of rows) {
  const mtimeMs = statSync(file).mtimeMs;
  const mDate = localDate(mtimeMs);

  if (!markerFound) {
    queue.push({ file, marker: '', mtime: localDateTime(mtimeMs), reason: 'unmarked', age: 9999 });
  } else if (!date) {
    queue.push({ file, marker: '', mtime: localDateTime(mtimeMs), reason: 'undated-marker', age: 9999 });
  } else if (time) {
    // RULE 3 — date+time marker (owner's idea, steady state): mtime must exceed the
    // marker timestamp by more than BUFFER. No dirty check: catches committed edits.
    const [Y, M, D] = date.split('-').map(Number);
    const [h, mi, s] = time.split(':').map(Number);
    const markerEpochMs = new Date(Y, M - 1, D, h, mi, s).getTime(); // LOCAL-time construction
    if (mtimeMs > markerEpochMs + BUFFER_MS) {
      queue.push({ file, marker: `${date} ${time}`, mtime: localDateTime(mtimeMs), reason: 'edited-since-maintained', age: daysBetween(date, mDate) });
    }
  } else if (mDate > date) {
    // RULE 4 — legacy date-only marker: mtime's local date strictly after the marker
    // date (PURE — no dirty check; a commit never touches mtime, so mtime is honest).
    queue.push({ file, marker: date, mtime: localDateTime(mtimeMs), reason: 'edited-since-maintained', age: daysBetween(date, mDate) });
  }
}

// --- ONE-TIME genuine-backlog force queue (owner ruling 2026-12-26) ---
// The bug-fix passes dishonestly stamped @maintained-by-ai markers on ~692 EXISTING test files
// (marker ≈ mtime), masking them from the pure mtime-vs-marker rule above — 598 were NEVER
// actually optimized. This optional list force-queues them. The builder stays PURE by default:
// when the list file is ABSENT, behavior is byte-identical to before (no git, mtime-only).
// SELF-DRAINING: a listed file is queued only while its marker is OLDER than the list file's own
// mtime — i.e. it has NOT been re-optimized since the list was created. Once test-maintain
// re-optimizes a file (fresh date+time marker newer than the list), it drops off automatically:
// no manual clearing, no re-queue churn on later runs. Deleted/renamed files are skipped.
const FORCE_LIST = '.opencode/plans/test-maintain-force-queue.txt';
if (existsSync(FORCE_LIST)) {
  const listMtimeMs = statSync(FORCE_LIST).mtimeMs;
  const inQueue = new Set(queue.map((q) => q.file));
  const rowByFile = new Map(rows.map((r) => [r.file, r]));
  let forced = 0;
  for (const rawLine of readFileSync(FORCE_LIST, 'utf8').split('\n')) {
    const f = rawLine.trim();
    if (!f || inQueue.has(f) || !existsSync(f)) continue; // gone/renamed or already queued — skip
    const r = rowByFile.get(f);
    if (r && r.date) {
      const [Y, M, D] = r.date.split('-').map(Number);
      let markerEpochMs;
      if (r.time) { const [h, mi, s] = r.time.split(':').map(Number); markerEpochMs = new Date(Y, M - 1, D, h, mi, s).getTime(); }
      else markerEpochMs = new Date(Y, M - 1, D).getTime();
      if (markerEpochMs >= listMtimeMs) continue; // re-optimized since the list was created — drop it
    }
    const mtimeMs = statSync(f).mtimeMs;
    const markerStr = r && r.date ? `${r.date}${r.time ? ` ${r.time}` : ''}` : '';
    queue.push({ file: f, marker: markerStr, mtime: localDateTime(mtimeMs), reason: 'genuine-backlog', age: r && r.date ? daysBetween(r.date, localDate(mtimeMs)) : 9999 });
    inQueue.add(f);
    forced++;
  }
  if (forced) console.log(`force-queue: +${forced} genuine-backlog file(s) (marker older than list mtime; self-draining).`);
}

queue.sort((a, b) => (a.marker || '0000').localeCompare(b.marker || '0000') || b.age - a.age);

// Emit queue + details + counts.
const queueText = queue.map((q) => q.file).join('\n') + '\n';
writeFileSync('/tmp/test_maintain_queue.txt', queueText);
writeFileSync('.opencode/plans/test-maintain-queue.txt', queueText);
writeFileSync(
  '.opencode/plans/test-maintain-queue-details.tsv',
  ['marker\tmtime\treason\tfile', ...queue.map((q) => [q.marker || '-', q.mtime, q.reason, q.file].join('\t'))].join('\n') + '\n'
);
const byReason = {};
for (const q of queue) byReason[q.reason] = (byReason[q.reason] || 0) + 1;
console.log(
  `total ${testFiles.length} | dated-marker ${rows.filter((r) => r.date).length}` +
  ` (timed ${rows.filter((r) => r.time).length})` +
  ` | dateless ${rows.filter((r) => r.markerFound && !r.date).length}` +
  ` | unmarked ${rows.filter((r) => !r.markerFound).length}` +
  ` | QUEUE ${queue.length} (${Object.entries(byReason).map(([k, v]) => `${k}:${v}`).join(' ')})`
);