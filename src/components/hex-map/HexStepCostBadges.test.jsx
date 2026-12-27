import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import HexStepCostBadges from './HexStepCostBadges.jsx';
import { hexToPixel } from '../../services/maps/hexMapUtils.js';

// Presentational contract for the shared step-cost decision face (owner
// rulings R11+R12): a cost chip per adjacent hex, red when the step would
// blow the day's budget, chrome-only (no hit targets), every-origin visible.

const HEX_SIZE = 30;

const makeProps = (overrides = {}) => ({
    center: { col: 4, row: 4 },
    entries: [
        { hex: { col: 5, row: 4 }, cost: 1.25, exceeds: false },
        { hex: { col: 4, row: 5 }, cost: 3, exceeds: true },
    ],
    HEX_SIZE,
    ...overrides,
});

describe('HexStepCostBadges', () => {
    it('renders nothing without a center or entries (the not-traveling face)', () => {
        const { container } = render(<HexStepCostBadges {...makeProps({ center: null })} />);
        expect(container.querySelector('.hex-step-cost-badges')).toBeNull();
        const { container: empty } = render(<HexStepCostBadges {...makeProps({ entries: [] })} />);
        expect(empty.querySelector('.hex-step-cost-badges')).toBeNull();
    });

    it('draws one chip per entry at the hex pixel center with the trimmed cost', () => {
        const { container } = render(<HexStepCostBadges {...makeProps()} />);
        const layer = container.querySelector('.hex-step-cost-badges');
        expect(layer).not.toBeNull();
        const circles = layer.querySelectorAll('circle');
        expect(circles).toHaveLength(2);
        const east = hexToPixel(5, 4, HEX_SIZE);
        expect(circles[0].getAttribute('cx')).toBe(String(east.x));
        expect(circles[0].getAttribute('cy')).toBe(String(east.y));
        const texts = [...layer.querySelectorAll('text')].map(t => t.textContent);
        expect(texts).toEqual(['1.25', '3']);
    });

    it('faces an over-budget step red and an affordable step gold', () => {
        const { container } = render(<HexStepCostBadges {...makeProps()} />);
        const circles = container.querySelectorAll('circle');
        expect(circles[0].getAttribute('stroke')).toBe('#FFD700'); // affordable
        expect(circles[1].getAttribute('stroke')).toBe('#E05555'); // exceeds
    });

    it('is pure chrome — the whole layer refuses pointer events', () => {
        const { container } = render(<HexStepCostBadges {...makeProps()} />);
        expect(container.querySelector('.hex-step-cost-badges').getAttribute('pointer-events')).toBe('none');
    });

    it('reads a non-finite cost as an honest question mark, never a fabricated number', () => {
        const { container } = render(<HexStepCostBadges {...makeProps({
            entries: [{ hex: { col: 5, row: 4 }, cost: NaN, exceeds: false }],
        })} />);
        expect(container.querySelector('text').textContent).toBe('?');
    });
});
