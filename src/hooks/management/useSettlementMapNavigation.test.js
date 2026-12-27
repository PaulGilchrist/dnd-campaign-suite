// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:36:15
// useSettlementMapNavigation (settlement-maps plan §4 item 5.3) — the two
// navigation handlers + the one-shot create intent: the 1-hit landing sets
// the mapsView by slug + the active map name + lands on the manager; the
// 0-hit offer stages the intent (type + settlementId) and lands on the
// manager; consuming retires the intent.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useSettlementMapNavigation from './useSettlementMapNavigation.js';

const renderNav = () => {
    const setMapsView = vi.fn();
    const setActiveMapName = vi.fn();
    const setActiveView = vi.fn();
    const result = renderHook(() => useSettlementMapNavigation({
        setMapsView, setActiveMapName, setActiveView,
    }));
    return { ...result, setMapsView, setActiveMapName, setActiveView };
};

describe('useSettlementMapNavigation', () => {
    it('the 1-hit landing navigates by slug + display name and lands on the manager', () => {
        const { result, setMapsView, setActiveMapName, setActiveView } = renderNav();
        const mapRow = { name: 'Ironhaven Town', slug: 'ironhaven-town', type: 'settlement' };

        act(() => { result.current.handleOpenSettlementMap(mapRow); });

        expect(setMapsView).toHaveBeenCalledWith({
            type: 'map', mapName: 'ironhaven-town', mapDisplayName: 'Ironhaven Town',
        });
        expect(setActiveMapName).toHaveBeenCalledWith('ironhaven-town');
        expect(setActiveView).toHaveBeenCalledWith('mapsManager');
    });

    it('the 0-hit offer stages the create intent (settlement + size class) once and consumes it', () => {
        const { result, setMapsView, setActiveView } = renderNav();

        // Settlements.jsx passes the record's size class as the 2nd arg — the
        // producer half of the Phase-6 generator pre-fill contract.
        act(() => { result.current.handleCreateSettlementMap('Ironhaven', 'city'); });

        expect(result.current.settlementMapIntent).toEqual({
            type: 'settlement', settlementId: 'Ironhaven', sizeClass: 'city',
        });
        // The manager LISTING arms in lockstep (the handleMapsClick law —
        // 'none' would render null for the GM).
        expect(setMapsView).toHaveBeenCalledWith({ type: 'manager' });
        expect(setActiveView).toHaveBeenCalledWith('mapsManager');

        act(() => { result.current.consumeCreateIntent(); });
        expect(result.current.settlementMapIntent).toBeNull();
    });
});
