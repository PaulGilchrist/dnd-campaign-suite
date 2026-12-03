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
