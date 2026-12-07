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

## Resolution (2026-12-07 fix run)

**Confirmed live before fixing:** the 14-leg battery (8 carve + 6 create refusals, all classes
above) run against the dev pair in `test-campaign` answered every leg honestly (statuses + copy
verbatim, zero side effects) while `GET /log` stayed `[]` — contrast: the same session's visitor
editor-delta `PUT …/maps/icewind-dale` 403 stamped exactly ONE `gm-guard` row. Repro also
re-confirmed the `Carve World` button is live in the Maps manager.

**Root cause matched the guess:** every refusal branch on the carve (:1089) and create (:872)
routes returned `res.status(...)` with no `auditWriteRejected` call — only the carve's trailing
`outdoorRowsShapeError` branch and the create lane's `playerTokenCoordsError` branch audited.

**Files changed:**
- `server/routes/maps.js` — every refusal branch on the carve + create lanes now stamps exactly
  one `write_rejected` row through the existing `auditWriteRejected` seam: GM-gate 403s stamp
  `origin:'gm-guard'` (mirroring `refuseMapPutUnlessAuthorized`'s check-then-audit shape);
  rows-range / bounds / integer-shape / unknown-preset / name / kebab / dupe / river-row-shape /
  player-id-normalization 400s stamp `origin:'server-validator'`. A new tiny module-local helper
  `refusalAuditTarget(campaign, name)` derives the `maps/<slug>`-style key before a file name
  exists (derived kebab handle → raw request text → `(unnamed)` marker), and the shared
  `refuseCreateBoundsError` helper (called by BOTH lanes) audits inside the helper so neither
  caller can forget. One row per refusal, never on success; fire-safe (the seam console.errors,
  never throws).
- `server/routes/maps.carve-create-write-rejected-audit.test.js` (NEW) — 18 route tests mirroring
  `maps.put-write-rejected-audit.test.js` (mock-fs + `localhostSupertest`, `./log.js` mocked so
  the appender is asserted directly): each refusal class stamps EXACTLY ONE row with verbatim
  `res.body.error` reason + correct origin/key, both 403 legs are `gm-guard`, a successful carve
  and a successful create stamp NONE, a body-parse failure stamps nothing, and an `addEntry`
  that throws still answers the identical 400.

**Out of scope, noted not fixed:** the carve lane's 404 `readWorldAtlasSource` leg (published-
atlas-missing, environmental not a write-shape refusal) and the whole `POST …/maps/world-map`
refresh lane (GM-gate 403 + its rows 400 are likewise unaudited) — sibling branches the bug
does not name; left for a future lane decision.

**Verification:**
- New test 18/18; maps+log neighborhood (34 files) 573/573; full `server/routes` folder 150
  files / 2294 tests green; `npm run lint` zero warnings.
- Live re-verify: the :80 API process is a plain `node server.js` (no hot-reload — probed after
  the edit: still 0 rows), so the battery was re-run against the documented throwaway
  `PORT=8123 CAMPAIGN_LOCK='test-campaign,qa-arena' node server.js` lane (shared pair untouched):
  all 14 refusals stamped EXACTLY 14 new `write_rejected` rows (origins/keys/verbatim copy all
  correct, incl. `maps/(unnamed)` and `maps/!!!` marker legs) in test-campaign; in a fresh
  `qa-arena` a SUCCESSFUL carve 201'd (map file written) stamping ZERO rows, and its follow-up
  duplicate-name 400 stamped exactly one. Hygiene: `qa-arena` DELETED (campaigns/ back to 5
  baseline folders, maps dir 7 files untouched), throwaway killed by PID, admin clears on :80
  GET-verified log `[]` + change-data `{}` + store files ABSENT.
