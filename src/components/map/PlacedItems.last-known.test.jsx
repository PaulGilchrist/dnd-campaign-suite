// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:19:15
// Lane: last-known-position ghosting on the placed creature-token layer
// (roadmap Item 7) — the RENDER half of the rule. Since the SK 2026-11-19
// hoist the position-memory oracle runs at MAP level (Map.jsx owns the
// useLastKnownPositions call so the cache survives a 2D↔3D view flip — flip
// persistence pinned in Map.ghost-flip.test.jsx) and hands PlacedItems the
// derived ghostCells for this pass. Here PlacedItems is pure rendering, so
// this file pins ONLY the three render laws this component uniquely owns:
//   • a ghost paints the SAME marker at the last-seen cell, stale-marked
//     (dimmed class + honest title), and the true (fogged) cell paints
//     nothing — one marker per creature;
//   • re-reveal snaps to truth: once the parent pass empties ghostCells the
//     live token paints immediately at its current cell;
//   • an armed pass with NO memory for the creature (empty Map) still culls —
//     no pre-cognition (the producer side of that law is pinned in
//     hooks/useLastKnownPositions.test.js).
// Neighbouring laws are owned elsewhere and deliberately NOT repeated here:
// the generic fog cull for every item kind (null/absent ghostCells = the
// historic cull) in PlacedItems-fog.test.jsx, fogged-monster LAN-cull + GM-
// truth in PlacedItems.tokens.test.jsx, hidden-row absence in
// PlacedItems.tokens / PlacedItems-hidden-vs-fog, zero chip DOM on ghost
// faces in PlacedItems.token-status.test.jsx, ghost-skips-the-stack-fan in
// PlacedItems.token-stacking.test.jsx, GM-never-ghosts through the real
// composition in Map.ghost-flip.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';

const CAMPAIGN = 'test-campaign';
// test-utils mocks: gridCenter(x) = x * 50 + 25.
const CENTER = (cell) => cell * 50 + 25;

const monster = (over = {}) => ({
    id: 'gob-1', type: 'monster', name: 'Goblin 1',
    gridX: 2, gridY: 2, visible: true, ...over,
});

const fogOf = (...cells) => new Set(cells);
// What the parent's hoisted pass hands down: null on the GM lane / toggle OFF,
// otherwise a Map of fogged creature itemId -> last-seen {gridX, gridY}.
const ghostsOf = (entries) => new Map(entries);
const lan = (items, fog, over = {}) =>
    render(<PlacedItems {...baseProps} isLocalhost={false} campaignName={CAMPAIGN}
        placedItems={items} fog={fog} {...over} />);

describe('PlacedItems — last-known-position ghosts (render half)', () => {
    it('ghost paints the same creature marker (monster ring) at the last-seen cell, stale-marked', () => {
        const { container } = lan(
            [monster({ gridX: 5, gridY: 7 })],
            fogOf('5,7'),
            { ghostCells: ghostsOf([['gob-1', { gridX: 2, gridY: 2 }]]) },
        );
        const ghost = container.querySelector('g.npc-group.token-ghost');
        expect(ghost).toBeInTheDocument();
        expect(ghost.querySelector('circle.npc-circle')).toHaveClass('monster-circle');
        expect(ghost.querySelector('circle.npc-circle')).toHaveAttribute('cx', String(CENTER(2)));
        expect(ghost.querySelector('circle.npc-circle')).toHaveAttribute('cy', String(CENTER(2)));
        // Honest stale title: identifies the creature AND admits its age.
        expect(ghost.getAttribute('title')).toContain('Goblin 1');
        expect(ghost.getAttribute('title')).toContain('last seen here');
        // One marker only: the true (fogged) cell paints nothing.
        expect(container.querySelectorAll('g.npc-group')).toHaveLength(1);
    });

    it('re-reveal snaps to truth: the current cell leaves the fog set, the parent pass empties ghostCells, and the live token paints immediately', () => {
        const view = lan(
            [monster({ gridX: 5, gridY: 7 })],
            fogOf('5,7'),
            { ghostCells: ghostsOf([['gob-1', { gridX: 2, gridY: 2 }]]) },
        );
        expect(view.container.querySelector('g.npc-group.token-ghost')).toBeInTheDocument();

        view.rerender(
            <PlacedItems {...baseProps} isLocalhost={false} campaignName={CAMPAIGN}
                placedItems={[monster({ gridX: 5, gridY: 7 })]} fog={new Set()}
                ghostCells={new Map()} />
        );
        expect(view.container.querySelector('.token-ghost')).toBeNull();
        expect(view.container.querySelector('circle.npc-circle')).toHaveAttribute('cx', String(CENTER(5)));
    });

    it('never-seen creature in fog stays invisible (empty memory: no ghost, no pre-cognition)', () => {
        const { container } = lan(
            [monster({ gridX: 5, gridY: 7 })], fogOf('5,7'), { ghostCells: new Map() });
        expect(container.querySelectorAll('g.npc-group')).toHaveLength(0);
    });
});
