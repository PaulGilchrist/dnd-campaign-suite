// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:23:37
// Scope: TravelChallengeModal's OWN internals (content, tally, approach rows,
// roll gating + the once-per-character face, attempt history, roller identity,
// GM adjudicate row, outcome banner + effects preview, testids). Whether
// HexMap MOUNTS the modal and what Roll/Resolve do to the lanes is owned by
// the HexMap wiring test (HexMap.travel-challenge.test.jsx).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TravelChallengeModal from './TravelChallengeModal.jsx';

const baseChallenge = {
    type: 'challenge',
    id: 'plains-puzzle-wagon',
    title: 'The Broken Wagon',
    description: 'A merchant\'s ox-wagon has snapped its axle across the trail.',
    kind: 'puzzle',
    terrain: 'plains',
    source: 'wander',
    approaches: [
        { label: 'Lever the axle free', ability: 'Strength', dc: 13, successText: 'The axle pops loose.', failureText: 'The lever slips.' },
        { label: 'Read the load\'s balance', ability: 'Intelligence', dc: 12, successText: 'You spot the counterweight.', failureText: 'The load fights you.' },
    ],
    successesNeeded: 2,
    failuresAllowed: 2,
    successes: 0,
    failures: 0,
    attempts: [],
    outcome: null,
    grantedSuccess: false,
    onSuccess: { effects: [] },
    onPartial: { effects: [{ kind: 'timeLoss', cost: 1 }] },
    onFail: { effects: [{ kind: 'hp', mode: 'damage', amount: 4 }] },
};

const ROSTER = [{ name: 'Thorn' }, { name: 'Bryn' }];

