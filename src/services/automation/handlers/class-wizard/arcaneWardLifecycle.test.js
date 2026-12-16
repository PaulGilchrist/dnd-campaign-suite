// @maintained-by-ai 2026-10-15
// Lane: arcane-ward lifecycle seam — onAbjurationSpellCast (ward creation on first
// Abjuration cast, restore 2 HP per slot level when already active, rethrows on addEntry
// reject). Production consumer chain: execution/index.js → helpers.js triggerArcaneWard →
// onAbjurationSpellCast (census-verified 2026-12-14).
// Sibling lanes (do not duplicate here):
//   arcaneWardHandler.test.js — handle(): not-active guard, arcane_ward_bonus_action →
//                               'arcaneWardRestore' modal routing, projected_ward absorption.
// Census 2026-12-14 (module-census family item): onArcaneWardDestroy /
// onArcaneWardLevelUp had ZERO production consumers — exports + this file's describes
// deleted with the census (production long-rest teardown lives in restRules-longRest.js,
// ward-max recompute in classRules.js/trackedResources.js, each with its own suite).
// Modal drift flag: ArcaneWardRestoreModal.jsx handleApply() re-implements the restore
// arithmetic (restoreAmount = selectedLevel * 2; newHp = Math.min(maxHp, currentHp +
// restoreAmount)) via setRuntimeBatch — duplicating the restore path of
// onAbjurationSpellCast below (the modal's own wire-or-remove lane is a separate queued
// investigation; the modal imports NOTHING from this handler). This file's restore pins
// cover the helpers.js spell-cast trigger path (not the modal), so they do NOT float with
// modal edits; a formula change must still be made in both places.
import {
    onAbjurationSpellCast,
} from './arcaneWardHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

const campaignName = 'test-campaign';

function makeWizardStats(name, level, intBonus) {
    return {
        name,
        rules: '2024',
        level,
        abilities: [{ name: 'Intelligence', bonus: intBonus }],
    };
}

function setWardMocks(getRuntimeValueImpl) {
    getRuntimeValue.mockImplementation(getRuntimeValueImpl);
}

describe('onAbjurationSpellCast', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('creates a new ward at 2 x level + INT when one is not active', async () => {
        setWardMocks(() => false);

        const result = await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Shield',
            1,
            campaignName,
        );

        // 2*5 + 3 = 13
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardActive', true, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardMax', 13, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 13, campaignName);
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('created');
        expect(result.payload.description).toContain('Shield');
    });

    it('restores ward HP when ward is already active, touching only ward HP', async () => {
        setWardMocks((player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return 8;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        });

        const result = await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Mage Armor',
            1,
            campaignName,
        );

        // slot 1 -> restore 2; no max rewrite and no slot consumption on this path
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 10, campaignName);
        expect(result.payload.description).toContain('restored 2 HP');
    });

    it('restores more HP with a higher spell slot level, capped at max', async () => {
        setWardMocks((player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return 8;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        });

        const result = await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Mage Armor',
            3,
            campaignName,
        );

        // 8 + (3*2) = 14, capped at 13
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 13, campaignName);
        expect(result.payload.description).toContain('restored 6 HP');
    });

    // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): the restore leg. A
    // non-numeric arcaneWardHp / arcaneWardMax bucket coerces to NaN through
    // Number(), and Math.min RETURNS NaN with a NaN argument — pre-fix the
    // restore wrote NaN. Both default legs are `?? 0` (provably finite), so
    // non-finite is a corrupt bucket only. The guard's `||` covers BOTH buckets
    // (corrupting arcaneWardMax trips the same check). Refuse loudly, ZERO
    // writes, static player-facing copy. Finite faces are covered by the restore
    // tests above. Finiteness, not typeof.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('refuses the restore loudly with zero writes when arcaneWardHp is %s', async (_label, wardHp) => {
        setWardMocks((player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return wardHp;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                makeWizardStats('TestWizard', 5, 3),
                'Mage Armor',
                1,
                campaignName,
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Arcane Ward',
                    description: 'Arcane Ward could not be restored — its stored HP is invalid. No HP was restored.',
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[arcaneWardHandler] Refusing ward restore — stored ward HP bucket is not a finite number:',
                'TestWizard',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it.each([
        ['invalid', 10],
        [undefined, 10],
    ])('defaults to spell slot level 1 when value is %s', async (slotLevel, expectedHp) => {
        setWardMocks((player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return 8;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        });

        await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Shield',
            slotLevel,
            campaignName,
        );

        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', expectedHp, campaignName);
    });

    it.each([
        ['creation', () => false],
        ['restoration', (player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return 8;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        }],
    ])('throws when addEntry rejects during ward %s', async (_phase, wardSetup) => {
        setWardMocks(wardSetup);
        addEntry.mockRejectedValueOnce(new Error('log failure'));

        await expect(
            onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                makeWizardStats('TestWizard', 5, 3),
                'Shield',
                1,
                campaignName,
            ),
        ).rejects.toThrow('log failure');
    });

    it.each([
        ['creation', () => false, 'Shield'],
        ['restoration', (player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return 8;
            if (key === 'arcaneWardMax') return 13;
            return undefined;
        }, 'Mage Armor'],
    ])('logs ward %s via addEntry', async (_phase, wardSetup, spellName) => {
        setWardMocks(wardSetup);

        await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            spellName,
            1,
            campaignName,
        );

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(
            campaignName,
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestWizard',
                abilityName: 'Arcane Ward',
                description: expect.stringContaining(spellName === 'Shield' ? 'created' : 'restored'),
            }),
        );
    });

    it('handles missing Intelligence ability when creating a new ward', async () => {
        setWardMocks(() => false);

        const noAbilitiesStats = {
            name: 'TestWizard',
            rules: '2024',
            level: 5,
        };

        await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            noAbilitiesStats,
            'Shield',
            1,
            campaignName,
        );

        // 2*5 + 0 = 10
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardMax', 10, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 10, campaignName);
    });
});
