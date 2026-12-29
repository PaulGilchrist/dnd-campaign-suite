// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:13:12
// ─── Lane: ItemContextMenu — GM context menu on placed map items ─────────────
// OWNED here: menu open content per item state (exact ordered label census +
// panel height, one render per state) and action dispatch (each entry click →
// consumer callback, exact args, exactly once).
//
// Content census (exact render order; close glyph '✕' is always last):
//   state                        labels                              height
//   registered prop visible    → ['Hide','Delete','Rotate','✕']       76
//   chest (contents row joins) → ['Hide','Delete','Chest contents','Rotate','✕'] 98
//   registered prop hidden     → ['Show','Delete','Rotate','✕']       76
//   monster token              → ['Hide','Delete','Light: bright','✕'] 94 (no Rotate)
//   armed monster token        → ['Start Encounter','Hide','Delete','Light: bright','✕'] 116
//   armed npc, monster not found → ['Start Encounter','Hide','Delete','Light: bright','Rename','✕'] 142
//   armed npc, monster found   → ['Start Encounter','Hide','Delete','Light: bright','Rename','View Stats','✕'] 160
//   npc, monster not found     → ['Hide','Delete','Light: bright','Rename','✕'] 120
//   npc, monster found         → ['Hide','Delete','Light: bright','Rename','View Stats','✕'] 138
//   ghost type (cauldron)      → ['Hide','Delete','✕']                54 (no Rotate)
//   door closed                → ['Hide','Delete','Open Door','Rotate','✕'] 116
//   door open                  → ['Hide','Delete','Close Door','Rotate','✕'] 116
//   id not in placedItems      → ['Hide','Delete','Rotate','✕']       76 (base menu)
//   no selection (null)        → renders nothing
//
// Rotate visibility is type-derived (isRotationInvariant): creature types
// npc/monster and ghost types (absent from services/maps/itemSprites
// ART_TYPES) have zero rotation consumers in either render lane (2D
// PlacedItems renderCreature, 3D map3dScene _buildNpcs; ghost props render a
// rotation-invariant generic chip), so Rotate is hidden for them — it was a
// silent persisted knob (backlogs 2026-11-01 BA / 2026-11-05 CW). Exact-match
// label rows above pin that absence; no separate click test can add more
// (clicking a menu without a Rotate row trivially never dispatches it).
//
// Height matters behaviorally: it is the clamp input the viewport law uses
// (pinned live in ItemContextMenu.viewport-clamp.test.jsx), so each census
// row asserts the rect height next to its labels. One row per branch:
// same-branch variants (table vs barrel registered-visible; roundTable vs
// cauldron ghost; monster-hidden vs prop-hidden Show branch) share one code
// path and were pruned. Chest keeps its OWN row — the contents row is a
// distinct branch (showChestLoot), not a same-branch variant.
//
// NOT OWNED — cited to owner lanes:
//   viewport clamp law (origin/rows in bounds)        → ItemContextMenu.viewport-clamp.test.jsx
//   rove/open-focus/Escape/focus-restore + keyboard dispatch → ItemContextMenu.keyboard.test.jsx
//   door open/closed pane swap + resulting placed state → PlacedItems lanes (#899/#909)
//   toggle/delete/rotate/light state mutations          → hooks/usePlacedItems.test.js (#906/#909)
//   door SVG pixels                                     → DoorSVG.test.jsx (#890-#902)
//   end-to-end rename/modal flows                       → Map-context-menus.test.jsx
//   player context menu                                 → PlayerContextMenu.test.jsx

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ItemContextMenu from './ItemContextMenu';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const SELECTED = { id: 'item-1', gridX: 0, gridY: 0 };

const createMocks = () => ({
    handleToggleItemVisibility: vi.fn(),
    handleDeleteItem: vi.fn(),
    handleRotate: vi.fn(),
    handleToggleDoor: vi.fn(),
    handleCycleItemLight: vi.fn(),
    handleViewStats: vi.fn(),
    onRenameClicked: vi.fn(),
    onClose: vi.fn(),
    // Armed-encounter lanes (encounter-map-bindings Phase 3): present in
    // EVERY dispatch assertion — the "nothing else fires" legs double as the
    // byte-identical pin that unstamped tokens never touch them.
    onStartEncounter: vi.fn(),
    onDeleteEncounterSet: vi.fn(),
    // Chest contents row (story-campaign-commands WS3): present in EVERY
    // dispatch assertion — the "nothing else fires" legs double as the pin
    // that non-chest menus never grow the row.
    onChestLootClicked: vi.fn(),
});

const placedItem = (overrides = {}) => ({
    id: 'item-1',
    type: 'barrel',
    visible: true,
    open: false,
    name: 'Test NPC',
    ...overrides,
});

