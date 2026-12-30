// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:59:37
// Lane: arcane-ward lifecycle seam — onAbjurationSpellCast (ward creation on first
// Abjuration cast, restore 2 HP per slot level when already active, rethrows on addEntry
// reject). Production consumer chain: execution/index.js → helpers.js triggerArcaneWard →
// onAbjurationSpellCast (census-verified 2026-12-14). Sole behavioral coverage: the
// execution/helpers*.test.js files MOCK this export (they pin triggerArcaneWard wiring).
// Sibling lanes (do not duplicate here):
//   arcaneWardHandler.test.js — handle(): not-active guard, arcane_ward_bonus_action →
//                               'arcaneWardRestore' modal routing, projected_ward absorption
//                               (incl. its own corrupt-bucket guards — a separate predicate).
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

// Ward already active: 8/13 HP stored.
const ACTIVE_WARD = (player, key) => {
    if (key === 'arcaneWardActive') return true;
    if (key === 'arcaneWardHp') return 8;
    if (key === 'arcaneWardMax') return 13;
    return undefined;
};

function makeWizardStats(name, level, intBonus) {
    return {
        name,
        rules: '2024',
        level,
        abilities: [{ name: 'Intelligence', bonus: intBonus }],
    };
}

describe('onAbjurationSpellCast', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('creates a new ward at 2 x level + INT, logs it, and reports the ward in the popup', async () => {
        getRuntimeValue.mockImplementation(() => false);

        const result = await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Shield',
            1,
            campaignName,
        );

        // 2*5 + 3 = 13 — ward activated, max and current HP both seeded
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardActive', true, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardMax', 13, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 13, campaignName);
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('created');
        expect(result.payload.description).toContain('Shield');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestWizard',
            abilityName: 'Arcane Ward',
            description: expect.stringContaining('created'),
        }));
    });

    // Class A (modifier-laundering family) fixture migration: the retired `|| 0` tail
    // fabricated a 0 INT term from an ABSENT Intelligence row — the no-legacy shape is
    // the rule-true 0 row below (byte-identical 2*5 + 0 = 10 seed). The corrupt/missing
    // row face is the refusal regression below.
    it('creates a ward with 0 INT bonus when the wizard\'s Intelligence modifier is rule-true 0', async () => {
        getRuntimeValue.mockImplementation(() => false);

        await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            { name: 'TestWizard', rules: '2024', level: 5, abilities: [{ name: 'Intelligence', bonus: 0 }] },
            'Shield',
            1,
            campaignName,
        );

        // 2*5 + 0 = 10
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardMax', 10, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 10, campaignName);
    });

    // Class A (modifier-laundering family) regression: the retired `?.bonus || 0` tail
    // laundered a corrupt/missing Intelligence row into a fabricated 0 INT term — the
    // ward-pool seed (level*2 + 0) wrote a fabricated arcaneWardMax/arcaneWardHp. The
    // guard sits at the CREATE branch's consumption point: loud console.error + popup,
    // ZERO writes (no active/max/hp seed, no log rows, no refusal-log row). The RESTORE
    // leg never consumes intMod — a corrupt row must NOT over-refuse it (the pin
    // below). Rules-true 0/negative INT rides (the migrated rule-true-0 test above
    // owns the 0 face).
    it.each([
        ['missing Intelligence row', undefined],
        ['non-numeric Intelligence bonus', 'abc'],
    ])('refuses ward creation loudly with zero writes when %s', async (_label, intBonus) => {
        getRuntimeValue.mockImplementation(() => false);
        const stats = intBonus === undefined
            ? { name: 'TestWizard', rules: '2024', level: 5 }
            : makeWizardStats('TestWizard', 5, intBonus);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                stats,
                'Shield',
                1,
                campaignName,
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Arcane Ward',
                    description: 'Arcane Ward could not be created — its Intelligence modifier is invalid. No ward was created.',
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain('[arcaneWardHandler] Refusing ward creation — the Intelligence modifier is missing or corrupt');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // Class A (no-fallback law) regression — the LEVEL face of the ward-seed family:
    // wizardLevel is consumed BARE in the ward-pool seed (maxHp = level*2 + intMod →
    // the active/max/hp runtime writes + the log's "Ward HP" claim). The census proved
    // level CAN be missing in practice (the UPLOAD lane persists level-less characters
    // with no level validation) — a missing/null level NaNs the whole seed (Ward HP:
    // NaN committed). The guard sits at the CREATE branch's consumption point: loud
    // console.error + popup, ZERO writes (no active/max/hp seed, no log rows, no
    // refusal-log row). Rules-true finite levels fold unchanged (the healthy seed test
    // above owns that face). The RESTORE leg never consumes level — the pin below.
    it.each([
        ['missing level', undefined],
        ['null level', null],
        ['non-numeric level', 'abc'],
    ])('refuses ward creation loudly with zero writes when %s', async (_label, level) => {
        getRuntimeValue.mockImplementation(() => false);
        const stats = { name: 'TestWizard', rules: '2024', level, abilities: [{ name: 'Intelligence', bonus: 3 }] };
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                stats,
                'Shield',
                1,
                campaignName,
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Arcane Ward',
                    description: 'Arcane Ward could not be created — its level is invalid. No ward was created.',
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain('[arcaneWardHandler] Refusing ward creation — the wizard level is missing or corrupt');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // The LEVEL guard is CREATE-branch-only (the restore leg never consumes level):
    // a corrupt level must NOT over-refuse the restore (mirror of the INT restore-leg
    // pin above — the guard placement itself is pinned).
    it('does NOT over-refuse the restore leg on a corrupt level (the restore never consumes level)', async () => {
        getRuntimeValue.mockImplementation(ACTIVE_WARD);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                makeWizardStats('TestWizard', undefined, 3),
                'Shield',
                1,
                campaignName,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('restored 2 HP');
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 10, campaignName);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('does NOT over-refuse the restore leg on a corrupt Intelligence row (the restore never consumes intMod)', async () => {
        getRuntimeValue.mockImplementation(ACTIVE_WARD);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                makeWizardStats('TestWizard', 5, 'abc'),
                'Shield',
                1,
                campaignName,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('restored 2 HP');
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 10, campaignName);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it.each([
        ['a 1st-level slot restores 2 HP', 1, 10, 'restored 2 HP'],
        ['a 3rd-level slot restores 6 HP, capped at max', 3, 13, 'restored 6 HP'],
        ['a non-numeric slot level defaults to level 1', 'invalid', 10, 'restored 2 HP'],
        ['a missing slot level defaults to level 1', undefined, 10, 'restored 2 HP'],
    ])('ward already active: %s — one HP write only, logged', async (_label, slotLevel, expectedHp, expectedText) => {
        getRuntimeValue.mockImplementation(ACTIVE_WARD);

        const result = await onAbjurationSpellCast(
            { name: 'Arcane Ward' },
            makeWizardStats('TestWizard', 5, 3),
            'Shield',
            slotLevel,
            campaignName,
        );

        // 8 + slot*2 capped at max 13; NO max/active rewrite and no slot consumption
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', expectedHp, campaignName);
        expect(result.payload.description).toContain(expectedText);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestWizard',
            abilityName: 'Arcane Ward',
            description: expect.stringContaining('restored'),
        }));
    });

    // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): the restore leg. A
    // non-numeric bucket coerces to NaN through Number(), and Math.min RETURNS
    // NaN with a NaN argument — pre-fix the restore wrote NaN. Both default legs
    // are `?? 0` (provably finite), so non-finite is a corrupt bucket only, and
    // the guard covers BOTH buckets (the arcaneWardMax face is the last row).
    // Refuse loudly, ZERO writes, static player-facing copy. Finiteness, not
    // typeof. Finite faces are covered by the restore block above.
    it.each([
        ['arcaneWardHp is a non-numeric string', 'abc', 13],
        ['arcaneWardHp is an object', {}, 13],
        ['arcaneWardHp is a literal NaN', NaN, 13],
        ['arcaneWardHp is an infinite number', Infinity, 13],
        ['arcaneWardMax is a non-numeric string', 8, 'abc'],
    ])('refuses the restore loudly with zero writes when %s', async (_label, wardHp, wardMax) => {
        getRuntimeValue.mockImplementation((player, key) => {
            if (key === 'arcaneWardActive') return true;
            if (key === 'arcaneWardHp') return wardHp;
            if (key === 'arcaneWardMax') return wardMax;
            return undefined;
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await onAbjurationSpellCast(
                { name: 'Arcane Ward' },
                makeWizardStats('TestWizard', 5, 3),
                'Shield',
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
        ['creation', () => false],
        ['restoration', ACTIVE_WARD],
    ])('throws when addEntry rejects during ward %s', async (_phase, wardSetup) => {
        getRuntimeValue.mockImplementation(wardSetup);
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
});
