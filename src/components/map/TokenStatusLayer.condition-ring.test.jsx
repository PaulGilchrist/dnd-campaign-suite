// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:43:42
// ─── Lane: TokenStatusLayer — Item 5 uniform condition ring (indoor 2D) ───────
// OWNED here: the ring ELEMENT contract on the hoisted token-status layer —
// exactly ONE circle.token-condition-ring per chipped row (never one per
// condition) on BOTH token classes (players[] and creature placedItems), at
// the shared TOKEN_CONDITION_RING_RADIUS, centred on the token's own cell,
// with presentation only in CSS (never inline styles). Present iff the shared
// predicate's indicator set is non-empty — conditions OR campaign
// targetEffects aimed at the creature — absent when clean. The row-level
// laws (fog/hidden/ghost cull, live SSE repaint, occlusion order, chip
// tones) are proven once in TokenStatusLayer.test.jsx and the ring rides
// them structurally (it lives inside the row); the predicate semantics live
// in tokenStatus.condition-ring.test.js; the hex surface in
// MarchingOrderPanel.cosmetics.test.jsx. Nothing here re-proves them.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import TokenStatusLayer from './TokenStatusLayer.jsx';
import { getStore, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';
import { TOKEN_CONDITION_RING_RADIUS } from '../../services/combat/conditions/tokenStatus.js';

const CAMPAIGN = 'test-campaign';
const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const thorin = { id: 'p1', name: 'Thorin', gridX: 2, gridY: 2 };
const goblin = { id: 'token-1', name: 'Goblin 2', type: 'monster', gridX: 2, gridY: 3, visible: true };

const renderLayer = ({ players = [], placedItems = [] } = {}) =>
    render(
        <svg>
            <TokenStatusLayer
                campaignName={CAMPAIGN}
                players={players}
                placedItems={placedItems}
                isLocalhost={true}
                fog={new Set()}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                playerOffsets={new Map()}
                itemOffsets={new Map()}
            />
        </svg>
    );

const rowFor = (creatureName) => screen.queryAllByTestId('token-status-indicators')
    .find(r => r.getAttribute('data-creature') === creatureName) || null;

describe('condition ring rides the shared indicator derivation', () => {
    beforeEach(() => {
        getStore('Thorin').clear();
        getStore('Goblin 2').clear();
        getStore('campaign').clear();
    });

    it('every chipped token — player AND placedItem — wears exactly one ring at the shared radius', () => {
        // Two conditions on the player: the ring must stay ONE circle, not
        // one per condition.
        setRuntimeObject('Thorin', { activeConditions: ['poisoned', 'blinded'] }, CAMPAIGN, true);
        setRuntimeObject('Goblin 2', { activeConditions: ['prone'] }, CAMPAIGN, true);
        renderLayer({ players: [thorin], placedItems: [goblin] });
        for (const [name, gx, gy] of [['Thorin', 2, 2], ['Goblin 2', 2, 3]]) {
            const row = rowFor(name);
            expect(row, `chip row for ${name}`).toBeTruthy();
            const rings = row.querySelectorAll('circle.token-condition-ring');
            expect(rings).toHaveLength(1);
            const ring = rings[0];
            expect(Number(ring.getAttribute('r'))).toBe(TOKEN_CONDITION_RING_RADIUS);
            // The ring hugs the token disc at the cell centre (not the chip
            // row painted below it).
            expect(Number(ring.getAttribute('cx'))).toBe(gridCenterX(gx));
            expect(Number(ring.getAttribute('cy'))).toBe(gridCenterY(gy));
            // Presentation lives in CSS (tokenCosmetics.css), never inline colors.
            expect(ring).not.toHaveAttribute('style');
        }
    });

    it('targetEffects alone also wear the ring (same predicate as the chips)', () => {
        setRuntimeObject('campaign', {
            targetEffects: [{ target: 'Thorin', effect: 'sanctuary', source: 'Cleric' }],
        }, CAMPAIGN, true);
        renderLayer({ players: [thorin] });
        expect(rowFor('Thorin').querySelector('circle.token-condition-ring')).toBeInTheDocument();
    });

    it('clean tokens wear neither chips nor ring', () => {
        renderLayer({ players: [thorin], placedItems: [goblin] });
        expect(screen.queryAllByTestId('token-condition-ring')).toHaveLength(0);
        expect(screen.queryAllByTestId('token-status-chip')).toHaveLength(0);
    });
});
