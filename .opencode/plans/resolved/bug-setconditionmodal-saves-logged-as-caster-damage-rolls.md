# Bug: SetConditionModal logs each save resolution as a fake DAMAGE roll by the caster ("rolls Necrotic Shroud damage: 21 (1d20+10)")

## Summary

Resolving a Celestial Revelation → Necrotic Shroud (and, by construction, any SetConditionModal lane) writes one `type:'roll'` chronicle row per target that renders as `AasimarTest rolls Necrotic Shroud damage: 21 (1d20+10)` — but NO damage is ever rolled or dealt by Necrotic Shroud (it is a condition-only save effect). The number is the TARGET's saving-throw total (21 / 12), the formula `1d20+10` is the target's save bonus formula, and the actor is stamped as the CASTER. So the chronicle claims the caster rolled damage with the victim's save result.

## Steps to reproduce

1. In `test-campaign`, on `AasimarTest`'s sheet (with the sanctioned Aasimar race rig per playbook §11 if needed), open `Celestial Revelation:` → choose **Necrotic Shroud** → Transform.
2. In the picker ("Select creatures within 10 feet… (max 3)") tick one target (e.g. AberrantSorcerer) and press `Necrotic Shroud (1 target)`.
3. In the mounting "Saving Throw Required" adjudication card press **Roll Save**, then **Done** (twice — result card then stacker).
4. `GET /api/campaigns/test-campaign/log?limit=50`: alongside the honest `condition` row (`Condition Applied for Disciplined_Monk — Frightened (DC 17)`) there is a `type:'roll'` row:
   - `AasimarTest rolls Necrotic Shroud damage: 21 (1d20+10)` (target SAVED 21 vs DC 17)
   - `AasimarTest rolls Necrotic Shroud damage: 12 (1d20+10)` (target FAILED 12 vs DC 17 — frightened landed)
   Witnessed 2/2 legs (success and failure), including a forced d20 (`globalThis.__forceNextD20(2)` → row total 12 = 2+10).
5. Observe the game state is otherwise honest: target bucket gets `activeConditions:['frightened']` + `activeConditionMeta.frightened{dc:17, source:'AasimarTest'}`, one `condition` row, no HP/temp delta anywhere. The lie is purely the roll row's label/actor.

## Expected behavior

A condition-only saving throw should be chronicled as what it is — e.g. via the existing `rollType:'save'` describe lane (`describeSaveRoll`), attributed to the creature making the save — and NO row should claim a damage roll that never happened. (Damage AoE lanes may legitimately log a `save-damage` row, but only with an actual damage total/formula.)

## Actual behavior

Every SetConditionModal save resolution writes `type:'roll'`, `rollType:'save-damage'`, `characterName:<caster>`, `total:<target's save total>`, `formula:'1d20<target save bonus>'` — `logService.js:53` `DAMAGE_ROLL_TYPES` includes `'save-damage'` so `describeDamageRoll` (`logService.js:99-108`) prints `"<caster> rolls <feature> damage: <save total> (1d20<save bonus>)"`. For a frightened-save with zero damage this is false on three axes: it calls the roll damage, it attributes the victim's save to the caster, and the "damage" number is the save total.

## Likely location

Confident (code-walked + live-witnessed):

- `src/components/char-sheet/modals/shared/SetConditionModal.jsx:155` and `:199` — calls `logSaveEntry({ …, total: <save total>, rolls:[roll], bonus: saveBonus, formula: '1d20±saveBonus' })`.
- `src/components/char-sheet/modals/shared/AreaEffectTargetModalBase.utils.jsx:74-90` — `logSaveEntry` hardcodes `rollType: 'save-damage'` and `characterName: attackerName`.
- `src/services/ui/logService.js:53,143` → `describeDamageRoll` — the formatter that emits the `damage:` clause.
- Sibling consumer `SaveAttackHealModal.jsx` shares the helper: there the save total is also chronicled as `save-damage` even when the roll is the save attempt, so the mislabel likely predates and spans the whole AreaEffect family.

## Suggested fix

In `SetConditionModal` (and any AreaEffect lane that resolves a save WITHOUT rolling damage), log the save with `rollType: 'save'` (describeSaveRoll lane exists and renders "makes the CHA saving throw"), attributed to the target, and reserve `save-damage` rows for the actual damage roll that follows a failed save. If the shared `logSaveEntry` must stay one helper, add a `saveOnly` (or `phase: 'save'|'damage'`) parameter that sets `rollType`/actor accordingly. Unit-pin: a condition-only resolution writes zero `save-damage` rows and one honest `save` row with the target as roller.

## Severity

Data integrity risk (mild) — the append-only campaign chronicle (which also feeds the AI-memory/recap lanes) gains a false damage claim with mis-attributed authorship on every condition-only AoE save; game state itself is honest, so no HP/slot risk.

## Resolution

FIXED 2026-12-03 (fix run).

