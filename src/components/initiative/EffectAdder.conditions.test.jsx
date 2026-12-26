// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// EffectAdder conditions-TAB UI lane: registry census by name, field defaults,
// selection state machine, DC sanitizer pinned at DISPATCH level, cancel zero-write.
//
// condition-badge-saveless-dc-noise (2026-10-29-Y) label-build rule, input side:
//   saveless condition + untouched (empty) DC → dispatch dc: undefined (badge bare);
//   save-declaring condition (conditionUtils.conditionDeclaresSave) → default DC
//   CONDITION_SAVE_DC pre-filled → dispatch dc: 10;
//   GM types any number on a saveless condition → dispatch that DC (intent wins);
//   garbage/zero typed → sanitized to no DC (neither the isFinite nor the >0
//   guard may leak a NaN/0 through to the write).
// The badge-side half of the rule (stored dc gates the suffix) is pinned in
// CreatureCard.conditions.test.jsx; the predicate itself in conditionUtils.test.js.
// NOT owned here (cited, not cloned):
//   #839 createEffectAdderHandlers.test.jsx — handler write-side landing, guard
//        battery, unknown-condition-key rejection, undefined-dc pass-through + log.
//   #855 EffectAdder.concentration.test.jsx — concentration tab face (own DC
//        sanitizer + disabled-state-machine bytes there). Concentration ALWAYS
//        keeps its DC — untouched by the saveless-DC rule.
//   EffectAdder.suppression-notice.test.jsx — CLA-019 immunity notice rendering.
//   EffectAdder.rendering.test.jsx — tab bar existence, overlay/modal clicks
//        never cancelling (:40).
//   EffectAdder.effects-*.test.jsx — effects browse/config tab machinery.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

// Census BY NAME — pins exactly what the GM sees in the conditions tab.
// Mirrors conditionUtils.CONDITIONS (public/data rules-driven registry). If the
// registry changes, this list forces a deliberate review here too.
const CONDITION_NAMES = [
  'Blinded',
  'Charmed',
  'Cursed',
  'Deafened',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Slow',
  'Stunned',
  'Unconscious',
];

