// Phase 6 flight (owner ruling 2026-12-31, Q3): the occupancy/redirect law
// applies PER BAND — a flyer may occupy the cell above a walker (bands differ,
// neither blocks the other); two tokens in the SAME band still cannot share a
// cell (the redirect law verbatim, per band). Absent/junk altitude reads as
// the ground band, so a grounded board behaves byte-identically to the
// pre-Phase-6 law. The redirect math itself (findNearestValid / findFreeSquare)
// is unchanged — this file pins the BAND SET the redirect reads.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../combat/opportunityTrigger.js', () => ({
    onTokenMoveLanded: vi.fn(() => Promise.resolve()),
}));

import { commitTokenMove } from './tokenMoveCommit.js';

const MOVER = { id: 'm1', name: 'Mover', gridX: 1, gridY: 1 };
const AIRBORNE = { id: 'm2', name: 'Flyer', gridX: 9, gridY: 9, altitudeFt: 20 };
const GROUNDED = { id: 'm3', name: 'Walker', gridX: 9, gridY: 9 };

/** Runs one commit and returns the final cell the write lane landed on. */
const commitDrop = (mover, targetX, targetY, others) => {
    let written = null;
    const setMapData = (updater) => {
        const prev = { players: [mover, ...others] };
        written = updater(prev);
    };
    commitTokenMove({
        player: mover,
        mapData: { players: [mover, ...others] },
        gridSize: 20,
        walls: new Set(),
        placedItems: [],
        campaignName: null, // enforcement passthrough — the redirect law is enforcement-independent
        characters: [],
        requestedX: targetX,
        requestedY: targetY,
        startX: mover.gridX,
        startY: mover.gridY,
        unconstrained: false,
        reachable: new Set([`${targetX},${targetY}`]),
        setMapData,
        showSnapToast: vi.fn(),
        setPopupHtml: vi.fn(),
    });
    const row = written.players.find((c) => c.id === mover.id);
    return { gridX: row.gridX, gridY: row.gridY };
};

describe('commitTokenMove — per-band occupancy (Phase 6 flight)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a GROUNDED mover drops onto a cell held by an AIRBORNE token: lands there (bands differ)', () => {
        const out = commitDrop({ ...MOVER }, 9, 9, [AIRBORNE]);
        expect(out).toEqual({ gridX: 9, gridY: 9 });
    });

    it('an AIRBORNE mover drops onto a cell held by a GROUNDED token: lands there (flies over)', () => {
        const out = commitDrop({ ...MOVER, altitudeFt: 20 }, 9, 9, [GROUNDED]);
        expect(out).toEqual({ gridX: 9, gridY: 9 });
    });

    it('a GROUNDED mover drops onto a GROUNDED-occupied cell: redirects (the law verbatim)', () => {
        const out = commitDrop({ ...MOVER }, 9, 9, [GROUNDED]);
        expect(out).not.toEqual({ gridX: 9, gridY: 9 });
    });

    it('an AIRBORNE mover drops onto an AIRBORNE-occupied cell: redirects (same band cannot share)', () => {
        const out = commitDrop({ ...MOVER, altitudeFt: 20 }, 9, 9, [{ ...AIRBORNE, altitudeFt: 30 }]);
        expect(out).not.toEqual({ gridX: 9, gridY: 9 });
    });

    it('a grounded board is byte-identical to the pre-Phase-6 law (every occupant ground-band)', () => {
        const out = commitDrop({ ...MOVER }, 9, 9, [GROUNDED, { ...GROUNDED, id: 'm4', name: 'Walker2', gridX: 2, gridY: 2 }]);
        expect(out).not.toEqual({ gridX: 9, gridY: 9 });
        const clear = commitDrop({ ...MOVER }, 5, 5, [GROUNDED]);
        expect(clear).toEqual({ gridX: 5, gridY: 5 });
    });
});
