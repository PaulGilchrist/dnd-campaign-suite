# Animal Friendship targets, charms, and clocks a DEFEATED corpse (no death gate in the beast lane)

## Summary

The Animal Friendship gate (`resolveBeasts`) lists cs creatures with no HP/death check, and the apply path writes the Charmed condition onto a 0 HP defeated beast — the Initiative card then shows a `Charmed` badge on a `.creature-defeated` card, backed by a store condition and additional 24-hour `until:'longRest'` expirations per cast. The engine's own canonical model (SP-110 comment in `spellGateHelpers.js`: "per the canonical isCreatureDead model a monster at 0 HP is DEAD") is honored nowhere in the AF lane — neither gate, picker, nor `applyAnimalFriendshipCharm`.

## Steps to reproduce

1. In `test-campaign`, join a **Wolf** via the Encounter Builder (`input.search-input` = `Wolf` → `input.monster-checkbox[aria-label="Select Wolf"]` → `Join Encounter`).
2. Kill it honestly (e.g. DivinationWizard Magic Missile volley or any PC attack): log shows `hp_change ... Wolf takes N damage (0/11 HP) — Defeated`; the wolf's card gains `creature-defeated`.
3. Switch to **FixtureLandDruid** (lv20, 2024; Animal Friendship on disk `spells[]`).
4. `[data-testid="castable-row-animal-friendship"]` → `Cast Spell` → the beast picker `[data-testid] CreatureSelectionModal` mounts and lists **Wolf — ENABLED, no defeated/disabled affordance** (only checkbox row; PCs filtered out).
5. Tick Wolf → `Cast Animal Friendship (1)`.
6. Census: wolf card on Initiative = `creature-card npc creature-defeated` **wearing a `Charmed` `.creature-badge`**; `GET /api/campaigns/test-campaign/Wolf` → `{"Wolf":{"activeConditions":["charmed"]}}` on the corpse; caster bucket `pendingExpirations` gains yet another `{charmed, expiryRounds:14400, until:'longRest'}` entry; campaign key `_animalFriendship_FixtureLandDruid_Wolf` re-stamped; log rows `save_result (Wolf failed WIS save ...)` + `condition: Condition Applied for Wolf — Charmed` + spell rows; a level-1 slot is paid.

## Expected behavior

