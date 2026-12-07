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
