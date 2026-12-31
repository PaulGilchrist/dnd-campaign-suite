// ─── Lane: size-aware chip rows (owner request 2026-12-31, 2D chip face) ────
// The hoisted TokenStatusLayer derives each row's footprint span from the SAME
// tokenSize rule the disc uses, so the condition ring hugs the sized disc
// (TOKEN_CONDITION_RING_RADIUS × span) and the chip row rides just below the
// sized disc's edge — and a span-1 row stays byte-identical to the historic
// geometry (ring 24, chips at cy + CELL/2 + 8, cell-centre column). Owned
// here: the row position + ring/chip scaling. Owned elsewhere: the chip
// CONTENT laws (TokenStatusIndicators.test.jsx), the ladder (tokenSize.test),
// the disc itself (PlacedItems.token-size).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import TokenStatusLayer from './TokenStatusLayer.jsx';
import { getStore, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';
import { buildTokenStackOffsets } from '../../services/maps/tokenStackOffsets.js';
import { CELL_SIZE } from '../../config/mapConfig';

const CAMPAIGN = 'test-campaign';
const gridCenterX = (gx) => gx * CELL_SIZE + CELL_SIZE / 2;
const gridCenterY = (gy) => gy * CELL_SIZE + CELL_SIZE / 2;

const BESTIARY = [{ index: 'ogre', name: 'Ogre', size: 'Large' }];

const thorin = { id: 'p1', name: 'Thorin', gridX: 2, gridY: 2 };
const ogre = (over) => ({
    id: 'token-1', name: 'Ogre', type: 'monster',
    gridX: 2, gridY: 3, visible: true, ...over,
});

const renderScene = ({ players = [], placedItems = [], monsters = BESTIARY }) => {
    const offsets = buildTokenStackOffsets({ mapData: { players }, placedItems });
    return render(
        <svg>
            <TokenStatusLayer
                campaignName={CAMPAIGN}
                players={players}
                placedItems={placedItems}
                isLocalhost
                fog={new Set()}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                playerOffsets={offsets.players}
                itemOffsets={offsets.items}
                monsters={monsters}
            />
        </svg>
    );
};

const rows = () => screen.queryAllByTestId('token-status-indicators');
const rowFor = (name) => rows().find(r => r.getAttribute('data-creature') === name) || null;

describe('TokenStatusLayer — size-aware rows', () => {
    beforeEach(() => {
        getStore('Thorin').clear();
        getStore('Ogre').clear();
    });

    it('a Large token\'s ring and chip row scale with the 2-cell disc; the player row stays 1-cell', () => {
        setRuntimeObject('Thorin', { activeConditions: ['prone'] }, CAMPAIGN, true);
        setRuntimeObject('Ogre', { activeConditions: ['poisoned'] }, CAMPAIGN, true);
        renderScene({ players: [thorin], placedItems: [ogre()] });

        // The sized row: centre rides the anchor offset (+CELL/2 right/down),
        // the ring is 24 × 2, the chip row rides below the 40px disc edge.
        const ogreRow = rowFor('Ogre');
        const ogreRing = ogreRow.querySelector('circle.token-condition-ring');
        const ogreChip = ogreRow.querySelector('circle.token-status-bg');
        expect(Number(ogreRing.getAttribute('cx'))).toBe(gridCenterX(2) + CELL_SIZE / 2);
        expect(Number(ogreRing.getAttribute('r'))).toBe(48);
        expect(Number(ogreChip.getAttribute('cx'))).toBe(gridCenterX(2) + CELL_SIZE / 2);
        // chip row = row centre (anchor-offset) + sized disc edge (CELL/2 × span) + chip radius
        expect(Number(ogreChip.getAttribute('cy'))).toBe(gridCenterY(3) + CELL_SIZE / 2 + CELL_SIZE + 8);

        // The player row: byte-identical 1-cell geometry (no bestiary size).
        const thorinRing = rowFor('Thorin').querySelector('circle.token-condition-ring');
        const thorinChip = rowFor('Thorin').querySelector('circle.token-status-bg');
        expect(Number(thorinRing.getAttribute('cx'))).toBe(gridCenterX(2));
        expect(Number(thorinRing.getAttribute('r'))).toBe(24);
        expect(Number(thorinChip.getAttribute('cy'))).toBe(gridCenterY(2) + CELL_SIZE / 2 + 8);
    });

    it('a bestiary-less render keeps every creature row on the 1-cell default', () => {
        setRuntimeObject('Ogre', { activeConditions: ['poisoned'] }, CAMPAIGN, true);
        renderScene({ placedItems: [ogre()], monsters: [] });
        const ring = rowFor('Ogre').querySelector('circle.token-condition-ring');
        expect(Number(ring.getAttribute('cx'))).toBe(gridCenterX(2));
        expect(Number(ring.getAttribute('r'))).toBe(24);
    });
});