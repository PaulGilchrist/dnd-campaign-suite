// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// fixpass#340/#400/#401/#402 lane: cross-combat same-round collision — the WRAP
// half of the belt-and-suspenders pair. Five player-bucket latch keys were
// absent from BOTH reset lanes, so a combat-A survivor stamp whose round EQUALS
// combat B's round (e.g. {round:1}) reads as SPENT at round 1 of the new combat:
//   interceptionUsedRound   — Interception spend marker (=== leg of isReactionSpent)
//   _extraAttackGrantedTurn — Extra Attack once-per-turn grant (name+round match refuses)
//   _Mage_Slayer_usedRound  — Mage Slayer reaction latch (=== leg of gateNearbySpellCast)
//   _Counterspell_usedRound — Counterspell reaction latch (INVERTED !== leg of
//                             counterspellRoundRefusal)
//   _Guardian_usedRound     — Sentinel Guardian reaction latch (=== leg of
//                             gateGuardianAllyDefense)
// Owned here: PLAYER_ROUND_LATCH_KEYS register + clearPlayerRoundLatches eviction
// at the round-wrap seam ONLY (never a clock — turn-based mandate).
// Seam table vs siblings:
//   player-only guard + '_cunningStrikeCostUsed' companion + rewind-is-not-a-wrap
//     negative → navigationHandlers.mn013-parry-latch.test.js /
//     navigationHandlers.wm008-vex-latch.test.js (family exemplars — not re-proven here)
//   COMBAT-START half (initiative-roll lane, clearPlayerRoundFlags) →
//     initiative-init-rolled-handler.test.jsx
//   per-key FRESH un-stamped reads → interceptionHandler.consumption.test.js,
//     useExtraAttackChain.test.jsx, reactionDamageHandler.test.js,
//     counterSpellHandler.spellBreaker.test.js
// 2026-12-25 pass: 2 → 2 — condensed header; keys parameterized; wrap test
// STRENGTHENED with a second player row (pins that EVERY player re-arms, not
// just the active holder); dropped the '_cunningStrikeCostUsed' assertion (byte-
// identical pin already lives in the mn013 family exemplar).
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

// The five cross-combat collision keys, exactly as registered in
// PLAYER_ROUND_LATCH_KEYS (navigationHandlers.js).
const CROSS_COMBAT_KEYS = [
    'interceptionUsedRound',
    '_extraAttackGrantedTurn',
    '_Mage_Slayer_usedRound',
    '_Counterspell_usedRound',
    '_Guardian_usedRound',
];

describe('cross-combat same-round latches re-arm at the round wrap (fixpass#340/#400/#401/#402)', () => {
    const campaignName = 'test-campaign';
    let combatSummaryRef, roundRef, lastAppliedTurnStartCreatureRef;

    // TWO players + a monster: the wrap loop iterates every creature, so the
    // second player pins that each player row re-arms its own latches (a
    // clear-only-the-active-holder bug would fail), and the monster row — which
    // shares the loop — must never receive any of these writes (player-only guard).
    const baseCombatSummary = {
        round: 1,
        creatures: [
            { name: 'EvasiveFighter', type: 'player' },
            { name: 'Karaige', type: 'player' },
            { name: 'GoblinSentinel', type: 'monster' },
        ],
    };

    const writesFor = (key) =>
        runtimeState.setRuntimeValue.mock.calls.filter(([, writtenKey]) => writtenKey === key);

    beforeEach(() => {
        vi.clearAllMocks();
        // Strict read fake (mn013 template): the whole off-enforcement seam reads
        // exactly two keys — the L5-001 enforcement flag (null ⇒ off ⇒ zero
        // turnState writes; also gates drainRoundWrapClocks) and 'pendingOAs'
        // (turn-seam OA drop guard, campaign-scoped — null ⇒ empty bucket ⇒ zero
        // writes). Anything else throws: the latch re-arm must be an UNCONDITIONAL
        // seam write, never a read-then-decide on a latch key.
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

    it('round-wrap: evicts every survivor latch for EACH player with exactly one null write; the monster row is skipped', async () => {
        // Collision narrative: a combat-A survivor stamp whose round EQUALS the
        // round this wrap is leaving ({round:1} at the round-1 wrap) rides into
        // the seam un-evicted pre-fix — exact-byte assertions below are the
        // eviction (fail pre-fix: the filters see zero writes).
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'EvasiveFighter', roundIncrement: true });

        await makeHandler()();

        // Exact bytes + exact count per key: every latch is re-armed once PER
        // PLAYER, to null, campaign-scoped (creatures iterate in fixture order) —
        // and the monster never receives the same-key write.
        for (const key of CROSS_COMBAT_KEYS) {
            expect(writesFor(key)).toEqual([
                ['EvasiveFighter', key, null, campaignName],
                ['Karaige', key, null, campaignName],
            ]);
        }
    });

    it('non-wrap step: writes NONE of the keys for any creature (the survivor latches persist to the wrap)', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'GoblinSentinel', roundIncrement: false });

        await makeHandler()();

        // Byte-level filter over ALL creatures: a stray clear aimed at the
        // incoming creature fails here too, not just one aimed at the holder.
        for (const key of CROSS_COMBAT_KEYS) {
            expect(writesFor(key)).toEqual([]);
        }
    });
});