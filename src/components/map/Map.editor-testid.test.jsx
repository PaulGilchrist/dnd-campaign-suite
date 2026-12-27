// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:07:34
// Lane: mount-proof testid for the maps list → editor navigation.
//
// The editor root carries data-testid="map-editor" (Map.jsx indoor root;
// HexMap.jsx outdoor twin) so automation can assert successful navigation the
// moment the editor mounts, without waiting for tokens (a poll on
// g.creature-group tokens masks a stale view when "Open" silently no-ops).
//
// Unique integration seam: real MapsManager + real Map through an Open click.
// App.map-navigation.test.jsx stubs BOTH components (navigation-stack
// semantics only), Map-handlers/Map.test.jsx mount Map directly (no manager
// list lane), and MapsManager.open-sse-key.test.jsx owns the Open→SSE key.
// Nothing else proves the testid lifecycle across the real list↔editor flip.
//
// One lifecycle test pins the whole contract:
//   list → zero testids → Open → EXACTLY ONE on the root wrapping svg.grid-svg
//   (list rows gone) → editor Back → zero → sheet view → zero → Maps list →
//   zero → re-Open → exactly one again.

import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from '../maps-manager/MapsManager.jsx';
import Map from './Map.jsx';
import { clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

// Rig note (fixpass#233 census, 2026-12-14): deliberately NO map.test-utils
// setupMapMocks call — its vi.mock registrations land at call time (this
// file's module body), AFTER the static imports above (Map.jsx + its hook
// chain) have already evaluated, so they never reach the real modules this
// lane mounts (inert here — probe-verified run2#2633; the comment this
// replaced falsely claimed useMapLoader was mocked). What actually runs: the
// hoisted mapsService mock below (loadMapData → null feeds useMapLoader's
// falsy-resolve empty-document lane), Map.jsx's `if (!mapData) return null`
// gate until that async load resolves (waitFor covers the seam), and
// setup.js's inert fetch/EventSource globals. Tokens and map content stay
// irrelevant to the testid lifecycle.

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name,
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    loadMapData: vi.fn(() => Promise.resolve(null)),
    saveMapData: vi.fn(() => Promise.resolve()),
    updateMapDescription: vi.fn(),
    formatMapName: vi.fn((name) => name),
}));

// Manager-side leaves — stubbed exactly as the sibling open-sse-key rig does.
vi.mock('../common/PreviewToggle.jsx', () => ({
    default: ({ value }) => <textarea data-testid="preview-toggle-textarea" value={value} readOnly />,
}));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));
vi.mock('../maps-manager/GenerateDungeonModal.jsx', () => ({ default: () => null }));
vi.mock('../maps-manager/GenerateTerrainModal.jsx', () => ({ default: () => null }));

// Heavy editor children never reached on this lane (props-driven — those
// seams are owned by Map.test.jsx); stubbed to keep imports light.
vi.mock('../hex-map/HexMap.jsx', () => ({ default: () => <div data-testid="hex-map" /> }));
vi.mock('./Map3D/Map3D.jsx', () => ({ default: () => <div data-testid="map3d" /> }));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));

import * as mapsService from '../../services/maps/mapsService.js';

const MAP_ROW = { fileName: 'battle-arena.json', name: 'Battle Arena', type: 'indoor', isActive: true };

// Single-live-instance harness mirroring App.jsx MapsAreaView + sidebar:
// list → map on Open, map → list on editor Back, list → sheet on the
// sidebar Character stand-in (the manager has no Back button), sheet → list
// on the Maps sidebar button. The sheet view must NEVER carry the editor
// testid.
function NavHarness() {
    const [view, setView] = useState('list'); // 'list' | 'map' | 'sheet'
    const [activeMap, setActiveMap] = useState(null);
    if (view === 'list') {
        return (
            <>
                <MapsManager
                    campaignName="test-campaign"
                    onOpenMap={(name) => { setActiveMap(name); setView('map'); }}
                />
                <button onClick={() => setView('sheet')}>Character</button>
            </>
        );
    }
    if (view === 'map') {
        return (
            <Map
                campaignName="test-campaign"
                characters={[]}
                isLocalhost
                mapName={activeMap}
                onBack={() => setView('list')}
                onEncounterCreated={vi.fn()}
                onPoiEntered={vi.fn()}
            />
        );
    }
    return (
        <div data-testid="char-sheet">
            Sheet view
            <button onClick={() => setView('list')}>Maps</button>
        </div>
    );
}

const openButton = () => screen.getByRole('button', { name: 'Open "Battle Arena"' });
const editorTestids = () => screen.queryAllByTestId('map-editor');

describe('map editor mount-proof testid (list → Open navigation)', () => {
    beforeEach(() => {
        // No explicit cleanup() — src/test/setup.js runs RTL cleanup() in afterEach.
        vi.clearAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: [MAP_ROW] });
        clearRuntimeState('test-campaign');
    });

    it('testid appears exactly once on the grid root only while the editor is mounted, across the full list↔editor lifecycle', async () => {
        render(<NavHarness />);
        await waitFor(() => expect(openButton()).toBeInTheDocument());

        // Manager list: zero editor testids (no stale-mount false positive).
        expect(editorTestids()).toHaveLength(0);

        // Open → editor mounted exactly once, wrapping the grid; the list
        // really unmounted (its row is gone).
        fireEvent.click(openButton());
        await waitFor(() => expect(editorTestids()).toHaveLength(1));
        expect(editorTestids()[0].querySelector('svg.grid-svg')).toBeTruthy();
        expect(screen.queryByText('Battle Arena')).not.toBeInTheDocument();

        // Editor toolbar Back → manager list: testid gone, list rows return.
        fireEvent.click(screen.getByTitle('Back to maps'));
        await waitFor(() => expect(editorTestids()).toHaveLength(0));
        expect(openButton()).toBeInTheDocument();

        // Sidebar Character → sheet stand-in: still zero.
        fireEvent.click(screen.getByRole('button', { name: 'Character' }));
        await waitFor(() => expect(screen.getByTestId('char-sheet')).toBeInTheDocument());
        expect(editorTestids()).toHaveLength(0);

        // Sidebar "Maps" → list (zero), re-Open → testid back exactly once.
        fireEvent.click(screen.getByRole('button', { name: 'Maps' }));
        await waitFor(() => expect(openButton()).toBeInTheDocument());
        expect(editorTestids()).toHaveLength(0);
        fireEvent.click(openButton());
        await waitFor(() => expect(editorTestids()).toHaveLength(1));
    });
});
