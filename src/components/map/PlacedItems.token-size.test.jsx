// ─── Lane: size-aware creature-token footprints (owner request 2026-12-31) ──
// The 2D face of the tokenSize ladder: a placed monster's disc scales with the
// creature's D&D size (Tiny 0.5 … Gargantuan 4 cells per edge), resolved from
// the bestiary by name. The footprint box anchors AT the token's cell
// extending right/down (the wide-prop idiom), so the disc centre rides the
// anchor offset — and a span-1 token (the unknown-size default) stays
// BYTE-IDENTICAL to the historic geometry (r 20 at the cell centre, image 36,
// name at cy+16, 40×40 hit rect). Owned here: the 2D disc/hit/name scaling.
// Owned elsewhere (not re-pinned here): the ladder itself + name resolution
// (services/maps/tokenSize.test.js); the chip row + condition ring
// (TokenStatusLayer.token-size); the 3D body (Map3D/map3dScene.token-size);
// selection chrome (MapSelectionLayers.token-size + selectionBounds).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';
import { CELL_SIZE } from '../../config/mapConfig';
import { buildTokenStackOffsets } from '../../services/maps/tokenStackOffsets.js';

// Real-cell grid centres (the shared baseProps mock uses a 50px cell — the
// anchor offset comes from the REAL CELL_SIZE, so this file reads real values).
const gridCenterX = (x) => x * CELL_SIZE + CELL_SIZE / 2;
const gridCenterY = (y) => y * CELL_SIZE + CELL_SIZE / 2;

const BESTIARY = [
    { index: 'rat', name: 'Rat', size: 'Tiny' },
    { index: 'ogre', name: 'Ogre', size: 'Large' },
    { index: 'fire-giant', name: 'Fire Giant', size: 'Huge' },
    { index: 'tarrasque', name: 'Tarrasque', size: 'Gargantuan' },
    { index: 'gas-spore', name: 'Gas Spore', size: 'large' }, // the live data's lowercase row
];

const renderItems = (items, over = {}) =>
    render(<PlacedItems {...baseProps} gridCenterX={gridCenterX} gridCenterY={gridCenterY}
        monsters={BESTIARY} {...over} placedItems={items} />);

const monsterAt = (name, over = {}) => ({
    id: `t-${name}`, name, type: 'monster', gridX: 3, gridY: 3, visible: true, ...over,
});

const num = (el, attr) => Number(el.getAttribute(attr));

