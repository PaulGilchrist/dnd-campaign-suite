# Two GM tabs editing one map document: the loser's committed drag is silently reverted and its edit lost

## Summary

When two GM tabs have the SAME indoor map open and both drag tokens within the same autosave-debounce window, the tab whose debounced PUT has not yet flushed silently LOSES its just-committed drag: the foreign tab's `map-data-*` SSE snapshot wholesale-replaces the victim's `players` array (including the unflushed local edit), the victim's board visually snaps the token back to the pre-drag cell, and the victim's own subsequent PUT replays the winner's bytes. The edit is permanently lost with zero feedback — no strip, no toast, no console line, no 409. This is the same silent-optimistic-divergence family as the already-fixed `bug-map-autosave-silent-write-loss.md` (`1b5dd29ae`), on the SSE-adoption path instead of the save-failure path.

## Steps to reproduce

1. In `test-campaign` (localhost/GM origin), create a disposable indoor sandbox via API so baseline maps absorb churn:
   `POST /api/campaigns/test-campaign/maps` body `{"name":"BA Indoor Sandbox","displayName":"BA Indoor Sandbox","type":"indoor","gridSize":20,"players":[{"id":"feyranger","name":"FeyRanger","gridX":2,"gridY":2},{"id":"fixturefighter5e","name":"FixtureFighter5e","gridX":5,"gridY":2}]}`
2. Tab A: Maps → `Open "BA Indoor Sandbox"` (tokens render). Tab B (second tab, same browser/context): Maps → open the SAME sandbox.
3. Confirm disk baseline: `GET /api/campaigns/test-campaign/maps/ba-indoor-sandbox` → `players` = FeyRanger (2,2), FixtureFighter5e (5,2).
4. In ONE scripted step (or two humans as fast as possible): tab A drags the FeyRanger token ~3 cells; tab B drags the FixtureFighter5e token ~3 cells. Both drops commit optimistically — both boards show their token at the new cell immediately.
5. Wait ~4 s (both debounce windows + echoes settle). Read `players` on both boards and `GET` the map doc.

## Expected behavior

Both moves land on disk (both tabs edited DIFFERENT tokens — a conflict at all is unnecessary), or, if whole-doc last-write-wins is truly intended, at minimum the victim gets the honest failure/divergence face the map lane already owns since `1b5dd29ae` (`.map-save-status[role=alert]` strip / a plain-English notice that their edit was superseded) — never a silent visual revert of an edit the user already made.

## Actual behavior

Witnessed twice (runs scripted via Playwright `page.mouse` on two same-context tabs; control leg proves both tabs' drags commit honestly when solo):

- Round 1: A drags FeyRanger (2,2)→(6,2); B drags FixtureFighter5e toward (5,5). Final disk: `players: [FeyRanger (6,2), FixtureFighter5e (5,2)]` — B's move never lands. B's board eventually renders the revert.
- Round 2 (content-captured): A's PUT flushes at t+0 s carrying `[[FeyRanger,6,5],[FixtureFighter5e,5,2]]` (200). B had already committed its drag on-screen (disc measured +142 px right, later +142 px down — mid-drag board sample proves the local commit). The foreign echo lands ~100 ms after A's PUT, and B's debounced PUT ~1.6 s later carries **`[[FeyRanger,6,5],[FixtureFighter5e,5,2]]` — the winner's exact bytes, NOT B's own drag**. B's board visibly snaps the FixtureFighter5e disc back to its seed cell (`posB1 (878,230) → posB2 (736,230)`). Disk keeps only A's moves.
- CONTROL leg (tab B alone, tab A idle): B's drag (5,2)→(8,5) commits, PUT body carries `[[FeyRanger,6,5],[FixtureFighter5e,8,5]]` (adopting A's older truth — the mirror is NOT stale at mount), 200, disk + both boards agree. So the loss is specific to the concurrent window, not rig artifact.
- Console at census: `Total messages: 4 (Errors: 0, Warnings: 0)` — the revert produces ZERO feedback of any kind.

