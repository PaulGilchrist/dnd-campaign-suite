// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Leak pins for the damage-type-choice/skip window listeners in
// useCharActionsEventListeners (⚠ defect, maintenance ledger run2 #5,
// test-maintain-bugs.md:82). Pre-fix the effect registered both listeners
// with NO cleanup return: every re-render of an active popup stacked a fresh
// pair, stale closures survived dismissal/unmount, and a post-setPopupHtml(null)
// click re-rolled a dead choice. ONE lifecycle pin holds the corrected
// contract: a null popup registers nothing, an armed popup registers exactly
// one pair per event, dismissal removes with the exact added identities,
// reopen replaces (never stacks) with the FRESH closure state, and
// post-dismissal / post-unmount dispatches have zero handler effect. The
// rollDamage/setRuntimeValue argument SHAPES are pinned at the component seam
// in CharActions.events.test.jsx — not restated here.
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import useCharActionsEventListeners from './useCharActionsEventListeners.js';

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const CHOICE_EVENTS = ['damage-type-choice', 'damage-type-skip'];

function choicePopup(id) {
  return {
    type: 'damage_type_choice',
    name: `Blessed Strikes ${id}`,
    bonusFormula: '1d6',
    bonusRolls: [id],
    bonusTotal: id,
    usedKey: `used_key_${id}`,
    currentRound: 1,
    targetName: 'Goblin',
    attackerName: 'TestCharacter',
  };
}

// Harness: the popupHtml prop is the dismissal/reopen seam. Rerendering with
// a new popup value mirrors how setPopupHtml flows through DiceRollContext
// into CharActions and re-runs the effect under test.
function Harness({ popupHtml, handlers }) {
  useCharActionsEventListeners({ ...handlers, popupHtml });
  return null;
}

// Exact ledger: records every add/remove of the two choice events (delegating
// to the real implementation so dispatch still reaches live listeners) and
// tracks the net open count per event type.
function trackChoiceLedger() {
  const ledger = { adds: [], removes: [], open: {} };
  const realAdd = window.addEventListener.bind(window);
  const realRemove = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    if (CHOICE_EVENTS.includes(type)) {
      ledger.adds.push({ type, fn });
      ledger.open[type] = (ledger.open[type] || 0) + 1;
    }
    return realAdd(type, fn, opts);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
    if (CHOICE_EVENTS.includes(type)) {
      ledger.removes.push({ type, fn });
      ledger.open[type] = (ledger.open[type] || 0) - 1;
    }
    return realRemove(type, fn, opts);
  });
  return ledger;
}

const addsFor = (ledger, type) => ledger.adds.filter((l) => l.type === type);
const removesFor = (ledger, type) => ledger.removes.filter((l) => l.type === type);