const renderMenu = (mocks, props = {}) => render(
    <ItemContextMenu
        selectedItem={SELECTED}
        placedItems={[placedItem()]}
        gridCenterX={gridCenterX}
        gridCenterY={gridCenterY}
        monsterFound={false}
        {...mocks}
        {...props}
    />
);

// Exact ordered text census of the rendered menu, including the close glyph,
// plus the panel height that feeds the viewport clamp.
const menuLabels = (container) =>
    Array.from(container.querySelectorAll('text')).map(t => t.textContent);
const menuRectHeight = (container) =>
    Number(container.querySelector('.item-context-menu rect').getAttribute('height'));

// Exact dispatch contract: one callback, once, with exact args; every other handler untouched.
const expectOnlyCall = (mocks, key, args) => {
    expect(mocks[key]).toHaveBeenCalledTimes(1);
    expect(mocks[key]).toHaveBeenCalledWith(...args);
    Object.entries(mocks)
        .filter(([k]) => k !== key)
        .forEach(([, spy]) => expect(spy).not.toHaveBeenCalled());
};

// ── Selection contract ─────────────────────────────────────────

describe('no selection', () => {
    it('renders nothing when selectedItem is null or undefined', () => {
        const mocks = createMocks();
        const withNull = renderMenu(mocks, { selectedItem: null });
        expect(withNull.container.innerHTML).toBe('');
        withNull.unmount();

        const withUndefined = renderMenu(mocks, { selectedItem: undefined });
        expect(withUndefined.container.innerHTML).toBe('');
    });
});

// ── Menu content: exact ordered labels + clamp-feeding height, per state ──

describe('menu content census', () => {
    it.each([
        ['registered prop visible', { placedItems: [placedItem({ type: 'barrel', visible: true })] }, ['Hide', 'Delete', 'Rotate', '✕'], 76],
        // Chest grows the contents row (story-campaign-commands WS3): Hide /
        // Delete / Chest contents / Rotate, one extra 22px pitch for the clamp.
        ['chest (contents row joins the prop menu)', { placedItems: [placedItem({ type: 'chest', visible: true })] }, ['Hide', 'Delete', 'Chest contents', 'Rotate', '✕'], 98],
        ['registered prop hidden', { placedItems: [placedItem({ type: 'barrel', visible: false })] }, ['Show', 'Delete', 'Rotate', '✕'], 76],
        ['npc monster not found', { placedItems: [placedItem({ type: 'npc' })] }, ['Hide', 'Delete', 'Light: bright', 'Rename', '✕'], 120],
        ['npc monster found', { placedItems: [placedItem({ type: 'npc' })], monsterFound: true }, ['Hide', 'Delete', 'Light: bright', 'Rename', 'View Stats', '✕'], 138],
        ['monster token (no Rename/View Stats lane)', { placedItems: [placedItem({ type: 'monster', name: 'Goblin' })] }, ['Hide', 'Delete', 'Light: bright', '✕'], 94],
        // Armed encounter tokens (encounter-map-bindings Phase 3): Start
        // Encounter leads, every row below shifts one 22px pitch, height +22.
        ['armed monster token', { placedItems: [placedItem({ type: 'monster', name: 'Goblin', fromEncounter: 'goblin-ambush' })] }, ['Start Encounter', 'Hide', 'Delete', 'Light: bright', '✕'], 116],
        ['armed npc, monster not found', { placedItems: [placedItem({ type: 'npc', fromEncounter: 'goblin-ambush' })] }, ['Start Encounter', 'Hide', 'Delete', 'Light: bright', 'Rename', '✕'], 142],
        ['armed npc, monster found', { placedItems: [placedItem({ type: 'npc', fromEncounter: 'goblin-ambush' })], monsterFound: true }, ['Start Encounter', 'Hide', 'Delete', 'Light: bright', 'Rename', 'View Stats', '✕'], 160],
        ['ghost type (no sprite registry entry)', { placedItems: [placedItem({ type: 'cauldron' })] }, ['Hide', 'Delete', '✕'], 54],
        ['door closed', { placedItems: [placedItem({ type: 'door', open: false })] }, ['Hide', 'Delete', 'Open Door', 'Rotate', '✕'], 116],
        ['door open', { placedItems: [placedItem({ type: 'door', open: true })] }, ['Hide', 'Delete', 'Close Door', 'Rotate', '✕'], 116],
        ['id not in placedItems → base menu, no crash', { placedItems: [] }, ['Hide', 'Delete', 'Rotate', '✕'], 76],
    ])('%s → exact labels + height', (_state, props, expectedLabels, expectedHeight) => {
        const mocks = createMocks();
        const { container } = renderMenu(mocks, props);
        expect(menuLabels(container)).toEqual(expectedLabels);
        expect(menuRectHeight(container)).toBe(expectedHeight);
    });
});

