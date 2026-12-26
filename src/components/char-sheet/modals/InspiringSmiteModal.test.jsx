// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * InspiringSmiteModal — single-file lane (the whole modal, jsx:1-219). No siblings: this is the
 * ONLY lane for this component. CharActionModals.async-confirm-handlers.test.jsx and
 * CharActionModals.target-selection-handlers.test.jsx MOCK it (they own the OPENING + the
 * onConfirm(distribution) CONSUMPTION seam); inspiringSmiteHandler.test.js /
 * inspiringSmiteRowActivation.test.js own everything DOWNSTREAM of the payload (temp-HP writes,
 * latch, applyDamage math). Owned here is ONLY the free-split ledger: selection, remaining-pool
 * clamps, submit gate, and the exact distribution payload this modal emits — plus the
 * committed-latch face (fixpass#519 A5 distribution-modal family): same-tick double-press
 * dispatches once and the held latch is terminal (the host await cannot reject — no
 * catch-release leg).
 *
 * Zero vi.mock: the modal is a pure presentational ledger, all math is its own local clamp
 * arithmetic pinned via observables. It imports nothing rules-adjacent (react + CSS +
 * useOverlayEntranceFocus — its own hook lane, not pinned here), so the cluster-audit hazards
 * (setCombatSummaryCache phantom, applyDamage mirror overrides, targetEffects register) are N/A.
 *
 * TRIMMED (2026-12-26 audit; 15 → 14): deleted 'blocks a second target entirely when the
 * first took the full pool' — REDUNDANT: its clamp arm (typed input at max=0) is a value
 * variant of the SAME Math.max(0, Math.min(max, v)) line the typed/step clamp tests already
 * pin at max=18/8/1, and its confirm assertion (zero-allocation target omitted from the
 * payload) is the confirm-gate test's assertion with different numbers; the pre-fix
 * over-allocation defect class stays doubly pinned by the clamp tests + the over-allocation
 * refusal test. Also strengthened the initial-render checkbox face from existence-only to
 * not.toBeChecked (the meaningful mount state).
 *
 * TRIMMED (2026-12-24 audit; 16 → 15 verified via git, same-branch deletions with rationale):
 * - 'Skip closes the modal; clicking the overlay or modal body does not' → TRIMMED to the
 *   Skip → onSkip contract: the component has NO overlay/body close handler, so the not-called
 *   assertions could never fail, and the .sp-overlay/.sp-modal class selectors were structural
 *   implementation details, not behavior.
 * - 'steps allocation with the +/- buttons, clamping at both bounds' + 'steps the + button only
 *   up to the remaining pool' → CONSOLIDATED: both exercise the ONE adjustAllocation clamp
 *   (jsx:73-79); the kept multi-target test witnesses plus-into-remaining, plus held at the
 *   remaining bound, minus-into-zero, and minus held at the floor.
 *
 * Earlier trims (2026-11-27 audit; its header claimed 17 → 15 but HEAD actually held 16): deleted the 99→18 auto-cap (identical Math.min arm
 * as the typed clamp), consolidated the reselect-reset pair into the toggleTarget witness,
 * deleted the tempHp=0 typed-'5'→0 arm (same Math.min(max=0) branch) and the mid-progress
 * 'Allocated: 1 / 2' bar line (byte-pinned by the ledger-tracking test).
 *
 * Query law: checkbox selection is by accessible name (implicit label wraps the name);
 * positional spinbutton index is kept ONLY where order IS the contract (allocation inputs mirror
 * creatureTargets order); confirm payloads pinned toHaveBeenCalledTimes(1) + full-args exact
 * shape (single arg, no second); the over-allocation refusal log is a byte-exact full-line pin +
 * exact distribution object + times(1).
 */
import { render, screen, fireEvent, act } from '@testing-library/react/pure';
import InspiringSmiteModal from './InspiringSmiteModal';

// ── Test fixtures ──

const mockOnConfirm = vi.fn();
const mockOnSkip = vi.fn();

const defaultProps = {
    creatureTargets: [
        { name: 'Ally1', type: 'player' },
        { name: 'Ally2', type: 'player' },
        { name: 'Self', type: 'player' },
    ],
    tempHp: 18,
    roll: '2d8 + 5',
    onConfirm: mockOnConfirm,
    onSkip: mockOnSkip,
};

function makeProps(overrides) {
    return { ...defaultProps, ...(overrides || {}) };
}

// Implicit <label> wrapping makes each checkbox's accessible name the target name (#1935-class
// exact-copy query; positional index here was brittleness, not contract).
function selectTarget(name) {
    fireEvent.click(screen.getByRole('checkbox', { name }));
}

// Allocation inputs render one-per-selected-target in creatureTargets order.
function inputFor(index) {
    return screen.getAllByRole('spinbutton')[index];
}

beforeEach(() => {
    vi.clearAllMocks();
});

// ── Tests ──

describe('InspiringSmiteModal mount and selection', () => {
    it('renders roll note, pool bar, named targets, and a disabled Inspire button until selection', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        expect(screen.getByText('Inspiring Smite')).toBeInTheDocument();
        expect(screen.getByText(/Rolled 2d8 \+ 5: 18 total temp HP/)).toBeInTheDocument();
        expect(screen.getByText('Pool: 18 HP')).toBeInTheDocument();
        expect(screen.getByText('Allocated: 0 / 18')).toBeInTheDocument();
        expect(screen.getByText('Remaining: 18')).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Ally1' })).not.toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Ally2' })).not.toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Self' })).not.toBeChecked();
        expect(screen.queryByText(/HP unallocated/)).not.toBeInTheDocument();
        expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
        expect(screen.getByRole('button', { name: /Inspire \(0\)/ })).toBeDisabled();
    });

    it('selecting targets enables Inspire, checks the box, and toggles their allocation controls', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        expect(screen.getByRole('checkbox', { name: 'Ally1' })).toBeChecked();
        expect(screen.getByRole('button', { name: /Inspire \(1\)/ })).not.toBeDisabled();
        expect(screen.getAllByRole('spinbutton')).toHaveLength(1);
        selectTarget('Ally2');
        expect(screen.getByRole('button', { name: /Inspire \(2\)/ })).not.toBeDisabled();
        expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
        selectTarget('Ally1');
        selectTarget('Ally2');
        expect(screen.getByRole('button', { name: /Inspire \(0\)/ })).toBeDisabled();
        expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    });

    it('shows "No targets available." and keeps Inspire disabled when creatureTargets is empty', () => {
        render(<InspiringSmiteModal {...makeProps({ creatureTargets: [] })} />);
        expect(screen.getByText('No targets available.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Inspire \(0\)/ })).toBeDisabled();
    });

    it('Skip dispatches onSkip exactly once', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(mockOnSkip).toHaveBeenCalledTimes(1);
    });
});

