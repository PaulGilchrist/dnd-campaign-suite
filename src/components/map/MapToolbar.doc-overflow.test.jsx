// Lane: small-screen doc-controls overflow (⋯ toggle + overlay card) — the
// ≤1023px rail-mode face of the indoor map header title + deactivated
// advisory + doc block (grid readout / Resize / Floor / Walls), which the
// rail collapse hides (owner ruling 2026-12-30, backlog 2026-12-29).
//
// Split with siblings:
//   - the inline doc controls' own contract (picker options, dispatch bytes,
//     readout + Resize door) → MapToolbar.test.jsx; the advisory's
//     presentational contract → MapToolbar.deactivated-hint.test.jsx;
//   - the 📜 description card idiom this mirrors → Map.description-panel.test.jsx.
// This file pins ONLY the overflow's unique lane: the trigger's toggle
// lifecycle + pinned icon, the card's exposure of the six controls (same
// components as the inline faces — the card's pickers dispatch through the
// SAME handlers, proving "usable" at the seam), the advisory riding the card
// with identical copy, the visitor's control-free face, and the CSS width
// contract (trigger + card hidden ≥1024px; reachable ≤1023px where the
// inline faces stay display:none — jsdom never applies media queries, so the
// breakpoint split is pinned by parsing Map.css, the QuestStatusPill idiom).

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapToolbar from './MapToolbar.jsx';

const COMPONENT_DIR = dirname(fileURLToPath(import.meta.url));

const createMockSpellOverlayState = (overrides = {}) => ({
    spellMode: null,
    setSpellMode: vi.fn(),
    selectedShape: 'sphere',
    setSelectedShape: vi.fn(),
    shapeParams: {},
    setShapeParams: vi.fn(),
    overlays: [],
    removeOverlay: vi.fn(),
    clearOverlays: vi.fn(),
    ...overrides,
});

const mapToolbarProps = (props = {}) => ({
    mapName: 'dungeon-map.json',
    isLocalhost: true,
    tool: 'none',
    setTool: vi.fn(),
    gridSize: 5,
    campaignName: 'test-campaign',
    onResized: vi.fn(),
    setItemsPanelOpen: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetView: vi.fn(),
    resetFog: vi.fn(),
    onBack: vi.fn(),
    rulerMode: false,
    setRulerMode: vi.fn(),
    spellOverlayState: createMockSpellOverlayState(),
    ...props,
});

const renderMapToolbar = (props = {}) => render(<MapToolbar {...mapToolbarProps(props)} />);

const HINT_COPY = 'GM deactivated this map — view continues read-only';

describe('MapToolbar — small-screen doc-controls overflow', () => {
    it('mounts the ⋯ trigger (pinned icon, pressed=false) with the card closed; the inline faces stay untouched', () => {
        const { container } = renderMapToolbar({ gridSize: 10 });
        const toggle = screen.getByRole('button', { name: 'Toggle map controls' });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        expect(toggle.querySelector('i')).toHaveClass('fa-solid', 'fa-ellipsis');
        expect(container.querySelector('.map-doc-overflow')).toBeNull();
        // The desktop faces are untouched by the overflow's presence.
        expect(container.querySelector('.map-toolbar-doc')).not.toBeNull();
        expect(screen.getByTestId('map-grid-size-readout')).toHaveTextContent('10×10');
    });

    it('the trigger opens a card exposing title + grid readout + Resize + Floor + Walls, and the card pickers dispatch through the SAME doc handlers', () => {
        const onFloorStyleChange = vi.fn();
        const onWallStyleChange = vi.fn();
        const { container } = renderMapToolbar({
            displayName: 'QA Vault',
            gridSize: 10,
            floorStyle: 'tile',
            onFloorStyleChange,
            wallStyle: 'built',
            onWallStyleChange,
        });

        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        expect(screen.getByRole('button', { name: 'Toggle map controls' })).toHaveAttribute('aria-pressed', 'true');

        const card = container.querySelector('.map-doc-overflow');
        expect(card).not.toBeNull();
        const inCard = within(card);
        // The six reachable controls (GM face): title, readout, Resize, Floor, Walls.
        expect(inCard.getByText('QA Vault')).toBeInTheDocument();
        expect(inCard.getByTestId('map-grid-size-readout')).toHaveTextContent('10×10');
        expect(inCard.getByRole('button', { name: 'Resize map' })).toBeInTheDocument();
        const floor = inCard.getByLabelText('Floor style');
        expect(floor.value).toBe('tile');
        const walls = inCard.getByLabelText('Wall style');
        expect(walls.value).toBe('built');

        // "Usable" at the seam: the card's pickers write the doc lane exactly
        // like the inline faces (the board re-render rides the same handler).
        fireEvent.change(walls, { target: { value: 'cavern' } });
        expect(onWallStyleChange).toHaveBeenCalledWith('cavern');
        fireEvent.change(floor, { target: { value: 'wood' } });
        expect(onFloorStyleChange).toHaveBeenCalledWith('wood');

        // The inline doc block is still mounted beside the card (its
        // display:none is the rail's CSS face, pinned in the width contract
        // below — never a DOM removal).
        expect(container.querySelector('.map-toolbar-doc')).not.toBeNull();
    });

    it('the deactivated advisory rides the card with the desktop copy; the jump button inside the card fires once', () => {
        const onViewNewMap = vi.fn();
        const { container } = renderMapToolbar({ mapIsActive: false, onViewNewMap });

        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        const card = container.querySelector('.map-doc-overflow');
        const hint = within(card).getByRole('status');
        expect(hint).toHaveTextContent(HINT_COPY);
        const button = within(card).getByRole('button', { name: /View the new map/i });
        expect(hint).toContainElement(button);
        fireEvent.click(button);
        expect(onViewNewMap).toHaveBeenCalledTimes(1);
    });

    it('an active map mounts no advisory inside the card', () => {
        const { container } = renderMapToolbar();
        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        expect(within(container.querySelector('.map-doc-overflow')).queryByRole('status')).toBeNull();
    });

    it('closes via the × (pressed flips back) and re-opens from the trigger', () => {
        const { container } = renderMapToolbar();
        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        expect(container.querySelector('.map-doc-overflow')).not.toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Close map controls' }));
        expect(container.querySelector('.map-doc-overflow')).toBeNull();
        expect(screen.getByRole('button', { name: 'Toggle map controls' })).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        expect(container.querySelector('.map-doc-overflow')).not.toBeNull();
    });

    it('the visitor face carries the title but ZERO doc controls (MapDocControls stays GM-gated inside the card)', () => {
        const { container } = renderMapToolbar({
            isLocalhost: false,
            displayName: 'QA Vault',
            onFloorStyleChange: vi.fn(),
            onWallStyleChange: vi.fn(),
        });
        fireEvent.click(screen.getByRole('button', { name: 'Toggle map controls' }));
        const card = within(container.querySelector('.map-doc-overflow'));
        expect(card.getByText('QA Vault')).toBeInTheDocument();
        expect(card.queryByRole('button', { name: 'Resize map' })).toBeNull();
        expect(card.queryByLabelText('Floor style')).toBeNull();
        expect(card.queryByLabelText('Wall style')).toBeNull();
    });
});

