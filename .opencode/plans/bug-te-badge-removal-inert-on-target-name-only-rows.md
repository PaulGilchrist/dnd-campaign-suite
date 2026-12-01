# bug: te badge removal is a silent no-op on targetName-only rows (manualEndHpMaxReduce filters raw `.target`)

## Summary

`1acc4a2e2` (improve te-row-shape-badge-warning) declared the shared `resolveTeTarget(te)` fallback (scalar → array-first → `targetName`) the canonical row→subject law for READERS, and the Initiative card badge now renders for rows that carry only `targetName`. But the `hp_max_reduce` badge's ✕ removal lane calls `manualEndHpMaxReduce()`, which still filters raw `te.target === targetName` — on a targetName-only row the displayed, removable badge's ✕ is a fully silent zero-delta no-op (no refund, no eviction, no console output, no feedback).

## Steps to reproduce

1. Dev pair on localhost (`CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`), enter `test-campaign`, mount the Initiative view (15-PC board).
2. POST a targetName-only drain row (no `target` key) while the tab is mounted:
   `curl -X POST -H 'Content-Type: application/json' -d '{"value":[{"effect":"hp_max_reduce","targetName":"EvasiveFighter","source":"QA","baseMax":112}]}' http://localhost/api/campaigns/test-campaign/targetEffects`
3. Observe the `Max HP −0` badge render on EvasiveFighter's card WITH its `button.creature-badge-remove[title="Remove effect"]` (the read-seam fallback works — this half is live-proved good).
4. Click the ✕. Wait ~2 s.
5. Actual: badge still on the card; `GET /api/campaigns/test-campaign/targetEffects` still returns the row byte-identical; console has ZERO errors/warnings.
6. CONTROL: re-POST the identical row but with `"target":"EvasiveFighter"` also set, wait for the badge, click ✕ → the badge vanishes and the key drains (refund + evict lane fires). The delta is exactly the missing `target` field.

## Expected behavior

Per the `1acc4a2e2` law ("readers resolve the subject via the shared `resolveTeTarget(te)`"), a badge that DISPLAYS for a row must be removable by the same row — ✕ should refund/evict via `resolveTeTarget`, or at minimum the removal should fail loudly, not silently.

## Actual behavior

Zero observable delta on the ✕ click (live-proved 2026-12-01 run I): no DOM change, no store write (server row untouched), no console line. `manualEndHpMaxReduce` early-returns `false` at `drains.length === 0` and the caller discards the return value — the inertness is fully silent.

## Likely location

Confident (grep + live): `src/services/rules/features/hpMaxReduceManualEnd.js` lines 24 and 51 filter `te.effect === 'hp_max_reduce' && te.target === targetName` on RAW rows instead of `resolveTeTarget(te) === targetName`. Every removal lane in `src/components/initiative/ConditionEffectBadges.jsx` (lines 35/41/56/563/616) already rides `resolveTeTarget` — `manualEndHpMaxReduce` is the outlier for this badge.

Blast radius (code-confirmed, NOT individually live-proved): ~25 more raw `.target ===` consumers treat the same legitimate row shape as invisible, e.g. `GMScreenPartyTable.jsx:94` and `GMScreenInPlay.jsx:22/77` (GM-screen effects would HIDE a targetName-only row the Initiative card shows), `slowEffects.js:20`, `saveResultHandlers.js:29/75/151/196/269/298/299` (flesh-to-stone / prismatic-spray / banishment cleanups), `targetEffectDefinitions.js:1624/1645/1662` lookup helpers, `lootGenerator.js:459/463`, `assertCanAct.js:38`, `applyRuling.js:68`, `createEffectAdderHandlers.js:63`.

## Suggested fix

Import `resolveTeTarget` from `src/services/combat/conditions/targetEffectsBucket.js` in `hpMaxReduceManualEnd.js` and replace both raw `te.target === targetName` filters with `resolveTeTarget(te) === targetName` (te.target there is only used for cs-row lookup at :31 — `te.target` is already equal to targetName inside that loop, safe). Then sweep the other raw `.target ===` consumers listed above to the same helper in the same change; `targetEffectsBucket.test.js`'s normalization note says producers routed through `writeTargetEffectsBucket` gain `target` at the write seam, but the wildcard change-data lane and any off-helper writer can still land fallback-shaped rows that the read law promises to honor. A same-pass option: have `ConditionEffectBadges.jsx` surface a toast/console when the manual-end handler returns `false` so a refund-less eviction can never be silent.

## Severity

Minor UX issue / consistency gap — the row shape is rare in normal play (the canonical writer normalizes it away), but the commit explicitly made readers honor it, so a displayed control that silently does nothing contradicts the shipped law. Escalates to data-integrity-adjacent in the GM-screen lanes, where the same shape hides real rows from the GM's effect overview.
