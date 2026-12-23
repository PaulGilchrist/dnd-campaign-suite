# Fixpass #1157 — S66: the post-spend W13=A guard re-shape (#1119 doctrine), FOUR faces

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
line 76 (S66), surfaced by #1131 §5.7, scope EXPANDED to FOUR faces per the #1153 stamp.
Class D on LANDED work (log-row honesty family). Doctrine: `refusalLog.js` :7-8 (developer
data-hole guards stay console-only) + :13-14/:44 (the hardcoded "Nothing spent." tail is
TRUE only PRE-spend) + the #1119 doctrine (pre-SPEND picker refusals carry the W13=A row;
POST-spend lanes stay CONSOLE-ONLY — a "Nothing spent." claim after the slot is paid is a
FALSE claim). Reference shape: #1153's `refuseMissingStoneSkinDamageTypes`
(stoneSkinHandler.js) — loud `console.error` + honest popup with NO spend claim + NO
`logFeatureRefusal` at the post-spend site.

## 0. Fences honored

TOUCHED (exactly): the four refusal-face files + their co-located tests + this plan file.
- `src/services/rules/features/heroismService.js` + `heroismService.test.js`
- `src/services/automation/handlers/buffs/protectionFromEnergyHandler.js` + `.test.js`
- `src/services/automation/handlers/buffs/stoneSkinHandler.js` + `.test.js`
- `src/services/automation/handlers/buffs/protectionFromPoisonHandler.js` + `.test.js`

NOT touched: #1155 (regenerate), #1156 (useSimpleSpellHandlers/bless/passWithoutTrace —
READ-ONLY here, only read to verify the heroism confirm-lane order), spells.json, the
attack-lane files, #1149 deletions, #1144/#1140 sets, #1153's NEW guards
(`resolveStoneSkinDamageTypes` / `parseProtectionFromPoisonDurationExpiry` / the prose
helpers — READ-ONLY reference, untouched), `public/campaigns/**`.

## 1. Verify-first — the CURRENT shape of each face (what IS, pre-#1157)

All four duration guards were #1078/#1082/#1089-era landed work carrying the PRE-#1119
W13=A shape: `console.error` + `logFeatureRefusal(campaignName, {reason:'duration_missing',
…})` + a popup description ending `. Nothing spent.` — at sites that run AFTER the slot is
paid. The spend ordering was verified at current bytes:

