// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// ─── Lane: Map CONTAINER — settlement dispatch (settlement-maps plan §3.1) ──
// Proves the THIRD-kind branch: a `type: 'settlement'` document routes to
// SettlementMap (never the indoor chrome), with the doc's authored displayName
// as parentDisplayName — and the #798 remount law rides the same key={mapName}
// the outdoor branch uses (a settlement→settlement flip remounts, so the
// loader's never-reset guard cannot carry the old map's document).
//
// The SettlementMap stub owns a MOUNT census ([] deps via a ref), so a
// prop-churn "fix" without the key is observable as a census of one, not two.
// Everything else in the Map subtree is inert (each lane has its own suite).

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const H = vi.hoisted(() => ({
    settlementMounts: [],   // mapName per SettlementMap MOUNT (lifecycle census)
    settlementProps: [],    // props per render (dispatch contract)
    mapDoc: null,           // the document the mocked indoor loader hands Map
}));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    loadMapData: vi.fn(() => Promise.resolve({})),
    saveMapData: vi.fn(() => Promise.resolve()),
    createMap: vi.fn(() => Promise.resolve({ name: 'test', alreadyExists: false })),
    formatMapName: vi.fn((name) => name || ''),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: () => Promise.resolve([]),
}));

vi.mock('./hooks/useMapLoader.js', () => ({
    default: vi.fn(() => ({
        mapData: H.mapDoc,
        setMapData: vi.fn(),
        placedItems: [],
        setPlacedItems: vi.fn(),
        flushSave: vi.fn(),
        saveFailed: false,
        saveFailureCopy: null,
        saveRetryExhausted: false,
        retrySave: vi.fn(),
        mergeUnflushedPlayers: vi.fn(),
    })),
}));

vi.mock('./hooks/useZoomPan.js', () => ({
    default: vi.fn(() => ({
        zoom: 1, panX: 0, panY: 0,
        zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(),
        gridCenterX: (gx) => gx * 40 + 20,
        gridCenterY: (gy) => gy * 40 + 20,
        getGridFromEvent: vi.fn(() => ({ gridX: 5, gridY: 5 })),
        panning: false,
        handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(),
        handleWheel: vi.fn(), clientToSVG: vi.fn(),
    })),
}));

vi.mock('./hooks/useWallDrawing.js', () => ({
    default: vi.fn(() => ({
        painting: false,
        handleGridPointerDown: vi.fn(), handleGridPointerMove: vi.fn(),
        handleGridPointerUp: vi.fn(), handleGridPointerLeave: vi.fn(),
    })),
}));

