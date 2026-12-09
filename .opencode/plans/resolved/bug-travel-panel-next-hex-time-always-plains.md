# Travel panel "Next hex" time is ALWAYS the plains time — TravelPanel reads .q/.r off {col,row} offset path points

### Summary
After the hex-offset conversion (`d271f4cd3`), travel path points are `{col,row}` bytes, but `TravelPanel.jsx:384` still builds the terrain lookup key as `` `${currentHex.q},${currentHex.r}` `` — both fields are `undefined`, the key is the string `"undefined,undefined"`, the terrain map misses, and the `|| 'plains'` fallback silently answers. The "Next hex" travel-stat therefore ALWAYS displays the PLAINS travel time (1h 30m at Normal pace) no matter what terrain the party is actually crossing — hills/desert/forest (1.0) should read 2h, swamp/tundra (1.5) 3h, mountains (2.0) 4h, water (4.0) 8h. Display-only: the budget/accrual lane, log rows, and path bytes are all honest.

### Steps to reproduce
1. In test-campaign (or any campaign), open an outdoor hex board with mixed terrain (the repro rode a carved `sword-coast-north` section, 130×150).
2. Arm Travel mode (Normal pace, any weather).
3. Click a destination several hexes away so the route crosses a NON-plains hex (e.g. desert/hills/mountains).
4. Read the panel's "Next hex" stat BEFORE advancing, then press `Advance One Hex` and read it again.
5. Compare with the Budget row and the `travel advance` log rows (both name the true terrain).

### Expected behavior
"Next hex" shows the travel time of the hex the stat is about (the code reads `path[pathIndex]`), computed from THAT hex's terrain: `getHexTravelTime(terrain, pace, horseback)` = `hoursPerHex × TERRAIN_MOVE_COST[terrain]`. Desert/hills/forest at Normal pace = 2h; mountains = 4h; water = 8h.

### Actual behavior
The stat is pinned at the plains time in every observation:
- Leg 1 (Storm day): party advanced onto `{66,75}` = **hills** (budget honestly charged 1.5 = 1.0 × 1.5 storm); "Next hex" read **1h 30m** (= 2h × 0.75 plains) — should have read 2h.
- Leg 2 (Clear day, decisive divergence): party stood at `{60,71}` = **desert**; "Next hex" read **1h 30m**; after one Advance onto `{61,71}` = **desert** the Budget row charged exactly 1.0 ("3.0 left, 1.0 / 4" — the budget side resolves the terrain correctly) while "Next hex" STILL read **1h 30m** — should have read 2h both before and after.
- In-page mechanism proof: `Object.keys(path[1])` = `["col","row"]` (no q/r); the panel's template string yields `"undefined,undefined"`; the app's own `getHexTravelTime('hills','normal')` = 2 vs `('plains','normal')` = 1.5 — the displayed 90 minutes is the plains value.
- Log rows are honest: `travel advance` rows carry `hex:{col,row}` + `terrain:"hills"`/`"desert"` verbatim (the log lane reads the offset keys correctly).

### Likely location
**Confident (code-read + live-proved).** `src/components/hex-map/TravelPanel.jsx:384`:
```js
const currentHex = path[pathIndex];
const currentTerrain = currentHex ? terrain[`${currentHex.q},${currentHex.r}`] || 'plains' : null;
```
`path` here is the campaign `travel-path` key — `{col,row}` offset points since `d271f4cd3` (server-GET-proved). Grep across `TravelPanel.jsx` / `useTravelManagement.js` / `HexMap.jsx` / `EventDialog.jsx` shows this is the ONLY remaining `.q`/`.r` reader in the travel lane — every other consumer (A* `findHexPath`, budget accrual, log stamping, doc write-back) already rides the offset keys, which is why the budget and log legs of the repro are honest. The `|| 'plains'` fallback is the masker: without it the lookup would answer `undefined` and the panel's existing `currentTravelTime !== null` guard would honestly HIDE the stat instead of lying.

### Suggested fix
One-line key fix at `TravelPanel.jsx:384`: `` terrain[`${currentHex.col},${currentHex.row}`] ``. Keep or drop the `|| 'plains'` fallback as a ruling — with correct keys it only fires for genuinely unknown terrain ids, where `DEFAULT_TERRAIN` ('plains' per `outdoorConfig.js`) is the doc's own rendering default, so keeping it is consistent; dropping it would hide the stat on unknown terrain (honest-null face). A regression pin belongs beside the existing travel-panel tests: a path point `{col,row}` over a non-plains terrain doc must render the terrain's time (e.g. desert → "2h" at Normal), not the plains time. Note the stat's INDEX semantics (`path[pathIndex]`, pre-existing since before the conversion) are NOT part of this bug — change only the key.

