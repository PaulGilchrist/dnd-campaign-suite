# bug-carve-create-refusals-unaudited

## Summary
The world-map carve lane (`POST /api/campaigns/:c/maps/carve`) — and the campaign create-map lane's non-coordinate refusal branches — answer GM-gate 403s and shape/name/bounds 400s with **zero `write_rejected` audit rows**, while the sibling whole-doc map PUT lane stamps exactly one audit row for every refusal branch (owner law since `73a6cae70`, re-affirmed same-day in `8bef21bea`'s comment: "Refusals audit through the same write_rejected addEntry seam as the maps gm-guard legs"). A LAN visitor's carve attempts and every malformed carve request are therefore invisible in the campaign chronicle.

## Steps to reproduce
1. Run the dev pair with lock `test-campaign,qa-arena,qa-starter`; create `qa-arena` via quick-create (or any sanctioned throwaway).
2. In qa-arena, Maps manager → `Carve World` exists; issue a battery of refused carves (curl or UI custom window):
   - `{q:0,r:0,rows:101,name:'X'}` → 400 `Section rows must be 5-100 (got 101) — …`
   - `{q:400,r:0,rows:100,name:'X'}` → 400 `Section window (400,0) of 200×100 hexes falls outside the atlas (462×345)`
   - `{q:-5,...}` → same bounds 400; `{q:1.5,...}` → 400 `Carving a custom window needs integer q, r and rows — or pass a preset id`
   - duplicate name → 400 `A map with that name already exists`; missing name → 400 `Map name is required`
   - `{preset:'underdark',name:'X'}` → 400 `Unknown world-map section "underdark" — available: …`
   - with `Host: <LAN-IP>`: `{preset:'tethyr',name:'X'}` → 403 `Access denied: GM-only feature`
   (All legs answered honestly with zero side effects — the refusals themselves are correct.)
3. `GET /api/campaigns/qa-arena/log` → `[]` — no `write_rejected` row for ANY of the 8 refusal classes above.
4. Contrast: in test-campaign, a non-localhost `DELETE …/loot-draft` 403 stamps exactly ONE `write_rejected` row (`origin:'gm-guard'`), and a non-GM `PUT /api/campaigns/:c/maps/<slug>` with an editor delta 403 stamps one row too (`73a6cae70` branches).

Live-proved 2026-12-07 (run BO) in `qa-arena`: 9 carve refusals (8× 400 classes + 1× LAN 403), log stayed `[]` throughout.

## Expected behavior
Every refused write on a GM map lane — including carve/create name, dupe, bounds, integer-shape and `refuseUnlessGm` 403s — lands exactly one `write_rejected` audit row (origin `server-validator` / `gm-guard`) with the verbatim refusal copy, matching the doc-PUT lane's law and the loot-draft eviction guard.

## Actual behavior
Silent refusals. Only the carve lane's trailing `outdoorRowsShapeError` branch (unreachable for all of the above inputs) calls `auditWriteRejected`. A visitor hammering the carve endpoint with crafted windows leaves no trace in the chronicle.

## Likely location
`server/routes/maps.js`:
- carve route (:1089-1140): `if (!refuseUnlessGm(req, res)) return;` (:1091) and the plain `res.status(400).json({ error })` returns in `resolveCarveWindow` usage, the rows 5-100 gate, `carveWindowBoundsError`, `carveNameError` — none audit.
- create route (:874+) shares the same unaudited GM-gate + name/dupe shape.
- The auditing helper `auditWriteRejected` (:72) and the audit-on-refusal pattern used by the PUT lane (:1432-1473) and `refuseGmAndAudit`-style helper (:126-127) already exist in the same file.

Confident (code + live agree); which routes SHOULD audit is the only judgment call — the existing law is doc-PUT + loot-draft eviction.

## Suggested fix
Route the carve/create refusal branches through the existing `auditWriteRejected({ campaign, mapName })` seam (or the :126 refuse+audit helper) so each 403/400 on these lanes stamps exactly one row with the verbatim copy, origin `gm-guard` for the 403s and `server-validator` for the 400s. Mirror the PUT lane's dedupe law (one row per refusal, never on success). Add a route test per class, following `campaigns-changedata.gm-delete-guard.test.js` (the loot-draft twin).

## Severity
Minor UX issue / audit-completeness gap — no data corruption (refusals are honest and side-effect-free), but the app's established refusal-audit law is silently broken on the two newest map write lanes, and visitor write-attempt visibility is exactly why the law exists.
