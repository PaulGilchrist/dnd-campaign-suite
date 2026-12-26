// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression (bug-round-reuse-after-clear-drops-once-per-turn-riders): the
// once-per-turn latches stamp the BARE combatSummary.round number, and the
// round-wrap re-arm only ever expires a stamp via the `currentRound > stamp`
// comparison — the stamp itself survives. Initiative "Clear" RESETS the round
// to 1 (CLA-100 new-combat seam), so a leftover `{round:1}` stamp ALIASES the
// new combat's first round and checkOncePerTurnWithSkip silently drops the
// rider (Shield Bash prompt / Charge chooser never arm, zero rows). These pins
// replay that exact fingerprint against an in-memory store fake and lock the
// clearCombatLatches eviction that fixes it.
// Logic-level pins ONLY (fingerprint, eviction-predicate scope, audit row,
// zero-write path, invalid rosters). The one-merged-write wire shape is pinned
// end-to-end in oncePerTurn.clearCombatLatches.singleWrite.test.js; the
// Clear-seam caller wiring in components/initiative/createCreatureHandlers.*.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory runtime-store fake so the REAL latch functions (setSkipFlag →
// checkOncePerTurnWithSkip → clearCombatLatches) run end-to-end.
const { stores } = vi.hoisted(() => ({ stores: new Map() }));
function storeOf(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
}

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => {
        const value = storeOf(name).get(key);
        return value === undefined ? null : value;
    }),
    setRuntimeValue: vi.fn((name, key, value) => { storeOf(name).set(key, value); }),
    // Real-behavior fake of the merged-write lane clearCombatLatches uses:
    // one call mirrors ALL properties of one creature in a single write.
    setRuntimeBatch: vi.fn((name, properties) => {
        for (const [key, value] of Object.entries(properties)) storeOf(name).set(key, value);
    }),
    getRuntimeKeysByPrefix: vi.fn((name, prefix) =>
        Array.from(storeOf(name).keys()).filter((key) => key.startsWith(prefix))),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

import {
    checkOncePerTurn,
    checkOncePerTurnWithSkip,
    markOncePerTurn,
    setSkipFlag,
    clearCombatLatches,
} from './oncePerTurn.js';
import * as damageUtils from '../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const HOLDER = { name: 'EvasiveFighter' };

function mockRound(round) {
    damageUtils.getCombatContext.mockResolvedValue({ round, activeCreatureName: HOLDER.name });
}

beforeEach(() => {
    vi.clearAllMocks();
    stores.clear();
});

