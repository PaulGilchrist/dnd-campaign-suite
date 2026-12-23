# fixpass #1199 — S169: stale comment + fixture cluster (Class D comment/fixture-only)

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md` S169
(the #1187 + #1186 + #1188 + #1190 follow-on bundle — Class D: five faces collected from
today's landings; COMMENT/FIXTURE-ONLY, zero behavior change; any code-face drift → report,
don't fix). Predecessor records read at current bytes: `fixpass-1186-spell-prep-recharge-tails.md`
(follow-on #2 — the wildCompanion header-comment face), `fixpass-1188-resistance-end-state.md`
(follow-ons #1/#2 — the damageReductionHandler attribution + the resistance fixture faces),
`fixpass-1190-infernal-wound-sibling-tails.md` (follow-on #3 — the stale consumer-lane cite),
`fixpass-1194-optiondetails-trace.md` (face 1's disposition).

## 0. Fences honored

TOUCHED (exactly 4 source files, comment/fixture lines only, + this record):
`src/services/automation/handlers/combat/damageReductionHandler.js` ·
`src/hooks/combat/useSpellMetamagicFlow/useTwoStageHandlers.resistance.test.js` ·
`src/services/rules/spells/spellPreparationService.wildCompanion.test.js` ·
`src/components/encounter/MonsterCardHelpers.infernal-wound.test.js`.

NOT touched: the IN-FLIGHT lanes — `auraOfVitalityHandler.js` + `clearExpirationEffects.js`
(#1196) and `powerWordStunHandler.js` (#1198) — dirty in git, never read-modified;
`public/data/**` READ-ONLY census (spells.json ×2, 2024/spells.json ×2); `public/campaigns/**`
(zero campaign I/O — comment/fixture lane); the queue file `test-maintain-bugs.md` (orchestrator's);
signatureSpellsHandler.js/.test.js (face 1 verified consumed — zero edits); git read-only
(status/diff/log inspection only); the full suite NOT run (orchestrator owns the checkpoint sweep).

Discipline note: `MonsterCardHelpers.infernal-wound.test.js` was dirty at entry with #1190's
landed (uncommitted) edits — read at CURRENT bytes, NOT attributed, NOT reverted (same discipline
as #1190 §0 re: #1184's diff). The other three target files were clean at entry.

## 1. PER-FACE VERDICTS (5 faces — verify-first at current bytes, content-grep never memory)

### Face 1 — signatureSpellsHandler.js:26-28 + signatureSpellsHandler.test.js:93-96 → **CONSUMED-ALREADY-GONE**

The "casting_time-silent Aura of Vitality" description no longer exists at current bytes —
#1194 deleted it along with the optionDetails builders (the dispatch's anticipated outcome):

- `signatureSpellsHandler.js` current bytes :24-30 = #1194's RETIREMENT comment ("Class E #1194:
  the optionDetails builder (with #1183's casting_time guard — its disk target, the 2024 Aura of
  Vitality row, was stamped by #1187) is RETIRED — proven zero consumers…"). This states CURRENT
  TRUTH — the inverse of the stale claim (the row was STAMPED, not silent).
- Disk confirmation (read-only): `public/data/2024/spells.json:840` — the aura-of-vitality row
  (:827) carries `casting_time: "Action"` (the #1187 authoring, 2024 PHB p.244).
- `signatureSpellsHandler.test.js` current bytes :93-96 = the "no level 3 spells available"
  mock (`Magic Missile` lv1 / `Levitate` lv2) — no Aura of Vitality, no casting_time-silent
  prose. #1194's record (:146-159) confirms the flip test "should omit casting_time loudly when
  spell data lacks it…" (old :193-229, Minimal Spell fixture) was DELETED with the guard.
- Folder-wide grep (`casting_time|Aura of Vitality` over `handlers/class-wizard/`): the only
  signatureSpells mentions are the retirement comment (:24-25) + unrelated healthy fixtures.

ZERO edits — reported consumed.

### Face 2 — wildCompanion header-comment imprecision → **ALIGNED**

#1186 follow-on #2: `spellPreparationService.wildCompanion.test.js:124` claimed "Entry as the
live builder assembles it: feature name + automation verbatim" — provably imprecise: the live
builder's collected entry is WIDER than the fixture. Verified at current bytes: the fixture
`wcEntry()` = `{ name: wcFeature.name, ...WC_AUTO }` (RAW disk automation: type/spell/action/
casting_time/resourceCost — drift-throw-pinned at :59-66), while `automationInfoBuilder/spell.js`
free_spell (:10-45) emits uses/uses_expression/usesMax/recharge:''/description/duration/
concentration/noConcentration/freeCasts/perSpellTracking/hasAutomation on top.

Edit (comment only; fixture bytes UNCHANGED — #1186 §5: the pins remain behaviorally
authoritative, the diff is gate-invisible for this row):

```
- // Entry as the live builder assembles it: feature name + automation verbatim.
+ // RAW disk-row shape: feature name + automation verbatim (drift-throw-pinned
+ // above). NOT the live builder's collected entry — spell.js's free_spell tail
+ // emits a wider object (uses/uses_expression/usesMax/recharge:''/duration etc.
+ // — #1186) — but the diff is gate-invisible for this row (#1186 §5), so these
+ // pins stay behaviorally authoritative on the RAW shape.
```

### Face 3 — damageReductionHandler.js:165 stale attribution → **ALIGNED**

#1188 follow-on #1: the `damage_taken_of_chosen_resistance_type` matcher-case comment attributed
the trigger to "Resistance cantrip (public/data/spells.json + 2024/spells.json)" — stale for the
5e file since #56 (`b2fd2e1da`, owner ruling — data-micros wave-85) migrated the 5e row to
`resistance_save_bonus` with NO trigger, pinned at `spellCastService.noformula-utility.test.js:521-533`.

Disk census at current bytes (read-only): 5e `spells.json:8739-8742` — `automation: { type:
'resistance_save_bonus', casting_time: '1 action' }`, NO trigger, no damageTypes; 2024
`2024/spells.json:11054-11072` — the damage_reduction automation KEEPS the trigger (the #1188
HALF 2 keep-with-evidence verdict).

Edit (comment only — the set membership, matcher case, and B2-2 fail-open closure are all
correct and untouched):

```
-        // Resistance cantrip (public/data/spells.json + 2024/spells.json) — the
+        // Resistance cantrip (public/data/2024/spells.json only — the 5e row
+        // migrated to resistance_save_bonus with NO trigger in #56) — the
```

### Face 4 — useTwoStageHandlers.resistance.test.js:70-86 pre-#1176 fixture shape → **ALIGNED**

#1188 follow-on #2: the lane-owner fixture mirrored the PRE-#1176 2024 row shape
(`damageTypes: []`). #1176 S59[b] authored the book-true 11-type menu onto the 2024 disk row;
no-legacy hygiene: fixtures stop mirroring removed shapes. The dispatch superseded #1188's
"no migration is owed" with the migration instruction (inert — the lane never reads the field).

Test intent read BEFORE the edit (what the tests prove): run2#1733 target normalization (the
with-target/no-target faces), the free-cast lane's zero payment, the B4-6c cast-event stamp, and
the B1-3 5e save_bonus lane. Load-bearing fixture bytes: top-level `casting_time: '1 action'`
(the cast-row pins assert `castingTime: '1 action'` at :152/:191/:336 via `pending.castingTime`)
— UNCHANGED. The apply-payload pin (:158-164) uses the HOOK's inline automation object
(`resistanceAutomation`, :115-122 — the hook synthesizes it at `useTwoStageHandlers.js:162` with
its own hardcoded `damageTypes: []`); the fixture's `automation.damageTypes` enters NO assertion
— the migration is inert (zero pin flips).

Edits (fixture + its describing comment; disk bytes copied exactly — same 11 types, same order,
`2024/spells.json:11057-11069`, matching the #1188 HALF 1 `RESISTANCE_DAMAGE_TYPES` idiom at
`useSpellMetamagicFlow.gate-two-stage.test.js:266-269`):

```
-// Mirrors public/data/spells.json resistance (lv0 Abjuration, 1 action, Touch,
-// concentration, "Up to 1 minute").
+// The automation mirrors the 2024 disk row (public/data/2024/spells.json —
+// the authored 11-type damageTypes menu, #1176 S59[b]; the 5e row migrated to
+// resistance_save_bonus in #56, no damage_reduction block). Data-fidelity
+// only: the lane never reads spell.automation.damageTypes (the hook
+// synthesizes its own apply automation — pinned below).
```

```
-    damageTypes: [],
+    damageTypes: [
+      'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning',
+      'Necrotic', 'Piercing', 'Poison', 'Radiant', 'Slashing', 'Thunder',
+    ],
```

Comment-scope note (deliberate): the mirror claim is scoped to the AUTOMATION block — the only
file carrying a damage_reduction Resistance automation is `2024/spells.json` (the 5e row's block
was retired by #56), while the fixture's top-level `casting_time: '1 action'` / `duration:
'Up to 1 minute'` are the rig's pinned cast-row bytes (they match the 5e row's top level; the
2024 row's top level is 'Action' / 'Concentration, up to 1 minute'). Changing them would flip
the cast-row pins — a pin flip, not fixture hygiene. The file header's 5e data-authority cite
(:14-16) stays true for the B1-3 save_bonus lane and was left untouched (outside the named
face; not false).

### Face 5 — #1190's stale consumer-lane cite → **ALIGNED** (both cites in the one sentence)

#1190 follow-on #3: the `MonsterCardHelpers.infernal-wound.test.js` header cited
`infernalWoundService.test.js:75` as failed-save-gate coverage — current bytes :75 is the
logService mock's closing brace (mock :69-76; the dice-roller mock #1190 meant is :78-85). Mock
plumbing, not coverage.

The REAL service-side failed-save coverage: the `grantInfernalWound` describe at :139-198 (the
grant + already-wounded refusal the failed-save seam performs — #1190 §1's consumer census:
saveProcessing.js:429 / useLoggedDiceRollEventHandlers.js:585 / handleNpcSaveDamage.js:333 →
`grantInfernalWound`; the file's own header :2-4 "sole-real-body owner"). The save-reroll CANCEL
seam (:333-395, `cancelInfernalWoundAfterSaveSuccess`) is the success face of a LATER reroll —
a different seam, not the failed-save gate.

Same-sentence verify-first bonus (NOT named by #1190; independently verified — the file is
clean/committed, so its staleness predates today's passes): `saveProcessing.infernal-wound.test.js:120`
is stale too — current :120 is the `context,` argument inside the `resolveSave` rig helper
(:114-126); the actual gate tests are :139 (failed face: FULL unhalved damage + wound te) and
:166 (successful face: ZERO wound/clock/grant — "save gates only the wound"). Leaving a
known-false cite beside the fixed one would not state current truth, so both were aligned in
the one comment sentence (comment lines only, in the named file):

```
-// .test.js:120 and infernalWoundService.test.js:75 — no timers in this lane.
+// .test.js:139/:166 (the failed + successful routing faces) and
+// infernalWoundService.test.js:139-198 (the grant + already-wounded refusal
+// the failed face performs) — no timers in this lane.
```

(#1190's parser-lane cites — MCH :369-406, monsters.json :9081-9084/:38007, MonsterCardModal
:1704/:2332 — were verified by #1190 §3.6 at current bytes and left untouched.)

## 2. Exact changes (4 files, all comment/fixture lines — zero executable-code change)

| File | Lines | Change |
|---|---|---|
| `damageReductionHandler.js` | :165 → :165-166 | trigger attribution → 2024-only (5e row migrated to resistance_save_bonus, NO trigger, #56) |
| `useTwoStageHandlers.resistance.test.js` | :68-69 → :68-72 | fixture comment: mirror cite → 2024 disk row + data-fidelity/inert note |
| `useTwoStageHandlers.resistance.test.js` | :82 → :85-88 | fixture `damageTypes: []` → the authored 11-type disk menu (byte-exact, disk order) |
| `spellPreparationService.wildCompanion.test.js` | :124 → :124-128 | header comment: "live builder assembles it" → RAW disk-row shape + builder-wide diff is gate-invisible (#1186 §5) |
| `MonsterCardHelpers.infernal-wound.test.js` | :10 → :10-12 | consumer cites: saveProcessing :120→:139/:166 + infernalWoundService :75→:139-198 |

Face 1 (signatureSpellsHandler.js/.test.js): ZERO edits — consumed by #1194 (§1 face 1).

## 3. RAW vitest numbers (scoped ONLY — orchestrator owns the checkpoint sweep)

Combined run (all 9 files in one pass): **`Test Files 9 passed (9) · Tests 166 passed (166)`**
(1.01s, vitest 5.1.2). Per-file:

| File | Tests | Failed | Note |
|---|---|---|---|
| useTwoStageHandlers.resistance.test.js | 8 | 0 | the migrated fixture — zero drift, zero pin flips |
| spellPreparationService.wildCompanion.test.js | 4 | 0 | comment-only — zero drift |
| MonsterCardHelpers.infernal-wound.test.js | 12 | 0 | cite-only — zero drift (count matches #1190 §6) |
| damageReductionHandler.test.js | 12 | 0 | handler-family control |
| damageReductionHandler.normal.test.js | 43 | 0 | covers the edited matcher case (:387-388 chosen-resistance pins) |
| damageReductionHandler.redirect.test.js | 37 | 0 | handler-family control |
| damageReductionHandler.missile-throw.test.js | 21 | 0 | handler-family control |
| damageReductionHandler.slow-fall.test.js | 14 | 0 | handler-family control |
| damageReductionHandler.zero-on-success.test.js | 15 | 0 | handler-family control |
| **TOTAL** | **9 files / 166 tests** | **0** | |

- **Lint:** `npx eslint <the 4 touched files> --max-warnings 0` → **exit 0, zero warnings, zero
  errors.**
- Mutant sensitivity (reasoned): the face-4 fixture byte is read by NO assertion (the hook
  synthesizes its own apply automation — the migration cannot redden or de-redden a pin; the
  8/8 green proves inertness). Faces 2/3/5 are comments — untestable by construction; the suite
  run proves zero behavior drift across the family.
- No timers touched (the no-timers guard is unaffected — zero timer-line edits), no campaign
  data, no server routes, `public/data/**` read-only.

## 4. Follow-ons (report, don't touch)

1. **[Informational — re-confirms #1188 follow-on #3, NOT newly filed] `useTwoStageHandlers.js:162`**
   hardcodes `damageTypes: []` in the synthesized apply automation (the handler reads the
   `chosenDamageType` arg — #1176-recorded; #1188 recorded it as a data-fidelity observation).
   CODE face — this dispatch's rule: report, don't fix. The face-4 migration does NOT change it:
   the fixture now mirrors DISK (11 types) while the hook's inline synthesis stays `[]` — the
   two were never required to agree (the hook's shape is pinned exactly-as-constructed by
   `resistanceAutomation` + its own comment). No new defect derives; the #1176/#1188 record
   stands.
2. **[Informational] #1194's out-of-scope observation re-confirmed** (`fixpass-1194-...md` :187-190:
   signatureSpellsHandler still offers ALL level-3 spells regardless of class — a semantics
   question, not this lane). No action.
3. **[Queue state — orchestrator's file, NOT touched per fence] S169 is DONE**: all five faces
   dispositioned at current bytes — 4 aligned (faces 2/3/4/5), 1 consumed-already-gone (face 1,
   by #1194). Zero behavior change; RAW 9 files / 166 tests / 0 failed; lint clean.

## 5. Bottom line

**S169 LANDED: the five-face comment/fixture cluster is fully dispositioned.** Face 1 was already
consumed by #1194's builder deletion (the surviving retirement comment states current truth — the
2024 Aura of Vitality row carries `casting_time: "Action"` per #1187, disk-verified). Faces 2/3/4/5
aligned at current bytes: the wildCompanion fixture comment now says RAW-disk-row (not "the live
builder assembles it", #1186 §5); the damageReductionHandler attribution is 2024-only (the 5e row
migrated to resistance_save_bonus with NO trigger in #56); the resistance lane fixture carries the
authored 11-type disk menu (#1176 S59[b] — inert byte, zero pin flips, cast-row pins preserved);
and the infernal-wound header's two stale consumer cites now point at the real coverage
(saveProcessing :139/:166 + infernalWoundService :139-198). RAW: 9 files / 166 tests / 0 failed
(scoped) · lint exit 0 · in-flight lanes (#1196/#1198) untouched · public/data read-only ·
campaign data untouched · git read-only · full suite NOT run (orchestrator owns the checkpoint
sweep).
