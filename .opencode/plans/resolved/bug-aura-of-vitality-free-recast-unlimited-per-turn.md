# Bug: Aura of Vitality free recast is unlimited within one turn — the declared once-per-turn gate is never enforced

## Summary
The Aura of Vitality picker copy promises "While concentrating on this spell, you can free cast it again **once per turn** to heal another creature," but the free-cast lane (`auraOfVitalityFreeCast`) latches on nothing but the caster's `aura_of_vitality` targetEffect row. Every recast while the aura exists commits with `Free Cast — no spell slot consumed` — live-proved: a paid activation plus **two consecutive free 2d6 heals in the same turn** (same `activeCreatureName` throughout), healing 30 HP total for one 3rd-level slot. The app already enforces once-per-turn/round latches for sibling self-heal lanes (`fortified_health` `_fortifiedHealth_usedRound`, `automationPassives.js:147-160`), so the gate is implementable and simply missing here.

## Steps to reproduce
1. In `test-campaign`, mount the Initiative board with at least one monster (any board).
2. On a sheet with **Aura of Vitality** (2024 spell list; QA granted it to ElderPaladin via `spells:["Aura of Vitality"]` + full reload): cast it (pay the lv3 slot) on a wounded PC — activation heals + stamps the caster `aura_of_vitality` te row + concentration.
3. Immediately re-click the `Aura of Vitality` spell row: the detail popup shows `Free Cast — no spell slot consumed`. Pick any target, commit — heals free (expected: first recast of the turn).
4. WITHOUT advancing the turn (never press `Next →`), re-click the row a third time: the popup STILL shows `Free Cast — no spell slot consumed`. Commit again.
5. Read `GET /api/campaigns/test-campaign/change-data` and the log.

## Expected behavior
The SECOND recast in the same turn (third cast overall, after the paid activation) should stop being free: either the popup drops the `Free Cast` banner and charges a slot, or the picker gates the recast with the app's once-per-turn refusal face (the `fortified_health` once-per-round latch is the in-repo precedent). `activeCreatureName` never moved, so all three casts are the same turn under any turn definition.

## Actual behavior
Witnessed live 2026-12-06 on HEAD `07a3c28e0` (active creature `Bugbear` for all legs):
- Paid activation: `spell_slots_level_3` 3→2, `FixtureFighter5e heals 5 HP (35/52 HP)`.
- Recast #1 (same turn): popup `Free Cast — no spell slot consumed`, commit → `AasimarTest heals 6 HP (106/143 HP)`, slots stay 2.
- Recast #2 (same turn): popup again `Free Cast — no spell slot consumed`, commit → `AasimarTest heals 9 HP (115/143 HP)`, slots STILL 2.

No refusal, no counter, no console noise — unlimited 2d6 free heals per turn while concentration holds.

## Likely location
Confident on the mechanism, guessed on the right seam. `src/services/rules/spells/spellPreparationService.js:379-383` — `auraOfVitalityFreeCast` returns true whenever a caster-targeted `aura_of_vitality` te row exists; no turn/round key is consulted anywhere on the lane (`src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js:353` registry entry and `src/services/automation/handlers/buffs/auraOfVitalityHandler.js` carry no latch). The turn authority exists app-wide: `__initiative__.lastAppliedTurnStartCreature` ("<round>:<name>", navigationHandlers.js:210-219) is exactly the key a per-turn latch can derive from, and `_fortifiedHealth_usedRound` shows the established latch idiom.

## Suggested fix
Latch the free recast per turn: stamp a caster-bucket key (e.g. `_auraOfVitalityFreeUsedTurn = "<round>:<activeCreature>"` from the turn-walk authority, or the current round) at the free commit in `auraOfVitalityHandler.js`; while it matches the live turn value, `auraOfVitalityFreeCast` (or the popup presentation in the sheet) must fall back to the PAID lane (or refuse with the existing refusal-face idiom). Pin with an `isFreeCastAuthorized.test.js` gate leg (activation free, first recast free, second same-turn recast NOT free, next turn free again). Watch the byte-pinned gate #13 law (`'campaign'` tier reader) when editing.

## Severity
Broken feature / rules-economy integrity: the spell's core resource constraint is unenforced, letting any concentration-caster convert one slot into unlimited 2d6 heals per turn. (No crash; all writes themselves are honest and attributable.)

## Resolution (2026-12-06, fixer run)

**COMMIT SUMMARY:** Fixed: the Aura of Vitality free-recast lane now carries the once-per-turn latch its own picker copy promises. A free recast stamps the caster's `_auraOfVitalityFree_usedRound` = `{round, activeCreature}` (the `fortified_health`/`markOncePerTurn` idiom); while that stamp matches the live combatSummary round, `auraOfVitalityFreeCast` returns false so the next same-round cast drops the `Free Cast — no spell slot consumed` banner and pays a lv3 slot. Round wrap re-arms; board-Clear/round-wrap/initiative-roll/long-rest evictions ride the established latch lists. Verified live end-to-end + 11-row regression suite.