## Likely location

High confidence (grep + observed bytes, not guesswork):

- `src/components/map/hooks/useSSESync.js:40-42` — the `map-data-<campaign>-<map>` handler merges the full snapshot with `players: mergedField(data.players, prev?.players).map(...)` — a wholesale array REPLACE with NO awareness of the loader's unsaved-edit state (`useMapLoader.js` `pendingSaveRef`/`lastSavedRef` are never consulted).
- `src/components/map/hooks/useMapLoader.js` — the debounced flush builds its PUT payload from the (now replaced) `mapData`, so the victim's queued edit is superseded before it ever reaches the wire (the comment at `requeueFailedSave` even pins the scope: "whole-doc PUTs are last-write-wins by design" — written for the retry queue, but nothing on the adoption path distinguishes an echo that stomps an UNFLUSHED local edit from one that doesn't).
- `server/routes/maps.js` PUT `/maps/:mapname` — no base-version/stamp guard for the multi-GM-tab case (contrast `campaigns-changedata.js` `staleCombatSummaryBase` and the planner `updatedAt` 409 family, which guard every other multi-writer lane).

## Suggested fix

Start in `useSSESync.js`/`useMapLoader.js`: when an inbound snapshot lands, do NOT overwrite locally-modified-since-`lastSavedRef` tokens/fields — diff the candidate snapshot against the last-saved baseline and re-apply the local unflushed delta (per-token by `id`, since tokens are id-keyed) before queueing/flushing; the next flush then carries both moves. Alternative (heavier, matches sibling lanes): stamp the doc with a `docVersion`/`updatedAt` base guard on the PUT lane (server 409 like the planners) — but for disjoint edits a merge is strictly better than a toll. If the owner rules whole-doc LWW is intended even for disjoint edits, the minimum honest face is the existing `.map-save-status` divergence strip naming that a local edit was superseded — never silence.

Additional investigation needed: whether the hex (`useHexMapSSESync.js` per-field law) and fog `revealed` lanes share the same stomp window (the same snapshot-merge law applies; likely the same fix site).

## Severity

Data integrity risk — a GM's map edits (token placement is the primary board-editing verb) are silently destroyed whenever two GM tabs dwell the same doc; no surface ever tells them their edit was lost.

## Resolution

FIXED 2026-12-05 (fix subagent run BB).

**What was actually wrong** — the "Likely location" was confirmed exactly: the `map-data-<campaign>-<map>` adoption in `useSSESync.js` wholesale-REPLACED `players` with the inbound full-document snapshot with zero awareness of the loader's unflushed edit state. Live repro (two same-context tabs, staggered `page.mouse` drags inside the 1 s debounce): the victim's debounced PUT carried the **winner's exact bytes** (`[[feyranger,5,3],[fixturefighter5e,5,2]]` — the victim's own drag was gone from the payload), its board visibly snapped the disc back to the seed cell, disk kept only the winner's move, console 0 errors / 0 warnings.

**Fix (the suggested per-token client-side merge, taken as proposed)** — a server `docVersion`/409 stamp was NOT adopted: it would toll every disjoint edit and add a stamp lifecycle to the whole-doc lane, while the merge converges disjoint edits for free. The `.map-save-status` divergence strip stays as the save-failure backstop, unchanged.

- `src/components/map/hooks/useMapLoader.js` — new `mergeUnflushedPlayers(snapshotPlayers, localPlayers)`: diffs the live state against the `lastSavedRef` baseline (the bytes this tab last gave the server) and re-applies the unflushed delta **by token id** — locally-modified/added rows win over the snapshot's rows, locally-deleted rows are never resurrected, untouched tokens adopt the snapshot version, foreign adds land. A clean board (local deep-equals baseline), a non-array snapshot, or a missing pre-load baseline returns the snapshot verbatim — the pre-fix replace bytes are preserved for echo suppression and normal adoption.
- `src/components/map/hooks/useSSESync.js` — a PRESENT `players` key routes through the injected merge before landing; an ABSENT key keeps the prev-preserve law untouched.
- `src/components/map/Map.jsx` — wires `mergeUnflushedPlayers` from the loader into `useSSESync` (the baseline lives with the save lane, so the loader owns the merge; the SSE seam stays a thin router).

