// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// TravelRouteCard (travel-route-choices plan §3): the picker-option face and
// the committed read-only face — stable testids (travel-route-option-<id> /
// travel-route-card / travel-knowledge-hook-<ability>), danger stars on the
// 1–5 scale, picker-only stats (hexes + estimated hours), the GM-gated roll
// button, and the three hook faces (locked / revealed / failed). Card-click
// commits; nested controls keep their own action.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelRouteCard from './TravelRouteCard.jsx';

const HOOK_LOCKED = { id: 'k1', ability: 'History', dc: 13, revelation: 'Smuggler road lore.', roll: null, success: null };
const HOOK_REVEALED = { ...HOOK_LOCKED, roll: 16, success: true, effectHint: 'The party knows the land.' };
const HOOK_FAILED = { ...HOOK_LOCKED, roll: 4, success: false };

const makeRoute = (overrides = {}) => ({
    id: 'direct',
    kind: 'direct',
    name: 'Bleak Expanse',
    archetype: { id: 'environmental', label: 'Environmental Hazard', description: 'Raw country.' },
    danger: 4,
    hexes: [
        { col: 1, row: 4 }, { col: 2, row: 4 }, { col: 3, row: 4 },
        { col: 4, row: 4 }, { col: 5, row: 4 },
    ],
    estHours: 13.5,
    knowledge: [HOOK_LOCKED],
    journeyChallenge: null,
    ...overrides,
});

describe('TravelRouteCard — picker face', () => {
    it('renders the option testid, name, danger stars, stats, archetype, and commit button', () => {
        const onCommit = vi.fn();
        render(
            <TravelRouteCard route={makeRoute()} colorIndex={0} mode="picker" isLocalhost onCommit={onCommit} />,
        );
        expect(screen.getByTestId('travel-route-option-direct')).toBeInTheDocument();
        expect(screen.getByText('Bleak Expanse')).toBeInTheDocument();
        // 4 of 5 stars filled.
        const stars = document.querySelectorAll('.travel-route-stars .fa-star');
        expect(stars).toHaveLength(5);
        expect(document.querySelectorAll('.travel-route-star-empty')).toHaveLength(1);
        expect(screen.getByTitle('Danger 4 of 5')).toBeInTheDocument();
        // Stats: 4 walked hexes (5 hexes − start) + the 13h 30m estimate.
        expect(document.querySelector('.travel-route-stats')).toHaveTextContent('4 hexes');
        expect(document.querySelector('.travel-route-stats')).toHaveTextContent('~13h 30m');
        expect(document.querySelector('.travel-route-archetype-label')).toHaveTextContent('Environmental Hazard');
        expect(screen.getByRole('button', { name: /Take this route/i })).toBeInTheDocument();
        // Swatch mirrors the candidate hue index.
        expect(document.querySelector('.travel-route-swatch')).toHaveAttribute('data-color', '0');
    });

    it('card click commits; the explicit button commits; nested controls do NOT bubble a commit', () => {
        const onCommit = vi.fn();
        const onRoll = vi.fn();
        render(
            <TravelRouteCard
                route={makeRoute()} colorIndex={1} mode="picker" isLocalhost
                onCommit={onCommit} onRollKnowledge={onRoll}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: /Roll/i }));
        expect(onRoll).toHaveBeenCalledWith(0);
        expect(onCommit).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('travel-route-option-direct'));
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ id: 'direct' }));

        fireEvent.click(screen.getByRole('button', { name: /Take this route/i }));
        expect(onCommit).toHaveBeenCalledTimes(2);
    });

    it('GM sees the roll button; a visitor sees the locked face (no commit affordance at all)', () => {
        const { rerender } = render(
            <TravelRouteCard route={makeRoute()} colorIndex={0} mode="picker" isLocalhost={false} />,
        );
        expect(screen.getByTestId('travel-knowledge-hook-History')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Roll/i })).not.toBeInTheDocument();
        expect(screen.getByText('Not rolled')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Take this route/i })).not.toBeInTheDocument();

        rerender(
            <TravelRouteCard route={makeRoute()} colorIndex={0} mode="picker" isLocalhost onRollKnowledge={vi.fn()} />,
        );
        expect(screen.getByRole('button', { name: /Roll/i })).toBeInTheDocument();
    });
});

describe('TravelRouteCard — committed face', () => {
    it('renders the read-only card: testid, identity, stars, archetype, hooks — no commit, no stats', () => {
        const route = makeRoute({
            id: 'wary',
            name: 'Open Verge',
            // The committed shape carries no hexes/estHours (travel-path owns
            // the walking numbers) — the stats row must not render.
            hexes: undefined,
            estHours: undefined,
            knowledge: [HOOK_REVEALED],
        });
        delete route.hexes;
        delete route.estHours;
        render(<TravelRouteCard route={route} mode="committed" isLocalhost onRollKnowledge={vi.fn()} />);
        expect(screen.getByTestId('travel-route-card')).toBeInTheDocument();
        expect(screen.queryByTestId('travel-route-option-wary')).not.toBeInTheDocument();
        expect(screen.getByText('Open Verge')).toBeInTheDocument();
        expect(document.querySelector('.travel-route-stats')).toBeNull();
        expect(screen.queryByRole('button', { name: /Take this route/i })).not.toBeInTheDocument();
        // Revealed hook: the revelation + the effect hint, no roll button.
        expect(screen.getByTestId('travel-knowledge-hook-History')).toHaveTextContent('Smuggler road lore.');
        expect(screen.getByTestId('travel-knowledge-hook-History')).toHaveTextContent('The party knows the land.');
        expect(screen.queryByRole('button', { name: /Roll/i })).not.toBeInTheDocument();
        // No swatch on the committed face (the picker legend belongs to candidates).
        expect(document.querySelector('.travel-route-swatch')).toBeNull();
    });

    it('a failed roll reads honestly (nothing surfaces)', () => {
        render(
            <TravelRouteCard
                route={makeRoute({ hexes: undefined, knowledge: [HOOK_FAILED] })}
                mode="committed" isLocalhost onRollKnowledge={vi.fn()}
            />,
        );
        expect(screen.getByTestId('travel-knowledge-hook-History')).toHaveTextContent('Rolled 4 vs DC 13 — nothing surfaces.');
    });

    it('an unrolled committed hook offers the GM the roll (post-commit lane)', () => {
        const onRoll = vi.fn();
        render(
            <TravelRouteCard
                route={makeRoute({ hexes: undefined, knowledge: [HOOK_LOCKED] })}
                mode="committed" isLocalhost onRollKnowledge={onRoll}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: /Roll/i }));
        expect(onRoll).toHaveBeenCalledWith(0);
    });

    it('renders nothing for a missing route', () => {
        const { container } = render(<TravelRouteCard route={null} mode="committed" />);
        expect(container).toBeEmptyDOMElement();
    });
});