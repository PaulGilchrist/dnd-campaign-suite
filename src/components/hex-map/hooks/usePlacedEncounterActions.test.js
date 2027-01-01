// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:58:04
// Lane: usePlacedEncounterActions — the placed-encounter marker actions
// (encounter-map-bindings Phase 1). Pinned owner rulings 2026-12-28: START
// rides the shared start engine and never consumes the placement; DELETE
// removes the ROW only (the saved encounter survives — map-side acts never
// destroy campaign assets); the confirms are STAGED descriptors (cancel is
// fully inert); toggles write through setPlacedEncounters and close the menu.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ startSavedEncounterFromMap: vi.fn() }));
vi.mock('../../../services/encounters/startEncounterFromMap.js', () => ({
    startSavedEncounterFromMap: (...args) => h.startSavedEncounterFromMap(...args),
}));

import usePlacedEncounterActions from './usePlacedEncounterActions.js';

const PLACEMENTS = [
    { id: 'p1', encounterId: 'goblin-ambush', col: 1, row: 2, repeat: false, visible: false },
    { id: 'p2', encounterId: 'wolf-trail', col: 4, row: 4, repeat: true, visible: true },
];
const CHARACTERS = [{ name: 'Alice' }];

let errorSpy;
function setup(overrides = {}) {
    const api = {
        campaignName: 'test-campaign',
        characters: CHARACTERS,
        isLocalhost: true,
        placedEncounters: PLACEMENTS,
        setPlacedEncounters: vi.fn(),
        showMapToast: vi.fn(),
        ...overrides,
    };
    const result = renderHook(() => usePlacedEncounterActions(api)).result;
    return { api, result };
}

beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('usePlacedEncounterActions — the marker menu', () => {
    it('opens on a known id with the LIVE row and ignores unknown ids', () => {
        const { result } = setup();
        act(() => result.current.openPlacedMenu('p1'));
        expect(result.current.placedMenuId).toBe('p1');
        expect(result.current.placedMenuEntry).toEqual(PLACEMENTS[0]);

        act(() => result.current.openPlacedMenu('nope'));
        expect(result.current.placedMenuId).toBe('p1'); // unchanged
        expect(errorSpy).not.toHaveBeenCalled(); // unknown id is silent, not an error

        act(() => result.current.closePlacedMenu());
        expect(result.current.placedMenuId).toBeNull();
        expect(result.current.placedMenuEntry).toBeNull();
    });

    it('a LAN visitor arms NOTHING (the single GM gate on the marker menu)', () => {
        const { result } = setup({ isLocalhost: false });
        act(() => result.current.openPlacedMenu('p1'));
        expect(result.current.placedMenuId).toBeNull();
        expect(result.current.placedMenuEntry).toBeNull();
    });
});

describe('usePlacedEncounterActions — the drop door', () => {
    it('an encounter chip appends the canonical HIDDEN placement row and reports handled', () => {
        const { api, result } = setup();
        let handled;
        act(() => {
            handled = result.current.handleEncounterDrop('encounter:goblin-ambush', { col: 4, row: 6 });
        });
        expect(handled).toBe(true);
        expect(api.setPlacedEncounters).toHaveBeenCalledTimes(1);
        expect(api.setPlacedEncounters.mock.calls[0][0]([])).toEqual([
            { id: expect.any(String), encounterId: 'goblin-ambush', col: 4, row: 6, repeat: false, visible: false },
        ]);
    });

    it('refuses an empty encounter chip silently, and reports non-encounter payloads UNhandled', () => {
        const { api, result } = setup();
        let emptyHandled;
        act(() => {
            emptyHandled = result.current.handleEncounterDrop('encounter:', { col: 1, row: 1 });
        });
        expect(emptyHandled).toBe(true); // the host must not fall through to its POI branch
        expect(api.setPlacedEncounters).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();

        let otherHandled;
        act(() => {
            otherHandled = result.current.handleEncounterDrop('city', { col: 1, row: 1 });
        });
        expect(otherHandled).toBe(false); // UNhandled → the host falls through to the POI branch
        expect(api.setPlacedEncounters).not.toHaveBeenCalled();
    });
});

describe('usePlacedEncounterActions — the toggles', () => {
    it('toggleRepeat flips the flag and closes the menu', () => {
        const { api, result } = setup();
        act(() => result.current.toggleRepeat('p1'));
        const updater = api.setPlacedEncounters.mock.calls[0][0];
        expect(updater(PLACEMENTS)[0]).toMatchObject({ id: 'p1', repeat: true });
        expect(result.current.placedMenuId).toBeNull();
    });

    it('toggleVisible writes the explicit boolean (absent/false → true, true → false)', () => {
        const { api, result } = setup();
        act(() => result.current.toggleVisible('p1'));
        act(() => result.current.toggleVisible('p2'));
        const first = api.setPlacedEncounters.mock.calls[0][0](PLACEMENTS);
        const second = api.setPlacedEncounters.mock.calls[1][0](PLACEMENTS);
        expect(first[0].visible).toBe(true);   // the hidden default reveals
        expect(second[1].visible).toBe(false); // a revealed marker hides
    });
});

