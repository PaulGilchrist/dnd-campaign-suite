# Map rename/description PUT lanes 500 on a no-body request (same family as bug-maps-create-no-body-500)

### Summary
The map-rename and map-description PUT handlers in `server/routes/maps.js` destructure `req.body` with no guard — `const { newName } = req.body;` (:1696) and `const { description } = req.body;` (:1853) — so a PUT that arrives with **no body** (no `Content-Length`, no `Transfer-Encoding`; Express leaves `req.body` undefined) throws `TypeError: Cannot read properties of undefined` and answers **HTTP 500** with the raw JS message. Found by the maps-create no-body fixer's sweep (2026-12-08) while fixing the confirmed create-lane face (`1318b2ddf`, resolved in `resolved/bug-maps-create-no-body-500.md`); left unfixed there to keep that change minimal. Code-CONFIRMED by reading the handlers, NOT yet live-reproduced.

### Steps to reproduce
1. Launch a server with the current code (throwaway lane per playbook §2: `PORT=8123 CAMPAIGN_LOCK=test-campaign node server.js`, or the dev pair on :80).
2. Send a no-body PUT with JSON content type over a framing that leaves `req.body` undefined. The original bug file's curl form (`curl -X POST ... -H 'Content-Type: application/json'` with no `-d`) was live-PROVEN for the POST create lane, but curl's PUT framing is UNVERIFIED — the reliable repro is a raw `net.Socket` writing headers + `end()` half-close (the harness already exists in `server/routes/maps.create-no-body-500.test.js`; see the playbook §15 pitfall "No-body `req.body === undefined` is UNREACHABLE via supertest"):
   - `PUT /api/campaigns/test-campaign/maps/<slug>/rename`
   - `PUT /api/campaigns/test-campaign/maps/<slug>/description`
3. Observe the HTTP status and error body.

