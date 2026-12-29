// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:15:25
// Lane: ItemsPanel palette contract — the PANEL only; every SVG leaf's pixels
// are golden-tested beside the leaf itself.
//
// Seam split:
//   palette census + per-tile drag payload ........ this file
//   panel open/close through the Map mount .......... Map-tool-handlers.test.jsx
//   drop-side handling of the payload .............. hooks/useMapDrops.test.js
//   right-click menu dispatch ........................ ItemContextMenu.test.jsx
//
// No SVG-decor mocks here (23 were purged 2026-11-28): every palette type is
// in itemSprites ART_TYPES, so Item always renders the <img.items-panel-thumb>
// sprite branch and the leaf components are never mounted by this panel.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ItemsPanel from './ItemsPanel';

// Encounters section (encounter-map-bindings Phase 3): loadEncounters is the
// only I/O — formatEncounterName stays REAL (pure display idiom).
const { loadEncountersFn } = vi.hoisted(() => ({ loadEncountersFn: vi.fn() }));
vi.mock('../../services/encounters/encountersService.js', async () => {
    const actual = await vi.importActual('../../services/encounters/encountersService.js');
    return { ...actual, loadEncounters: loadEncountersFn };
});

const createProps = (overrides = {}) => ({
    itemsPanelOpen: true,
    onClose: vi.fn(),
    characters: [],
    players: [],
    mapVariant: 'indoor',
    ...overrides,
});

// Ordered exactly as ItemsPanel renders them; type is the exact 'text/plain'
// payload useMapDrops turns into the placed item's type — no drift allowed.
const INDOOR_PALETTE = [
    { label: 'Altar', type: 'altar' },
    { label: 'Arrow Slit Wall', type: 'arrowSlitWall' },
    { label: 'Barrel', type: 'barrel' },
    { label: 'Bed', type: 'bed' },
    { label: 'Bookshelf', type: 'bookshelf' },
    { label: 'Chair', type: 'chair' },
    { label: 'Treasure Chest', type: 'chest' },
    { label: 'Crate', type: 'crate' },
    { label: 'Door', type: 'door' },
    { label: 'Fire Pit', type: 'firepit' },
    { label: 'Fountain', type: 'fountain' },
    { label: 'Pillar', type: 'pillar' },
    { label: 'Secret Door', type: 'secretDoor' },
    { label: 'Skeleton', type: 'skeleton' },
    { label: 'Stairs', type: 'stairs' },
    { label: 'Statue', type: 'statue' },
    { label: 'Table', type: 'table' },
    { label: 'Torch', type: 'torch' },
    { label: 'Trap', type: 'trap' },
    { label: 'Spider Web', type: 'web' },
    { label: 'NPC', type: 'npc' },
];

const OUTDOOR_PALETTE = [
    { label: 'Barrel', type: 'barrel' },
    { label: 'Boulder', type: 'boulder' },
    { label: 'Bush', type: 'bush' },
    { label: 'Crate', type: 'crate' },
    { label: 'Fire Pit', type: 'firepit' },
    { label: 'Torch', type: 'torch' },
    { label: 'Tree', type: 'tree' },
    { label: 'NPC', type: 'npc' },
];

function assertPaletteAndPayloads(palette, props = {}) {
    const { container } = render(<ItemsPanel {...createProps(props)} />);
    const labels = [...container.querySelectorAll('.items-panel-content > .items-panel-item > span')]
        .map(span => span.textContent);
    expect(labels).toEqual(palette.map(({ label }) => label));

    palette.forEach(({ label, type }) => {
        const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
        fireEvent.dragStart(screen.getByText(label).closest('.items-panel-item'), { dataTransfer });
        expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', type);
    });
}

