// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Row-level Regenerate-from-stamped-opts lane (VG backlog 2026-11-12; list-envelope
// data VX 2026-11-12; render-only-when-stamped doctrine owner-ratified 2026-11-23):
// rows whose LIST envelope carries generationOpts get an ENABLED
// `Regenerate "<label>"` button whose title is the read-only "Generated with: …"
// stamp tooltip; docs WITHOUT the stamp (seeded dungeons, hand-authored maps)
// render NO Regenerate button at all. The face is known at list-render time:
// mounting fires ZERO whole-doc loadMapData calls (the old lazy per-row stamp-probe
// is retired). Confirm rides the shared DeleteConfirmModal role="dialog" tier with
// the starter lane's "Yes, Regenerate" label; Cancel closes with zero writes.
// The generator-dispatch / PUT-preservation / audit-row / tooltip-copy legs live
// beside the service in ../services/maps/regenerateMap.test.js — this file pins
// only the row faces and the dialog wiring.

import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name,
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    deactivateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
    saveMapData: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

// Keep the real describeGenerationOpts (the row tooltip rides it); stub the write lane.
vi.mock('../../services/maps/regenerateMap.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, regenerateMapDocument: vi.fn() };
});

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));
vi.mock('./GenerateDungeonModal.jsx', () => ({ default: () => null }));
vi.mock('./GenerateTerrainModal.jsx', () => ({ default: () => null }));
vi.mock('./AiDressButton.jsx', () => ({ default: () => null }));

import * as mapsService from '../../services/maps/mapsService.js';
import { regenerateMapDocument } from '../../services/maps/regenerateMap.js';

const ADJACENT_OPTS = {
    mode: 'adjacent',
    roomSize: 'standard',
    gridSize: 20,
    seed: 42,
    roomCount: 8,
    corridorLength: 'compact',
    layoutStyle: 'balanced',
    minRoom: 4,
    maxRoom: 9,
};
const ADJACENT_TOOLTIP =
    'Generated with: Mode: Room Adjacent · Seed: 42 · Grid size: 20 · '
    + 'Room size: Standard · Rooms: 8 · Room bounds: 4-9 · '
    + 'Corridors: Compact · Layout: Balanced';

const GENERATED_MAP = {
    fileName: 'gen-cave.json',
    name: 'Gen Cave',
    type: 'indoor',
    isActive: false,
    generationOpts: ADJACENT_OPTS,
};
const UNSTAMPED_MAP = { fileName: 'battle-arena.json', name: 'Battle Arena', type: 'indoor', isActive: false };

const props = {
    campaignName: 'test-campaign',
    onOpenMap: vi.fn(),
    onMapDeleted: vi.fn(),
};

const regenButton = (name) => screen.getByRole('button', { name: `Regenerate "${name}"` });
const queryRegenButton = (name) => screen.queryByRole('button', { name: `Regenerate "${name}"` });

beforeEach(() => {
    vi.resetAllMocks();
    mapsService.loadMaps.mockResolvedValue({ maps: [GENERATED_MAP, UNSTAMPED_MAP] });
    mapsService.loadMapData.mockResolvedValue({ description: '' });
    regenerateMapDocument.mockResolvedValue({});
});

async function renderManager() {
    render(<MapsManager {...props} />);
    await waitFor(() => expect(screen.getByText('Gen Cave')).toBeInTheDocument());
}

describe('MapsManager row Regenerate faces', () => {
    it('stamped rows render an enabled Regenerate with its stamp tooltip; unstamped rows render none; the list mount probes ZERO docs', async () => {
        await renderManager();
        // Stamped row: enabled control carrying the read-only stamp tooltip.
        expect(regenButton('Gen Cave')).toBeEnabled();
        expect(regenButton('Gen Cave')).toHaveAttribute('title', ADJACENT_TOOLTIP);
        // Unstamped row: the row itself is present — only the Regenerate control
        // is absent, and the retired dead-button copy never renders.
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(queryRegenButton('Battle Arena')).not.toBeInTheDocument();
        expect(screen.queryByText('No generation options recorded for this map')).not.toBeInTheDocument();
        // Regression pin for the retired N+1 stamp-probe (VX backlog 2026-11-12):
        // every row shows its final face on the first paint after the list lands,
        // with zero whole-doc loadMapData calls and no "Checking…" transient.
        expect(mapsService.loadMapData).not.toHaveBeenCalled();
        expect(screen.queryByText('Checking generation options…')).not.toBeInTheDocument();
    });
});

describe('MapsManager Regenerate confirm dialog', () => {
    async function openRegenerateDialog() {
        await renderManager();
        await waitFor(() => expect(regenButton('Gen Cave')).toBeEnabled());
        fireEvent.click(regenButton('Gen Cave'));
        return screen.getByRole('dialog', { name: 'Regenerate Map' });
    }

    it('the dialog promises tokens stay and names the recorded opts; confirming re-runs the service with the STAMPED opts verbatim', async () => {
        const dialog = await openRegenerateDialog();
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveTextContent(ADJACENT_TOOLTIP);
        // 2026-11-24 QD: adjacent mode has no density knob — the confirm copy
        // must never print a ghost "Density" line.
        expect(dialog.textContent).not.toContain('Density');
        // bug-map-regenerate-wrecks-placed-tokens (2026-11-23): this promise once
        // lied about placedItems. The copy is law — regenerateMap.test.js pins the
        // matching behaviour (foreign tokens survive, generator-authored entries
        // replaced). If either face changes, BOTH tests move together.
        expect(dialog).toHaveTextContent('Names, description and tokens stay');
        expect(dialog).toHaveTextContent('the generated layout (and any hand-edits to it) is replaced');

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Regenerate' }));
        await waitFor(() => {
            expect(regenerateMapDocument).toHaveBeenCalledWith('test-campaign', 'gen-cave.json', ADJACENT_OPTS);
        });
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Regenerate Map' })).not.toBeInTheDocument());
        // awaited list refresh after the successful lane (delete-lane precedent)
        expect(mapsService.loadMaps).toHaveBeenCalledTimes(2);
    });

    it('Cancel closes the dialog with ZERO writes', async () => {
        const dialog = await openRegenerateDialog();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog', { name: 'Regenerate Map' })).not.toBeInTheDocument();
        expect(regenerateMapDocument).not.toHaveBeenCalled();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('a failed regenerate surfaces the inline banner and never re-opens', async () => {
        regenerateMapDocument.mockRejectedValue(new Error('Failed to save map data'));
        await openRegenerateDialog();
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Regenerate' }));

        await waitFor(() => expect(screen.getByText('Failed to save map data')).toBeInTheDocument());
        expect(screen.queryByRole('dialog', { name: 'Regenerate Map' })).not.toBeInTheDocument();
    });
});
