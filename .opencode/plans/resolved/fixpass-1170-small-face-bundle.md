# fixpass #1170 — S104 + S105 + S106 small-face bundle

LEAF EXECUTOR record, 2026-12-22. Bundled dispatch: three bounded census-first faces from
the #1163/#1166 follow-on chains. Queue source: `.opencode/plans/test-maintain-bugs.md`
lines 73-75 (S104/S105/S106). Origins: #1163 F-2 (S104), #1163 F-3 (S105), #1166 §8
follow-on (S106). Governance: the standing no-fallback law (charter Class A) + the #1110
bare-disk-forward spec-tail family + the Class E 100%-sure-bar verify-trace discipline
(#1149/#1160/S96 precedents).

## 0. Fences honored

TOUCHED (exactly): `useCustomHandlers.js` + its wardingBond test · `greaseAreaSaveHandler.js`
test headers (comment-only) · `monsterSpellReflection.js` + its test · this plan file.
NOT touched: #1167's set (attackRollPostDamage/useModalHandlers/useAttackDamageResolution/
attackRollDamageCalc + featureDamage lane — IN FLIGHT), #1169's set (armorOfAgathys/
guardianOfFaith/faithfulHound/reactionDebuff — IN FLIGHT), the 17 S98 family files (#1163
landed), stoneSkinHandler/protectionFromPoisonHandler/heroismService/protectionFromEnergy
(#1153/#1157), the attack-lane files incl. MonsterCardHelpers.js (landed — READ-ONLY
reference), 2024/classes.json + automations-manifest (#1144), spells.json + 2024/spells.json
(S59 territory — READ-ONLY), spellCalc.js, useSimpleSpellHandlers.js/blessService/
baneService/passWithoutTraceService, public/campaigns/** (never), automation/index.js,
expireStaleEffects.js, clearExpirationEffects.js, targetEffectDefinitions.js (outside the
MAY TOUCH fence — read-only trace evidence only). Campaign data untouched; git read-only;
full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN
4083/40,518/0).

## 1. [S104] useCustomHandlers.js:474 warding_bond synth tail — Class A, #1110 bare-disk-forward family

### 1.1 Verify-first (current bytes)

- The face, verbatim at `src/hooks/combat/useSpellMetamagicFlow/useCustomHandlers.js:474`:
  `automation: pending.spell?.automation || { type: 'warding_bond', duration: '1 hour', target: 'willing_creature', casting_time: pending.castingTime }`
  inside `handleWardingBondConfirm`'s executeHandler dispatch (:471-476). S13's stoneSkin
  paid-state gate (:386-408) read — no interference with the wardingBond area.
- The launder path (#1163 F-2): the tail synthesizes a block whose `duration: '1 hour'`
  rides into wardingBondHandler.handle() → `resolveWardingBondDuration(auto)` (:16-19)
  sees a present duration → the #1082 validate-first guard (:80-81, re-shaped #1163:
  `refuseMissingWardingBondDuration` — loud console.error + honest popup, zero writes)
  is DEFEATED: the corrupt row proceeds to a fabricated '1 hour' buff pair + 600-round
  clocks (:130-183).

### 1.2 Census (disk authorship — both rulesets, READ-ONLY)

- 5e `public/data/spells.json:10840-10845` (Warding Bond): automation authors the FULL
  block `{ type: 'warding_bond', duration: '1 hour', target: 'willing_creature', casting_time: '1 action' }`.
- 2024 `public/data/2024/spells.json:14495-14500`: the SAME full block.
- `public/campaigns/**`: ZERO warding_bond references (no runtime character authors it).
- The handler reads `action.automation` (NOT `action.spell` — the deathWard/heroism
  inert-field sub-shape does NOT apply); the applicable #1110 precedent is the
  windWalk/auraOfPurity/heroesFeast shape (useSimpleSpellHandlers.js:429-448): bare disk
  forward + "the handler carries its own loud disk-hole faces … the row is the sole
  author". wardingBondHandler's loud disk-hole face = the #1082/#1163 duration guard.
- The test fixture (useCustomHandlers.wardingBond.test.js:89-97) + the fixture-vs-
  published-data pin (:272-285) lock the 2024 disk block — no test rides the tail.

**Verdict: corrupt-only → guard per the idiom = BARE DISK FORWARD** (delete the tail;
the disk row is the sole author; the handler's existing validate-first guard is the loud
refusal point for a corrupt duration; an absent-automation row rides executeHandler's
pre-existing `!action?.automation` null gate — the lane's own "plain no-automation face"
contract, the Commune precedent, earlyReturns-generic.test.js:302-303).

### 1.3 The fix

`automation: pending.spell?.automation` — the `|| { … }` tail DELETED (the `?.` stays:
byte-minimal; pending.spell absence is consumeWardingBondSlot's early-return face, not
this face's). Comment cites #1170/S104 + the #1110 family + the census.

### 1.4 Pin (new — strongest form)

useCustomHandlers.wardingBond.test.js: corrupt pending (spell WITHOUT automation) →
confirm → (i) the dispatched action's `automation` IS undefined (the tail would ship the
fabricated block — the pin reddens on mutant restore), (ii) ZERO warding_bond buff rows on
target OR caster (the handler's guard refuses — no laundering), (iii) the exact
console.error from refuseMissingWardingBondDuration fires. Healthy pins (:144-151
it.each, fixture-vs-disk) run GREEN UNEDITED as byte-identity controls.

## 2. [S105] handleGreaseAreaSave.handle() registry-arm trace — Class E candidate; 100%-sure bar run

### 2.1 The trace (all construction paths — 100%-sure bar)

Registry: `automation/index.js:547` `grease_area_save: handleGreaseAreaSave` (import :231).
Disk rows — BOTH rulesets ship the ARRAY `[save half, grease_area_save]`:
- 5e spells.json Grease: `[save_attack(DEX,Prone,1 minute), grease_area_save(DEX,Prone,'1_minute')]`
- 2024 spells.json Grease: `[save_only(effects.fail prone), grease_area_save(DEX,Prone,'1_minute')]`
(Array shape since the FIRST automation commit — `git log -S grease_area_save --
public/data/spells.json` → 221c07a7d; the 2024 array predates 9d9bd0c01's reshape.)

Every path that could reach handle():
1. **handleGenericAutomation** (triggerSpells.js:507-523): the gate is
   `spell.automation?.type && …` — an ARRAY has no `.type` → gate FALSE → `{handled:false}`.
   Arrays never reach executeHandler from the spell lane. (Pinned census comment:
   earlyReturns-generic.test.js:294-297 — "the gate's `!row.automation.type` screen skips
   array rows".)
2. **executeHandler's own array branch** (index.js:707-725): even if an array reached it,
   the actionable filter is `(a.casting_time || a.action || a.trigger) && HANDLER_MAP[a.type]`
   — NEITHER Grease half carries casting_time/action/trigger (verified on disk, both
   rulesets) → both filtered → `selected` undefined → return null. Doubly dead.
3. **savePath handleAoE** (savePath.js:197-227): `.find(a => a && a.effects)` picks the
   EFFECTS-bearing SAVE half — 2024 → save_only half → `buildConditionOnlyAoePopup`
   (:109-138, `includeCaster` grease special-case :112) → aoeCondition modal →
   AOEConditionModal.jsx (ZERO executeHandler/grease/tracking references — applies the
   fail-grant directly). 5e → NO half carries `effects` → `buildSaveAttackAoePopup`
   (:140-171, `automation: {}`) → saveAttackAoe modal → SaveAttackAoeModal.jsx (runs the
   save flow directly — NO executeHandler import). NEITHER stamps the `_grease_` tracking
   key or the grease te.
4. **Gate lane**: spellGates.js has NO grease entry (zero matches; the gate map :1250-1310
   carries web :1298 / sleetstorm :1299 / stinkingcloud — grease is absent). No chooser,
   no pending.
5. **SIMPLE_SPELL_SPECS / areaExecute lane** (useSimpleSpellHandlers.js): the zone-writer
   siblings are wired HERE — web :535 `areaExecute('web_area_save', 'DEX')`, sleetStorm
   :515 `areaExecute('sleet_storm', 'DEX')`, stinkingCloud :140-144 runStinkingCloud,
   confusion :177 — each constructs a SINGLE-OBJECT action `{ type, saveDc, saveType }`
   (:115-122 areaAction). **GREASE HAS NO SPEC** (zero grease matches in the whole flow
   lane). The single-object construction shape that arms handle() exists ONLY for the
   siblings.
6. **Other executeHandler producers**: postCastRiderService (post_cast_rider/passive_rule/
   bewitching_magic only), helpers.js (expert_divination), triggerSpellsGz (trueSeeing/
   agathys/guardian/hound/symbol), useAreaEffectHandlers (globe/antimagic), useCustomHandlers
   (the five custom lanes), the ~50 feature trigger services (name-gated), the CharActions/
   Reactions/SpecialActions/modals lanes (feature rows). NONE constructs grease_area_save.
7. **Data sources**: grease_area_save exists ONLY in the two spells.json files
   (`grep -rln public/data/` — monsters.json 0 hits; classes/feats/races/maneuvers/equipment
   0 hits; public/campaigns 0 grease references; server/ 0 references). No code path
   synthesizes `{ type: 'grease_area_save' }` (repo grep: only the registry, tests, comments).
8. **The reader side** (the zone lane's other half): processGreaseAreaSave IS wired
   (expireStaleEffects.js:8/:133 Phase 6 processZoneTurnStartSaves) — but it reads the
   `_grease_<caster>` tracking key, whose SOLE writer is handle() (:157-172; repo grep:
   no other writer). The `remove_grease_area` expiration (:192-194) is added ONLY by
   handle(); its clearExpirationEffects consumer (:653-657) therefore never fires either.
   handle() never runs → no tracking → no te carriers → the recurring lane NEVER arms.

**Git history**: the registry entry + the 2024 row arrived together (8d79747a9). The lane
was then WIRED per owner decision — 9d9bd0c01 (2026-11-18, "WIRE IT"): the reader side
(expireStaleEffects Phase 6 + clearExpirationEffects + te registry) landed live, with a
live re-verification ("Grease (Zone) add arms, carrier turn-start DEX prompt…") that is
only reproducible with a hand-authored single-object row (none exists on disk or in any
campaign today). #1163 F-3 already flagged the test headers' "LIVE" claim as
registry-live, not dispatch-live.

### 2.2 Verdict — bar PASSES on unreachability, but this is a DISPATCH GAP, not dead code → RECORD + REPORT, NO DELETE

The 100%-sure bar is met for "handle() is production-unreachable" (every construction
path enumerated above). But the #1163 F-3 record's SECOND branch governs: "if a dispatch
gap is proven (the zone/recurring lane never arms in production) → a new defect face for
the orchestrator." The evidence is unambiguous that the lane was OWNER-ORDERED LIVE
(9d9bd0c01 "WIRE IT", 2026-11-19) and the reader side is wired and waiting — deleting the
writer arm would (a) contradict the existing owner ruling (charter hard gate 4: behavior
change not derivable from an existing ruling → owner short-list), (b) cross the fence
(the registry lives in automation/index.js; the readers in expireStaleEffects.js/
clearExpirationEffects.js; the te registry in targetEffectDefinitions.js — NONE is in the
MAY TOUCH set; a file-scoped delete would break index.js's import), and (c) cement a gap
the owner explicitly ordered closed. **The honest action is the record, the report, and
the filed defect face — not the delete.**

- **Filed follow-on (orchestrator)**: "Grease zone writer dispatch-unreachable — the
  owner-ordered wiring (9d9bd0c01) has no production dispatch path; the recurring lane
  never arms." Fix options are feature-sized / data-shape decisions (give grease a gate +
  SIMPLE_SPELL_SPECS areaExecute spec like web/sleet — which lane owns the Grease cast
  face is a design call; or have savePath dispatch the area half; or change the disk row
  shape) → **OWNER SHORT-LIST per hard gate 2** (feature-sized build).
- **Live shape reported** (what a Grease cast DOES arm today): cast-time save only —
  2024: condition-only AoE modal (save_only half effects.fail → AOEConditionModal,
  includeCaster:true special case); 5e: saveAttackAoe modal (SaveAttackAoeModal direct
  save flow). The 1-minute recurring zone (turn-start re-saves) NEVER arms; the
  `_grease_` tracking key has no writer but handle().
- **Family observation (Class C candidate, informational)**: web/stinkingCloud/sleet each
  carry gate + areaExecute wiring; grease is the lone orphan of the zone-writer family.
  The sibling gates in MonsterCardHelpers (fenced) are unaffected.

### 2.3 Honest pin handling (comment-only, Class D — in fence)

Both co-located test headers carry the misleading liveness claim (#1163 F-3's exact
finding). Corrected to the honest dispatch status, citing this trace:
- greaseAreaSaveHandler.handle.test.js:15-18 — "LIVE … both rulesets route the recurring
  lane" → REGISTRY-LIVE + DISPATCH-UNREACHABLE census (the array gate / array-branch
  filter / savePath half-pick / no-gate-no-spec facts + the 9d9bd0c01 gap reference).
- greaseAreaSaveHandler.areaSave.test.js:17-21 — "handle() is LIVE" → same one-line
  correction (the reader-side paragraph stays: it is true).
Zero behavior change; zero assertion change; the #1163 re-shaped duration pins
(refuseMissingGreaseDuration census) run as controls.

## 3. [S106] monsterSpellReflection.js round-gate coercion — Class A census-first

### 3.1 Verify-first (current bytes)

- The face: `spellReflectionGate` :155 `const round = Number(currentRound) || 0;` — the
  file carries #1166's landed S100[b] spec legs (:148-150) as a control.
- What the gated value feeds: ONLY the round-latch comparison :156
  `round > 0 && Number(usedRound) === round` (the one-Reaction-per-round gate). The
  resolver's latch (:271) stores the RAW `currentRound` argument, not the coerced local.
- The origin (#1166 §8): "a corrupt non-finite currentRound → round 0 → the round-latch
  gate SKIPS (fail-open for that press) and the latch stores the raw value."

### 3.2 Census (producer trace → verdict)

- The SOLE production producer: the MonsterCardHelpers dispatcher ctx builder (:2452,
  FENCED — read-only) `const currentRound = Number(cs?.round ?? 1);`. Healthy faces:
  no combat (cs nullish) → 1; `cs.round` nullish → 1 (the `??`); a numeric round → itself.
  Every healthy face hands a FINITE number.
- The corrupt face: a non-numeric `cs.round` (e.g. "abc") → dispatcher `Number("abc")` =
  NaN → the gate's `Number(NaN) || 0` → 0 → `round > 0` FALSE → the round-latch gate
  SKIPS (fail-open: a second Reaction inside the same round) → the resolver's latch stores
  the RAW NaN → every later press: `Number(NaN) === NaN` is never true → the round gate
  NEVER fires again for that monster (permanent fail-open until the latch is overwritten).
  JSON disk cannot persist NaN (serializes to null → `?? 1` → 1), so the corruption face
  is a runtime-store hole — exactly the #1166[a] store-poison launder shape.
- Test lane: no pin rides the tail (the census default currentRound 3; the round-latch
  pin :230 uses usedRound 3 + currentRound 3; the latch pin :182 stores 3). The gate is
  exported but NOT directly pinned.
- The sibling `Number((storedUses && storedUses.spell_reflection) || 0)` (:163) — the
  origin's second coercion: its `|| 0` is LOAD-BEARING on the healthy absent-key face
  (At Will — first press: undefined → 0), and the sole writer (:272) writes `gate.used + 1`
  (always a number; a non-finite stored value would need external tampering — JSON disk
  can't persist NaN). **REPORTED, not flipped** — out of the dispatch's named face.

**Verdict: corrupt-only → guard per the idiom** (validate-first finiteness leg + loud
console.error + the file's §235d log-only refusal transport + zero writes — the gate's
own reason-token family idiom, #1142/#1152/#1158/#1166[b]).

### 3.3 The guard

In `spellReflectionGate`, replacing the tail:
```js
const round = Number(currentRound);
if (!Number.isFinite(round)) {
  console.error('[MA-1488] Spell Reflection — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
  return { ok: false, reason: 'round_corrupt', message: SPELL_REFLECTION_REFUSAL_MESSAGES.round_corrupt() };
}
```
+ the new SPELL_REFLECTION_REFUSAL_MESSAGES.round_corrupt entry ("nothing rolled, nothing
spent" family wording, #1166 lineage). The resolver's existing `if (!gate.ok) return
refuse(...)` carries it: log-only refusal row (automationDetail 'round_corrupt'), ZERO
writes — the refusal precedes the latch+spend (:271-272). Finite faces (incl. 0 — the
tail was IDENTITY for 0) are byte-unchanged. Scope note: the finiteness guard covers
NaN/undefined/non-numeric; a finite 0 keeps the pre-existing `round > 0` skip semantics
(the dispatcher's `?? 1` makes 0 unreachable on healthy faces; the tail never laundered
0 — no scope creep).

### 3.4 Pins (new — strongest form)

monsterSpellReflection.test.js: it.each [NaN, undefined, 'abc'] corrupt-currentRound
faces → ok:false + reason 'round_corrupt' + popupHtml undefined + console.error EXACTLY
once + ZERO writes (setRV/latch/spend/stamp/prompt untouched) + exactly ONE log row
(automationType spell_reflection_refused, automationDetail 'round_corrupt'). Mutant:
restore `|| 0` → the corrupt row PROCEEDS (fail-open) → every assertion reddens.
Controls green unedited: the #1166 S100[b] refusal census (incl. the three label faces),
the round-latch pin (:230), the latch stores pin (:182), the disk-row spec pin (:153).

## 4. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep; baseline
## sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

### 4a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | S104 — wardingBond confirm lane (new pin) + wardingBondHandler (#1163 re-shaped + #1082 pins as controls) | 2 | 23 | 0 |
| 2 | useCustomHandlers family (barkskin/passWithoutTrace/protectionFromPoison/stoneSkin) + confirm-payloads | 5 | 86 | 0 |
| 3 | grease lane family — handle.test.js + areaSave.test.js (HEADER-ONLY edits; #1163's re-shaped refuseMissingGreaseDuration pins as controls) + index.webDispatch.test.js (registry-trio discrimination control) | 3 | 35 | 0 |
| 4a | monsterSpellReflection — FIRST attempt (the 1 failure is the FIXTURE-LAUNDER evidence: the helper's `currentRound = 3` destructuring default launders undefined → 3 — the exact #1166[a] shape; S49 discipline: the undefined face re-pinned to ride the RAW resolver call) | 1 | 23 | **1** |
| 4b | monsterSpellReflection — FINAL (NaN + 'abc' via the helper; undefined via the raw call; #1166's S100[b] label-face census + round-latch + latch-stores + disk-spec pins all green UNEDITED as controls) | 1 | 23 | 0 |
| 5 | canary — earlyReturns-generic.test.js (the disk-census routing contract: Grease array rows skip the generic gate, counted in neither bucket) | 1 | 5 | 0 |
| 6 | wardingBond lane controls — spellGates.wardingBond + sp125 no-target-no-spend gate + the two AC-bonus seam twins (the buff-consumer faces; the handler is untouched) | 4 | 13 | 0 |
| | **TOTAL (final runs: 1+2+3+4b+5+6)** | **16** | **185** | **0** |

Test-count deltas: wardingBond confirm 12 → 13 (+1 = S104 corrupt-row pin);
monsterSpellReflection 20 → 23 (+3 = S106 pins). Grease files: ZERO count change
(header-only). All controls green UNEDITED.

- **`npm run lint` (full, --max-warnings 0): CLEAN — exit 0, zero warnings, zero errors.**
  No foreign transients this pass (#1167's featureDamage lane contributed nothing — the
  in-flight lanes' lint state moved since #1166; nothing to report).
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added).
- git diff attribution: my footprint = useCustomHandlers.js (S104 tail + comment) ·
  useCustomHandlers.wardingBond.test.js (+1 pin) · greaseAreaSaveHandler.handle.test.js +
  .areaSave.test.js (COMMENT-ONLY header honesty) · monsterSpellReflection.js (S106
  message + gate leg) · monsterSpellReflection.test.js (+3 pins) · this plan file.
  greaseAreaSaveHandler.js's uncommitted diff is #1163's landed re-shape (read at current
  bytes, NOT attributed, NOT reverted); monsterSpellReflection.js's uncommitted diff also
  carries #1166's landed S100[b] spec legs (same discipline). No fence crossed: the diff
  footprint check (`git status | grep` my files) shows exactly the MAY TOUCH set.

### 4b. Mutant sensitivity (reasoned — pins are strongest-form)

- S104: restore the tail → the dispatched `automation` is the fabricated block (pin 1
  reddens: `toBeUndefined()`) AND the corrupt row proceeds to the fabricated buff pair
  (pins 2-3 redden: buff rows appear). The first-attempt S106 failure independently
  demonstrated the pin suite's sensitivity to a laundering default.
- S106: restore `|| 0` → NaN/'abc' rounds launder to 0 → `round > 0` FALSE → the gate
  SKIPS → the press PROCEEDS (ok:true) → every assertion in all three pins reddens
  (the undefined face's first-attempt run IS the live evidence: it proceeded, ok:true).

## 5. Follow-ons triaged per the Defect Class Charter (A/B/C/D/E or owner short-list)

1. **[S105 FILED — OWNER SHORT-LIST] "Grease zone writer dispatch-unreachable — the
   owner-ordered wiring (9d9bd0c01, 2026-11-19 'WIRE IT') has no production dispatch
   path; the recurring zone lane never arms."** The 100%-sure bar trace (§2.1) proves
   handle() production-unreachable on EVERY construction path; the reader side
   (processGreaseAreaSave ← expireStaleEffects Phase 6, clearExpirationEffects
   remove_grease_area, the grease te registry, the SetConditionModal render surface) is
   live and waiting. The delete branch is REFUSED: it would contradict the existing owner
   ruling (hard gate 4), cross the fence (registry/readers/te-registry all outside MAY
   TOUCH), and cement a gap the owner ordered closed. The fix is feature-sized / a lane
   design call (grease gate + SIMPLE_SPELL_SPECS areaExecute spec like web/sleet — which
   lane owns the Grease cast face; vs savePath dispatching the area half; vs a disk-row
   shape change) → hard gate 2 → OWNER SHORT-LIST. The live shape is reported in §2.2
   (cast-time save only: 2024 condition-only AoE modal / 5e saveAttackAoe modal).
2. **[Class C family-extension candidate — census-first dedicated fixpass] the
   MonsterCardHelpers.js sibling gates carry the IDENTICAL `Number(currentRound) || 0`
   tail**: counterspellGate :1642, hellishRebukeGate :1696, mindCorrosionGate :1774,
   reflexiveAntennaeGate :1827, parryGate :1905, shieldGate :2014, splitGate :2162,
   elementalAbsorptionGate :2307, monsterReactionGate :2431, healGate :2559 (10+
   instances, one proven shape — the #1170 S106 guard). That file is FENCED (attack-lane,
   landed) — not touched here. Same census applies (the dispatcher ctx :2452 is the sole
   producer for every sibling gate — corrupt-only). A dedicated fixpass once the fence
   clears.
3. **[Informational — no dispatch] monsterSpellReflection.js:163
   `Number((storedUses && storedUses.spell_reflection) || 0)`** (the origin's second
   coercion): its `|| 0` is LOAD-BEARING on the healthy absent-key face (At Will — first
   press: undefined → 0), the sole writer (:272) writes `gate.used + 1` (always a
   number), and JSON disk cannot persist a non-finite stored value — a corrupt stored
   face would need external tampering. REPORTED, pin NOT flipped (out of the dispatch's
   named face).
4. **[Informational — no dispatch] the S104 absent-automation face**: with the tail gone,
   a pending spell WITHOUT automation rides executeHandler's pre-existing
   `!action?.automation` null gate (index.js:694-696) — the lane's established
   "plain no-automation face" contract (the Commune precedent). Unreachable on healthy
   rows (both disk rows author the full block — §1.2 census). No new guard built (the
   #1110 precedent delegates to existing lane contracts).
5. **No owner short-list items hit as hard gates beyond item 1.** No pinned-intentional
   contract blocked a face; no semantics fork stopped the work; no Class B (data)
   candidates — every disk row involved authors its faces (S104: both rulesets author the
   warding_bond block; S106: the producer authors finite rounds).

## 6. Bottom line

- **Faces landed: 2/3 fixed + 1/3 traced-and-filed.** [S104] the warding_bond synth tail
  DELETED — the bare disk forward (#1110 family; both disk rows author the full block;
  the handler's #1082/#1163 validate-first guard is the loud refusal point the tail was
  defeating). [S105] the 100%-sure bar trace COMPLETE — handle() is production-unreachable
  on every construction path (array disk rows skip the generic gate; the array-branch
  filter drops both halves; savePath consumes the SAVE half; no gate, no SIMPLE_SPELL_SPECS
  spec — unlike the web/stinkingCloud/sleet areaExecute wiring), but this is a DISPATCH
  GAP against the owner's "WIRE IT" ruling, NOT dead code → RECORD + REPORT + FILED to
  the owner short-list; the delete branch refused (hard gates 2+4 + the fence); the two
  test headers' misleading "LIVE … both rulesets route the recurring lane" claims corrected
  to the honest dispatch status (comment-only, Class D). [S106] the `Number(currentRound)
  || 0` fail-open round gate RETIRED behind a validate-first finiteness leg (the #1166[a]
  NaN-GATE family shape; the dispatcher's `Number(cs?.round ?? 1)` census corrupt-only;
  loud console.error + the §235d log-only round_corrupt refusal + zero writes; finite
  faces byte-identical).
- **Pins: 4 added (S104 ×1 + S106 ×3), ZERO flipped, zero deleted-to-pass** (no
  fabrication-blessing pins existed on either guarded face — the fixtures/controls all
  author healthy disk shapes). #1163's re-shaped grease/wardingBond pins + #1166's landed
  spellReflection pins + the round-latch/latch-stores/disk-spec pins ran as byte-identity
  controls — all green unedited. The one first-run failure (S106 undefined face) is the
  recorded fixture-launder evidence, fixed in-lane per the S49/#1166[a] discipline (the
  absent face rides the RAW call shape).
- **Exclusions honored:** no fence crossed — #1167's set, #1169's set, the 17 S98 files,
  the #1153/#1157 four, the attack-lane files (MonsterCardHelpers read-only reference),
  classes.json/manifest, both spells.json (READ-ONLY census), spellCalc, the #1151/#1156
  services, public/campaigns/** — all untouched; campaign data untouched; zero data edits;
  git read-only (status/diff/log inspection only); the full suite NOT run.
- **RAW: 7 scoped runs (6 final + 1 first-attempt census evidence) — final: 16 files /
  185 tests / 0 failed · lint: exit 0 zero warnings zero errors · canary green · no-timers
  OK · all controls green unedited.**
- **Follow-ons filed (§5):** the Grease dispatch gap → OWNER SHORT-LIST (feature-sized);
  the MonsterCardHelpers sibling-tail family → Class C census-first candidate (fenced
  file); the storedUses coercion + the absent-automation face → informational.