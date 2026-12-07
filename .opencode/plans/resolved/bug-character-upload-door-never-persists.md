# bug-character-upload-door-never-persists

## Summary
The character sheet's `Upload` door (title `Upload Character`, rendered for EVERY origin since the 2026-12-07 player-authoring ruling `e330a3af2`) merges the picked JSON file into LOCAL React state only — it never calls `campaignService` and issues zero POST/PUT requests. The sheet and sidebar roster visibly adopt the uploaded bytes, giving every appearance of a successful import, but nothing is persisted: a reload silently reverts the character, no `POST /api/campaigns/:c` fires for new-name files (no disk file is ever created), and other tabs/clients never see any of it. The owner ruling's own rationale ("Upload [is] the player's daily lane, and the PUT/POST save routes answer every origin") shows the intended posture is a persisted import; the handler never touches those routes. Additionally, a malformed-JSON pick throws an uncaught `SyntaxError` inside `reader.onload`, leaving the handler awaiting a promise that never resolves with ZERO visible feedback.

## Steps to reproduce
1. In `test-campaign` (GM/localhost tab, `http://localhost:5173`), the AasimarTest sheet auto-mounts. Arm a non-GET fetch recorder on the page (`window.fetch` wrapper pushing to `window.__qaBqLog`).
2. Craft `bq-upload.json` = a copy of `AasimarTest.json` with `alignment` changed `Neutral Good` → `Chaotic Neutral` (and any second cosmetic field).
3. Click `Upload` (`button[title="Upload Character"]`) and pick `bq-upload.json`.
   - OBSERVE: the sheet header re-renders showing `Chaotic Neutral` — import "worked".
   - OBSERVE: `window.__qaBqLog` is EMPTY — zero POST/PUT/XHR writes.
4. GET `http://localhost/api/campaigns/test-campaign/AasimarTest.json` (or `md5 -q public/campaigns/test-campaign/AasimarTest.json`): still `Neutral Good`, file md5 unchanged (`3bfe7ecaf04fc37c4883b340e2cff0f1`).
5. Reload the page and re-select `test-campaign`.
   - OBSERVE: the sheet silently reverts to `Neutral Good` — the uploaded edit is permanently lost, no warning was ever shown.
6. New-character leg: craft `bq-new.json` = the same file with `name` changed to `BQ Upload Probe`; upload it.
   - OBSERVE: the sidebar roster gains a `BQ Upload Probe` row (45→46 buttons) — but `ls public/campaigns/test-campaign/` shows NO such file and zero writes fired (POST would have been `campaignService.createCharacter`).
