# bug-hex-map-view-ride-writes-doc

### Summary
A pure VIEW ride on a hex map (open → wait → leave, zero map interaction) rewrites the map document on disk: the whole-doc autosave PUTs the normalized client doc, ADDING `placedEncounters: []` to docs whose HEAD shape has the key ABSENT (violating the app's own "canonical unbound shape = key ABSENT" law) and reordering `worldAtlas`. Every GM view-session of `faerun-overview` dirties the git-tracked file.

### Steps to reproduce
1. Start from a clean tree (`git status --porcelain public/campaigns/` empty) with the dev pair running; enter test-campaign.
2. Go to Maps → click **Open** on "Faerûn — World Map" (faerun-overview, outdoor). Wait ~3 s. Do NOT click/paint/drag anything on the board.
3. Click any other nav view (e.g. Inventory) to leave the map.
4. `git status --porcelain public/campaigns/` → ` M public/campaigns/test-campaign/maps/faerun-overview.json`.
5. The diff: `+  "placedEncounters": [],` inserted before `zoom`, and `worldAtlas` moved from the doc's head to just before `name`. Zoom/pan/travelState values are byte-identical (context lines).

Reproduced 2× in the 2026-12-30 run: once inside the party-marker mint ride (09:30 mtime) and once as a clean isolation control (open → wait → leave, zero interaction; 09:37 mtime, identical 2-line diff).

### Expected behavior
A read-only view session writes NOTHING (the document is unchanged on disk). At minimum, the serializer must not invent a `placedEncounters` key the stored doc never had — the canonical unbound shape is key-ABSENT (playbook §58; the prior 2026-12-29 run hit the same `[]` delta key and cold-restored it, attributing it to its own rig — this run proves the APP writes it on a pure view ride).

### Actual behavior
The whole-doc autosave PUT fires on the view ride and persists the normalized doc: `placedEncounters: []` added (non-canonical shape) + `worldAtlas` key reordered. No user edit occurred. The indoor control (battle-arena, same open→leave ride, 1 test) produced NO content delta — the write appears hex-lane specific (the outdoor doc model normalizes `placedEncounters` to `[]` at load; the indoor model does not add it).

### Likely location
The hex-map autosave lane: `src/components/hex-map/HexMap.jsx` (the 1 s-debounced whole-doc autosave referenced at `:321`, `:925`, `:1766`; the doc-sync effects at `:553-579` carry `placedEncounters` state). The mount/load normalization that defaults `placedEncounters` to `[]` (client doc model) then marks the doc dirty (or the autosave is not dirty-gated) — GUESS on the exact dirty-flag trigger; a read of the autosave hook + the load normalization is needed to pin it. Server side: `server/routes/maps.js` PUT lane (accepts whatever the client serializes).

### Suggested fix
Two candidate directions (owner's call which is canonical):
1. **Dirty-gated autosave**: the autosave PUT should fire only on ACTUAL user edits, not on load-normalization or view state — compare the serialized doc against the loaded doc (semantic equality, key order ignored) and skip the no-op write.
2. **Serializer preserves key-absence**: the doc serializer should omit `placedEncounters` when the array is empty AND the loaded doc had no key (keep the canonical unbound shape), and should not reorder keys.
Either fix removes the spurious git delta; (1) also removes the chatty write itself. Pinned tests: a load→serialize round trip of a key-absent doc must be byte-identical (or semantically identical with key-absence preserved).

### Severity
Minor UX issue (data-integrity risk low). No data loss — the added `[]` is semantically neutral (consumers treat `[]` as "no placed encounters", same as absent) and the reorder is cosmetic. But: (a) the app violates its own documented canonical-shape law on its own write path; (b) every GM view-session of faerun-overview dirties the git-tracked QA file, forcing cold-restores in every QA/fix run that opens the map (the prior run already paid this toll and misattributed it); (c) it masks the real key-absent-vs-`[]` distinction the app's own seeds list as an open question.

## Resolution

**FIXED — 2026-12-30** (fixer session; orchestrator-ruled direction: BOTH demanded properties implemented in one coherent change).

### What was actually wrong (vs the original guess)

The bug file's "Likely location" pointed at HexMap.jsx's autosave/effects. The entire mechanism lives in `src/components/hex-map/hooks/useMapLoader.js`:

1. `buildHexEnvelope` (the ONE envelope shape the persistence effect writes) included `placedEncounters` UNCONDITIONALLY. For a keyless doc the load path adopted `existing.placedEncounters || []` into the state slot, while the dirty baseline (`buildStoredEnvelope`) carried the STORED bytes — `placedEncounters: undefined` (key PRESENT, value undefined). lodash `isEqual` distinguishes `{placedEncounters: []}` from `{placedEncounters: undefined}` from key-ABSENT (verified: all three pairwise unequal), so the dirty gate misfired on every open of a keyless doc: ONE "settling" PUT stamped `placedEncounters: []` (non-canonical — the canonical unbound shape is key ABSENT, playbook §58) and rewrote the doc in envelope key order (`worldAtlas` moved to the tail via the CARRIED_DOC_KEYS spread). The inline comment even documented the intent ("Keyless docs adopt the empty list — one settling write stamps it, then quiet") — that intent IS the bug.
2. The indoor sibling (the bug's clean control, battle-arena) never had this class: its `buildSavePayload` spreads `...mapData` — the stored doc's own keys ride verbatim in their original positions, nothing is invented. The hex lane cannot spread (state-slot architecture), but its own `CARRIED_DOC_KEYS` "undefined values are OMITTED … lodash dirty-compare stays honest" idiom is the in-file precedent the fix mirrors.

Live evidence captured pre-fix: the repro's PUT body carried `"placedEncounters":[]` with `worldAtlas` at the envelope tail (`"fitVersion":2,"worldAtlas":"faerun-world"}`) — exactly the two-line diff the bug file describes.

### The fix

`src/components/hex-map/hooks/useMapLoader.js` (client-only — no server change needed: `placedEncounters` is outside `ERASURE_GUARD_FIELDS.outdoor` and `placedEncountersShapeError` accepts key-absent):

- `buildHexEnvelope` OMITS the key when the caller passes `undefined` (conditional spread at the same key position — order-preserving); any non-undefined value rides verbatim. A stored `[]` therefore echoes its stored state (no compat branch, one canonical shape), and a keyless doc's empty list serializes to NO key.
- New load-claimed `heldPlacedEncountersKeyRef` (the `heldMapTypeRef` claimed-at-load idiom; claimed in `applyExistingMap` from `existing.placedEncounters !== undefined` and `true` in `renderFreshMap` — fresh docs stamp the key via `buildInitialMapData`; shares the `placedEncounters` declarator statement for the hook's max-statements cap).
- The persistence effect's envelope value routes through the hoisted module-level `placedEncountersEnvelopeValue(keyed, placements)` helper (complexity-cap idiom, `computeSaveGateEnabled` precedent): keyed doc → echo stored list (incl. `[]`); NON-EMPTY list → always rides (the GM place lane never needs the ref); keyless doc's empty list → `undefined` → NO key.

Net effect: the dirty gate's baseline (stored bytes) and the live envelope now AGREE on key-presence, so a pure view ride PUTs NOTHING — the document on disk is unchanged (no `[]` invention, no `worldAtlas` reorder). A place+delete cycle on a keyless doc converges back to key-absent (canonical unbound shape).

### Files changed

- `src/components/hex-map/hooks/useMapLoader.js` — the fix (envelope key-omission + presence ref + hoisted helper + comment updates).
- `src/components/hex-map/hooks/useMapLoader.api.test.js` — 4 new regression tests (zero-PUT keyless open census across 2 mounts; real-edit envelope WITHOUT the key — TRUE absence pinned via `Object.keys` because toEqual's undefined-tolerance would pass both faces; keyed-`[]` echo through open+edit; place-rides-key + delete-converges-to-key-absent) + the unsettled-doc settling-PUT fixture MIGRATED (it pinned the old `placedEncounters: []` stamp — no-legacy policy: fixtures that pinned the removed branch update with the migration).

### Verification

- **Live repro re-run (Playwright, test-campaign, fresh boot on the fixed client):** cold-restored faerun-overview.json to HEAD (key ABSENT) → Maps → Open "Faerûn — World Map" → 5 s zero interaction → left via Inventory. BEFORE fix (same session): 1 PUT + ` M faerun-overview.json` with `+ "placedEncounters": [],` before `zoom` + `worldAtlas` moved before `name` — reproduced 1:1 with the bug file. AFTER fix: **0 PUTs** (network census: 2 GETs only), `git status --porcelain public/campaigns/test-campaign/maps/` EMPTY — byte-identical to HEAD; the running server did not re-dirty it.
- **Adjacent (keyed path, shared lane):** poi-showcase (stores `placedEncounters: []`, fitVersion stamped) open → 5 s → leave → 0 PUTs, file clean — the echo law holds; no regression on keyed docs.
- **Tests:** `npx vitest run src/components/hex-map/hooks/useMapLoader.api.test.js` → 15/15; whole touched folder `npx vitest run src/components/hex-map/` → 95 files / 780 tests green.
- **Lint:** both touched files `npx eslint` → 0 warnings. Full `npm run lint` reports ONE warning in `symbolHandler.js` — the CONCURRENT fixer's in-flight file (character-bucket PATCH lane cluster), untouched by this fix.
- **Cleanup:** Admin cleared change-data + campaign log (GET `{}` / `[]`; both data files ABSENT on disk); browser closed; faerun-overview.json cold-restored and verified clean (`git diff` empty).
