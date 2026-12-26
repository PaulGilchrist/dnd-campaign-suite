// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: Phase 6 GREASE consumer routing of expireStaleEffects — the dispatch
// seam from a carrier's turn-start sweep to processGreaseAreaSave (owner
// decision 2026-11-19 "WIRE IT": the SP-056 recurring lane was pending-wired
// — processGreaseAreaSave had ZERO production callers — and now runs through
// the shared processZoneTurnStartSaves helper, exactly like the
// stinking-cloud/web lanes).
// This file owns ONLY the Phase 6 wiring pin: the 'grease' effectKey filter,
// the '_grease_<caster>' tracking read on te.source, and the exact 5-arg
// dispatch (caster, carrier, campaign, tracking mapName, roster-resolved
// targetStats — the immunity gate's ONLY stats source; the runtime
// `computedStats` bucket has no producer). The two positive legs (no-roster
// undefined-stats / roster threading) are ONE parameterized contract,
// matching the web sibling idiom (expireStaleEffects.web.test.js).
// NOT duplicated here — covered elsewhere, cited per no-duplicate policy:
// the shared helper's negative guard branches (tracking swept, tracking
// without saveDc, te on another creature / no live te) are pinned by the web
// sibling's negative trio against the SAME processZoneTurnStartSaves code;
// save CONTENT (DEX recurring save, already-Prone skip, in-area check,
// immunity consumption) by greaseAreaSaveHandler.areaSave.test.js;
// end-to-end stats threading through the real handlers + real immunity rule
// by expireStaleEffects.immunity-threading.test.js; the cast-side te/tracking
// writers by greaseAreaSaveHandler.handle.test.js; clock-clear consumption by
// clearExpirationEffects.grease-sleet-zone-expiry.test.js.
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
import { processGreaseAreaSave } from '../../automation/handlers/spells/greaseAreaSaveHandler.js';
import { getRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveCreatureName, getCombatSummary } from '../../encounters/combatData.js';

const campaignName = 'test-campaign';

// Caster-side zone tracking produced at cast (`_grease_<caster>`).
const ZONE_TRACKING = { caster: 'TestCaster', saveDc: 15, saveType: 'DEX', mapName: 'Battle Map' };
// Roster-resolved stats for the threading leg (the immunity gate's only
// stats source — the runtime `computedStats` bucket has no producer).
const HERO_STATS = { name: 'Hero', immunities: ['prone'] };

// mockClear keeps implementations — explicitly reset the mutable seams so a
// seeded store or active name from a previous test can never leak into the
// next, then restore the neutral defaults the sweep expects.
function resetMocks() {
  vi.clearAllMocks();
  getAllStoreKeys.mockReset().mockReturnValue([]);
  getRuntimeValue.mockReset().mockReturnValue(null);
  processGreaseAreaSave.mockReset().mockResolvedValue(null);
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

describe('expireStaleEffects — Phase 6 grease turn-start recurring save', () => {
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
  ])('dispatches exactly one grease area save for $label', async ({ activeName, combat, characters, expectedStats }) => {
    getActiveCreatureName.mockReturnValue(activeName);
    getCombatSummary.mockReturnValue({ creatures: combat });
    // The live grease zone te written at cast (stampGreaseZoneEffects).
    seedStore({
      'campaign.targetEffects': [{ target: activeName, effect: 'grease', source: 'TestCaster', dc: 15, duration: '1_minute' }],
      'TestCaster._grease_TestCaster': ZONE_TRACKING,
    });

    await expireStaleEffects(campaignName, undefined, characters);

    // the grease-specific tracking key is read on the caster (`_grease_<caster>`)
    expect(getRuntimeValue).toHaveBeenCalledWith('TestCaster', '_grease_TestCaster', campaignName);
    // 5-arg dispatch (Option A, bug-zone-save-computedstats-bucket-has-no-
    // producer): caster, carrier, campaign, tracking mapName, roster-resolved
    // targetStats (computedStats || character).
    expect(processGreaseAreaSave).toHaveBeenCalledTimes(1);
    expect(processGreaseAreaSave).toHaveBeenCalledWith('TestCaster', activeName, campaignName, 'Battle Map', expectedStats);
  });
});
