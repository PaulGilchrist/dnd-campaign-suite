// Lane: useMintEncounterConfirm — the party-marker "Start Encounter" door's
// named-confirm tier + audit row (unified confirm family — the arena-mint
// sibling of PlacedEncounterConfirms START and the indoor
// EncounterTokenConfirmModals pair). OWNED here: the pending-descriptor
// staging (the arena label bytes the mint will create), cancel inertness
// (zero writes), confirm-before-mint ordering, the ONE audit row's shape
// (mirroring the auto-encounter log copy — autoEncounterService's
// 'auto_encounter_started' row: type 'automation' + automationType stamp +
// battleMap field + prose naming the arena), and the rejection-normalization
// idiom (a throw leaves no row).
//
// NOT OWNED — cited to owner lanes (do not re-pin here):
//   the confirm chrome (CTA/copy/routing)      → MintEncounterConfirm.test.jsx
//   the menu click that arms the door          → PartyMarkerLayer.test.jsx
//   the mint lane itself (name/slug/payload)   → useEncounterGeneration.test.js
//   the shared dialog shell (a11y/trap/Escape) → common/DeleteConfirmModal.test.jsx
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMintEncounterConfirm from './useMintEncounterConfirm.js';
import { addEntry } from '../../../services/ui/logService.js';

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

// House convention (RiverLayer.test.jsx): console.error spies restored here.
afterEach(() => {
    vi.restoreAllMocks();
});

const setup = (overrides = {}) => {
    const mintEncounterMap = vi.fn();
    const { result } = renderHook(() => useMintEncounterConfirm({
        campaignName: 'test-campaign',
        mapName: 'test-map.json',
        parentDisplayName: undefined,
        mintEncounterMap,
        ...overrides,
    }));
    return { result, mintEncounterMap };
};

describe('useMintEncounterConfirm — arm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        addEntry.mockResolvedValue({});
    });

    it('requestMint stages the descriptor with the arena label the mint will create — ZERO writes', () => {
        const { result, mintEncounterMap } = setup();
        act(() => { result.current.requestMint(5, 3); });
        // The SAME builder the manual branch runs (no eventTitle) — the modal,
        // the Maps list, and the audit row name the arena with identical bytes.
        expect(result.current.pendingMint).toEqual({
            col: 5, row: 3, arenaName: 'Test Map - Encounter at (5,3)', terrainType: null,
        });
        expect(mintEncounterMap).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('the authored parent display name wins verbatim in the staged label', () => {
        const { result } = setup({ parentDisplayName: 'Faerûn Overview' });
        act(() => { result.current.requestMint(2, 7); });
        expect(result.current.pendingMint.arenaName).toBe('Faerûn Overview - Encounter at (2,7)');
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('useMintEncounterConfirm — cancel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        addEntry.mockResolvedValue({});
    });

    it('is inert: clears the arm with zero writes — no mint, no navigation, no row', () => {
        const { result, mintEncounterMap } = setup();
        act(() => { result.current.requestMint(5, 3); });
        act(() => { result.current.cancelMint(); });
        expect(result.current.pendingMint).toBe(null);
        expect(mintEncounterMap).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('useMintEncounterConfirm — confirm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        addEntry.mockResolvedValue({});
    });

    it('mints through the generation lane and ONLY THEN writes the ONE audit row (family shape)', async () => {
        const { result, mintEncounterMap } = setup();
        mintEncounterMap.mockResolvedValue('Test Map - Encounter at (5,3)');
        act(() => { result.current.requestMint(5, 3); });

        await act(async () => { await result.current.confirmMint(); });

        // The mint rides the SAME lane the bare door fired, at the armed hex
        // (no water-mode declaration on a non-water arm → nulls ride through).
        expect(mintEncounterMap).toHaveBeenCalledTimes(1);
        expect(mintEncounterMap).toHaveBeenCalledWith(5, 3, [], null, null);
        // The arm retires with the confirm.
        expect(result.current.pendingMint).toBe(null);
        // ONE row, mirroring the auto-encounter log copy's type/stamp/claim
        // shape, naming the arena identically to the created map.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'manual_encounter_map_minted',
            battleMap: 'Test Map - Encounter at (5,3)',
            description: 'Manual encounter map minted: "Test Map - Encounter at (5,3)" — find it in the Maps list.',
        });
    });

    it('a rejected mint is caught loudly and leaves NO row (the preserved idiom)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { result, mintEncounterMap } = setup();
        mintEncounterMap.mockRejectedValue(new Error('generator exploded'));
        act(() => { result.current.requestMint(5, 3); });

        await act(async () => { await result.current.confirmMint(); });

        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('[useMintEncounterConfirm]');
        expect(errSpy.mock.calls[0][1]).toBeInstanceOf(Error);
        expect(addEntry).not.toHaveBeenCalled();
        expect(result.current.pendingMint).toBe(null);
    });

    it('a null mint result (the lane\'s own caught failure) leaves NO row', async () => {
        const { result, mintEncounterMap } = setup();
        mintEncounterMap.mockResolvedValue(null);
        act(() => { result.current.requestMint(5, 3); });

        await act(async () => { await result.current.confirmMint(); });

        expect(mintEncounterMap).toHaveBeenCalledTimes(1);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('confirm with nothing armed is a no-op — no mint, no row', async () => {
        const { result, mintEncounterMap } = setup();
        await act(async () => { await result.current.confirmMint(); });
        expect(mintEncounterMap).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a failed row write is loud but never unwinds the mint', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { result, mintEncounterMap } = setup();
        mintEncounterMap.mockResolvedValue('Test Map - Encounter at (5,3)');
        addEntry.mockRejectedValue(new Error('disk full'));
        act(() => { result.current.requestMint(5, 3); });

        await act(async () => { await result.current.confirmMint(); });

        expect(mintEncounterMap).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('mint audit log failed');
    });
});