// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:58
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SpellMasteryModal from './SpellMasteryModal.jsx';

// Spell Mastery chooser modal internals: dropdown population, the two-distinct-
// spells confirm gate, the committed-latch double-press guard, and the exact
// write contract on onConfirm —
//   select + Confirm → onConfirm(level1, level2)
//   Clear Selection  → onConfirm(null, null)
// The Current line and Clear button are payload-gated (currentLevel1 &&
// currentLevel2), never by local dropdown state. The open-routing seam
// (automation.type 'spell_mastery' → this modal with payload) is owned by
// CharSpecialActions.modals.test.jsx and the caller onClose wiring by
// CharSpecialActions.modalOnClose.arcane.test.jsx — deliberately not re-tested
// here. NOTE: the component's former static inline styles (padding/opacity/
// width/margin) were migrated to the co-located SpellMasteryModal.css
// (inline-style standards sweep batch 2a, 2026-12-29) — no inline styles remain.

// ── Test fixtures ──

const level1Options = ['Fireball', 'Magic Missile', 'Shield'];
const level2Options = ['Misty Step', 'Scorching Ray', 'Invisibility'];

// Fresh per call: every test gets pristine callbacks and its own payload, and
// partial payload overrides merge over the defaults (never silently backfilled
// with `??`, so null/undefined current levels reach the component as-is).
function makeProps(overrides = {}) {
  const { payload: overridePayload, ...overrideCallbacks } = overrides;
  return {
    payload: {
      level1Options,
      level2Options,
      currentLevel1: '',
      currentLevel2: '',
      ...overridePayload,
    },
    onConfirm: overrideCallbacks.onConfirm ?? vi.fn(),
    onClose: overrideCallbacks.onClose ?? vi.fn(),
  };
}

// ── Tests ──