// ── Dispatch: one row per handler, exact args, nothing else fires ──
// Light row included: its hook-level mutation lives in usePlacedItems.test.js,
// but only this lane pins that clicking the menu row calls the callback.

describe('action dispatch', () => {
    it.each([
        ['Hide', 'handleToggleItemVisibility', ['item-1'], {}],
        ['Delete', 'handleDeleteItem', ['item-1'], {}],
        ['Rotate', 'handleRotate', ['item-1'], {}],
        ['Open Door', 'handleToggleDoor', ['item-1'], { placedItems: [placedItem({ type: 'door', open: false })] }],
        ['Light: bright', 'handleCycleItemLight', ['item-1'], { placedItems: [placedItem({ type: 'npc' })] }],
        ['Chest contents', 'onChestLootClicked', [], { placedItems: [placedItem({ type: 'chest' })] }],
        ['View Stats', 'handleViewStats', ['item-1'], { placedItems: [placedItem({ type: 'npc' })], monsterFound: true }],
        // Anchor byte: grid (0,0) → center (20,20) + offset 10 → onClose(30, 30).
        ['✕', 'onClose', [30, 30], {}],
    ])('clicking %s calls %s with %j and nothing else', (label, spyKey, args, props) => {
        const mocks = createMocks();
        renderMenu(mocks, props);
        fireEvent.click(screen.getByText(label));
        expectOnlyCall(mocks, spyKey, args);
    });
});

// ── Armed-encounter dispatch (encounter-map-bindings Phase 3, rulings 4+6) ──

describe('armed encounter token dispatch', () => {
    const ARMED_MONSTER = placedItem({ type: 'monster', name: 'Goblin', fromEncounter: 'goblin-ambush' });

    it('Start Encounter rides in as a prop and fires with the exact row, nothing else', () => {
        const mocks = createMocks();
        renderMenu(mocks, { placedItems: [ARMED_MONSTER] });
        fireEvent.click(screen.getByText('Start Encounter'));
        expectOnlyCall(mocks, 'onStartEncounter', [ARMED_MONSTER]);
    });

    it('Delete on a STAMPED token routes to the set-delete confirm — the single-item lane never fires', () => {
        const mocks = createMocks();
        renderMenu(mocks, { placedItems: [ARMED_MONSTER] });
        fireEvent.click(screen.getByText('Delete'));
        expectOnlyCall(mocks, 'onDeleteEncounterSet', [ARMED_MONSTER]);
    });

    it('a stamped NON-creature row stays byte-identical: no Start row, Delete is the single-item lane', () => {
        // isEncounterArmed gates on creature types — a stray stamp on furniture
        // must not grow the menu or reroute its delete.
        const mocks = createMocks();
        const { container } = renderMenu(mocks, { placedItems: [placedItem({ type: 'table', fromEncounter: 'goblin-ambush' })] });
        expect(menuLabels(container)).toEqual(['Hide', 'Delete', 'Rotate', '✕']);
        fireEvent.click(screen.getByText('Delete'));
        expectOnlyCall(mocks, 'handleDeleteItem', ['item-1']);
    });
});

// ── Rename payload (distinct signature: event, selectedItem, name) ──

describe('rename dispatch', () => {
    it.each([
        ['named npc', 'Goblin', 'Goblin'],
        ['nameless npc', null, 'NPC'],
    ])('%s: Rename dispatches (event, selectedItem, %s)', (_label, name, expectedName) => {
        const mocks = createMocks();
        renderMenu(mocks, { placedItems: [placedItem({ type: 'npc', name })] });
        fireEvent.click(screen.getByText('Rename'));
        expectOnlyCall(mocks, 'onRenameClicked', [expect.anything(), SELECTED, expectedName]);
    });
});

// ── Click containment ──────────────────────────────────────────

describe('click containment', () => {
    it('menu panel absorbs clicks so the canvas surface below never fires', () => {
        const mocks = createMocks();
        const onCanvasClick = vi.fn();
        const { container } = render(
            <svg onClick={onCanvasClick}>
                <rect className="canvas-surface" x="0" y="0" width="400" height="400" />
                <ItemContextMenu
                    selectedItem={SELECTED}
                    placedItems={[placedItem()]}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    monsterFound={false}
                    {...mocks}
                />
            </svg>
        );

        fireEvent.click(container.querySelector('.item-context-menu rect'));
        expect(onCanvasClick).not.toHaveBeenCalled();
        expect(mocks.handleDeleteItem).not.toHaveBeenCalled();

        // Sanity: containment is real, not a dead listener — sibling click bubbles.
        fireEvent.click(container.querySelector('.canvas-surface'));
        expect(onCanvasClick).toHaveBeenCalledTimes(1);
    });
});
