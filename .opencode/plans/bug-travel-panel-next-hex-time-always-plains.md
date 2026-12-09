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