### Expected behavior
Named client-error 400s (e.g. the lanes' existing "name required"/validation copy) — never a 500, never a raw `TypeError` leak. Match the guard pattern already landed on the create lane and the carve sibling (`const body = req.body || {};`). Note: these two lanes carry NO `write_rejected` refusal-audit law (unlike create/whole-doc PUT) — decide whether the minimal fix is just the `|| {}` guard, or whether these lanes should also join the audit family (owner ruling if the latter).

### Actual behavior
Code-read: a no-body PUT reaches the unguarded destructure and throws before any validation.

**LIVE-CONFIRMED 2026-12-08 (run BY, HEAD `5d9a48642`, dev pair :80, raw `net.Socket` no-body probe with `Content-Type: application/json` + half-close):**
- `PUT /api/campaigns/test-campaign/maps/battle-arena/rename` → **500** `{"error":"Cannot destructure property 'newName' of 'req.body' as it is undefined."}`
- `PUT /api/campaigns/test-campaign/maps/battle-arena/description` → **500** `{"error":"Cannot destructure property 'description' of 'req.body' as it is undefined."}`
- Control same session: `POST /api/campaigns/test-campaign/maps` (no body) → clean **400** `{"error":"Map name is required"}` — the `1318b2ddf` create-lane guard verified live, proving the sibling lanes' 500s are the unguarded-holding gap, not the probe rig.

Zero state written (the crash precedes any write). Note the line numbers below shifted with the hex-offset conversion commit (`d271f4cd3`): the unguarded destructures now sit at `:1727` (rename) and `:1884` (description).

### Likely location
**Confident (code-read).** `server/routes/maps.js`:
- `:1696` rename: `const { newName } = req.body;`
- `:1853` description: `const { description } = req.body;`

(Precedent fix: `1318b2ddf` guarded the create lane at `:888` the same way; the carve lane `:1116` and whole-doc PUT `:1448-1500` were already safe.)

### Suggested fix
One-line guards mirroring the create/carve lanes: `const { newName } = req.body || {};` / `const { description } = req.body || {};` (or hoist `const body = req.body || {};` at the handler head). Regression test: raw-`net.Socket` no-body PUT per the §15 pitfall, pinning named-400 + no-500 on both lanes; mutation-prove by reverting each guard.

### Severity
**Minor (robustness/API hygiene).** No state is corrupted (the crash precedes any write), the UI always sends proper bodies, and the trigger requires an unusual client framing. But it is a real unhandled exception + internal error-message leak on a client error, and the same-family guards now exist in three sibling lanes — the inconsistency itself is the defect.

## Resolution (2026-12-08, fixer)

**FIXED.** Root cause confirmed exactly as code-read: the two unguarded destructures (`req.body` with no `|| {}`) threw a raw `TypeError` on close-delimited no-body PUTs, firing AHEAD of the GM gate (even a visitor probe got a 500). Live-reproduced pre-fix on a throwaway server (`PORT=8123 CAMPAIGN_LOCK=test-campaign`, HEAD `5d9a48642`-era code): rename → 500 `Cannot destructure property 'newName' of 'req.body' as it is undefined.`, description → 500 same shape for `'description'`, control create lane → clean 400 `Map name is required`, maps-dir md5 identical pre/post (zero writes).

**The suggested fix was INCOMPLETE for the description lane — the one place the diagnosis differed.** A bare `const { description } = req.body || {};` guard alone turns a no-body PUT into a 200 that falls through to `mapData.description = description || ''` and silently CLEARS the stored description — a state write from a malformed request, contradicting this file's own "named client-error 400" expectation (and the mutation test proves the trap: with the bare guard the no-body/`{}` tests fail on a 200-clear, not a 500). The fix therefore is:

- `server/routes/maps.js` rename handler: `const { newName } = req.body || {};` — the guard alone produces the lane's existing named 400 `New map name is required`.
- `server/routes/maps.js` description handler: `const { description } = req.body || {};` **plus** a field-presence check `if (description === undefined) → 400 'Map description is required'` before any file resolution/write. Field PRESENCE is the contract: the tested clear face is an explicit `{description: ''}` (maps-rename.test.js), which is unchanged; an ABSENT field (no-body, or `{}` behind the guard — the guard makes the two faces identical, mirroring the create lane's no-body ≡ `{}` symmetry) is a named client error refused before any write. The only production caller (`MapsManager.jsx` `handleSaveDescription`) always sends `{description: <string>}`, so no real client is affected.
- **Audit family: NOT joined.** Both lanes stay out of the `write_rejected` family (this file flagged joining it as an owner ruling; the fix stays minimal per dispatch default). Pinned by zero-`addEntry` assertions in the new test so the posture is visible if the ruling ever lands.
- Visitor no-body probes now honestly 403 (the gate fires before body handling) instead of crashing 500 ahead of the gate.

**Regression test:** `server/routes/maps.rename-description-no-body-500.test.js` (9 tests) — raw-`net.Socket` no-body PUT harness per the §15 pitfall, mirroring `maps.create-no-body-500.test.js`. Pins: named-400 + no-500 + no-TypeError-leak + zero writes + zero audit rows on BOTH lanes (localhost), 403 on both lanes (visitor), `{}` ≡ no-body named-400 on both lanes, and the happy paths (rename success; description set; **explicit `{description: ''}` still CLEARS**). Mutation-proved on all three faces: revert the rename guard → 2 fail; revert the description guard → 2 fail; remove the field-presence check (keep bare `|| {}`) → 2 fail (the silent-clear trap).

**Verification:** new test 9/9; touched-area suite `npx vitest run server/routes/maps` 450/450; `npm run lint` zero warnings; `node .opencode/plans/no-timers-guard.mjs` OK; full suite green (see fixer report). Live re-verification post-fix on a restarted throwaway: rename no-body → 400 `New map name is required`, description no-body → 400 `Map description is required`, control create no-body → 400 `Map name is required`, maps-dir md5 `b49743ba…` identical pre/post (zero probe writes); with-body round trip on a sandbox map (create → rename → description → delete, all 200 `…successfully`) left the maps-dir md5 byte-exact at baseline. Log pollution from the control probes (2 `write_rejected` rows from the CREATE lane's pre-existing audit) cleared via admin `clear-log`; change-data `{}` and both store files ABSENT at exit; throwaway killed by PID, :8123 dark.
