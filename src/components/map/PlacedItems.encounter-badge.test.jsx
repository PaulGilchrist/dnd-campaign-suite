// ─── Lane: GM-only "armed" badge on encounter tokens ───────────────────────
// encounter-map-bindings ruling 8: a creature token stamped fromEncounter wears
// a small skull pip (amber disc + glyph) in its top-right corner so the GM sees
// at a glance what is staged for a map-side Start. Pinned here:
//   • the badge rides GM armed creature tokens (monster AND npc),
//   • it is GM-only chrome — LAN visitors never render it (token still shows),
//   • unstamped creature tokens never earn it,
//   • it sits in the token's top-right corner (circle+glyph, the file's SVG
//     idiom — not a Font Awesome <i>) and is pointer-transparent.
// Owned elsewhere: the armed predicate itself → services/maps/encounterDeploy.test.js;
// the menu's Start/Delete rows → ItemContextMenu.test.jsx; fog/hidden tiers →
// PlacedItems-hidden-vs-fog.test.jsx.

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

describe('PlacedItems - GM armed encounter badge', () => {
    it('rides a GM armed monster token: disc + skull glyph in the top-right corner', () => {
        const { container } = renderTokens([creature('monster', { fromEncounter: 'goblin-ambush' })]);
        const badge = container.querySelector(BADGE);
        expect(badge).not.toBeNull();
        expect(badge.querySelector('.encounter-armed-badge-disc')).not.toBeNull();
        expect(badge.querySelector('.encounter-armed-badge-glyph').textContent).toBe('☠');
        // Corner placement: token centre (25,25) + (14,-14) → translate(39, 11).
        expect(badge.getAttribute('transform')).toBe(
            `translate(${mockGridCenterX(0) + 14}, ${mockGridCenterY(0) - 14})`
        );
    });

    it('rides a GM armed npc token too (both creature types)', () => {
        const { container } = renderTokens([creature('npc', { fromEncounter: 'goblin-ambush' })]);
        expect(container.querySelector(BADGE)).not.toBeNull();
    });

    it('is GM-only chrome: a LAN visitor sees the armed token but NO badge', () => {
        const { container } = renderTokens([creature('monster', { fromEncounter: 'goblin-ambush' })], false);
        // The token itself still renders for the visitor (visible monster)…
        expect(container.querySelector('.monster-circle')).not.toBeNull();
        // …but the armed pip never leaks.
        expect(container.querySelector(BADGE)).toBeNull();
    });

    it('never renders on an unstamped creature token', () => {
        const { container } = renderTokens([
            creature('monster'),
            creature('npc', { id: 'npc-2', gridX: 1, gridY: 1 }),
        ]);
        expect(container.querySelector(BADGE)).toBeNull();
    });

    it('scales across the board: one badge per armed token, none for the plain ones', () => {
        const { container } = renderTokens([
            creature('monster', { fromEncounter: 'goblin-ambush' }),
            creature('npc', { id: 'npc-2', gridX: 2, gridY: 0, fromEncounter: 'goblin-ambush' }),
            creature('monster', { id: 'monster-3', gridX: 3, gridY: 0 }),
        ]);
        expect(container.querySelectorAll(BADGE)).toHaveLength(2);
    });
});