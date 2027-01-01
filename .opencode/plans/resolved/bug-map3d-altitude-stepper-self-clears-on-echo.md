# bug-map3d-altitude-stepper-self-clears-on-echo

### Summary
After every SUCCESSFUL 3D altitude press, the stepper chip and the token selection self-clear ~1-2 s later with zero user action: the press's own map-doc autosave echo replaces the `mapData` object, and Map3D's "structural rebuild" selection-clear effect (identity deps `[gridSize, walls, placedItems]`) re-fires on the fresh `mapData.walls` array identity and drops the pinned selection. The 2D token-menu path is unaffected (the menu stays open and relabels in place), so the twin doors behave differently on the same write.

### Steps to reproduce
1. In test-campaign (GM, localhost), Maps → open an indoor map → switch to 3D.
2. Click a token's floor cell to select it → the `.map3d-altitude-chip` stepper appears ("Name: N ft" + − / + buttons).
3. Press + once → the altitude changes and the chip relabels immediately (e.g. "Name: 5 ft").
4. Hands off for 3 seconds (the map autosave debounce is ~1 s, then the map-data SSE echo lands).
5. Observe: the chip AND the selection ring are GONE (census `selectionRing` 0), with no user action in between. Re-selecting the token is required for the next press.

Live witness (2027-01-01, QA Size Sbx sandbox, AasimarTest at 5 ft): press → chip "15 ft" ring 1 at +400 ms → chip null ring 0 at +3.4 s, zero interaction; the 2D control leg in the same session: identical successful press via the 2D token menu → the menu SURVIVED its own echo (still open, "Altitude: 15 ft" → "Altitude: 20 ft" relabel in place, 2D chip "↑20 ft" painted) after 3 s hands-off. The defect is 3D-only.

Friction amplifier: the stepper is a quantum control (5 ft per press) — climbing 30 ft is 6 presses, and each press loses its chip ~1.5 s later, so every step costs a re-select (and on grounded boards re-selecting an airborne token requires hitting its small floor cell — see bug-map3d-airborne-token-body-pick-parallax, where the natural body click fails or misfires).

### Expected behavior
The stepper persists across the write's own echo for repeated quantum presses (the 2D menu's "stays open, relabels in place" design is the in-app precedent for the same lane). The structural clear should fire on ACTUAL structural changes (gridSize resize, wall edits, placedItems content changes), not on players-only document saves.

