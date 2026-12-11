// @maintained-by-ai 2026-12-11
// Stonecunning activation handler: uses resolution (proficiency_bonus /
// numeric uses / usesMax / default 1), stored-uses tracking with the W13=A
// refusal contract, the CLA-334 BUG-1/2/3 regression contracts (single merged
// store write, already-active re-click gate, duration expiration registration
// from the authored byte only — MA-1215 never-fabricate), and the ability_use
// log row. Deterministic: module-boundary mocks over a pure handler.
// Cross-file coverage (not duplicated here): clauseDurationClock ladder math
// (zoneDurationClock.test.js), refusal-row frame (refusalLog.test.js),
// long-rest stonecunningUses reset (restRules-longRest.test.js — direct table
// writes, NOT the unused restoreUses export).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './stonecunningHandler.js';
import { isBuffActive } from '../../common/buffToggle.js';
import { KEY as PENDING_EXPIRATIONS_KEY } from '../../../rules/effects/expirations.js';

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

describe('stonecunningHandler', () => {
    describe('uses resolution', () => {
        it.each([
            { label: 'proficiency_bonus', automation: { uses: 'proficiency_bonus' }, proficiency: 2, remaining: '1 use remaining' },
            { label: 'usesMax fallback', automation: { usesMax: 5 }, proficiency: 2, remaining: '4 uses remaining' },
            { label: 'numeric uses beats usesMax', automation: { uses: 2, usesMax: 10 }, proficiency: 2, remaining: '1 use remaining' },
            { label: 'default single use', automation: {}, proficiency: 2, remaining: '0 uses remaining' },
        ])('resolves usesMax from $label and reports the post-activation count', async ({ automation, proficiency, remaining }) => {
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeAction({ automation }), makePlayerStats({ proficiency }), 'test-campaign', null);

            expectSuccessfulActivation(result);
            expect(result.payload.description).toContain(remaining);
        });
    });

    describe('refusal: no uses remaining', () => {
        it.each([
            { label: 'zero', stored: 0 },
            { label: 'non-numeric (NaN coercion)', stored: 'abc' },
        ])('blocks on stored uses = $label with the W13=A refusal row and zero spend', async ({ stored }) => {
            getRuntimeValue.mockImplementation(usesImpl(stored));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Stonecunning');
            expect(result.payload.automationType).toBe('stonecunning');
            expect(result.payload.description).toContain('no uses remaining');
            expect(result.payload.description).toContain('Long Rest');
            // W13=A (owner ruling 2026-11-30): the block is TABLE VISIBLE —
            // exactly one stonecunning_refused row naming the character +
            // reason, and zero writes to either store lane.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'stonecunning_refused',
                reason: 'no_uses_remaining',
                characterName: 'DwarfBoy',
                abilityName: 'Stonecunning',
                description: 'Stonecunning refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('BUG-1: first activation decrements uses exactly once', () => {
        it('writes buff, stored-uses decrement and expirations in ONE merged store write with no racing side writes', async () => {
            // Stored 6 overrides the default usesMax of 1 — the post-write
            // count proves the decrement came from the STORED value.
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
            // CLA-334 BUG-1: the server replaces the whole character object
            // per POST body, so a separate un-awaited buff write could race
            // the uses decrement — the success path must never touch
            // setRuntimeValue at all (blanket check subsumes any key).
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('appends to existing activeBuffs without dropping them', async () => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'stonecunningUses') return 3;
                if (key === 'activeBuffs') return [{ name: 'Bless', effect: 'bless' }];
                return null;
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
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
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('BUG-3: activation registers a duration expiration', () => {
        it('appends the derived remove_active_buff expiration to existing expirations in the merged write', async () => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'stonecunningUses') return 6;
                if (key === PENDING_EXPIRATIONS_KEY) return [{ target: 'Other', effects: [], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null }];
                return null;
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const [, merged] = setRuntimeObject.mock.calls[0];
            const expirations = merged[PENDING_EXPIRATIONS_KEY];
            expect(expirations).toHaveLength(2);
            // Pre-existing entry survives untouched.
            expect(expirations[0]).toEqual({ target: 'Other', effects: [], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null });
            // LANE G4 (owner ruling D6=A, 2026-11-29): the clock is derived
            // from the AUTHORED disk byte ('10_minutes' — public/data/2024/
            // races.json:312) through the canonical ladder parser
            // clauseDurationClock: FINITE 100 rounds (1 round = 6 seconds) +
            // the DERIVED sweepClassForRounds marker ('combat': ≥1 min <1 h —
            // AGENTS.md elapsed-time ladder). The retired `|| 100` recipe
            // carried NO marker at all.
            expect(expirations[1]).toEqual({
                target: 'DwarfBoy',
                effects: [{ type: 'remove_active_buff', buffName: 'Stonecunning' }],
                appliedRound: 1,
                expiryRounds: 100,
                expireOnCreatureName: null,
                until: 'combat',
            });
        });

        it('LOUD-refuses a clock when the row authors no duration byte (never a fabricated fallback)', async () => {
            getRuntimeValue.mockImplementation(usesImpl(6));
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            // Post-W6=A this shape only arrives from malformed/homebrew rows
            // — the bogus durationless 5e disk row that used to hit this leg
            // was deleted (5e Stonecunning is passive, no activation). G4
            // law: LOUD + NO expiration entry — the buff lands and clears
            // only by manual GM action (MA-1215 never-fabricate).
            await handle(
                { name: 'Stonecunning', automation: { type: 'stonecunning', effect: 'tremorsense_60ft' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const [, merged] = setRuntimeObject.mock.calls[0];
            expect(merged[PENDING_EXPIRATIONS_KEY]).toEqual([]);
            expect(merged.activeBuffs[0].duration).toBeUndefined();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[stonecunningHandler:duration-unparseable]'));
            errSpy.mockRestore();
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
                description: expect.stringContaining('Tremorsense 60 ft'),
            }));
        });
    });

    describe('popup description', () => {
        it('echoes the authored duration byte verbatim', async () => {
            getRuntimeValue.mockImplementation(usesImpl(1));

            const result = await handle(
                makeAction({ automation: { duration: '1_hour' } }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            // W6=A (2026-11-30): the `|| '10 min'` display default existed
            // only for the deleted durationless 5e row — every live producer
            // authors its byte, so the popup echoes it verbatim.
            expect(result.payload.description).toContain('1_hour');
        });
    });

    describe('feature naming', () => {
        it('uses action.name for featureName when provided', async () => {
            getRuntimeValue.mockImplementation(usesImpl(1));

            const action = makeAction({ name: 'Custom Stonecunning' });
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expectSuccessfulActivation(result, 'Custom Stonecunning');
            expect(result.payload.description).toContain('Custom Stonecunning');
        });
    });
});