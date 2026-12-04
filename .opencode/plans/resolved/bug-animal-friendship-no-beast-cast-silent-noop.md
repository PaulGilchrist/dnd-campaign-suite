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

## Summary

When no Beast is on the Initiative board, clicking `Cast Spell` on Animal Friendship closed the detail popup with ZERO observable feedback. Now the gate answers with the shipped honest denial face: an `automation_info` refusal popup ("No Beast targets available for Animal Friendship. The spell needs a living Beast on the board. No spell slot was expended.") plus exactly one `animal_friendship_refused` audit row, still fully unpaid.

## Resolution

**FIXED 2026-12-04.**

What was actually wrong (root cause refined vs the original guess): the tracker guessed `tryGateSpell` treats the gate's `false` as "not handled" and the generic lane drops the gesture. The real mechanism: `gateAnimalFriendship` is `async`, so `tryGateSpell` returns a **Promise** — always truthy — and `gateMetamagic` (`useSpellMetamagicGates.js:435`, `if (handled) return`) early-returns on it. The gesture WAS marked handled; the resolved `false` was simply dropped with nothing rendered. That also explains the honest half (zero spend): the generic slot-paying path was never reached either.

Fix — mirrored the shipped `gateRevivify` zero-corpse denial idiom (the strongest in-file precedent: popup + refuse-must-log audit row + `return true`), with the popup copy following the `gateMageArmor` "nothing expended" family and re-using the service's existing first sentence:

- `src/hooks/combat/spellGates.js` — `gateAnimalFriendship` now also takes `playerStats` + `setPopupHtml` (already in the `tryGateSpell` extra bag). On `beastTargets.length === 0`: renders `{type:'automation_info', name, automationType:'animalFriendship', description: 'No Beast targets available for Animal Friendship. The spell needs a living Beast on the board. No spell slot was expended.'}` and writes exactly one `automation` row `animal_friendship_refused` / `reason:'no_beast'` (description `Animal Friendship refused: no Beast targets are available. Nothing spent.`, the revivify_refused/mage_armor_refused row family; the slug pre-existed on the unpaid-confirm and death-belt lanes of the same spell), then returns `true`. The row is the sole server write — the picker never opens, no slot is reachable. No 2024/5e sibling divergence: gates are dispatch-by-spell-name and ruleset-agnostic; the service copy in `animalFriendshipService.js` stays as the defensive face (unchanged).
- `src/hooks/combat/spellGates.animalFriendship.test.js` — the two stale pins that pinned the SILENT face (`handled === false`, "falls through to generic path" — a false premise given the truthy Promise) replaced by three refusal pins mirroring `spellGates.revivify-refused-row.test.js`: (1) popup + exactly-one row with full byte-shape equality, handled=true, picker never opens; (2) row written even without the popup sink; (3) corpse-only beast board refuses the same way; plus an arm-path control (`addEntry` not called when a live beast arms the picker).

Verification:

- **Live repro (before fix, test-campaign, browser):** zero-beast board (15-PC placeholders), FixtureLandDruid → `[data-testid=castable-row-animal-friendship]` → Cast Spell → popup closes, `.sp-overlay/.popup-modal` census 0, `[role=alert]`/toast census 0, log delta 0, `GET /FixtureLandDruid` stays `{value:null}`. REPRODUCED.
- **Live re-verification (after fix, same steps):** refusal popup mounts verbatim ("No Beast targets available for Animal Friendship. The spell needs a living Beast on the board. No spell slot was expended." + Done), exactly ONE log row `{type:'automation', automationType:'animal_friendship_refused', reason:'no_beast', characterName:'FixtureLandDruid', …Nothing spent.}`, FLD bucket still `{value:null}` (zero spend), overlay drained to 0 on Done.
- **Adjacent-behavior sanity:** EB-joined Wolf on the board → AF `Cast Spell` still arms the `CreatureSelectionModal` picker (beast-only list, CTA `Cast Animal Friendship (1)`), commit runs the NPC auto-save and lands the honest result popup ("No creatures affected by Animal Friendship. 1 creature(s) saved.") — happy lane intact. (The adjudicated save still mounts the stale `Roll Save/Dismiss` prompt with its `pendingSaveListenerPrompts` 404 console line — that is the SEPARATE filed bug `bug-animal-friendship-npc-saveroll-prompt-mounts-stale-after-auto-resolve`, not charged here.)
- **Tests:** `npx vitest run src/hooks/combat/spellGates.animalFriendship.test.js` 10/10; `npx vitest run src/hooks/combat` 260 files / 1945 tests all pass (incl. `spellGates.host-audit.test.js` — arm-path probe unchanged); AF handler + service tests pass. `npm run lint` zero warnings.
- **Cleanup:** browser closed before clears; `POST /admin/clear-change-data` + `/admin/clear-log` (playbook §12 API closeout lane) → GET-verified `{}` / `[]`; Wolf never entered `npcs.json`; `git status --porcelain public/` empty.