function makeHandlers() {
  return {
    setPopupHtml: vi.fn(),
    setModalState: vi.fn(),
    rollDamage: vi.fn(),
    playerName: 'TestCharacter',
    campaignName: 'test-campaign',
    setRuntimeValue: vi.fn(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useCharActionsEventListeners damage-type-choice listener ledger', () => {
  it('null → armed → choose → dismiss → reopen → unmount: exact add/remove ledger, one live listener per event, no stale fire', async () => {
    const ledger = trackChoiceLedger();
    const handlers = makeHandlers();

    // Null popup: the effect guard registers NOTHING for the choice events.
    const view = render(<Harness popupHtml={null} handlers={handlers} />);
    expect(addsFor(ledger, 'damage-type-choice')).toHaveLength(0);
    expect(addsFor(ledger, 'damage-type-skip')).toHaveLength(0);

    // Arm: exactly one registration per event, never stacked.
    await act(async () => { view.rerender(<Harness popupHtml={choicePopup(1)} handlers={handlers} />); });
    expect(addsFor(ledger, 'damage-type-choice')).toHaveLength(1);
    expect(addsFor(ledger, 'damage-type-skip')).toHaveLength(1);
    expect(ledger.open['damage-type-choice']).toBe(1);
    expect(ledger.open['damage-type-skip']).toBe(1);

    // Choose on the live popup: rolls once, latches once, dismisses once.
    // (The rollDamage/setRuntimeValue argument shapes are pinned at the
    // component seam in CharActions.events.test.jsx — counts only here.)
    await act(async () => {
      window.dispatchEvent(new CustomEvent('damage-type-choice', { detail: { chosenType: 'Radiant' } }));
    });
    expect(handlers.rollDamage).toHaveBeenCalledTimes(1);
    expect(handlers.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(handlers.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(handlers.setPopupHtml).toHaveBeenCalledWith(null);

    // Dismissal applied (popupHtml -> null): BOTH listeners are removed with
    // the exact identities that were added. The :64 order bug is closed here —
    // by the time dismissal lands, the handler is gone, so a late click can
    // never fire a choice against a null popup.
    const addedChoice = addsFor(ledger, 'damage-type-choice')[0].fn;
    const addedSkip = addsFor(ledger, 'damage-type-skip')[0].fn;
    await act(async () => { view.rerender(<Harness popupHtml={null} handlers={handlers} />); });
    expect(removesFor(ledger, 'damage-type-choice').map((l) => l.fn)).toContain(addedChoice);
    expect(removesFor(ledger, 'damage-type-skip').map((l) => l.fn)).toContain(addedSkip);
    expect(ledger.open['damage-type-choice']).toBe(0);
    expect(ledger.open['damage-type-skip']).toBe(0);

    // Post-dismissal dispatch: zero handler effect.
    await act(async () => {
      window.dispatchEvent(new CustomEvent('damage-type-choice', { detail: { chosenType: 'Necrotic' } }));
      window.dispatchEvent(new CustomEvent('damage-type-skip'));
    });
    expect(handlers.rollDamage).toHaveBeenCalledTimes(1);
    expect(handlers.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(handlers.setPopupHtml).toHaveBeenCalledTimes(1);

    // Reopen: registers a FRESH pair (replace-not-stack) — still one live
    // listener per event type across the whole session.
    await act(async () => { view.rerender(<Harness popupHtml={choicePopup(2)} handlers={handlers} />); });
    expect(ledger.open['damage-type-choice']).toBe(1);
    expect(ledger.open['damage-type-skip']).toBe(1);

    // One dispatch fires exactly one handler, holding the FRESH closure state
    // (pre-fix, the stacked stale copy re-rolled popup1 here too).
    await act(async () => {
      window.dispatchEvent(new CustomEvent('damage-type-choice', { detail: { chosenType: 'Necrotic' } }));
    });
    expect(handlers.rollDamage).toHaveBeenCalledTimes(2);
    expect(handlers.rollDamage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Blessed Strikes 2', total: 2,
        context: expect.objectContaining({ damageType: 'Necrotic' }),
      })
    );

    // Unmount while the popup is STILL ARMED: ledger closes balanced — every
    // add has a matching remove.
    view.unmount();
    expect(ledger.open['damage-type-choice']).toBe(0);
    expect(ledger.open['damage-type-skip']).toBe(0);
    expect(addsFor(ledger, 'damage-type-choice')).toHaveLength(removesFor(ledger, 'damage-type-choice').length);
    expect(addsFor(ledger, 'damage-type-choice')).toHaveLength(2);
    expect(addsFor(ledger, 'damage-type-skip')).toHaveLength(removesFor(ledger, 'damage-type-skip').length);

    // Post-unmount dispatch of both events: zero handler effect — the stale
    // closures died with the sheet (restored intent of the deleted
    // post-unmount brittleness test, run2 #5, honestly pinned at the hook seam).
    await act(async () => {
      window.dispatchEvent(new CustomEvent('damage-type-choice', { detail: { chosenType: 'Radiant' } }));
      window.dispatchEvent(new CustomEvent('damage-type-skip'));
    });
    expect(handlers.rollDamage).toHaveBeenCalledTimes(2);
    expect(handlers.setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(handlers.setPopupHtml).toHaveBeenCalledTimes(2);
  });
});
