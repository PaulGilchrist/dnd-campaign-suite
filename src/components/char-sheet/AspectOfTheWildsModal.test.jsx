// @maintained-by-ai 2026-12-17
/**
 * Ownership: AspectOfTheWildsModal.jsx — the ranger aspect chooser UI: the
 * three animal aspects as exclusive radios dispatching the host confirm prop,
 * Cancel via the skip prop, the null-render lane, and the committed latch
 * (fixpass#481 held-latch family — 2026-12-17 #540-scan adjudication, B-sev-4
 * SYNC trio member 3).
 *
 * Deferred (canon lives upstream): the host dispatch lane
 * useAspectOfTheWildsHandlers (CharSpecialActions.jsx:480-517 — buff-array
 * write, aspectOfTheWildsOption/UsedThisRest keys, host unmount, ability_use
 * log row, popup) is the CharSpecialActions suite's lane against a MOCKED
 * modal; this file only pins the modal's own faces and that the confirm prop
 * is reached exactly once per committed choice. Verbatim literals, never
 * derived from the component's aspectOptions (drift-pin discipline).
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AspectOfTheWildsModal from './AspectOfTheWildsModal.jsx';

// Verbatim drift pins — hard-coded so any label/description edit in the
// component's aspectOptions fails these literals.
const ASPECT_PINS = [
    { name: 'Owl', description: 'You have Darkvision with a range of 60 feet. If you already have Darkvision, its range increases by 60 feet.' },
    { name: 'Panther', description: 'You have a Climb Speed equal to your Speed.' },
    { name: 'Salmon', description: 'You have a Swim Speed equal to your Speed.' },
];

function makeProps(overrides) {
    return {
        aspectOfTheWildsModal: true,
        handleAspectOfTheWildsConfirm: vi.fn(),
        handleAspectOfTheWildsSkip: vi.fn(),
        ...overrides,
    };
}

// Each radio is labelled by its wrapping <label>: "<name> — <description>".
function radioFor(option) {
    return screen.getByRole('radio', { name: `${option.name} — ${option.description}` });
}

function cancelButton() {
    return screen.getByRole('button', { name: 'Cancel' });
}

describe('AspectOfTheWildsModal', () => {

    // ── Initial render ──

    it('renders the header, exactly three unchecked aspect radios with descriptions, and Cancel', () => {
        render(<AspectOfTheWildsModal {...makeProps()} />);

        expect(screen.getByText('Aspect of the Wilds')).toBeInTheDocument();
        expect(screen.getByText('Choose an animal aspect:')).toBeInTheDocument();

        const radios = screen.getAllByRole('radio');
        expect(radios).toHaveLength(ASPECT_PINS.length);
        for (const option of ASPECT_PINS) {
            expect(radioFor(option)).toBeInTheDocument();
            expect(radioFor(option)).not.toBeChecked();
        }
        expect(cancelButton()).toBeInTheDocument();
        expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    });

    it('renders nothing while the modal flag is falsy', () => {
        const { container } = render(
            <AspectOfTheWildsModal {...makeProps({ aspectOfTheWildsModal: null })} />
        );
        expect(container).toBeEmptyDOMElement();
    });

    // ── Dispatch contract ──

    it.each(ASPECT_PINS)('selecting $name dispatches its exact name once through the confirm prop', (option) => {
        const props = makeProps();
        render(<AspectOfTheWildsModal {...props} />);

        fireEvent.click(radioFor(option));

        expect(props.handleAspectOfTheWildsConfirm).toHaveBeenCalledTimes(1);
        expect(props.handleAspectOfTheWildsConfirm).toHaveBeenCalledWith(option.name);
        expect(props.handleAspectOfTheWildsSkip).not.toHaveBeenCalled();
    });

    it('Cancel closes through the skip prop without confirming (pre-dispatch; post-dispatch the committed face is inert — pinned in the latch test)', () => {
        const props = makeProps();
        render(<AspectOfTheWildsModal {...props} />);

        // NOTE: unlike the Stride chooser, the radio IS the dispatch face
        // here (onChange confirms immediately) — so Cancel is exercised
        // pre-dispatch; the post-dispatch inert Cancel is pinned by the
        // committed-latch test below.
        fireEvent.click(cancelButton());

        expect(props.handleAspectOfTheWildsSkip).toHaveBeenCalledTimes(1);
        expect(props.handleAspectOfTheWildsConfirm).not.toHaveBeenCalled();
    });

    // ── Committed latch during dispatch (fixpass#481 held-latch family —
    // 2026-12-17 #540-scan adjudication, B-sev-4 SYNC trio member 3): the
    // radio onChange dispatches the host handleAspectOfTheWildsConfirm — a
    // SYNC body that unmounts this modal on the same beat
    // (setAspectOfTheWildsModal(null), CharSpecialActions.jsx:499), so the
    // exposure is the same-tick double-press window before the unmount flush
    // (#531 B1 shape). State drives the disabled faces; the ref guards
    // same-tick re-entry. The latch HOLDS (#519 discipline): the host confirm
    // cannot reject observably (its log leg is .catch'd) and no retry face
    // exists — the host unmounts the modal.
    describe('Committed latch during dispatch', () => {
        it('same-tick double-press (cross-option) dispatches ONCE, commits every face inert, and holds', async () => {
            const props = makeProps();
            render(<AspectOfTheWildsModal {...props} />);

            // Same-tick double-press: both raw clicks dispatch BEFORE React can
            // re-render the committed state — the ref latch is the only guard
            // in this window. Mutant-discriminating against a
            // disabled-attribute-only fix: without the ref guard the second
            // (cross-option) click re-dispatches the host confirm (times(2):
            // idempotent buff writes + a DUPLICATE ability_use log row).
            await act(async () => {
                radioFor(ASPECT_PINS[0]).dispatchEvent(new MouseEvent('click', { bubbles: true }));
                radioFor(ASPECT_PINS[1]).dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(props.handleAspectOfTheWildsConfirm).toHaveBeenCalledTimes(1);
            expect(props.handleAspectOfTheWildsConfirm).toHaveBeenCalledWith(ASPECT_PINS[0].name);

            // Committed face: every dispatch face + Cancel inert, plus the
            // family committed-note.
            for (const option of ASPECT_PINS) {
                expect(radioFor(option)).toBeDisabled();
            }
            expect(cancelButton()).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the window — still no second dispatch,
            // and the held latch survives the settle flush (no host unmount in
            // this island): the committed face is the terminal truth.
            await act(async () => {
                fireEvent.click(radioFor(ASPECT_PINS[2]));
            });
            expect(props.handleAspectOfTheWildsConfirm).toHaveBeenCalledTimes(1);
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
        });
    });
});