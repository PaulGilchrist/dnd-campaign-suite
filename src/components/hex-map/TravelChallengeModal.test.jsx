// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Scope: TravelChallengeModal's OWN internals (content, tally, approach rows,
// roll gating + the once-per-character face, attempt history, roller identity,
// GM adjudicate row, outcome banner, testids). Whether HexMap MOUNTS the modal
// and what Roll/Resolve do to the lanes is owned by the HexMap wiring test.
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

    it('offers a roster pick when the device character is not in the roster', () => {
        renderModal(baseChallenge, { localCharacterName: 'Nobody' });
        const select = screen.getByLabelText('Choose your character');
        expect(select).toBeInTheDocument();
        // Picking a character re-renders the roller identity.
        fireEvent.change(select, { target: { value: 'Bryn' } });
        expect(screen.getByText(/Rolling as/)).toBeInTheDocument();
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

    it('renders the attempt history (character, math, result, outcome text)', () => {
        const tried = {
            ...baseChallenge,
            attempts: [{ character: 'Thorn', approachIndex: 0, roll: 12, modifier: 3, total: 15, success: true, ability: 'Strength', dc: 13 }],
        };
        renderModal(tried);
        const row = screen.getByTestId('travel-challenge-approach-0');
        expect(row).toHaveTextContent('Thorn');
        expect(row).toHaveTextContent('12 + 3 = 15');
        expect(row).toHaveTextContent('success (DC 13)');
        expect(row).toHaveTextContent('The axle pops loose.');
    });

    it('renders a negative modifier with the minus sign', () => {
        const tried = {
            ...baseChallenge,
            attempts: [{ character: 'Thorn', approachIndex: 0, roll: 5, modifier: -1, total: 4, success: false, ability: 'Strength', dc: 13 }],
        };
        renderModal(tried);
        expect(screen.getByTestId('travel-challenge-approach-0')).toHaveTextContent('5 - 1 = 4');
    });

    it('the GM adjudicate row renders three outcome buttons only for localhost', () => {
        const { unmount } = renderModal(baseChallenge);
        expect(screen.queryByTestId('travel-challenge-resolve-success')).not.toBeInTheDocument();
        unmount();
        renderModal(baseChallenge, { isLocalhost: true });
        expect(screen.getByTestId('travel-challenge-resolve-success')).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-partial')).toBeInTheDocument();
        expect(screen.getByTestId('travel-challenge-resolve-fail')).toBeInTheDocument();
        expect(screen.getByText('Adjudicate:')).toBeInTheDocument();
    });

    it('clicking an adjudicate button dispatches onResolve with the outcome', () => {
        renderModal(baseChallenge, { isLocalhost: true });
        fireEvent.click(screen.getByTestId('travel-challenge-resolve-fail'));
        expect(onResolve).toHaveBeenCalledWith('fail');
        expect(onResolve).toHaveBeenCalledTimes(1);
    });

    it('a determined outcome shows the banner + highlights the ready button', () => {
        const determined = {
            ...baseChallenge,
            successes: 2,
            outcome: 'success',
        };
        renderModal(determined, { isLocalhost: true });
        expect(screen.getByText(/Outcome determined: Success/)).toBeInTheDocument();
        const ready = screen.getByTestId('travel-challenge-resolve-success');
        expect(ready).toHaveClass('ready');
        expect(ready).toHaveAttribute('title', expect.stringContaining('confirm'));
        // Rolls are locked once the outcome is determined.
        expect(screen.getByTestId('travel-challenge-roll-0')).toBeDisabled();
        expect(screen.getByTestId('travel-challenge-roll-0')).toHaveAttribute('title', 'The outcome is already determined.');
    });

    it('a visitor sees the determined-outcome waiting line, not the adjudicate row', () => {
        renderModal({ ...baseChallenge, outcome: 'fail', failures: 2 });
        expect(screen.getByText(/Outcome determined: Failure/)).toBeInTheDocument();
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
