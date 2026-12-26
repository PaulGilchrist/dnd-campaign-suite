// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-15
// Deterministic unit tests for the once-per-turn latch contract (FT-082:
// re-arm is round-scoped off the holder's own store, never the stale
// cs.activeCreatureName mirror). Stable pure behaviour — no app churn needed.
// Companion coverage: oncePerTurn.clearCombatLatches*.test.js own the
// Clear-seam eviction; stalkersFlurry.test.js owns the lane-level round-trip.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

import {
    checkOncePerTurn,
    checkOncePerTurnWithSkip,
    markOncePerTurn,
    setSkipFlag,
    clearSkipFlag,
} from './oncePerTurn.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../rules/combat/damageUtils.js';

const CAMPAIGN = 'test-campaign';
const PLAYER_STATS = { name: 'TestCharacter' };

function mockCombatContext(ctx) {
    damageUtils.getCombatContext.mockResolvedValue(ctx);
}

beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
});

// ── checkOncePerTurn ───────────────────────────────────────────

describe('checkOncePerTurn', () => {
    it('returns null when no stored value, reading the latch from the holder\'s own store', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'TestCharacter' });

        const result = await checkOncePerTurn('Cunning Strike', '_CunningStrike_usedRound', 'TestCharacter', CAMPAIGN);

        expect(result).toBeNull();
        // FT-082: the read is scoped to the characterName store, not the mirror.
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
            'TestCharacter',
            '_CunningStrike_usedRound'
        );
    });

    it('returns the once-per-turn popup when the stored round is the current round', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'OtherCreature' });
        runtimeState.getRuntimeValue.mockReturnValue({ round: 3, activeCreature: 'TestCharacter' });

        const result = await checkOncePerTurn('Cunning Strike', '_CunningStrike_usedRound', 'TestCharacter', CAMPAIGN);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cunning Strike',
                description: 'Cunning Strike can only be used once per turn.',
            },
        });
    });

    it('treats a null combat context as round 1 and blocks a round-1 stamp', async () => {
        damageUtils.getCombatContext.mockResolvedValue(null);
        runtimeState.getRuntimeValue.mockReturnValue({ round: 1, activeCreature: 'TestCharacter' });

        const result = await checkOncePerTurn('Feature', '_key', 'TestCharacter', CAMPAIGN);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Feature',
                description: 'Feature can only be used once per turn.',
            },
        });
    });
});

// ── checkOncePerTurnWithSkip ───────────────────────────────────

describe('checkOncePerTurnWithSkip', () => {
    it('returns null when neither latch is set, reading both keys from the holder\'s store', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'TestCharacter' });

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        expect(result).toBeNull();
        // FT-082: both reads are scoped to the holder's own store — the
        // cs.activeCreatureName mirror is never consulted.
        expect(runtimeState.getRuntimeValue.mock.calls.map(([name, key]) => [name, key])).toEqual([
            ['TestCharacter', '_usedKey'],
            ['TestCharacter', '_skipKey'],
        ]);
    });

    it('returns the once-per-turn popup when the used stamp is in the current round', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'OtherCreature' });
        runtimeState.getRuntimeValue
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' })
            .mockReturnValueOnce(null);

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Feature',
                description: 'Feature can only be used once per turn.',
            },
        });
    });

    // FT-082: round-scoped re-arm — the stale cs.activeCreatureName mirror
    // must not block re-arm in a later round.
    it('returns null when the used stamp\'s round has advanced', async () => {
        mockCombatContext({ round: 4, activeCreatureName: 'OtherCreature' });
        runtimeState.getRuntimeValue
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' })
            .mockReturnValueOnce(null);

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        expect(result).toBeNull();
    });

    it('returns the was-not-used popup when the skip flag is stamped in the current round', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'OtherCreature' });
        runtimeState.getRuntimeValue
            .mockReturnValueOnce(null)
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' });

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Feature',
                description: 'Feature was not used this turn.',
            },
        });
    });

    it('returns null when the skip flag\'s round has advanced', async () => {
        mockCombatContext({ round: 4, activeCreatureName: 'TestCharacter' });
        runtimeState.getRuntimeValue
            .mockReturnValueOnce(null)
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' });

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        expect(result).toBeNull();
    });

    it('returns the used-once popup when both latches block in the current round', async () => {
        mockCombatContext({ round: 3, activeCreatureName: 'TestCharacter' });
        runtimeState.getRuntimeValue
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' })  // used
            .mockReturnValueOnce({ round: 3, activeCreature: 'TestCharacter' }); // skipped

        const result = await checkOncePerTurnWithSkip(
            'Feature',
            '_usedKey',
            '_skipKey',
            PLAYER_STATS,
            CAMPAIGN
        );

        // The used branch is checked first — its message wins over the skip's.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Feature',
                description: 'Feature can only be used once per turn.',
            },
        });
    });
});

