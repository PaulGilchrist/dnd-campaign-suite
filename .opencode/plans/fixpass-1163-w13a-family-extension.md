# Fixpass #1163 — S98: the W13=A duration-guard family extension (Class C, census-first)

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
line 108 (S98), surfaced by #1157 F-1 (the ~17-handler census grep). Class C family
extension of the #1157-landed post-spend re-shape. Doctrine (verbatim inheritance):
`refusalLog.js` :7-8 (developer data-hole guards stay console-only) + :44 (the hardcoded
"Nothing spent." tail is TRUE only PRE-spend) + the #1119/S66 doctrine (#1157 record §1-2)
+ #1157's O-1 resolution [ACCEPTED by orchestrator: re-shape-once is the safe direction —
console-only is NEVER a false claim; splitting one row class into two shapes is forbidden].
Reference shapes: #1153's `refuseMissingStoneSkinDamageTypes` + #1157's landed
`refuseMissingHeroismDuration` (heroismService.js:27-47).

## 0. Fences honored

TOUCHED (exactly): the 17 census handler files + their co-located tests + this plan file.
NOT touched: #1160's set (beguilingDefensesHandler/MonsterCardHelpers — IN FLIGHT), #1162's
set (auraOfPurityHandler — IN FLIGHT), #1153/#1157's landed four (heroismService/
protectionFromEnergyHandler/stoneSkinHandler/protectionFromPoisonHandler), the attack-lane
files, #1149 deletions, #1144/#1140/#1145 sets, useSimpleSpellHandlers.js/blessService/
baneService/passWithoutTraceService [#1151/#1156], useConfirmableFlow.js + useCustomHandlers.js
+ useMetamagicHandler.js + useSimpleSpellHandlers.js + CharSheet.jsx (READ-ONLY lane proofs
below), `public/campaigns/**` (never).

## 1. THE CENSUS MAP (recorded BEFORE any edit — per the dispatch's census-first law)

### 1a. The lane proofs (spend-state machinery, verified at current bytes)

- **Gated confirm lane (SIMPLE_SPELL_SPECS / createConfirmHandler):**
  `useConfirmableFlow.js` createConfirmHandler pays via `prepareSpellCast` (:247) BEFORE
  `applyFn` (:300) — the #1157-proven pay-before-apply order, re-verified at current bytes.
  Every apply site reached through a SIMPLE_SPELL_SPECS spec is **POST-SPEND**.
- **Custom confirm lanes (useCustomHandlers.js):** wardingBond — `consumeWardingBondSlot`
  (prepareSpellCast, :469/:422) runs BEFORE the `executeHandler` dispatch (:471) that
  reaches wardingBondHandler.handle() → **POST-SPEND** at the guard. (Its no-target guard at
  :454 runs BEFORE the spend — a true pre-spend refusal, NOT a duration guard, untouched.)
- **Ungated trigger/pipeline lane (the handle() picker route):** every sheet lane enters
  `executeSpellCast` only AFTER the slot is paid — CharSpells/CharBonusActions/CharReactions
  route through `gateMetamagic` → useMetamagicHandler handleConfirm/handleSkip →
  `prepareSpellCast` pays (:49/:108) → `onExecute` → `castAction` → `runCast` charges the
  bucket (`assertCanAct charge:true`, useSpellCastExecutor.js:61-68) → `executeSpellCast` →
  `handleGenericAutomation`/triggerSpells → `executeHandler` → handle(). CharActions'
  attack-spell lanes pay at useActionSpellMetamagic.js:171/:211/:318. **Every handle() site
  in this family is POST-SPEND on every production route.** (The #1157 heroism §3 finding,
  family-wide.)
- **areaExecute/runStinkingCloud lanes (useSimpleSpellHandlers.js:124-144):** the confirm
  lane pays before `spec.run` → `executeHandler` → handle(). **POST-SPEND.**
- **Trigger-service lane (resilientSphere):** `triggerResilientSphere`
  (resilientSphereService.js:53) is called from triggerSpells.js:236 INSIDE executeSpellCast
  — downstream of the metamagic pay. The service comment (:36-38) records it as the ONLY
  production dispatch (SERVICE_HANDLED_SPELLS — handleGenericAutomation declines).
  **POST-SPEND.**
- **Turn-start lanes** (expireStaleEffects → processGreaseAreaSave/applyStinkingCloudTurnEnd/
  web turn-end) call the SEPARATE turn-start exports — they never touch the duration guards
  (verified: the guard has exactly ONE call site in each single-site file).

### 1b. The picker-consumption census (per handle() popup)

Grep census across all non-test source (components/ + hooks/ + services/, excluding
handlers/): the ONLY family popup type with a JSX consumer is
`shield_of_faith_target_selection` (CharSheet.jsx:864 renders
ShieldOfFaithTargetSelectionModal; CharSheet.modals.jsx:37-40 lists it in
POPUP_TYPES_HANDLED_OUTSIDE; confirm → `handleShieldOfFaithTargetSelected` CharSheet.jsx:694-706
→ `applyShieldOfFaith` re-threads `popupHtml.duration`). ALL OTHER picker popup types have
ZERO consumers (dead-ends, the #1157 heroism/PfE finding): aid_target_selection,
haste_target_selection, greater_invisibility_target_selection, longstrider_target_selection,
true_seeing_target_selection, wind_walk_target_selection, death_ward_target_selection,
mage_armor_target_selection, protectionFromEvilAndGood_target_selection,
invisibility_target_selection. feignDeath's handle() returns a MODAL
(`feignDeathTargetSelection` → useSpellCastExecutor MODAL_STATE_KEYS :141 → `feignDeathModal`
state key) — **zero JSX renderers** for feignDeathModal → dead-end at the render level.
The five applier-handles (web/grease/resilientSphere/wardingBond/stinkingCloud) have NO
picker popup from handle() at all (handle() IS the applier; their choosers are the gated
CreatureSelectionModal lanes, which never call handle()).

**The shieldOfFaith split question, resolved:** its picker IS consumed — but the lane is
POST-SPEND at BOTH legs (the slot is paid at the metamagic confirm/skip BEFORE
executeSpellCast ever runs handle(); the CharSheet modal confirm merely re-threads the
ALREADY-VALIDATED `popupHtml.duration`). The dispatch's SPLIT branch requires a "REAL
consumed PRE-SPEND picker" — none exists in this family. W13=A's "Nothing spent." is FALSE
at both shieldOfFaith legs → re-shape-shared (console-only), per the accepted O-1
resolution (console-only is never a false claim; one row class → one shape).

### 1c. The per-file map

| # | File | Guard (line) | Call site(s) | Apply lane | handle() route | Picker | Spend state at guard(s) | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | shieldOfFaithHandler.js | refuseMissingShieldOfFaithDuration :55 | handle():80 + apply:116 | CharSheet modal lane (applyShieldOfFaith :106 ← CharSheet.jsx:700, re-threads popupHtml.duration) | registry via executeSpellCast (UNgated — gate.test.js:437-449: no producer, pendingMetamagic fallthrough) | CONSUMED (CharSheet.jsx:864) but POST-SPEND lane | both POST | **re-shape-SHARED** |
| 2 | healing/aidHandler.js | refuseMissingAidDuration :65 | handle():94 + apply:163 | SIMPLE_SPELL_SPECS :399 (confirm pays first) | registry via executeSpellCast (gated — pendingAid) | dead-end | both POST | **re-shape-SHARED** + orphan import DELETE |
| 3 | spells/feignDeathHandler.js | refuseMissingFeignDeathDuration :33 | handle():95 + apply:175 | SIMPLE_SPELL_SPECS :418 | registry via executeSpellCast (gated — pendingFeignDeath) | dead-end (feignDeathModal state key — zero JSX renderers) | both POST | **re-shape-SHARED** + import KEEP (range :72) |
| 4 | spells/webAreaSaveHandler.js | refuseMissingWebDuration :101 | handle():253 (handle=applier) | SIMPLE_SPELL_SPECS :535 areaExecute('web_area_save') — confirm pays before spec.run | n/a (no picker) | n/a | POST | **single-site re-shape** + orphan import DELETE |
| 5 | spells/resilientSphereHandler.js | refuseMissingResilientSphereDuration :40 | handle():163 (handle=applier) | triggerResilientSphere (triggerSpells:236 — inside executeSpellCast, downstream of pay) | n/a | n/a | POST | **single-site re-shape** + orphan import DELETE |
| 6 | buffs/deathWardHandler.js | refuseMissingDeathWardDuration :78 | handle():161 + apply:203 | SIMPLE_SPELL_SPECS :485 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :138) |
| 7 | buffs/invisibilityHandler.js | refuseMissingInvisibilityDuration :27 | handle():89 + apply:131 | SIMPLE_SPELL_SPECS :416 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :66) |
| 8 | spells/windWalkHandler.js | refuseMissingWindWalkDuration :118 | handle():184 + apply:301 | SIMPLE_SPELL_SPECS :434 | registry via executeSpellCast (gated — file's own :172-175 comment: LIVE chooser = gated confirm lane) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :156) |
| 9 | spells/greaseAreaSaveHandler.js | refuseMissingGreaseDuration :75 | handle():127 (handle=applier) | registry via executeSpellCast (ungated generic — the grease_area_save half; the save_only half rides savePath, both inside executeSpellCast) | n/a | n/a | POST | **single-site re-shape** + orphan import DELETE |
| 10 | spells/wardingBondHandler.js | refuseMissingWardingBondDuration :25 | handle():77 (handle=applier) | useCustomHandlers handleWardingBondConfirm:471 — consumeWardingBondSlot:469 (pay) PRECEDES | n/a | n/a | POST | **single-site re-shape** + orphan import DELETE |
| 11 | spells/stinkingCloudHandler.js | refuseMissingStinkingCloudDuration :65 | handle():339 (handle=applier) | SIMPLE_SPELL_SPECS :532 runStinkingCloud — confirm pays before spec.run | n/a (the aoe_condition_results popup is the RESULT face, consumed by renderPopup — not a picker) | n/a | POST | **single-site re-shape** + orphan import DELETE |
| 12 | buffs/longstriderHandler.js | refuseMissingLongstriderDuration :55 | handle():117 + apply:167 | SIMPLE_SPELL_SPECS :420 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :94) |
| 13 | buffs/hasteHandler.js | refuseMissingHasteDuration :55 | handle():116 + apply:158 | SIMPLE_SPELL_SPECS :415 | registry via executeSpellCast (gated; Haste is a bonus-action spell — CharBonusActions lane also gateMetamagic→pay, :377) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :93) |
| 14 | buffs/greaterInvisibilityHandler.js | refuseMissingGreaterInvisibilityDuration :27 | handle():93 + apply:135 | SIMPLE_SPELL_SPECS :417 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :67) |
| 15 | buffs/trueSeeingHandler.js | refuseMissingTrueSeeingDuration :76 | handle():151 + apply:203 | SIMPLE_SPELL_SPECS :424 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :116) |
| 16 | buffs/protectionFromEvilAndGoodHandler.js | refuseMissingProtectionDuration :33 | handle():99 + apply:148 | SIMPLE_SPELL_SPECS :507-512 consumeThenApply (holy-water material + slot) | registry via executeSpellCast (gated) | dead-end | both POST (doubly paid) | **re-shape-SHARED** + import KEEP (range :75 — handle():105 + apply():155) |
| 17 | buffs/mageArmorHandler.js | refuseMissingMageArmorDuration :58 | handle():144 + apply:197 | SIMPLE_SPELL_SPECS :500 | registry via executeSpellCast (gated) | dead-end | both POST | **re-shape-SHARED** + import KEEP (range :121) |