describe('ItemsPanel', () => {
    it('renders nothing when closed; when open its close button fires onClose once', () => {
        const onClose = vi.fn();
        const { container, unmount } = render(
            <ItemsPanel {...createProps({ onClose })} itemsPanelOpen={false} />
        );
        expect(container.innerHTML).toBe('');
        unmount();

        render(<ItemsPanel {...createProps({ onClose })} />);
        fireEvent.click(screen.getByRole('button'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('indoor map shows the exact ordered indoor palette, each tile dragging its exact type', () => {
        assertPaletteAndPayloads(INDOOR_PALETTE, { mapVariant: 'indoor' });
    });

    it('outdoor map shows the exact ordered outdoor palette, each tile dragging its exact type', () => {
        assertPaletteAndPayloads(OUTDOOR_PALETTE, { mapVariant: 'outdoor' });
    });

    it('shows a Characters section of non-player characters only, draggable with character: prefix', () => {
        render(<ItemsPanel {...createProps({
            characters: [{ name: 'Player1' }, { name: 'Goblin' }],
            players: [{ name: 'Player1' }],
        })} />);
        expect(screen.getByText('Characters')).toBeInTheDocument();
        expect(screen.getByText('Goblin')).toBeInTheDocument();
        expect(screen.queryByText('Player1')).not.toBeInTheDocument();

        const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
        fireEvent.dragStart(screen.getByText('Goblin').closest('.items-panel-item'), { dataTransfer });
        expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'character:Goblin');
    });

    it('hides the Characters section when nothing is draggable there', () => {
        const { unmount } = render(<ItemsPanel {...createProps({ characters: [], players: [] })} />);
        expect(screen.queryByText('Characters')).not.toBeInTheDocument();
        unmount();

        render(<ItemsPanel {...createProps({
            characters: [{ name: 'Player1' }],
            players: [{ name: 'Player1' }],
        })} />);
        expect(screen.queryByText('Characters')).not.toBeInTheDocument();
    });

    it('resolves character avatars: campaign-relative path, untouched URL, initial fallback', () => {
        const { unmount } = render(<ItemsPanel {...createProps({
            campaignName: 'my-campaign',
            characters: [
                { name: 'Goblin', imagePath: 'portraits/goblin.png' },
                { name: 'Spider', imagePath: 'https://example.com/spider.png' },
                { name: 'Therk' },
            ],
        })} />);
        expect(screen.getByRole('img', { name: 'Goblin' }))
            .toHaveAttribute('src', 'campaigns/my-campaign/portraits/goblin.png');
        expect(screen.getByRole('img', { name: 'Spider' }))
            .toHaveAttribute('src', 'https://example.com/spider.png');
        expect(screen.queryByRole('img', { name: 'Therk' })).not.toBeInTheDocument();
        expect(screen.getByText('T')).toBeInTheDocument();
        unmount();

        // without a campaignName the relative path is used verbatim
        render(<ItemsPanel {...createProps({
            characters: [{ name: 'Goblin', imagePath: 'portraits/goblin.png' }],
        })} />);
        expect(screen.getByRole('img', { name: 'Goblin' }))
            .toHaveAttribute('src', 'portraits/goblin.png');
    });
});

// ─── Lane: ItemsPanel — Encounters section (encounter-map-bindings Phase 3) ───
// GM-gated (isLocalhost) saved-encounter chips. Owned here: the section's
// visibility gate, the load-on-mount effect (never per render), the honest
// loading/failed/empty/list faces, the formatEncounterName display, and the
// `encounter:<name>` drag payload the drop lane re-loads. The drop-side
// handling of that payload → hooks/useMapDrops.test.js; the deploy planner →
// services/maps/encounterDeploy.test.js.
describe('ItemsPanel — Encounters section', () => {
    const GM_PROPS = { isLocalhost: true, campaignName: 'test-campaign' };

    beforeEach(() => {
        loadEncountersFn.mockReset();
    });

    it('never renders the section off the GM lane — LAN player, or GM without a campaign — and never fetches', () => {
        const { unmount } = render(<ItemsPanel {...createProps({ isLocalhost: false, campaignName: 'test-campaign' })} />);
        expect(screen.queryByText('Encounters')).not.toBeInTheDocument();
        unmount();

        render(<ItemsPanel {...createProps({ isLocalhost: true })} />);
        expect(screen.queryByText('Encounters')).not.toBeInTheDocument();
        expect(loadEncountersFn).not.toHaveBeenCalled();
    });

    it('loads once on mount and lists chips with the formatted title + encounter:<name> payload', async () => {
        loadEncountersFn.mockResolvedValue({
            encounters: [{ name: 'goblin-ambush', savedAt: '2026-12-28', effectiveXP: 100 }],
        });
        render(<ItemsPanel {...createProps(GM_PROPS)} />);
        expect(loadEncountersFn).toHaveBeenCalledTimes(1);
        expect(loadEncountersFn).toHaveBeenCalledWith('test-campaign');
        const chip = await screen.findByText('Goblin Ambush');
        expect(chip).toBeInTheDocument();
        const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
        fireEvent.dragStart(chip.closest('.items-panel-item'), { dataTransfer });
        expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'encounter:goblin-ambush');
    });

    it('shows a loading face while the request is in flight', () => {
        loadEncountersFn.mockReturnValue(new Promise(() => {}));
        render(<ItemsPanel {...createProps(GM_PROPS)} />);
        expect(screen.getByText('Loading encounters…')).toBeInTheDocument();
    });

    it('shows the honest empty state when the campaign has no saved encounters', async () => {
        loadEncountersFn.mockResolvedValue({ encounters: [] });
        render(<ItemsPanel {...createProps(GM_PROPS)} />);
        expect(await screen.findByText('No saved encounters — build one in the Encounter Builder first.')).toBeInTheDocument();
    });

    it('shows the honest failed face when the load rejects (loadEncounters owns the console line)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        loadEncountersFn.mockRejectedValue(new Error('Failed to load encounters'));
        render(<ItemsPanel {...createProps(GM_PROPS)} />);
        expect(await screen.findByText('Could not load saved encounters.')).toBeInTheDocument();
        // The component must NOT stack its own console line for a plain reject.
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('a malformed payload is loud (this layer detected it) + honest failed face', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        loadEncountersFn.mockResolvedValue({ nope: true });
        render(<ItemsPanel {...createProps(GM_PROPS)} />);
        expect(await screen.findByText('Could not load saved encounters.')).toBeInTheDocument();
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('does not re-fetch on re-render (the effect is dep-guarded, not per-render)', async () => {
        loadEncountersFn.mockResolvedValue({ encounters: [{ name: 'goblin-ambush' }] });
        const { rerender } = render(<ItemsPanel {...createProps(GM_PROPS)} />);
        await screen.findByText('Goblin Ambush');
        // Unrelated prop churn must not re-trigger the load.
        rerender(<ItemsPanel {...createProps({ ...GM_PROPS, players: [{ name: 'A' }, { name: 'B' }] })} />);
        rerender(<ItemsPanel {...createProps({ ...GM_PROPS, players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] })} />);
        expect(loadEncountersFn).toHaveBeenCalledTimes(1);
    });
});
