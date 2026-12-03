# Bug: Blindness/Deafness picker accepts multiple targets, silently resolves only the first, and the resolving stacker freezes with no Done button

## Summary

`BlindnessDeafnessModal`'s target picker lets the caster tick ANY number of creatures (no cap, `Targets selected: 2/14`, CTA reads `Blindness/Deafness (2 target)`), but `handleApplyOverride` reads only `ctx.selected.values().next().value` — every target after the FIRST is silently discarded (no save prompt, no log row, no condition; the dropped target's runtime bucket is never even created). Worse, on the multi-select path the base modal's `allResolved` gate never fires, so the resolving overlay ends in a **buttonless freeze** (no `All targets resolved.` line, no `Done`, Escape and backdrop clicks are no-ops) that traps the character sheet until a page reload.

## Steps to reproduce

Start from a clean dev pair, in `test-campaign`:

1. Open DivinationWizard's sheet (any 2024 sheet with the `Blindness/Deafness` automation grant — the spell row was temporarily added to `DivinationWizard.json` `spells[]` for this ride; the 2024 disk spell carries `automation.type:'blindness_deafness'`).
2. Click the `Blindness/Deafness` row → spell popup → `Cast Spell`.
3. In the effect chooser (`Choose an effect for the target:`) click `Blinded`.
4. In the target picker tick TWO creature checkboxes (witnessed: AasimarTest + AberrantSorcerer). Note the CTA reads `Blindness/Deafness (2 target)` and the header `Targets selected: 2/14` — nothing says only one target is legal at Level 2.
5. Press the CTA.

## Expected behavior

Either (a) the picker caps selection to the number of targets the spell allows (1 at Level 2, +1 per slot above 2nd), or (b) all selected targets enter the save queue and resolve; and in both cases the resolving stacker reaches `All targets resolved.` + a `Done` button so the modal can close.

## Actual behavior

- Only the FIRST-selected creature (AasimarTest) enters resolution: one `Saving Throw Required` card for it; AberrantSorcerer appears nowhere — after resolving AasimarTest's save (forced 20, SUCCESS), the stacker shows only `AasimarTest: Saved — unaffected (Roll: 20 +7 = 27)`.
- Control GET `/api/campaigns/test-campaign/AberrantSorcerer` → `{"value":null}` — the dropped target received zero writes, zero log rows (spell row `spell` + one `roll`/`save` row only for the processed target).
- The stacker overlay then has **zero buttons** and no `All targets resolved.` line; it persists indefinitely (>2 s censuses), `Escape` does not close it, backdrop click does not close it — the sheet is trapped behind the `.sp-overlay` until reload.
- CONTROL (isolation): exact same lane with exactly ONE target ticked (CelestialWarlock) → resolves honestly (`Failed — Blinded! (Roll: 1 +5 = 6)`), `All targets resolved.` + `Done` render, Done closes the overlay, condition lands (`activeConditions:['blinded']` + meta `{dc:19, ability:'CON'}` on the victim; attacker-bucket clock `{target:'CelestialWarlock', effects:[{type:'condition', condition:'blinded'}], expiryRounds:10, until:'combat'}`), log rows honest — proving multi-select is the trigger.

## Likely location

Confident on the mechanism, guessing on the intended cap value:

- `src/components/char-sheet/modals/BlindnessDeafnessModal.jsx` `handleApplyOverride` (:86): `const targetName = ctx.selected.values().next().value;` processes exactly one target and calls `ctx.setPendingPrompts([{promptId, targetName}])` with that one entry — but the base `AreaEffectTargetModalBase` gate/completion logic evidently counts against the full `selected` set (single-selection reaches `allResolved`, two-selection never does → no Done).
- The handler payload (`src/services/automation/handlers/spells/blindnessDeafnessHandler.js`) never sets a `maxTargets`, so the shared picker (`AreaEffectTargetModalBase` / `renderTargetList`) leaves the selection uncapped. At a Level-2 slot RAW allows exactly 1 creature (`higher_level` adds +1 per slot above 2nd).
- Side witness: the spell-detail popup offers NO upcast ladder for this spell (`radios: []`, single `Slots Remaining: 3 slots`), so the scaling path is unreachable anyway — the picker's freedom is dead-end UI, not a supported multi-target lane.
- Copy nit in the same file (:301): `${featureName} (${ctx.selected.size} target)` never pluralizes (`(2 target)`).
- Benign, not charged: the victim flag key `blindnessDeafness_blinded` (written at :46-47) did NOT persist on disk (condition write landed; the flag write was likely last-write-clobbered in the same-bucket batch) — the key has NO consumer outside the modal's own initiative-rolled listener, which only nulls it, so zero observable gameplay delta.

## Suggested fix

Start in `BlindnessDeafnessModal.jsx`: either cap the picker at 1 (pass a `maxTargets: 1` into the base, mirroring SetConditionModal's max-3 chip pattern) or loop `ctx.selected` in `handleApplyOverride` and enqueue one prompt per target. Then re-check `AreaEffectTargetModalBase`'s `allResolved` computation to confirm which set it counts — the freeze face shows the completion gate and the apply path disagree about the target count. Add/extend a `BlindnessDeafnessModal.*.test.jsx` pin: two ticked checkboxes must produce either a refusal/cap or two queued prompts, never a silent drop; and the stacker must reach `allResolved` with buttons on every commit path. Decide separately (owner call) whether to add the upcast ladder so `higher_level` target scaling exists at all — if the lane is base-only by design, the picker should be hard-capped, never free-selectable.

## Severity

Broken feature / data-integrity-adjacent — a shipped control accepts input the engine cannot honor (silent target loss) and leaves the sheet in an unrecoverable modal state (reload-only); the RAW target-count gap compounds it. The freeze also blocks all further GM play on that client.
