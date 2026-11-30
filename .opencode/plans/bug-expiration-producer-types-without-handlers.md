# bug: four `addExpiration` producers arm types with no `EXPIRATION_HANDLERS` entry

**Filed 2026-11-30** by the e2e-improve run (surfaced while shipping the loud-skip leg
`improve(clear-expiration-unknown-type-loud)` — `[clearExpirationEffects:no-handler]`).

`clearExpirationEffects` now LOUDLY reports any `effects[]` item whose `type` has no
`EXPIRATION_HANDLERS` entry (previously silent evaporation). A producer census found four
REAL non-test producers arming types that have no handler — each clock drains with zero
cleanup and, post-fix, logs one console.error per drain at its seam:

1. **`incapacitated`** — `src/services/automation/handlers/spells/hypnoticPatternHandler.js:62`
   (also `HypnoticPatternModal.jsx` arms the same queue legs). The clock grants
   `charmed`/`incapacitated`/`speed_zero` but the expiration list's `incapacitated` leg
   matches no handler → **hypnotic-pattern victims keep `incapacitated` after the clock
   ends** (charmed + speed_zero strip; `clockStripConditionNames` also omits it). Likely a
   genuine gameplay bug, not just hygiene.
2. **`rally_clear`** — `src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js`
   (Rally temp-HP clear leg never runs at clock end).
3. **`confusion_turn_start`** — `src/services/automation/handlers/spells/confusionHandler.js`
   (armed as an expiration effect type with no handler; turn-start lane may be serviced
   elsewhere — verify before fixing that the leg is actually needed vs. should be removed
   from the effects list).
4. **`targetEffect`** — `src/components/char-sheet/modals/StepsOfTheFeyTauntModal.jsx:365`
   (`{type:'targetEffect', effect:'taunting_step', …}` — looks like a misnamed
   `remove_target_effect`; the taunting_step te strip never runs at clock end).

**Expected shape after fix:** each producer either gains a matching `EXPIRATION_HANDLERS`
entry (with its cleanup + log lane) or stops arming the phantom type; zero
`[clearExpirationEffects:no-handler]` errors riding normal play of these four features;
`expirationQueue.js` needs no separate fix (it delegates through `clearExpirationEffects`).

**Verification hooks:** loud-skip pins live in
`src/services/rules/effects/clearExpirationEffects_additional_types.test.js`; the
producer-coverage test `src/services/rules/effects/expirations_additional.test.js` also
mentions `confusion_turn_start`.