7. Malformed leg: pick a `.json` file whose content is not JSON (e.g. `this is not json {{{`).
   - OBSERVE: no toast, no strip, sheet unchanged — only a console error `SyntaxError: Unexpected token 'h', … at reader.onload (…/useCharacterManagement.js:33:35)`. The `await readPromise` in the loop never resolves for that file (the throw happens inside `onload`, the promise's `resolve` is skipped).

## Expected behavior
Per the 2026-12-07 owner ruling (recorded in `CharSummary.VisitorButtonFace.test.jsx:139-142` and AGENTS.md "GM features are localhost-only — Exception"), Upload is a player daily lane backed by the origin-neutral character routes: an existing-name import should ride `PUT /api/campaigns/:c/<Name>.json` and a new-name import `POST /api/campaigns/:c`, persist to disk, fan out via the normal lanes, and show success/failure feedback. A malformed file should produce a named, visible refusal, not a silent hang.

## Actual behavior
- All three upload legs (cosmetic edit, new-name create, malformed) fire **zero** non-GET requests; disk is never touched; a reload reverts everything silently; a phantom roster row (`BQ Upload Probe`) lives only in the tab's memory until reload.
- The control door right next to it — `Edit` → wizard → `✓Save` — DOES persist through the PUT lane with the full concurrent-save guard family (live-proven runs BM/BN 2026-12-07): the divergence is the Upload handler alone.
- Malformed pick: exactly one uncaught console `SyntaxError`, zero UI feedback, handler stuck on its unresolved promise for that file.

## Likely location
Confident (read the code): `src/hooks/management/useCharacterManagement.js` `handleUploadChange` (:29-70) — it only does `setCharacters`/`setActiveCharacter` local-state merges (a pre-server-first shape); `campaignService.createCharacter/updateCharacter` are never imported into that flow. The hidden input is `src/App.jsx:1333` (`aria-label="Import campaign JSON"`); the door button is `src/components/char-sheet/char-summary/CharSummary.jsx:586`. Note the file also has odd brace alignment at :38-56 suggesting the persistence legs may have been dropped in a refactor at some point — `git log -p -- src/hooks/management/useCharacterManagement.js` around the server-first migration would confirm whether a service call was ever there.

## Suggested fix
In `handleUploadChange`, after parsing each file, persist through the existing lanes the same way the wizard does: existing roster name → `campaignService.updateCharacter(campaignName, characterFileName(uc.name), uc)` (respecting the `updatedAt` echo guard from `4956e44b6` — on 409 surface the conflict copy, don't silently stomp); new name → `campaignService.createCharacter(campaignName, uc)`; then set local state from the SERVER responses (the PUT/POST bodies) rather than the raw file, and adopt via the normal list refresh. Wrap `JSON.parse` in try/catch and show the named refusal toast (`"file.json" is not valid JSON — nothing was imported.`), and make the reader promise `onerror`/reject path resolve so one bad file can't strand the loop. Add the concurrent-save guard legs to the existing `useCharacterManagement.test.js`.

## Severity
Data integrity risk — the UI affirmatively adopts the uploaded sheet (including a brand-new roster entry), so a player reasonably believes their character import/backup restore succeeded; everything is lost on reload and invisible to every other client. The silent malformed-file hang compounds it (no feedback at all).

## Resolution
FIXED 2026-12-07. The diagnosis in "Likely location" was confirmed verbatim: `handleUploadChange` was a pre-server-first local-state-only merge (the odd brace alignment matched the actual broken-looking source), it never imported `createCharacter`/`updateCharacter`, and `JSON.parse` ran un-caught inside `reader.onload` — the throw skipped `resolve()`, stranding the `await readPromise` with zero feedback.

**What changed:**
- `src/hooks/management/useCharacterManagement.js` — `handleUploadChange` now persists through the wizard's established lanes:
  - New module-level `readFileText` (onload RESOLVES, onerror REJECTS — one bad read can never strand the loop) and `readAndParseUploads` (fail-closed pre-flight: every file read+parsed BEFORE any write; malformed JSON → named refusal `"x.json" is not valid JSON — nothing was imported.`; parseable-but-nameless → `"x.json" is not a character file (missing a character name) — nothing was imported.`; zero writes on refusal).
  - Existing roster name → `campaignService.updateCharacter(campaignName, characterFileName(name), payload, sameName)` with the **concurrent-save echo law** (`4956e44b6`): the echo is the stamp THIS client loaded with its roster entry (never the uploaded file's possibly-stale backup stamp — that stamp is stripped); un-stamped roster entry sends no echo (server bootstraps). New name → `campaignService.createCharacter` (uploaded stamp stripped; server mints its own).
  - Local state adopts the SERVER responses (PUT `{updatedAt}` echo / POST 201 `character` body), never the raw file bytes; create lane follows the wizard's full disk refresh; a mid-batch refusal re-adopts disk truth so earlier successes still mirror honestly.
  - Feedback rides the Item 7 in-app dialog family mirroring `useCharacterWizard.wizardDialog`: `uploadDialog` (DeleteConfirmModal tier) with faces **Upload Failed** (named refusals/save errors, service owns the ONE console line), **Save Conflict** (server 409 `error.conflict`, `Reload list` recovery re-adopts server truth, fail-CLOSED — the refused upload never merges), and **Upload Complete** (success confirm naming the persisted import).
- `src/App.jsx` — destructures `uploadDialog` from `charMgmt` and mounts it beside `{wizardDialog}` (host-mounted sibling overlay).
- `src/hooks/management/useCharacterManagement.test.js` — the three upload tests that pinned the local-only contract were migrated with the fix (no-legacy rule) and eight upload legs now cover: PUT persistence + loaded-stamp echo + server-stamp adoption + success copy; POST create + disk refresh + active adoption (clone); uploaded-stamp stripping for un-stamped entries; 409 conflict face fail-CLOSED (roster re-adopts disk truth); malformed pick (named dialog, zero writes, promise settles — the pre-fix hang would time the test out); nameless file refusal; no-campaign refusal; no-files no-op (dialog stays null).

**Live re-verification (test-campaign, GM tab on :5173, all repro steps re-run):**
- Cosmetic leg: Upload of `bq-upload.json` fires `PUT /api/campaigns/test-campaign/AasimarTest.json` (fetch census), sheet flips to `Chaotic Neutral`, `Upload Complete` dialog names the persisted import, disk md5 moves `3bfe7ecaf…`→`c72f1d39…` with server stamp, and a RELOAD + re-select KEEPS `Chaotic Neutral` (pre-fix silently reverted).
- New-name leg: `POST /api/campaigns/test-campaign` fires, `BQ_Upload_Probe.json` appears on disk, success dialog names it (pre-fix: phantom row + zero writes). Deleted via the app's Delete lane afterward (native confirm accepted); disk file gone, roster back to baseline.
- Malformed leg: `bq-bad.json` pick → `Upload Failed` dialog with copy EXACTLY `"bq-bad.json" is not valid JSON — nothing was imported.`, zero writes, promise settles, and console since-navigation census is 0 errors / 0 warnings (pre-fix: uncaught SyntaxError + silent hang).
- Guard behavior witnessed honest: an external whole-doc PUT (fresh echo, 200, re-stamp) between uploads had its `character-…` SSE broadcast live-adopted into the tab's roster, so the follow-up upload echoed a FRESH stamp and correctly 200'd — the 409 face stayed unit-locked rather than live-triggerable from this sequence.
- Adjacent lane sanity: Edit → wizard → `✓Save` still persists (PUT 200, wizard closes, no conflict face).
- Console census (post-fix navigation): 0 errors / 0 warnings. The session's earlier hook-order red was the documented Vite HMR dual-instance trap during mid-session source edits, and the `reader.onload` SyntaxError belonged to the pre-fix repro leg (stack had no `?t=` HMR suffix).

**Tests/lint:** `npx vitest run src/hooks/management/` 27 files / 213 tests green (incl. the 8 new upload legs); `npx vitest run src/App.*.test.jsx src/hooks/wizard/` 55 files / 444 tests green; `npm run lint` zero warnings; `node .opencode/plans/no-timers-guard.mjs` OK (no timers added).

**Hygiene:** AasimarTest.json byte-restored to the baseline pin `3bfe7ecaf04fc37c4883b340e2cff0f1` — NOTE `public/campaigns/**` is NOT git-tracked (runtime data), so the restore was rebuilt from the pre-change upload fixture with only the cosmetic field reverted (server-lane serialization reproduces the pin byte-exactly); probe file deleted via app lane; closed-browser Admin clears GET-verified change-data `{}` + log `[]`; probe files + console dump removed; server/** untouched (no :80 restart needed).
