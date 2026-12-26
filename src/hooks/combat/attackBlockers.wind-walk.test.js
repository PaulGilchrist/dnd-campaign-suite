// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// LANE WW2 W3 (owner dispatch 2026-11-30): gaseous-form ATTACK gate at the
// shared PC + GM-monster chokepoint (checkAttackBlockers ← useLoggedDiceRoll-
// Attack ← CharActions/MonsterCard lanes; the hook tests mock this module, so
// this file is its only direct coverage). Disk prose, both rulesets: "The
// only actions a target can take in this form are the Dash action or … revert"
// — an attack press by a gaseous attacker pops AND writes the W13=A
// wind_walk_refused row (reason gaseous_form_dash_or_revert_only). The five
// spatial blockers keep their pre-W13 type:'info' rows (the refusal test below
// pins the family split: no second legacy row on this lane).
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

describe('WW2 W3 checkAttackBlockers — Wind Walk gaseous attacker gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('gaseous attacker: refuses the press — popup + wind_walk_refused row, no legacy info row', () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      name === GASEOUS && key === 'windWalkForm'
        ? { phase: 'gaseous', direction: null, source: 'Druid Alice', restriction: 'dash_or_revert' }
        : null
    ));
    const setPopupHtml = vi.fn();
    const legacyAddEntry = vi.fn();

    const blocked = checkAttackBlockers(GASEOUS, 'Bandit 1', CAMPAIGN, setPopupHtml, legacyAddEntry);

    expect(blocked).toBe(true);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'automation_info',
      name: 'Wind Walk',
      description: expect.stringContaining('only actions available are the Dash action or reverting to normal form'),
    }));
    // Refusal rides the W13=A refusalLog family, not the legacy spatial-blocker row.
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'gaseous_form_dash_or_revert_only',
      characterName: GASEOUS,
      description: expect.stringContaining('Nothing spent.'),
    }));
    expect(legacyAddEntry).not.toHaveBeenCalled();
  });

  it.each([
    ['no wind walk anchor', null],
    ['anchor in reverted phase', { phase: 'reverted', direction: null, source: 'Druid Alice', restriction: 'dash_or_revert' }],
  ])('non-gaseous attacker passes untouched: %s', (_label, form) => {
    if (form) {
      runtimeState.getRuntimeValue.mockImplementation((name, key) => (
        name === GASEOUS && key === 'windWalkForm' ? form : null
      ));
    }
    const setPopupHtml = vi.fn();
    const legacyAddEntry = vi.fn();

    expect(checkAttackBlockers(GASEOUS, 'Bandit 1', CAMPAIGN, setPopupHtml, legacyAddEntry)).toBe(false);
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(legacyAddEntry).not.toHaveBeenCalled();
  });
});