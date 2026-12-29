// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:45:40
// ─── Lane: creature-token DIFFERENTIATION (monster rows render + interact) ───
// Regression (bug-ai-dress-tokens-invisible-write-only-lane): AI-Dress monster
// tokens persist as placedItems rows of type 'monster' — the renderer MUST draw
// them (the legacy items[] lane drew zero) and arm them, reusing the NPC token
// machinery (g.npc-group, title label, fog/visibility rules, GM hit areas)
// while reading distinct via the purple .monster-circle ring + ☠ glyph instead
// of the name initial. This file OWNS the monster-vs-npc contrast and the
// shared hidden dim on tokens (per PlacedItems-hidden-vs-fog's lane note).
// Owned elsewhere (not re-pinned here): fog cull of creature tokens on the
// visitor board (PlacedItems-fog) and GM fogged-item visibility
// (PlacedItems-hidden-vs-fog) — the cull runs type-agnostically in
// renderCreature, so a monster leg would duplicate the npc leg; stacked-token
// circle hit + context menu (PlacedItems.token-stacking); title attrs
// (PlacedItems.names); NPC localhost gating + avatar precedence
// (PlacedItems-localhost-rendering).
// 2026-12-28 trim: the monster-render and NPC-no-monster-styling tests
// consolidated into ONE contrast board (strictly stronger — proves the
// isMonster branch, not global styling); the fogged-monster LAN/GM test
// removed as redundant with the two files above.

import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';

const renderItems = (items, over = {}) =>
    render(<PlacedItems {...baseProps} {...over} placedItems={items} />);

const monster = (over) => ({
    id: 'ai-dress-token-3-3-0', name: 'QA Goblin', type: 'monster',
    gridX: 3, gridY: 3, visible: true, ...over,
});

describe('PlacedItems — creature token lane (monster rows render)', () => {
    beforeEach(() => baseProps.setSelectedItem.mockClear());

    it('a monster token renders with the monster ring and skull glyph while its npc neighbour keeps the plain ring and initial', () => {
        const { container } = renderItems([
            monster(),
            { id: 'npc-1', name: 'Thug 1', type: 'npc', gridX: 2, gridY: 1, visible: true },
        ]);
        // Shared machinery: both ride g.npc-group with a name label + title.
        const mon = container.querySelector('g.npc-group[title="QA Goblin"]');
        const npc = container.querySelector('g.npc-group[title="Thug 1"]');
        expect(mon).toBeInTheDocument();
        expect(mon.querySelector('text.npc-name')).toHaveTextContent('QA Goblin');
        expect(npc.querySelector('text.npc-name')).toHaveTextContent('Thug 1');
        // Monster leg: purple ring class + skull glyph.
        expect(mon.querySelector('circle.npc-circle.monster-circle')).toBeInTheDocument();
        expect(mon.querySelector('text.npc-initial')).toHaveTextContent('☠');
        // NPC leg: NO monster styling — exactly one monster ring on the board,
        // plain npc-circle, name initial.
        expect(container.querySelectorAll('circle.monster-circle')).toHaveLength(1);
        expect(npc.querySelector('circle.monster-circle')).toBeNull();
        expect(npc.querySelector('text.npc-initial')).toHaveTextContent('T');
    });

    it('hidden monsters dim for the GM and vanish for LAN players (shared visibility law)', () => {
        const hidden = monster({ visible: false });
        const gm = renderItems([hidden]);
        expect(gm.container.querySelectorAll('g.npc-group')).toHaveLength(1);
        expect(gm.container.querySelector('circle.npc-circle')).toHaveStyle({ opacity: HIDDEN_MARKER_OPACITY });

        const lan = renderItems([hidden], { isLocalhost: false });
        expect(lan.container.querySelectorAll('g.npc-group')).toHaveLength(0);
    });

    it('the GM hit area (right-click menu wiring) arms a monster token with its selection payload', () => {
        const { container } = renderItems([monster()]);
        const rect = container.querySelector('g.npc-group rect.placed-hit-area');
        expect(rect).toBeInTheDocument();
        // right-click opens the ItemContextMenu lane via setSelectedItem
        fireEvent(rect, new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(baseProps.setSelectedItem).toHaveBeenCalledWith({ id: 'ai-dress-token-3-3-0', gridX: 3, gridY: 3 });
    });
});