describe('TravelChallengeModal', () => {
    let onRoll, onResolve;

    beforeEach(() => {
        onRoll = vi.fn();
        onResolve = vi.fn();
    });

    const renderModal = (challenge, props = {}) =>
        render(
            <TravelChallengeModal
                challenge={challenge}
                characters={ROSTER}
                localCharacterName="Thorn"
                isLocalhost={false}
                onRoll={onRoll}
                onResolve={onResolve}
                {...props}
            />
        );

    it('renders nothing when there is no challenge', () => {
        const { container } = renderModal(null);
        expect(container.firstChild).toBeNull();
    });

    it('renders the title, description, kind label, and terrain', () => {
        renderModal(baseChallenge);
        expect(screen.getByTestId('travel-challenge-modal')).toBeInTheDocument();
        expect(screen.getByText('The Broken Wagon')).toBeInTheDocument();
        expect(screen.getByText(/snapped its axle/)).toBeInTheDocument();
        expect(screen.getByText('Puzzle')).toBeInTheDocument();
        expect(screen.getByText('Terrain: plains')).toBeInTheDocument();
    });

    it('marks a journey set-piece source', () => {
        renderModal({ ...baseChallenge, source: 'journey' });
        expect(screen.getByText(/Journey set-piece/)).toBeInTheDocument();
    });

    it('renders the tally with the success/failure lines + counts (travel-challenge-tally)', () => {
        renderModal({ ...baseChallenge, successes: 1, failures: 1 });
        const tally = screen.getByTestId('travel-challenge-tally');
        expect(tally).toHaveTextContent('Successes');
        expect(tally).toHaveTextContent('Failures');
        expect(tally).toHaveTextContent('1 / 2');
    });

    it('renders one approach row per approach with label + ability + DC', () => {
        renderModal(baseChallenge);
        expect(screen.getByTestId('travel-challenge-approach-0')).toHaveTextContent('Lever the axle free');
        expect(screen.getByTestId('travel-challenge-approach-0')).toHaveTextContent('Strength · DC 13');
        expect(screen.getByTestId('travel-challenge-approach-1')).toHaveTextContent("Read the load's balance");
        expect(screen.getByTestId('travel-challenge-approach-1')).toHaveTextContent('Intelligence · DC 12');
    });

    it('the roll button dispatches onRoll with the index + this device\'s roller', () => {
        renderModal(baseChallenge);
        fireEvent.click(screen.getByTestId('travel-challenge-roll-0'));
        expect(onRoll).toHaveBeenCalledWith(0, 'Thorn');
        expect(onRoll).toHaveBeenCalledTimes(1);
    });

    it('shows "Rolling as <name>" when the device character is in the roster', () => {
        renderModal(baseChallenge);
        expect(screen.getByText(/Rolling as/)).toBeInTheDocument();
        expect(screen.getByText('Thorn')).toBeInTheDocument();
    });

    it('offers a roster pick when the device character is not in the roster — rolls stay gated until a pick is made', () => {
        renderModal(baseChallenge, { localCharacterName: 'Nobody' });
        // Until a character is picked, no roll may fire as an undefined roller.
        const roll0 = screen.getByTestId('travel-challenge-roll-0');
        expect(roll0).toBeDisabled();
        expect(roll0).toHaveAttribute('title', 'Choose your character first.');
        // Picking a character re-renders the roller identity and opens the rolls.
        const select = screen.getByLabelText('Choose your character');
        fireEvent.change(select, { target: { value: 'Bryn' } });
        expect(screen.getByText(/Rolling as/)).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-roll-0')).toBeEnabled();
        fireEvent.click(screen.getByTestId('travel-challenge-roll-1'));
        expect(onRoll).toHaveBeenCalledWith(1, 'Bryn');
    });

    it('the roll button is disabled (with the reason) once this roller already tried the approach', () => {
        const tried = {
            ...baseChallenge,
            attempts: [{ character: 'Thorn', approachIndex: 0, roll: 9, modifier: 3, total: 12, success: false, ability: 'Strength', dc: 13 }],
        };
        renderModal(tried);
        const roll0 = screen.getByTestId('travel-challenge-roll-0');
        expect(roll0).toBeDisabled();
        expect(roll0).toHaveAttribute('title', 'Thorn has already tried this approach.');
        // The OTHER approach stays open for this roller.
        expect(screen.getByTestId('travel-challenge-roll-1')).toBeEnabled();
    });

    it('renders the attempt history with roll math (plus or minus), result, and outcome text', () => {
        const tried = {
            ...baseChallenge,
            attempts: [
                { character: 'Thorn', approachIndex: 0, roll: 12, modifier: 3, total: 15, success: true, ability: 'Strength', dc: 13 },
                { character: 'Bryn', approachIndex: 0, roll: 5, modifier: -1, total: 4, success: false, ability: 'Strength', dc: 13 },
            ],
        };
        renderModal(tried);
        const row = screen.getByTestId('travel-challenge-approach-0');
        // Positive modifier: "roll + modifier = total", success line + success text.
        expect(row).toHaveTextContent('Thorn');
        expect(row).toHaveTextContent('12 + 3 = 15');
        expect(row).toHaveTextContent('success (DC 13)');
        expect(row).toHaveTextContent('The axle pops loose.');
        // Negative modifier renders with a minus sign (never "+ -1"), failure line + failure text.
        expect(row).toHaveTextContent('Bryn');
        expect(row).toHaveTextContent('5 - 1 = 4');
        expect(row).toHaveTextContent('failure (DC 13)');
        expect(row).toHaveTextContent('The lever slips.');
    });

    it('the adjudicate row is GM-only, offers the three outcomes, and dispatches the chosen one', () => {
        const { unmount } = renderModal(baseChallenge);
        expect(screen.queryByTestId('travel-challenge-resolve-success')).not.toBeInTheDocument();
        unmount();
        renderModal(baseChallenge, { isLocalhost: true });
        expect(screen.getByTestId('travel-challenge-resolve-success')).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-partial')).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-fail')).toBeInTheDocument();
        expect(screen.getByText('Adjudicate:')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('travel-challenge-resolve-fail'));
        expect(onResolve).toHaveBeenCalledWith('fail');
        expect(onResolve).toHaveBeenCalledTimes(1);
    });

    it('a determined success shows the banner + effects preview, highlights the ready button, and locks the rolls', () => {
        const determined = {
            ...baseChallenge,
            successes: 2,
            outcome: 'success',
        };
        renderModal(determined, { isLocalhost: true });
        expect(screen.getByText(/Outcome determined: Success/)).toBeInTheDocument();
        // The banner previews the SUCCESS leg's effects (empty here → "no cost").
        expect(screen.getByText('no cost')).toBeInTheDocument();
        const ready = screen.getByTestId('travel-challenge-resolve-success');
        expect(ready).toHaveClass('ready');
        expect(ready).toHaveAttribute('title', expect.stringContaining('confirm'));
        // Rolls are locked once the outcome is determined.
        expect(screen.getByTestId('travel-challenge-roll-0')).toBeDisabled();
        expect(screen.getByTestId('travel-challenge-roll-0')).toHaveAttribute('title', 'The outcome is already determined.');
    });

    it('a partial outcome shows its own banner label, effects preview, and ready button', () => {
        renderModal({ ...baseChallenge, successes: 1, failures: 1, outcome: 'partial' }, { isLocalhost: true });
        expect(screen.getByText(/Outcome determined: Partial Success/)).toBeInTheDocument();
        // The banner previews the PARTIAL leg's effects (timeLoss 1).
        expect(screen.getByText('1 hex of travel lost')).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-partial')).toHaveClass('ready');
    });

    it('a visitor sees the determined-outcome waiting line + effects, not the adjudicate row', () => {
        renderModal({ ...baseChallenge, outcome: 'fail', failures: 2 });
        expect(screen.getByText(/Outcome determined: Failure/)).toBeInTheDocument();
        // The banner previews the FAIL leg's effects (4 hp damage).
        expect(screen.getByText('4 damage each')).toBeInTheDocument();
        expect(screen.getByText(/The GM will confirm/)).toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-resolve-success')).not.toBeInTheDocument();
    });

    it('the granted-success note renders when the promise hook fired', () => {
        renderModal({ ...baseChallenge, successes: 1, grantedSuccess: true });
        expect(screen.getByText(/knowledge of the land/)).toBeInTheDocument();
    });

    it('an empty roster tells the GM they can still adjudicate', () => {
        renderModal(baseChallenge, { characters: [], localCharacterName: null, isLocalhost: true });
        expect(screen.getByText(/No characters in the campaign/)).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-success')).toBeInTheDocument();
    });
});