A defeated (0 HP, dead per the app's own monster model) creature is not a valid target: either the AF gate/picker excludes defeated creatures (like the presence-aware lanes), or the apply path refuses with honest copy and zero writes ("Wolf is dead — Animal Friendship requires a living Beast"). No condition, clock, badge, or tracking key should land on a corpse; the slot should not be spent (or at minimum the commitment should be honest about the wasted slot).

## Actual behavior

The full charm chain lands on the corpse (see steps 5–6; 1/1 reproduced with the decisive zero-filter code path: `resolveBeasts` (src/hooks/combat/spellGateHelpers.js:80-96) filters only `type==='player'`; `animalFriendshipHandler.js` contains no `currentHitPoints`/defeated check anywhere; `applyAnimalFriendshipCharm` writes `activeConditions` unconditionally). The NPC save auto-rolls vs the dead creature and logs a real save-failure row as if it were a living target.

## Likely location

Confident: `src/hooks/combat/spellGateHelpers.js` `resolveBeasts` (the AF-only scan that bypasses `getCsAndTargets`) plus `src/services/automation/handlers/spells/animalFriendshipHandler.js` (apply/expiration writers). The canonical death check exists — see the SP-110 `isSpareTheDyingTarget` comment and the `isCreatureDead` model it cites — the AF lane simply never consults it.

## Suggested fix

Filter defeated creatures once, at the gate: in `resolveBeasts`, skip any cs row the canonical dead model reports as dead (npc/monster rows at 0 HP), mirroring how other lanes source targets. A belt at `handle()`/`applyAnimalFriendshipCharm` (skip + an honest `automation` refusal row for dead targets) closes the stale-listing window (a target that dies mid-picker-dwell). Reuse the existing `isCreatureDead` helper rather than authoring a new HP predicate.

## Severity

Data integrity risk — the store ends up with conditions, day-scale expirations, tracking keys, and log rows for a creature that is dead; the board renders a condition badge on a corpse (visible misinformation at the table), and slots are consumed for a rules-invalid cast.

## Resolution

FIXED 2026-12-04 (fix subagent). Reproduced live first (1/1): EB-joined Wolf, GM card HP 0 → `creature-defeated`, AF picker listed the corpse ENABLED, commit wrote `Wolf: {activeConditions:['charmed']}` + a `14400/'longRest'` clock + `_animalFriendship_FixtureLandDruid_Wolf` key + `save_result`/`condition` rows, slot paid 4→3 — exactly the described face.

Root cause matched the diagnosis: `resolveBeasts` (`src/hooks/combat/spellGateHelpers.js`) was the only target-scan bypassing both the presence filter AND any death check, and `animalFriendshipHandler.handle()` never consulted the canonical dead model.

Fix (two seams, reusing the canonical `isCreatureDead` from `src/services/shared/hpModifier.js` — no new HP predicate):

1. **Gate** — `resolveBeasts` now skips any cs row `isCreatureDead` reports as dead (SP-100 `gateRevivify` sibling idiom), so corpses never reach the picker and no slot can be spent targeting them. Also collapsed the loop's redundant per-iteration `getCombatSummary` re-reads into one scan over the fresh `cs.creatures`.
2. **Belt** (`animalFriendshipHandler.js`, closes the mid-picker-dwell stale-listing window) — new module-level `refuseDeadTargets()` leaf partitions the committed targets: each corpse gets ONE honest `automation` row `automationType:'animal_friendship_refused'`, `reason:'dead_target'`, copy "`<T> is dead — Animal Friendship requires a living Beast. No effect.`" (refuse-must-log family) and ZERO other writes (no save listener, no auto-roll, no condition, no clock, no tracking key); `withRefusalNote()` appends ` N target(s) refused — Animal Friendship requires a living Beast.` to the result popup. Lifted out of `handle()` to stay inside the eslint complexity-15 budget. The pay-at-confirm slot stays spent in this exotic window (shared `createConfirmHandler` seam pays before dispatch) — the refusal row + popup note are the honest disclosure, as the Expected clause permits.

Dual-ruleset: both rulesets dispatch through the ONE gate helper + ONE handler (`automation/index.js` `handleAnimalFriendship`), so both are covered by the same change. No rule-data edits. No legacy branches.

Files changed:
- `src/hooks/combat/spellGateHelpers.js` — death filter in `resolveBeasts`
- `src/services/automation/handlers/spells/animalFriendshipHandler.js` — `refuseDeadTargets` belt + popup disclosure
- `src/hooks/combat/spellGates.animalFriendship.test.js` — 2 regression tests (corpse excluded from picker; corpse-only ⇒ gate false)
- `src/services/automation/handlers/spells/animalFriendshipHandler.test.js` — 2 regression tests (dead-target: one refusal row + zero writes; live-beast-beside-corpse charms normally)

Verification:
- Vitest: new/edited files 36/36 green (red-before by construction: pre-fix `creatureTargets` included the corpse, and `createSaveListener` fired for it); touched-area run `src/hooks/combat` + `src/services/automation/handlers/spells` + `src/services/shared` = 414 files / 4234 tests green. `npm run lint` zero warnings; `no-timers-guard` OK.
- Live re-verify in test-campaign (dev pair, :5173): board with Wolf 1 (0 HP corpse) + live Wolf 2 → AF picker lists **only Wolf 2** (corpse excluded, no slot spent on it); commit on Wolf 2 charms fully honest (condition + r14400/'longRest' clock + tracking key + rows, slot 4→3); Wolf 1 bucket GET **absent** — its `creature-defeated` card wears **zero badges**; belt leg (scoped combatSummary PATCH killing Wolf 2 mid-picker-dwell → Confirm) landed `No creatures affected … 1 target(s) refused — Animal Friendship requires a living Beast.` popup + exactly ONE `animal_friendship_refused` row, zero `ability_use`/`save_result`/`condition` rows, no second clock.
- Closeout: change-data `{}` + log `[]` via localhost admin clears (browser closed first); entity files untouched. Only the four files above changed (`git status`).
