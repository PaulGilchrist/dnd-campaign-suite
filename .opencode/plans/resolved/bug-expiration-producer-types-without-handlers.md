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

## Resolution

**FIXED 2026-11-30** (bug-fixer run). The producer census was accurate — all four
lanes arm/drain exactly as described. Live pre-fix repro in `test-campaign`:

- **`targetEffect` (Fey taunt)**: rode HexWarlock → `Steps of the Fey:` → Taunting
  Step → EvasiveFighter's WIS save failed → clock armed in the caster's
  `pendingExpirations` with the phantom leg → advanced the round + `Next →` to the
  anchor seam → collector caught `[clearExpirationEffects:no-handler] … type
  "targetEffect"` while the **"Taunted" badge STOOD on the victim's card** after the
  clock drained. Gameplay bug confirmed.
- **`incapacitated` (Hypnotic Pattern)**: cast from DivinationWizard (native fixture
  spell) onto AberrantSorcerer (save failed) → 10-round `{until:'combat'}` backstop
  clock armed with `{type:'incapacitated'}` → victim Short Rest seam drained it →
  `[clearExpirationEffects:no-handler] … type "incapacitated"` — the leg stripped
  nothing (the rest's own condition strip masks the residual at THAT seam; the
  residual face is pinned drain-side below and rides the same dispatcher as the
  proven targetEffect leg).
- `rally_clear` / `confusion_turn_start`: no roster carrier reachable pre-fix
  (Fighter fixtures lack Rally in `BattleMasterManeuvers_selection`; Confusion is
  not prepared on any caster sheet) — verified at code level: both types are absent
  from `EXPIRATION_HANDLERS`, and `clearExpirationEffects` is the ONLY consumer of
  `pendingExpirations` effects[] lists.

**Root causes + fixes (vs. the filed guesses):**

1. **`incapacitated`** — producer used a type name that never existed in the table.
   The canonical expiration shape for an arbitrary condition is
   `{ type: 'condition', condition: X }` (precedent: `TashasLaughterModal.jsx:145`
   arms `incapacitated` exactly that way; the `charmed`/`speed_zero` siblings in the
   same tuple DO have dedicated table entries). FIXED AT THE PRODUCERS, no table
   entry added: `hypnoticPatternHandler.js` + both `HypnoticPatternModal.jsx` legs
   (NPC + player lanes) now arm `{ type: 'condition', condition: 'incapacitated' }`.
   Side benefit: `clockStripConditionNames` maps the `condition` type, so the merged
   one-write strip + the one-row-per-stripped-condition log now cover all three
   granted conditions.
2. **`rally_clear`** — kept the producer, added the missing handler
   `handleRallyClear` in `clearExpirationEffects.js`: zeros the target's `tempHp`
   when the anchor clock fires and logs ONE `ability_use` row
   ("Ally1's Rally temporary hit points end (TestFighter's maneuver duration
   expired) — 8 temp HP lost."); silent no-op when the temp HP was already spent
   (mirrors the absent-condition silence doctrine). Known granularity limit (inherent
   to the anchored-clock model, documented not changed): the clear zeroes the shared
   `tempHp` lane, so temp HP re-granted by ANOTHER source inside the maneuver window
   also clears at the seam.
3. **`confusion_turn_start`** — the leg was a phantom, not a needed service: the
   turn-start lane lives in the `turnStartEffects` RUNTIME-KEY registry
   (`turnStartEffects.js` TURN_START_HANDLERS), which the pendingExpirations drain
   never consults, and nothing arms a victim `turnStartEffects` entry from the spell.
   The behavior roll's own gate is the confusion te — which the SAME clock's
   `remove_target_effect` leg already strips at expiry (`handleConfusionTurnStart`
   early-returns without it). FIXED by REMOVING the dead leg from
   `confusionHandler.js` (per the bug-file "verify… vs. should be removed" clause;
   the EB-victim 1d10 behavior roll stays GM-enforced per the saveProcessing §410
   law — unchanged).
4. **`targetEffect`** — confirmed misnamed `remove_target_effect`.
   `StepsOfTheFeyTauntModal.jsx` now arms `{ type: 'remove_target_effect',
   effectKey: 'taunting_step', source: playerName, target: targetName }` —
   byte-identical in shape to the confusion producer and correctly scoped by the
   `handleRemoveTargetEffect` AND-matchers (source+target), so a second taunter's
   row on the same victim survives its sibling's clock.

Dual-ruleset: all four lanes are single shared modules (no 5e/2024 twins of these
producer/handler files); one fix covers both rulesets.

