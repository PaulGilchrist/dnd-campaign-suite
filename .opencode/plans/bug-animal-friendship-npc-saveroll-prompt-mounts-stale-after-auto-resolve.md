# Animal Friendship (and the createSaveListener+auto-roll family): NPC save prompt mounts still-interactive AFTER the engine auto-resolved the save

## Summary

When Animal Friendship targets an NPC beast, the handler auto-rolls the creature's save and applies the outcome (charm landed, rows written, slot paid) — yet the `SavePromptModal` for that same save mounts (and DWELLS) fully interactive with `Roll Save`/`Dismiss`. Pressing `Roll Save` re-rolls a fresh, contradictory adjudication face on screen ("SAVE SUCCESS — Total: 20 vs DC 17" next to a result popup that honestly says "Wolf is Charmed"), while Done/Dismiss write zero rows. The GM is invited to re-adjudicate a save the engine already settled, with a visible face that contradicts the applied state.

## Steps to reproduce

1. In `test-campaign`, join a **Wolf** via the Encounter Builder (search `Wolf` → `input.monster-checkbox[aria-label="Select Wolf"]` → `Join Encounter`); auto-lands on Initiative, board = 15 PCs + Wolf (npc, type `npc` in cs).
2. Switch the active character to **FixtureLandDruid** (lv20, rules 2024 — `Animal Friendship` is on disk `spells[]`, zero rig).
3. Sheet → Actions grid `[data-testid="castable-row-animal-friendship"]` → detail popup (full 1–9 ladder `Level N · K target(s) · M slots`, Level 1 pre-checked) → `Cast Spell`.
4. The beast-gated `CreatureSelectionModal` mounts listing ONLY `Wolf` (PCs filtered out) → tick Wolf → `Cast Animal Friendship (1)`.
5. Do NOT touch anything for ~1–2 s. The slot is already paid, the log already shows the adjudicated save, and the result popup already reads `Animal Friendship affects 1 creature(s). 0 creature(s) saved. Wolf is Charmed by Animal Friendship.` — but the mounted `Saving Throw Required` overlay still shows **interactive `Roll Save` / `Dismiss` buttons** (verified at +1.5 s, 2/2).
6. Press `Roll Save` → the result card can print a CONTRADICTORY outcome (observed: `SAVE SUCCESS — Total: 20 vs DC 17, d20 (19) + 1` — a real roll, the forced-die seam was already consumed by the auto-roll) while the wolf's bucket keeps `activeConditions:["charmed"]` from the FAILURE. `Done` writes zero log rows. Alternatively press `Dismiss` → silently closes, zero rows, zero acknowledgment of the already-applied charm.

## Expected behavior

Consistent with the sibling NPC auto-resolve law (Blindness/Deafness `handleApplyOverride` isNpc branch resolves SYNCHRONOUSLY with no save prompt at all — run AG witness): once `rollSaveForCreature` + `dispatchSaveResult` have settled the NPC's save, the prompt should either not mount, or mount in its already-resolved result-card face (the replay shape `06c1d9efa` made trustworthy for reload-replayed prompts — mounting consumer adopts the booked `saveResult-<T>-<id>` arrival). It must never present `Roll Save`/`Dismiss` for an adjudicated save — that invites a second, contradictory adjudication.

## Actual behavior

Both casts (lv1 and lv2 upcast, two independent prompts) showed, ~1.5 s after Confirm:
- server truth: `save_result` row `Wolf failed WIS save (DC 17, rolled 1 +1 = 2)`, `condition` row `Condition Applied for Wolf — Charmed`, caster-bucket `pendingExpirations` `{charmed, expiryRounds:14400, until:'longRest'}` clock, slot paid at the correct rung (lv1 3→2 then lv2 3→2);
- client face: `Saving Throw Required / Wolf must make a WIS saving throw. DC 17 / WIS +1 = +1 / No damage on successful save` with ENABLED `Roll Save` and `Dismiss`.
- Repro 1 re-roll face: `SAVE SUCCESS Total: 20 vs DC 17 d20 (19) + 1` → Done → zero log rows, charm untouched (inert but misleading).
- Repro 2 Dismiss → zero log rows (no `dismissed — no effect` audit row either).
- Secondary noise: each commit produced one console 404 line `GET /api/campaigns/test-campaign/pendingSaveListenerPrompts` (absent bucket key, app-fired during the prompt/dismiss-hygiene lane — `SavePromptModal.jsx:1124` cites this bucket; the GET honestly 404s but logs a console ERROR every cast).

## Likely location

Confident on mechanism, from the handler source + live witness: `src/services/automation/handlers/spells/animalFriendshipHandler.js` `handle()` — per target it calls `createSaveListener(...)` (spellGates/savePrompt arrival-key lane, which mounts `src/components/common/SavePromptModal.jsx` via the store echo) and then, ~synchronously, the `creature.type === 'npc'` branch runs `rollSaveForCreature(...)` + `dispatchSaveResult(...)`; the promise resolves, consequences apply — but the modal mounts ~300 ms later off the SSE echo and never replays the booked result (the local `window` `save-result` CustomEvent fired BEFORE mount; the mount-time arrival-key adoption path evidently doesn't cover this producer). Family risk by code census (same `createSaveListener` + `rollSaveForCreature` pairing — NOT all live-verified): `banishmentHandler.js`, `compulsionHandler.js`, `dominateHandler`/`charmSpellUtils.js`, `imprisonmentHandler.js`. The 06c1d9efa replay-consumer (`savePromptConsequence.js`) is the shipped precedent for mount-time result adoption.

## Suggested fix

First check `SavePromptModal.jsx` mount path: when it arms from a `savePrompt-<T>-<id>` arrival key, also probe/subscribe the paired `saveResult-<T>-<id>` booking (the replay lane already re-mounts resolved prompts honestly per run AH) and, if a booked result exists, render the result-card face directly (Roll Save/Dismiss never armed). Alternatively, on the producer side, don't create the listener for an NPC the auto-roll will immediately settle (mirror the B/D synchronous NPC branch). The family handlers listed above should be covered by whichever seam is fixed (prefer the modal — one seam, all producers). Also gate or swallow the `pendingSaveListenerPrompts` GET 404 console noise (treat absent-key as empty).

## Severity

Minor UX issue — no data corruption observed (the re-roll and Dismiss are write-inert), but it presents a GM-facing adjudication control that contradicts the settled game state on every NPC-targeted cast of an entire spell family; a GM who trusts the prompt face would believe the charm failed while the wolf is charmed on the board and store.