// The camp night watch's GM force row (owner clarification 2027-01-02): the
// door lives ON the camp modal — the owed camp instance (source 'camp' +
// nightWatch true) carries it on the GM face; the armed beat replaces the
// button with a statement. Non-camp sources, visitors, and camps without the
// owed watch never render it.
describe('TravelChallengeModal — the camp night watch force row', () => {
    const campChallenge = {
        ...baseChallenge,
        id: 'wilderness-forage', title: 'Forage for the Party', kind: 'hazard',
        source: 'camp', nightWatch: true, nightForce: false,
    };

    const renderCampModal = (challenge, props = {}) =>
        render(
            <TravelChallengeModal
                challenge={challenge}
                characters={ROSTER}
                localCharacterName="Thorn"
                isLocalhost={false}
                onRoll={vi.fn()}
                onResolve={vi.fn()}
                {...props}
            />
        );

    it('rides the GM face of the owed camp instance; the press dispatches the arm', () => {
        const onForceCampEncounter = vi.fn();
        renderCampModal(campChallenge, { isLocalhost: true, onForceCampEncounter });
        expect(screen.getByTestId('travel-challenge-nightwatch')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('travel-challenge-force-night'));
        expect(onForceCampEncounter).toHaveBeenCalledTimes(1);
    });

    it('the armed face is a statement, not a button', () => {
        renderCampModal({ ...campChallenge, nightForce: true }, { isLocalhost: true, onForceCampEncounter: vi.fn() });
        expect(screen.getByTestId('travel-challenge-nightwatch-forced')).toBeInTheDocument();
        expect(screen.getByText(/has forced the night encounter/)).toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
    });

    it('never rides a visitor face', () => {
        renderCampModal(campChallenge, { isLocalhost: false, onForceCampEncounter: vi.fn() });
        expect(screen.queryByTestId('travel-challenge-nightwatch')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
    });

    it.each([
        ['a wander challenge', { ...baseChallenge, source: 'wander', nightWatch: true }],
        ['a journey set-piece', { ...baseChallenge, source: 'journey', nightWatch: true }],
        ['a camp without the owed watch', { ...campChallenge, nightWatch: false }],
    ])('never rides %s (the door is the camp beat\'s lever alone)', (_label, challenge) => {
        renderCampModal(challenge, { isLocalhost: true, onForceCampEncounter: vi.fn() });
        expect(screen.queryByTestId('travel-challenge-nightwatch')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
    });
});