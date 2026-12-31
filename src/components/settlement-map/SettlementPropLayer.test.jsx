// P2-04 lane: the 2D grove layer — family sprites for every scatter item,
// pointer-transparent (the authoring surface keeps every press), and absent on
// an empty grove.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import SettlementPropLayer from './SettlementPropLayer.jsx';
import { scatterSettlementProps } from '../../services/maps/settlementPropScatter.js';

const ROADS = [{
    id: 'r1',
    width: 1.5,
    cells: ['4,2', '5,2', '6,2', '7,2', '8,2', '9,2', '10,2', '11,2', '12,2', '13,2'],
}];
const BUILDINGS = [{ id: 'b1', type: 'inn', x: 2, y: 6, w: 4, h: 3, rotation: 0 }];

describe('SettlementPropLayer', () => {
    it('draws one family sprite per scatter item, pointer-transparent', () => {
        const { container } = render(
            <svg><SettlementPropLayer gridSize={24} roads={ROADS} buildings={BUILDINGS} /></svg>,
        );
        const layer = container.querySelector('.settlement-prop-layer');
        expect(layer).toBeTruthy();
        expect(layer.getAttribute('pointer-events')).toBe('none');
        expect(layer.getAttribute('aria-hidden')).toBe('true');
        const images = [...layer.querySelectorAll('image')];
        const expected = Object.values(scatterSettlementProps(24, ROADS, BUILDINGS)).flat().length;
        expect(images).toHaveLength(expected);
        const hrefs = new Set(images.map(i => i.getAttribute('href')));
        for (const h of hrefs) {
            expect(['/images/items/tree.png', '/images/items/boulder.png', '/images/items/bush.png']).toContain(h);
        }
    });

    it('renders nothing on a board with no scatter cells (tiny grid)', () => {
        const { container } = render(
            <svg><SettlementPropLayer gridSize={2} roads={[]} buildings={[]} /></svg>,
        );
        expect(container.querySelector('.settlement-prop-layer')).toBeNull();
    });
});