describe('SpellMasteryModal', () => {
  // ── Initial render ──

  it('renders title, rules text, two labelled dropdowns populated with every option, and a disabled Confirm button with no Current line and no Clear Selection', () => {
    render(<SpellMasteryModal {...makeProps()} />);
    expect(screen.getByTestId('spell-mastery-modal')).toBeInTheDocument();
    expect(screen.getByText('Spell Mastery')).toBeInTheDocument();
    expect(screen.getByText(/Choose a level 1 and a level 2 spell/)).toBeInTheDocument();
    expect(screen.getByText('Level 1 spell:')).toBeInTheDocument();
    expect(screen.getByText('Level 2 spell:')).toBeInTheDocument();
    expect(screen.queryByText(/Current:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear Selection' })).not.toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    expect(selects).toHaveLength(2);
    expect(selects[0].value).toBe('');
    expect(selects[1].value).toBe('');
    expect([...selects[0].options].map(o => o.value)).toEqual(['', ...level1Options]);
    expect([...selects[1].options].map(o => o.value)).toEqual(['', ...level2Options]);
    expect(selects[0].querySelector('option[value=""]')).toHaveTextContent('-- Select a level 1 spell --');
    expect(selects[1].querySelector('option[value=""]')).toHaveTextContent('-- Select a level 2 spell --');
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeDisabled();
  });

  // ── Selection gating + submit — exact write contract ──

  // Each row sets both dropdowns (firing in reverse order to pin both change
  // handlers on every row), asserts gating, clicks Confirm, and asserts either
  // the exact submitted pair or total inertness. The shared-options row covers
  // the duplicate-spell lock (the default fixtures are disjoint, so a duplicate
  // is only reachable with overlapping lists). Pending edits never surface the
  // payload-gated Current line or Clear button.
  it.each([
    { first: '', second: '', enabled: false },
    { first: 'Fireball', second: '', enabled: false },
    { first: '', second: 'Misty Step', enabled: false },
    { first: 'Magic Missile', second: 'Invisibility', enabled: true },
    { level1Options: ['Magic Missile', 'Shield'], level2Options: ['Magic Missile', 'Shield'], first: 'Magic Missile', second: 'Magic Missile', enabled: false },
  ])('gates Confirm and submit on first="$first" second="$second"', (row) => {
    const props = makeProps({ payload: { level1Options: row.level1Options ?? level1Options, level2Options: row.level2Options ?? level2Options } });
    render(<SpellMasteryModal {...props} />);
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: row.second } });
    fireEvent.change(selects[0], { target: { value: row.first } });

    const confirmBtn = screen.getByRole('button', { name: 'Confirm Selection' });
    // FIXPASS#521: gating is the PRE-CLICK state — the latch commits the button
    // on dispatch, so the enabled/disabled face is asserted before the click
    // (the old click-then-assert-enabled order pinned the unlatched shape,
    // where a click never disabled the face).
    if (row.enabled) {
      expect(confirmBtn).toBeEnabled();
    } else {
      expect(confirmBtn).toBeDisabled();
    }
    fireEvent.click(confirmBtn);
    if (row.enabled) {
      expect(props.onConfirm).toHaveBeenCalledTimes(1);
      expect(props.onConfirm).toHaveBeenCalledWith(row.first, row.second);
    } else {
      expect(props.onConfirm).not.toHaveBeenCalled();
    }
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/Current:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear Selection' })).not.toBeInTheDocument();
  });

  it('re-disables Confirm when a valid pair reverts to a placeholder or duplicate', () => {
    const shared = ['Magic Missile', 'Shield'];
    const props = makeProps({ payload: { level1Options: shared, level2Options: shared } });
    render(<SpellMasteryModal {...props} />);
    const selects = screen.getAllByRole('combobox');
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Selection' });

    fireEvent.change(selects[0], { target: { value: 'Magic Missile' } });
    fireEvent.change(selects[1], { target: { value: 'Shield' } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.change(selects[1], { target: { value: 'Magic Missile' } });
    expect(confirmBtn).toBeDisabled();
    fireEvent.click(confirmBtn);

    fireEvent.change(selects[1], { target: '' });
    expect(confirmBtn).toBeDisabled();
    fireEvent.click(confirmBtn);

    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  // ── Pre-selected values ──

  it('initializes dropdowns from pre-selected values, pins the payload-derived Current line, and submits edited local state', () => {
    const props = makeProps({ payload: { currentLevel1: 'Fireball', currentLevel2: 'Misty Step' } });
    const { container } = render(<SpellMasteryModal {...props} />);
    expect(screen.getByText(/Current:/)).toBeInTheDocument();
    const bolds = container.querySelectorAll('[data-testid="spell-mastery-modal"] b');
    expect([...bolds].map(b => b.textContent)).toEqual(['Fireball', 'Misty Step']);
    const selects = screen.getAllByRole('combobox');
    expect(selects[0].value).toBe('Fireball');
    expect(selects[1].value).toBe('Misty Step');
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Clear Selection' })).toBeInTheDocument();

    // Current line is payload-derived — editing the dropdowns never rewrites it
    fireEvent.change(selects[0], { target: { value: 'Shield' } });
    expect(screen.getByText(/Current:/).textContent).toContain('Fireball');
    expect(props.onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Selection' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith('Shield', 'Misty Step');
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['level 1 only', 'Fireball', ''],
    ['level 2 only', '', 'Misty Step'],
  ])('hides the Current line and Clear button and locks Confirm when pre-selections are %s', (_label, currentLevel1, currentLevel2) => {
    render(<SpellMasteryModal {...makeProps({ payload: { currentLevel1, currentLevel2 } })} />);
    expect(screen.queryByText(/Current:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear Selection' })).not.toBeInTheDocument();
    const selects = screen.getAllByRole('combobox');
    expect(selects[0].value).toBe(currentLevel1);
    expect(selects[1].value).toBe(currentLevel2);
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeDisabled();
  });

  // ── Stale pre-selection (saved choice no longer in the option lists) ──

  it('keeps Confirm enabled and submits unknown pre-selected strings verbatim even when the option lists are empty', () => {
    const props = makeProps({ payload: { level1Options: [], level2Options: [], currentLevel1: 'Fireball', currentLevel2: 'Misty Step' } });
    render(<SpellMasteryModal {...props} />);
    const selects = screen.getAllByRole('combobox');
    // not in the option list, so the DOM value falls back to empty…
    expect(selects[0].value).toBe('');
    expect(selects[1].value).toBe('');
    // …while internal state still holds them, so gating and the write contract
    // read state, not the DOM: Confirm stays enabled and sends the pair verbatim
    expect(screen.getByText(/Current:/)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Selection' });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith('Fireball', 'Misty Step');
  });

  // ── Committed latch (fixpass#521 A7 arcane wizard-spell trio, the
  // ShieldBashChoiceModal fixpass#481 / #511 / #519 idiom) ──
  // BOTH dispatch paths (Confirm / Clear) dispatch onConfirm, whose host
  // (CharSpecialActions useWizardSpellConfirms → handleSpellMasteryConfirm)
  // awaits onSpellMasterySelected BEHIND the prop THEN unmounts this modal —
  // the await window is the double-press exposure (double selection write).
  // FIXPASS#521 flip: after either dispatch BOTH faces go inert and Confirm
  // re-press is a no-op — never a second onSpellMasterySelected write.
  // The latch HOLDS: fire-and-forget dispatch, the host await cannot reject
  // (setRuntimeValue's every network leg is .catch'd), so there is no settle
  // this modal could observe to release against.
  it.each([
    { button: 'Confirm Selection', args: ['Fireball', 'Misty Step'], cross: 'Clear Selection' },
    { button: 'Clear Selection', args: [null, null], cross: 'Confirm Selection' },
  ])('same-tick double-press on $button dispatches once, commits both faces inert, and holds', ({ button, args, cross }) => {
    const props = makeProps({ payload: { currentLevel1: 'Fireball', currentLevel2: 'Misty Step' } });
    render(<SpellMasteryModal {...props} />);

    // Same-tick double-press: both clicks dispatch BEFORE React can re-render
    // the committed state — the ref latch is the only guard in this window.
    // Mutant-discriminating against a disabled-attribute-only fix: without
    // the ref guard the second click re-dispatches (times(2)).
    act(() => {
      const btn = screen.getByRole('button', { name: button });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith(...args);

    // Committed face: both footer faces inert + the family committed-note.
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear Selection' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // Cross-path re-press (the OTHER dispatch path) after the latch — still no
    // second dispatch; the committed face is the terminal truth.
    fireEvent.click(screen.getByRole('button', { name: cross }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
  });

  // ── Overlay / close lane ──

  // Overlay closes (via the overlay onClick's closest('.popup-modal') guard);
  // clicks inside the modal bubble up but are inert. Neither path may ever
  // touch onConfirm — writing is button-only.
  it.each([
    { target: '.popup-overlay', expectClose: true },
    { target: '.popup-modal', expectClose: false },
    { target: 'select', expectClose: false },
  ])('clicking $target with a pending selection never submits and closes=$expectClose', ({ target, expectClose }) => {
    const props = makeProps();
    const { container } = render(<SpellMasteryModal {...props} />);
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'Fireball' } });

    fireEvent.click(container.querySelector(target));
    if (expectClose) {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    } else {
      expect(props.onClose).not.toHaveBeenCalled();
    }
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId('spell-mastery-modal')).toBeInTheDocument();
  });
});