describe('InspiringSmiteModal allocation ledger', () => {
    // Disk law (public/data/2024/classes.json, Oath of Glory "Inspiring Smite"):
    // "The total number of Temporary Hit Points equals 2d8 plus your Paladin
    // level, divided among the chosen creatures however you like." — the free
    // split must sum <= pool; there is no per-target cap above the pool itself.
    it('tracks allocation in the pool bar and unallocated warning, hiding both when fully allocated', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        const input = inputFor(0);
        fireEvent.change(input, { target: { value: '7' } });
        expect(screen.getByText('Allocated: 7 / 18')).toBeInTheDocument();
        expect(screen.getByText('Remaining: 11')).toBeInTheDocument();
        expect(screen.getByText(/11 HP unallocated — you may leave HP unused/)).toBeInTheDocument();
        fireEvent.change(input, { target: { value: '18' } });
        expect(screen.getByText('Allocated: 18 / 18')).toBeInTheDocument();
        expect(screen.queryByText(/Remaining:/)).not.toBeInTheDocument();
        expect(screen.queryByText(/HP unallocated/)).not.toBeInTheDocument();
    });

    it('clamps typed allocation to the pool and collapses invalid input to zero', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        const input = inputFor(0);
        fireEvent.change(input, { target: { value: '999' } }); // Math.min(max, 999)
        expect(Number(input.value)).toBe(18);
        fireEvent.change(input, { target: { value: '-5' } }); // Math.max(0, -5)
        expect(Number(input.value)).toBe(0);
        fireEvent.change(input, { target: { value: 'abc' } }); // NaN || 0
        expect(Number(input.value)).toBe(0);
    });

    it('steps allocation with the +/- buttons, clamping at both bounds and the remaining pool', () => {
        const { container } = render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        selectTarget('Ally2');
        fireEvent.change(inputFor(0), { target: { value: '17' } });
        const [ally2Minus, ally2Plus] = container.querySelectorAll('.inspiring-smite-allocation')[1]
            .querySelectorAll('.inspiring-smite-adjust-btn');
        fireEvent.click(ally2Plus);
        expect(Number(inputFor(1).value)).toBe(1); // steps into the remaining pool
        fireEvent.click(ally2Plus); // no remaining pool left to step into
        expect(Number(inputFor(1).value)).toBe(1);
        fireEvent.click(ally2Minus);
        expect(Number(inputFor(1).value)).toBe(0);
        fireEvent.click(ally2Minus); // at the floor — stays clamped
        expect(Number(inputFor(1).value)).toBe(0);
    });

    it('returns a deselected target\'s share to the pool and restarts it at zero on reselect', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        fireEvent.change(inputFor(0), { target: { value: '18' } });
        selectTarget('Ally1'); // deselect — share returns to the pool
        expect(screen.getByText('Allocated: 0 / 18')).toBeInTheDocument();
        expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
        selectTarget('Ally2');
        fireEvent.change(inputFor(0), { target: { value: '18' } }); // full pool was freed
        expect(Number(inputFor(0).value)).toBe(18);
        selectTarget('Ally1'); // reselect — fresh allocation, not the remembered 18
        expect(Number(inputFor(0).value)).toBe(0);
        expect(screen.getByText('Allocated: 18 / 18')).toBeInTheDocument();
    });

    it('clamps a second target to the remaining pool, not the full pool', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        selectTarget('Ally2');
        fireEvent.change(inputFor(0), { target: { value: '10' } });
        fireEvent.change(inputFor(1), { target: { value: '10' } }); // 10+10=20 > 18
        expect(Number(inputFor(0).value)).toBe(10);
        expect(Number(inputFor(1).value)).toBe(8); // pool minus Ally1's 10
        expect(screen.getByText('Allocated: 18 / 18')).toBeInTheDocument();
    });

    it('frees pool on shrink so allocations can be redistributed', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        selectTarget('Ally2');
        fireEvent.change(inputFor(0), { target: { value: '12' } });
        fireEvent.change(inputFor(1), { target: { value: '6' } });
        fireEvent.change(inputFor(0), { target: { value: '4' } });
        fireEvent.change(inputFor(1), { target: { value: '14' } });
        expect(Number(inputFor(0).value)).toBe(4);
        expect(Number(inputFor(1).value)).toBe(14);
        fireEvent.click(screen.getByRole('button', { name: /Inspire \(2\)/ }));
        expect(mockOnConfirm).toHaveBeenCalledWith({ Ally1: 4, Ally2: 14 });
    });

    it('renders an empty pool with both remaining-guards hidden when tempHp is 0', () => {
        render(<InspiringSmiteModal {...makeProps({ tempHp: 0 })} />);
        expect(screen.getByText('Pool: 0 HP')).toBeInTheDocument();
        expect(screen.getByText('Allocated: 0 / 0')).toBeInTheDocument();
        expect(screen.queryByText(/Remaining:/)).not.toBeInTheDocument();
        expect(screen.queryByText(/HP unallocated/)).not.toBeInTheDocument();
    });
});

