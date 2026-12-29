// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:36:08
// TravelPanel × journey route choices (travel-route-choices plan §3): the
// panel-level WIRING the card/component files cannot see — the GM-only picker
// section (travel-route-picker + one card per candidate, each paired with its
// own candidate), the committed route card on every origin (read-only for
// visitors), the commit dispatch, and BOTH knowledge-roll dispatch signatures
// (candidate-id + index pre-commit / bare index post-commit). The Events-row
// route attribution lives here (TravelPanel.effective-event-chance.test.jsx
// names this file its owner): the archetype's chance bias rides
// eventChanceBreakdown exactly like the terrain/weather mods. Card-internal
// faces (testids, stars, hook faces, roll-button gating) are owned by
// TravelRouteCard.test.jsx; the no-route base event readout is owned by
// TravelPanel.test.jsx ("active event-frequency readout").
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const makeProps = (overrides = {}) => ({
    travelPace: 'normal',
    accruedCost: 0,
    dailyBudget: 4,
    dayExhausted: false,
    lastMessage: null,
    isTravelActive: true,
    pendingEvent: null,
    terrain: { '0,0': 'plains' },
    currentPosition: { col: 0, row: 0 },
    eventFrequency: 'normal',
    showOwnHexHint: false,
    onChangePace: vi.fn(),
    onCancel: vi.fn(),
    onForceCamp: vi.fn(),
    onForcedMarch: vi.fn(),
    weather: null,
    onReRollWeather: vi.fn(),
    onSetEventFrequency: vi.fn(),
    horseback: false,
    onSetHorseback: vi.fn(),
    boat: false,
    onSetBoat: vi.fn(),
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

    it('the GM sees one card per candidate inside the picker, each paired with its own route', () => {
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            routeCandidates: [makeCandidate('direct', 'Bleak Expanse'), makeCandidate('wary', 'Open Verge')],
        })} />);
        const picker = screen.getByTestId('travel-route-picker');
        // The picker's own guidance copy (owner ruling R1: committing a road
        // guides the march — the party still STEPS hex by hex).
        expect(picker).toHaveTextContent('Pick a road — each is a different journey. Commit one to guide the march; the party still steps hex by hex.');
        const direct = screen.getByTestId('travel-route-option-direct');
        const wary = screen.getByTestId('travel-route-option-wary');
        expect(picker).toContainElement(direct);
        expect(picker).toContainElement(wary);
        expect(direct).toHaveTextContent('Bleak Expanse');
        expect(wary).toHaveTextContent('Open Verge');
    });

    it('a visitor NEVER sees the picker (candidates are GM-local by construction)', () => {
        render(<TravelPanel {...makeProps({
            isLocalhost: false,
            routeCandidates: [makeCandidate('direct', 'Bleak Expanse'), makeCandidate('wary', 'Open Verge')],
        })} />);
        expect(screen.queryByTestId('travel-route-picker')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-route-option-direct')).not.toBeInTheDocument();
    });

    it('each picker card dispatches its OWN candidate route up the lane', () => {
        const onCommitRoute = vi.fn();
        const direct = makeCandidate('direct', 'Bleak Expanse');
        const wary = makeCandidate('wary', 'Open Verge');
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            routeCandidates: [direct, wary],
            onCommitRoute,
        })} />);
        // BOTH commit buttons, not just the first: a wiring bug that maps every
        // card to the same candidate passes a single-click assertion.
        const commitButtons = screen.getAllByRole('button', { name: /Take this route/i });
        fireEvent.click(commitButtons[0]);
        fireEvent.click(commitButtons[1]);
        expect(onCommitRoute).toHaveBeenNthCalledWith(1, direct);
        expect(onCommitRoute).toHaveBeenNthCalledWith(2, wary);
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
    it('renders the read-only card for the GM; its post-commit roll dispatches the BARE hook index', () => {
        const onRoll = vi.fn();
        render(<TravelPanel {...makeProps({
            isLocalhost: true,
            travelRoute: makeCommitted(),
            onRollCommittedKnowledge: onRoll,
        })} />);
        // The committed card renders for the GM (testid + identity are the
        // card's own face, owned by TravelRouteCard.test.jsx); the panel's job
        // is the travelRoute→card wiring and the post-commit roll lane.
        expect(screen.getByTestId('travel-route-card')).toBeInTheDocument();
        // Post-commit signature is the BARE index (no candidate id) — contrast
        // with the pre-commit lane's (id, index) above.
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
        // R6: the base leg is the pressure die (quiet 0 normal = 1-in-6 ≈ 16.7%)
        // + plains 0 + infiltration +3 → 20% with the route named.
        expect(eventsDesc()).toContain('20% chance per hex');
        expect(eventsDesc()).toContain('+3 enemy territory');
    });
});