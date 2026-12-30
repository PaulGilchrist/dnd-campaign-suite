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
