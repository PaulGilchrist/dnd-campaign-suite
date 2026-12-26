#!/usr/bin/env node
// Rebuilds the test-maintain queue from disk/git truth (date-stamp aware).
// A test file is queued when ANY of:
//   1. no `@maintained-by-ai` marker, or the marker has no date;
//   2. the file is DIRTY in the working tree (uncommitted edits) AND its marker
//      date is older than the file's LOCAL mtime date (an edit landed after the
//      last maintenance stamp).
// OWNER RULING 2026-12-26: "git commit should NEVER count as a change." The owner
// commits constantly as bookkeeping — preserving file content byte-for-byte. The
// old design counted commit dates as "changes since maintained", which re-queued
// 334 already-maintained files after ONE record commit (batch #445 close, commit
// 4de7f774d) and, before that, 242 after the RUN4 maintenance commit. A COMMIT IS
// NOT A CHANGE: only uncommitted working-tree edits made after the marker stamp
// re-queue a file. Clean files are never queued by the date gate (rule 1's marker
// rules still apply). The commit-date sweep + STAMP_COMMIT_SUBJECTS subject-
// exclusion patch are REMOVED — subject-whack-a-mole was the wrong shape of fix
// for this ruling.
//
// Priority sort: marker date ascending (undated/unmarked first), then
// days-since-marker descending — oldest audit + most churn gets done first.
//
// Usage:
//   node .opencode/plans/test-maintain-delta-queue.mjs [--ignore-dirty]
//
// --ignore-dirty drops the dirty-file signal entirely (queue = unmarked +
// dateless only); kept for sanity checks, not used in normal runs.
//
// Design + origin: .opencode/plans/test-maintain-date-stamp.md

import { execFileSync } from 'node:child_process';
import { writeFileSync, readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, posix } from 'node:path';

const IGNORE_DIRTY = process.argv.includes('--ignore-dirty');
const MARKER = '@maintained-by-ai';
// NOTE: no blanket "today" constant — the dirty-file comparison uses each file's
// LOCAL mtime (was a blanket TODAY from toISOString() = UTC, 5h ahead of EST,
// which poisoned the comparison — see fix note at step 3).

const testFiles = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.test\.jsx?$/.test(entry)) testFiles.push(full);
  }
})('src');
testFiles.sort();

// 1. Marker date per file (first line carrying the token; optional date after it).
const rows = testFiles.map((file) => {
  let marker = null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.includes(MARKER)) {
      const m = line.match(/@maintained-by-ai (\d{4}-\d{2}-\d{2})/);
      marker = m ? m[1] : '';
      break;
    }
  }
  return { file, marker }; // '' = dateless, null = unmarked
});

// 2. OWNER RULING 2026-12-26: git commits NEVER count as a change — the commit-
// date sweep that used to live here (with its STAMP_COMMIT_SUBJECTS exclusion
// list) is REMOVED. It re-queued 334 maintained files after one bookkeeping
// commit; subject-exclusion was whack-a-mole against a design flaw. The only
// change signal now is the dirty working tree (step 3).
const lastChange = new Map();

// 3. Dirty working-tree files count as changed at their LOCAL file mtime date
// (unless --ignore-dirty). FIX 2026-11-27 (test-maintain orchestration): was a
// blanket TODAY stamp computed from the script's UTC date, which flips ahead of
// local at 19:00 EST and re-queued our own maintained-but-uncommitted lanes
// under a phantom future date (UTC-skew incident, batch #232; recurrence at the
// 26→27 local midnight rollover). mtime keeps the heuristic honest across day
// boundaries: a file edited and marker-stamped the same day stays out of queue.
if (!IGNORE_DIRTY) {
  const status = execFileSync('git', ['status', '--short', '--', 'src'], { encoding: 'utf8' });
  for (const line of status.split('\n')) {
    if (!line.trim()) continue;
    const path = line.slice(3).split(' -> ').pop().trim();
    if (/\.test\.jsx?$/.test(path) && existsSync(path)) {
      const mtimeLocal = new Date(statSync(path).mtimeMs).toLocaleDateString('en-CA');
      lastChange.set(posix.normalize(path), mtimeLocal);
    }
  }
}

// 4. Decide + sort.
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const queue = [];
for (const { file, marker } of rows) {
  const changed = lastChange.get(posix.normalize(file)) || '';
  if (!marker) {
    queue.push({ file, marker: marker ?? '', changed, reason: marker === '' ? 'undated-marker' : 'unmarked', age: 9999 });
  } else if (changed > marker) {
    queue.push({ file, marker, changed, reason: 'changed-since-maintained', age: daysBetween(marker, changed) });
  }
}
queue.sort((a, b) => (a.marker || '0000').localeCompare(b.marker || '0000') || b.age - a.age);

// 5. Emit queue + details + counts (paths list goes to /tmp + .opencode/plans,
// mirroring the command's historical queue locations).
const queueText = queue.map((q) => q.file).join('\n') + '\n';
writeFileSync('/tmp/test_maintain_queue.txt', queueText);
writeFileSync('.opencode/plans/test-maintain-queue.txt', queueText);
writeFileSync(
  '.opencode/plans/test-maintain-queue-details.tsv',
  ['marker\tlastChange\treason\tfile', ...queue.map((q) => [q.marker || '-', q.changed || '-', q.reason, q.file].join('\t'))].join('\n') + '\n'
);
const byReason = {};
for (const q of queue) byReason[q.reason] = (byReason[q.reason] || 0) + 1;
console.log(
  `total ${testFiles.length} | dated-marker ${rows.filter((r) => r.marker).length}` +
  ` | dateless ${rows.filter((r) => r.marker === '').length}` +
  ` | unmarked ${rows.filter((r) => r.marker === null).length}` +
  ` | QUEUE ${queue.length} (${Object.entries(byReason).map(([k, v]) => `${k}:${v}`).join(' ')})` +
  (IGNORE_DIRTY ? ' [--ignore-dirty]' : '')
);
