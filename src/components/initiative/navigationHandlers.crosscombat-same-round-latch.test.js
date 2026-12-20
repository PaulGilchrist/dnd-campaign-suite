// @maintained-by-ai 2026-12-16
// fixpass#340 lane: cross-combat same-round collision — PLAYER_ROUND_LATCH_KEYS
// wrap re-arm for the player-bucket latches that were absent from BOTH reset
// lanes (mn013-parry-latch template — ticket-distinct seams only):
//   interceptionUsedRound (interceptionHandler.js USED_ROUND_KEY) — 2024
//     Interception reaction spend marker {round, activeCreature,
//     lastAttackTimestamp}, "one Reaction per round (spent until your next
//     turn)". A reset-miss survivor {round:1} from combat A EQUALS combat B's
//     round 1 and reads as SPENT through the === leg of isReactionSpent; the
//     FRESH read of the post-reset null is pinned UNMODIFIED in
//     interceptionHandler.consumption.test.js ("marks the reaction consumed"
//     runs off a null mark).
//   _extraAttackGrantedTurn (useExtraAttackChain.js) — Extra Attack's
//     once-per-turn grant {round, activeCreature}; same collision (the grant
//     refused at round 1 of combat B when the survivor's creature name
//     matches); the null-latch grant path is pinned UNMODIFIED in
//     useExtraAttackChain.test.jsx.
//   _Mage_Slayer_usedRound (reactionDamageHandler.js MAGE_SLAYER_ROUND_KEY,
//     landed fixpass#399, registered fixpass#400) — Mage Slayer's
//     once-per-round reaction latch (creature_within_5ft_casts_spell trigger),
//     W11(a)-converged {round, activeCreature} record stamp; a combat-A
//     round-1 survivor EQUALS combat B's round 1
//     and reads as SPENT through the === leg of gateNearbySpellCast; the FRESH
//     un-stamped read is pinned UNMODIFIED in reactionDamageHandler.test.js
//     ("a nearby spell cast fires the reaction…" runs off the absent latch).
//   _Counterspell_usedRound (counterSpellHandler.js, the CLA-322 stamp,
//     registered fixpass#401) — Counterspell's once-per-round reaction latch,
//     {round, activeCreature} record stamp (markOncePerTurn); the IDENTICAL
//     collision through the INVERTED
//     `usedRound !== currentRound` leg of counterspellRoundRefusal (a combat-A
//     round-1 survivor falsely refuses round 1 of combat B); the FRESH
//     un-stamped read is pinned UNMODIFIED in
//     counterSpellHandler.spellBreaker.test.js ("stamps the reaction-spent
//     latch when triggered in a fresh round" runs off the null mark).
//   _Guardian_usedRound (reactionDamageHandler.js GUARDIAN_ALLY_DEFENSE_ROUND_KEY,
//     the #402 gate's landed latch, registered fixpass#402 follow-on 1) — the
//     2024 Sentinel Guardian's once-per-round reaction latch
//     (creature_disengages_or_hits_other_within_5ft trigger), W11(a)-converged
//     {round, activeCreature} record
//     stamp; the IDENTICAL collision through the === leg of
//     gateGuardianAllyDefense (a combat-A round-1 survivor reads as SPENT at
//     round 1 of combat B); the FRESH un-stamped read is pinned UNMODIFIED in
//     reactionDamageHandler.test.js ("a nearby creature hitting a target other
//     than the holder fires the reaction…" runs off the absent latch).
// Owned here — the WRAP half of the belt-and-suspenders pair:
//   register: PLAYER_ROUND_LATCH_KEYS lists every family key (navigationHandlers.js)
//   clear:    clearPlayerRoundLatches() nulls every family key (plus
//             '_cunningStrikeCostUsed' → 0); runRoundWrapHousekeeping() calls
//             it ONLY under the `creature.type === 'player'` guard and only on
//             the roundIncrement seam — the player-only guard and the
//             rewind-no-housekeeping negative are pinned in the mn013
//             exemplar / wm008 twin for the family; re-proven here per key.
// The COMBAT-START half (the collision's actual window — initiative roll at
// round 1) is pinned in initiative-init-rolled-handler.test.jsx
// (clearPlayerRoundFlags) — its #340 pin covers the pair above; the #400 key's
// roll-lane null rides the same clearPlayerRoundFlags batch (a per-key pin in
// that lane is a follow-on — outside fixpass#400's fence); fixpass#402
// follow-on 1 landed that per-key pin for _Guardian_usedRound.
// Turn-based mandate: the re-arm rides the forward round-wrap seam ONLY — never a clock.
// 2026-12-17 pass (fixpass#400): 2 → 2 — extended IN PLACE (no new tests):
// _Mage_Slayer_usedRound (the fixpass#399 Mage Slayer latch, registered at
// #400 — the same cross-combat same-round face) joined both rows: the wrap
// eviction pin (exact null write) + the non-wrap zero-write negative.
// 2026-12-17 pass (fixpass#401): 2 → 2 — extended IN PLACE (no new tests):
// _Counterspell_usedRound (the CLA-322 Counterspell latch, registered at
// #401 — the identical cross-combat same-round face through the inverted
// !== reader) joined both rows.
// 2026-12-17 pass (fixpass#402 follow-on 1): 2 → 2 — extended IN PLACE (no
// new tests): _Guardian_usedRound (the #402 gate's landed Guardian latch,
// registered at the latch's own dispatch — the IDENTICAL cross-combat
// same-round face through the === reader) joined both rows.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNextCreatureHandler } from './navigationHandlers.js';
import * as initiativeService from '../../services/encounters/initiativeService.js';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/encounters/initiativeService.js', () => ({
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
}));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    clearPerRoundMajestyTrackers: vi.fn(),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(() => Promise.resolve()),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

