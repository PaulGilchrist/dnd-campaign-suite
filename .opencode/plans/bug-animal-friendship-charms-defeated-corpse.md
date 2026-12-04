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
