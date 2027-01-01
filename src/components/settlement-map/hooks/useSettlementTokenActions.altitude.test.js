// Phase 6 flight cross-surface (improve 2027-01-01, owner ruling 2027-01-01
// "fix both now"): the settlement altitude commit seam — the indoor
// Map.jsx commitAltitudeStep's twin, pinned at the SEAM face (the decision
// bytes themselves are pinned in services/maps/altitudeCommit.test.js). The
// seam's laws: a refusal is a named enforcement_denied row (source
// 'altitude-step', byte-parity with the indoor row) + ZERO writes; a success
// writes the players[] row through the loader's updatePlayers lane (the
// sanctioned map-doc write lane, sibling rows preserved by id) and bills
// chargeMovement ONLY while the movement budget is active (face value, up
// AND down). Runtime reads are mocked (enforcement / turnState lanes), the
// same shape as the movement-budget pins.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../services/combat/chargeEconomy.js', () => ({
    chargeMovement: vi.fn(),
}));

import useSettlementTokenActions from './useSettlementTokenActions.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { chargeMovement } from '../../../services/combat/chargeEconomy.js';

const FLYER = { id: 'aasimartest', name: 'AasimarTest', gridX: 3, gridY: 4, flySpeed: 60 };
const GROUND_ONLY = { id: 'feyranger', name: 'FeyRanger', gridX: 5, gridY: 6 };

// Enforcement ON + a turnState pool: used feet 0, ceiling 60 → 60 left.
const enforcementOn = (usedFeet = 0) => {
    getRuntimeValue.mockImplementation((bucket, key) => {
        if (bucket === 'campaign' && key === 'enforcement') return { mode: 'on', movementBudget: true };
        if (bucket === 'campaign' && key === 'turnState') {
            return {
                AasimarTest: { movementUsedFeet: usedFeet },
                FeyRanger: { movementUsedFeet: usedFeet },
            };
        }
        return null;
    });
};

const buildHook = (players, overrides = {}) => {
    const updatePlayers = vi.fn();
    const hook = renderHook((props) => useSettlementTokenActions(props), {
        initialProps: {
            mapData: { players },
            setMapData: vi.fn(),
            updatePlayers,
            getGridFromEvent: vi.fn(() => null),
            isLocalhost: true,
            setNpcImages: vi.fn(),
            campaignName: 'test-campaign',
            characters: [],
            ...overrides,
        },
    });
    return { hook, updatePlayers };
};

describe('useSettlementTokenActions — altitude commit seam (Phase 6 cross-surface)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    it('the fly gate refuses a takeoff: named enforcement_denied row (source altitude-step) + ZERO movement', () => {
        enforcementOn();
        const { hook, updatePlayers } = buildHook([GROUND_ONLY]);
        hook.result.current.commitAltitudeStep(GROUND_ONLY, 1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'FeyRanger',
            bucket: 'movement',
            rule: 'movementBudget',
            source: 'altitude-step',
            reason: 'FeyRanger has no fly speed — cannot take off.',
        });
        expect(updatePlayers).not.toHaveBeenCalled(); // zero movement
        expect(chargeMovement).not.toHaveBeenCalled();
    });

    it('an over-budget step refuses instead of snapping: the named row + ZERO writes', () => {
        enforcementOn(60); // 60 ceiling − 60 used = 0 left < the 5-ft step
        const { hook, updatePlayers } = buildHook([FLYER]);
        hook.result.current.commitAltitudeStep(FLYER, 1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        const row = addEntry.mock.calls[0][1];
        expect(row.source).toBe('altitude-step');
        expect(row.reason).toContain('Out of movement — AasimarTest cannot climb 5 ft (0 ft left this turn).');
        expect(updatePlayers).not.toHaveBeenCalled();
        expect(chargeMovement).not.toHaveBeenCalled();
    });

    it('a refused DESCENT names descend in the copy (face value up AND down)', () => {
        enforcementOn(60);
        const airborne = { ...FLYER, altitudeFt: 10 };
        const { hook, updatePlayers } = buildHook([airborne]);
        hook.result.current.commitAltitudeStep(airborne, -1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1].reason).toContain('cannot descend 5 ft');
        expect(updatePlayers).not.toHaveBeenCalled();
    });

    it('enforcement OFF is passthrough: the step writes the row through updatePlayers, nothing bills', () => {
        getRuntimeValue.mockReturnValue(null);
        const { hook, updatePlayers } = buildHook([
            { id: 'other', name: 'Other', gridX: 0, gridY: 0 },
            FLYER,
        ]);
        hook.result.current.commitAltitudeStep(FLYER, 1);
        expect(addEntry).not.toHaveBeenCalled();
        expect(updatePlayers).toHaveBeenCalledTimes(1);
        const written = updatePlayers.mock.calls[0][0];
        // The id-keyed map: the flyer's row carries the new altitude, the
        // sibling row rides untouched (players[] is a whole-array write).
        expect(written).toEqual([
            { id: 'other', name: 'Other', gridX: 0, gridY: 0 },
            { ...FLYER, altitudeFt: 5 },
        ]);
        expect(chargeMovement).not.toHaveBeenCalled();
    });

    it('enforcement ON bills face value UP (the owner law) through chargeMovement', () => {
        enforcementOn();
        const { hook, updatePlayers } = buildHook([FLYER]);
        hook.result.current.commitAltitudeStep(FLYER, 1);
        expect(updatePlayers).toHaveBeenCalledTimes(1);
        expect(updatePlayers.mock.calls[0][0][0].altitudeFt).toBe(5);
        expect(chargeMovement).toHaveBeenCalledTimes(1);
        expect(chargeMovement).toHaveBeenCalledWith({
            creatureName: 'AasimarTest', feet: 5, campaignName: 'test-campaign',
        });
    });

    it('a zero-foot step (ground −) never refuses and never bills — the inert door face is what prevents stored zeros (indoor seam parity)', () => {
        enforcementOn();
        const { hook, updatePlayers } = buildHook([GROUND_ONLY]);
        hook.result.current.commitAltitudeStep(GROUND_ONLY, -1);
        // The fly gate is DIRECTIONAL (takeoff only) — a ground descent is a
        // legal zero-foot no-op, not a refusal.
        expect(addEntry).not.toHaveBeenCalled();
        expect(chargeMovement).not.toHaveBeenCalled();
        // The seam performs the write without a feet-0 special case (the
        // indoor seam's shape verbatim); the GROUND-BAND INERT FACE of the
        // menu door — not the seam — is what keeps a stored zero off disk.
        expect(updatePlayers).toHaveBeenCalledTimes(1);
        expect(updatePlayers.mock.calls[0][0][0].altitudeFt).toBe(0);
    });
});