The next debounced flush then carries BOTH tabs' moves; the pre-existing adopt→replay PUT (adopted doc ≠ own baseline → one byte-identical re-PUT, converges after the ack) is unchanged and now pinned by test.

**Hex / fog investigation (as requested)** — the stomp window is structurally shared, but the minimal merge does NOT extend cleanly:
- Hex (`src/components/hex-map/hooks/useHexMapSSESync.js`): same wholesale per-field replaces over a loader that has the identical `pendingSaveRef`/`lastSavedRef` architecture, so the window exists — but its fields (`terrain`/`roads`/`rivers` grids, `zoom`/`pan` scalars, `marchingOrder`/`partyPosition`) are not id-keyed record sets and the live state is split across 11 separate setters with no single doc diff seam; a per-key merge law needs a per-field identity design, not this pattern.
- Indoor fog `revealed` + `placedItems`: same present-lands replaces on the same snapshot; a per-cell union for `revealed` would fight honest whole-clears (a foreign `Reset Fog` arriving while the local tab's mount-time LOS auto-grow is still an unflushed delta against its stale baseline would be permanently resisted). Left as residual.
- Residual recorded: only the `players` lane (the primary board-editing verb) is merge-protected; foreign snapshots can still supersede concurrent-window edits on the fog/props/hex lanes.

**Verification**
- New regression test `src/components/map/hooks/useSSESync.unflushed-players.test.js` (4 tests, Map.jsx wiring mirrored: real loader + real SSE sync): (1) unflushed move + foreign snapshot → board keeps BOTH and the flush PUTs BOTH (the exact broken wire face); (2) clean board → wholesale replace + single converging adopt-replay (no echo storm); (3) merge law direct: modified wins / untouched adopt / deletion not resurrected / additions land; (4) no-delta & malformed → snapshot verbatim.
- Touched-area runs: `src/components/map/hooks` 26 files / 281 tests green (incl. the existing `useSSESync.test.js` present-lands + `lighting`/`lastKnownMode` blocks untouched); `src/components/map` 129 files / 1115 green; `npm run lint` clean (zero warnings); full `npm run test:run`: see return message.
- LIVE re-verify in `test-campaign` after reloading both tabs onto the new client code: **staggered leg** (original repro) — victim's PUT carried `[[feyranger,7,3],[fixturefighter5e,7,5]]` (own move ADOPTED, not replayed), both boards converged showing both tokens moved, disk `[(7,3),(7,5)]`. **True-simultaneous `Promise.all` leg** — both tabs' final PUTs carried both moves, disk `[(7,4),(7,4)]`. **Solo drag** still lands with no strip.
- Veil-toggle sanity: the pair's board presses 400'd `unknown map field(s): lighting, lastKnownMode` — traced to the long-running :80 process booting 15:57, ~10 min BEFORE `8c152c94b` (16:07) landed the whitelist (no-watcher artifact, not a regression; no server code was touched this run). Current code proved live on a throwaway `PORT=8123` server: PUT with both flags 200 + `lighting=True lastKnownMode=True` round-trip on disk; client-side flag adoption remains pinned by `useSSESync.test.js`.
- Cleanup: sandbox `BB Indoor Sandbox` deleted (ghost GET 404), maps dir back to the 4 baseline files; both Admin clears ridden in-app (`Yes, Clear Change Data` / `Yes, Clear Log`), browser closed before GET-verify: change-data `{}`, log `[]`, disk stores absent; `git status` carries only this fix's 4 files.

