// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Scope: the dialog's OWN internals (content, type mapping, encounter block,
// re-roll budget copy, hint gating, prop wiring). Whether HexMap MOUNTS the
// dialog and what Accept/Skip/Re-roll do to the engine is owned by
// HexMap.test.jsx / HexMap.additional.test.jsx (they mock this component).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EventDialog from './EventDialog.jsx';

const baseEvent = {
    type: 'combat',
    title: 'Goblin Ambush',
    description: 'A group of goblins ambushes the party.',
    terrain: 'Forest',
};

const eventWithEncounter = {
    ...baseEvent,
    encounter: {
        difficultyLabel: 'Hard',
        totalXP: 400,
        monsters: [
            { qty: 3, name: 'Goblin' },
            { qty: 1, name: 'Goblin Boss' },
        ],
    },
};

describe('EventDialog', () => {
    let onAccept, onSkip, onReroll;

    beforeEach(() => {
        onAccept = vi.fn();
        onSkip = vi.fn();
        onReroll = vi.fn();
    });

    const renderDialog = (event, rerollsRemaining = 2, props = {}) =>
        render(
            <EventDialog
                event={event}
                rerollsRemaining={rerollsRemaining}
                onAccept={onAccept}
                onSkip={onSkip}
                onReroll={onReroll}
                {...props}
            />
        );

    it('renders nothing when there is no event', () => {
        const { container } = renderDialog(null, 0);
        expect(container.firstChild).toBeNull();
    });

    it('renders the event title, description, and terrain', () => {
        renderDialog(baseEvent);
        expect(screen.getByText('Goblin Ambush')).toBeInTheDocument();
        expect(screen.getByText('A group of goblins ambushes the party.')).toBeInTheDocument();
        expect(screen.getByText('Terrain: Forest')).toBeInTheDocument();
    });

    it.each`
        buttonName    | expectedCall      | notCalled
        ${/accept/i}  | ${'onAccept'}     | ${['onSkip', 'onReroll']}
        ${/skip/i}    | ${'onSkip'}       | ${['onAccept', 'onReroll']}
        ${/re-roll/i} | ${'onReroll'}     | ${['onAccept', 'onSkip']}
    `('clicking $buttonName fires only $expectedCall', ({ buttonName, expectedCall, notCalled }) => {
        renderDialog(baseEvent);
        fireEvent.click(screen.getByRole('button', { name: buttonName }));
        const callMap = { onAccept: onAccept, onSkip: onSkip, onReroll: onReroll };
        expect(callMap[expectedCall]).toHaveBeenCalledTimes(1);
        notCalled.forEach(fnName => {
            expect(callMap[fnName]).not.toHaveBeenCalled();
        });
    });

    // Pins the EVENT_ICONS / EVENT_TYPE_NAMES tables: every legal type maps to
    // its display name + icon, unknown types fall back to "Event"/fa-circle.
    it.each`
        type               | typeName              | iconClass
        ${'combat'}        | ${'Combat Encounter'} | ${'fa-crosshairs'}
        ${'discovery'}     | ${'Discovery'}        | ${'fa-gem'}
        ${'hazard'}        | ${'Hazard'}           | ${'fa-triangle-exclamation'}
        ${'npc'}           | ${'NPC Encounter'}    | ${'fa-handshake'}
        ${'weatherChange'} | ${'Weather Change'}   | ${'fa-cloud-rain'}
        ${'navigation'}    | ${'Navigation'}       | ${'fa-compass'}
        ${'bogus'}         | ${'Event'}            | ${'fa-circle'}
    `('maps event type $type to "$typeName" with the $iconClass icon', ({ type, typeName, iconClass }) => {
        const { container } = renderDialog({ ...baseEvent, type });
        expect(screen.getByText(typeName)).toBeInTheDocument();
        expect(container.querySelector(`.${iconClass}`)).toBeInTheDocument();
    });

    it('renders encounter difficulty, XP, and exactly one list row per monster', () => {
        renderDialog(eventWithEncounter);
        expect(screen.getByText('Hard')).toBeInTheDocument();
        expect(screen.getByText('400 XP')).toBeInTheDocument();
        const rows = screen.getAllByRole('listitem');
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('3x');
        expect(rows[0]).toHaveTextContent('Goblin');
        expect(rows[1]).toHaveTextContent('1x');
        expect(rows[1]).toHaveTextContent('Goblin Boss');
    });

    // #790 regression: pendingEvent rides the persisted campaign runtime store
    // ('travel-pendingEvent'), and a combat event WITHOUT encounter.monsters is a
    // legal shape (HexMap's accept lane already guards it). The null arm pins the
    // optional-chained map: zero rows, render completes, no throw (populated
    // lists are pinned by the row test above).
    it('renders an empty monster list when encounter.monsters is null', () => {
        renderDialog({
            ...baseEvent,
            encounter: { difficultyLabel: 'Hard', totalXP: 400, monsters: null },
        });
        expect(screen.queryAllByRole('listitem')).toHaveLength(0);
        expect(screen.getByRole('button', { name: /accept/i })).toBeEnabled();
    });

    it('omits the encounter block entirely when the event has no encounter', () => {
        renderDialog(baseEvent);
        expect(screen.queryByText('Hard')).not.toBeInTheDocument();
        expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
        // Vacuity guard: the dialog itself rendered (an unconditional encounter
        // block would have thrown on baseEvent's missing .encounter).
        expect(screen.getByRole('button', { name: /accept/i })).toBeInTheDocument();
    });

    // Backlog 2026-10-25 (pm): the budget is per-day (reset by Camp, 3/day in
    // useTravelManagement) — the tooltip must say so, not just the raw count.
    it('keeps re-roll enabled with count and per-day tooltip while re-rolls remain', () => {
        renderDialog(baseEvent, 2);
        const reroll = screen.getByRole('button', { name: /re-roll/i });
        expect(reroll).not.toBeDisabled();
        expect(reroll).toHaveTextContent(/Re-roll\s*\(2\)/);
        expect(reroll).toHaveAttribute('title', 'Re-roll (2 left today; resets when you Camp)');
    });

    it('disables re-roll with no count and an explanatory per-day tooltip when none remain', () => {
        renderDialog(baseEvent, 0);
        const reroll = screen.getByRole('button', { name: /re-roll/i });
        expect(reroll).toBeDisabled();
        expect(reroll).toHaveTextContent(/^Re-roll$/);
        expect(reroll).toHaveAttribute('title', 'No re-rolls left today — Camp to start a new day');
    });

    // Backlog 2026-10-25 (eve): accepting an npc event is advisory-only (just
    // logs travel/event_accept), while combat/weatherChange accept lanes have
    // auto-effects — the hint is gated to npc. The negative arm (no leak onto
    // other types) is pinned by the consolidated hint-gating it.each below.
    it('shows the exact GM-adjudicates-off-map hint on npc events', () => {
        renderDialog({ ...baseEvent, type: 'npc' });
        expect(
            screen.getByText(
                'Accepting only records this encounter — the GM adjudicates it off-map. Nothing spawns automatically.'
            )
        ).toBeInTheDocument();
    });

    // Visitor combat-accept advisory (bug-visitor-travel-event-accept-half-
    // applies): network-origin tabs SEE the shared event and can Skip/Reroll,
    // but the Accept consequences are GM-only — the dialog says so up front
    // (HexMap's refusal itself is pinned in HexMap.visitor-event-accept.test.jsx).
    it('shows the GM-only Accept advisory on combat events for visitor tabs', () => {
        renderDialog(baseEvent);
        expect(screen.getByText(
            'Only the GM can Accept a combat encounter — the battle-map spawn and initiative start are GM-only. Skip and Re-roll are available to everyone at the table.'
        )).toBeInTheDocument();
        // The Accept button stays enabled — the handler refuses visibly, and a
        // disabled button would be the silent no-op the bug is about.
        expect(screen.getByRole('button', { name: /accept/i })).toBeEnabled();
    });

    // Both hint lanes are single-branch gates; these arms pin that neither leaks
    // onto an event outside its lane. The title check keeps each arm from
    // passing vacuously if the dialog fails to render.
    it.each`
        lane                | event                 | isLocalhost | absent
        ${'npc off-map'}    | ${{ type: 'combat' }} | ${true}     | ${/GM adjudicates/}
        ${'visitor GM tab'} | ${{}}                 | ${true}     | ${/Only the GM can Accept/}
        ${'visitor non-combat'} | ${{ type: 'discovery' }} | ${false} | ${/Only the GM can Accept/}
    `('does not show the $lane hint outside its lane', ({ event, isLocalhost, absent }) => {
        renderDialog({ ...baseEvent, ...event }, 2, { isLocalhost });
        expect(screen.getByText('Goblin Ambush')).toBeInTheDocument();
        expect(screen.queryByText(absent)).not.toBeInTheDocument();
    });

    // GM encounter tuning (owner request 2027-01-02): the roster steppers are
    // the GM's pre-accept quantity lever. Gate faces: GM combat ONLY (the same
    // GM law as the combat-accept consequence); every origin still SEES the
    // tuned roster because the shared travel-pendingEvent key carries it.
    describe('roster tuning steppers', () => {
        const tunableEvent = {
            ...baseEvent,
            encounter: {
                difficultyLabel: 'Hard',
                totalXP: 400,
                monsters: [
                    { qty: 3, name: 'Goblin' },
                    { qty: 1, name: 'Goblin Boss' },
                ],
            },
        };

        it('renders a +/- stepper per roster row on the GM combat face and wires the row index', () => {
            const onAdjustMonster = vi.fn();
            renderDialog(tunableEvent, 2, { isLocalhost: true, onAdjustMonster });
            const minus = screen.getAllByRole('button', { name: /remove one/i });
            const plus = screen.getAllByRole('button', { name: /add one/i });
            expect(minus).toHaveLength(2);
            expect(plus).toHaveLength(2);
            // Both plus buttons are enabled (both rows sit under the ceiling) —
            // each carries its OWN row index; minus[0] too (the Goblin Boss
            // minus is disabled at qty 1, pinned in the test below).
            fireEvent.click(plus[0]);
            expect(onAdjustMonster).toHaveBeenLastCalledWith(0, 1);
            fireEvent.click(plus[1]);
            expect(onAdjustMonster).toHaveBeenLastCalledWith(1, 1);
            fireEvent.click(minus[0]);
            expect(onAdjustMonster).toHaveBeenLastCalledWith(0, -1);
        });

        it('disables the minus at qty 1 and the plus at the stepper ceiling', () => {
            const first = renderDialog(tunableEvent, 2, { isLocalhost: true, onAdjustMonster: vi.fn() });
            // Row 2 (Goblin Boss) sits at qty 1 — its minus is inert.
            expect(screen.getByRole('button', { name: 'Remove one Goblin Boss' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Add one Goblin Boss' })).toBeEnabled();
            first.unmount();
            // A row AT the ceiling disables its plus (MAX_TUNED_QTY = 20).
            renderDialog({
                ...baseEvent,
                encounter: { difficultyLabel: 'Hard', totalXP: 1000, monsters: [{ qty: 20, name: 'Goblin' }] },
            }, 2, { isLocalhost: true, onAdjustMonster: vi.fn() });
            expect(screen.getByRole('button', { name: 'Add one Goblin' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Remove one Goblin' })).toBeEnabled();
        });

        it.each`
            face                        | event                               | isLocalhost | props                          | rosterRenders
            ${'a visitor tab'}           | ${{}}                               | ${false}    | ${{ onAdjustMonster: vi.fn() }} | ${true}
            ${'a non-combat event'}      | ${{ type: 'discovery' }}            | ${true}     | ${{ onAdjustMonster: vi.fn() }} | ${true}
            ${'combat without a roster'} | ${{ encounter: undefined }}          | ${true}     | ${{ onAdjustMonster: vi.fn() }} | ${false}
            ${'a null monster list'}     | ${{ encounter: { monsters: null } }} | ${true}     | ${{ onAdjustMonster: vi.fn() }} | ${false}
            ${'no adjust handler wired'} | ${{}}                               | ${true}     | ${{}}                           | ${true}
        `('renders no steppers on $face', ({ event, isLocalhost, props, rosterRenders }) => {
            renderDialog({ ...tunableEvent, ...event }, 2, { isLocalhost, ...props });
            expect(screen.queryByRole('button', { name: /remove one/i })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /add one/i })).not.toBeInTheDocument();
            // Vacuity guard: the dialog itself rendered; where the roster
            // exists it still does (tuning is an overlay on the list, never a
            // replacement); where it does not (the no-roster faces) the list
            // is legitimately empty.
            expect(screen.getByText('Goblin Ambush')).toBeInTheDocument();
            if (rosterRenders) expect(screen.getByText('Goblin')).toBeInTheDocument();
            else expect(screen.queryAllByRole('listitem')).toHaveLength(0);
        });
    });
});