describe('PlacedItems — size-aware token footprints (2D)', () => {
    it('Large: the disc is 2 cells across, centred on the anchor cell\'s right/down footprint box', () => {
        const { container } = renderItems([monsterAt('Ogre')]);
        const disc = container.querySelector('circle.npc-circle');
        // Anchor cell (3,3) spans 120..160; a 2-cell box spans 120..200, so
        // the centre rides +CELL/2 and the radius is 2× the 1-cell disc.
        expect(num(disc, 'cx')).toBe(gridCenterX(3) + CELL_SIZE / 2);
        expect(num(disc, 'cy')).toBe(gridCenterY(3) + CELL_SIZE / 2);
        expect(num(disc, 'r')).toBe(CELL_SIZE); // 40 = TOKEN_DISC_RADIUS × 2
        // The art + clip scale with the disc; the initial scales too.
        const image = container.querySelector('image.creature-image');
        expect(image).toBeNull(); // no art passed → initial face
        expect(num(container.querySelector('clipPath circle'), 'r')).toBe(CELL_SIZE);
        expect(Number(container.querySelector('text.npc-initial').getAttribute('font-size'))).toBe(32);
        // The name label rides the lower disc (cy + r×0.8).
        expect(num(container.querySelector('text.npc-name'), 'y')).toBe(gridCenterY(3) + CELL_SIZE / 2 + CELL_SIZE * 0.8);
        // The GM hit rect IS the footprint box: 80×80 at the anchor cell corner.
        const hit = container.querySelector('rect.placed-hit-area');
        expect(num(hit, 'x')).toBe(3 * CELL_SIZE);
        expect(num(hit, 'y')).toBe(3 * CELL_SIZE);
        expect(num(hit, 'width')).toBe(CELL_SIZE * 2);
        expect(num(hit, 'height')).toBe(CELL_SIZE * 2);
    });

    it('Tiny: the disc is half a cell, centred in the anchor cell\'s top-left quadrant', () => {
        const { container } = renderItems([monsterAt('Rat')]);
        const disc = container.querySelector('circle.npc-circle');
        // A 0.5-cell box at (3,3) spans 120..140 — the centre sits at its
        // middle (−CELL/4 from the cell centre) and the radius is 10.
        expect(num(disc, 'cx')).toBe(gridCenterX(3) - CELL_SIZE / 4);
        expect(num(disc, 'cy')).toBe(gridCenterY(3) - CELL_SIZE / 4);
        expect(num(disc, 'r')).toBe(CELL_SIZE / 4);
        // The Tiny disc is too small for the in-disc name law: the label
        // falls to the historic cy+16 line, just below the 20px disc.
        expect(num(container.querySelector('text.npc-name'), 'y')).toBe(gridCenterY(3) - CELL_SIZE / 4 + 16);
        const hit = container.querySelector('rect.placed-hit-area');
        expect(num(hit, 'width')).toBe(CELL_SIZE / 2);
        expect(num(hit, 'height')).toBe(CELL_SIZE / 2);
    });

    it('Huge and Gargantuan: 3- and 4-cell footprints with the same anchor law', () => {
        const { container } = renderItems([monsterAt('Fire Giant'), monsterAt('Tarrasque', { id: 't2', gridX: 8, gridY: 8 })]);
        const huge = container.querySelector('g.npc-group[title="Fire Giant"] circle.npc-circle');
        expect(num(huge, 'r')).toBe(CELL_SIZE * 1.5); // 60 = 20 × 3
        expect(num(huge, 'cx')).toBe(gridCenterX(3) + CELL_SIZE); // (3-1)/2 cells past centre
        const garg = container.querySelector('g.npc-group[title="Tarrasque"] circle.npc-circle');
        expect(num(garg, 'r')).toBe(CELL_SIZE * 2); // 80 = 20 × 4
        expect(num(garg, 'cx')).toBe(gridCenterX(8) + CELL_SIZE * 1.5);
    });

    it('an unknown size (custom NPC, empty bestiary) is the documented 1-cell default — byte-identical to the historic face', () => {
        const { container } = renderItems([monsterAt('Bob the Stablehand')]);
        const disc = container.querySelector('circle.npc-circle');
        expect(num(disc, 'cx')).toBe(gridCenterX(3));
        expect(num(disc, 'cy')).toBe(gridCenterY(3));
        expect(num(disc, 'r')).toBe(20);
        expect(Number(container.querySelector('text.npc-initial').getAttribute('font-size'))).toBe(16);
        expect(num(container.querySelector('text.npc-name'), 'y')).toBe(gridCenterY(3) + 16);
        const hit = container.querySelector('rect.placed-hit-area');
        expect(num(hit, 'width')).toBe(40);
        expect(num(hit, 'height')).toBe(40);
    });

    it('name resolution rides the deploy suffix + case normalisation ("Ogre 2" → Large; lowercase "large" → 2)', () => {
        const { container } = renderItems([
            monsterAt('Ogre 2'),
            monsterAt('Gas Spore', { id: 't2' }),
        ]);
        expect(num(container.querySelector('g.npc-group[title="Ogre 2"] circle.npc-circle'), 'r')).toBe(CELL_SIZE);
        expect(num(container.querySelector('g.npc-group[title="Gas Spore"] circle.npc-circle'), 'r')).toBe(CELL_SIZE);
    });

    it('a stacked token\'s circle hit matches its SIZED disc (painted hit = hit)', () => {
        const a = monsterAt('Ogre');
        const b = monsterAt('Ogre 2', { id: 't-buried' });
        const offsets = buildTokenStackOffsets({ mapData: { players: [] }, placedItems: [a, b] });
        const { container } = renderItems([a, b], { tokenOffsets: offsets.items });
        const buried = container.querySelector('g.npc-group.token-buried circle.placed-hit-area');
        // Buried (fanned) token: circle hit, radius = the sized disc radius.
        expect(buried).not.toBeNull();
        expect(num(buried, 'r')).toBe(CELL_SIZE);
    });

    it('the portrait art scales with the disc (36 × span, clipped to the sized circle)', () => {
        const { container } = renderItems([monsterAt('Ogre', { imagePath: 'ogre.png' })],
            { campaignName: 'test-campaign' });
        const image = container.querySelector('image.creature-image');
        expect(num(image, 'width')).toBe(72); // 36 × 2
        expect(num(image, 'height')).toBe(72);
        expect(num(image, 'x')).toBe(gridCenterX(3) + CELL_SIZE / 2 - 36);
    });
});