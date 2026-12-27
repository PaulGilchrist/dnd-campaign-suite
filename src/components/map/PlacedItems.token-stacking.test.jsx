// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:30:39
// Same-cell stacking on the PLACED-item creature-token lane (backlog
// GA 2026-11-10): tokens on a crowded cell swap their 40×40 transparent cell
// rect for a circle matching the token art (barrel precedent), and buried
// tokens render visibly offset + faded — so painted-where = grabbable-where
// and the visually topmost token under the pointer is exactly the token that
// takes the press. Face law, per token: a NONZERO offset entry ⇒ translate +
// .token-buried + circle hit sized to the art; a {dx:0,dy:0} entry (stack
// top) ⇒ centred, bare class, circle hit that still arms the menu; NO entry
// ⇒ byte-unchanged rect face (single-token bytes pinned HERE;
// hit-area-classes.test.jsx delegates the token lane to this file).
// Offset DERIVATION/paint order lives in services/maps/tokenStackOffsets.
// test.js; the player lane in Players.token-stacking.test.jsx.

import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';

const makeItem = (overrides) => ({
    id: 'item-1',
    type: 'npc',
    name: 'Wolf',
    gridX: 0,
    gridY: 0,
    visible: true,
    ...overrides,
});

const renderItems = (items, tokenOffsets, overrides = {}) =>
    render(<PlacedItems {...baseProps} {...overrides} placedItems={items} tokenOffsets={tokenOffsets} />);

describe('PlacedItems token stacking', () => {
    it('faces are per-token and the crowd fans in paint order: monster buried beneath the centred npc, a lone neighbour byte-unchanged', () => {
        const { container } = renderItems(
            [
                makeItem({ id: 'npcTop', name: 'Thug', gridX: 5, gridY: 5 }),
                makeItem({ id: 'mob', type: 'monster', name: 'Goblin', gridX: 5, gridY: 5 }),
                makeItem({ id: 'solo', name: 'Wolf', gridX: 1, gridY: 1 }),
            ],
            new Map([['mob', { dx: -10, dy: -10 }], ['npcTop', { dx: 0, dy: 0 }]])
        );
        const goblin = container.querySelector('g[title="Goblin"]');
        const thug = container.querySelector('g[title="Thug"]');
        const wolf = container.querySelector('g[title="Wolf"]');
        // PlacedItems dispatches the monster pass BEFORE the npc pass — the
        // offset derivation's fan direction depends on this DOM order (the
        // derivation pins its own half in tokenStackOffsets.test.js).
        const groups = container.querySelectorAll('g.npc-group');
        expect(groups[0]).toBe(goblin); // monster pass paints first (lower)
        expect(groups[1]).toBe(thug);
        // Buried: translated off-centre, faded, and the hit surface is the
        // circle sized to the token art (r=20) — painted hit = grabbable hit.
        expect(goblin).toHaveAttribute('transform', 'translate(-10, -10)');
        expect(goblin).toHaveClass('token-buried');
        expect(goblin.querySelector('rect.placed-hit-area')).toBeNull();
        const goblinHit = goblin.querySelector('circle.placed-hit-area');
        expect(goblinHit).toBeInTheDocument();
        expect(goblinHit).toHaveAttribute('r', '20');
        // Stack top of the crowded cell: centred (no transform), no fade,
        // bare class — its {dx:0,dy:0} entry marks the cell as crowded so the
        // hit surface can never invisibly steal presses from a neighbour.
        expect(thug.hasAttribute('transform')).toBe(false);
        expect(thug.getAttribute('class')).toBe('npc-group');
        // Lone neighbour with NO offset entry: byte-unchanged full-cell rect
        // face — no transform, bare class, rect hit area, no circle.
        expect(wolf.hasAttribute('transform')).toBe(false);
        expect(wolf.getAttribute('class')).toBe('npc-group');
        expect(wolf.querySelector('rect.placed-hit-area')).toBeInTheDocument();
        expect(wolf.querySelector('circle.placed-hit-area')).toBeNull();
    });

    it('crowded-cell stack top: the circle hit area still arms the context menu', () => {
        // The stack top's hit surface shrinks from the full-cell rect to the
        // visible circle (pinned above); right-click through that circle must
        // still arm the item context menu with the token's selection payload.
        const setSelectedItem = vi.fn();
        const { container } = renderItems(
            [makeItem({ id: 'top' })],
            new Map([['top', { dx: 0, dy: 0 }]]),
            { setSelectedItem }
        );
        const group = container.querySelector('g.npc-group');
        expect(group.hasAttribute('transform')).toBe(false);
        expect(group.getAttribute('class')).toBe('npc-group');
        expect(group.querySelector('rect.placed-hit-area')).toBeNull();
        const hit = group.querySelector('circle.placed-hit-area');
        expect(hit).toBeInTheDocument();
        fireEvent.contextMenu(hit);
        expect(setSelectedItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'top' }));
    });

    it('re-stack face: the fade class and hit shape follow the LIVE offsets, not a cached flag', () => {
        const items = [makeItem({ id: 'a', name: 'Wolf' }), makeItem({ id: 'b', name: 'Thug' })];
        const { container, rerender } = renderItems(
            items,
            new Map([['a', { dx: -10, dy: -10 }], ['b', { dx: 0, dy: 0 }]])
        );
        expect(container.querySelector('g[title="Wolf"]')).toHaveClass('token-buried');
        expect(container.querySelector('g[title="Thug"]')).not.toHaveClass('token-buried');
        // The crowd lifts: both tokens re-stack to singles — full-opacity,
        // bare-class faces with the full-cell rect hit area back and the
        // stacked circle gone (nothing cached per item id across renders).
        rerender(<PlacedItems {...baseProps} placedItems={items} tokenOffsets={new Map()} />);
        const wolf = container.querySelector('g[title="Wolf"]');
        expect(wolf).not.toHaveClass('token-buried');
        expect(wolf.getAttribute('class')).toBe('npc-group');
        expect(wolf.querySelector('rect.placed-hit-area')).toBeInTheDocument();
        expect(wolf.querySelector('circle.placed-hit-area')).toBeNull();
        const thug = container.querySelector('g[title="Thug"]');
        expect(thug.getAttribute('class')).toBe('npc-group');
        expect(thug.querySelector('rect.placed-hit-area')).toBeInTheDocument();
    });

    it('a ghost skips the fan: a fogged token whose TRUE cell is crowded paints its last-seen ghost centred and un-faded', () => {
        // The offset entry belongs to the real (hidden) cell; the ghost must
        // not inherit it — stale ground never shows the crowd's translate or
        // fade (PlacedItems.jsx: `ghost ? null : tokenStackTransform(...)`).
        const { container } = renderItems(
            [makeItem({ id: 'g1', name: 'Wolf' })],
            new Map([['g1', { dx: -10, dy: -10 }]]),
            {
                isLocalhost: false,
                fog: new Map([['0,0', true]]),
                ghostCells: new Map([['g1', { gridX: 9, gridY: 9 }]]),
            }
        );
        const ghost = container.querySelector('g.npc-group');
        expect(ghost).toBeInTheDocument();
        expect(ghost.getAttribute('title')).toContain('last seen here');
        expect(ghost.hasAttribute('transform')).toBe(false);
        expect(ghost.getAttribute('class')).toBe('npc-group token-ghost');
    });
});