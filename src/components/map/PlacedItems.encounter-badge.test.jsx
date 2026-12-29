// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:59:53
// ─── Lane: GM-only "armed" badge on encounter tokens ───────────────────────
// encounter-map-bindings ruling 8: a creature token stamped fromEncounter wears
// a small skull pip (amber disc + glyph) in its top-right corner so the GM sees
// at a glance what is staged for a map-side Start. Pinned here:
//   • the badge rides GM armed creature tokens (monster AND npc), one badge per
//     armed token at the token's top-right corner, and never an unstamped one,
//   • it is GM-only chrome — LAN visitors never render it (token still shows),
//   • the pip is circle+glyph, the file's SVG idiom — not a Font Awesome <i>.
// Owned elsewhere: the armed predicate itself → services/maps/encounterDeploy.test.js;
// the menu's Start/Delete rows → ItemContextMenu.test.jsx; fog/hidden tiers →
// PlacedItems-hidden-vs-fog.test.jsx; pointer-transparency → Map.css
// (`.encounter-armed-badge { pointer-events: none }`, a CSS lane this jsdom
// suite does not load, so not assertable here).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps, mockGridCenterX, mockGridCenterY } from './PlacedItems.test-utils';

const BADGE = '.encounter-armed-badge';

const creature = (type, overrides = {}) => ({
    id: `${type}-1`,
    type,
    name: type === 'monster' ? 'Goblin' : 'Bandit',
    gridX: 0,
    gridY: 0,
    visible: true,
    ...overrides,
});

const renderTokens = (items, isLocalhost = true) =>
    render(<PlacedItems {...baseProps} placedItems={items} isLocalhost={isLocalhost} />);

const corner = (gridX, gridY) =>
    `translate(${mockGridCenterX(gridX) + 14}, ${mockGridCenterY(gridY) - 14})`;

describe('PlacedItems - GM armed encounter badge', () => {
    it('rides every GM armed creature token (monster AND npc): disc + skull glyph, top-right corner', () => {
        const { container } = renderTokens([
            creature('monster', { fromEncounter: 'goblin-ambush' }),
            creature('npc', { id: 'npc-2', gridX: 1, gridY: 0, fromEncounter: 'goblin-ambush' }),
        ]);
        const badges = container.querySelectorAll(BADGE);
        expect(badges).toHaveLength(2);
        // Each armed token earns exactly one badge at its top-right corner
        // (set-membership, not pass order).
        const transforms = [...badges].map((b) => b.getAttribute('transform'));
        expect(transforms).toContainEqual(corner(0, 0));
        expect(transforms).toContainEqual(corner(1, 0));
        // The pip is the circle+glyph SVG idiom.
        const badge = badges[0];
        expect(badge.querySelector('.encounter-armed-badge-disc')).not.toBeNull();
        expect(badge.querySelector('.encounter-armed-badge-glyph').textContent).toBe('☠');
    });

    it('is GM-only chrome: a LAN visitor sees the armed token but NO badge', () => {
        const { container } = renderTokens([creature('monster', { fromEncounter: 'goblin-ambush' })], false);
        // The token itself still renders for the visitor (visible monster)…
        expect(container.querySelector('.monster-circle')).not.toBeNull();
        // …but the armed pip never leaks.
        expect(container.querySelector(BADGE)).toBeNull();
    });

    it('never renders on an unstamped creature token, even on a board that has armed ones', () => {
        const { container } = renderTokens([
            creature('monster'),
            creature('npc', { id: 'npc-2', gridX: 1, gridY: 1 }),
            creature('monster', { id: 'monster-3', gridX: 2, gridY: 0, fromEncounter: 'goblin-ambush' }),
        ]);
        const badges = container.querySelectorAll(BADGE);
        expect(badges).toHaveLength(1);
        // The single badge belongs to the armed token's corner, not an unstamped one.
        expect(badges[0].getAttribute('transform')).toBe(corner(2, 0));
    });
});