// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SummonSpiritModal from './SummonSpiritModal.jsx';

// Modal-UI lane only: render/copy, selection, exact confirm payload, cancel.
// Summon resolution internals (tokens, AC/HP ladder, concentration) live in
// services/automation/handlers/spells/summonSpiritHandler.test.js; the
// modal→handler wiring is pinned in CharActionModals.async-confirm-handlers.test.jsx.

// 'Water' intentionally lacks a description so every interaction path also
// exercises the optional-description branch.
const VARIANTS = [
    { name: 'Bestial Spirit (Air)', description: 'Flies at 60 ft.' },
    { name: 'Bestial Spirit (Land)', description: 'Walks and climbs at 30 ft.' },
    { name: 'Bestial Spirit (Water)' },
];

function makeProps(overrides) {
    return {
        action: {
            name: 'Summon Beast',
            automation: { type: 'summon_spirit', typeLabel: 'Bestial Spirit', variants: VARIANTS },
        },
        onConfirm: vi.fn(),
        onClose: vi.fn(),
        ...(overrides || {}),
    };
}

function variantButton(name) {
    return screen.getByRole('button', { name: new RegExp(`^${name}`) });
}

function clickSummon() {
    fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
}

describe('SummonSpiritModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the action name, prompt, and one button per variant, with a description only when the variant provides one', () => {
        render(<SummonSpiritModal {...makeProps()} />);

        expect(screen.getByText('Summon Beast')).toBeInTheDocument();
        expect(screen.getByText('Choose the form your summoned creature takes:')).toBeInTheDocument();

        // Descriptions render inside their variant button only when present.
        expect(variantButton('Bestial Spirit \\(Air\\)')).toHaveTextContent('Flies at 60 ft.');
        expect(variantButton('Bestial Spirit \\(Land\\)')).toHaveTextContent('Walks and climbs at 30 ft.');
        expect(variantButton('Bestial Spirit \\(Water\\)')).toHaveAccessibleName('Bestial Spirit (Water)');
    });

    it('renders no variant options and keeps Summon disabled when the action carries no variants', () => {
        // variants key ABSENT — pins the `|| []` fallback branch (an empty-array
        // fixture would not exercise it: [] is truthy).
        render(
            <SummonSpiritModal
                {...makeProps({ action: { name: 'Summon Spirit', automation: { type: 'summon_spirit' } } })}
            />
        );

        expect(screen.getByText('Choose the form your summoned creature takes:')).toBeInTheDocument();
        expect(screen.getAllByRole('button')).toHaveLength(2); // Summon + Cancel only
        expect(screen.getByRole('button', { name: /Summon/ })).toBeDisabled();
    });

    it('keeps Summon disabled and inert until a variant is selected, and variant clicks neither confirm nor close', () => {
        const props = makeProps();
        render(<SummonSpiritModal {...props} />);

        const summonButton = screen.getByRole('button', { name: /Summon/ });
        expect(summonButton).toBeDisabled();
        clickSummon();
        expect(props.onConfirm).not.toHaveBeenCalled();

        fireEvent.click(variantButton('Bestial Spirit \\(Air\\)'));
        expect(props.onConfirm).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();

        expect(summonButton).toBeEnabled();
    });

    // FIXPASS#531 flip: the host (SummonConfirmationModals) unmounts this modal
    // on the first confirm, so a second same-mount confirm is unreachable — the
    // reachable shape is the single confirm carrying the LATEST selection
    // (description-less variant included); the exact-name-on-first-selection
    // lane is pinned by the latch test below.
    it('confirms with the exact variant name of the latest selection, including variants without descriptions', () => {
        const props = makeProps();
        render(<SummonSpiritModal {...props} />);

        fireEvent.click(variantButton('Bestial Spirit \\(Air\\)'));
        // Switch to the description-less variant BEFORE confirming: the
        // payload must follow the latest selection.
        fireEvent.click(variantButton('Bestial Spirit \\(Water\\)'));
        clickSummon();
        expect(props.onConfirm).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).toHaveBeenCalledWith('Bestial Spirit (Water)');
    });

    // ── Committed latch during dispatch (ShieldBashChoiceModal fixpass#481 /
    // #511 / #519 idiom): the host NULLS this modal's state FIRST then awaits
    // confirmSummonSpirit — the same-tick window before the unmount flush is
    // the double-press exposure (double board write + double log rows). The
    // latch HOLDS: fire-and-forget dispatch with no settle this modal could
    // observe to release against.
    it('same-tick double-press on Summon dispatches once, commits the Summon face inert, and holds', () => {
        const props = makeProps();
        render(<SummonSpiritModal {...props} />);

        fireEvent.click(variantButton('Bestial Spirit \\(Air\\)'));

        // Same-tick double-press: both clicks dispatch BEFORE React can re-render
        // the committed state (or flush the host's unmount) — the ref latch is
        // the only guard in this window. Mutant-discriminating against a
        // disabled-attribute-only fix: without the ref guard the second click
        // re-dispatches (times(2)).
        act(() => {
            const summonBtn = screen.getByRole('button', { name: /Summon/ });
            summonBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            summonBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(props.onConfirm).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).toHaveBeenCalledWith('Bestial Spirit (Air)');

        // Committed face: Summon inert + the family committed-note.
        expect(screen.getByRole('button', { name: /Summon/ })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the await window — still no second dispatch,
        // and the held latch survives the settle flush (the host unmount is
        // outside this island): the committed face is the terminal truth.
        fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        expect(props.onConfirm).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });

    it('closes via Cancel without confirming', () => {
        const props = makeProps();
        render(<SummonSpiritModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).not.toHaveBeenCalled();
    });
});
