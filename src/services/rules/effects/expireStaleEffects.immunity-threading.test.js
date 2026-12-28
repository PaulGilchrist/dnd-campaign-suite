// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:35:48
// Lane: END-TO-END zone-save immunity threading (Option A landing,
// bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23). This file
// runs the REAL expireStaleEffects sweep over the REAL zone handlers with the
// REAL playerIsImmuneToCondition rule (automationImmunities is NEVER mocked
// here) — the only mocked leaves are the runtime store, combat data, log,
// save-prompt listener and the handlers' write-side helpers. The chain it
// proves: characters array threaded into the sweep → per-target
// `computedStats || character` resolution → the immunity gate consumes it →
// a rules-derived immune PC is silently skipped at the real turn seam (no
// prompt, no log row, no write) while a non-immune control still arms AND its
// failed save commits Prone through the chain. Defect-incompatible with the
// pre-fix face (bucket read, zero producer → immune PCs prompted and
// conditioned): the immune carrier's silence is pinned on all three surfaces.
// Sibling pins (cited, not duplicated): sweep enumeration + already-prone
// skip + tracking-absent inertness — expirations_expireStaleEffects.test.js;
// 5th-arg dispatch pins — expireStaleEffects.test.js / .web / .grease;
// handler gate order + targetStats param consumption (rule MOCKED there) —
// {grease,sleet,web,stinking}AreaSave/.areaSave.test.js immunity trios;
// cast-time immunity (real rule, handle() lane) —
// sleetStormHandler.cast-immunity.test.js; caller threading —
// sseHandlers.zone-expiry-dedupe.test.jsx.
// Owner contract kept once, here: the runtime `computedStats` bucket has NO
// producer and the handlers' bucket reads are DELETED — the bucket-read pin
// below reddens if that read returns.
// No timers: zero setTimeout/setInterval/Date.now in this lane.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { getName: vi.fn((v) => String(v)) },
}));