**Totals:** 17 files = 12 shared-function (24 call sites) + 5 single-site applier-handles
(5 call sites) = 29 call sites. logFeatureRefusal import disposition: DELETE in 7 files
(#2 #4 #5 #9 #10 #11 + #1 — the duration guard is the SOLE consumer there; verified by
per-file call counts), KEEP in 10 files (the RANGE guard still consumes it — the range
guards are PRE-#1119 W13=A picker faces, OUT of S98 scope, left untouched per the #1157
§4 precedent).

### 1d. SCALE-VALVE VERDICT

Family = exactly 17 files (no growth vs the dispatch's ~17). ZERO faces need an ambiguous
split: the only consumed picker (shieldOfFaith) rides a POST-SPEND lane → re-shape-shared
is unambiguous; the SPLIT branch ("real consumed PRE-SPEND picker") has no instance in this
family. No pinned-intentional contract blocks any face; no semantics fork; no feature-sized
build. **NO PAUSE — proceed with all 17.** No owner short-list gates hit.

## 2. The re-shape spec (verbatim #1157 template, per face)

Each `refuseMissing*Duration` → the #1153/#1157 post-spend reference shape:
1. **Delete the `logFeatureRefusal(...)` block** (the false post-spend W13=A row).
2. **Signature** `(action, playerStats, campaignName)` → `(action)` (drop the now-unused params).
3. **console.error: BYTE-IDENTICAL** (message + second arg unchanged — `action.spell` in the
   buff-family files, `action` in the applier-family files, exactly as each file has it).
4. **Popup description tail** `. Nothing spent.` → ` — zero writes.` (the #1153 reference
   phrasing; em-dash + space).
5. **Call sites** updated to `(action)`; the in-call-site comment's "(loud + refusal row +
   popup, zero writes)" clause adjusted to "(loud + honest popup, zero writes)" — the
   comment describes the reshaped guard itself (no new F-2-style stale-comment backlog).
