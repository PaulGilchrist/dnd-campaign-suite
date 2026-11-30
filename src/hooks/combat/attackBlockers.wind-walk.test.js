// LANE WW2 W3 (owner dispatch 2026-11-30): gaseous-form ATTACK gate at the
// shared PC + GM-monster chokepoint (checkAttackBlockers ← useLoggedDiceRoll-
// Attack ← CharActions/MonsterCard lanes). Disk prose, both rulesets: "The
// only actions a target can take in this form are the Dash action or … revert"
// — an attack press by a gaseous attacker pops AND writes the W13=A
// wind_walk_refused row (reason gaseous_form_dash_or_revert_only). The five
// spatial blockers keep their pre-W13 type:'info' rows (pins here prove the
// family split, not a rewrite).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import * as runtimeState from '../runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { checkAttackBlockers } from './attackBlockers.js';

const CAMPAIGN = 'test-campaign';
const GASEOUS = 'Bard Bo';

function gaseousAnchor() {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (name === GASEOUS && key === 'windWalkForm') {
      return { phase: 'gaseous', direction: null, source: 'Druid Alice', restriction: 'dash_or_revert' };
    }
    return null;
  });
}

describe('WW2 W3 checkAttackBlockers — Wind Walk gaseous attacker gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('refuses the attack press: popup face + wind_walk_refused row (refusalLog family), returns true', () => {
    gaseousAnchor();
    const setPopupHtml = vi.fn();
    const addEntryParam = vi.fn();

    const blocked = checkAttackBlockers(GASEOUS, 'Bandit 1', CAMPAIGN, setPopupHtml, addEntryParam);

    expect(blocked).toBe(true);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'automation_info',
      name: 'Wind Walk',
      description: expect.stringContaining('only actions available are the Dash action or reverting to normal form'),
    }));
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'gaseous_form_dash_or_revert_only',
      characterName: GASEOUS,
      description: expect.stringContaining('Nothing spent.'),
    }));
    // The refusalLog lane owns the row — no second legacy info row.
    expect(addEntryParam).not.toHaveBeenCalled();
  });

  it('normal-form attacker passes the gate untouched (no anchor)', () => {
    const setPopupHtml = vi.fn();
    const blocked = checkAttackBlockers('Someone Else', 'Bandit 1', CAMPAIGN, setPopupHtml, vi.fn());
    expect(blocked).toBe(false);
    expect(setPopupHtml).not.toHaveBeenCalled();
  });

  it('reverted-to-normal attacker passes (restriction applies "in this form" only)', () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      name === GASEOUS && key === 'windWalkForm'
        ? { phase: 'reverted', direction: null, source: 'Druid Alice', restriction: 'dash_or_revert' }
        : null
    ));

    expect(checkAttackBlockers(GASEOUS, 'Bandit 1', CAMPAIGN, vi.fn(), vi.fn())).toBe(false);
  });
});