vi.mock('../../ui/storage.js', () => ({
  default: { set: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
}));

// Phase 1/2 queue legs are owned by the maturity-sweep lanes; pinning the
// immunity chain does not need the clear side (mocking it also keeps the
// clearExpirationEffects import graph out of this file).
vi.mock('./expirationQueue.js', () => ({
  expireForCreature: vi.fn(),
  expireForTarget: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(() => 14),
  createSaveListener: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

// Handler import-side-effect isolation only (the recurring lanes never call
// these write helpers on the SUCCESS arm this test drives).
vi.mock('../expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../automation/handlers/spells/areaSpellUtils.js', () => ({
  spellNoticePopup: vi.fn((name, description) => ({ type: 'popup', payload: { name, description } })),
  resolveSelectedSpellTargets: vi.fn(() => []),
  registerSpellConcentration: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
}));

vi.mock('../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../combat/conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(),
}));

// NOTE: automationImmunities.js is deliberately NOT mocked — the whole point
// of this lane is the REAL rule consuming the threaded stats.

// ── Imports (real sweep + real handlers) ───────────────────────

import { expireStaleEffects } from './expireStaleEffects.js';
import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound, getActiveCreatureName, getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { getCombatContext } from '../../rules/combat/damageUtils.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Caster';
const IMMUNE = 'ImmuneHero';
const CONTROL = 'ControlBrute';

const ROSTER = [
  { name: CASTER, computedStats: { name: CASTER, immunities: [] } },
  // rules-derived immunity flowing through computedStats (the same shape
  // App.jsx getPlayerStats produces for the live FixtureLandDruid fixture)
  { name: IMMUNE, computedStats: { name: IMMUNE, immunities: ['prone'] } },
  // control: same call shape, NO immunity
  { name: CONTROL, computedStats: { name: CONTROL, immunities: [] } },
];

function seedStore(values) {
  getRuntimeValue.mockImplementation((name, prop) => {
    const key = `${name}.${prop}`;
    return key in values ? values[key] : null;
  });
}

describe('expireStaleEffects — end-to-end zone-save immunity threading (real handlers + real rule)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllStoreKeys.mockReturnValue([]);
    getCurrentCombatRound.mockReturnValue(3);
    getActiveCreatureName.mockReturnValue(CASTER);
    getCombatSummary.mockReturnValue({ creatures: [{ name: CASTER }] });
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: CASTER, type: 'player' },
        { name: IMMUNE, type: 'player' },
        { name: CONTROL, type: 'player' },
      ],
    });
    // FAILURE is the informative face for BOTH tests: the control side of the
    // discrimination commits observable state (Prone write) instead of
    // succeeding silently, and an immune carrier that ever reaches this mock
    // would leave writes behind — the immunity pins below redden either way.
    createSaveListener.mockReturnValue({
      promptId: 'threaded-save',
      promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
    });
  });

  it('sweep over a roster with a rules-immune player: immune carrier arms NOTHING (no prompt, no log row, no write), non-immune control arms and its failed save commits Prone', async () => {
    // Sleet Storm Phase 3 is target-side enumeration (one sweep processes BOTH
    // carriers), which makes it the tightest one-call discriminator between
    // the immune skip and the armed control. Tracking mirrors the sole
    // producer (sleetStormHandler.handle stamps saveType:'DEX'); the rules
    // byte stays absent — the settled 5e default.
    seedStore({
      [`${CASTER}._sleetStorm_${CASTER}`]: { saveDc: 14, saveType: 'DEX', mapName: 'Cave' },
      'campaign.targetEffects': [
        { effect: 'sleet_storm', source: CASTER, target: IMMUNE },
        { effect: 'sleet_storm', source: CASTER, target: CONTROL },
      ],
      [`${IMMUNE}.activeConditions`]: [],
      [`${CONTROL}.activeConditions`]: [],
    });

    await expireStaleEffects(CAMPAIGN, CASTER, ROSTER);

    // EXACTLY one arm — the non-immune control at the tracked DC. The immune
    // PC (prone immunity riding the threaded computedStats) is silently
    // skipped before the prompt lane.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: CONTROL, saveDc: 14 }));

    // zero log rows mention the immune carrier (no ability_use prompt row,
    // no save_result adjudication row) — while the control pair lands.
    expect(addEntry.mock.calls.every(([, entry]) => !JSON.stringify(entry).includes(IMMUNE))).toBe(true);
    expect(addEntry.mock.calls.some(([, entry]) => JSON.stringify(entry).includes(CONTROL))).toBe(true);

    // The failed control save commits Prone through the full chain — and the
    // immune carrier receives ZERO runtime writes (non-vacuous: writes exist,
    // none under the immune carrier).
    const writtenNames = setRuntimeValue.mock.calls.map(([name]) => name);
    expect(writtenNames).toContain(CONTROL);
    expect(writtenNames).not.toContain(IMMUNE);

    // the bucket is NEVER consulted for stats (one canonical shape — the
    // deleted bucket read may not return).
    expect(getRuntimeValue.mock.calls.every(([, key]) => key !== 'computedStats')).toBe(true);
  });

  it('the same sweep WITHOUT a roster still arms the control (roster-miss is not a skip — the real rule\'s undefined-stats guard answers false)', async () => {
    // No roster threaded: resolveTargetStats answers undefined, and the REAL
    // playerIsImmuneToCondition guard (`!playerStats → false`) lets the save
    // arm — a roster miss must never become an immunity skip. The sibling
    // handler lanes MOCK the rule, so the real guard is pinned only here.
    seedStore({
      [`${CASTER}._sleetStorm_${CASTER}`]: { saveDc: 14, saveType: 'DEX', mapName: 'Cave' },
      'campaign.targetEffects': [{ effect: 'sleet_storm', source: CASTER, target: CONTROL }],
      [`${CONTROL}.activeConditions`]: [],
    });

    await expireStaleEffects(CAMPAIGN, CASTER);

    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: CONTROL, saveDc: 14 }));
  });
});
