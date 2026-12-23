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
}));

import { applyElementalStrikesSave } from './elementalStrikesHandler.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener } from '../../common/savePrompt.js';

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