**What was actually wrong** — the diagnosis held, with three refinements:

1. Confirmed root: `logSaveEntry` (`AreaEffectTargetModalBase.utils.jsx`) stamped `rollType:'save-damage'` + `characterName:<caster>` + the target's save total/`1d20±bonus` formula, so `describeDamageRoll` printed "<caster> rolls <feature> damage: <save total>". Live-reproduced pre-fix in `test-campaign`: `AasimarTest rolls Necrotic Shroud damage: 27 (1d20+10)` (player-leg success; condition-only state, zero HP delta).
2. The suggested `saveOnly`/`phase` parameter was NOT needed: all THREE consumers of the helper (`SetConditionModal`, `BlindnessDeafnessModal`, `SaveAttackHealModal`) call it ONLY to chronicle the save attempt — no call site ever passed a real damage payload. SaveAttackHealModal's actual damage rides its own separate `save-damage` rows (`applyAndLogHealNpcDamage`/`applyAndLogSaveDamage` — real damage formula/total, caster actor), verified untouched. So the helper itself was retyped to the honest shape (one canonical shape, per no-legacy policy).
3. Pattern copied, not invented: `SaveAttackAoeModal.applyPlayerSaveDamage` (:1877-1893) already fixed this exact face on its lane (bug-aoe-live-save-stamped-reload-lapse) — the new row mirrors it byte-shape-for-byte-shape: `rollType:'save'`, `characterName = targetName`, `attackerName = caster`, no `formula` (renders via `describeSaveRoll` + the existing `LogRollEntry` save badges; no new log type or renderer).
4. BONUS finding on the same helper: `BlindnessDeafnessModal`'s arm-time "waiting" placeholder (`total: 0, saveResult 'failure', formula '1d20 (waiting)'`) pre-stamped a FALSE FAILURE before the player had rolled — under either label a lie. Removed the arm-time row (adjudication-quiet parity with `SetConditionModal`, which logs only at the resolve seam; the resolve seam already writes the honest row).

**Files changed**

- `src/components/char-sheet/modals/shared/AreaEffectTargetModalBase.utils.jsx` — `logSaveEntry` → honest save row (drop `formula` from the signature/payload, actor = saver, caster rides `attackerName`).
- `src/components/char-sheet/modals/shared/SetConditionModal.jsx` — both call sites drop `formula`.
- `src/components/char-sheet/modals/shared/SaveAttackHealModal.jsx` — both call sites drop `formula` (real damage rows unchanged).
- `src/components/char-sheet/modals/BlindnessDeafnessModal.jsx` — two call sites drop `formula`; premature arm-time placeholder row deleted.
- Tests: `SetConditionModal.save-log-honesty.test.jsx` (NEW regression lock), `AreaEffectTargetModalBase.utils.test.jsx`, `SetConditionModal.sideEffects.test.jsx`, `SaveAttackHealModal.saveFlows.test.jsx`, `BlindnessDeafnessModal.handlers.test.jsx`, `BlindnessDeafnessModal.saveResult.test.jsx` (pins re-locked to the honest shape).

**How verified**

- Live re-verification (`test-campaign`, sanctioned Aasimar race rig, restored byte-exact `3bfe7ecaf…`): FAILED leg → `AberrantSorcerer makes the CHA saving throw against Necrotic Shroud: 16 +10 vs DC 17 — FAILURE` (`rollType:'save'`, actor = target) + the honest `condition` row + bucket `frightened{dc:17}` land; SUCCESS leg → `…: 30 +10 vs DC 17 — SUCCESS`, zero condition rows; row-delta censuses on both legs contain ZERO damage-class roll rows. Log view UI renders the new rows with `CHA save DC 17` + `SAVE SUCCESS/FAILURE` + `AberrantSorcerer vs AasimarTest` badges (the pre-fix false row visible above for contrast). Adjacent-lane sanity: a real Shortsword damage roll still logs `AasimarTest rolls Shortsword damage: 3 (1d6+2) Piercing` (`rollType:'damage'`). Zero app console errors.
- Dual-ruleset: the helper and all three modals are ruleset-agnostic shared code (2024 Necrotic Shroud and 5e Abjure Foes ride the same `logSaveEntry`); live leg = 2024 rig, unit legs pin both the NPC auto-roll and player-prompt producers of the shared lane.
- Tests: new honesty test 3/3; touched folders (modals/shared + BlindnessDeafness + ElementalAttunement) 130 files / 714 tests green; full `src/components/char-sheet` 653 files / 5605 tests green; `logService` / `audioCues` / `App.combat-cues` / `LogRoll` 84 green. `npm run lint` zero warnings; `no-timers-guard` OK. (Audio cue side effect is honest: these rows now trigger the save-success/failure cues instead of the damage cue — same as the already-fixed AoE lane.)
- Closeout: change-data `{}` + log `[]` (store files ABSENT on disk), race rig byte-exact restored, dev pair left running.
