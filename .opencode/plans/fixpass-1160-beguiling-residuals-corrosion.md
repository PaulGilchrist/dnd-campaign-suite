# fixpass #1160 — S94 + S96: beguiling residual faces + the dead corrosion field

**Queue lines:** `.opencode/plans/test-maintain-bugs.md:104` (S94), `:106` (S96).
Governance: the standing no-fallback law (charter Class A) + the Class D log-honesty law +
the S49 face-[b] fixture-migration precedent (#1118, landed-uncommitted in the handler's
`resolveRowUses` comment + both test fixtures) + the #1158 S89 refuse-leg idiom + the
Class E 100%-sure-bar verify-trace discipline (#1158 S84a precedent).
LEAF EXECUTOR: no subagents, no re-adjudication, git read-only, scoped vitest only,
campaign data untouched. HARD EXCLUSIONS honored: beguiling `|| 'Attacker'` display
fallback (pinned-intentional — test title documents it) untouched; imprisonmentHandler.js
+ ConditionEffectBadges.jsx (owner item 23) untouched — git-diff-verified.

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Cite (dispatch/#1158) | Current bytes | Status |
|---|---|---|
| `auto.saveType \|\| 'WIS'` ×2 (:339/:419 per #1158) | :343 (activateBeguilingDefenses2024) + :427 (activateBeguilingDefenses5e) — `const saveType = auto.saveType \|\| 'WIS';` | CONFIRMED verbatim (line drift from #1158's S92 edit; same two faces) |
| :155 hardcoded `saveType: 'WIS'` log stamp | :155 — buildBeguilingSaveHandler's FAILURE 'roll' row; the description at :158 interpolates the row-sourced `${saveType}`; the lastAttack stamp (:129) + the success branch (:167) + BOTH charm-handler branches (:219/:253) already ride the variable | CONFIRMED verbatim — the failure 'roll' row was the SOLE hardcoded stamp |
| :315 `\|\| 'Attacker'` PINNED face | :314 `const attackerName = attackResult.attackerName \|\| 'Attacker';` (now :337 after this pass's insertions) | EXCLUDED — untouched (the pinned test title "…or falls back to attackerName or 'Attacker'" documents it) |
| reflexiveAntennaeSpec dead `corrosion` field (:1859 per #1158) | :1859 `return { spec: { saveDc, saveType: auto.saveType, dcSuccess: auto.dcSuccess, corrosion: auto.saveEffect \|\| null } };` — #1158's S89 refuse legs at :1857/:1858 present (the file carries #1152/#1158's landed-uncommitted edits; read at current bytes) | CONFIRMED verbatim |
| Disk-row census (S94a) | classes.json:12691-12702 (5e Archfey) + 2024/classes.json:12149-12160 — BOTH beguiling_defenses rows AUTHOR `saveType: "WIS"` (+ saveDc 'ability' / saveAbility 'CHA' / damageType 'Psychic' / uses 1 / pactMagicRecharge true) | CONFIRMED — corrupt-only |
| Fixture riders | `makeAction` in BOTH beguiling test files did NOT author saveType; 7 override sites in beguilingDefensesHandler.test.js passed `automation` overrides without it and rode the tail | CONFIRMED — migration owed (see §2.2) |

## 2. Face [S94a] — `auto.saveType || 'WIS'` ×2 → LANDED (Class A, corrupt-only → guard)

### 2.1 Census + verdict

BOTH disk rows (the only two rulesets that author this feature — the #1118 S49 census
stands, re-verified at current bytes) AUTHOR `saveType: 'WIS'` → the tails were
**corrupt-only**. The truthiness guard is the exact inverse of the retired tail's trigger
(the tail fired on any falsy). Landed per the file's own S49 face-[b] placement canon:
a **handle()-ENTRY guard** (the dispatch's #1158 triage: "entry-level — before the
uses-increment write"), immediately after the uses guard, so BOTH ruleset lanes share
one validate/one refusal:

```js
if (!auto.saveType) {
    console.error('[beguilingDefensesHandler] Refusing — automation row carries no saving throw type (never fabricate):', auto);
    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'saveType_missing', why: "the automation row's saving throw type could not be resolved" });
    return infoPopup(featureName, `${featureName} refused: the automation row's saving throw type could not be resolved. Nothing spent.`, auto);
}
```

(reason token `saveType_missing` — the `damage_missing` style of the #1158 S84a
refusal row; press-facing corrupt-row shape per refusalLog W13=A: refusal row + popup
BEFORE the spend, mirroring the uses guard byte-shape.) Both lane reads retired to the
bare validate-first-proven face (`const saveType = auto.saveType;` ×2, :369/:456) — the
#1158 S84a queueRaySave completion ("single validate, single refusal"), no parallel
shape. Guard ORDER: uses guard first (established #1118), saveType second — the uses-
corrupt it.each (#1118's landed pin) deterministically rides the uses guard; no
reordering, no pin disturbance.

### 2.2 The S49-style fixture migration (evidence)

**The fixture contract discovered mid-pass:** `makeAction`'s top-level `...overrides`
spread REPLACES the entire merged `automation` object when an `automation` override is
passed (the S49-era comment on the 'uses custom saveType' test documents this:
"makeAction's automation override REPLACES the merged default, so the override carries
the declared uses face like every production row"). The FIRST scoped run of the family
returned **7 failed** — exactly the tests whose `automation` overrides lacked saveType
and previously rode the tail (the tail had been laundering the replace-semantics hole).
This is the fixture-ride the dispatch predicted; the S49 precedent's answer applied:
**overrides carry the declared face like production rows.**

Migrated (S49 shape, no parallel mechanism):
- `makeAction` defaults in BOTH test files: `saveType: 'WIS'` added next to `uses: 1`
  with the disk-shape comment (both disk rows AUTHOR WIS; the lane tails are gone).
- 7 override sites in beguilingDefensesHandler.test.js updated to carry
  `saveType: 'WIS'` (3× `pactMagicRecharge: false`, 3× `pactMagicRecharge: true`,
  1× `uses: 2`) — assertions inside those tests UNEDITED; their reads are
  byte-identical (the tail fabricated WIS; the fixture now declares WIS).
- The 'uses custom saveType' test's comment updated to the dual-face contract
  (S49 uses + #1160 saveType).
- save-results.test.js: ALL its `makeAction` calls are bare (no automation overrides) —
  the default migration sufficed; zero override edits (its first-run pass confirmed).

## 3. Face [S94b] — :155 hardcoded `saveType: 'WIS'` log stamp → LANDED (Class D, low)

The failure-branch 'roll' row ( psychic retaliation) stamped `saveType: 'WIS'`
hardcoded while the actual saveType flows from the row (the closure's) and the
description on the SAME row interpolated `${saveType}` (:158). Class D: same row class →
same claims. Fix: `saveType,` — the row-sourced value (:161, with the honesty comment).
Healthy WIS rows: the stamp is BYTE-IDENTICAL to the retired hardcode (both disk rows
author WIS). Non-WIS rows (corrupt-era or hand-authored): the stamp now matches the
row + the description instead of diverging. The lastAttack stamp (:129), the success
branch (:173), and both charm-handler branches (:225/:259) were already row-sourced —
no other face touched. Note: with the S94a entry guard, a non-WIS row reaching the
listener is only reachable via a healthy non-WIS authored row (e.g. 'CHA') — the pin
below locks the interpolation.

## 4. Face [S96] — reflexiveAntennaeSpec dead `corrosion` field → LANDED (Class E, 100%-sure bar)

### 4.1 The 100%-sure-bar verify-trace (production-dead CONFIRMED — BORN DEAD)

| Leg | Trace | Verdict |
|---|---|---|
| Sole producer | `reflexiveAntennaeSpec` :1859 is the ONLY construction site of the `corrosion` spec field (grep: zero other `corrosion:` spec constructions in src/) | sole producer |
| Consumers (working tree) | `grep 'spec\.corrosion\|\.corrosion\b'` across ALL of src/ → **ZERO reads**. The sole production consumer `resolveMonsterReflexiveAntennae` (:3122 specRead → :3142-3144 reads saveType/saveDc/dcSuccess only) writes the corrosion log row as HARDCODED advisory text (:3157-3159). monsterSpellReflection.js:122 is a comment. The ma1407 test reads saveDc/saveType/dcSuccess/damageExpression only | zero consumers |
| Consumers (git history) | `git log --all -S 'spec.corrosion' -- src/` → **EMPTY** — no revision ever contained the string; no consumer ever read the field | never consumed |
| Birth | `git log -S 'corrosion: auto.saveEffect'` → **630d1f292** (2026-09-27, "fix(MA-1407): Rust Monster / Reflexive Antennae: FAIL(b) zero-affordance defender reaction") — the birth commit of reflexiveAntennaeSpec itself; the SAME commit's resolver already wrote the hardcoded advisory corrosion text (the birth diff shows both legs). The only other 'corrosion' commit in the file's history is 1f04ce44d (MA-1354 Mind Corrosion — a DIFFERENT reaction lane with its own corrosionTarget/corrosionDamage log fields, unrelated to this spec field) | **BORN DEAD** — not died-of-producers |

Bar PASSED (zero consumers at every leg + born-dead git trace) → **DELETE** + honest pin
handling: the field removed from the spec return; the row's `saveEffect` stays on disk as
GM-advisory data (no data edit — public/data untouched); NO pin ever blessed the field
(zero delete-to-pass surface).

### 4.2 Landing

`:1859` → `return { spec: { saveDc, saveType: auto.saveType, dcSuccess: auto.dcSuccess } };`
with the 100%-bar trace comment (born 630d1f292; `git log --all -S 'spec.corrosion'`
empty; the resolver's corrosion log row is hardcoded advisory text). The function's
header comment ("the corrosion ladder stays advisory") remains accurate — it describes
the RESOLVER's log copy, not the spec field.

## 5. Pins — the full accounting (add / byte-identity / fixture migration)

**ADDED: 6 strongest-form pins (zero deleted-to-pass):**
- S94a (2024 lane): it.each ×3 corrupt faces (`undefined` / `null` / `''`) — exact
  refusal popup toEqual + console.error 'never fabricate' + `findLastAttack` NOT called
  (validate-first) + zero writes (setRuntimeValue/applyHealingToTarget/createSaveListener
  not called) + the `beguiling_defenses_refused`/`saveType_missing` refusal row as the
  ONLY addEntry call. Mutant: restore either lane tail → the faces proceed and fabricate
  WIS → every assertion reddens.
- S94a (5e lane, B2-9 describe): the LANE-SHARED proof — a corrupt row refuses before
  any write on the charm-reflection lane too (the guard sits in handle(), before the
  ruleset dispatch).
- S94b (save-results): one it, two faces — the healthy WIS failure 'roll' row stamps
  `saveType: 'WIS'` (byte-identity control) + a non-WIS 'CHA' row stamps `saveType: 'CHA'`
  + the description interpolates 'failed CHA save' (the hardcode mutant reddens the CHA
  assertions).
- S96 (ma1407 disk-lock): `expect(spec).not.toHaveProperty('corrosion')` added INSIDE
  the existing disk-lock `it` (the file's 6-test trim discipline holds — #1158's S89
  pins did the same). Mutant: re-add the field → the assertion reddens.

**BYTE-IDENTITY CONTROLS (all green, unedited assertions):**
- #1158's landed pins run as controls: the S92 typeWord pins (typed popup :497-era +
  typed log 'Piercing' + the typeless it.each ×2 + the typeless popup) — untouched,
  green (the beguiling family run). The S89 ma1407 refuse-leg pins (dc/saveType/
  dcSuccess reasons) — untouched, green (the MCH family run).
- The typed/healthy faces are unchanged end-to-end: every healthy read (WIS popup,
  WIS log claims, the save-results WIS stamps, the ma1407 healthy spec read DC 11/DEX/
  none) is byte-identical — the fixture migration keeps the healthy reads identical
  (the tail's fabricated WIS === the fixture's declared WIS).
- #1152/#1158's MCH pins (grapple/mind-corrosion/hellish-rebuke) — the 70-file family
  run, all green.

**FIXTURE MIGRATION (the S49 no-legacy shape):** `makeAction` defaults (both files) +
7 override sites carry `saveType: 'WIS'` like production rows; the guard becomes the
honest face (§2.2 — including the replace-semantics evidence from the first-run 7
failures).

## 6. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1a | Beguiling family — FIRST attempt (pre-override-migration; the 7 failures are the fixture-ride evidence, §2.2) | 2 | 51 | **7** |
| 1b | Beguiling family — FINAL (both files, post-migration) | 2 | 51 | 0 |
| 2 | MCH full co-located family (`MonsterCardHelpers` pattern — the #1158 file control; run twice on identical bytes, same result) | 70 | 386 | 0 |
| 3 | Canary: earlyReturns-generic.test.js (run twice, both green) | 1 | 5 | 0 |
| 4a | Controls FIRST attempt (#1158's run-4 trio) | 3 | 102 | 0 |
| 4b | Controls FINAL (+ featureCategories2024 — the 4th file mentioning Beguiling Defenses) | 4 | 123 | 0 |
| | **TOTAL (final runs)** | **77** | **565** | **0** |

Test-count deltas: beguiling family 46 → 51 (+5 = S94a ×4 + S94b ×1); MCH 386 → 386
(S96's pin is an expectation inside the existing disk-lock `it` — the trim discipline);
controls 102 → 102 (+21 from featureCategories2024 in run 4b — a pre-existing file,
not this pass's).

**Lint:** `npm run lint` (full, --max-warnings 0) — **CLEAN (zero warnings)**. No
foreign transients observed (#1157/#1159's in-flight lanes produced nothing in the
warning set).

## 7. Follow-ons triaged per the Defect Class Charter

| Discovery | Triage |
|---|---|
| beguilingDefensesHandler.js:338 `attackResult.totalDamage \|\| 0` — a `|| 0` fallback on a producer face (the heal half-damage derives from it). NOT flagged by #1158's file census; the attack-record producer (findLastAttack/damageRollback) trace was not run this pass (out-of-face). A missing totalDamage face would flow 0 → no heal, save prompt still armed. | **Class A census-first candidate** (producer trace of the totalDamage face owed before any guard; divergent/pinned → owner) |
| monsterSpellReflection.js:131 `spellReflectionSpec` — the SAME tail shape as S89/S94a on the spell-reflection lane: `saveType: auto.saveType \|\| 'DEX'` + `damageType: auto.damageType \|\| 'Force'` + `dcSuccess: auto.dcSuccess \|\| 'none'`. Its header comment says dcSuccess is authored "none" (MA-1488) — the S89 design-note valve shape (census the rows first). NOT adjudicated anywhere; out of this fence. | **Class C census-first candidate** (census the rows reaching spellReflectionSpec; the S89 valve applies) |
| Same-family tails in OTHER handler lanes (surfaced while grepping saveType-guard precedents — none guarded, all ride tails): spellThiefHandler.js:172/:246 `auto.saveType \|\| 'INT'` (its test PINS the INT default — "missing automation.saveType defaulting to INT" → fabrication-blessing pin → pinned-contract exclusion candidate); executeActionManeuvers.js:1079/:1252 `auto.reactionSaveType \|\| 'WIS'` (design note: the builder info row never carries saveType → possibly authored-intentional); openHandTechniqueHandler.js:61/:249/:278/:283 `saveType \|\| 'STR'`/`ability: saveType \|\| 'STR'`. Each lane needs its own census + pin check. | **Class C census-first candidates** (per-lane census; pinned-intentional/divergent → owner short-list) |
| beguilingDefensesHandler.js:337 `\|\| 'Attacker'` — PINNED-intentional display fallback (test title documents it). Excluded by dispatch; untouched. | **Informational — no dispatch** (unchanged from #1158's filing) |

## 8. Bottom line

- **Faces landed: 3/3.** [S94a] both `auto.saveType || 'WIS'` lane tails RETIRED behind
  a validate-first handle()-ENTRY guard (the S49 face-[b] placement canon; reason
  `saveType_missing`; console.error + refusal row + popup, zero writes, before the
  combat read; both ruleset lanes share it) — census confirmed corrupt-only (both disk
  rows author WIS); the makeAction fixture migration is owed-and-landed per the S49
  precedent, including the 7 override sites that rode the tail through the fixture's
  replace-semantics (first-run evidence: 7 failures → migrated → green). [S94b] the
  failure-branch 'roll' row's hardcoded `saveType: 'WIS'` stamp now rides the
  row-sourced value (Class D — same row class → same claims; healthy WIS faces
  byte-identical). [S96] the dead `corrosion` spec field DELETED at the 100%-sure bar —
  BORN dead at 630d1f292 (MA-1407 birth commit; the same commit's resolver already
  wrote hardcoded advisory text) and consumed by NO revision (`git log --all -S
  'spec.corrosion'` empty; zero working-tree reads; the row's saveEffect stays on disk
  as GM-advisory data).
- **Pins: 6 added (S94a ×4 + S94b ×1 + S96 ×1), ZERO flipped, zero deleted-to-pass.**
  #1158's landed pins (S92 typeWord + S89 refuse legs + ma1407 disk-lock) + #1152's MCH
  pins ran as byte-identity controls — all green. The fixture migration keeps every
  healthy read byte-identical.
- **Exclusions honored:** `|| 'Attacker'` (pinned) untouched; imprisonmentHandler.js /
  ConditionEffectBadges.jsx (owner item 23) untouched — git-diff-verified; no fence
  crossed (#1157/#1159 in-flight lanes, spells.json, attack-lane files, combat/steps,
  classes.json, automations-manifest, spellCalc, #1156 set — all untouched); campaign
  data untouched; zero data edits; git untouched (read-only inspection only).
- **RAW: 6 scoped runs (5 final + the 7-failure first attempt recorded as migration
  evidence) — final: 77 files / 565 tests / 0 failed · lint clean (zero warnings, zero
  foreign transients) · canary green · MCH family 70/386 matches #1158 exactly.**
- **Follow-ons filed (§7):** the `totalDamage || 0` census-first candidate · the
  spellReflectionSpec tail family (Class C census-first) · the three other handler-lane
  saveType tail families (Class C census-first; spellThief's INT-default pin flagged as
  a pinned-contract exclusion candidate) · the 'Attacker' fallback (informational,
  unchanged).
