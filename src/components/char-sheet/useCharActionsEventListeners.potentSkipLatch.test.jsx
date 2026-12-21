// @maintained-by-ai 2026-12-18
// Regression pin (fixpass#567 SecondaryTargetModal skip-lane scan —
// LATCH-GAP FAMILY): the potent-spellcasting-temp-hp listener's onSkip is a
// COMMIT face — temp HP to SELF (setTempHp) + a roll audit row — and the
// picker's Skip/Escape lane calls it RAW (SecondaryTargetModal.jsx:444/:295;
// its dispatched latch tracks the CONFIRM dispatch only, the Skip face is
// never disabled during the skip window). A same-tick double-skip duplicated
// the temp-HP audit row (the #526 audit-dup class) + a redundant setTempHp
// write. The landed guard is a per-lane closure claim set SYNCHRONOUSLY before
// the commit; #519 verdict HOLD (every leg of the skip is synchronous — no
// await to release against; the modal unmounts at the flush and the closure
// dies with it; a fresh bus event builds a fresh closure).
// LATCH landed under owner escalation E2 (gated addendum 3); the FACE question
// then ruled W4(A) (SESSION 25 Wave 4): DESIGN confirmed — the HoH-idiom face
// (skipLabel `Grant to self` + zero-write onDismiss) landed on the config and
// is pinned in the face describe below. The 5e self-refusal rides the
// producer gate (tempHpExpression exists only on 2024 rows — the no-dispatch
// gate is pinned producer-side in
// useLoggedDiceRollDamage.potent-spell.test.js); the bus detail carries no
// rules field for a listener-side re-check. The latch pins here assert the
// commit economy ONLY (unchanged by the face ruling).
// Harness: hook seam (the .cleanup.test.jsx sibling pattern) — the modal
// config is captured from the setModalState mock; setModalState is a recorder,
// so the queued clear never unmounts the config: the same-tick double-press
// window is real (#553 deferred-promise discipline — the reachable lane; the
// Skip face is NOT disabled during the skip window, so the pin is honest).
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

// Harness: the hook registers the bus listeners; the handler config is read
// back through the setModalState recorder (same seam as the sibling cleanup
// ledger tests).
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
  it('a same-tick double-skip is inert: ONE temp-HP grant, ONE audit row', async () => {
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

describe('useCharActionsEventListeners - potent-spellcasting skip face (owner ruling W4(A), E2)', () => {
  it('the picker config carries the HoH-idiom face: `Grant to self` relabel + a zero-write onDismiss tier', async () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);

    const picker = await openPicker(handlers);
    // The commit face is honestly relabeled (HoH idiom: `Heal self`) — a
    // press is never a misread dismiss.
    expect(picker.skipLabel).toBe('Grant to self');

    // Zero-write dismiss: the tier only clears the modal lane — no temp-HP
    // write, no audit row. The picker's Escape lane prefers onDismiss (the
    // component law pinned in
    // modals/shared/SecondaryTargetModal.escape-dismiss.test.jsx), so this
    // tier is what makes Escape = Cancel instead of the raw face's commit.
    picker.onDismiss();
    expect(handlers.setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
    expect(setTempHp).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});
