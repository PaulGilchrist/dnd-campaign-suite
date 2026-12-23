# Fixpass #1210 — confirm-payloads Resistance fixture migration (S185)

**Executor:** LOCAL subagent, fixpass #1210. **Date:** 2026-12-23.
**Authority:** queue line S185 (.opencode/plans/test-maintain-bugs.md) — bounded TEST-ONLY fixture fix; production healthy (#1188's landed gate + #1176's disk menu). LEAF EXECUTOR (no subagents, git read-only, scoped vitest only).
**Queue line:** "S185 — confirm-payloads Resistance fixture migration [#1206 F1 — cross-lane regression from #1188] … migrate the fixture disk-true [the authored 11-type menu — the #1199 face-4 pattern] + census other tests rendering 2024 Resistance without the menu … LIVE red pin — the tree must be green at the checkpoint."
**Fence honored:** edited EXACTLY 1 file — `src/hooks/combat/useSpellMetamagicFlow/confirm-payloads.test.js` — + this record. ZERO source edits (the census found NO production gap → the fence's STOP-and-report branch never triggered). In-flight lanes untouched: imprisonment lane + automationInfoBuilder/save.js (#1208), MonsterCardHelpers.js (#1209). public/data read-only.

---

## Reproduction

`npx vitest run src/hooks/combat/useSpellMetamagicFlow/confirm-payloads.test.js` (pre-fix, current bytes):

- **1 failed | 33 passed (34)** — the single failure is `Resistance lv0: target→type two-stage applies per target, shows no popup`.
- Assertion: `confirm-payloads.test.js:330` — `expected null to be 'target'` (`result.current.resistanceStage`).
- stderr (the loud refusal, verbatim): `[spellGates] Resistance: refusing the cast — the spell row's automation carries no usable damageTypes; corrupt row, zero writes (never fabricate the chooser menu):` followed by the synthetic row `{ name: 'Resistance', level: 0, casting_time: '1 Action', range: 'Touch' }` — **no automation**.

Mechanism confirmed exactly as #1206's record §7 F1 documented — cross-lane regression from #1188, pre-existing in-flight, NOT #1206's (this file reads NO disk: `renderWithSpell` builds a SYNTHETIC spell).

## The mechanism (verify-first at current bytes)

- `spellGates.js:835 gateResistance` — `is2024` from the caster's `rules` field (:839); the 2024 branch (:844-846) runs `resolveGateChooserDamageTypes(spell)` **BEFORE** the `getCsAndTargets` target face and refuses via `refuseMissingGateChooserDamageTypes(…, 'Resistance')` when the menu is missing (:779-796 — console.error + W13=A refusal row + popup, zero writes, no-fallthrough).
- `resolveGateChooserDamageTypes` (:763-767) — requires `spell?.automation?.damageTypes` to be a non-empty array of non-blank strings; null otherwise.
- The fixture (:328 pre-fix) rendered `renderWithSpell('Resistance', 0, {}, { rules: '2024' })` — overrides `{}` → the synthetic spell carries NO automation → validate-first refuses → no pending → `resistanceStage` stays null. The 5e branch reads no menu (B1-3), which is why every other Resistance test in the suite is unaffected.
- Disk authority: `public/data/2024/spells.json` Resistance row authors `automation.damageTypes` = the 11 book types (PHB'24 p.312 — #1176 S59[b]: Acid, Bludgeoning, Cold, Fire, Lightning, Necrotic, Piercing, Poison, Radiant, Slashing, Thunder). Production is healthy — real casts read the disk row; only the synthetic fixture was stale.

## The migration (confirm-payloads.test.js — the one stale fixture)

Template read first: `useTwoStageHandlers.resistance.test.js:73-92` (the lane owner's already-migrated fixture — the full disk mirror) and the #1188 gate-lane idiom `useSpellMetamagicFlow.gate-two-stage.test.js:266-269` (`RESISTANCE_DAMAGE_TYPES` constant + `spellExtras: { automation: { damageTypes: … } }`). The menu BYTES are the #1199 face-4 byte sequence, verified against the disk row with a JSON read of `public/data/2024/spells.json` (same 11 types, same order).

Edit (the file's breadth/minimal convention: every other row carries a minimal synthetic spell; the gate's ONLY 2024 consumption is `automation.damageTypes` — the extra disk automation keys enter no assertion in this file, so the minimal menu block is the disk-true migration for THIS lane):

1. New `RESISTANCE_DAMAGE_TYPES` constant (11 disk types, byte-identical to the gate-two-stage idiom) + a comment citing S116/#1188 + the disk row + PHB'24 p.312.
2. `renderWithSpell('Resistance', 0, { automation: { damageTypes: RESISTANCE_DAMAGE_TYPES } }, { rules: '2024' })` — the spell-overrides slot threads the authored menu onto the synthetic row.
3. **One strengthening assertion** (strongest form): `expect(result.current.pendingResistance.damageTypes).toEqual(RESISTANCE_DAMAGE_TYPES)` right after the stage-'target' pin — proves the gate didn't merely pass validation but THREADS the disk menu into the pending (the pending's damageTypes IS the production chooser menu — `TargetSpellPopups` renders it; `index.js:165` exposes `pendingResistance`).

Pre-flight verified: the gate's post-validation step `getCsAndTargets` resolves through the file's existing `combatData` mock (`spellGateHelpers.js:1,10-12` → mocked `getCombatSummary` → 3 goblin targets) — the file's 33 other gated lanes already prove that wiring.

Test intent preserved: the confirm-payload shape for a HEALTHY Resistance cast — post-migration the gate validates and `resistanceStage` resolves target → type → apply → null exactly as before #1188.

## The sibling census (every synthetic Resistance render found — grep `'Resistance'` across all test files + a `gateResistance` reference grep; zero other gate references in tests)

| File · lines | Class | Verdict |
|---|---|---|
| `useSpellMetamagicFlow/confirm-payloads.test.js:328` | gate render, rules '2024', no automation | **STALE → FIXED** (this pass) |
| `useSpellMetamagicFlow.gate.test.js:426` | gate render, 2024, `DISK_DAMAGE_TYPES` | clean (#1188-migrated) |
| `useSpellMetamagicFlow.gate.test.js:438` | gate render, 2024, `['Fire','Cold']` row-read proof | clean (#1188-migrated) |
| `useSpellMetamagicFlow.gate.test.js:446` | gate render, 2024, NO face | **INTENTIONAL REFUSAL** — #1188's S116 B5-13 pin (refuses unpaid + `resistance_refused`/`damage_types_missing` W13=A row). Control — left as-is. |
| `useSpellMetamagicFlow.gate.test.js:455` | gate render, rules ABSENT → 5e | clean (save_bonus lane reads no menu — B1-3/#56) |
| `useSpellMetamagicFlow.gate.test.js:461` | gate render, explicit 5e | clean (same) |
| `useSpellMetamagicFlow.gate-two-stage.test.js:303-323` | gate render, 2024, `spellExtras` menu | clean (#1188-migrated) |
| `useSpellMetamagicFlow.gate-two-stage.test.js:393` | gate render, 2024, menu | clean (#1188-migrated) |
| `useSpellMetamagicFlow.gate-two-stage.test.js:412` | gate render, no rules → 5e | clean |
| `useSpellMetamagicFlow/useTwoStageHandlers.resistance.test.js` | lane-owner rig (`getPending` direct — NO gate access) | clean — fixture already migrated on the tree (#1199 face-4; the template for this pass) |
| `useSpellMetamagicFlow.handler-guards.test.js:271-288` | rigs `pendingResistance`/`resistanceStage` directly — NO gate access | clean |
| `char-spells/CharSpells.Popups.targetSelection.test.jsx:407-414,593-610` | UI presentation — `pendingResistance` rigged directly, never through `gateMetamagic` | clean |
| `spellGates.host-audit.test.js:279,357` | dynamic gate probe — `playerStats` carries NO `rules` field (verified at current bytes) → 5e branch → no menu required | clean (control run green, zero edits — #1188 census confirmed) |
| `resistanceHandler.test.js` · `handlePlainDamage.resistanceReArm.test.js` · `handlePlainDamage.secondaryDamage.test.js` · `useLoggedDiceRollDamage.resistance.test.js` | handler unit / damage-pipeline ability-use logging — no gate render | clean |
| `concentrationService.test.js` · `cleanupConcentrationEffects.test.js` · `useInitiativeEffects.concentrationClearing.test.js` · `concentrationBackstopDrainMatrix.test.js` | concentration/duration lanes — name match only | clean |
| `spellCastService.noformula-utility.test.js` · `execution/earlyReturns-noDamage-healing.test.js` · `spellCastService.featureTriggers.test.js` | disk-row authority / execute lane — reads the REAL disk rows (incl. the #56 disk-token pins :521-533) | clean |
| `SavePromptModal.resistance.test.jsx` · `LogHpChange.test.jsx` | UI (concentration spell name / badge) | clean |
| `raceBuffService.test.js:146` | 'Resistance' is a race TRAIT name, not the spell | clean |
| `targetEffectDefinitions.test.js:128` | effect-registry label | clean |

**Census result: exactly ONE stale fixture (confirm-payloads.test.js) — fixed. Zero other stale 2024 gate renders; zero production gaps (no source edit needed).**

## Pins (strongest form; none deleted)

- The migrated test proves the FULL healthy lane: gate validates the authored menu → `pendingResistance.damageTypes` equals the 11-type disk menu (NEW — menu threading) → `resistanceStage` 'target' → target select → 'type' → type select 'Fire' → `applyResistanceEffect` exactly once → no popup (by design) → stage null. All pre-#1188 assertions retained.
- The refusal coverage is UNTOUCHED: `useSpellMetamagicFlow.gate.test.js:445-452` (#1188's B5-13 pin — 2024 row lacking the face refuses unpaid with the W13=A refusal row) remains as the control face. No test deleted; no assertion weakened.
- Fixture menu bytes verified disk-true (JSON read of `public/data/2024/spells.json` — same 11 types, same order) and byte-identical to the landed `RESISTANCE_DAMAGE_TYPES` idiom (`gate-two-stage.test.js:266-269`).
- No-legacy law honored: the fixture moves WITH the gate change (one canonical shape — the disk menu; no dual-read/compat branch added).

## RAW vitest numbers (scoped only — full suite NOT run; orchestrator owns the checkpoint sweep)

| Check | Command | Result |
|---|---|---|
| Reproduction (pre-fix) | `npx vitest run src/hooks/combat/useSpellMetamagicFlow/confirm-payloads.test.js` | **1 failed \| 33 passed (34)** — :330 `expected null to be 'target'` + the loud refusal stderr |
| Touched file (post-fix) | same | **1 file passed · 34 tests passed · 0 failed** (794ms, vitest 5.1.2) — refusal stderr GONE |
| Lint (touched file) | `npx eslint src/hooks/combat/useSpellMetamagicFlow/confirm-payloads.test.js --max-warnings 0` | **exit 0, zero warnings** |
| Controls (#1188 lanes + lane owner + guards) | `npx vitest run useSpellMetamagicFlow.gate.test.js useSpellMetamagicFlow.gate-two-stage.test.js spellGates.host-audit.test.js useTwoStageHandlers.resistance.test.js useSpellMetamagicFlow.handler-guards.test.js` | **5 files passed · 48 tests passed · 0 failed** (942ms) |

Files changed (exactly 1 + record — all in-fence):
- `src/hooks/combat/useSpellMetamagicFlow/confirm-payloads.test.js` (fixture migration + 1 strengthening assertion)
- `.opencode/plans/fixpass-1210-confirm-payloads-fixture.md` (this record)

## Follow-ons (report, don't touch)

1. **[Informational — stands from #1188 follow-on #3] `useTwoStageHandlers.js:162`** — the live 2024 lane synthesizes its own apply automation with hardcoded `damageTypes: []` (the handler reads the `chosenDamageType` arg — #1176-recorded). Data-fidelity observation only; source file, OUT OF FENCE, untouched.
2. **[Informational — stands from #1188 follow-on #1] `damageReductionHandler.js:165`** — comment attributes the trigger to both spells.json files (stale for 5e since #56). Comment-only, OUT OF FENCE, untouched.
3. **No owner short-list items** — the fix is a bounded fixture migration under an existing ruling (#1188's landed gate + the no-legacy law's fixture-moves-with-data mandate); the census found no production gap, no semantics fork, no new law.

## Summary of outcome

S185 CLEARED: the cross-lane red pin from #1188's validate-first gate is fixed disk-true (the synthetic 2024 Resistance fixture now carries the authored 11-type menu — the #1199 face-4 bytes, #1188's `RESISTANCE_DAMAGE_TYPES` idiom) + one strengthening pending-menu-threading pin. The sibling census swept every Resistance-named test render: one stale fixture (fixed), one intentional refusal (control, untouched), everything else menu-carrying, 5e-lane, no-gate-access, or non-spell name match. RAW: touched file 34/34 green · controls 5 files/48 tests/0 failed · lint exit 0. The tree is green at this checkpoint for the Resistance lane.
