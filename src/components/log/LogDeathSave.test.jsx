// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// DeathSaveEntry lane: owned contract = death_save entry RENDER bytes only —
// enum-cover presentation map (#877): one matrix over every row shape the
// producers can emit (rolled rows: explicit success/failure/omitted-neutral,
// nat20/nat1 titles+badges, die-less rows, totals co-presented; finality
// rows: stable/dead/removed with icon + ✓/✗ totals, stable-beats-nat20
// precedence; roll-less rows never render a '()' ghost die) + a dedicated
// unknown-result test (console.error + neutral fallback arm) + advantage
// selected/discarded bytes + actor/fixed-timestamp header.
// Polarity is the explicit success tri-state (never truthiness-red).
// CUT (owners cited): container type-dispatch → LogEntryRendering.test.jsx (#876);
// producer payloads (what fields get sent) → DeathSavingThrows.test.jsx /
// DeathSavePromptModal.test.jsx / initiative-callbacks.test.jsx (#837/#863);
// AbilityUseEntry's .log-ability-death-save death-save branch →
// LogMetamagicPool.test.jsx; other entry types → their own lane files.
// Family-standard setup (useLog fake, zero network) from log-test-utils.jsx;
// #876 lesson: fixed timestamps, never assert against Date.now() output.
// Trim pass 2026-11-28: live-roll(4)+finality(4)+enum-cover(8)+totals(2)
// consolidated into presentationMatrix (11 legs — enum-cover re-ran 5 legs of
// the other two matrices); unknown-result leg folded out of the matrix into
// its console.error test. Advantage matrix + header kept verbatim.
import { screen } from '@testing-library/react';
import { beforeEach, vi } from 'vitest';
import { ds, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const FIXED_TS = 1700000000000;

describe('Log > DeathSaveEntry', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // Presentation matrix (#877 enum-cover #1348): every death_save row shape
  // renders a mutually distinguishable label/class/die-string triple, with
  // icon, nat badges, selected die, and ✓/✗ totals pinned per leg. Columns:
  // [case, overrides, label, cls, icon, dieTexts, selectedText, natBadges, totals]
  // 'removed' (GM clears the dying track, DeathSavingThrows.jsx:61) is a
  // rescue, not a failure: honest 'Dying Condition Removed' label, green tone,
  // no die (#877 flipped the pre-fix 'Death Save Failure' + '()' pins).
  it.each([
    ['roll, explicit success, totals co-present', { roll: 14, totalSuccesses: 2, totalFailures: 1 }, 'Death Save Success', 'log-death-save-success', 'fa-skull-crossbones', ['(14)'], '(14)', [], ['✓ 2', '✗ 1']],
    ['roll, explicit failure', { success: false, roll: 8 }, 'Death Save Failure', 'log-death-save-failure', 'fa-skull-crossbones', ['(8)'], null, [], null],
    ['roll, omitted success (neutral, not red)', { success: undefined, roll: 12 }, 'Death Save', 'log-death-save-neutral', 'fa-skull-crossbones', ['(12)'], null, [], null],
    ['roll row, success, no die data', { success: true, roll: undefined }, 'Death Save Success', 'log-death-save-success', 'fa-skull-crossbones', [], null, [], null],
    ['natural 20', { roll: 20, isNatural20: true }, 'Natural 20 — Stabilized!', 'log-death-save-success', 'fa-skull-crossbones', ['(20)'], '(20)', ['NAT 20'], null],
    ['natural 1', { success: false, roll: 1, isNatural1: true }, 'Natural 1 — Double Failure', 'log-death-save-failure', 'fa-skull-crossbones', ['(1)'], null, ['NAT 1'], null],
    ['failures-only totals', { roll: 13, totalFailures: 2 }, 'Death Save Success', 'log-death-save-success', 'fa-skull-crossbones', ['(13)'], '(13)', [], [null, '✗ 2']],
    ['stable finality', { result: 'stable', success: undefined, totalSuccesses: 3, totalFailures: 1 }, 'Stabilized!', 'log-death-save-success', 'fa-skull-crossbones', [], null, [], ['✓ 3', '✗ 1']],
    ['dead finality', { result: 'dead', success: undefined, totalSuccesses: 1, totalFailures: 3 }, 'Has Perished!', 'log-death-save-failure', 'fa-skull', [], null, [], ['✓ 1', '✗ 3']],
    ['removed (death-state clear)', { result: 'removed', success: undefined, totalSuccesses: 0, totalFailures: 0 }, 'Dying Condition Removed', 'log-death-save-success', 'fa-skull-crossbones', [], null, [], ['✓ 0', '✗ 0']],
    ['stable beats nat20 title', { result: 'stable', success: undefined, isNatural20: true, totalSuccesses: 3, totalFailures: 0 }, 'Stabilized!', 'log-death-save-success', 'fa-skull-crossbones', [], null, ['NAT 20'], ['✓ 3', '✗ 0']],
  ])('presentation: %s', (_label, overrides, title, cls, iconCls, dieTexts, selectedText, natBadges, totals) => {
    setup(Log, [ds(overrides)]);
    const row = q('.log-death-save');
    expect(q('.log-entry')).toHaveClass('log-death-save', cls);
    expect(q('.log-name').textContent).toBe(title);
    expect(q('.log-death-save .log-icon i')).toHaveClass(iconCls);
    // Exact die-node list: roll-less legs render none at all — never an
    // empty '()' ghost die (#877).
    expect([...row.querySelectorAll('.log-die')].map((n) => n.textContent)).toEqual(dieTexts);
    const selected = row.querySelector('.log-die-selected');
    expect(selected ? selected.textContent : null).toBe(selectedText);
    for (const badge of ['NAT 1', 'NAT 20']) {
      expect(screen.queryByText(badge) !== null).toBe(natBadges.includes(badge));
    }
    const totalsEl = row.querySelector('.log-death-save-totals');
    if (!totals) {
      expect(totalsEl).toBeNull();
    } else {
      const succ = totalsEl.querySelector('.log-death-save-total-successes');
      const fail = totalsEl.querySelector('.log-death-save-total-failures');
      expect(succ ? succ.textContent : null).toBe(totals[0]);
      expect(fail ? fail.textContent : null).toBe(totals[1]);
    }
    // No matrix leg carries a two-die advantage payload.
    expect(screen.queryByText('ADVANTAGE')).toBeNull();
  });

  // Mirrors the #876 house pattern (LogConditionEntry.jsx:32-35): an unknown
  // `result` logs loudly and renders the neutral fallback — never silently a
  // red 'Death Save Failure'.
  it('unknown result logs console.error and renders the neutral fallback', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setup(Log, [ds({ result: 'stabilized', success: undefined, roll: undefined })]);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('stabilized'), expect.anything());
    expect(q('.log-entry')).toHaveClass('log-death-save', 'log-death-save-neutral');
    expect(q('.log-name').textContent).toBe('Death Save Update');
    expect(q('.log-death-save .log-icon i')).toHaveClass('fa-circle-info');
    expect([...document.querySelectorAll('.log-death-save .log-die')].map((n) => n.textContent)).toEqual([]);
    errSpy.mockRestore();
  });

  // selected/discarded bytes pin both the labels and which die carries them.
  it.each([
    ['advantage keeping high die', { roll: 17, rolls: [17, 9] }, ['(17 selected)', '(9 discarded)'], '(17 selected)'],
    ['advantage keeping low die', { roll: 17, rolls: [9, 17] }, ['(9 discarded)', '(17 selected)'], '(17 selected)'],
    ['single-element rolls array renders one die', { roll: 15, rolls: [15] }, ['(15)'], '(15)'],
  ])('%s', (_label, overrides, dieTexts, selectedText) => {
    setup(Log, [ds(overrides)]);
    const dies = [...document.querySelectorAll('.log-death-save .log-die')].map((n) => n.textContent);
    expect(dies).toEqual(dieTexts);
    expect(q('.log-death-save .log-die-selected').textContent).toBe(selectedText);
    const badge = screen.queryByText('ADVANTAGE');
    expect(Boolean(badge)).toBe(dieTexts.length === 2);
  });

  it('renders actor name and locale-formatted timestamp from a fixed epoch', () => {
    setup(Log, [ds({ timestamp: FIXED_TS })]);
    expect(q('.log-character').textContent).toBe('Gimli');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});