vi.mock('./hooks/useSelectMove.js', () => ({
    default: vi.fn(() => ({
        selectionRect: null, selectedWalls: new Set(), selectedItems: new Set(),
        moveOffset: null,
        selectedWallsRef: { current: new Set() }, selectedItemsRef: { current: new Set() },
        selectStart: { current: null }, moveStartGrid: { current: null },
        moveOffsetRef: { current: null }, selectionRectRef: { current: null },
        selectionBoundsRef: { current: null }, placedItemsRef: { current: [] },
        mapDataRef: { current: null },
        handleSelectPointerDown: vi.fn(), handleSelectPointerMove: vi.fn(),
        handleSelectPointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useRuler.js', () => ({
    default: vi.fn(() => ({
        rulerMode: false, setRulerMode: vi.fn(),
        rulerStart: null, rulerEnd: null, rulerPreview: null,
        resetRuler: vi.fn(),
        handleRulerPointerDown: vi.fn(), handleRulerPointerMove: vi.fn(),
        handleRulerPointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useSpellOverlay.js', () => ({
    default: vi.fn(() => ({
        overlays: [], addOverlay: vi.fn(), updateOverlay: vi.fn(),
        updateOverlayImmediate: vi.fn(), removeOverlay: vi.fn(),
        clearOverlays: vi.fn(), handleSSEEvent: vi.fn(),
    })),
}));

vi.mock('./hooks/useSpellHandlers.js', () => ({
    default: vi.fn(() => ({
        spellDraft: null, dragOverlay: null, rotateOverlay: null,
        spellDragActiveRef: { current: false },
        handleSpellPointerDown: vi.fn(), handleSpellPointerMove: vi.fn(),
        handleSpellPointerUp: vi.fn(), handleSpellDragMove: vi.fn(),
        handleSpellDragEnd: vi.fn(),
    })),
}));

vi.mock('./hooks/usePlayerDragging.js', () => ({
    default: vi.fn(() => ({
        dragging: null,
        handlePointerDown: vi.fn(), handlePointerMove: vi.fn(), handlePointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useItemDragging.js', () => ({
    default: vi.fn(() => ({
        itemDragging: null,
        handleItemPointerDown: vi.fn(), handleItemPointerMove: vi.fn(),
        handleItemPointerUp: vi.fn(), handleItemPointerLeave: vi.fn(),
    })),
}));

vi.mock('./hooks/useNpcImageCache.js', () => ({
    default: vi.fn(() => ({ npcImages: {}, setNpcImages: vi.fn() })),
}));

vi.mock('./hooks/useSSESync.js', () => ({
    default: vi.fn(() => ({ handleSSEEvent: vi.fn() })),
}));

vi.mock('./hooks/useFogOfWar.js', () => ({
    default: vi.fn(() => ({ fog: new Set(), visible: new Set() })),
}));

vi.mock('./hooks/useMapDrops.js', () => ({
    default: vi.fn(() => ({ handleDrop: vi.fn() })),
}));

vi.mock('./Map3D/Map3D.jsx', () => ({ default: () => null }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));

// The SettlementMap stub: mount census + props capture, nothing else.
vi.mock('../settlement-map/SettlementMap.jsx', async () => {
    const { useEffect, useRef } = await import('react');
    const SettlementStub = (props) => {
        const nameRef = useRef(props.mapName);
        useEffect(() => { H.settlementMounts.push(nameRef.current); }, []);
        H.settlementProps.push({
            campaignName: props.campaignName,
            mapName: props.mapName,
            parentDisplayName: props.parentDisplayName,
            isLocalhost: props.isLocalhost,
        });
        return <div data-testid="settlement-map-stub">{props.mapName}</div>;
    };
    return { default: SettlementStub };
});

import Map from './Map.jsx';

const CAMPAIGN = 'test-campaign';
const CHARS = [{ name: 'Thorin' }];

const settlementDoc = (name) => ({
    type: 'settlement',
    displayName: name === 'phandalin' ? 'Phandalin' : 'Trecari Hold',
    name,
    gridSize: 60,
    feetPerCell: 10,
    roads: [],
    buildings: [],
    players: [],
    placedItems: [],
});

const renderMap = (mapName, ui) =>
    render(<Map
        campaignName={CAMPAIGN}
        characters={CHARS}
        isLocalhost
        mapName={mapName}
        mapDisplayName={mapName}
        mapIsActive
        localCharacterName="Thorin"
        onViewNewMap={undefined}
        onBack={vi.fn()}
        backMapTarget={null}
        onEncounterCreated={vi.fn()}
        onPoiEntered={vi.fn()}
        onOpenSettlements={vi.fn()}
        {...ui}
    />);

beforeEach(() => {
    H.settlementMounts = [];
    H.settlementProps = [];
    H.mapDoc = settlementDoc('phandalin');
});

describe('Map — settlement dispatch', () => {
    it('routes a settlement document to SettlementMap with the authored displayName', () => {
        renderMap('phandalin');

        expect(screen.getByTestId('settlement-map-stub').textContent).toBe('phandalin');
        expect(H.settlementProps.at(-1)).toMatchObject({
            campaignName: CAMPAIGN,
            mapName: 'phandalin',
            parentDisplayName: 'Phandalin',
            isLocalhost: true,
        });
    });

    it('a settlement→settlement flip REMOUNTS (the #798 key law) — census of two, not one', () => {
        const { rerender } = renderMap('phandalin');
        H.mapDoc = settlementDoc('trecari');
        rerender(<Map
            campaignName={CAMPAIGN}
            characters={CHARS}
            isLocalhost
            mapName="trecari"
            mapDisplayName="trecari"
            mapIsActive
            onBack={vi.fn()}
            backMapTarget={null}
        />);

        expect(H.settlementMounts).toEqual(['phandalin', 'trecari']);
        expect(screen.getByTestId('settlement-map-stub').textContent).toBe('trecari');
    });

    it('a stable mapName never remounts (re-renders are prop churn, not a new board)', () => {
        const { rerender } = renderMap('phandalin');
        rerender(<Map
            campaignName={CAMPAIGN}
            characters={CHARS}
            isLocalhost
            mapName="phandalin"
            mapDisplayName="phandalin"
            mapIsActive
            onBack={vi.fn()}
            backMapTarget={null}
        />);

        expect(H.settlementMounts).toEqual(['phandalin']);
    });
});