- **heroism** — `applyHeroism` runs on the gated confirm lane: `useConfirmableFlow.js`
  `createConfirmHandler` pays via `prepareSpellCast` (:247) BEFORE `applyFn` (:300);
  `useSimpleSpellHandlers.js:484` wires the heroism spec through `applySpell(() =>
  applyHeroism, …)`. POST-SPEND. The #1131 in-file precedent (`refuseMissingHeroismTempHp
  Expression`, :225-228) already landed console-only for the SAME post-spend site.
- **PfE** — `applyProtectionFromEnergy` runs AFTER the SP-093 spend: the two-stage chooser
  lane pays via `prepareSpellCast` at type-select confirm; `useTwoStageHandlers.
  protectionFromEnergy.test.js:148` pins `prepareSpellCast` < `applyProtectionFromEnergyHandler`
  invocation order. POST-SPEND. (Contrast: PfE `handle()`'s damageTypes guard is the
  PRE-SPEND picker face — out of scope, left W13=A.)
- **stoneSkin** — `applyStoneSkin` runs AFTER the confirm lane pays the lv4 slot + Diamond
  Dust (`consumeStoneSkinSlot`/`consumeMaterial` before the apply — #1153 record). POST-SPEND.
  (#1153's `refuseMissingStoneSkinDamageTypes` sibling is already the console-only reference.)
- **PfP** — `applyProtectionFromPoison` runs AFTER the confirm lane pays via
  `prepareSpellCast` (`useCustomHandlers` handleProtectionFromPoisonConfirm). POST-SPEND.
  (Contrast: PfP `handle()`'s range guard is the picker face — out of scope, left W13=A.)

**The four faces' call sites:** PfE/PfP/stoneSkin each have ONE call site (the post-spend
apply). **heroism is the one SHARED function** — `refuseMissingHeroismDuration` is called
from BOTH `handle()` (:95, the picker lane) AND `applyHeroism()` (:266, post-spend). See §3.

## 2. The re-shape applied (all four faces → the #1153 post-spend reference shape)

Each `refuseMissing*Duration` was re-shaped to: **loud `console.error` (message UNCHANGED)
+ honest popup with NO spend claim + ZERO writes + NO `logFeatureRefusal`**. The popup
description tail `. Nothing spent.` → ` — zero writes.` (the #1153 reference phrasing). The
now-unused `playerStats`/`campaignName` params were dropped (signature → `(action)`), and
each call site updated. The refuse itself stays honest; zero fabricated writes (unchanged —
the validate-first guard already refused before any store write).

| Face | File | Guard (new sig) | Call site(s) updated |
|---|---|---|---|
| heroism | heroismService.js | `refuseMissingHeroismDuration(action)` | `handle()` :95 + `applyHeroism()` :266 |
| PfE | protectionFromEnergyHandler.js | `refuseMissingProtectionFromEnergyDuration(action)` | `applyProtectionFromEnergy` :138 |
| stoneSkin | stoneSkinHandler.js | `refuseMissingStoneSkinDuration(action)` | `applyStoneSkin` :110 |
| PfP | protectionFromPoisonHandler.js | `refuseMissingProtectionFromPoisonDuration(action)` | `applyProtectionFromPoison` :190 |

**Orphan import removed (Class E discipline):** `stoneSkinHandler.js`'s
`import { logFeatureRefusal }` became unused (its only consumer was the duration guard —
the #1153 damageTypes sibling never used it) → DELETED. The other three files still use
`logFeatureRefusal` in their PRE-spend range/damageTypes picker guards (heroism
`refuseMissingHeroismRange` :71, PfE `refuseMissingProtectionFromEnergyDamageTypes` :51,
PfP `refuseMissingProtectionFromPoisonRange` :114) → imports KEPT.

## 3. The heroism SHARED-function analysis (handle() spend state)

`refuseMissingHeroismDuration` is the only one of the four shared between a picker site
(`handle()` :95) and a post-spend site (`applyHeroism()` :266). Findings:

- **applyHeroism() :266 — definitively POST-SPEND** (confirm lane pays before applyFn;
  §1). Console-only is unambiguously correct here.
- **handle() :95 — the picker lane.** `heroism_target_selection` (the popup `handle()`
  returns) has **ZERO JSX consumers** — a dead-end fallback (the same #1089 finding the
  `spellGates.stoneskin-routing.test.js:9` comment records for PfE's
  `protectionFromEnergy_target_selection`). The REAL heroism picker is the gated confirm
  lane's `HeroismTargetModal` (driven by `pendingHeroism`, armed by `gateHeroism`), which
  never calls `handle()`. `handle()` is reached only via the trigger/pipeline lane
  (`executeSpellCast → triggerSpells.handleHeroism → executeHandler → handle`), whose
  chokepoint caller `useSpellCastExecutor.runCast` charges the slot (`assertCanAct
  charge:true`) BEFORE `executeSpellCast` — i.e. that route is also post-spend.

**Resolution: the shared function is re-shaped once (both call sites take the console-only
shape).** Rationale: (a) the dispatch scopes the FACE (the function) for re-shape; (b)
console-only is NEVER a false claim — the worst case at a hypothetical pre-spend picker is
the loss of an honest W13=A row at a dead-end lane, which is strictly safer than the
alternative's worst case (a residual false "Nothing spent." row at a post-spend site — the
exact defect S66 exists to remove); (c) splitting the function would create two shapes for
one row class (Class D consistency) and a parallel system (forbidden). **Flagged for the
orchestrator:** if a future census ever proves a heroism `handle()` route is a TRUE pre-spend
picker lane (a consumed popup), restoring its W13=A row would require splitting the function
— a design call. Noted as Observation O-1, not a hard gate (the face was completed per the
dispatch's adjudication; console-only is safe under either spend state).

## 4. Pin flips (old → new evidence)

Every flipped pin blessed the FALSE post-spend "Nothing spent." W13=A row; each is flipped
strongest-form to the console-only assertion (mirroring #1153's
`stoneSkinHandler.test.js:190-230` damageTypes refusal pin — `addEntry).not.toHaveBeenCalled()`
+ the loud `console.error` assertion). All four test files `vi.clearAllMocks()` in
`beforeEach`, so the `.not.` assertions are leak-safe.

| Test file | Pin | OLD assertion (false-claim blessing) | NEW assertion |
|---|---|---|---|
| heroismService.test.js | handle duration (was :198) | `expect(addEntry).toHaveBeenCalledWith(CAM, expect.objectContaining({ reason: 'duration_missing' }))` | `expect(addEntry).not.toHaveBeenCalled()` + `consoleSpy` exact-message assertion (2nd arg `{}`) |
| heroismService.test.js | applyHeroism duration (was :254) | `expect(addEntry).toHaveBeenCalledWith(CAM, …{ reason: 'duration_missing' })` | `expect(addEntry).not.toHaveBeenCalled()` + `consoleSpy` exact-message assertion (2nd arg `corrupt`) |
| protectionFromEnergyHandler.test.js | duration (was :279) | `expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, …{ reason: 'duration_missing' })` | `expect(logService.addEntry).not.toHaveBeenCalled()` |
| stoneSkinHandler.test.js | duration (was :252) | `expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, …{ reason: 'duration_missing' })` | `expect(logService.addEntry).not.toHaveBeenCalled()` |
| protectionFromPoisonHandler.test.js | duration (was :213) | `expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, …{ reason: 'duration_missing' })` | `expect(logService.addEntry).not.toHaveBeenCalled()` |

The popup `description` pins only assert `toContain('refused')` (never the "Nothing spent."
tail), so the `. Nothing spent.` → ` — zero writes.` copy change broke NO description pin.
The heroism pins gained a `consoleSpy` (they previously let `console.error` fire unmocked);
the three buff pins already had one. Comments above each pin rewritten to cite the
#1119/S66 post-spend doctrine.

**Pins deliberately NOT flipped (out of scope, left W13=A):** heroism
`refuseMissingHeroismRange` (picker/range face), PfE `refuseMissingProtectionFromEnergyDamageTypes`
(:182 still pins "…damageTypes could not be resolved. Nothing spent." — the PRE-spend picker
face), PfP `refuseMissingProtectionFromPoisonRange`. These are NOT duration guards and NOT
in S66's four-face scope.

## 5. #1153-reference parity notes

- The re-shaped guards are byte-shape-parallel to #1153's `refuseMissingStoneSkinDamageTypes`
  (stoneSkinHandler.js:74-84): `console.error('[handler] … refusing the apply with zero
  writes (never fabricate):', action)` + popup `description: \`${name} refused: <why> — zero
  writes.\`` + NO `logFeatureRefusal` + `(action)` signature. No parallel system introduced.
- #1153's NEW guards were treated READ-ONLY and are untouched: `resolveStoneSkinDamageTypes`,
  `formatResistanceTypes`, `parseProtectionFromPoisonDurationExpiry`,
  `protectionFromPoisonDurationClaim`. Their pins (stoneSkin Class D prose pin, PfP duration
  claim pin, the fresh-target/log byte-identity controls) pass UNMODIFIED in Run 1.
- stoneSkin now has TWO console-only duration/damageTypes siblings (`refuseMissingStoneSkinDuration`
  + `refuseMissingStoneSkinDamageTypes`) — the family is internally consistent post-#1157.

## 6. RAW verification numbers (scoped ONLY — the orchestrator owns the checkpoint sweep;
## baseline sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | the four refusal-face families: heroismService + protectionFromEnergyHandler + stoneSkinHandler + protectionFromPoisonHandler (incl. the #1153 landed pins — damageTypes refusal, Class D prose, PfP duration claim, fresh-target/log byte-identity controls) | 4 | 72 | 0 |
| 2 | #1153 consumer-lane controls + refusalLog family + canary: useCustomHandlers.stoneSkin · useCustomHandlers.protectionFromPoison · useSpellMetamagicFlow.complex-handlers · spellGates.stoneskin-routing · refusalLog · earlyReturns-generic | 6 | 43 | 0 |

- **`npm run lint` (full): my eight files CLEAN** — scoped `npx eslint` over all eight
  (4 source + 4 test) exits 0, zero warnings. **FULL lint reports 3 errors, ALL FOREIGN:**
  `src/components/char-sheet/useAttackDamageResolution.maneuvers.test.js` :391-392 —
  `no-unused-vars` ('resume', 'stashCtx', 'setPopupHtml'). That file is NOT one of the four
  (it is a maneuvers/attack-lane test with UNCOMMITTED modifications — `git status` = `M`);
  it is a foreign transient from an in-flight lane. Per the dispatch: reported, NOT fixed.
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added; the
  re-shape only removed `logFeatureRefusal` calls + copy).