describe('InspiringSmiteModal confirm', () => {
    it('confirms exactly once, only with HP allocated, omitting zero-allocation targets', () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        selectTarget('Ally2');
        // Enabled, but clicking with every allocation at 0 must be a no-op.
        fireEvent.click(screen.getByRole('button', { name: /Inspire \(2\)/ }));
        expect(mockOnConfirm).not.toHaveBeenCalled();
        // Allocating to one target includes only that target in the payload.
        fireEvent.change(inputFor(0), { target: { value: '10' } });
        fireEvent.click(screen.getByRole('button', { name: /Inspire \(2\)/ }));
        expect(mockOnConfirm).toHaveBeenCalledTimes(1);
        expect(mockOnConfirm).toHaveBeenCalledWith({ Ally1: 10 });
    });

    it('refuses to submit a hand-crafted overspend and logs it byte-exactly', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { rerender } = render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        selectTarget('Ally2');
        fireEvent.change(inputFor(0), { target: { value: '10' } });
        fireEvent.change(inputFor(1), { target: { value: '8' } }); // lawful 18 / 18
        rerender(<InspiringSmiteModal {...makeProps({ tempHp: 12 })} />); // pool shrinks
        fireEvent.click(screen.getByRole('button', { name: /Inspire \(2\)/ }));
        expect(mockOnConfirm).not.toHaveBeenCalled();
        // Integrity gate (jsx:80-86): whole-line pin of the refusal log + exact distribution.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(
            '[InspiringSmiteModal:over-allocation] refusing submit: 18 HP allocated exceeds 12 HP pool',
            { Ally1: 10, Ally2: 8 }
        );
        expect(screen.getByText('Allocated: 18 / 12')).toBeInTheDocument(); // ledger still honest
        errSpy.mockRestore();
    });
});