**Files changed** (plus same-pass migration of every stale test fixture that pinned
the broken shapes — no-legacy policy):

- `src/services/rules/effects/clearExpirationEffects.js` — +`handleRallyClear` + table entry
- `src/services/automation/handlers/spells/hypnoticPatternHandler.js` — leg → `condition` type
- `src/components/char-sheet/modals/shared/HypnoticPatternModal.jsx` — both legs → `condition` type
- `src/services/automation/handlers/spells/confusionHandler.js` — dead leg removed + comment law
- `src/components/char-sheet/modals/StepsOfTheFeyTauntModal.jsx` — leg → `remove_target_effect` tuple
- Test pins migrated: `hypnoticPatternHandler.test.js`,
  `HypnoticPatternModal.npc-saves/player-saves.test.jsx`,
  `confusionHandler.saveResults.test.js` (strict 4-effect → 3-effect tuple + header),
  `confusionTurnStartHandler.test.js` (stale producer-chain comment),
  `StepsOfTheFeyTauntModal.tauntingStep.test.jsx` (3 tuples)
- NEW regression test: `src/services/rules/effects/clearExpirationEffects.producer-types.test.js`
  (5 tests: HP tuple strips charmed+incapacitated+speed_zero with one removed row
  each + zero no-handler errors; rally_clear clear+log leg + silent-already-spent leg;
  confusion 3-effect tuple + Fey-taunt tuple drain source/target-scoped with zero errors).

**Verification:**

- `npx vitest run` new test → 5/5; the 11 producer/modal suites above → 119/119;
  touched folders (`src/services/rules/effects` + `handlers/spells` +
  `handlers/class-fighter-rogue`) → 245 files / 3271 tests green; full
  `npm run test:run` green; `npm run lint` zero warnings; `no-timers-guard` OK.
- Live re-verification (fresh browser, test-campaign):
  - Taunting Step re-ridden (feature uses were exhausted mid-session; re-armed via
    scoped PATCH `_Steps_of_the_Fey_freeCastCount` — client-store only, no disk
    surgery): 4 targets, one save failed → clock armed with the NEW
    `remove_target_effect` tuple → navigated to HexWarlock's anchor seam → clock
    drained to `[]`, the taunted victim's `taunting_step` te AND its "Taunted" card
    badge disappeared, **zero `[clearExpirationEffects:no-handler]` errors** (a
    foreign-source taunt row survived — scoping honest).
  - Hypnotic Pattern re-ridden (4 targets, 3 saves failed): clocks armed as
    `charmed:charmed / condition:incapacitated / speed_zero:speed_zero`,
    `{expiryRounds:10, until:'combat'}` → advanced `combatSummary.round` to maturity
    and rode the caster's turn-start seam → ALL three victims ended with
    `activeConditions: []`, `pendingExpirations` drained, and the log carried the
    nine-row `condition removed` set — including the previously evaporating
    **"Incapacitated ends (10-round clock expired)"** rows — zero console errors.
- Adjacent sanity: `remove_target_effect` / `condition` / `charmed` / `speed_zero`
  handlers themselves unchanged; concentration/shake lanes rode clean all session.
- Closeout: browser closed, admin clear-change-data + clear-log → `{}` / `[]`;
  `git status --porcelain public/` empty (no fixture surgery, nothing to restore).

## Summary

Four `addExpiration` producers armed effect types with no `EXPIRATION_HANDLERS`
entry, so their clocks drained with zero cleanup (and one loud `[no-handler]`
console.error per drain ever since the loud-skip leg shipped). Fixed at each
producer/table pair: Hypnotic Pattern (handler + both modal legs) now arms the
canonical `{type:'condition', condition:'incapacitated'}` leg so victims actually
lose Incapacitated when the backstop clock ends; `rally_clear` gained a real handler
(clears the granted temp HP + one `ability_use` row, silent when already spent);
Confusion's dead `confusion_turn_start` leg was removed (the behavior roll is gated
by the confusion te the same clock already strips — the type belongs to the
turnStartEffects key registry, never to pendingExpirations); and Steps of the Fey's
misnamed `targetEffect` leg became the correctly-scoped `remove_target_effect` tuple
so the taunting_step badge strips at the taunter's next turn start. Live-proved both
gameplay faces pre-fix and their clean post-fix drains in test-campaign; stale test
fixtures migrated same-pass; new drain-side regression suite
`clearExpirationEffects.producer-types.test.js` (5 tests); 245-file touched-folder
run + lint green.
