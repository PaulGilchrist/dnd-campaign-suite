// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES shared save-or-move leg,
// plus the S288 shared offer gate. Both consumer lanes (the pipeline face and the
// Flurry lane) MOCK this module and delegate its unit pins HERE — these are the
// canonical pins for both faces. Pins: the validate-first refusals (no target /
// non-finite DC — ZERO writes), the trigger row, the save arming off the row's
// contract, and the move row ONLY on a failed save (exact row count — no fabricated
// rows either way). The generic save_result row is stamped by createSaveListener
// itself (savePrompt.js logSaveOutcome), so it is NOT re-stamped here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}));
vi.mock('../../common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
    // S288: resolveElementalStrikesOffer (the shared gate below) consumes the
    // row's save contract through buildSaveDc — the mock must supply it.
    buildSaveDc: vi.fn(),
}));
// S288: the shared gate reads the EA active flag through the runtime store.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

import { applyElementalStrikesSave, resolveElementalStrikesOffer, ELEMENTAL_STRIKE_DAMAGE_TYPES } from './elementalStrikesHandler.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const BASE = {
    targetName: 'Goblin',
    saveType: 'STR',
    saveDc: 15,
    playerName: 'TestMonk',
    featureName: 'Elemental Attunement',
    campaignName: 'test-campaign',
};

describe('elementalStrikesHandler.applyElementalStrikesSave', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ['FAILED save → trigger row + the move row', { success: false }, 2],
        ['SUCCESSFUL save → trigger row ONLY, no move row', { success: true }, 1],
    ])('%s', async (_label, saveResult, expectedRows) => {
        createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve(saveResult) });

        await applyElementalStrikesSave(BASE);

        // The save is armed off the row's contract, whichever way it resolves.
        expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
            targetName: 'Goblin',
            attackerName: 'TestMonk',
            saveType: 'STR',
            saveDc: 15,
        });
        // Log honesty (Class D): the ability_use TRIGGER row always, the move
        // row ONLY on a failed save — and NOTHING in between (exact count, so a
        // fabricated extra row fails the pin either way).
        expect(addEntry.mock.calls.every((c) => c[0] === 'test-campaign')).toBe(true);
        const rows = addEntry.mock.calls.map((c) => c[1]);
        expect(rows).toHaveLength(expectedRows);
        expect(rows[0]).toEqual(expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Elemental Attunement',
            targetName: 'Goblin',
        }));
        expect(rows[0].description).toContain('must make a STR saving throw (DC 15)');
        if (expectedRows === 2) {
            expect(rows[1].description).toContain('failed the STR save');
            expect(rows[1].description).toContain('may move it up to 10 feet');
        }
    });

    it.each([
        ['no target', { ...BASE, targetName: null }, 'No target'],
        ['non-finite DC', { ...BASE, saveDc: NaN }, 'Non-finite save DC'],
    ])('refuses LOUDLY on %s — no save armed, nothing logged', async (_label, input, fragment) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await applyElementalStrikesSave(input);
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(fragment));
        } finally {
            errSpy.mockRestore();
        }
    });
});

// S288 (fixpass — Flurry of Blows EA per-strike extension) — the ONE canonical
// Elemental Attunement offer gate shared by BOTH per-strike faces (the pipeline
// damageTypeModifiers face + the Flurry lane's chooser face). The gate ORDER is
// the landed B3 discipline: ROW FIRST (no flag read for a character without the
// row), then the ACTIVE flag, then validate-first on the row's OWN save
// contract, then buildSaveDc. Every refusal is loud and returns null — the
// strike lands at its normal damage type, nothing fabricated.
describe('elementalStrikesHandler.resolveElementalStrikesOffer', () => {
    const EA_ROW = { name: 'Elemental Attunement', automation: { type: 'elemental_attunement', saveType: 'STR', saveDc: 'ability', saveAbility: 'WIS' } };
    const CORRUPT_ROW = { name: 'Elemental Attunement', automation: { type: 'elemental_attunement' } };
    const makeStats = (features) => ({ name: 'TestMonk', class: features === undefined ? undefined : { major: { features } } });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns the offer off the row\'s OWN contract when the attunement is active', () => {
        getRuntimeValue.mockReturnValue(true);
        buildSaveDc.mockReturnValue(15);

        const offer = resolveElementalStrikesOffer(makeStats([EA_ROW]), 'test-campaign');

        expect(getRuntimeValue).toHaveBeenCalledWith('TestMonk', 'elementalAttunementActive', 'test-campaign');
        // The row's contract is CONSUMED, never re-authored.
        expect(buildSaveDc).toHaveBeenCalledWith(EA_ROW.automation, expect.objectContaining({ name: 'TestMonk' }));
        expect(offer).toEqual({
            featureName: 'Elemental Attunement',
            saveType: 'STR',
            saveDc: 15,
            types: ELEMENTAL_STRIKE_DAMAGE_TYPES,
        });
        expect(ELEMENTAL_STRIKE_DAMAGE_TYPES).toEqual(['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']);
    });

    it('NO EA ROW: returns null WITHOUT reading the active flag (row-first discipline)', () => {
        expect(resolveElementalStrikesOffer(makeStats([]), 'test-campaign')).toBeNull();
        expect(resolveElementalStrikesOffer({ name: 'TestMonk' }, 'test-campaign')).toBeNull();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(buildSaveDc).not.toHaveBeenCalled();
    });

    it('EA row but INACTIVE: returns null (the flag gate)', () => {
        getRuntimeValue.mockReturnValue(false);
        expect(resolveElementalStrikesOffer(makeStats([EA_ROW]), 'test-campaign')).toBeNull();
        expect(buildSaveDc).not.toHaveBeenCalled();
    });

    // Both loud refusals share one execution shape: active → refuse → null,
    // naming the holder. The corrupt row must be refused BEFORE buildSaveDc;
    // the non-finite case is decided BY buildSaveDc resolving NaN — the single
    // mockReturnValue(NaN) serves both (irrelevant when the row never gets there).
    it.each([
        ['CORRUPT save contract (no saveType/saveDc/saveAbility)', () => makeStats([CORRUPT_ROW]), 'save contract', true],
        ['non-finite resolved DC', () => makeStats([EA_ROW]), 'non-finite', false],
    ])('refuses LOUDLY on %s — names the holder, returns null, nothing fabricated', (_label, statsFor, fragment, buildSaveDcMustNotRun) => {
        getRuntimeValue.mockReturnValue(true);
        buildSaveDc.mockReturnValue(NaN);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(resolveElementalStrikesOffer(statsFor(), 'test-campaign')).toBeNull();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(fragment), 'TestMonk');
            if (buildSaveDcMustNotRun) expect(buildSaveDc).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });
});
