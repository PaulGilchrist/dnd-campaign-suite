// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: Phase 5 WEB consumer routing of expireStaleEffects (SP-126) — the
// dispatch seam from a carrier's turn-start sweep to processWebAreaSave.
// This lane owns ONLY the web-visible consequence: the '_web_<caster>'
// tracking read, the exact 5-ARG dispatch (caster, carrier, campaign,
// tracking mapName, roster-resolved targetStats — Option A of
// bug-zone-save-computedstats-bucket-has-no-producer), and the negative leg
// for saveDc-less tracking — the SOLE sweep-side pin of that guard disjunct
// (the handler-side twin lives in webAreaSaveHandler.areaSave.test.js). The
// two positive legs (no-roster undefined-stats / roster threading) are ONE
// parameterized contract, matching the stinking-cloud sibling idiom
// (expireStaleEffects.test.js SP-111 block). The shared
// processZoneTurnStartSaves helper's OTHER two negative branches — tracking
// swept (!tracking → continue) and te on another creature (target filter) —
// are NOT duplicated here: the SP-111 negative pair in
// expireStaleEffects.test.js pins the same branches through the same helper
// (2026-12-25 redundancy trim; the web-specific wiring that could diverge is
// pinned by this file's positive legs). Maturity arithmetic:
// expirationQueue.test.js (the twin expirations_expireStaleEffects.test.js
// delegates its arithmetic edges there); real-clear E2E: expireStaleEffects
// .test.js; save CONTENT (STR recurring save, already-Restrained skip, fire
// gap, handler-side tracking guards): webAreaSaveHandler.areaSave.test.js.
// saveType is NOT consumed by this lane (the handler is mocked); the fixture
// mirrors the real producer byte ('DEX', webAreaSaveHandler.js:201) even
// though the recurring save hardcodes 'STR' handler-side.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 2),
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/sleetStormHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(null),
  processSleetStormAreaSave: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../automation/handlers/spells/stinkingCloudHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(null),
  processStinkingCloudAreaSave: vi.fn().mockResolvedValue(null),
  applyStinkingCloudTurnEnd: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../automation/handlers/spells/webAreaSaveHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(null),
  processWebAreaSave: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../automation/handlers/spells/greaseAreaSaveHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(null),
  processGreaseAreaSave: vi.fn().mockResolvedValue(null),
}));

import { expireStaleEffects } from './expireStaleEffects.js';
import { processWebAreaSave } from '../../automation/handlers/spells/webAreaSaveHandler.js';
import { getRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveCreatureName, getCombatSummary } from '../../encounters/combatData.js';

const campaignName = 'test-campaign';

// The live web zone te written at cast, swept by the concentration break.
const WEB_TE = { target: 'Zombie 1', effect: 'web', source: 'TestCaster', dc: 19, duration: 'concentration' };
// Caster-side zone tracking produced at cast (`_web_<caster>`, SP-126).
const ZONE_TRACKING = { caster: 'TestCaster', saveDc: 19, saveType: 'DEX', mapName: 'Spider Nest' };
// Roster-resolved stats for the threading leg (the immunity gate's only
// stats source — the runtime `computedStats` bucket has no producer).
const HERO_STATS = { name: 'Hero', immunities: ['restrained'] };

// mockClear keeps implementations — explicitly reset the mutable seams so a
// seeded store or active name from a previous test can never leak into the
// next, then restore the neutral defaults the sweep expects.
function resetMocks() {
  vi.clearAllMocks();
  getAllStoreKeys.mockReset().mockReturnValue([]);
  getRuntimeValue.mockReset().mockReturnValue(null);
  processWebAreaSave.mockReset().mockResolvedValue(null);
  getActiveCreatureName.mockReset().mockReturnValue('Zombie 1');
  getCombatSummary.mockReset().mockReturnValue({
    creatures: [{ name: 'TestCaster' }, { name: 'Zombie 1' }, { name: 'Thug 1' }],
  });
}

function seedStore(values) {
  getRuntimeValue.mockImplementation((name, prop) => {
    const key = `${name}.${prop}`;
    return key in values ? values[key] : null;
  });
}

describe('expireStaleEffects — Phase 5 web turn-start recurring save (SP-126)', () => {
  beforeEach(resetMocks);

  it.each([
    {
      label: 'a monster carrier with no roster threaded — 5th arg undefined',
      activeName: 'Zombie 1',
      combat: [{ name: 'TestCaster' }, { name: 'Zombie 1' }, { name: 'Thug 1' }],
      characters: undefined,
      expectedStats: undefined,
    },
    {
      label: 'a player carrier — roster-resolved computedStats threaded into the 5th arg',
      activeName: 'Hero',
      combat: [{ name: 'TestCaster' }, { name: 'Hero' }],
      characters: [{ name: 'Hero', computedStats: HERO_STATS }],
      expectedStats: HERO_STATS,
    },
  ])('dispatches exactly one web area save for $label', async ({ activeName, combat, characters, expectedStats }) => {
    getActiveCreatureName.mockReturnValue(activeName);
    getCombatSummary.mockReturnValue({ creatures: combat });
    seedStore({
      'campaign.targetEffects': [{ ...WEB_TE, target: activeName }],
      'TestCaster._web_TestCaster': ZONE_TRACKING,
    });

    await expireStaleEffects(campaignName, undefined, characters);

    // the web-specific tracking key is read on the caster (`_web_<caster>`)
    expect(getRuntimeValue).toHaveBeenCalledWith('TestCaster', '_web_TestCaster', campaignName);
    // 5-arg dispatch: caster, carrier, campaign, tracking mapName,
    // roster-resolved targetStats (computedStats || character).
    expect(processWebAreaSave).toHaveBeenCalledTimes(1);
    expect(processWebAreaSave).toHaveBeenCalledWith('TestCaster', activeName, campaignName, 'Spider Nest', expectedStats);
  });

  // Sole sweep-side pin of the saveDc disjunct in the shared helper's guard
  // (`!zoneTracking || !zoneTracking.saveDc → continue`). The tracking-swept
  // and other-creature-target legs are owned by the SP-111 negative pair in
  // expireStaleEffects.test.js (same helper, same branches) — see header.
  it('does not fire a web save when the caster zone tracking carries no saveDc', async () => {
    getActiveCreatureName.mockReturnValue('Zombie 1');
    seedStore({
      'campaign.targetEffects': [WEB_TE],
      'TestCaster._web_TestCaster': { caster: 'TestCaster', saveType: 'DEX', mapName: 'Spider Nest' },
    });

    await expireStaleEffects(campaignName);

    expect(processWebAreaSave).not.toHaveBeenCalled();
  });
});
