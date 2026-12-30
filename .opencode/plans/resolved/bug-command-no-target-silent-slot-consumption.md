# bug-command-no-target-silent-slot-consumption

### Summary
Casting Command with no target armed silently consumes a spell slot and writes a cast row — no target picker appears, and the handler's honest refusal popup ("No target selected. Command has no effect.") is returned but DISCARDED by CommandModal, which just closes. The player gets zero feedback for a spell that had no effect while a resource was spent.

### Steps to reproduce
1. In test-campaign, open AasimarTest's sheet (2024 Rogue, holds Command).
2. Make sure AasimarTest has NO target armed on her initiative card (the board's target select reads "No Target" — the default after a board clear or fresh select-bake).
3. In the spell table, click the `Command` row → detail popup → click "Cast Spell".
4. The Command choice overlay opens (Approach/Drop/Flee/Grovel/Halt — Approach preselected). NOTE: no target picker ever appears at any point in the chain.
5. Click "Cast Spell" in the overlay.
6. Observe: the overlay closes SILENTLY — no popup, no error, no toast.
7. Census the wire: `GET /api/campaigns/test-campaign/change-data` shows `AasimarTest.spell_slots_level_1` decremented by 1 (live-proven 3 → 2 across one cast), and `lastAttack` stamped `{attackName:'Command', rollType:'spell-save', saveType:'WIS', saveDc:14, targetResults:[], affectedTargets:[]}`. `GET /api/campaigns/test-campaign/log` gains a `spell` row with `targetName: 'None'`.
8. Control contrast (attack lane): with no target armed, clicking a weapon attack on the sheet produces an EXPLICIT refusal — popup "…cannot use Longsword — no target is armed on <Name>'s initiative card. Arm a target…" + an audited `longsword_refused` log row (live-witnessed same session on FixtureFighter5e). Command has no equivalent door.

### Expected behavior
Either (a) a target picker opens so the caster can choose the creature Command targets (the spell text: "one creature you can see within range… must succeed on a Wisdom saving throw"), or (b) the cast is refused BEFORE slot payment with the handler's own honest copy ("No target selected. Command has no effect.") surfaced to the player — matching the attack lane's explicit arm-a-target refusal. A spell with no target must not silently consume a slot.

### Actual behavior
The Command choice modal opens with `targetName: undefined` (the trigger-spells pre-route `handleCommand` at `src/services/rules/spells/spellCastService/execution/triggerSpells.js:174-197` calls `getTargetInfo()` which reads the ARMED target only — it never opens a picker), the cast lane commits (slot charged via the pay-early law in `useSpellCastExecutor.runCast`, generic `spell` log row written, and the hidden-state reveal seam fires — a hidden caster's Invisible condition ENDS for a spell that had no effect), then `commandHandler.handle()` (`src/services/automation/handlers/spells/commandHandler.js`) resolves no target and returns `{type:'popup', payload:{description:'No target selected. Command has no effect.'}}` — which `CommandModal.handleCast` throws away:

```js
// src/components/char-sheet/CommandModal.jsx:33-35
if (result?.type === 'popup') {
    onClose();   // payload DISCARDED — never rendered
}
```

Net wire state after one no-target cast (live-proven twice, census-verified): level-1 slot −1, one `spell` log row with `targetName:'None'`, `lastAttack` spell-save ledger with empty `targetResults`, zero UI feedback. A second consequence observed: because the cast lane commits before the handler refusal, a 2024 character who was Hidden (Hide-granted Invisible) lost the hidden state ("Hidden ends (cast a spell)" condition row) for a spell that never affected anything.

### Likely location
CONFIRMED (code-read + live-proven): `src/components/char-sheet/CommandModal.jsx:33-35` — the popup result is discarded instead of routed. The correct idiom exists in the SAME codebase: `CharActionModals.SecondaryModals.jsx:795` (Telekinetic Movement) does `if (result?.type === 'popup') setPopupHtml(result.payload);`, and WarpingImplosionModal / ElementalEpitomeModal / DestructiveStrideModal all forward the payload. A grep of `result?.type === 'popup'` across `src/components/char-sheet/` modals found CommandModal as the ONLY bare-`onClose()` discard — this is the family's single broken instance, not a fleet-wide pattern. Secondary (design question, for the fixer to weigh, not a ruling demand): the cast lane charges the slot and fires the reveal seam BEFORE the handler's refusal — a refused cast consuming a resource is the integrity face; whether refusal should refund/defer payment (vs. just surfacing the popup + adding a target door) is the fixer's call within existing pay-early law.

### Suggested fix
1. CommandModal.handleCast: route the popup payload to the sheet popup system exactly like the Telekinetic-Movement sibling — `if (result?.type === 'popup') { setPopupHtml(result.payload); onClose(); }` (CommandModal would need the setPopupHtml seam from its host, or the host can wrap onClose to receive the result — follow the SecondaryModals.jsx:795 idiom).
2. Decide the target-acquisition door: either mirror the attack lane (explicit "arm a target on the initiative card" refusal copy before payment) or give Command a target-picker step in its modal chain. The attack-lane refusal (`longsword_refused` audit row + popup) is the landed precedent for "no armed target" feedback.
3. If refusal-before-payment is chosen, check the pay-early law's intent (slot charged at cast commit in `useSpellCastExecutor.runCast`) — a refund path on handler refusal may be needed; that is the part deserving a second look rather than a blind patch.

### Severity
Data integrity risk — a spell resource (slot) is silently consumed for a spell with no effect and no feedback, twice-proven (slot 3→2 across one cast). The silent-discard face also violates the CLA-389 law ("a modal-type cast result must reach sheet modal state through the SAME key map, never be discarded") that the codebase states for its modal router siblings.

## Resolution

**FIXED 2026-12-30.** The diagnosis was CONFIRMED on both faces, and the fix took the bug file's Expected-behavior option (b) — refusal BEFORE slot payment — implemented as a Class C extension of the landed SP-080 family (the same unpaid no-target refusal SP-080 shipped for Maze), plus the CLA-389 popup-routing fix for the discard face.

### What was actually wrong (verified, with one refinement to the original guess)

1. **The discard (confirmed verbatim):** `CommandModal.handleCast` did `if (result?.type === 'popup') { onClose(); }` — the handler's honest popup was thrown away. CommandModal was indeed the family's sole bare-`onClose()` discard (every sibling — Telekinetic Movement `CharActionModals.SecondaryModals.jsx:795`, WarpingImplosion/ElementalEpitome/DestructiveStride/TashasLaughter — forwards the payload).
2. **The slot consumption (confirmed, with the payment site refined):** the slot is NOT charged in `useSpellCastExecutor.runCast`'s `assertCanAct` (that tap charges the ACTION-economy bucket only, enforcement-gated). The SLOT pays earlier, in `payAndCommitLeveledCast` → `prepareSpellCast` inside the gate flow (`src/hooks/combat/useSpellMetamagicGates.js`), BEFORE `onExecute`/`castAction` — so the choice modal opened only after the slot was paid and the phantom `spell` cast row written. The handler's refusal then fired far too late to save anything.
3. **The design door chosen:** option (b), refusal-before-payment — NOT a target picker. The app's doctrine is explicit ("the sheet has no target picker — the armed target lives on the initiative card", `useCharActionsAttackHandlers.js:61`), and the codebase already carries the exact landed precedent: SP-080's `refuseUnarmedMazeCastGate` (unpaid refusal for an unarmed save-spell, resolving the SAME target the handler will use via `getCombatContext` + `targetResolver.resolveTarget`) and SP-125's Warding Bond twin. Command's `commandHandler` resolves its target through that very same `resolveTarget` lane, so the SP-080 gate shape is a verbatim sibling. No refund path was needed — refusing before `prepareSpellCast` spends nothing (the §CLA-208 pay-no-effect law), and the hidden-state reveal seam (which fires at cast commit in `runCast`) never fires for a refused cast either.

### Files changed

- `src/hooks/combat/useSpellMetamagicGates.js` — the SP-080 family extension: `isCommandSpell` (name-side match — both rulesets' disk rows carry NO automation block — plus the synthesized-row `automation.type === 'command'` twin, the `isMazeSpell` shape), `refuseUnarmedCommandCastGate` (the three SP-080 faces: no creatures in combat / no armed target / armed target no longer in combat), `refuseUnarmedCommandCast` (popup carrying the HANDLER'S OWN copy verbatim — "No target selected. Command has no effect." — + one `command_refused` audit row ending "Nothing spent."), wired into `gateMetamagic` immediately after the Maze line with the same sync short-circuit law (`isCommandSpell(spell) && await …` — non-Command lanes keep exact sync timing). Plus one behavior-preserving extraction (`resolveEffectiveGateLevel`) to hold `gateMetamagic` under the complexity ceiling (it sat at 14 against the ≤15 cap; the sibling line is +2 — the extraction moves the 2-decision `gateLevel` expression out verbatim, single consumer).
- `src/components/char-sheet/CommandModal.jsx` — the CLA-389 routing fix: accepts `setPopupHtml` and forwards `result.payload` before `onClose()` (the Telekinetic-Movement idiom). Also removed the dead `targetInfo` construction (it was passed to `triggerCommand`, which never destructured it — the vestigial tail of an incomplete targeting wiring; the payload's `targetName` field stays as harmless data, its transport test pinned).
- `src/components/char-sheet/CharActionModals.SecondaryModals.jsx` — host wiring: `SpellEffectModals` passes `setPopupHtml` to `CommandModal` (the same prop flow TashasLaughterModal already rides; `setPopupHtml` was already in scope).

New tests:
- `src/hooks/combat/useSpellMetamagicGates.command-unarmed-no-spend.test.js` — mirrors the SP-080 test contract: four refusal cases (no armed target / no creatures / target no longer in combat / 5e name-side row) each proving ZERO spend (`prepareSpellCast`/`consumeMaterial`/`onExecute` never called) + the verbatim popup + the `command_refused` row; paid-lane control (armed target: gate consults THIS campaign + caster, `prepareSpellCast` pays once, `onExecute` runs, zero refusals); sorcerer control (refused before the metamagic queue).
- `src/components/char-sheet/CommandModal.popup-routing.test.jsx` — pins the routing contract: popup result → `setPopupHtml(payload identity)` + `onClose`; the `null` swallow face and `undefined` face keep the modal OPEN (pre-existing retry face — deliberately NOT changed); choice forwarding (`commandChoice` default Approach / selected Grovel).

### Verification

- **Live repro PRE-fix (test-campaign, AasimarTest, target `null`, board 13 rows):** Command row → detail popup ("Slots Remaining: 4 slots") → Cast Spell → choice overlay (Approach preselected, DC 14, NO target picker anywhere) → Cast Spell → overlay closed SILENTLY (zero popup/toast/error; the only console errors were the by-design AI_OFF narrate 403). Wire: `spell_slots_level_1` absent→3 (fallback max 4, paid at modal OPEN), phantom `spell` row `targetName: null`, `lastAttack` stamped `{attackName:'Command', rollType:'spell-save', targetResults:[], affectedTargets:[]}`.
- **Live re-verification POST-fix (same steps):** Cast Spell → refusal popup rendered ("Command — No target selected. Command has no effect." + Done), NO choice overlay. Wire: slot UNCHANGED (3), exactly ONE new `command_refused` row (`reason:'no_target'`, "Command refused: no target selected. Nothing spent."), ZERO new spell rows, no `lastAttack` stamp.
- **Adjacent sanity (paid lane preserved):** armed AasimarTest's target via scoped `PATCH combatSummary` → Cast Spell → choice modal OPENED (gate fall-through + host mount with the new prop intact) → Cancel → target restored to `null` (byte-exact original). Slot paid 3→2 per the pre-existing pay-early law (unchanged by this fix — payment timing for ARMED casts was scoped out deliberately).
- **Tests:** `npx vitest run` — new files 10/10 green; touched-area runs green: 71 files / 473 tests (`useSpellMetamagicGates.*` + `useSpellMetamagicFlow.*` + `commandService.test.js` + `commandHandler.test.js` + `triggerSpells.transport.test.js`) and 27 files / 117 tests (`CharActionModals*`). `npm run lint` — zero errors, zero warnings (repo-wide; `gateMetamagic` complexity holds at 14).
- **Dual-ruleset:** Command's disk rows (5e `casting_time:'1 action'` / 2024 `'Action'`) both carry NO automation block — the gate matches name-side and the test pins both row shapes; CommandModal is shared by both rulesets (single modal).

### Residue for the orchestrator's final sweep (lane-scoped cleanup already done)

- `AasimarTest.spell_slots_level_1: 2` — pre-repro the key was ABSENT (cleared bucket); the pre-fix repro paid 4→3, the armed adjacent leg paid 3→2. A field-merge PATCH cannot delete a key, and a whole-bucket replace would race concurrent lanes on the same bucket — left in place for the Admin clear.
- Log rows (append-only, not individually deletable): 1 `command_refused` row (the fix's required audit row, post-fix repro) + 2 `spell` Command rows (1 `targetName:null` from the PRE-fix repro; 1 `targetName:'AasimarTest'` from the armed adjacent leg).
- `combatSummary` AasimarTest `targetName` armed→restored to `null` (exact original). No other keys/buckets written by this lane.