describe('fixpass#340/#400/#401/#402 cross-combat same-round latches re-arm at round wrap (Interception reaction + Extra Attack grant + Mage Slayer reaction + Counterspell reaction + Guardian reaction)', () => {
    const campaignName = 'test-campaign';
    let combatSummaryRef, roundRef, lastAppliedTurnStartCreatureRef;

    // Player holder + a monster row: the monster shares the wrap loop but must never
    // reach clearPlayerRoundLatches (player-only guard).
    const baseCombatSummary = {
        round: 1,
        creatures: [
            { name: 'EvasiveFighter', type: 'player' },
            { name: 'GoblinSentinel', type: 'monster' },
        ],
    };

    // Byte-level filters over ALL store writes, one per fixed key: any stray
    // write (any creature, any value, any count) fails — the exact-byte equality
    // pins the clear byte null, falsifiably distinct from the survivor stamp the
    // handlers write ({round, activeCreature, …} for interceptionUsedRound /
    // {round, activeCreature} for _extraAttackGrantedTurn and — W11(a)
    // converged — _Mage_Slayer_usedRound, _Counterspell_usedRound and
    // _Guardian_usedRound).
    const interceptionWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === 'interceptionUsedRound');
    const extraAttackWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_extraAttackGrantedTurn');
    const mageSlayerWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_Mage_Slayer_usedRound');
    const counterspellWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_Counterspell_usedRound');
    const guardianWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_Guardian_usedRound');

    beforeEach(() => {
        vi.clearAllMocks();
        // Fresh default each test (mn013 template). Strict read fake: the whole
        // off-enforcement seam reads exactly two keys — the L5-001 enforcement
        // flag (null ⇒ off ⇒ zero turnState writes) and 'pendingOAs' (the
        // turn-seam OA drop guard, off-lane — null ⇒ empty bucket ⇒ zero
        // writes). Anything else throws: the latch re-arm must be an
        // unconditional seam write, never a read-then-decide on the latch key.
        runtimeState.getRuntimeValue.mockImplementation((owner, key) => {
            if (owner === 'campaign' && (key === 'enforcement' || key === 'pendingOAs')) return null;
            throw new Error(`unexpected getRuntimeValue(${owner}, ${key})`);
        });
        combatSummaryRef = { current: { ...baseCombatSummary } };
        roundRef = { current: 1 };
        lastAppliedTurnStartCreatureRef = { current: null };
    });

    function makeHandler() {
        return createNextCreatureHandler({
            combatSummaryRef,
            activeCreatureName: 'EvasiveFighter',
            campaignName,
            characters: [{ name: 'EvasiveFighter', computedStats: { hitPoints: 112 } }],
            roundRef,
            lastAppliedTurnStartCreatureRef,
            setCombatSummary: vi.fn(),
            setActiveCreatureName: vi.fn(),
            setRuntimeStateTick: vi.fn(),
        });
    }

    it('round-wrap: evicts EVERY survivor latch for the player with exactly one null write each; the monster row is skipped', async () => {
        // Collision narrative: a combat-A survivor stamp whose round EQUALS the
        // round this wrap is leaving ({round:1} at the round-1 wrap) would ride
        // into the seam un-evicted pre-fix — the exact bytes below are the
        // eviction (fails pre-fix: the filters see zero writes).
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'EvasiveFighter', roundIncrement: true });

        await makeHandler()();

        // Exact bytes + exact count (#786/#744): each latch is re-armed once,
        // to null, campaign-scoped — and the monster never receives the same-key writes.
        expect(interceptionWrites()).toEqual([['EvasiveFighter', 'interceptionUsedRound', null, campaignName]]);
        expect(extraAttackWrites()).toEqual([['EvasiveFighter', '_extraAttackGrantedTurn', null, campaignName]]);
        expect(mageSlayerWrites()).toEqual([['EvasiveFighter', '_Mage_Slayer_usedRound', null, campaignName]]);
        expect(counterspellWrites()).toEqual([['EvasiveFighter', '_Counterspell_usedRound', null, campaignName]]);
        expect(guardianWrites()).toEqual([['EvasiveFighter', '_Guardian_usedRound', null, campaignName]]);
        // Whole-function guard, not just these keys: the companion reset of
        // clearPlayerRoundLatches targets the player alone (mn013 twin).
        expect(runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_cunningStrikeCostUsed'))
            .toEqual([['EvasiveFighter', '_cunningStrikeCostUsed', 0, campaignName]]);
    });

    it('non-wrap step: writes NONE of the keys for any creature (the survivor latches persist to the wrap)', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'GoblinSentinel', roundIncrement: false });

        await makeHandler()();

        // Byte-level filter over ALL creatures: a stray clear aimed at the incoming
        // creature fails here too, not just one aimed at the holder.
        expect(interceptionWrites()).toEqual([]);
        expect(extraAttackWrites()).toEqual([]);
        expect(mageSlayerWrites()).toEqual([]);
        expect(counterspellWrites()).toEqual([]);
        expect(guardianWrites()).toEqual([]);
    });
});
