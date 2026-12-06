# Two GM tabs concurrently painting walls: the loser's painted wall cells are silently reverted (walls lane of the map-doc interleave family)

Filed 2026-12-05 (explore run BC, HEAD `e3465fd7a`).

## Summary

The two-GM-tab map-doc autosave interleave was fixed for indoor `players[]` (`bdbdb850d`) and for hex `marchingOrder` (`09c806b5e`), but the indoor `walls` lane is still adopted wholesale on the `map-data` SSE echo with no unflushed-edit merge. Two GM tabs that paint wall strokes on the same indoor map inside the ~1 s debounce window converge both boards and the disk onto the WINNER's wall set only — the loser's painted cells vanish from its own board and never reach disk, with zero console error, zero toast, zero strip. Same silent-lost-update class as both fixed twins.

## Steps to reproduce

1. In `test-campaign`, API-seed an indoor sandbox map (grid 10) with two roster tokens and a small `revealed` seed (run BC used `BC Fog Sbx`), `PUT …/activate` it.
2. Open the board in TWO GM tabs (two `:5173` tabs, Maps manager → `Open "BC Fog Sbx"`), let both settle (~2.5 s; fog census equal on both).
3. Arm `Paint` (exact-textContent toolbar button, `aria-pressed` flips `true`) in BOTH tabs.
4. `Promise.all` two disjoint `page.mouse` strokes ~100 ms apart (inside the 1 s autosave debounce): tab A drags cells (7,1)→(8,1); tab B drags cells (1,7)→(1,8). Cell centres from the `svg.grid-svg` viewBox math (playbook §671 idiom).
5. Wait 4 s, then GET `http://localhost:80/api/campaigns/test-campaign/maps/bc-fog-sbx`.
6. CONTROL (sequential): paint (9,1) in tab A, wait 2.8 s (lands + both tabs adopt), paint (9,0) in tab B, wait 2.8 s.
7. REPRODUCE: race two more fresh disjoint pairs ~80 ms apart (run BC: tab A (6,8)→(6,9) vs tab B (8,6)→(9,6)).

## Expected behavior

Both tabs' painted wall cells survive to disk and both boards keep showing them — the merge-on-adoption law already shipped for `players[]` (indoor) and `marchingOrder` (hex) must apply to `walls` too, so each tab's unflushed/local-dirty wall delta re-applies against the foreign snapshot and the next flush carries the union.

## Actual behavior

