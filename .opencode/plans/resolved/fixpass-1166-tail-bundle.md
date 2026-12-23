# fixpass #1166 — S100: the #1160 residual tail census bundle (five faces)

**Queue line:** `.opencode/plans/test-maintain-bugs.md:110` (S100).
Governance: the standing no-fallback law (charter Class A) + the Class C family-extension
ruling (B4-1) + the Class E 100%-sure-bar verify-trace discipline + the #1142 S80[c] /
#1152 S83 / #1158 S89 spec-leg idiom + the #842 NaN-GATE family idiom + the S49/#1160
fixture-migration precedent + the refusalLog W13=A header distinction (player-facing
row-corrupt refusals get the refusal row; developer-only data-hole guards stay
console-only). LEAF EXECUTOR: no subagents, no re-adjudication, git read-only, scoped
vitest only, campaign data untouched, full suite NOT run (orchestrator owns the
checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Face (dispatch cite) | Current bytes | Status |
|---|---|---|
| [a] `beguilingDefensesHandler.js:338 totalDamage \|\| 0` | `src/services/automation/handlers/class-warlock/beguilingDefensesHandler.js:338` (the file carries #1160's landed-uncommitted S94a/S94b edits — read at current bytes) | CONFIRMED verbatim — LANDED (§2) |
| [b] `monsterSpellReflection.js:131 spellReflectionSpec` tails | `src/services/encounters/monsterSpellReflection.js:132` — `saveType: auto.saveType \|\| 'DEX'` + `damageType: auto.damageType \|\| 'Force'` + `dcSuccess: auto.dcSuccess \|\| 'none'` (one line drift from the #1160-era :131 cite) | CONFIRMED — LANDED (§3) |
| [c] spellThief `\|\| 'INT'` | `spellThiefHandler.js:172` (`const saveType = auto.saveType \|\| 'INT';`) + `:246` (the roll-log stamp) | CONFIRMED — REPORTED, pin not flipped (§4) |
| [d] executeActionManeuvers `\|\| 'WIS'` | `executeActionManeuvers.js:1079` + `:1252` (`auto.reactionSaveType \|\| 'WIS'`) — NOT in `executeManeuver.js` (that file's #1164/#1165 landed-uncommitted work untouched; the face never moved) | CONFIRMED — REPORTED, owner-ruling pin (§5) |
| [e] openHandTechnique `\|\| 'STR'` | `openHandTechniqueHandler.js:61` (`chosenOption.saveType \|\| 'STR'`) + `:278`/`:283` (`ability: saveType \|\| 'STR'`) | CONFIRMED — split verdict (§6) |

## 2. Face [a] — beguilingDefensesHandler `totalDamage || 0` → LANDED (Class A, corrupt-only coercion)

### 2.1 Census (disk/producer authorship → verdict)

The face reads a RUNTIME record, not a disk row — the census is the PRODUCER trace:
`findLastAttack` (damageRollback.js:14-41) ALWAYS authors `totalDamage` as a number:
the null-stamp leg resolves to a zeroed record (`totalDamage: 0`, :17) and the record
leg computes `actualDamage ?? (primary + secondary)` (:23/:36) with primary/secondary
`|| 0`-coerced (:21-22); the JSDoc contract (:12) declares `totalDamage: number`. So
the tail was **IDENTITY on every contract face** — including the legitimate zero face
(an attack that dealt no damage: `0 || 0` → 0, and the test 'does not heal when no
damage dealt' pins 0 PROCEEDS) — and fired ONLY on non-finite poison (a corrupt stored
`actualDamage: NaN` passes the `??` through; `|| 0` laundered it to 0).

Consumer trace (the dispatch's load-bearing note): `halfDamage = Math.floor(totalDamage/2)`
→ the heal gate (`halfDamage > 0`, applyBeguilingHeal) + the retaliation gate
(`halfDamage > 0`, buildBeguilingSaveHandler) + the activation log claim
(`Attack dealt ${totalDamage} damage` / `take ${halfDamage} Psychic damage`) + the popup.
A launders NaN → the log/popup claimed an honest-looking "0 damage" and armed a 0-stakes
retaliation save. Refusal is strictly more honest; the healthy faces are unchanged.
**Verdict: corrupt-only (store-poison launder) → guard.** 2024-lane only (the 5e charm
lane never reads totalDamage).

### 2.2 The guard

In-place in `activateBeguilingDefenses2024`, replacing the tail (before ALL consumption;
the uses gate/spend sits downstream):

```js
if (!Number.isFinite(attackResult.totalDamage)) {
    console.error('[beguilingDefensesHandler] Refusing Beguiling Defenses — the last attack record carries no finite totalDamage:', playerName);
    return infoPopup(featureName, `${featureName} could not be used — the recent attack record carries no usable damage total. Nothing was spent.`, auto);
}
const totalDamage = attackResult.totalDamage;
```

Idiom: the file's OWN uses-gate NaN-GATE twin (:51-54 — finiteness-not-typeof,
console.error + defect-naming popup, ZERO writes). **No refusal row** — per the
refusalLog W13=A header ("Developer-only data-hole guards … STAY console-only — never
route those here"): a corrupt stored record is NOT a rules event; the contrast is S94a
(corrupt AUTOMATION row → player-facing → refusal row) and face [e] below (same split).
Healthy byte-identity: every finite value (0 included) — the bare read === the retired
tail's output; the `|| 'Attacker'` pinned face at :337 untouched.

### 2.3 Pins + the fixture-launder evidence

+2 pins (it.each NaN / absent): exact refusal popup toEqual + console.error once +
ZERO writes (setRuntimeValue / applyHealingToTarget / createSaveListener / addEntry all
NOT called — the console-only guard shape). Mutant: restore `|| 0` → both corrupt faces
proceed and fabricate the 0-damage claims → every assertion reddens.

**First-run evidence (run 1a: 1 failed):** the 'absent' face FAILED because
`makeAttackResult`'s `totalDamage: overrides.totalDamage ?? 0` fixture default launders
undefined → 0 — the EXACT laundering the retired tail performed. Answer per the S49
discipline: the absent face rides the RAW record shape (`delete attackResult.totalDamage`),
which also pins the guard's finiteness coverage against a `Number.isNaN` narrowing mutant
(the producer never authors an absent face — the pin locks the guard, not the producer).
The NaN face passed on the first run (the fixture authors it verbatim).

## 3. Face [b] — spellReflectionSpec tail family → LANDED (Class C, corrupt-only)

### 3.1 Census

The SOLE disk row (public/data/monsters.json:60777-60798, Spectator reactions[0],
MA-1488) AUTHORS all three tail faces: `saveType "DEX"` + `damageType "Force"` +
`dcSuccess "none"` (+ saveDc 12 + damageExpression "3d6"). Sole producer path: the
MonsterCardHelpers dispatcher (:2435 `spell_reflection: resolveMonsterSpellReflectionRow`)
passes the monster's disk reactions[] row. Test pins: the healthy disk spec (:153 —
byte-identity control) + the 'spec' refusals for missing DC/formula (:164-165, :233) —
**no test pins any tail default**. The header's authored-row shape IS the row's faces.
**Verdict: all three tails corrupt-only, never load-bearing → guard.**

### 3.2 The guard

Three validate-first legs join `spellReflectionSpec`'s existing saveDc/formula legs, per
the landed #1142 S80[c] / #1152 S83[b]+[d] / #1158 S89 idiom (per-face reason tokens —
the MonsterCardHelpers.js hellishRebukeSpec :1720/:1735-1736 + reflexiveAntennaeSpec
:1857-1858 precedent, read-only):

```js
if (!auto.saveType) return { reason: 'saveType', message: SPELL_REFLECTION_REFUSAL_MESSAGES.saveType() };
if (!auto.damageType) return { reason: 'damageType', message: SPELL_REFLECTION_REFUSAL_MESSAGES.damageType() };
if (!auto.dcSuccess) return { reason: 'dcSuccess', message: SPELL_REFLECTION_REFUSAL_MESSAGES.dcSuccess() };
return { spec: { saveDc, formula, saveType: auto.saveType, damageType: auto.damageType, dcSuccess: auto.dcSuccess } };
```

Three new SPELL_REFLECTION_REFUSAL_MESSAGES entries ("nothing rolled, nothing spent"
family wording). The resolver's existing specRead leg (:238-242) already refuses loud +
log-only + zero write, and the refusal precedes the latch+spend (:252-253) — no caller
change. The spec return rides the authored values verbatim; the healthy disk row's spec
object is byte-identical (the :153 pin green unedited).

### 3.3 Pins + the census-row evidence

+3 pins (it.each rows in the refusal census — each row omits EXACTLY one label face on
an otherwise-valid automation): log-only refusal with the face's own reason token,
`automationDetail` asserted, ZERO write (no latch, no spend, no stamp, no prompt — the
census body's existing assertions). Mutant: restore any tail → the corrupt row proceeds
with a fabricated label → the row reddens.

**First-run evidence (run 2a: 2 failed):** my first damageType/dcSuccess census rows
each omitted TWO label faces (I left `saveType` out) — the guard order fired `saveType`
first. Fixed: each row omits exactly one face (the comment's claim, now true). The
healthy pins (:153 spec object, :164-165/:233 'spec' refusals) ran green unedited as
byte-identity controls in both runs.

## 4. Face [c] — spellThief `|| 'INT'` → REPORTED (pinned-contract exclusion; pin NOT flipped)

- **Census:** the sole disk row (public/data/2024/classes.json:9936-9947, Spell Thief —
  the only ruleset that authors it) AUTHORS `saveType: "INT"` → corrupt-only data-wise.
- **The pin:** spellThiefHandler.test.js:382 — it.each case
  `['missing automation.saveType defaulting to INT', {}, 'INT']` — a fabrication-blessing
  pin; the :167-171 comment documents the run2#1749 fix-then-pin lineage.
- **Verdict: REPORT, do not flip** (the dispatch's explicit valve: "the spellThief PIN is
  NOT flipped [report instead]"). Flipping would be a behavior change not derivable from
  an existing ruling (charter hard gate 4). The pin DECLARES the default load-bearing;
  whether the no-fallback law should now override it is an OWNER decision.
- **Owner short-list entry:** spellThiefHandler.js:172/:246 — if the owner rules the
  no-fallback law applies, the :382 pin flips with old→new evidence (INT-default →
  refuse-loudly) and both sites guard per the landed idiom.
- Control: spellThiefHandler.test.js ran GREEN unedited (run 4).

## 5. Face [d] — executeActionManeuvers `|| 'WIS'` → REPORTED (pinned-intentional, owner ruling)

- **Located:** executeActionManeuvers.js:1079 (the target-modal builder) + :1252 (the
  reaction executor) — `auto.reactionSaveType || 'WIS'`. NOT executeManeuver.js (the
  dispatch's #1164/#1165 concern — that file was never the face and its landed-uncommitted
  work is untouched).
- **Census:** the disk row (public/data/2024/maneuvers.json:33) AUTHORS
  `reactionSaveType: "WIS"` → corrupt-only data-wise.
- **The pins (strongest form):** (1) in-code owner-ruling comments at BOTH sites —
  "BATCH 4 STAY (owner ruling 2026-12-19): rules-defined constant — 2024 PHB Commanding
  Presence 'make a Wisdom saving throw'"; (2) the provenance pin
  commandingPresenceReaction.mn004.test.js:403-426 — "BATCH 4 provenance pin (owner
  ruling 2026-12-19, STAY verdict)" asserts a row omitting reactionSaveType still prompts
  `saveType: 'WIS'` (and the decoy `saveType: 'STR'` never rides).
- **Verdict: REPORT, do not flip** — a pinned-intentional contract adjudicated by an
  EXISTING owner ruling; flipping would contradict it (charter hard gate 4: behavior
  change not derivable from an existing ruling → owner short-list). Informational: the
  family sibling automationInfoBuilder/combatSuperiority.js:189 carries the same tail
  under the same BATCH 4 STAY comment (with the reactionDuration/reactionRange siblings)
  — the ruling covers it; no dispatch.
- Control: commandingPresenceReaction.mn004.test.js ran GREEN unedited (run 4).

## 6. Face [e] — openHandTechnique `|| 'STR'` → SPLIT VERDICT

### 6.1 Census (both disk rows + the lane structure)

BOTH disk rows (public/data/classes.json:7001-7023 + 2024/classes.json:6791-6813, Open
Hand Technique) author the SAME option shapes: **Push `saveType: "STR"`**, **Topple
`saveType: "DEX"`**, **Addle NO saveType** — book-true in BOTH rulesets (Addle imposes no
saving throw: 2014 "can't take reactions", 2024 "can't make Opportunity Attacks"). Lane
structure: the addled branch (effect 'addled') returns BEFORE the save path and never
consumes optionSaveType; the save path (createSaveListener + the outcome rows +
applyOpenHandEffect's save-face call) consumes it for every non-addled option.

### 6.2 :61 `chosenOption.saveType || 'STR'` → LANDED (Class A guard)

Corrupt-only for the save-bearing options (both disk rows author STR/DEX; Addle is
book-true saveless and exempt). Guard at the option-resolution point, before ANY
consumption (rider-choice clear, immunity gate, use row, save prompt — all downstream):

```js
if (chosenOption.effect !== 'addled' && !chosenOption.saveType) {
    console.error('[openHandTechniqueHandler] Refusing — option row carries no saveType on a save-bearing option (never fabricate):', chosenOption);
    logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'option_saveType_missing', why: "the chosen option's saving throw could not be resolved" });
    return { type: 'popup', payload: { type: 'automation_info', name: action.name, automationType: auto.type, description: `${chosenOption.name} refused: the option row defines no saving throw. Nothing spent.`, automation: auto } };
}
```

Idiom: the W13=A player-facing row-corrupt refusal (S94a precedent — the corrupt face is
AUTHORED data and the press is player-facing, unlike face [a]'s store hole):
console.error + refusal row + popup, ZERO writes. The blacklist discriminator
(`effect !== 'addled'`) anchors to the lane's own branch structure — Addle is the ONLY
no-save option in both rulesets; a future no-save effect with a new name refuses loudly
rather than fabricating (the no-fallback bias). Thereafter
`const optionSaveType = chosenOption.saveType;` (bare).

### 6.3 :278 `ability: saveType || 'STR'` (prone branch) → RETIRED (Class E, 100%-sure bar)

Verify-trace: `applyOpenHandEffect` is module-private (not exported) with exactly TWO
call sites — the addled face (:173 post-edit; passes NO saveType, and effect 'addled' can
never be 'prone' so it cannot reach the branch) and the save face (:220 post-edit;
`saveType: optionSaveType` — after the :61 guard, a prone option always carries it). The
tail was provably DEAD → retired to `ability: saveType`; an honest absence would now flow
to stampConditionMeta (which omits falsy faces) instead of a fabricated STR.

### 6.4 :283 `ability: saveType || 'STR'` (noOpportunityAttacks branch) → REPORTED (owner short-list — LOAD-BEARING, NOT flipped)

The addled caller (:173) passes no saveType, so EVERY healthy disk-Addle use launders
undefined → 'STR' into the Addled condition's `activeConditionMeta`
(`{ dc, ability: 'STR' }` via stampConditionMeta); `meta.ability` feeds the
condition-save lane (`rollConditionSave` reads `condition.ability` →
`getCreatureSaveBonus`). The book carries NO save for Addle in either ruleset — retiring
the tail would change the HEALTHY face's meta stamp (a behavior change on a healthy
path), and the honest shape (should addled carry save-backed meta at all?) is a
semantics question (charter hard gates 3+4). Left in place with a REPORTED comment;
owner ruling owed.

### 6.5 Fixture migration (S49/#1160 shape) + pins

THREE fixture sites in openHandTechniqueHandler.test.js rode the tail (options without
saveType on save-bearing effects): 'Push Far' push_15ft (×2 — the targetEffect test + the
error-handling case) → migrated to author `saveType: 'STR'` (disk shape); 'Unique Effect'
custom_effect → migrated to author `saveType: 'STR'` (the synthetic unknown-effect
fixture now declares a face like every production row; the test's purpose — the
unknown-effect description — unaffected). Assertions inside all three UNEDITED (the tail
fabricated STR; the fixture now declares STR — byte-identical reads; the first scoped run
was green with zero failures — no first-run failure evidence this time, the migrations
were surgical).

+2 pins (it.each push_15ft / prone corrupt options): exact refusal popup toEqual +
console.error once + ZERO writes (setRuntimeValue / createSaveListener / addCondition all
NOT called) + the `open_hand_technique_refused` / `option_saveType_missing` refusal row as
the ONLY addEntry call. Mutant: restore the :61 tail → the corrupt option proceeds with a
fabricated STR save → every assertion reddens. The disk-Addle exemption control rides the
addled suite's real-disk pin (green unedited).

## 7. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1a | Beguiling family — FIRST attempt (the 1 failure is the fixture-launder evidence, §2.3) | 2 | 53 | **1** |
| 1b | Beguiling family — FINAL (both files, post raw-record migration) | 2 | 53 | 0 |
| 2a | Spell Reflection family — FIRST attempt (the 2 failures are the census-row evidence, §3.3) | 1 | 20 | **2** |
| 2b | Spell Reflection family — FINAL | 1 | 20 | 0 |
| 3 | Open Hand family — first scoped run (all 3 fixture migrations green, zero failures) | 2 | 29 | 0 |
| 3b | Open Hand family — re-run after the comment line-number fix (:173/:220 cites) | 2 | 29 | 0 |
| 4 | Controls — spellThief (the unflipped INT pin) + commandingPresence mn004 (the unflipped BATCH 4 pin) + ma1407 disk-lock | 3 | 71 | 0 |
| 5 | Canary: earlyReturns-generic.test.js | 1 | 5 | 0 |
| 6 | Import-graph controls — useModalHandlers ×3 + OpenHandTechniqueModal (the new refusalLog import chain; both mock the handler, the live graph must still load) | 4 | 93 | 0 |
| | **TOTAL (final runs: 1b+2b+3+4+5+6)** | **13** | **271** | **0** |

Test-count deltas: beguiling family 51 → 53 (+2 = S100[a] ×2); spell-reflection 17 → 20
(+3 = S100[b] ×3); open-hand 27 → 29 (+2 = S100[e] ×2). All controls green UNEDITED.

**Lint:** `npm run lint` (full, --max-warnings 0) — **5 errors, ALL FOREIGN** (reported,
not fixed, per the dispatch): `SingleResistanceSelectionModal.jsx` (×2 no-unused-vars —
another lane's modified file) + `attackRollPostDamage.js` (×3 no-undef — a
landed-uncommitted-lane file inside this pass's MUST-NOT-TOUCH fence). My six changed
files: scoped `eslint --max-warnings 0` exit 0 — zero errors, zero warnings.

## 8. Follow-ons triaged per the Defect Class Charter

| Discovery | Triage |
|---|---|
| openHandTechniqueHandler.js:283 `saveType \|\| 'STR'` — LOAD-BEARING on the healthy Addle path (stamps `activeConditionMeta.addled = { dc, ability: 'STR' }`; meta.ability feeds rollConditionSave; the book carries no save for Addle). | **OWNER SHORT-LIST** (semantics: should addled carry save-backed condition meta at all? — hard gates 3+4; NOT flipped) |
| spellThiefHandler.js:172/:246 `\|\| 'INT'` — fabrication-blessing pin (test :382) declares the default load-bearing; dispatch valve: report, do not flip. | **OWNER SHORT-LIST** (if the owner rules the no-fallback law applies: flip the :382 pin with old→new evidence + guard both sites per the landed idiom) |
| executeActionManeuvers.js:1079/:1252 + combatSuperiority.js:189 `\|\| 'WIS'` — PINNED-INTENTIONAL (owner ruling BATCH 4 2026-12-19 "STAY" + the mn004 provenance pin; the disk row authors WIS). | **Informational — no dispatch** (an existing owner ruling covers it; flipping would contradict the ruling) |
| monsterSpellReflection.js gate coercions — `Number(currentRound) \|\| 0` (:154-era) + `Number((storedUses && ...) \|\| 0)`: a corrupt non-finite currentRound → round 0 → the round-latch gate SKIPS (fail-open for that press) and the latch stores the raw value — the same NaN-GATE family shape as the #361/#369 fence-W discoveries. Out-of-face (the dispatch's face [b] is the spellReflectionSpec tails only). | **Class A census-first candidate** (low priority; the producer is the combat-round counter) |
| beguilingDefensesHandler.js:337 `\|\| 'Attacker'` — PINNED-intentional display fallback (test title documents it; #1158/#1160 exclusions honored). | **Informational — no dispatch** (unchanged) |

## 9. Bottom line

- **Faces landed: 2/5 whole + 1/5 split.** [a] the `totalDamage || 0` coercion RETIRED
  behind a validate-first finiteness guard (the file's own NaN-GATE idiom; console-only
  per the refusalLog W13=A developer-guard header; corrupt-only census — the producer
  always authors a number, the tail was a store-poison launder; the healthy zero face
  byte-identical). [b] the three spellReflectionSpec label tails RETIRED behind
  validate-first spec legs (the #1142/#1152/#1158 family idiom, per-face reason tokens;
  sole-disk-row census corrupt-only; the resolver's existing log-only zero-write refusal
  carries them). [e] split: the :61 option-saveType tail RETIRED behind a validate-first
  guard (W13=A row-corrupt refusal; disk census corrupt-only — Addle book-true saveless
  and exempt), the :278 prone-branch tail RETIRED as provably dead (Class E 100%-sure
  bar), and the :283 addled-branch tail REPORTED (load-bearing on the healthy Addle
  path — owner short-list). [c] and [d] REPORTED per their valves: the spellThief
  fabrication-blessing pin and the executeActionManeuvers BATCH 4 owner-ruling pin —
  NEITHER flipped.
- **Pins: 7 added (S100[a] ×2 + S100[b] ×3 + S100[e] ×2), ZERO flipped, zero
  deleted-to-pass.** #1158/#1160's landed pins in these files (beguiling S92/S94 +
  ma1407 disk-lock) + the two unflipped report-face pins (spellThief :382, mn004 :403-426)
  ran as byte-identity controls — all green unedited. The three open-hand fixture
  migrations keep every healthy read byte-identical (first-run green).
- **Exclusions honored:** no fence crossed — auraOfPurityHandler (#1162), the W13=A census
  files (#1163), executeAttackRider.js, the attack-lane files, MonsterCardHelpers.js
  (read-only reference only), classes.json, automations-manifest, spells.json, spellCalc,
  executeManeuver.js (#1164/#1165 work intact), public/campaigns/** — all untouched;
  campaign data untouched; zero data edits; git read-only (status/grep inspection only);
  the full suite NOT run.
- **RAW: 9 scoped runs (7 final + 2 first-attempt records as migration/census evidence) —
  final: 13 files / 271 tests / 0 failed · lint: 5 errors ALL FOREIGN (two other-lane
  files; my six files scoped-lint clean) · canary green · all controls green unedited.**
- **Follow-ons filed (§8):** the :283 load-bearing tail + the spellThief pin → owner
  short-list; the WIS family → informational (ruling-covered); the gate-coercion family →
  Class A census-first candidate; 'Attacker' → informational.