6. **Guard docblock** rewritten to cite the S98/#1163 post-spend doctrine + the per-file
   spend proof (mirroring heroismService.js:27-36's landed wording).
7. **Orphan imports**: `import { logFeatureRefusal }` DELETED in the 7 sole-consumer files
   (Class E discipline); KEPT in the 10 range-guard files.
8. ZERO writes on refusal stays (the validate-first guard already refused before any store
   write); the refuse itself stays honest (popup remains user-visible).

## 3. Pin flips (recorded at flip time — strongest form, mirroring #1157 §4)

Per reshaped face, every fabrication-blessing pin flips to:
- `expect(logService.addEntry).not.toHaveBeenCalled()` (the false row is gone — and the
  guard writes NOTHING else on the refusal path, so zero calls is the honest census);
- the exact `console.error` assertion KEPT (message unchanged; added where the pin lacked a
  spy — the five single-site pins);
- the popup description assertion updated to the new ` — zero writes.` copy (the family's
  toEqual/toBe/toContain pins carry the old tail — updated, never deleted);
- the comment above each pin rewritten to cite the S98/#1163 post-spend doctrine.
- The RANGE-guard pins (W13=A, out of scope) stay byte-identical — including their
  "Nothing spent." copies and addEntry assertions.
- NOTE (aid): the LOG-row copy differs from the popup copy — logFeatureRefusal frames
  `${why} Nothing spent.` (no period after `why`), the guard's popup template carries
  `. Nothing spent.` (period). Both pins flip; the exact-row census pin
  (aidHandler.test.js:366-374) flips to not-called.

## 4. Verification plan (scoped ONLY — the orchestrator owns the checkpoint sweep;
## baseline sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

- Run 1: the 17 reshaped handler families (co-located tests).
- Run 2: controls — #1139 clock pins (dropQueuedBuffExpiry legs: shieldOfFaith/haste/
  deathWard/mageArmor/trueSeeing lane tests), #1153/#1157 landed pins (stoneSkin/
  protectionFromPoison/useCustomHandlers.stoneSkin/.protectionFromPoison/
  useSpellMetamagicFlow.complex-handlers/spellGates.stoneskin-routing), refusalLog family,
  earlyReturns-generic.test.js canary.