describe('clearCombatLatches — round-reuse-after-Clear regression', () => {
    it('replays the bug fingerprint: stale round-1 stamps suppress in the NEW combat round 1 until the Clear seam evicts them', async () => {
        // Old combat, round 1: Charge chooser Cancel stamps the skip latch and
        // Shield Bash stamps its used latch…
        mockRound(1);
        await setSkipFlag('_Charge_Attack_skippedRound', HOLDER, CAMPAIGN);
        await markOncePerTurn('Shield Bash', '_Shield_Bash_usedRound', HOLDER, CAMPAIGN);

        // …and suppression WITHIN the stamped round is correct by design.
        const skipLane = await checkOncePerTurnWithSkip('Charge Attack', '_Charge_Attack_usedRound', '_Charge_Attack_skippedRound', HOLDER, CAMPAIGN);
        expect(skipLane?.payload?.description).toContain('was not used this turn');
        const usedLane = await checkOncePerTurn('Shield Bash', '_Shield_Bash_usedRound', HOLDER.name, CAMPAIGN);
        expect(usedLane?.payload?.description).toContain('once per turn');

        // Clear resets combatSummary.round back to 1 — the collision that
        // SILENTLY dropped both riders pre-fix (stamps still block).
        mockRound(1);
        expect(await checkOncePerTurnWithSkip('Charge Attack', '_Charge_Attack_usedRound', '_Charge_Attack_skippedRound', HOLDER, CAMPAIGN)).not.toBeNull();
        expect(await checkOncePerTurn('Shield Bash', '_Shield_Bash_usedRound', HOLDER.name, CAMPAIGN)).not.toBeNull();

        // The Clear seam evicts the closing board's latches → both lanes re-arm.
        expect(clearCombatLatches(CAMPAIGN, [HOLDER.name])).toBe(2);
        expect(await checkOncePerTurnWithSkip('Charge Attack', '_Charge_Attack_usedRound', '_Charge_Attack_skippedRound', HOLDER, CAMPAIGN)).toBeNull();
        expect(await checkOncePerTurn('Shield Bash', '_Shield_Bash_usedRound', HOLDER.name, CAMPAIGN)).toBeNull();
    });

    it('evicts the whole round-stamp family (players AND monsters, case-insensitive) and leaves every non-round key untouched', () => {
        const stamps = {
            _Shield_Bash_usedRound: { round: 3, activeCreature: 'EvasiveFighter' },
            _Charge_Attack_skippedRound: { round: 3, activeCreature: 'EvasiveFighter' },
            _Cleave_UsedRound: 3,
            _cunningStrikeSkippedRound: { round: 3, activeCreature: 'EvasiveFighter' },
            actionSurgeUsedThisRound: 3,
            _PsychicBlade_attack_round: 3,
        };
        for (const [key, value] of Object.entries(stamps)) storeOf('EvasiveFighter').set(key, value);
        // Re-joined same-named MONSTER re-collides on the reset round.
        storeOf('Goblin').set('_Shield_Bash_usedRound', { round: 1, activeCreature: 'Goblin' });
        // Non-round keys — booleans and stamp-shaped markers that re-arm on
        // their own seams — cannot alias via round reuse: byte-untouched.
        const keep = {
            currentHitPoints: 10,
            activeConditions: ['prone'],
            dreadAmbushSpeedActive: true,
            _radiantSoul_EvasiveFighter_oncePerTurn: true,
            _shieldBashBaseAttack: { attackerName: 'EvasiveFighter' },
            _recklessAttack_offeredThisTurn: { round: 1, activeCreature: 'EvasiveFighter' },
        };
        for (const [key, value] of Object.entries(keep)) storeOf('EvasiveFighter').set(key, value);

        expect(clearCombatLatches(CAMPAIGN, ['EvasiveFighter', 'Goblin'])).toBe(7);

        for (const key of Object.keys(stamps)) {
            expect(storeOf('EvasiveFighter').get(key)).toBeNull();
        }
        expect(storeOf('Goblin').get('_Shield_Bash_usedRound')).toBeNull();
        for (const [key, value] of Object.entries(keep)) {
            expect(storeOf('EvasiveFighter').get(key)).toEqual(value);
        }
    });

    it('logs one audit row only when latches were actually evicted', async () => {
        // Nothing stamped ⇒ zero writes, zero rows (byte-identical Clear).
        expect(clearCombatLatches(CAMPAIGN, ['EvasiveFighter', 'Goblin'])).toBe(0);
        expect(runtimeState.setRuntimeBatch).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();

        storeOf('EvasiveFighter').set('_Shield_Bash_usedRound', { round: 1, activeCreature: 'EvasiveFighter' });
        storeOf('EvasiveFighter').set('_Charge_Attack_skippedRound', { round: 1, activeCreature: 'EvasiveFighter' });
        expect(clearCombatLatches(CAMPAIGN, ['EvasiveFighter'])).toBe(2);

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            type: 'automation',
            automationType: 'new_combat_latch_reset',
            description: 'Combat board cleared: 2 once-per-turn latches from the previous combat evicted.',
        });
    });

    it('tolerates empty/invalid rosters without writing', () => {
        expect(clearCombatLatches(CAMPAIGN, undefined)).toBe(0);
        expect(clearCombatLatches(CAMPAIGN, [null, ''])).toBe(0);
        expect(clearCombatLatches(null, ['EvasiveFighter'])).toBe(0);
        expect(runtimeState.setRuntimeBatch).not.toHaveBeenCalled();
    });
});