// ── Committed latch during dispatch (fixpass#519 A5 distribution-modal family,
// the ShieldBashChoiceModal fixpass#481 / #511 idiom): the confirm dispatches
// onConfirm, whose host (handleInspiringSmiteConfirm) awaits the CLA-200 token
// stamp BEHIND the prop THEN unmounts this modal — the await window is the
// double-press exposure (a second ability_use log row; the temp-HP writes are
// max-idempotent but the log is not). The latch HOLDS: fire-and-forget
// dispatch, the host await cannot reject (setRuntimeValue's fetch legs are
// .catch'd; its valuesEqual path resolves undefined), so there is no settle
// this modal could observe to release against.
describe('InspiringSmiteModal committed latch', () => {
    it('same-tick double-press on Inspire dispatches once, commits both faces inert, and holds', async () => {
        render(<InspiringSmiteModal {...makeProps()} />);
        selectTarget('Ally1');
        fireEvent.change(inputFor(0), { target: { value: '10' } });

        // Same-tick double-press: both clicks dispatch BEFORE React can re-render
        // the committed state — the ref latch is the only guard in this window.
        // Mutant-discriminating against a disabled-attribute-only fix: without
        // the ref guard the second click re-dispatches (times(2)).
        await act(async () => {
            const inspireBtn = screen.getByRole('button', { name: /Inspire \(1\)/ });
            inspireBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            inspireBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(mockOnConfirm).toHaveBeenCalledTimes(1);
        expect(mockOnConfirm).toHaveBeenCalledWith({ Ally1: 10 });

        // Committed face: both footer faces inert + the family committed-note.
        expect(screen.getByRole('button', { name: /Inspire \(1\)/ })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the await window — still no second dispatch,
        // and the held latch survives the settle flush (the host unmount is
        // outside this island): the committed face is the terminal truth.
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Inspire \(1\)/ }));
        });
        expect(mockOnConfirm).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });
});
