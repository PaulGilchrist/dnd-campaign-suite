# Animal Friendship with no beasts on the board: Cast Spell silently does nothing (no popup, no row, no cue) while the sibling gate-false precedent (Mage Armor) answers honestly

## Summary

When no Beast is on the Initiative board, clicking `Cast Spell` on Animal Friendship closes the detail popup and produces ZERO observable feedback: no picker, no refusal popup, no log row, no toast, no slot movement. The gate (`gateAnimalFriendship`) returns false and the caller drops the gesture silently. The engine already ships the honest shape for exactly this seam — `gateMageArmor` (spellGates.js:~531) renders a plain-English refusal popup ("No unarmored creature is in range. … No spell slot was expended.") on its gate-false face — and `triggerAnimalFriendship` even owns the copy `No Beast targets available for Animal Friendship.`, which is unreachable because the client gate refuses before the service ever runs.

## Steps to reproduce

1. In `test-campaign`, make sure the Initiative board contains NO beasts (e.g. after `Clear` the board re-seeds the 15-PC placeholder party; no monster joined).
2. Switch to **FixtureLandDruid** (has `Animal Friendship` on disk `spells[]`; lv20 2024).
3. `[data-testid="castable-row-animal-friendship"]` → detail popup → `Cast Spell`.
4. Observe: the popup closes; nothing else mounts (`.sp-overlay`/`.popup-modal` census 0, `[role=alert]`/`[role=status]`/toast census empty); `GET /api/campaigns/test-campaign/log` delta 0; `GET …/FixtureLandDruid` `spell_slots_level_1` unchanged.
5. 2/2 reproduced.

## Expected behavior

An honest refusal face, consistent with the shipped gate-false precedent in the same file (Mage Armor): a popup naming the blocker and stating nothing was spent — e.g. the already-written service copy `No Beast targets available for Animal Friendship.` — and (ideally) one `automation` audit row. Users currently get no signal whether the click registered, the spell is on cooldown, or the app broke.

## Actual behavior

Silent no-op. The only correct half is that nothing is spent (slot frozen, zero rows, zero state writes — verified).

## Likely location

Confident: `src/hooks/combat/spellGates.js` `gateAnimalFriendship` (~:665) returns false when `resolveBeasts(campaignName)` is empty; the `spellGateMap` dispatch (`tryGateSpell`, :919) treats false as "not handled" and the caller falls through to the generic lane, which evidently drops the gesture (no popup produced, slot not consumed — the zero-consumption proves nothing reaches `prepareSpellCast`). Contrast `gateMageArmor` (~:531), which receives `setPopupHtml` and renders its refusal before returning false.

## Suggested fix

Mirror the Mage Armor idiom inside `gateAnimalFriendship`: when `beastTargets.length === 0`, call `setPopupHtml` (it already receives the `extra` bag) with the service's existing copy — "No Beast targets available for Animal Friendship. The spell needs a living Beast on the board. No spell slot was expended." — and return true (handled, refused) so the gesture doesn't fall through. Add a unit pin to the existing `spellGates.host-audit` family (playbook: the gate recorder already exercises the no-target face permissive-fixtures).

## Severity

Minor UX issue — no data risk (the zero-write is honest), but a shipped, clickable control that silently swallows the user's cast with zero feedback on a common board state, while an adjacent gate in the same file proves the app's feedback standard.
