// @maintained-by-ai 2026-10-15: 2026-10-15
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
        it('should return popup when uses are exhausted and no cooldown is active', async () => {
            mockUses(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'TestMap');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Divine Intervention',
                    description: 'Divine Intervention is expended. It recharges after a Long Rest.',
                },
            });
        });

        it('should return popup with cooldown message when Wish cooldown is active', async () => {
            mockUsesWithCooldown(0, 3);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'TestMap');

            expect(result.payload.description).toBe('Divine Intervention (Wish) is on cooldown. 3 long rests remaining.');
        });

        // ── Corrupt uses bucket at the ENTRY (validate-first, NaN-GATE TIER-2
        // (c) defense-in-depth, census lane 4) ──
        // Pre-fix the entry gate was fail-open: 'abc' → NaN, `NaN <= 0` FALSE →
        // the spell-select modal OPENED over a corrupt counter (the bounded
        // face: a modal that opens when it shouldn't — the onSpellSelected
        // confirm guard, pinned below, is the backstop that refuses the spend
        // with zero writes). BARE form (default leg provably finite — the
        // landed confirm-guard ruling), mirroring the confirm-lane twin.
        // Defect-naming popup, ZERO writes, no spell-list load, no refusal row.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('handle() refuses a corrupt uses bucket (%s) with a defect-naming popup — the spell-select modal never opens, zero writes', async (_label, uses) => {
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
                // The modal-entry leak is dead: no spell list loaded, no modal,
                // no writes (the confirm-lane guard stays as backstop).
                expect(loadSpells).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('should fall back to _trackedResources when stored uses is null', async () => {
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

        it('should return modal with filtered Cleric spells for normal Divine Intervention', async () => {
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

        it('should offer only Wish when upgraded to Greater Divine Intervention', async () => {
            mockUses(1);
            const wishSpell = { name: 'Wish', level: 9, classes: ['Wizard', 'Sorcerer'], casting_time: '1 Action' };
            loadSpells.mockResolvedValue([
                wishSpell,
                { name: 'Cure Wounds', classes: ['Cleric'], level: 1, casting_time: '1 Action' },
            ]);

            const result = await handle(makeAction({ upgradeTo: 'wish' }), makePlayerStats(), campaignName, 'TestMap');

            expect(result.payload.isGreater).toBe(true);
            expect(result.payload.eligibleSpells).toEqual([wishSpell]);
        });

        it('should treat level 20 as Greater Divine Intervention without an upgrade', async () => {
            mockUses(1);
            const wishSpell = { name: 'Wish', level: 9, classes: ['Wizard', 'Sorcerer'], casting_time: '1 Action' };
            loadSpells.mockResolvedValue([
                wishSpell,
                { name: 'Cure Wounds', classes: ['Cleric'], level: 1, casting_time: '1 Action' },
            ]);

            const result = await handle(makeAction(), makePlayerStats({ level: 20 }), campaignName, 'TestMap');

            expect(result.payload.isGreater).toBe(true);
            expect(result.payload.eligibleSpells).toEqual([wishSpell]);
        });
    });

    describe('onSpellSelected()', () => {
        it('should return null if uses are exhausted', async () => {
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

        // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric
        // divineInterventionUses bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the gate and
        // the spend wrote NaN−1 into it. The guard refuses with this leg's own
        // refusal (null): loud console.error, ZERO writes, no refusal row.
        // Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('should return null with zero writes when uses are %s — NaN would sail past `<= 0` into the spend', async (_label, uses) => {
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

        it('finite coercion faces are untouched: a numeric-string uses bucket still decrements exactly 1', async () => {
            // The guard checks FINITENESS, not typeof — '2' coerces finite and spends.
            mockUses('2');

            const result = await onSpellSelected(makeAction(), makePlayerStats(), campaignName, { name: 'Cure Wounds' });

            expect(result.type).toBe('spell_selected');
            expect(setRuntimeValue).toHaveBeenCalledWith('Player One', 'divineInterventionUses', 1, campaignName, true);
        });

        it('should decrement uses and return success for normal spell selection', async () => {
            mockUses(2);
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

        it('should apply cooldown based on Wish dice rolls', async () => {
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

        it('should treat non-Wish spell selection as normal even with upgradeTo set', async () => {
            mockUses(1);
            const action = makeAction({ upgradeTo: 'something_else' });
            const selectedSpell = { name: 'Wish' };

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
