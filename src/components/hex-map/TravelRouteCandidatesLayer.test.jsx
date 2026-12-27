// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:45:52
// TravelRouteCandidatesLayer (travel-route-choices plan §3): the pre-commit
// candidate lines — one dashed polyline + name label + wide invisible
// hit-stroke per candidate, click-to-commit with propagation stopped (a line
// click never doubles as a destination click underneath), and the POILayer
// inverse-zoom label law (constant on-screen size at any zoom).
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelRouteCandidatesLayer from './TravelRouteCandidatesLayer.jsx';
import { ROUTE_CANDIDATE_COLORS } from '../../services/maps/travelRouteService.js';

const makeCandidate = (id, name, hexes) => ({
    id, kind: id, name, danger: 2,
    archetype: { id: 'wilderness', label: 'Wilderness', description: 'open' },
    hexes, estHours: 10, knowledge: [], journeyChallenge: null,
});

const HEXES_A = [{ col: 1, row: 4 }, { col: 2, row: 4 }, { col: 3, row: 4 }];
const HEXES_B = [{ col: 1, row: 4 }, { col: 2, row: 3 }, { col: 3, row: 3 }];

describe('TravelRouteCandidatesLayer', () => {
    it('renders nothing without candidates', () => {
        const { container } = render(<TravelRouteCandidatesLayer candidates={[]} zoom={1} onCommit={vi.fn()} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('renders one labeled, hue-distinct line group per candidate', () => {
        const { container } = render(
            <TravelRouteCandidatesLayer
                candidates={[
                    makeCandidate('direct', 'Bleak Expanse', HEXES_A),
                    makeCandidate('wary', 'Open Verge', HEXES_B),
                ]}
                zoom={1}
                onCommit={vi.fn()}
            />,
        );
        const lines = container.querySelectorAll('[data-testid^="travel-route-line-"]');
        expect(lines).toHaveLength(2);
        expect(lines[0]).toHaveAttribute('data-testid', 'travel-route-line-direct');
        expect(lines[1]).toHaveAttribute('data-testid', 'travel-route-line-wary');
        // Visible stroke + wide hit stroke per candidate.
        expect(lines[0].querySelectorAll('polyline')).toHaveLength(2);
        // The name rides the label.
        expect(lines[0].querySelector('text')).toHaveTextContent('Bleak Expanse');
        expect(lines[1].querySelector('text')).toHaveTextContent('Open Verge');
        // The visible stroke is dashed and takes its hue from the shared
        // palette — each candidate its OWN slot, so no two lines share a
        // color (distinct from the gold committed path).
        const visibleStroke = line => [...line.querySelectorAll('polyline')]
            .find(p => p.getAttribute('stroke') !== 'transparent');
        expect(visibleStroke(lines[0])).toHaveAttribute('stroke', ROUTE_CANDIDATE_COLORS[0]);
        expect(visibleStroke(lines[1])).toHaveAttribute('stroke', ROUTE_CANDIDATE_COLORS[1]);
        expect(visibleStroke(lines[0]).getAttribute('stroke'))
            .not.toBe(visibleStroke(lines[1]).getAttribute('stroke'));
        expect(visibleStroke(lines[0])).toHaveAttribute('stroke-dasharray');
    });

    it('clicking the hit-stroke commits that candidate and stops propagation (no destination-click underneath)', () => {
        const onCommit = vi.fn();
        const onParentClick = vi.fn();
        const candidate = makeCandidate('alternative', 'Sunken Underpass', HEXES_B);
        const { container } = render(
            // The parent stands in for the SVG's own onClick (the destination
            // lane): a line click must NEVER reach it.
            <div onClick={onParentClick}>
                <TravelRouteCandidatesLayer candidates={[candidate]} zoom={1} onCommit={onCommit} />
            </div>,
        );
        const hit = container.querySelector('.travel-route-candidate-hit');
        fireEvent.click(hit);
        expect(onCommit).toHaveBeenCalledWith(candidate);
        expect(onParentClick).not.toHaveBeenCalled();
    });

    it('the label and strokes fall back to fixed unit sizes when the CTM is unmeasurable (jsdom)', () => {
        // jsdom has no getScreenCTM — the layer's measured-scale lane keeps
        // its fallback faces (label 12 units, line 3, hit 16) instead of
        // crashing; the live-browser constant-on-screen law is verified by
        // the Playwright ride (tests/e2e/screenshots/travel-route-choices-2026-12).
        const { container } = render(
            <TravelRouteCandidatesLayer candidates={[makeCandidate('direct', 'Bleak Expanse', HEXES_A)]} zoom={0.5} onCommit={vi.fn()} />,
        );
        const text = container.querySelector('text');
        expect(text).toHaveAttribute('font-size', '12');
        const polylines = container.querySelectorAll('polyline');
        expect(polylines[0]).toHaveAttribute('stroke-width', '3');
        expect(polylines[1]).toHaveAttribute('stroke-width', '16');
    });
});