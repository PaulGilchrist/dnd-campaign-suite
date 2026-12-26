// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// TravelPanel × journey route choices (travel-route-choices plan §3): the
// GM-only picker section (travel-route-picker + one card per candidate), the
// committed route card (every origin, read-only for visitors), the commit
// dispatch, both knowledge-roll dispatches (candidate-id + index pre-commit /
// bare index post-commit), and the Events-row route attribution (the
// archetype's chance bias rides eventChanceBreakdown exactly like the
// terrain/weather mods). Pre-feature faces stay byte-identical: no
// candidates + no committed route paints nothing new.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const PATH = [
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 2, row: 0 },
];

const makeProps = (overrides = {}) => ({
    travelPace: 'normal',
    path: PATH,
    pathIndex: 0,
    accruedCost: 0,
    dailyBudget: 4,
    dayExhausted: false,
    lastMessage: null,
    hexesRemaining: 2,
    isTravelActive: true,
    pendingEvent: null,
    terrain: { '0,0': 'plains', '1,0': 'plains', '2,0': 'plains' },
    eventFrequency: 'normal',
    showOwnHexHint: false,
    onChangePace: vi.fn(),
    onAdvance: vi.fn(),
    onCancel: vi.fn(),
    onForceCamp: vi.fn(),
    onForcedMarch: vi.fn(),
    weather: null,
    onReRollWeather: vi.fn(),
    onSetEventFrequency: vi.fn(),
    horseback: false,
    onToggleHorseback: vi.fn(),
    forcedMarchHours: 0,
    partyHasMaxExhaustion: false,
    ...overrides,
});

const makeCandidate = (id, name, overrides = {}) => ({
    id, kind: id, name,
    archetype: { id: 'environmental', label: 'Environmental Hazard', description: 'Raw country.', eventChanceBias: 0.02, eventWeights: { hazard: 2 } },
    danger: 3,
    hexes: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }, { col: 3, row: 0 }],
    estHours: 9,
    knowledge: [{ id: 'k1', ability: 'History', dc: 13, revelation: 'Lore.', roll: null, success: null }],
    journeyChallenge: null,
    ...overrides,
});

const makeCommitted = (overrides = {}) => ({
    id: 'direct',
    name: 'Bleak Expanse',
    archetype: { id: 'environmental', label: 'Environmental Hazard', description: 'Raw country.', eventChanceBias: 0.03, eventWeights: { hazard: 2 } },
    danger: 4,
    knowledge: [{ id: 'k1', ability: 'History', dc: 13, revelation: 'Lore.', roll: null, success: null }],
    journeyChallenge: null,
    ...overrides,
});

describe('TravelPanel — route picker (GM only)', () => {
    it('renders nothing route-related without candidates or a committed route (pre-feature face)', () => {
        render(<TravelPanel {...makeProps()} />);
        expect(screen.queryByTestId('travel-route-picker')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-route-card')).not.toBeInTheDocument();
    });

    it('the GM sees one card per candidate with the picker testid', () => {
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            routeCandidates: [makeCandidate('direct', 'Bleak Expanse'), makeCandidate('wary', 'Open Verge')],
        })} />);
        expect(screen.getByTestId('travel-route-picker')).toBeInTheDocument();
        expect(screen.getByTestId('travel-route-option-direct')).toBeInTheDocument();
        expect(screen.getByTestId('travel-route-option-wary')).toBeInTheDocument();
        expect(screen.getByText('Bleak Expanse')).toBeInTheDocument();
        expect(screen.getByText('Open Verge')).toBeInTheDocument();
    });

    it('a visitor NEVER sees the picker (candidates are GM-local by construction)', () => {
        render(<TravelPanel {...makeProps({
            isLocalhost: false,
            routeCandidates: [makeCandidate('direct', 'Bleak Expanse'), makeCandidate('wary', 'Open Verge')],
        })} />);
        expect(screen.queryByTestId('travel-route-picker')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-route-option-direct')).not.toBeInTheDocument();
    });

    it('committing dispatches the candidate route up the lane', () => {
        const onCommitRoute = vi.fn();
        const candidate = makeCandidate('direct', 'Bleak Expanse');
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            routeCandidates: [candidate, makeCandidate('wary', 'Open Verge')],
            onCommitRoute,
        })} />);
        fireEvent.click(screen.getAllByRole('button', { name: /Take this route/i })[0]);
        expect(onCommitRoute).toHaveBeenCalledWith(candidate);
    });

    it('a pre-commit knowledge roll dispatches the candidate id + hook index', () => {
        const onRoll = vi.fn();
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            routeCandidates: [makeCandidate('wary', 'Open Verge')],
            onRollCandidateKnowledge: onRoll,
        })} />);
        fireEvent.click(screen.getByRole('button', { name: /Roll/i }));
        expect(onRoll).toHaveBeenCalledWith('wary', 0);
    });
});

describe('TravelPanel — committed route card (every origin)', () => {
    it('renders the read-only card for the GM with the post-commit roll lane', () => {
        const onRoll = vi.fn();
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            travelRoute: makeCommitted(),
            onRollCommittedKnowledge: onRoll,
        })} />);
        expect(screen.getByTestId('travel-route-card')).toBeInTheDocument();
        expect(screen.getByText('Bleak Expanse')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Roll/i }));
        expect(onRoll).toHaveBeenCalledWith(0);
    });

    it('a visitor sees the card but no roll button (read-only law)', () => {
        render(<TravelPanel {...makeProps({
            isLocalhost: false,
            travelRoute: makeCommitted(),
            onRollCommittedKnowledge: vi.fn(),
        })} />);
        expect(screen.getByTestId('travel-route-card')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Roll/i })).not.toBeInTheDocument();
        expect(screen.getByText('Not rolled')).toBeInTheDocument();
    });
});

describe('TravelPanel — Events-row route attribution', () => {
    const eventsDesc = () => document.querySelector('.travel-frequency-desc').textContent;

    it('attributes the committed archetype\'s chance bias like the terrain/weather mods', () => {
        render(<TravelPanel {...makeProps({
            travelRoute: makeCommitted({
                archetype: { id: 'infiltration', label: 'Enemy Territory', description: 'watched', eventChanceBias: 0.03, eventWeights: {} },
            }),
        })} />);
        // Normal 12% + plains 0 + infiltration +3 → 15% with the route named.
        expect(eventsDesc()).toContain('15% chance per hex');
        expect(eventsDesc()).toContain('+3 enemy territory');
    });

    it('no committed route → the readout is byte-identical to the pre-feature face', () => {
        render(<TravelPanel {...makeProps()} />);
        expect(eventsDesc()).toBe('12% chance per hex');
    });
});