// Width contract (backlog 2026-12-29 / owner 2026-12-30): the trigger + card
// are the ONLY reachable home ≤1023px (the inline faces stay display:none
// there) and are fully hidden ≥1024px (the inline faces are the face there —
// the trigger never appears and a card left open by a shrink→grow resize
// stays hidden). jsdom applies no media queries, so the split is pinned by
// parsing Map.css directly (QuestStatusPill.test.jsx idiom).
const css = readFileSync(join(COMPONENT_DIR, 'Map.css'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of every rule whose selector list contains `selector` in `scope`. */
function declsFor(selector, scope = css) {
    const target = selector.toLowerCase();
    const found = [];
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = rule.exec(scope)) !== null) {
        const parts = match[1].split(',').map((p) => p.trim().toLowerCase());
        if (parts.includes(target)) found.push(match[2].toLowerCase());
    }
    return found;
}

/** Brace-matched text of the named media block; '' when the sheet lacks it. */
function mediaBlock(query) {
    const start = css.indexOf(query);
    if (start === -1) return '';
    let depth = 0;
    for (let i = css.indexOf('{', start); i < css.length; i += 1) {
        if (css[i] === '{') depth += 1;
        else if (css[i] === '}') {
            depth -= 1;
            if (depth === 0) return css.slice(start, i + 1);
        }
    }
    return '';
}

const RAIL_MEDIA = '@media (max-width: 1023px)';
const rail = mediaBlock(RAIL_MEDIA);
const baseCss = css.replace(rail, '');
const hasDecl = (selector, scope, decl) =>
    declsFor(selector, scope).some((d) => d.includes(decl));

describe('MapToolbar doc-overflow — CSS width contract', () => {
    it('ships the ≤1023px rail block the overflow lives in', () => {
        expect(rail, `${RAIL_MEDIA} must parse`).not.toBe('');
    });

    it('desktop (≥1024px): trigger AND card are display:none — the inline faces are the face', () => {
        expect(hasDecl('.map-doc-overflow-toggle', baseCss, 'display: none')).toBe(true);
        expect(hasDecl('.map-doc-overflow', baseCss, 'display: none')).toBe(true);
    });

    it('rail (≤1023px): trigger + card become reachable; the inline faces stay hidden, so the overflow is the ONLY home', () => {
        expect(hasDecl('.map-doc-overflow-toggle', rail, 'display: flex')).toBe(true);
        expect(hasDecl('.map-doc-overflow', rail, 'display: flex')).toBe(true);
        // The premise the overflow answers: the rail collapse keeps hiding
        // the inline block + title + advisory at ≤1023px. The advisory's hide
        // is HEADER-SCOPED at the base face's tier (.map .map-deactivated-hint
        // is 0-2-0; a bare 0-1-0 selector lost it — dead-rule cascade, clipped
        // rail sliver) and must NOT catch the card's own advisory.
        expect(hasDecl('.map-toolbar-doc', rail, 'display: none')).toBe(true);
        expect(hasDecl('.map-toolbar-header .map-deactivated-hint', rail, 'display: none')).toBe(true);
        expect(hasDecl('.map-toolbar-header h4', rail, 'display: none')).toBe(true);
    });

    it('the trigger takes the inline doc block\'s sidebar slot (order 4)', () => {
        expect(hasDecl('.map-sidebar > .map-doc-overflow-toggle', baseCss, 'order: 4')).toBe(true);
    });

    it('the card never leaks the rail\'s label-hiding onto its own controls', () => {
        // .tb-label display:none is a 0-1-0 rail rule; the card's 0-2-0
        // un-hide outranks it at any width (the Resize door keeps its label).
        expect(hasDecl('.map-doc-overflow .tb-label', baseCss, 'display: inline')).toBe(true);
    });
});