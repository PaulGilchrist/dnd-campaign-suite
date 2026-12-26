// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression pin (fixpass#567 SecondaryTargetModal skip-lane scan —
// LATCH-GAP FAMILY): the potent-spellcasting-temp-hp listener's onSkip is a
// COMMIT face — temp HP to SELF (setTempHp) + a roll audit row — and the
// picker's Skip/Escape lane calls it RAW; a same-tick double-skip duplicated
// the temp-HP audit row (the #526 audit-dup class) + a redundant setTempHp
// write. The guard is a per-lane closure claim set SYNCHRONOUSLY before the
// commit (#519 verdict HOLD — every leg of the skip is synchronous, the
// modal unmounts at the flush and the closure dies with it; a fresh bus event
// builds a fresh closure).
// Scope: the commit ECONOMY + per-lane claim + the skip lane's audit-row error
// handling. The W4(A) face ruling (skipLabel `Grant to self` + zero-write
// onDismiss, Escape = Cancel) is pinned at the DOM level through the REAL
// listener config in CharActions.secondaryTargetSeam.test.jsx (E1/E2) — not
// duplicated here. The 5e self-refusal rides the producer gate, pinned in
// useLoggedDiceRollDamage.potent-spell.test.js.
// Harness: hook seam (the .cleanup.test.jsx sibling pattern) — the modal
// config is captured from the setModalState mock; setModalState is a recorder,
// so the queued clear never unmounts the config: the same-tick double-press
// window is real (#553 deferred-promise discipline — the reachable lane).
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useCharActionsEventListeners from './useCharActionsEventListeners.js';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const CAMPAIGN = 'test-campaign';

function Harness({ handlers }) {
  useCharActionsEventListeners({ ...handlers, popupHtml: null });
  return null;
}

function makeHandlers() {
  return {
    setPopupHtml: vi.fn(),
    setModalState: vi.fn(),
    rollDamage: vi.fn(),
    playerName: 'TestCharacter',
    campaignName: CAMPAIGN,
    setRuntimeValue: vi.fn(),
  };
}

function flush() {
  return act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

// Fire one Potent Spellcasting bus event and let the async listener resolve
// the (empty) combat context, then return the picker config it queued.
async function openPicker(handlers) {
  await act(async () => {
    window.dispatchEvent(new CustomEvent('potent-spellcasting-temp-hp', {
      detail: { title: 'Potent Spellcasting', tempHp: 5, campaignName: CAMPAIGN, attackerName: 'TestCharacter' },
    }));
  });
  await flush();
  const calls = handlers.setModalState.mock.calls;
  return calls[calls.length - 1][0].secondaryTargetModal;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useCharActionsEventListeners - potent-spellcasting skip latch (fixpass#567)', () => {
  it('a same-tick double-skip is inert: ONE temp-HP grant, ONE audit row, picker closes', async () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);

    const picker = await openPicker(handlers);
    expect(picker).toBeTruthy();

    // Same-tick double-press: the recorded setModalState never unmounts the
    // config, so both presses run against the SAME onSkip closure before any
    // clear lands. Mutant (no claim): setTempHp + the audit row fire TWICE —
    // the #526 double-skip mutant class.
    picker.onSkip();
    picker.onSkip();

    expect(setTempHp).toHaveBeenCalledTimes(1);
    expect(setTempHp).toHaveBeenCalledWith('TestCharacter', 5, CAMPAIGN);
    expect(addEntry).toHaveBeenCalledTimes(1);
    // #7 family conversion: the self-commit audit row is the dedicated temp_hp
    // row class — canonical stamps.
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'temp_hp',
      sourceName: 'Potent Spellcasting',
      targetName: 'TestCharacter',
      amount: 5,
      description: 'TestCharacter gains 5 temporary hit points from Potent Spellcasting.',
    }));
    // The commit closes the picker lane (and the second press never re-clears).
    expect(handlers.setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
  });

  it('the claim is per-lane: a second bus event opens a fresh picker that skips again', async () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);

    const picker1 = await openPicker(handlers);
    picker1.onSkip();
    expect(setTempHp).toHaveBeenCalledTimes(1);

    // A second Potent Spellcasting cast fires a FRESH bus event → fresh modal
    // config → fresh closure claim: a wedged or cross-lane claim would stand
    // this second — second, deliberate — skip down (the audit count would
    // stay at 1).
    const picker2 = await openPicker(handlers);
    expect(picker2).not.toBe(picker1);
    picker2.onSkip();

    expect(setTempHp).toHaveBeenCalledTimes(2);
    expect(addEntry).toHaveBeenCalledTimes(2);
  });

  it('the skip lane catches a rejected audit row the onTargetSelected way (rider: #572 follow-on 1)', async () => {
    const handlers = makeHandlers();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Mutant (no .catch on the onSkip addEntry): the rejection goes
      // unhandled and console.error never fires — the onTargetSelected
      // lane's `.catch((e) => { console.error("[CharActions] Error:", e); })`
      // idiom is the parity target.
      addEntry.mockRejectedValueOnce(new Error('log-down'));
      render(<Harness handlers={handlers} />);

      const picker = await openPicker(handlers);
      picker.onSkip();
      await flush();

      expect(errorSpy).toHaveBeenCalledWith('[CharActions] Error:', expect.any(Error));
    } finally {
      errorSpy.mockRestore();
    }
  });
});