- Race 1 disk `walls`: contains tab B's `1,7`+`1,8`, tab A's `7,1`+`8,1` ABSENT (16 cells = baseline 14 + B's 2).
- BOTH tabs' boards render 16 `.wall-cell` elements — tab A's committed strokes visibly revert on its own board (adopted the winner's snapshot) and its echo-chase flush replays the winner's bytes.
- Race 2 (fresh pairs, 76 ms gap): identical — tab B's `8,6`+`9,6` survive, tab A's `6,8`+`6,9` lost (20 = 18 + 2).
- Sequential CONTROL: BOTH cells land (18 walls) — the loss is concurrent-only (echo re-anchor self-serializes sequential saves, same law as the fixed twins).
- Console census across the whole session: 0 errors / 0 warnings — totally silent.

## Likely location

Confident from code read: `src/components/map/hooks/useSSESync.js:58` adopts every snapshot with a present `walls` key as `new Set([...mergedField(data.walls, prev?.walls)].filter(isWallRow))` — a wholesale replace with only the row-shape filter. The unflushed-merge fix (`mergeUnflushedPlayers`, wired at :49-51) covers `players` ONLY; `walls` has no `mergeUnflushed*` twin, so the tab whose debounced flush is pending (or ACKed but whose baseline hasn't caught the foreign snapshot) has its painted cells dropped on adoption, and the same file's law comment at :41-45 names players as the sole merged array lane. Server side needs nothing: the PUT lane is whole-doc LWW by design; the fix is adoption-side re-merge + re-flush, exactly the indoor `players` / hex `marchingOrder` shape.

## Suggested fix

Port the proven pattern a third time. In `src/components/map/hooks/useMapLoader.js` add `mergeUnflushedWalls(snapshotWalls, localWalls)` mirroring `mergeUnflushedPlayers` (:249) — baseline `lastSavedRef.current?.walls`, clean board (`isEqual(local, baseline)`) adopts verbatim, otherwise cell keys this tab ADDED since the baseline survive (union-in) and keys this tab REMOVED since the baseline are never resurrected (Erase strokes!), every other key adopts the snapshot. Route `walls` through it via the functional-setter form in `useSSESync.js:58` when the loader supplies the merge (same wiring shape as `mergeUnflushedPlayers`). Note walls are Set-typed client-side vs array on disk — normalize both sides before diffing. Consider the same law for `revealed` (:59): concurrent drag-reveals mostly self-heal via the LOS auto-grow effect (`Map.jsx:425`) so it is lower priority, but painted-then-forgotten memory cells can still race; `items`/`pois` conditional lanes (:71-72) are the same unmerged class for concurrent dress/POI edits.

## Severity

Data integrity risk — a GM's authored walls are silently destroyed whenever two GM tabs edit one map concurrently (a normal co-working pattern); zero feedback makes it unfindable except by diffing the board against your own memory. Same severity posture as the two resolved twins.

## Resolution

**DISPROVED-BY-POLICY — owner ruling 2026-12-05 (no code changed, fix cancelled in flight).**

The GM is a single person on a single machine. The GM MAY keep several tabs open simultaneously
(e.g. a TV/screen tab alongside a working tab, or a map tab alongside an initiative-tracker tab),
but only ONE tab is ever ACTIVE — all of the GM's editing input (clicks, drags, typing) happens in
that single active tab. CONCURRENT/SIMULTANEOUS GM editing from two tabs is therefore the
impossible scenario this bug assumes: it is NOT a supported situation and bugs of this class are
not bugs (AGENTS.md "Single GM Machine", MANDATORY). Never fix them, never design merge-on-adoption
protection for them, and never reproduce them as a two-GM-tab simultaneous-edit scenario in
QA/exploration runs. Sequential tab-to-tab editing (finish and settle in one tab, then edit in
another) remains fine and already self-serializes — this bug's own sequential CONTROL leg proves
every edit lands when strokes are not simultaneous.

Process record for this fix attempt:

- The mechanical face WAS reproducible live in `test-campaign` (API-seeded sandbox `Fix Walls Sbx`,
  two localhost tabs, victim tab painting a cell and holding the pointer while the other tab
  completed + flushed a stroke: the held cell vanished from the victim's board and never reached
  disk, zero console) — the analysis in this file was technically accurate against `useSSESync.js`
  wholesale `walls` adoption.
- A fix (third `mergeUnflushed*` twin: `mergeUnflushedWalls` in the indoor `useMapLoader` routed by
  `useSSESync`, + regression test) was implemented and green, then **fully reverted** when the
  owner ruling arrived mid-run. Working tree back to HEAD for
  `src/components/map/hooks/useSSESync.js`, `src/components/map/hooks/useMapLoader.js`,
  `src/components/map/Map.jsx`; new test file `src/components/map/hooks/useSSESync.unflushed-walls.test.js`
  deleted; map hooks suite at HEAD (284 tests green); sandbox map DELETED (ghost GET 404);
  change-data cleared to `{}` and log `[]`.
- Prior same-family merges stay shipped as-is: indoor `players[]` (`bdbdb850d`) and hex
  `marchingOrder` (`09c806b5e`) — they also guard player-writable token/travel data. The
  `mergeUnflushed*` pattern will NOT be extended to any further GM-editor lane (`walls`,
  `revealed`, `items`, `pois` stay wholesale-adopt/LWW by design).

Disposition: moved to `resolved/`.
