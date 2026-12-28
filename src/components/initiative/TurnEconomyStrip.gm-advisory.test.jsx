// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:20:54
// Lane: TurnEconomyStrip GM-movement ADVISORY (owner decision 2026-11-10 —
// "GM moves are free by design", advisory only, zero enforcement change).
//
// Backlog face: NPC placedItems tokens drag free across the board while PC
// tokens hard-clamp at sheet speed (movementBudget is player-token-only),
// yet a monster's own economy strip still renders a used/ft movement
// denominator. The design law now lives in useItemDragging.js and the
// movement badge on a non-player row explains it via its title tooltip.
// This file pins the shipped advisory bytes (title + aria-label lanes, the
// visible "(GM-driven)" hint, and its movement-segment scoping) and proves
// player faces stay byte-unchanged under every prop combination.
//
// Zero-module-mock leaf (exemplar: TurnEconomyStrip.test.jsx) — the real
// in-memory campaign store is seeded directly, no mocks needed.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import TurnEconomyStrip from './TurnEconomyStrip.jsx';

// Shipped copy verbatim (design law header in useItemDragging.js).
const ADVISORY =
    'GM-driven moves are not charged against this budget — monster movement is GM-adjudicated, so the drag clamp is player-token-only by design (these moves still provoke opportunity reactions).';

function prime(turnState) {
    getStore('campaign').set('enforcement', { mode: 'on' });
    if (turnState !== undefined) getStore('campaign').set('turnState', turnState);
}

beforeEach(() => {
    getStore('campaign').clear();
});

function movementBadge(name) {
    const strip = screen.getByLabelText(`Turn economy for ${name}`);
    return Array.from(strip.querySelectorAll('.creature-badge')).find(b => /\d+\/\d+ ft/.test(b.textContent));
}

describe('TurnEconomyStrip — GM-movement advisory tooltip', () => {
    it('gmMovement header face: advisory lives in title + aria-label; visible face stays compact (no hint)', () => {
        prime({ Wolf: { movementUsedFeet: 0 } });
        render(<TurnEconomyStrip creatureName="Wolf" speedFeet={40} gmMovement />);
        const badge = movementBadge('Wolf');
        expect(badge.textContent.trim()).toBe('0/40 ft');
        expect(badge.getAttribute('title')).toBe(ADVISORY);
        // Accessibility mirror (backlog 2026-11-10 GB improvement): title is
        // invisible on touch + unreliable for screen readers, so the advisory
        // is also mirrored into the badge aria-label.
        expect(badge.getAttribute('aria-label')).toBe(`0/40 ft — ${ADVISORY}`);
        expect(badge.querySelector('.turn-economy-gm-hint')).toBeNull();
    });

    it('gmMovement row: advisory is movement-segment-only — action/bonus/reaction keep their plain tooltips', () => {
        prime();
        render(<TurnEconomyStrip creatureName="Wolf" speedFeet={40} gmMovement />);
        const titles = screen.getAllByTestId('creature-badge').map(el => el.getAttribute('title'));
        expect(titles.slice(0, 3)).toEqual(['Action this turn', 'Bonus this turn', 'Reaction this turn']);
        expect(titles[3]).toBe(ADVISORY);
    });

    it('card face (gmMovement + showGmHint): movement badge renders the visible "(GM-driven)" hint alongside the title/aria advisory bytes', () => {
        prime({ Wolf: { movementUsedFeet: 0 } });
        render(<TurnEconomyStrip creatureName="Wolf" speedFeet={40} gmMovement showGmHint />);
        const badge = movementBadge('Wolf');
        expect(badge.textContent.trim()).toBe('0/40 ft (GM-driven)');
        const hint = badge.querySelector('.turn-economy-gm-hint');
        expect(hint).not.toBeNull();
        expect(hint.textContent).toBe('(GM-driven)');
        expect(badge.getAttribute('aria-label')).toBe(`0/40 ft — ${ADVISORY}`);
        expect(badge.getAttribute('title')).toBe(ADVISORY);
    });

    // Player faces must never carry the advisory, whatever the prop mix: the
    // hint gate is `gmMovement && showGmHint`, so showGmHint alone must not
    // light it up, and `gmMovement={false}` is the omitted-prop falsy branch.
    it.each`
        props                    | reason
        ${{}}                    | ${'gmMovement omitted'}
        ${{ gmMovement: false }} | ${'gmMovement={false} (same falsy branch as omitted)'}
        ${{ showGmHint: true }}  | ${'showGmHint alone (hint gate requires gmMovement too)'}
    `('player row ($reason): plain remaining-ft title, no advisory aria-label, no visible hint', ({ props }) => {
        prime({ Rakan: { movementUsedFeet: 10 } });
        render(<TurnEconomyStrip creatureName="Rakan" speedFeet={30} {...props} />);
        const badge = movementBadge('Rakan');
        expect(badge.textContent.trim()).toBe('10/30 ft');
        expect(badge.getAttribute('title')).toBe('20 ft of movement remaining this turn');
        expect(badge.getAttribute('aria-label')).toBeNull();
        expect(badge.querySelector('.turn-economy-gm-hint')).toBeNull();
    });
});