### Severity
**Minor UX issue.** Display-only: no state corruption — budget/accrued costs, log rows, path bytes, and partyPosition are all computed from the correct offset keys and stay honest. But the panel actively misinforms pace planning (a 4h mountain hex or 8h water crossing reads as 1h 30m), and the silent fallback converts a hard miss into a confident lie — exactly the class the app's plain-English-honesty doctrine forbids. Conversion leftover, surfaced by the run-BZ carve-section travel handoff ride.

## Resolution
**FIXED 2026-12-08.** The black-box diagnosis was exact: `TravelPanel.jsx:384` built the terrain key as `` `${currentHex.q},${currentHex.r}` `` while path points are `{col,row}` offset bytes since `d271f4cd3`, so the key was `"undefined,undefined"`, the lookup always missed, and the `|| 'plains'` fallback made "Next hex" (and the same-`currentTerrain`-fed active event-chance readout at line 436) lie with plains numbers on every terrain.

**Fix** (`src/components/hex-map/TravelPanel.jsx`): the lookup now rides the canonical offset helper the rest of the travel lane uses — `terrain[hexKey(currentHex.col, currentHex.row)] || 'plains'` (`hexKey` imported from `services/maps/hexMapUtils.js`; fallback kept per `DEFAULT_TERRAIN` consistency, as the bug file ruled). Index semantics (`path[pathIndex]`) untouched. No 2024 sibling needed the change (UI key bug, ruleset-neutral).

**Fixture migration (no-legacy policy):** all seven `TravelPanel.*.test.jsx` fixtures pinned the LEGACY `{q,r}` path shape — which is why the pre-fix "terrain cost (hills @ normal)" test passed green beside the live bug (fixture and defect agreed with each other, not with the app). All PATH fixtures migrated to `{col,row}` in the same change; one stale `{q:10,r:5}` doc comment in `HexMap.travel.test.jsx` corrected too (its fixture was already offset).

**Files changed:**
- `src/components/hex-map/TravelPanel.jsx` — hexKey offset lookup + import + law comment
- `src/components/hex-map/TravelPanel.next-hex-terrain.test.jsx` — NEW regression pin (desert 2h / mountains 4h / water 8h at Normal over `{col,row}` docs, horseback halves desert to 1h, plains fallback only for genuinely missing entries; red-first: 4/5 rows failed pre-fix)
- `src/components/hex-map/TravelPanel.test.jsx` + `.budget-context-hint` / `.chrome-click` / `.effective-event-chance` / `.extreme-weather-camp` / `.pace-tooltips` / `.proposed-by` — `{q,r}` → `{col,row}` fixture migration
- `src/components/hex-map/HexMap.travel.test.jsx` — doc-comment offset correction

**Verification:**
- Live repro (pre-fix): fresh 7×8 outdoor sandbox `FIX Travel Sbx` (cols 4–5 all desert) in test-campaign; route `[{3,4},{4,4},{5,4},{6,4}]`; after Advance onto desert `{4,4}` (budget honestly charged 1.25 = desert 1.0 × rain 1.25, panel `1.3 / 4`) the stat read **1h 30m** — bug confirmed with a fresh pair on the current snapshot.
- Live re-verify (post-fix, fresh navigate): same board, party crossing the desert corridor: **NEXT HEX reads 2h** on both desert hexes (was pinned 1h 30m), Budget accrual stays honest (1.3 → 2.5 across a desert advance in rain, +1.25 = 1.0 × 1.25), the Events row now honestly attributes the desert mod (`25% chance per hex (base 12%, +3 desert, +10 rain)` — the same line-384 key fed the chance readout too, fixed as a side), `travel advance` log rows carry `{col,row}` + `terrain:"desert"` verbatim, and arrival cleanly unmounts the panel (stat absent with no path, adjacent behavior intact).
- Tests: new file green (5/5); `npx vitest run src/components/hex-map/` — 656 passed; `npm run lint` — zero warnings.
- Hygiene: sandbox map DELETED (maps dir back to baseline 7 files), browser closed BEFORE the admin clears, change-data `{}` + log `[]` GET-verified, `git status --porcelain public/ data/` empty, dev pair killed by PID, :80/:5173 dark, zero off-target campaign touches.