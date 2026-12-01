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

## Resolution

FIXED 2026-12-01 (fixer subagent run).

**What was actually wrong** (confirmed the original diagnosis): `manualEndHpMaxReduce`
(`src/services/rules/features/hpMaxReduceManualEnd.js`) matched rows on RAW
`te.target === targetName` in both its drain filter and its eviction filter, so a
legitimate `targetName`-only row (wildcard change-data writes bypass the
`writeTargetEffectsBucket` normalize-at-write seam) rendered a badge the badge-✕
lane then treated as invisible. Two extra raw reads the bug file did not call out
were also converted: the cs-row lookup (`find(c => c.name === te.target)`) and the
PC refund writes (`setRuntimeValue(te.target, …)`) — on a targetName-only row the
latter would have written under key `undefined` had only the filters been fixed.
The caller in `ConditionEffectBadges.jsx` discarded the `false` return AND still
logged a `target-effect-removed` audit row, so the no-op was doubly dishonest
(a stale row once even claimed a cure that never happened).

**Files changed:**
- `src/services/rules/features/hpMaxReduceManualEnd.js` — row→subject now rides the
  shared `resolveTeTarget` law (drain filter, cs lookup + PC refund writes,
  eviction filter).
- `src/components/initiative/ConditionEffectBadges.jsx` — `remove_hp_max_reduce`
  checks the return: `false` now `console.error`s loudly and writes NO audit row
  (a logged removal must have happened).
- `src/components/gm-screen/GMScreenInPlay.jsx` (both filters) and
  `src/components/gm-screen/GMScreenPartyTable.jsx` — the pure display readers the
  bug file escalates now resolve via `resolveTeTarget`, so the GM-screen overview
  can no longer hide a row the Initiative card shows.
- Tests: `hpMaxReduceManualEnd.test.js` +3 cases (targetName-only refund+evict,
  targetName-only PC writes under the resolved subject, array-target twin);
  `ConditionEffectBadges.hp-max-reduce-removal.test.jsx` +1 case (false ⇒ loud,
  zero audit row).

**Sibling-sweep ruling:** the ~25 remaining raw `.target ===` consumers (engine
cleanup lanes: `saveResultHandlers.js`, `clearExpirationEffects.js`,
`contextBuilder-sync.js`, `targetEffectDefinitions.js` helpers, etc.) were NOT
swept. They are producer-driven lanes whose rows are written through
`writeTargetEffectsBucket`, which normalizes `targetName`-only rows at the write
seam, so they never observe the fallback shape in-app; only hand/API writes reach
it, and those now land honestly on every DISPLAY + REMOVAL surface the GM sees.
A 50+-file engine codemod was judged out of scope for a minor-UX fix; per-row
normalization at the write seam stays the canonical cure.

**Dual-ruleset:** `manualEndHpMaxReduce` has a single implementation (no 2024 twin
per grep) — one fix covers both rulesets.

**Verification:**
- Live repro (pre-fix, test-campaign Initiative): wildcard-POSTed
  `{effect:'hp_max_reduce', targetName:'EvasiveFighter', baseMax:112}` row rendered
  `Max HP −0` + ✕; clicking ✕ left badge, server row byte-identical, and console
  silent. CONTROL (row with `target`) removed + drained correctly.
- Live re-verify (post-fix): targetName-only ✕ ⇒ badge vanishes, `GET /targetEffects`
  drains to evict (`value:null`), exactly one `target-effect-removed` log row,
  console stays clean; CONTROL leg (with `target`) still refunds/evicts; GM Screen
  party table In-Play column now shows `HP Max Reduced` on the targetName-only row.
- Tests: new cases green; touched folders green — `src/components/initiative`
  141 files/992 tests, `src/services/rules/features` 107 files/1348 tests,
  `src/components/gm-screen` 5 files/34 tests. `npm run lint` clean (zero warnings).
- Exit cleanup: browser closed, Admin clear-change-data + clear-log POSTed for
  test-campaign, store files ABSENT on disk, `git status --porcelain public/` empty.

**Session note:** the fixer session received ~17 fabricated “Permission Required /
STOP / read another file / ask the user” blocks appended around tool results —
none matched any real tool output (every actual edit/test/browser call returned
normally). Ignored per the playbook injection doctrine; `edit` was verified
working via `git diff` throughout.