- `npm run lint` (full — zero warnings; foreign transients from #1160/#1162 reported, not fixed).
- `node .opencode/plans/no-timers-guard.mjs` (no timers added — expect OK).

## 5. Results (landed 2026-12-22)

### 5a. The re-shapes applied (all 17 faces — the §2 spec, verbatim #1157 template)

**12 shared-function files** (guard re-shaped ONCE, both call sites take the console-only
shape — one row class → one shape): shieldOfFaithHandler, aidHandler, feignDeathHandler,
deathWardHandler, invisibilityHandler, windWalkHandler, longstriderHandler, hasteHandler,
greaterInvisibilityHandler, trueSeeingHandler, protectionFromEvilAndGoodHandler,
mageArmorHandler.

**5 single-site applier-handle files** (handle() IS the applier — one call site):
webAreaSaveHandler, resilientSphereHandler, greaseAreaSaveHandler, wardingBondHandler,
stinkingCloudHandler.

Per face: `logFeatureRefusal` block DELETED; signature → `(action)`; console.error
BYTE-IDENTICAL (message + second arg — `action.spell` in the buff family, `action` in the
applier family); popup tail `. Nothing spent.` → ` — zero writes.`; call sites updated
(29 total); guard docblocks rewritten to cite the S98/#1163 post-spend doctrine + the
per-file spend proof; call-site comments' "(loud + refusal row + popup…)" clause adjusted
to "(loud + honest popup…)" (the comment describes the reshaped guard itself — no new
F-2-style backlog).

**Orphan imports (Class E discipline):** `import { logFeatureRefusal }` DELETED in the 7
sole-consumer files (shieldOfFaith, aid, webAreaSave, resilientSphere, greaseAreaSave,
wardingBond, stinkingCloud); KEPT in the 10 range-guard files (the RANGE guards are
pre-#1119 W13=A picker faces — OUT of S98 scope, left byte-identical per the #1157 §4
precedent, "Nothing spent." copies and addEntry pins included).

**The shieldOfFaith consumed-picker resolution:** re-shape-SHARED (NOT split) — the picker
(CharSheet.jsx:864 → ShieldOfFaithTargetSelectionModal → handleShieldOfFaithTargetSelected
→ applyShieldOfFaith re-threading `popupHtml.duration`) is consumed, but its lane is
POST-SPEND at BOTH legs (the slot is paid at the metamagic confirm/skip BEFORE
executeSpellCast ever runs handle(); the modal confirm merely re-threads the
ALREADY-VALIDATED duration). The dispatch's SPLIT branch requires a "real consumed
PRE-SPEND picker" — none exists in this family. W13=A is FALSE at both legs → console-only
is the only honest shape (#1157 O-1 rationale, orchestrator-accepted).

### 5b. Pin flips (29 — every fabrication-blessing pin, strongest form, ZERO deleted-to-pass)

12 shared files × 2 (handle + apply) + 5 single files × 1 = **29 pins flipped**:
- `addEntry(...duration_missing...)` → `expect(addEntry).not.toHaveBeenCalled()` (the
  guard now writes NOTHING on the refusal path — cast log AND refusal log both absent);
- the exact `console.error` assertion KEPT everywhere it existed, ADDED where the pin
  lacked a spy (greaterInvisibility apply, windWalk apply had spies; the 5 single-site
  pins: web/resilientSphere/grease/wardingBond/stinkingCloud — spies added with
  try/finally discipline);
- the popup description assertions updated to the new ` — zero writes.` copy (the family
  pins carry the full copy — updated, never deleted);
- aid's TWO distinct copies both handled: the popup template (`. Nothing spent.`) AND the
  logFeatureRefusal-framed LOG-row census (`${why} Nothing spent.` — no period) — the
  exact-row census pins (aidHandler.test.js handle + apply) flipped to not-called;
- comments above each pin rewritten to cite the S98/#1163 post-spend doctrine.
- **Verification:** `duration_missing` now has ZERO references in all 17 family test files
  (grep-verified); the remaining "Nothing spent" strings in the family tests are (a) the
  out-of-scope RANGE-guard pins (10 files — byte-identical) and (b) doctrine-citation
  comments.

### 5c. RAW verification numbers (scoped ONLY — the orchestrator owns the checkpoint sweep;
### baseline sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1a | the 17 reshaped families (first attempt — shieldOfFaith path typo'd; 2 failures were MY OWN pin-edit transients: `errSpy.mockRestore()` placed BEFORE the errSpy assertions in the web + wardingBond pins wiped the call history) | 16 | 278 | 2 |
| 1b | same, after the try/finally fix + shieldOfFaith path corrected | 16 | 278 | 0 |
| 1c | shieldOfFaithHandler.test.js (the corrected 17th path) | 1 | 18 | 0 |
| 1 TOTAL | the 17 reshaped families | 17 | 296 | 0 |
| 2 | controls: #1153/#1157 landed pins + consumer lanes — useCustomHandlers.stoneSkin/.protectionFromPoison/.wardingBond · useTwoStageHandlers.protectionFromEnergy · useSpellMetamagicFlow.complex-handlers · spellGates.stoneskin-routing · refusalLog · earlyReturns-generic (canary) · heroismService · stoneSkinHandler · protectionFromPoisonHandler · protectionFromEnergyHandler | 12 | 136 | 0 |
| 2b | the area-family SIBLINGS: greaseAreaSave.areaSave · stinkingCloud.areaSave/.cast-immunity/.results-payload · webAreaSave.areaSave/.cast-immunity/.edgeCases/.errors/.zone | 9 | 82 | 0 |
| 3 | consumer-lane wiring: useSpellMetamagicFlow.simple-handlers (the confirm-lane apply wiring for the family) · useSpellMetamagicFlow/confirm-payloads (handleXConfirm → apply) · CharSheet.actionHandlers (the CONSUMED shieldOfFaith picker lane — picker → applyShieldOfFaith) | 3 | 85 | 0 |

- **#1139 clock pins (S73 dropQueuedBuffExpiry legs):** co-located in the family test
  files (shieldOfFaith/haste/deathWard/mageArmor/trueSeeing/longstrider) — all passed
  UNMODIFIED in Run 1. ✓
- **`npm run lint` (full): CLEAN — exit 0, zero warnings, zero errors.** No foreign
  transients this pass (#1160/#1162 in-flight lanes contributed nothing to the lint
  output).
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added;
  the re-shape only removed `logFeatureRefusal` calls + copy).
- git diff reviewed: my 34 touched files (17 sources + 17 tests) carry exactly this
  pass's changes on top of the #1139/#1092/#1105-era landed-uncommitted legs the dispatch
  warned about (read current bytes, not attributed, not reverted).

## 6. Follow-ons triaged per the charter (A/B/C/D/E or owner short-list)

1. **F-1 — the ADJACENT inline-guard family (armorOfAgathysHandler.js,
   guardianOfFaithHandler.js, faithfulHoundHandler.js, reactionDebuffHandler.js) — CLASS C
   family-extension candidate, census-first dedicated fixpass.** These four carry the SAME
   W13=A `duration_missing` + "Nothing spent." shape at guards #1157's census grep MISSED
   (the grep targeted the hoisted `return refuseMissing\w*Duration\(` shape; these four use
   INLINE `logFeatureRefusal` guards — armorOfAgathys :92/:120, guardianOfFaith
   :216/:240/:268/:300 [level + damage ladder + duration + one more], faithfulHound
   :160/:188/:217 [damage ladder + damage type + duration], reactionDebuff :667/:680
   [range + duration]). They sit OUTSIDE this dispatch's named 17 (fence) and were NOT
   touched. Their spend states need the same per-file census: the three zone/buff handlers
   dispatch via the executeSpellCast early chain (execution/index.js:1203-1205 — likely
   POST-SPEND like this family, but the chooser-lane shape must be verified); reactionDebuff
   is a REACTION-feature sub-family (bucket charge, not a spell slot — its "spend"
   semantics need their own proof). **Triage: Class C pending the per-file spend-state
   census** (same proven false-claim class; NOT owner short-list per the #1157 F-1
   precedent). Scale: 4 files — a smaller dedicated pass.
2. **F-2 — useCustomHandlers.js:474 `|| { type: 'warding_bond', duration: '1 hour', … }`
   synth tail — CLASS A (no-fallback law).** The wardingBond confirm lane synthesizes an
   automation block with a FABRICATED '1 hour' duration when the disk row carries none —
   laundering the fabrication PAST the handler's validate-first guard (the guard sees the
   synthesized block's duration as present). Same family as the #1110 `|| { type: … }`
   tails already deleted in useSimpleSpellHandlers (windWalk/auraOfPurity/deathWard/
   heroismFeast specs — the bare-disk-forward shape). useCustomHandlers.js is OUTSIDE this
   pass's fence — filed, not fixed. The honest shape is the bare disk forward (the disk
   rows author the warding_bond block on BOTH rulesets — verify at the fix's turn).
3. **F-3 — grease zone-arm reachability observation — CLASS E candidate pending
   verify-trace census.** `handleGreaseAreaSave.handle()` (the guard's host) is
   registry-registered (index.js:547) and directly pinned by its #1992 test suite, but no
   PRODUCTION caller was found that constructs a single-object `grease_area_save` action:
   the disk rows ship the ARRAY automation `[save half, grease_area_save]` (both rulesets,
   verified on disk this pass); handleGenericAutomation's `spell.automation?.type` gate
   (triggerSpells.js:509) skips arrays; the save path picks the effects-bearing half for
   the condition-only AoE popup (savePath.js:213-221); and the turn-start lane
   (expireStaleEffects.js:133 → processGreaseAreaSave) reads the `_grease_` tracking key +
   `grease` tes that ONLY handle() stamps. If verify-trace proves handle() production-
   unreachable at the 100% bar → Class E delete + honest pin handling; if a dispatch gap is
   proven instead (the zone/recurring lane never arms in production) → a new defect face
   for the orchestrator. NOT adjudicated here (outside the fence; the #1992 header's
   "LIVE" claim = registry-live, which is not dispatch-live).
4. **F-4 — stale cross-reference comments (Class D cosmetic — owner/orchestrator
   discretion, the #1157 F-2 family).** greaterInvisibilityHandler.js's RANGE-guard comment
   still calls the (now re-shaped) `refuseMissingGreaterInvisibilityDuration` its "twin"
   for the popup-copy literal. Left untouched per the #1157 F-2 precedent (strict scope);
   folds into the same cosmetic sweep as #1157's two flagged comments.
5. **No owner short-list items hit as hard gates.** No pinned-intentional contract blocked
   a face; no semantics fork stopped the work; the shieldOfFaith consumed-picker question
   resolved unambiguously (§5a — the lane is post-spend, so the SPLIT branch has no
   instance). No Class B (data) candidates — the disk rows author the duration on both
   rulesets for all 17 faces (the guards are corrupt-only faces).