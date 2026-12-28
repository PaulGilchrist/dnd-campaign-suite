// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// CLA-335 regression: same-hit refire round latch + honest cap text
// + the corrupt-latch FAIL-CLOSED guard (fixpass#860 round-latch ADDENDUM —
// the #854 cross-fence finding; the landed Batch A-D canonical shape).
// The direct lane owns latch stamp + cap-text composition + the round-refusal
// pin + the committed-use `resolved: true` reaction-charge marker (consumed by
// CharReactions.jsx chargeIfResolved — unpinned elsewhere for this lane).
// (The dispatch lane's round-refusal mirror retired with its dead module:
// owner ruling 2026-12-19, :648 dead-code-retire.)
import { vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 7, oldHp: 217, newHp: 224 })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'Orc' },
        attackerName: 'Orc',
        targetName: 'TestHero',
        totalDamage: 15,
    })),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so this
// lane (the latch owner per the steady-state sibling's marker) can pin call
// args + the double-burn count WITHOUT replacing the real latch — the
// passthrough keeps the setRuntimeValue { round, activeCreature } stamp pins
// below intact. resetAllMocks-safe: vi.fn(impl) restores the original
// implementation on mockReset (vitest 5.x resetToMockImplementation).
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

beforeEach(() => { vi.resetAllMocks(); });
import { describe, it, expect } from 'vitest';
import {
    handleStonesEnduranceDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

const directAction = {
    name: "Stone's Endurance",
    automation: {
        type: 'stones_endurance',
        reductionExpression: '1d12 + CON modifier',
        trigger: 'damage_received',
        uses: 'proficiency_bonus',
        recharge: 'long_rest',
        casting_time: '1 reaction',
    },
};

function mockState({ uses = 3, usedRound = null } = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'stonesEnduranceUses') return uses;
        if (key === '_Stones_Endurance_usedRound') return usedRound;
        return null;
    });
}

describe('CLA-335 Stone\'s Endurance refire latch + cap text', () => {
    it('refuses a second use on the same triggering hit (round latch): no uses spend, no heal, refusal logged', async () => {
        mockState({ uses: 3, usedRound: { round: 1, activeCreature: 'TestHero' } });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already used');
        expect(result.payload.description).toContain('Reaction is spent');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        // Zero-burn guard: the same-round latch refusal never re-stamps.
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
        }));
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass#860 round-latch ADDENDUM —
    // the #854 cross-fence finding; the landed Batch A-D canonical shape, the
    // damageReductionHandler:165-182 #361 mirror): a corrupt stored
    // _Stones_Endurance_usedRound coerces to a non-finite round and
    // `?.round === currentRound` is FALSE — the latch FAILS OPEN and the trait
    // re-fires in the same round. The guard FAILS CLOSED: loud console.error +
    // the defect-naming popup (NEVER the exhaustion copy — a corrupt store is
    // not an already-used face), ZERO writes (no roll, no heal, no uses spend,
    // no latch stamp — the corrupt face is never repaired), NO
    // stones_endurance_refused row (developer guard). The finite spent-face
    // pin above stays byte-identical.
    // One case per distinct read path through `Number(storedLatch?.round)`:
    // a non-record face, a record with a non-numeric round, and a record with
    // a non-finite NUMERIC round (the finiteness-not-typeof pin — a typeof
    // guard would let Infinity re-fire). The raw-number and NaN-round shapes
    // from the original table are bit-identical at the guard to a kept case
    // (non-record → `.round` undefined → NaN; NaN and Infinity both fail
    // `Number.isFinite`), so they were trimmed.
    it.each([
        ['a non-numeric string', 'abc'],
        ['a record with a non-numeric round', { round: 'abc' }],
        ['a record with an infinite round', { round: Infinity }],
    ])('corrupt round latch (%s): the trait does not re-fire — loud defect, zero writes, face untouched', async (_label, stored) => {
        mockState({ uses: 3, usedRound: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('could not be used');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(result.payload.description).not.toContain('already used');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "[giantAncestryTraits] Refusing Stone's Endurance — stored round latch is not a finite number:",
                'TestHero', '_Stones_Endurance_usedRound',
            );
            // The trait does not fire: no roll, no heal (effect write), no uses
            // spend, no latch stamp — the corrupt face stays byte-untouched.
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            // Zero-burn guard: the corrupt-latch fail-closed guard never stamps.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('stamps the round latch on a successful use (fallback round 1 when combat context is unavailable) and marks the committed use', async () => {
        mockState({ uses: 3, usedRound: null });

        const playerStats = makePlayerStats();
        const result = await handleStonesEnduranceDirect(directAction, playerStats, 'campaign');

        // The heal body + exact popup text are byte-pinned by the sibling
        // giantAncestry-stonesEndurance.test.js on the SAME default fixtures
        // (roll 5 + CON 2, damage 15, heal 7, no cap) — this pin owns only what
        // is unique here: the canonical { round, activeCreature } latch stamp
        // (with the `|| 1` fallback round), the use spend, and the
        // `resolved: true` committed-use marker that charges the reaction
        // (CharReactions.jsx chargeIfResolved — refusals never stamp it).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stonesEnduranceUses', 2, 'campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_Stones_Endurance_usedRound', { round: 1, activeCreature: 'TestHero' }, 'campaign');
        expect(result.resolved).toBe(true);
        // Family-doctrine latch pins (Class C #478 shape): the commit face burns
        // the latch exactly once with the canonical (featureName, latch key,
        // holder, campaign) args — the passthrough spy keeps the
        // setRuntimeValue stamp pin above intact.
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith("Stone's Endurance", '_Stones_Endurance_usedRound', playerStats, 'campaign');
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
    });

    it('re-arms on a LATER round: fresh combat-context round 2 passes a round-1 stamp and re-stamps round 2', async () => {
        mockState({ uses: 3, usedRound: { round: 1, activeCreature: 'TestHero' } });
        // FT-082 pin: currentRound is read from the FRESH getCombatContext,
        // not the stamp — a stale round-1 stamp must not block round 2.
        getCombatContext.mockResolvedValue({ round: 2 });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.payload.description).toContain('Healed');
        expect(result.payload.description).not.toContain('already used');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stonesEnduranceUses', 2, 'campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_Stones_Endurance_usedRound', { round: 2, activeCreature: 'TestHero' }, 'campaign');
    });

    it('cap text reports the damage-taken cap when roll+CON exceeds damage', async () => {
        mockState({ uses: 3, usedRound: null });
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType: 'attack', attackerName: 'Orc' },
            attackerName: 'Orc',
            targetName: 'TestHero',
            totalDamage: 4,
        });
        // rollExpression total 5 + CON 2 = 7, rawHeal capped at 4
        applyHealingToTarget.mockReturnValue({ actualHeal: 4, oldHp: 220, newHp: 224 });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.payload.description).toContain('capped at 4 (damage taken)');
        expect(result.payload.description).not.toContain('capped at 7');
        expect(result.payload.description).toContain('Healed <strong>4</strong> HP');
    });

    it('cap text reports the HP deficit clamp, not totalDamage, when healing cannot cover the cap', async () => {
        mockState({ uses: 3, usedRound: null });
        // totalDamage 15, rollExpression total 5 + CON 2 = 7, but only 3 HP of deficit remain
        applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 221, newHp: 224 });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.payload.description).toContain('capped at 3 (HP deficit)');
        expect(result.payload.description).not.toContain('capped at 15');
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'ability_use',
            description: expect.stringContaining('capped at 3 (HP deficit)'),
        }));
    });
});
