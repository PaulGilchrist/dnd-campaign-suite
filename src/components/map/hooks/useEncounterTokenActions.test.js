// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:00:40
// Lane: useEncounterTokenActions — the two armed-token confirm lanes
// (encounter-map-bindings Phase 3, owner rulings 4 + 6).
// OWNED here: arm/confirm/cancel state for START (the shared start engine +
// success/failure toasts, no console stacking in the caller) and SET DELETE
// (on-map count in the descriptor, ONE filtered write on confirm, selection
// cleared). NOT owned: the menu row routing → ItemContextMenu.test.jsx; the
// start engine itself → services/encounters (Phase 0); the modal chrome →
// DeleteConfirmModal.test.jsx.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useEncounterTokenActions from './useEncounterTokenActions.js';

const { startFn } = vi.hoisted(() => ({ startFn: vi.fn() }));
vi.mock('../../../services/encounters/startEncounterFromMap.js', () => ({
    startSavedEncounterFromMap: startFn,
}));
// formatEncounterName stays REAL (pure display idiom); only the I/O surface is stubbed.
vi.mock('../../../services/encounters/encountersService.js', async () => {
    const actual = await vi.importActual('../../../services/encounters/encountersService.js');
    return { ...actual, loadEncounter: vi.fn() };
});

const ARMED = { id: 'tok-1', type: 'monster', name: 'Goblin', gridX: 1, gridY: 1, visible: true, fromEncounter: 'goblin-ambush' };
const UNARMED = { id: 'tok-2', type: 'monster', name: 'Ogre', gridX: 2, gridY: 2, visible: true };

describe('useEncounterTokenActions', () => {
    let placedItems;
    let selectedItem;
    let setPlacedItems;
    let setSelectedItem;
    let showMapNotice;
    let campaignName;
    let characters;

    beforeEach(() => {
        placedItems = [
            ARMED,
            { ...ARMED, id: 'tok-3' },
            { ...ARMED, id: 'tok-4' },
            UNARMED,
        ];
        selectedItem = { id: 'tok-1' };
        campaignName = 'test-campaign';
        characters = [{ name: 'Aria' }];
        showMapNotice = vi.fn();
        setPlacedItems = vi.fn((fn) => {
            placedItems = fn(placedItems);
            return placedItems;
        });
        setSelectedItem = vi.fn((v) => { selectedItem = v; });
        startFn.mockReset();
    });

    const getHook = () => renderHook(() => useEncounterTokenActions({
        campaignName, characters, placedItems,
        setPlacedItems, setSelectedItem, showMapNotice,
    })).result;

    // ── START lane ──────────────────────────────────────────────

    it('arms the start confirm with the formatted title from the stamp', () => {
        const result = getHook();
        act(() => result.current.requestStartEncounter(ARMED));
        expect(result.current.pendingStart).toEqual({ encounterName: 'goblin-ambush', title: 'Goblin Ambush' });
    });

    it('refuses loud on an unarmed ask (no pending state, zero side effects)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getHook();
        act(() => result.current.requestStartEncounter(UNARMED));
        expect(result.current.pendingStart).toBeNull();
        expect(showMapNotice).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('confirm runs the shared start engine with the campaign + stamp and toasts success', async () => {
        startFn.mockResolvedValue({ title: 'Goblin Ambush', count: 2 });
        const result = getHook();
        act(() => result.current.requestStartEncounter(ARMED));
        await act(async () => { await result.current.confirmStart(); });
        expect(startFn).toHaveBeenCalledTimes(1);
        expect(startFn).toHaveBeenCalledWith({ campaignName: 'test-campaign', encounterName: 'goblin-ambush', characters });
        expect(showMapNotice).toHaveBeenCalledWith('"Goblin Ambush" joined initiative');
        // The confirm is spent and the menu selection cleared (close-then-run).
        expect(result.current.pendingStart).toBeNull();
        expect(selectedItem).toBeNull();
    });

    it.each([
        [new Error('Start Encounter refused — "Goblin Ambush" has no monster roster'),
            'Start Encounter refused — "Goblin Ambush" has no monster roster'],
        ['boom', 'Start Encounter failed'],
    ])('catch toasts the sticky copy %j (Error → honest message, else generic — never console.error stacking) and spends the descriptor', async (thrown, expectedCopy) => {
        startFn.mockRejectedValue(thrown);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getHook();
        act(() => result.current.requestStartEncounter(ARMED));
        await act(async () => { await result.current.confirmStart(); });
        expect(showMapNotice).toHaveBeenCalledWith(expectedCopy, { sticky: true });
        expect(errSpy).not.toHaveBeenCalled();
        // Close-then-run holds on the failure leg too: the confirm is spent,
        // so a second press can never re-run the engine.
        expect(result.current.pendingStart).toBeNull();
        errSpy.mockRestore();
    });

    it('confirm with nothing armed is inert (no service call, no toast)', async () => {
        const result = getHook();
        await act(async () => { await result.current.confirmStart(); });
        expect(startFn).not.toHaveBeenCalled();
        expect(showMapNotice).not.toHaveBeenCalled();
    });

    it('cancelStart is fully inert', () => {
        const result = getHook();
        act(() => result.current.requestStartEncounter(ARMED));
        act(() => result.current.cancelStart());
        expect(result.current.pendingStart).toBeNull();
        expect(startFn).not.toHaveBeenCalled();
    });

    // ── SET DELETE lane ─────────────────────────────────────────

    it('arms the set-delete confirm with the ACTUAL on-map count (not a roster count)', () => {
        const result = getHook();
        act(() => result.current.requestSetDelete(ARMED));
        // 3 stamped rows on the map — the descriptor counts those, whatever
        // the saved roster holds.
        expect(result.current.pendingSetDelete).toEqual({ encounterName: 'goblin-ambush', title: 'Goblin Ambush', count: 3 });
    });

    it('confirm removes EVERY stamped row in ONE write, leaving the rest byte-identical', () => {
        const result = getHook();
        act(() => result.current.requestSetDelete(ARMED));
        act(() => result.current.confirmSetDelete());
        expect(setPlacedItems).toHaveBeenCalledTimes(1);
        expect(placedItems).toEqual([UNARMED]);
        expect(result.current.pendingSetDelete).toBeNull();
        expect(selectedItem).toBeNull();
    });

    it('refuses loud on an unarmed ask', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getHook();
        act(() => result.current.requestSetDelete(UNARMED));
        expect(result.current.pendingSetDelete).toBeNull();
        expect(setPlacedItems).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses loud with a visible notice when placedItems is not an array (zero writes)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = renderHook(() => useEncounterTokenActions({
            campaignName, characters,
            placedItems: undefined,
            setPlacedItems, setSelectedItem, showMapNotice,
        })).result;
        act(() => result.current.requestSetDelete(ARMED));
        expect(result.current.pendingSetDelete).toBeNull();
        expect(setPlacedItems).not.toHaveBeenCalled();
        expect(showMapNotice).toHaveBeenCalledWith('Delete refused — the map tokens are unavailable', { sticky: true });
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('cancelSetDelete is fully inert and an unarmed confirm writes nothing', () => {
        const result = getHook();
        act(() => result.current.cancelSetDelete());
        act(() => result.current.confirmSetDelete());
        expect(setPlacedItems).not.toHaveBeenCalled();
        expect(result.current.pendingSetDelete).toBeNull();
    });
});