#!/usr/bin/env node
// ONE-TIME migration (owner ruling 2026-12-26) — insert the anti-tamper guard comment ABOVE every
// existing `@maintained-by-ai` marker in src/ test files.
//
// WHY: the `@maintained-by-ai` marker is test-maintain's exclusive completion record. A bug-fix pass
// (test-bugs-fix) was empirically found to STAMP/BUMP that marker as a side effect (58 commits,
// 540 files, Oct 22 -> Dec 23) — falsely claiming bug-fixed files were "maintained." The owner's fix:
// a self-guarding comment ABOVE the marker that any agent sees when it touches the file, saying ONLY
// test-maintain may modify it. This migration puts that comment on the ~3,879 EXISTING markers so the
// guard protects them now (not only files re-maintained going forward).
//
// BUILDER SAFETY: the guard comment deliberately does NOT contain the literal token `@maintained-by-ai`
// (it says "the maintenance marker below"). The builder (test-maintain-delta-queue.mjs) matches the
// FIRST line carrying that token, so a token-free comment above it is invisible to the parser — the
// builder still reads the real marker line. Verified: QUEUE stays 3 after this migration.
//
// IDEMPOTENT: a file whose marker ALREADY has the guard comment directly above it is skipped, so the
// script is safe to re-run. Files with NO marker are skipped (never touched — e.g. a feature session's
// brand-new unmarked test file). Only tracked test files carrying a marker are modified.
//
// Usage:
//   node .opencode/plans/test-maintain-guard-comment-migration.mjs --dry-run   # inspect only
//   node .opencode/plans/test-maintain-guard-comment-migration.mjs             # apply
//
// Emits the exact list of modified files (repo-relative, one per line) to
// /tmp/guard-comment-migration-files.txt for precise selective staging.

import { readdirSync, statSync, readFileSync, writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';

const DRY_RUN = process.argv.includes('--dry-run');
const MARKER = '@maintained-by-ai';
const GUARD = '// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.';

// Walk src/ for test files (same walk the builder uses — src/ ONLY, never server/).
const testFiles = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.test\.jsx?$/.test(entry)) testFiles.push(full);
  }
})('src');
testFiles.sort();

const changed = [];   // files we will insert the guard comment into
let alreadyGuarded = 0; // marker already has the guard directly above — skip
let noMarker = 0;       // no marker — skip (never touched)

for (const file of testFiles) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const idx = lines.findIndex((l) => l.includes(MARKER));
  if (idx === -1) { noMarker++; continue; }             // no marker — leave completely alone
  if (idx > 0 && lines[idx - 1].trim() === GUARD) { alreadyGuarded++; continue; } // already guarded
  changed.push({ file, idx });
}

console.log(`test files scanned: ${testFiles.length}`);
console.log(`  already guarded (skip): ${alreadyGuarded}`);
console.log(`  no marker (skip, untouched): ${noMarker}`);
console.log(`  NEED guard comment inserted: ${changed.length}`);

if (DRY_RUN) {
  console.log('\n--dry-run: no files written.');
  process.exit(0);
}

// Apply: insert the guard comment directly above each marker line.
let inserted = 0;
for (const { file } of changed) {
  const st = statSync(file); // capture ORIGINAL atime/mtime BEFORE the write
  const lines = readFileSync(file, 'utf8').split('\n');
  // Re-find the marker and re-check idempotency (defensive).
  const m = lines.findIndex((l) => l.includes(MARKER));
  if (m === -1) { console.error(`SKIP (no marker on re-read): ${file}`); continue; }
  if (m > 0 && lines[m - 1].trim() === GUARD) continue; // already guarded (race-safe)
  lines.splice(m, 0, GUARD);
  writeFileSync(file, lines.join('\n'));
  // Preserve the ORIGINAL mtime: this is a test-maintain BOOKKEEPING write, and the owner's queue
  // rule re-queues only on a NON-test-maintain change. Restoring mtime keeps the builder's
  // mtime-vs-marker comparison from false-queueing all ~3,879 files. (ctime + size still change,
  // so git correctly stages the comment insertion; the marker date is left untouched/truthful.)
  utimesSync(file, st.atimeMs / 1000, st.mtimeMs / 1000);
  inserted++;
}

// Emit the exact modified-file list (repo-relative) for selective staging.
writeFileSync('/tmp/guard-comment-migration-files.txt', changed.map((c) => c.file).join('\n') + '\n');
console.log(`\ninserted guard comment into ${inserted}/${changed.length} files.`);
console.log('Modified-file list written to /tmp/guard-comment-migration-files.txt');
console.log('Next: re-run test-maintain-delta-queue.mjs — QUEUE must stay 3 (builder is comment-blind).');