// ── markOncePerTurn ────────────────────────────────────────────

describe('markOncePerTurn', () => {
    // FT-082 / pitfall 30: the cs.activeCreatureName mirror goes stale
    // mid-combat — the stamp must ALWAYS carry the holder's own name,
    // whether the mirror is a different creature or null.
    it('stamps { round, activeCreature: holder } regardless of the cs mirror', async () => {
        mockCombatContext({ round: 2, activeCreatureName: 'AasimarTest' });

        const stale = await markOncePerTurn('Hamstring', '_Hamstring_usedRound', { name: 'EvasiveFighter' }, CAMPAIGN);

        expect(stale).toEqual({ round: 2, activeCreature: 'EvasiveFighter' });
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'EvasiveFighter',
            '_Hamstring_usedRound',
            { round: 2, activeCreature: 'EvasiveFighter' },
            CAMPAIGN
        );

        mockCombatContext({ round: 5, activeCreatureName: null });

        const nullMirror = await markOncePerTurn('Feature', '_usedKey', PLAYER_STATS, CAMPAIGN);

        expect(nullMirror).toEqual({ round: 5, activeCreature: 'TestCharacter' });
        expect(runtimeState.setRuntimeValue).toHaveBeenLastCalledWith(
            'TestCharacter',
            '_usedKey',
            { round: 5, activeCreature: 'TestCharacter' },
            CAMPAIGN
        );
    });

    // FT-082 end-to-end latch semantics (same module, real functions):
    // stamp in round 2 → refuse for the rest of round 2 → re-arm in round 3
    // even while the mirror stays stale. Also proves the stamp mark writes
    // is the stamp check consumes.
    it('refuses in the stamped round and re-arms in the next round despite a stale mirror', async () => {
        mockCombatContext({ round: 2, activeCreatureName: 'AasimarTest' });
        runtimeState.getRuntimeValue.mockReturnValue(null);
        const stamp = await markOncePerTurn('Hamstring', '_Hamstring_usedRound', { name: 'EvasiveFighter' }, CAMPAIGN);
        runtimeState.getRuntimeValue.mockReturnValue(stamp);

        const refused = await checkOncePerTurn('Hamstring', '_Hamstring_usedRound', 'EvasiveFighter', CAMPAIGN);
        expect(refused?.payload?.description).toContain('once per turn');

        mockCombatContext({ round: 3, activeCreatureName: 'AasimarTest' });
        const available = await checkOncePerTurn('Hamstring', '_Hamstring_usedRound', 'EvasiveFighter', CAMPAIGN);
        expect(available).toBeNull();
    });
});

// ── setSkipFlag ────────────────────────────────────────────────

describe('setSkipFlag', () => {
    // FT-074 recipe: stamps the holder's name, never the cs mirror.
    it('stamps the holder on the skip key, writes it to the holder\'s store, and returns it', async () => {
        mockCombatContext({ round: 5, activeCreatureName: 'OtherCreature' });

        const result = await setSkipFlag('_skipKey', PLAYER_STATS, CAMPAIGN);

        expect(result).toEqual({ round: 5, activeCreature: 'TestCharacter' });
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestCharacter',
            '_skipKey',
            { round: 5, activeCreature: 'TestCharacter' },
            CAMPAIGN
        );
    });
});

// ── clearSkipFlag ──────────────────────────────────────────────

describe('clearSkipFlag', () => {
    it('nulls the skip key in the holder\'s store', async () => {
        await clearSkipFlag('_skipKey', PLAYER_STATS, CAMPAIGN);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestCharacter',
            '_skipKey',
            null,
            CAMPAIGN
        );
    });
});