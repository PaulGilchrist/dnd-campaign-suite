// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Pure area-membership math for the Forcecage picker's in-modal area helper
// (backlog 2026-12-01 run D, owner shape "A"). Mirrors the sync aura-lane
// convention (coronaAuraUtils): the caller carries the map document, the
// module applies the pure comparator. Membership rule + citation live in
// areaMembership.js's header comment.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetActiveMapName = vi.fn();
const mockLoadMapData = vi.fn();

vi.mock('./spellOverlayService.js', () => ({
    getActiveMapName: (...args) => mockGetActiveMapName(...args),
}));
vi.mock('./mapsService.js', () => ({
    loadMapData: (...args) => mockLoadMapData(...args),
}));

import {
    authoredCubeSideFt,
    listTokenCandidates,
    computeCubeMembership,
    loadActiveIndoorMap,
} from './areaMembership.js';

// 5-ft-cell fixture: cube side 20 ft centered on (10,10) fully covers the
// 3×3-cell block |dx|,|dy| ≤ 1 (reach 7.5 ft ≤ half 10 ft); a 2-cell offset
// reaches 12.5 ft — partially covered, pushed away by the book text, outside.
const MAP_5FT = {
    type: 'indoor',
    gridSize: 5,
    players: [
        { id: 'w', name: 'Wizard', gridX: 10, gridY: 10 },
        { id: 'n', name: 'NearAlly', gridX: 10, gridY: 11 },
        { id: 'd', name: 'DiagAlly', gridX: 11, gridY: 11 },
        { id: 'f', name: 'FarFoe', gridX: 10, gridY: 20 },
        { id: 'e', name: 'EdgeFoe', gridX: 12, gridY: 10 },
    ],
    placedItems: [
        { name: 'GoblinToken', type: 'npc', gridX: 10, gridY: 9 },
        { name: 'GridlessGoblin', type: 'npc' },
    ],
};

// 20-ft-cell fixture (battle-arena scale): the center cell's own footprint is
// EXACTLY the 20-ft cube — reach 10 ft = half 10 ft, the inclusive-boundary
// face. Every adjacent cell reaches 30 ft and is provably outside.
const MAP_20FT = {
    type: 'indoor',
    gridSize: 20,
    players: [
        { id: 'a', name: 'Center', gridX: 10, gridY: 10 },
        { id: 'b', name: 'Adjacent', gridX: 10, gridY: 11 },
    ],
    placedItems: [],
};

const CANDIDATES = ['Wizard', 'NearAlly', 'DiagAlly', 'FarFoe', 'EdgeFoe', 'GoblinToken', 'GridlessGoblin', 'GhostPC'];

beforeEach(() => {
    mockGetActiveMapName.mockReset();
    mockLoadMapData.mockReset();
});

describe('authoredCubeSideFt', () => {
    it.each([
        ['5e disk shape {type:"cube", size:20}', { type: 'cube', size: 20 }],
        ['2024 disk shape {shape:"cage", size:"20 feet on a side"}', { shape: 'cage', size: '20 feet on a side' }],
    ])('parses the %s', (_label, areaOfEffect) => {
        expect(authoredCubeSideFt(areaOfEffect)).toBe(20);
    });

    it('returns null for non-cube shapes and unparseable/absent data', () => {
        expect(authoredCubeSideFt({ type: 'sphere', size: 20 })).toBeNull();
        expect(authoredCubeSideFt({ type: 'cube', size: 'wide' })).toBeNull();
        expect(authoredCubeSideFt({ type: 'cube', size: 0 })).toBeNull();
        expect(authoredCubeSideFt(null)).toBeNull();
        expect(authoredCubeSideFt(undefined)).toBeNull();
    });
});

describe('listTokenCandidates', () => {
    it('keeps only candidates with a positioned token (players AND placedItems)', () => {
        expect(listTokenCandidates(MAP_5FT, CANDIDATES)).toEqual([
            'Wizard', 'NearAlly', 'DiagAlly', 'FarFoe', 'EdgeFoe', 'GoblinToken',
        ]);
    });

    it('returns an empty list without a map document', () => {
        expect(listTokenCandidates(null, CANDIDATES)).toEqual([]);
    });
});

describe('computeCubeMembership', () => {
    it('splits candidates into inside/outside/unknown on a 5-ft grid', () => {
        const m = computeCubeMembership(MAP_5FT, CANDIDATES, 'Wizard', 20);
        expect(m.inside).toEqual(['Wizard', 'NearAlly', 'DiagAlly', 'GoblinToken']);
        expect(m.outside).toEqual(['FarFoe', 'EdgeFoe']);
        // Gridless token and tokenless candidate are both position-unknown —
        // never provably outside, so they stay manually selectable.
        expect(m.unknown).toEqual(['GridlessGoblin', 'GhostPC']);
    });

    it('counts the exact-boundary face as inside (20-ft cell fills a 20-ft cube)', () => {
        const m = computeCubeMembership(MAP_20FT, ['Center', 'Adjacent'], 'Center', 20);
        // |d| = 0 ⇒ reach 0×20 + 20/2 = 10 ft = sideFt/2 exactly — inclusive.
        expect(m.inside).toEqual(['Center']);
        // |d| = 1 ⇒ 1×20 + 10 = 30 ft > 10 ft.
        expect(m.outside).toEqual(['Adjacent']);
    });

    it('returns null when the area is unmeasurable (no positioned center, missing/garbage grid or side)', () => {
        expect(computeCubeMembership(MAP_5FT, CANDIDATES, 'GhostPC', 20)).toBeNull();
        expect(computeCubeMembership({ ...MAP_5FT, gridSize: undefined }, CANDIDATES, 'Wizard', 20)).toBeNull();
        expect(computeCubeMembership({ ...MAP_5FT, gridSize: 0 }, CANDIDATES, 'Wizard', 20)).toBeNull();
        expect(computeCubeMembership(MAP_5FT, CANDIDATES, 'Wizard', null)).toBeNull();
    });
});

describe('loadActiveIndoorMap', () => {
    it('returns null with no active map, without opening the fetch lane', async () => {
        mockGetActiveMapName.mockReturnValue(null);
        expect(await loadActiveIndoorMap('test-campaign')).toBeNull();
        expect(mockLoadMapData).not.toHaveBeenCalled();
    });

    it('loads the active indoor document', async () => {
        mockGetActiveMapName.mockReturnValue('qa-fc-area');
        mockLoadMapData.mockResolvedValue(MAP_5FT);
        expect(await loadActiveIndoorMap('test-campaign')).toBe(MAP_5FT);
        expect(mockLoadMapData).toHaveBeenCalledWith('test-campaign', 'qa-fc-area');
    });

    it('returns null for an active OUTDOOR map and for failed loads', async () => {
        mockGetActiveMapName.mockReturnValue('hex');
        mockLoadMapData.mockResolvedValue({ type: 'outdoor' });
        expect(await loadActiveIndoorMap('test-campaign')).toBeNull();
        mockLoadMapData.mockRejectedValue(new Error('404'));
        expect(await loadActiveIndoorMap('test-campaign')).toBeNull();
        mockLoadMapData.mockResolvedValue(null);
        expect(await loadActiveIndoorMap('test-campaign')).toBeNull();
    });
});
