// @maintained-by-ai 2026-10-15
// Stonecunning activation handler: uses resolution (proficiency_bonus / numeric
// uses / usesMax / default 1), long-rest stored-uses tracking, the CLA-334
// BUG-1/2/3 regression contracts (single merged store write, already-active
// re-click gate, duration expiration registration), logging, popup shape,
// and the restoreUses API-contract pin. Deterministic: module-boundary mocks
// over a pure handler; refresh only when the handler's store contract changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, restoreUses } from './stonecunningHandler.js';
import { isBuffActive } from '../../common/buffToggle.js';
import { KEY as PENDING_EXPIRATIONS_KEY } from '../../../rules/effects/expirations.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue, setRuntimeObject } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');

beforeEach(() => {
    vi.clearAllMocks();
    isBuffActive.mockReturnValue(false);
});

function makePlayerStats(overrides = {}) {
    return {
        name: 'DwarfBoy',
        proficiency: 2,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    const auto = {
        type: 'stonecunning',
        effect: 'tremorsense_60ft',
        duration: '10_minutes',
        ...(overrides.automation || {}),
    };
    const rest = {};
    for (const [key, value] of Object.entries(overrides)) {
        if (key !== 'automation') rest[key] = value;
    }
    return {
        name: 'Stonecunning',
        automation: auto,
        ...rest,
    };
}

function usesImpl(uses) {
    return (_name, key) => {
        if (key === 'stonecunningUses') return uses;
        return null;
    };
}

function expectSuccessfulActivation(result, customName) {
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe(customName || 'Stonecunning');
    expect(result.payload.automationType).toBe('stonecunning');
}

function expectNoUsesRemaining(result) {
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Stonecunning');
    expect(result.payload.automationType).toBe('stonecunning');
    expect(result.payload.description).toContain('no uses remaining');
    expect(result.payload.description).toContain('Long Rest');
    // W13=A (owner ruling 2026-11-30): the block is TABLE VISIBLE — exactly one
    // stonecunning_refused row naming the character + reason, zero spend.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
        type: 'automation',
        automationType: 'stonecunning_refused',
        reason: 'no_uses_remaining',
        characterName: 'DwarfBoy',
        abilityName: 'Stonecunning',
        description: 'Stonecunning refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
}

describe('stonecunningHandler', () => {
    describe('uses calculation', () => {
        it('calculates usesMax from proficiency_bonus', async () => {
            getRuntimeValue.mockReturnValue(null);

            const action = makeAction({ automation: { uses: 'proficiency_bonus' } });
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('1 use remaining');
        });

        it('uses usesMax when provided and uses is not a special value', async () => {
            getRuntimeValue.mockReturnValue(null);

            const action = makeAction({ automation: { usesMax: 5 } });
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('4 uses remaining');
        });

        it('prefers uses over usesMax when both are numbers', async () => {
            getRuntimeValue.mockReturnValue(null);

            const action = makeAction({ automation: { uses: 2, usesMax: 10 } });
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('1 use remaining');
        });

        it('defaults to a single use when automation carries no uses metadata', async () => {
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('0 uses remaining');
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            expect(setRuntimeObject.mock.calls[0][1].stonecunningUses).toBe(0);
        });
    });

    describe('long rest tracking', () => {
        it('uses stored uses when available and blocks when zero', async () => {
            getRuntimeValue.mockImplementation(usesImpl(2));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('1 use remaining');

            vi.clearAllMocks();
            getRuntimeValue.mockImplementation(usesImpl(0));

            const blocked = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expectNoUsesRemaining(blocked);
            expect(setRuntimeObject).not.toHaveBeenCalled();
        });

        it('treats stored non-numeric value as no uses remaining', async () => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'stonecunningUses') return 'abc';
                return null;
            });

            const result = await handle(makeAction({ automation: { usesMax: 3 } }), makePlayerStats(), 'test-campaign', null);

            expectNoUsesRemaining(result);
        });
    });

    describe('BUG-1: first activation decrements uses exactly once', () => {
        it('writes buff and decremented uses in a single merged store write', async () => {
            getRuntimeValue.mockImplementation(usesImpl(6));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain('5 uses remaining');

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const [key, merged, campaign] = setRuntimeObject.mock.calls[0];
            expect(key).toBe('DwarfBoy');
            expect(campaign).toBe('test-campaign');
            expect(merged.stonecunningUses).toBe(5);
            expect(merged.activeBuffs).toHaveLength(1);
            expect(merged.activeBuffs[0]).toMatchObject({
                name: 'Stonecunning',
                effect: 'tremorsense_60ft',
                duration: '10_minutes',
                sourceCharacter: 'DwarfBoy',
            });
        });

        it('never issues a separate un-awaited buff write that could race the uses decrement', async () => {
            getRuntimeValue.mockImplementation(usesImpl(6));

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            const buffWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs');
            expect(buffWrites).toHaveLength(0);
        });

        it('appends to existing activeBuffs without dropping them', async () => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'stonecunningUses') return 3;
                if (key === 'activeBuffs') return [{ name: 'Bless', effect: 'bless' }];
                return null;
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            const [, merged] = setRuntimeObject.mock.calls[0];
            expect(merged.activeBuffs.map(b => b.name)).toEqual(['Bless', 'Stonecunning']);
            expect(merged.stonecunningUses).toBe(2);
        });
    });

    describe('BUG-2: re-click while active refuses without stripping the buff', () => {
        it('returns already active popup and performs zero state writes', async () => {
            getRuntimeValue.mockImplementation(usesImpl(5));
            isBuffActive.mockReturnValue(true);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('already active');
            expect(result.payload.description).toContain('lasts');

            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(getCurrentCombatRound).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('BUG-3: activation registers a duration expiration', () => {
        it('registers remove_active_buff expiration from the AUTHORED byte: 10_minutes -> finite 100 rounds + derived combat marker', async () => {
            getRuntimeValue.mockImplementation(usesImpl(6));

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const [, merged] = setRuntimeObject.mock.calls[0];
            expect(merged[PENDING_EXPIRATIONS_KEY]).toHaveLength(1);
            // LANE G4 (owner ruling D6=A, 2026-11-29): the clock is derived
            // from the real disk byte ('10_minutes' — public/data/2024/
            // races.json:312) through the canonical ladder parser
            // clauseDurationClock — FINITE 100 rounds (1 round = 6
            // seconds) + the DERIVED sweepClassForRounds marker ('combat':
            // ≥1 min <1 h, drained at a new initiative roll, short rest, OR
            // long rest, whichever seam hits first — AGENTS.md ladder). The
            // retired `parseDurationRounds(...) || 100` recipe carried NO
            // marker at all.
            expect(merged[PENDING_EXPIRATIONS_KEY][0]).toEqual({
                target: 'DwarfBoy',
                effects: [{ type: 'remove_active_buff', buffName: 'Stonecunning' }],
                appliedRound: 1,
                expiryRounds: 100,
                expireOnCreatureName: null,
                until: 'combat',
            });
        });

        it('LOUD-refuses a clock when the disk row authors no duration byte (never a fabricated fallback)', async () => {
            getRuntimeValue.mockImplementation(usesImpl(6));
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            // Post-W6=A this shape only arrives from malformed/homebrew rows
            // — the bogus durationless 5e disk row that used to hit this leg
            // was deleted (5e Stonecunning is passive, no activation). The
            // retired recipe laundered a missing byte into a fabricated 100
            // rounds via `|| STONECANNING_ROUNDS`; G4 law is LOUD + NO
            // expiration entry — the buff lands and clears only by manual
            // GM action (MA-1215 never-fabricate).
            await handle(
                { name: 'Stonecunning', automation: { type: 'stonecunning', effect: 'tremorsense_60ft' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            const [, merged] = setRuntimeObject.mock.calls[0];
            expect(merged[PENDING_EXPIRATIONS_KEY]).toEqual([]);
            expect(merged.activeBuffs[0].duration).toBeUndefined();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[stonecunningHandler:duration-unparseable]'));
            errSpy.mockRestore();
        });

        it('appends to existing expirations without dropping them', async () => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'stonecunningUses') return 6;
                if (key === PENDING_EXPIRATIONS_KEY) return [{ target: 'X', effects: [], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null }];
                return null;
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            const [, merged] = setRuntimeObject.mock.calls[0];
            expect(merged[PENDING_EXPIRATIONS_KEY]).toHaveLength(2);
            expect(merged[PENDING_EXPIRATIONS_KEY][1].effects).toEqual([{ type: 'remove_active_buff', buffName: 'Stonecunning' }]);
        });
    });

    describe('logging', () => {
        it('logs ability_use on activation', async () => {
            getRuntimeValue.mockImplementation(usesImpl(1));

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'DwarfBoy',
                abilityName: 'Stonecunning',
            }));
        });
    });

    describe('popup description', () => {
        it('renders the authored duration byte verbatim (custom and default rows)', async () => {
            getRuntimeValue.mockImplementation(usesImpl(1));

            const result = await handle(
                makeAction({ automation: { duration: '1_hour' } }),
                makePlayerStats(),
                'test-campaign',
                null
            );
            expect(result.payload.description).toContain('1_hour');

            vi.clearAllMocks();

            // W6=A (2026-11-30): the `|| '10 min'` display default existed
            // only for the deleted durationless 5e row — every live producer
            // authors its byte, so the popup echoes it verbatim.
            const defaultRow = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );
            expect(defaultRow.payload.description).toContain('10_minutes');
        });
    });

    describe('player name handling', () => {
        it('uses simple key regardless of player name spaces', async () => {
            const stats = makePlayerStats({ name: 'Dwarf Boy' });
            getRuntimeValue.mockImplementation(usesImpl(1));

            await handle(makeAction(), stats, 'test-campaign', null);

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            expect(setRuntimeObject.mock.calls[0][0]).toBe('Dwarf Boy');
            expect(setRuntimeObject.mock.calls[0][1].stonecunningUses).toBe(0);
        });

        it('uses action.name for featureName when provided', async () => {
            getRuntimeValue.mockImplementation(usesImpl(1));

            const action = makeAction({ name: 'Custom Stonecunning' });
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(result.payload.name).toBe('Custom Stonecunning');
            expect(result.payload.description).toContain('Custom Stonecunning');
        });
    });

    describe('restoreUses', () => {
        // API-contract pin: long rest resets are currently executed by
        // restRules-longRest.js direct table writes, not via this export.
        it('clears uses key by setting to null for names with and without spaces', () => {
            restoreUses('DwarfBoy', 'test-campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'DwarfBoy', 'stonecunningUses', null, 'test-campaign'
            );

            vi.clearAllMocks();
            restoreUses('Dwarf Boy', 'test-campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Dwarf Boy', 'stonecunningUses', null, 'test-campaign'
            );
        });
    });
});
