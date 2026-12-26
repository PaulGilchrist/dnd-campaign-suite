// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, onSpellSelected } from './divineInterventionHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadSpells } from '../../../ui/dataLoader.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadSpells: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
    return {
        name: 'Player One',
        rules: '2024',
        _trackedResources: {
            divineInterventionUses: { current: 1 },
        },
        ...overrides,
    };
}

function makeAction(automation = {}) {
    return {
        name: 'Divine Intervention',
        automation,
    };
}

function mockUses(uses) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'divineInterventionUses') return uses;
        if (key === '_divineInterventionWishCooldown') return null;
        return null;
    });
}

function mockUsesWithCooldown(uses, cooldown) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'divineInterventionUses') return uses;
        if (key === '_divineInterventionWishCooldown') return cooldown;
        return null;
    });
}

describe('divineInterventionHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    describe('handle()', () => {
        it.each([
            ['no cooldown active', () => mockUses(0), 'Divine Intervention is expended. It recharges after a Long Rest.'],
            ['Wish cooldown of 3 active', () => mockUsesWithCooldown(0, 3), 'Divine Intervention (Wish) is on cooldown. 3 long rests remaining.'],
        ])('returns the expended popup with %s', async (_label, setup, description) => {
            setup();

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'TestMap');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Divine Intervention',
                    description,
                },
            });
        });

        // No-fallback law (validate-first, NaN-GATE TIER-2 (c)): a corrupt stored
        // bucket must fail CLOSED at entry — defect-naming popup, loud
        // console.error, zero writes, spell list never loaded (the modal-entry
        // leak is dead here; the onSpellSelected guard below is the backstop).
        // Finiteness, not typeof: 'abc' coerces to NaN, Infinity is a finite-type
        // but infinite value — both must be refused.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('refuses a corrupt uses bucket (%s) with a defect-naming popup — the spell-select modal never opens, zero writes', async (_label, uses) => {
            mockUses(uses);
            loadSpells.mockResolvedValue([{ name: 'Cure Wounds', classes: ['Cleric'], level: 1, casting_time: '1 Action' }]);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(), campaignName, 'TestMap');

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Divine Intervention',
                        description: 'Divine Intervention could not be used — its stored divineInterventionUses counter is invalid. Nothing was spent.',
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[divineIntervention] Refusing entry — stored divineInterventionUses is not a finite number:',
                    'Player One',
                );
                expect(loadSpells).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('falls back to _trackedResources when the stored bucket is null, and defaults to one use with 2024 rules data', async () => {
            getRuntimeValue.mockReturnValue(null);
            loadSpells.mockResolvedValue([]);

            // Tracked resource says expended → popup proves the fallback was read
            const exhausted = await handle(
                makeAction(),
                makePlayerStats({ _trackedResources: { divineInterventionUses: { current: 0 } } }),
                campaignName,
                'TestMap',
            );
            expect(exhausted.type).toBe('popup');

            // Missing _trackedResources defaults to one use; missing rules defaults to 2024 data
            const fresh = await handle(makeAction(), { name: 'Player One' }, campaignName, 'TestMap');
            expect(fresh.type).toBe('modal');
            expect(loadSpells).toHaveBeenCalledWith('2024');
        });

        it('returns the modal with Cleric spells filtered to level ≤ 5, non-reaction, class-bearing only', async () => {
            mockUses(1);
            const mockSpells = [
                { name: 'Cure Wounds', classes: ['Cleric'], level: 1, casting_time: '1 Action' },
                { name: 'Greater Restore', classes: ['Cleric'], level: 5, casting_time: '1 Action' },
                { name: 'Flame Strike', classes: ['Cleric'], level: 5, casting_time: '1 Action' },
                { name: 'Holy Word', classes: ['Cleric'], level: 7, casting_time: '1 Action' },
                { name: 'Something Else', classes: ['Wizard'], level: 1, casting_time: '1 Action' },
                { name: 'Reaction Spell', classes: ['Cleric'], level: 1, casting_time: '1 Reaction' },
                { name: 'No Classes', level: 1, casting_time: '1 Action' },
            ];
            loadSpells.mockResolvedValue(mockSpells);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'TestMap');

            expect(result).toEqual({
                type: 'modal',
                modalName: 'divineIntervention',
                payload: {
                    featureName: 'Divine Intervention',
                    isGreater: false,
                    eligibleSpells: [mockSpells[0], mockSpells[1], mockSpells[2]],
                    playerStats: expect.objectContaining({ name: 'Player One' }),
                    campaignName,
                },
            });
            expect(loadSpells).toHaveBeenCalledWith('2024');
        });

        it.each([
            ['automation upgradeTo is wish', makeAction({ upgradeTo: 'wish' }), makePlayerStats()],
            ['player is level 20 without an upgrade', makeAction(), makePlayerStats({ level: 20 })],
        ])('offers only Wish for Greater Divine Intervention when %s', async (_label, action, playerStats) => {
            mockUses(1);
            const wishSpell = { name: 'Wish', level: 9, classes: ['Wizard', 'Sorcerer'], casting_time: '1 Action' };
            loadSpells.mockResolvedValue([
                wishSpell,
                { name: 'Cure Wounds', classes: ['Cleric'], level: 1, casting_time: '1 Action' },
            ]);

            const result = await handle(action, playerStats, campaignName, 'TestMap');

            expect(result.type).toBe('modal');
            expect(result.payload.isGreater).toBe(true);
            expect(result.payload.eligibleSpells).toEqual([wishSpell]);
        });
    });

    describe('onSpellSelected()', () => {
        it('returns null when uses are exhausted, including via the _trackedResources fallback', async () => {
            mockUses(0);
            const result = await onSpellSelected(makeAction(), makePlayerStats(), campaignName, { name: 'Cure Wounds' });
            expect(result).toBeNull();

            // Also exhausted via the _trackedResources fallback when nothing is stored
            getRuntimeValue.mockReturnValue(null);
            const fallback = await onSpellSelected(
                makeAction(),
                makePlayerStats({ _trackedResources: { divineInterventionUses: { current: 0 } } }),
                campaignName,
                { name: 'Cure Wounds' },
            );
            expect(fallback).toBeNull();
        });

        // No-fallback law (NaN-GATE family idiom): a corrupt bucket coerces to
        // NaN/Infinity and would sail past `<= 0` into the spend (NaN−1 written).
        // The confirm-lane guard refuses with this leg's own refusal (null):
        // loud console.error, ZERO writes. Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('returns null with zero writes when uses are %s — NaN would sail past `<= 0` into the spend', async (_label, uses) => {
            mockUses(uses);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await onSpellSelected(makeAction(), makePlayerStats(), campaignName, { name: 'Cure Wounds' });

                expect(result).toBeNull();
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[divineIntervention] Refusing spend — stored divineInterventionUses is not a finite number:',
                    'Player One',
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('decrements a finite uses bucket by exactly 1 and returns the full spell_selected envelope', async () => {
            // A numeric-string bucket ('2') must still spend: the guard checks
            // FINITENESS, not typeof — this pins both the decrement and that leg.
            mockUses('2');
            const selectedSpell = { name: 'Cure Wounds' };

            const result = await onSpellSelected(makeAction(), makePlayerStats(), campaignName, selectedSpell);

            expect(result).toEqual({
                type: 'spell_selected',
                spell: selectedSpell,
                skipSlotCost: true,
                skipMaterialComponents: true,
                rechargeMessage: 'until you finish a Long Rest.',
                name: 'Divine Intervention',
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('Player One', 'divineInterventionUses', 1, campaignName, true);
        });

        it('applies the 2d4 Wish cooldown, zeroes uses to -1, and reports it in the recharge message', async () => {
            mockUses(1);
            const action = makeAction({ upgradeTo: 'wish' });
            const selectedSpell = { name: 'Wish' };

            // Simulate d4 rolls: roll1=2, roll2=2 => cooldown=4
            vi.spyOn(Math, 'random').mockReturnValue(0.25); // floor(0.25*4)+1 = 2

            const result = await onSpellSelected(action, makePlayerStats(), campaignName, selectedSpell);

            expect(result.rechargeMessage).toBe('until you finish 4 Long Rests.');
            expect(setRuntimeValue).toHaveBeenCalledWith('Player One', '_divineInterventionWishCooldown', 4, campaignName, true);
            expect(setRuntimeValue).toHaveBeenCalledWith('Player One', 'divineInterventionUses', -1, campaignName, true);
        });

        it.each([
            ['the automation upgradeTo is not wish', makeAction({ upgradeTo: 'something_else' }), { name: 'Wish' }],
            ['the upgradeTo is wish but a non-Wish spell is selected', makeAction({ upgradeTo: 'wish' }), { name: 'Cure Wounds' }],
        ])('spends normally with no Wish cooldown write when %s', async (_label, action, selectedSpell) => {
            mockUses(1);

            const result = await onSpellSelected(action, makePlayerStats(), campaignName, selectedSpell);

            expect(result.rechargeMessage).toBe('until you finish a Long Rest.');
            expect(setRuntimeValue).toHaveBeenCalledWith('Player One', 'divineInterventionUses', 0, campaignName, true);
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'Player One',
                '_divineInterventionWishCooldown',
                expect.any(Number),
                campaignName,
                true,
            );
        });
    });
});