**Confirmed live first** (HEAD `07a3c28e0` + sibling `8d1c18a30`, dev pair :5173): paid activation `spell_slots_level_3` 3→2 on ElderPaladin (cold-granted `spells:["Aura of Vitality"]`, restored after), then TWO consecutive same-round free recasts — popup showed `Free Cast — no spell slot consumed` both times, slots stayed 2, heals 9 + 12 HP. Exactly the reported face.

**Root cause** matched the bug file's diagnosis: `auraOfVitalityFreeCast` (`spellPreparationService.js`) latched on nothing but the caster's `aura_of_vitality` targetEffect row; the turn/round key was never consulted anywhere on the lane. Book ground truth (2024 spells.json, the ONLY ruleset with the spell — 5e census proved absent): one paid lv3 activation, then one 2d6 expenditure per turn — so the fix gates PAYMENT at once-per-round (the app's established once-per-turn definition, `oncePerTurn.js` header doctrine).

**Changes:**
- `src/services/rules/spells/spellPreparationService.js`
  - New `auraOfVitalityFreeRecastLatchBlocks(playerName, campaignName)` — caster-store read of `_auraOfVitalityFree_usedRound`, blocks via `!(currentRound > stored.round)` against the live `getCombatSummary(campaign).round` (the `fortifiedHealthLatchBlocks` idiom, `automationPassives.js:157-163`; short-circuits before any combat-data read when no stamp exists, preserving the gate-#13 zero-writes/no-cs-consult oracle laws and the byte-pinned exactly-one `['campaign','targetEffects',campaign]` read census).
  - `auraOfVitalityFreeCast` — after the aura-row allow, returns `!latchBlocks`: blocked verdict is a bare `false`, the scan continues, and the cast falls back to the PAID lane (banner off, slot consumed) — the Expected face, no new refusal type invented.
  - `consumeFreeCast` — stamps `{round: live round, activeCreature: caster}` on the caster's own store (markOncePerTurn shape, FT-082: never the cs.activeCreatureName mirror) when the free authorization came through the aura lane (exact same predicate re-checked; activation casts and every other free-cast lane stamp zero). The paid fallback never re-stamps, so the free allowance can't be pushed forward.
- Eviction lists (mirroring `_fortifiedHealth_usedRound` exactly): `_auraOfVitalityFree_usedRound` added to `navigationHandlers.js PLAYER_ROUND_LATCH_KEYS` (round wrap), `useInitiativeEffects.js ONCE_PER_TURN_TRACKER_KEYS` (initiative roll), `restRules-constants.js LONG_REST_RESOURCES`. Board Clear needs no list entry — the key's `usedRound` suffix rides `clearCombatLatches`' `/round$/i` census.
- New test: `src/services/rules/spells/spellPreparationService.auraOfVitalityFreeRecastLatch.test.js` (11 rows, quickRitual-suite mock family, disk-drift-throw AoV census incl. the 5e-absent pin): gate legs activation-not-free / first recast free / second same-round NOT free / next round free again / stale-low round stays blocked / case-insensitive quirk survives the latch / caster-keyed single read; consume legs stamp exact-of-1 `{round, activeCreature}`, paid fallback exact-of-1 slot write with latch untouched, round-wrap re-arm + re-stamp, and the fix#341(a) refuted-flag LOUD-and-pays leg.

**Verification:**
- `npx vitest run` new file: 11/11 green. Touched folders: `src/services/rules/spells` + `rules/effects` 162 files/1602 tests green; `src/components/initiative` + `useInitiativeEffects.test.js` + `automation/handlers/buffs` 186/1707 green; `src/hooks/combat` 262/1952 green (sibling aura-of-vitality suites included). `npm run lint` zero warnings; `no-timers-guard` OK (latch compares round numbers — zero clock).
- Live re-run of the original repro post-fix: recast #1 (fresh) → banner shown, committed free, slots stay 2, change-data shows `ElderPaladin._auraOfVitalityFree_usedRound = {round:1, activeCreature:"ElderPaladin"}`. Recast #2 WITHOUT pressing `Next →` → **banner absent**, popup shows `Slots Remaining: 2 slots`, commit consumed the slot (2→1) and healed. Round-wrap rig (scoped PATCH `combatSummary.round` 1→2): banner returns, commit free (slots stay 1), heal `AasimarTest heals 7 HP (107/143 HP)` logged with the spell + ability_use trio, latch re-stamped `{round:2}`. Adjacent sanity: activation/paid-lane, concentration maintained, log rows honest throughout.
- Cleanup: browser closed before clears; `change-data {}` + `log []` + store files ABSENT (GET-verified); ElderPaladin cold-restored byte-exact (md5 `6e4341e4242234fd9178a9cc3a3171c7`, the run-BK registry pin); zero changes under `public/`.

