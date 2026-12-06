# bug-hex-map-field-lanes-two-tab-lost-update

**Filed 2026-12-05 (explore run BB, HEAD `77d7e1708`).** Hex twin of the just-fixed `bug-two-gm-tabs-map-doc-edit-silently-reverted.md` (resolved by `bdbdb850d`) — the fix landed players-only on the indoor lane; the hex doc’s field-level adoption lanes are still exposed.

### Summary
Two GM tabs open on the same outdoor/hex map: simultaneous marching-order (or any array/scalar doc field the hex SSE sync adopts field-by-field — weather, pois, terrain, rivers, roads, partyPosition) edits from each tab race, and the loser tab’s already-ACKed (200) edit is silently replaced by the winner’s snapshot on the map-data SSE echo. The final disk doc carries only one of the two committed edits, with zero console feedback.

### Steps to reproduce
1. In `test-campaign`, create a sandbox outdoor map (API is fine): `POST /api/campaigns/test-campaign/maps {"name":"BB Hex Sbx","type":"outdoor"}` — a mounted board seeds `marchingOrder` with the full 15-name roster (baseline: HexWarlock idx 12, CelestialWarlock idx 2).
2. Open the map in TWO localhost GM tabs; on each, click `Manage marching order` so both `.marching-order-panel`s are open; let both settle (~2 s, no pending saves).
3. Click in tab A: `Move up HexWarlock` and, in the same instant (Playwright `Promise.all`), in tab B: `Move down CelestialWarlock`.
4. Wait ~4 s, then `GET /api/campaigns/test-campaign/maps/bb-hex-sbx` and read `marchingOrder`.

### Expected behavior
Both flips survive (the indoor `players[]` lane post-`bdbdb850d` converges to both disjoint edits — same doc, same race shape, witnessed clean this run). At minimum the loser gets feedback; the planner lanes instead 409 stale writers.

### Actual behavior
Race witness (per-tab PUT recorders; `[hw,cw]` = HexWarlock/CelestialWarlock indices):
- t+1.02 s — tab A flush `[11,2]` (its flip) → 200, published;
- t+1.02 s (+1 ms) — tab B flush `[12,3]` (its flip) → 200 wins disk;
- tab A ADOPTS B’s snapshot wholesale — its committed flip visually reverts in the still-open panel;
- t+2.05 s — both tabs echo-chase `[12,3]`; final disk `{hw:12, cw:3}` — tab A’s ACKed edit LOST.
Reproduced twice (second pair: ElderPaladin move-up lost the same way). Zero console errors/warnings on the loss.
Sequential control (same two flips, ~1.6 s apart): BOTH land (`{hw:11, cw:4}`, both panels show the merged order) — echo re-anchor self-serializes < 1 s, so the loss is specific to the concurrent interleave.

### Likely location
Confident on mechanism: `src/components/hex-map/hooks/useHexMapSSESync.js` (:44-46) applies each present snapshot field (`marchingOrder`, `partyPosition`, `weather`, `pois`, …) through plain equality-guarded setters — a wholesale replace of local state with NO awareness of the hex loader’s `pendingSaveRef`/`lastSavedRef` (`src/components/hex-map/hooks/useMapLoader.js` :544-555, which holds the save-lane baseline but never re-applies local deltas on adoption). The indoor twin `src/components/map/hooks/useSSESync.js` gained `mergeUnflushedPlayers` in `bdbdb850d`; the hex side got only the `bb8682a0f` fail-fast port.

### Suggested fix
Port the `bdbdb850d` pattern to the hex sync: expose a `mergeUnflushedField(snapshot, local, baseline)`-style helper from the hex `useMapLoader` (baseline = `lastSavedRef.current`) and route `marchingOrder` (name-keyed array — re-apply locally-moved names or fall back to whole-array-if-locally-dirty) through it in `useHexMapSSESync`. Decide per-field whether the id/re-key merge applies (`pois` by id; scalar lanes like `weather`/`partyPosition` can’t merge — document them as LWW-with-toast or add a base-version guard like the combatSummary lane’s `boardVersion`).

### Severity
Data integrity risk — an acknowledged (HTTP 200) GM edit silently vanishes from the shared board and disk, with zero feedback, exactly the class the indoor fix deemed a bug.

## Resolution