describe('EffectAdder - conditions tab', () => {
  let props;

  beforeEach(() => {
    // Fresh vi.fn props per test — no module mocks, no return-value overrides to
    // leak (onApply resolves undefined → never trips the suppression branch).
    props = {
      targetName: 'Goblin',
      initialTab: 'conditions',
      onCancel: vi.fn(),
      onApply: vi.fn(),
    };
  });

  it('renders every condition by name with an EMPTY default DC, Save con, and Apply disabled until a selection', () => {
    const { container } = render(<EffectAdder {...props} />);

    // Census by name: each condition is a button, and the grid holds exactly
    // one badge per name (no duplicates, none missing).
    CONDITION_NAMES.forEach((name) => {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    });
    expect(container.querySelectorAll('.ea-grid button')).toHaveLength(CONDITION_NAMES.length);

    // Field defaults — this tab's own bytes (concentration DC is #855's).
    // Empty number input reads null via jest-dom. The old "default 10" stamp
    // was the saveless-DC noise: it leaked "DC 10" onto saveless badges.
    expect(screen.getByLabelText('DC')).toHaveValue(null);
    const save = screen.getByLabelText('Save');
    expect(save).toHaveValue('con');
    expect(Array.from(save.options).map(o => o.value)).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);

    // Disabled byte before selection — assert the byte, never rely on click-blocking.
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();

    // DC-optional hint (AC4 coherence): present, and names the no-save case
    // once a saveless chip is selected.
    const hint = document.querySelector('.ea-dc-hint');
    expect(hint).toBeInTheDocument();
    expect(hint.textContent).toContain('DC is optional');
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    expect(document.querySelector('.ea-dc-hint').textContent)
      .toBe('No saving throw — the badge shows no DC unless you type one.');
  });

  it('single-selects conditions, applies default save ability, and pre-fills DC only for declared saves', () => {
    const { container } = render(<EffectAdder {...props} />);
    const save = screen.getByLabelText('Save');
    const dc = screen.getByLabelText('DC');

    // grappled defaults to 'str' (registry CONDITION_SAVE_MAP) AND pre-fills
    // the default DC — it declares a condition-level save.
    fireEvent.click(screen.getByRole('button', { name: 'Grappled' }));
    expect(save).toHaveValue('str');
    expect(dc).toHaveValue(10);
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();

    // blinded has no default save, so the previously chosen 'str' is retained;
    // switching to a saveless chip CLEARS the prefilled DC.
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    expect(save).toHaveValue('str');
    expect(dc).toHaveValue(null);

    // Poisoned: CONDITION_SAVE_MAP carries 'con' (the save against BECOMING
    // poisoned) but the condition declares no own save — DC stays empty.
    fireEvent.click(screen.getByRole('button', { name: 'Poisoned' }));
    expect(save).toHaveValue('con');
    expect(dc).toHaveValue(null);

    // paralyzed declares CON and restrains via STR — both re-select pre-fills
    // DC 10, resetting any previous field state.
    fireEvent.click(screen.getByRole('button', { name: 'Paralyzed' }));
    expect(dc).toHaveValue(10);
    fireEvent.click(screen.getByRole('button', { name: 'Restrained' }));
    expect(dc).toHaveValue(10);

    // Selection is single: exactly one badge carries the selected state.
    expect(container.querySelectorAll('.ea-badge--selected')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Restrained' })).toHaveClass('ea-badge--selected');
  });

  // The full DC lane of the saveless-DC rule, pinned where it matters — the
  // dispatched payload. Pre-fill/clear field display bytes are the previous
  // test's; here each case kills one sanitizer or pre-fill mutant:
  //   untouched saveless → dc undefined (badge bare)      [the 2026-10-29-Y fix]
  //   typed number on saveless → kept verbatim            [GM intent wins]
  //   typed '0' → no DC                                   [parsed > 0 guard]
  //   typed garbage → no DC, never NaN                    [Number.isFinite guard]
  //   declared-save default → dispatched 10               [CONDITION_SAVE_DC]
  //   declared-save cleared → dispatched undefined        [GM intent, both ways]
  it.each([
    { name: 'saveless untouched DC → dc undefined', chip: 'Poisoned', type: null, expected: { conditionKey: 'poisoned', dc: undefined, ability: 'con' } },
    { name: 'saveless typed DC → dispatched (GM intent wins)', chip: 'Blinded', type: '15', expected: { conditionKey: 'blinded', dc: 15, ability: 'con' } },
    { name: 'saveless typed zero → sanitized to no DC', chip: 'Blinded', type: '0', expected: { conditionKey: 'blinded', dc: undefined, ability: 'con' } },
    { name: 'saveless typed garbage → sanitized to no DC (never NaN)', chip: 'Blinded', type: 'abc', expected: { conditionKey: 'blinded', dc: undefined, ability: 'con' } },
    { name: 'declared-save default DC → dispatched as 10', chip: 'Paralyzed', type: null, expected: { conditionKey: 'paralyzed', dc: 10, ability: 'con' } },
    { name: 'declared-save cleared DC → dispatched as undefined', chip: 'Restrained', type: '', expected: { conditionKey: 'restrained', dc: undefined, ability: 'str' } },
  ])('dispatches the exact conditions payload once — $name', ({ chip, type, expected }) => {
    render(<EffectAdder {...props} />);
    fireEvent.click(screen.getByRole('button', { name: chip }));
    if (type !== null) {
      fireEvent.change(screen.getByLabelText('DC'), { target: { value: type } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(props.onApply).toHaveBeenCalledTimes(1);
    expect(props.onApply).toHaveBeenCalledWith('conditions', {
      target: 'Goblin',
      ...expected,
    });
  });

  it('Cancel dispatches onCancel exactly once with zero writes', () => {
    render(<EffectAdder {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onApply).not.toHaveBeenCalled();
    // Overlay-background click is owned by EffectAdder.rendering.test.jsx:40 — not re-pinned.
  });
});