### Actual behavior
The chip + selection unmount ~1-2 s after each successful press (autosave PUT → map-data SSE echo → new `mapData` object → new `mapData.walls` array identity → the effect's identity comparison sees a "change" → `setSelection(null)` + `sceneRef.current?.clearSelection()` + `setWandDraft(null)`).

### Likely location
`src/components/map/Map3D/Map3D.jsx:284-288` — `useEffect(() => { setSelection(null); sceneRef.current?.clearSelection(); setWandDraft(null); }, [gridSize, walls, placedItems])`, with `walls` destructured from `mapData` at :40. The echo replaces `mapData` wholesale (parsed JSON → every array is a fresh instance), so ANY document save — including a players-only altitude step — re-fires this "structural" clear. The same effect also drops the wand's pinned draft origin and the Phase-2 move selection + reachable preview on unrelated saves (twin faces, not live-verified this run — the move selection legitimately retires on commit, but an UNRELATED save mid-selection should not clear the preview).

### Suggested fix
Make the clear content-driven instead of identity-driven: compare the structural inputs by content (e.g. a serialized/length-key signature of walls + placedItems + gridSize, or a structural-version counter bumped only by real structural edits — the map doc already distinguishes field families), or have the map-data adoption path preserve array identities for unchanged fields. Pin with a test: successful altitude press → map-data echo with unchanged walls/placedItems content → selection survives.

### Severity
Minor UX issue. No data loss and no dishonest state — every press that lands is honest on disk, in the log, and on the 2D face; the defect is control persistence (the shipped 3D stepper self-destructs between quantum presses, forcing a re-select per 5 ft). Rated above cosmetic because the lane's primary interaction (repeated climbs/descents) is systematically interrupted, and the same over-firing effect puts the wand draft origin at risk on unrelated saves (unverified twin).
## Resolution

**FIXED 2026-12-31.** Root cause confirmed exactly as the black-box guess: the effect at `Map3D.jsx` cleared on IDENTITY deps `[gridSize, walls, placedItems]`, and the map-data adoption path (`useSSESync.js:86`) rebuilds `walls` as `new Set(...)` on EVERY echo — so a players-only altitude step (wholesale mapData replacement, fresh identities around unchanged content) re-fired the "structural" clear and dropped the selection, the chip, the wand draft, and the reachable preview. (`placedItems`/`gridSize` were already identity-safe: the SSE guard deep-compares and skips content-equal writes; `walls` was the sole fresh-identity culprit, and the scene's `selectionGroup`/`_selection` live OUTSIDE `mapGroup`, so the ring itself survives a rebuild — the live wipe was purely the React effect.)

**Fix chosen (minimal, established pattern):** content-driven comparison in Map3D's own effect — the semantic the effect always claimed ("structural rebuild invalidates pinned state") implemented literally. The effect still RUNS on every identity change (dep list unchanged); it only CLEARS when the structural inputs changed in CONTENT, via lodash `isEqual` (order-insensitive Set compare, key-order-insensitive object compare — the same map-lane idiom `useMapLoader.js` uses for its snapshot compares). The comparator `hasStructuralChanged` is a module-scope pure function (the Map3D host sits at the eslint complexity ceiling — no new conditional in the component body). The adoption path was deliberately NOT changed: identity-preserving walls in `useSSESync` would only fix the echo path and change shared-hook behavior for every consumer; the content law belongs where the "structural" semantics live.

**Files changed:**
- `src/components/map/Map3D/Map3D.jsx` — `isEqual` import + module-scope `hasStructuralChanged(prev, next)` helper + the clear effect reworked (ref-held previous structural inputs; first run still counts as changed; committed-move retire-on-commit untouched — it rides the explicit `clearSelectionNow` lane).
- `src/components/map/Map3D/Map3D.structural-clear.test.jsx` — NEW regression pin (4 tests): players-only echo keeps selection + chip + second quantum press without re-select; wand draft origin survives the echo (twin face); REAL structural changes still clear (wall edit / gridSize resize / placedItems content); walls-only Set REORDER echo does not clear.

**Verification — captured output:**

Pre-fix discrimination (effect temporarily reverted, fix restored after): `Test Files 1 failed (1) / Tests 3 failed | 1 passed (4)` — the survival legs genuinely fail without the fix.

Post-fix:
```
npx vitest run src/components/map/Map3D/Map3D.structural-clear.test.jsx
 Test Files  1 passed (1)
      Tests  4 passed (4)

npx vitest run src/components/map/Map3D/
 Test Files  17 passed (17)
      Tests  146 passed (146)   (142 baseline + 4 new)

npm run lint   → clean (zero warnings, --max-warnings 0)
```

Live re-verification (test-campaign, throwaway sandbox "QA Sbx Alt Echo" 10×10, AasimarTest row `flySpeed:60` rig, 3D view, floor-cell pick at +400 ms then hands-off ≥3.4 s per press):
- Press 1 (+): `at400 {chip:"AasimarTest: 10 ft−+", ring:1}` → `at3800 {chip:"AasimarTest: 10 ft−+", ring:1, altitudeDropLine:1}` — chip AND ring SURVIVE the echo (pre-fix: chip null / ring 0 at +3.4 s, reproduced at session start on the same rig).
- Press 2 (+) WITHOUT re-selecting: `press2At400 {chip:"AasimarTest: 15 ft−+", ring:1}` → `press2At3800 {chip:"AasimarTest: 15 ft−+", ring:1}`.
- REAL structural change (curl wall-edit PUT `walls:["5,5"]` → echo): `chip:null, ring:0, census.walls:1` — still clears.
- Adjacent lanes: 2D token-menu altitude leg intact (menu SURVIVED its own echo, "Altitude: 20 ft" relabel in place, "↑20 ft" airborne chip); wand cone draft origin SURVIVED an identical-content PUT echo (hint still "origin is pinned"); move-selection reachable preview (ring 1 / reachable 99) SURVIVED an unrelated-save echo, and a committed move still retired the selection cleanly (ring 0 / reachable 0, token disk-proven (2,2)→(2,3)).
- Console: 0 errors. Disk: sandbox altitudeFt autosaved honestly (15 → 20 via the 2D leg).

Cleanup: sandbox map DELETED (maps dir back to 12, `qa-sbx-alt-echo` gone); Admin `Clear Change Data` + `Clear Campaign Log` fired and GET-verified (`{}` / `[]` / store files absent); `git status --porcelain` shows ONLY ` M src/components/map/Map3D/Map3D.jsx` + `?? src/components/map/Map3D/Map3D.structural-clear.test.jsx` (all pre-existing campaign files byte-identical).

Dual-ruleset: N/A — UI/map lane, no rules module involved. No log-row lane touched (the fix clears client interaction state only).