describe('usePlacedEncounterActions — START (confirm-staged, never consumes)', () => {
    it('stages the confirm with the encounter name + display title, closing the menu; cancelStart is inert', () => {
        const { result } = setup();
        act(() => result.current.requestStart('p1'));
        expect(result.current.pendingStart).toEqual({ encounterId: 'goblin-ambush', title: 'Goblin Ambush' });
        expect(result.current.placedMenuId).toBeNull();
        expect(h.startSavedEncounterFromMap).not.toHaveBeenCalled(); // staged, not fired
        act(() => result.current.cancelStart());
        expect(result.current.pendingStart).toBeNull(); // cancel only clears the staged slot
    });

    it('confirmStart rides the shared engine, toasts the joined title, and clears the staged slot', async () => {
        h.startSavedEncounterFromMap.mockResolvedValue({ title: 'Goblin Ambush', count: 2 });
        const { api, result } = setup();
        act(() => result.current.requestStart('p1'));
        await act(async () => { await result.current.confirmStart(); });
        expect(h.startSavedEncounterFromMap).toHaveBeenCalledWith({
            campaignName: 'test-campaign',
            encounterName: 'goblin-ambush',
            characters: CHARACTERS,
        });
        expect(api.showMapToast).toHaveBeenCalledWith('"Goblin Ambush" joined initiative', 4000);
        // NON-STICKY channel (backlog 2027-01-01): the exact-args pin above
        // excludes a sticky third argument — the success leg keeps the plain
        // (message, duration) face and auto-hides.
        expect(result.current.pendingStart).toBeNull();
        // START NEVER CONSUMES: no placement write of any kind (owner ruling).
        expect(api.setPlacedEncounters).not.toHaveBeenCalled();
    });

    it('a failed start toasts the failure copy STICKY and writes nothing (no console stacking)', async () => {
        // Owner ruling 2027-01-01 (bug-unresolved-monster-index-loud-refusal):
        // the door mirrors the indoor token-menu idiom — an honest Error
        // carries the refusal copy (the hydration rule names the unresolved
        // row), so the GM learns WHY the start refused; a non-Error still
        // gets the generic face. Backlog 2027-01-01: the refusal leg rides
        // the STICKY channel ({ sticky: true } third argument — no auto-hide,
        // × dismiss control; the indoor door's acknowledgement posture), while
        // the success leg above keeps the 4000ms non-sticky face. The channel
        // SEMANTICS themselves (sticky persists, non-sticky auto-hides, later
        // non-sticky replaces) are pinned in useHexMapToast.test.js.
        const refusal = new Error('Encounter refused — "Ghost Beast" is not in the bestiary and matches no campaign NPC with combat stats');
        h.startSavedEncounterFromMap.mockRejectedValue(refusal);
        const { api, result } = setup();
        act(() => result.current.requestStart('p1'));
        await act(async () => { await result.current.confirmStart(); });
        expect(api.showMapToast).toHaveBeenCalledWith(refusal.message, 4000, { sticky: true });
        expect(api.setPlacedEncounters).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled(); // the failing layer owns the one app line
    });

    it('a non-Error failure still refuses STICKY with the generic copy', async () => {
        h.startSavedEncounterFromMap.mockRejectedValue('not an Error');
        const { api, result } = setup();
        act(() => result.current.requestStart('p1'));
        await act(async () => { await result.current.confirmStart(); });
        expect(api.showMapToast).toHaveBeenCalledWith('Failed to start encounter', 4000, { sticky: true });
    });

    it('the popover door stages the SAME confirm slot from the RAW name', () => {
        const { result } = setup();
        act(() => result.current.requestStartByName('goblin-ambush'));
        expect(result.current.pendingStart).toEqual({ encounterId: 'goblin-ambush', title: 'Goblin Ambush' });
    });

    it('every refusal door refuses LOUDLY with zero state change (unknown id, missing name, unknown delete id)', () => {
        const { result } = setup();
        act(() => result.current.requestStart('nope'));
        expect(result.current.pendingStart).toBeNull();
        act(() => result.current.requestStartByName(''));
        expect(result.current.pendingStart).toBeNull();
        act(() => result.current.requestDelete('nope'));
        expect(result.current.pendingDelete).toBeNull();
        expect(errorSpy).toHaveBeenCalledTimes(3);
    });
});

describe('usePlacedEncounterActions — DELETE (row only, saved encounter survives)', () => {
    it('stages the confirm naming the encounter title; cancelDelete is inert; confirmDelete filters the ROW only', () => {
        const { api, result } = setup();
        act(() => result.current.requestDelete('p1'));
        expect(result.current.pendingDelete).toEqual({ entryId: 'p1', title: 'Goblin Ambush' });
        expect(result.current.placedMenuId).toBeNull();

        act(() => result.current.cancelDelete());
        expect(result.current.pendingDelete).toBeNull();
        expect(api.setPlacedEncounters).not.toHaveBeenCalled(); // cancel writes nothing

        act(() => result.current.requestDelete('p1'));
        act(() => result.current.confirmDelete());
        const updater = api.setPlacedEncounters.mock.calls[0][0];
        expect(updater(PLACEMENTS)).toEqual([PLACEMENTS[1]]); // the ROW is gone, the rest survives
        expect(h.startSavedEncounterFromMap).not.toHaveBeenCalled(); // the encounters lane is never touched
    });
});