## 7. Follow-ons triaged per the charter (A/B/C/D/E or owner short-list)

1. **F-1 — the ~17-handler duration-guard family (CLASS C family-extension candidate,
   census-first DEDICATED fixpass — NOT folded into S66, NOT blind-auto-dispatch).** A
   census grep (`return refuseMissing\w*Duration\(` across `handlers/`) found the SAME
   pre-#1119 W13=A duration-guard shape (`refuseMissing*Duration(action, playerStats,
   campaignName)` + `logFeatureRefusal` + ". Nothing spent.") in ~17 OTHER handler files,
   many with the SAME two-call-site handle()+apply() shared-guard structure as heroism:
   shieldOfFaith · feignDeath · webAreaSave · resilientSphere · deathWard · invisibility ·
   windWalk · greaseAreaSave · wardingBond · stinkingCloud · longstrider · aid · haste ·
   greaterInvisibility · trueSeeing · protectionFromEvilAndGood · mageArmor. Spot-checked
   invisibilityHandler: `refuseMissingInvisibilityDuration` (:27, W13=A) called from
   `handle()` (:89) + `applyInvisibility()` (:131) — structurally identical to heroism.
   **Triage: Class C (the proven re-shape applies to identical instances), but census-first
   before dispatch** because (a) scale (×17) warrants a dedicated pass, and (b) each
   handler's `handle()` picker must be verified dead-end (→ re-shape-shared, the heroism
   template) vs. a REAL consumed pre-spend picker lane (→ split, handle keeps W13=A) — the
   §3 design question recurs per handler. The defect itself is NOT owner short-list (same
   proven shape as S66's four faces); the shared-function design ruling is flagged for
   orchestrator/owner awareness (§3 / O-1) before the ×17 dispatch.
2. **F-2 — stale cross-reference comments (minor, Class D cosmetic — owner/orchestrator
   discretion).** Two in-fence comments now mis-describe the re-shaped guards as their
   "twin"/"wiring": heroismService.js `refuseMissingHeroismRange` comment ("this file's
   refuseMissingHeroismDuration wiring") and protectionFromEnergyHandler.js
   `refuseMissingProtectionFromEnergyDamageTypes` comment ("the
   refuseMissingProtectionFromEnergyDuration twin (#1062 idiom)"). Left UNTOUCHED to respect
   the strict four-face scope (they sit on out-of-scope picker guards); flagged for a
   cosmetic cleanup pass.
3. **No owner short-list items hit as hard gates.** No pinned-intentional contract blocked a
   face; no semantics question stopped the work. The §3 heroism shared-function point is a
   flagged observation (O-1), not a gate — the face was completed per the dispatch.
4. **No Class B (data) candidates.** No `public/data/**` rows touched; the disk rows already
   author the duration on both rulesets (the guards are corrupt-only faces).

## 8. Observations (logged, no action)

- **O-1 — heroism handle() spend state (§3).** The shared duration guard's picker call site
  (`handle()`) returns a consumer-less dead-end popup and is reached via a slot-charging
  pipeline route; re-shape-shared (console-only at both sites) is safe under either spend
  state. If a future census proves a TRUE pre-spend heroism picker route, restoring its
  W13=A row requires splitting the function — a design call for the orchestrator/owner.
- **O-2 — the F-1 family's per-handler picker reality.** Whether each family handler's
  `handle()` popup is consumed (real pre-spend picker) or dead-end determines re-shape-shared
  vs. split. The census fixpass should record this per handler.
- **O-3 — foreign lint transient.** `useAttackDamageResolution.maneuvers.test.js` carries 3
  `no-unused-vars` errors (uncommitted, in-flight lane). Zero interaction with this pass.
- The re-shape is copy + row honesty only: the validate-first refusal, the zero-write
  guarantee, and the loud `console.error` are UNCHANGED. The popup remains user-visible
  (honest, no spend claim); only the false campaign-log W13=A row is removed.
- **O-4 — combined diff-stat (stoneSkin/PfP).** `git diff --stat` over the eight touched
  files shows LARGE line counts for stoneSkinHandler.js (~95) + protectionFromPoisonHandler.js
  (~105) because **#1153's work in those two files is UNCOMMITTED** (verified:
  `git show HEAD:…stoneSkinHandler.js | grep -c resolveStoneSkinDamageTypes` = 0 — #1153's
  guards are NOT in HEAD; they ride the working tree). The diff-stat is therefore #1153 +
  #1157 COMBINED for those two files. #1157's own edits there are strictly the duration
  guard + the orphan-import removal (stoneSkin) + the call site; the five #1153 guards
  (`resolveStoneSkinDamageTypes` :37, `refuseMissingStoneSkinDamageTypes` :74,
  `formatResistanceTypes` :93, `parseProtectionFromPoisonDurationExpiry` :63,
  `protectionFromPoisonDurationClaim` :82) were verified INTACT in the working tree and
  their pins pass UNMODIFIED (Run 1).