**FIX: FIXED — 2026-12-05 (fixer subagent, dev pair `test-campaign` lock).**

**Root cause (confirmed as the bug file guessed):** `useHexMapSSESync.js` applied each present snapshot field (`marchingOrder` among them) through plain equality-guarded setters — a wholesale replace of local state with no awareness of the hex loader's last-saved baseline (`lastSavedRef`) — so a concurrent tab's snapshot adoption stomped this tab's flushed-but-not-yet-re-anchored (or still-in-debounce) marching-order flip, and the loser's echo-chase flush then replayed the winner's bytes. The indoor twin fix `bdbdb850d` (`mergeUnflushedPlayers`) had never been ported to the hex lane.

**Fix (port of the established indoor pattern; no new architecture):**
- `src/components/hex-map/hooks/useMapLoader.js` — new `mergeUnflushedMarchingOrder(snapshotOrder, localOrder)` owned by the loader (baseline = `lastSavedRef.current.marchingOrder`), mirroring the indoor `mergeUnflushedPlayers` placement/shape: clean board or malformed/no-baseline inputs ⇒ snapshot verbatim (pre-fix bytes preserved for echo suppression + foreign adoption); locally-dirty board ⇒ name-keyed three-way merge — names this tab moved/added since the baseline win at their local index, locally-removed names never resurrect, baseline-unknown snapshot adds land, everything else adopts the snapshot's position. Returned from the hook.
- `src/components/hex-map/HexMap.jsx` — pulls `mergeUnflushedMarchingOrder` off the loader and passes it into `useHexMapSSESync` (same wiring as indoor `Map.jsx`).
- `src/components/hex-map/hooks/useHexMapSSESync.js` — `marchingOrder` leaves the generic fieldSetters loop and routes through the merge via the functional setter form (present-lands law unchanged; unwired lane keeps the pre-fix direct dispatch).

Per-field decision (as the suggested fix asked): only `marchingOrder` merges (name-keyed board-editor lane, the witnessed loss). The other lanes keep whole-doc last-write-wins by design — scalar lanes (`weather`, `partyPosition`, `gridSize`, zoom/pan) cannot merge, and `terrain/rivers/roads/pois` are GM editor-scope lanes the visitor all-tab write lane already 403-guards (outdoorEditorDelta); `pois` is additionally written by server-side lanes (travel/enter/POI panel) where a client re-key merge would fight generator-era docs. No server/base-version change made — same scope decision as the indoor twin fix.

**Live verification (test-campaign, two localhost GM tabs, `bb-hex-sbx` sandbox, per-tab PUT recorders):**
- Pre-fix repro (fresh): A flush `[hw11,cw2]` @1038ms 200-lands; B flush `[hw12,cw3]` @1039ms wins disk; A echo-chases `[12,3]` @2098ms; final disk `{hw:12,cw:3}` — A's ACKed flip silently lost. Exact bug-file witness reproduced.
- Post-fix race 1 (same pair, crossed flushes): merged doc `[hw11,cw4]` reaches disk; final disk `{hw:11,cw:4}` — BOTH flips survive; both panels converge.
- Post-fix race 2 (ElderPaladin-down vs FixtureFighter5e-up, flushes cross at +1041/+1043ms, both first flushes replay the winner): both tabs' second flushes at dt≈2099ms carry the MERGED `[ep:7,ff:8]` — disk keeps both flips, both panels show both flips. (Recorder shows double log lines per PUT — harness artifact of re-wrapped `window.fetch`, not app traffic.)
- Sequential control post-fix: both flips still land (`hw:10, cw:5` both panels). Indoor lane untouched by this change (its twin test still green). Zero console errors/warnings across the session.

**Tests/lint:** new `src/components/hex-map/hooks/useHexMapSSESync.unflushed-marching-order.test.js` (5 tests: wired race merge + flush-carries-both, clean-board wholesale replace + echo-storm-free replay, direct merge law incl. removals/adds, no-delta/no-baseline verbatim, unwired dispatch) — `npx vitest run` green; whole `src/components/hex-map` folder green (64 files / 622 tests); `npm run lint` clean (zero warnings).

**Cleanup:** sandbox map deleted (disk file gone, ghost 404), Admin-lane change-data cleared (`{}`) and log cleared (`[]`), campaigns/ back to the 5 baseline folders, dev pair killed by PID with ports dark.
