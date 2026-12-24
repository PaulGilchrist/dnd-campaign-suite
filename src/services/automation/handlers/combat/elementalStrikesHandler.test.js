// B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES shared save-or-move leg.
// The service is lane-agnostic (both the hook handler and the standalone pause twin call
// it after the typed damage lands). Pins: the validate-first refusals (no target /
// non-finite DC — ZERO writes), the trigger row, the save arming off the row's contract,
// and the move row ONLY on a failed save. The generic save_result row is stamped by
// createSaveListener itself (savePrompt.js logSaveOutcome), so it is NOT re-stamped here.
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

function loggedDescriptions() {
    return addEntry.mock.calls.map((c) => c[1].description);
}

describe('elementalStrikesHandler.applyElementalStrikesSave', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('arms the save off the row contract and logs the move ONLY on a FAILED save', async () => {
        createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve({ success: false }) });

        await applyElementalStrikesSave(BASE);

        expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
            targetName: 'Goblin',
            attackerName: 'TestMonk',
            saveType: 'STR',
            saveDc: 15,
        });
        const descriptions = loggedDescriptions();
        expect(descriptions.some((d) => d.includes('must make a STR saving throw (DC 15)'))).toBe(true);
        expect(descriptions.some((d) => d.includes('failed the STR save') && d.includes('may move it up to 10 feet'))).toBe(true);
    });

    it('logs NO move row on a SUCCESSFUL save (trigger row only)', async () => {
        createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve({ success: true }) });

        await applyElementalStrikesSave(BASE);

        const descriptions = loggedDescriptions();
        expect(descriptions.some((d) => d.includes('must make a STR saving throw'))).toBe(true);
        expect(descriptions.some((d) => d.includes('may move it up to 10 feet'))).toBe(false);
    });

    it('refuses LOUDLY with no target — no save armed, nothing logged', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await applyElementalStrikesSave({ ...BASE, targetName: null });
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errSpy).toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });

    it('refuses LOUDLY on a non-finite DC — no save armed, nothing logged', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await applyElementalStrikesSave({ ...BASE, saveDc: NaN });
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errSpy).toHaveBeenCalled();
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

    it('CORRUPT save contract: refuses LOUDLY (names the holder), returns null — buildSaveDc never runs', () => {
        getRuntimeValue.mockReturnValue(true);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const badRow = { name: 'Elemental Attunement', automation: { type: 'elemental_attunement' } };
            expect(resolveElementalStrikesOffer(makeStats([badRow]), 'test-campaign')).toBeNull();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('save contract'), 'TestMonk');
            expect(buildSaveDc).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });

    it('non-finite DC: refuses LOUDLY, returns null — nothing fabricated', () => {
        getRuntimeValue.mockReturnValue(true);
        buildSaveDc.mockReturnValue(NaN);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(resolveElementalStrikesOffer(makeStats([EA_ROW]), 'test-campaign')).toBeNull();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('non-finite'), 'TestMonk');
        } finally {
            errSpy.mockRestore();
        }
    });
});
