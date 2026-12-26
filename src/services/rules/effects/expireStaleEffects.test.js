// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: direct-module + barrel-import entry-point face of expireStaleEffects
// with the CLEAR side LIVE (real expireForCreature/expireForTarget/
// clearExpirationEffects run — no mock on the clear path). Maturity truth
// table, dispatch-arg routing and rewrite payloads are owned by the twin
// expirations_expireStaleEffects.test.js which mocks the clear side to pin
// the sweep; here the sweep is proven end-to-end against the real handlers.
// Early exits are owned here (cited by expirations_applyAuraDamage.test.js).
// Cited BY: stinkingCloudHandler.areaSave.test.js (SP-111 consumer-side
// routing — the block at the bottom of this file). Sibling phase lanes:
// sleet seam — the twin + expireStaleEffects.immunity-threading.test.js;
// web — expireStaleEffects.web.test.js; grease — expireStaleEffects.grease
// .test.js. No-timers policy: the round is read ONLY through the
// getCurrentCombatRound seam; store fixtures use the exact-payload
// seedStore pattern (#1294).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/stinkingCloudHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(null),
  processStinkingCloudAreaSave: vi.fn().mockResolvedValue(null),
  applyStinkingCloudTurnEnd: vi.fn().mockResolvedValue(null),
}));

import { expireStaleEffects } from './expirations.js';
import { processStinkingCloudAreaSave } from '../../automation/handlers/spells/stinkingCloudHandler.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import {
  getCurrentCombatRound,
  getActiveCreatureName,
  getCombatSummary,
} from '../../encounters/combatData.js';

const KEY = 'pendingExpirations';

// mockClear keeps implementations — explicitly reset the mutable seams so a
// seeded store or normalizer from a previous test can never leak into the
// next, then restore the neutral defaults the sweep expects.
function resetMocks() {
  vi.clearAllMocks();
  getAllStoreKeys.mockReset().mockReturnValue([]);
  getRuntimeValue.mockReset().mockReturnValue(null);
  getCombatSummary.mockReset().mockReturnValue(null);
  getCurrentCombatRound.mockReset().mockReturnValue(2);
  getActiveCreatureName.mockReset().mockReturnValue('Goblin');
  utils.getName.mockReset().mockImplementation((v) => v);
}

function seedStore(values) {
  getRuntimeValue.mockImplementation((name, prop) => {
    const key = `${name}.${prop}`;
    return key in values ? values[key] : null;
  });
}

function seedActiveCombat(activeName, currentRound, creatures) {
  getCurrentCombatRound.mockReturnValue(currentRound);
  getActiveCreatureName.mockReturnValue(activeName);
  getCombatSummary.mockReturnValue({ creatures });
}

// ---------------------------------------------------------------------------
// Early exits — owned here (cited by expirations_applyAuraDamage.test.js).
// Nothing may read or write the store before the combat guards pass.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — early exits', () => {
  beforeEach(resetMocks);

  it.each([
    { name: 'null', value: null },
    { name: 'empty string', value: '' },
  ])('bails before any combat read when active creature name is $name', async ({ value }) => {
    getActiveCreatureName.mockReturnValue(value);

    await expireStaleEffects('MyCampaign');

    expect(getCombatSummary).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'null', summary: null },
    { name: 'not an object', summary: 'not-an-object' },
    { name: 'missing creatures', summary: {} },
    { name: 'with non-array creatures', summary: { creatures: 'not-an-array' } },
  ])('bails before any store read when the combat summary is $name', async ({ summary }) => {
    getCombatSummary.mockReturnValue(summary);

    await expireStaleEffects('MyCampaign');

    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Phase 1 — creature matching, with the CLEAR side LIVE: normalized names
// gate the sweep, raw names address the store, and the real
// clearExpirationEffects runs against the matured entry.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — creature matching (real clear)', () => {
  beforeEach(resetMocks);

  it('matches via getName but reads, clears and rewrites the queue under the raw name, skipping non-matching creatures', async () => {
    utils.getName.mockImplementation((v) => (v === 'goblin' ? 'Goblin' : v));
    seedActiveCombat('Goblin', 2, [{ name: 'Orc' }, { name: 'goblin' }]);
    const stale = {
      target: 'Human',
      effects: [{ type: 'stunned', condition: 'speed_halved' }],
      appliedRound: 1,
      expiryRounds: 1,
    };
    seedStore({ 'goblin.pendingExpirations': [stale] });

    await expireStaleEffects('MyCampaign');

    // raw-name store access; the non-matching Orc store is never touched
    expect(getRuntimeValue).toHaveBeenCalledWith('goblin', KEY);
    expect(getRuntimeValue).not.toHaveBeenCalledWith('Orc', KEY);
    // real clearExpirationEffects ran for the matured entry's target...
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'stunned_speedHalved', null, 'MyCampaign');
    // ...and the queue was rewritten empty under the raw name
    expect(setRuntimeValue).toHaveBeenCalledWith('goblin', KEY, [], 'MyCampaign');
  });

  it('touches no stores at all when no creature matches the active name', async () => {
    seedActiveCombat('Goblin', 2, [{ name: 'Orc' }, { name: 'Dragon' }]);

    await expireStaleEffects('MyCampaign');

    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Stale vs fresh sweep — real clear side, exact payloads. The mixed batch
// here proves the LIVE handlers keep fresh entries inert while the queue is
// rewritten with only the survivors; pure rewrite arithmetic is the twin's.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — stale vs fresh entries (real clear)', () => {
  beforeEach(resetMocks);

  it('clears only the matured entry via the real handlers and rewrites the queue with the exact survivor list', async () => {
    const stale = {
      target: 'Human',
      effects: [{ type: 'stunned', condition: 'speed_halved' }],
      appliedRound: 0,
      expiryRounds: 1,
    };
    const fresh = {
      target: 'Orc',
      effects: [{ type: 'advantage_on_target' }],
      appliedRound: 2,
      expiryRounds: 1,
    };
    seedActiveCombat('Goblin', 2, [{ name: 'Goblin' }]);
    seedStore({ 'Goblin.pendingExpirations': [stale, fresh] });

    await expireStaleEffects('MyCampaign');

    // matured entry cleared for real...
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'stunned_speedHalved', null, 'MyCampaign');
    // ...while the fresh entry's clear leg never ran
    expect(getRuntimeValue).not.toHaveBeenCalledWith('Goblin', '_advantageOn_Orc');
    // exactly one queue rewrite, carrying only the survivor
    const pendingWrites = setRuntimeValue.mock.calls.filter(
      (c) => c[0] === 'Goblin' && c[1] === KEY,
    );
    expect(pendingWrites).toEqual([['Goblin', KEY, [fresh], 'MyCampaign']]);
  });
});

// ---------------------------------------------------------------------------
// Self-targeted expirations — the Phase 2 cross-store scan (an entry stored
// on ANOTHER creature's queue but targeting the active creature fires
// whenever the target becomes active, regardless of who owns the entry) with
// the real condition clear running, plus the corrupt own-store normalization
// branch of expireForCreature.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — self-targeted expirations (real clear)', () => {
  beforeEach(() => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(4);
    getActiveCreatureName.mockReturnValue('RangerGirl');
  });

  it('expires an invisible condition stored on another creature\'s queue when the target becomes active', async () => {
    seedActiveCombat('RangerGirl', 4, [{ name: 'RangerGirl' }]);
    getAllStoreKeys.mockReturnValue(['Goblin']);
    seedStore({
      // RangerGirl's own queue is empty — the strip below can ONLY come from
      // the Phase 2 cross-store scan of Goblin's queue.
      'RangerGirl.pendingExpirations': [],
      'Goblin.pendingExpirations': [
        { target: 'RangerGirl', effects: [{ type: 'condition', condition: 'invisible' }], appliedRound: 3, expiryRounds: 1 },
      ],
      'RangerGirl.activeConditions': ['invisible'],
    });

    await expireStaleEffects('test-campaign');

    // Real condition clear ran for the cross-store entry's target via the
    // merged one-write strip lane (§5 MA-0809 law)...
    expect(setRuntimeObject).toHaveBeenCalledWith(
      'RangerGirl',
      { activeConditions: [] },
      'test-campaign'
    );
    // ...exactly one queue write in the whole sweep, rewriting the ENTRY
    // OWNER's queue empty (not the target's).
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', KEY, [], 'test-campaign');
  });

  it('normalizes the own corrupt store to [] without touching another creature\'s live store', async () => {
    seedActiveCombat('RangerGirl', 4, [{ name: 'RangerGirl' }]);
    getAllStoreKeys.mockReturnValue(['Goblin']);
    seedStore({
      // own store holds garbage — expireForCreature must rewrite it to []
      'RangerGirl.pendingExpirations': 'not-an-array',
      // Goblin owns a live entry targeting a third party — must survive
      'Goblin.pendingExpirations': [
        { target: 'Orc', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 3, expiryRounds: 2 },
      ],
    });

    await expireStaleEffects('test-campaign');

    // the ONLY write in the whole sweep is the own-store [] normalization
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', KEY, [], 'test-campaign');
  });
});

// ---------------------------------------------------------------------------
// SP-111 Stinking Cloud turn-start CON saves (Phase 4) — CITED BY
// stinkingCloudHandler.areaSave.test.js for consumer-side routing.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — SP-111 Stinking Cloud turn-start saves', () => {
  beforeEach(resetMocks);

  const CLOUD_TRACKING = { saveDc: 18, saveType: 'CON', radius: 20, mapName: 'Cave' };
  const HERO_STATS = { name: 'Hero', immunities: ['poisoned'] };

  // LIVE PIN: the immunity gate's ONLY stats source is the 5th dispatch arg
  // (the runtime `computedStats` bucket has no producer and its read is
  // deleted). A dropped thread or a bucket re-read fails the 5th-arg pin.
  it.each([
    {
      label: 'no roster threaded (monster carrier) — 5th arg undefined',
      activeName: 'Thug 1',
      characters: undefined,
      expectedStats: undefined,
    },
    {
      label: 'roster threaded — computedStats resolved into the 5th arg',
      activeName: 'Hero',
      characters: [{ name: 'Hero', computedStats: HERO_STATS }],
      expectedStats: HERO_STATS,
    },
  ])('forces a CON area save at the caster tracking DC/map: $label', async ({ activeName, characters, expectedStats }) => {
    seedActiveCombat(activeName, 2, [{ name: activeName }]);
    seedStore({
      'campaign.targetEffects': [{ target: activeName, effect: 'stinking_cloud', source: 'TestWizard', duration: 'concentration', dc: 18 }],
      'TestWizard._stinkingCloud_TestWizard': CLOUD_TRACKING,
    });

    await expireStaleEffects('test-campaign', undefined, characters);

    // 5-arg dispatch (Option A, bug-zone-save-computedstats-bucket-has-no-
    // producer): caster, carrier, campaign, tracking mapName, roster-resolved
    // targetStats.
    expect(processStinkingCloudAreaSave).toHaveBeenCalledTimes(1);
    expect(processStinkingCloudAreaSave).toHaveBeenCalledWith('TestWizard', activeName, 'test-campaign', 'Cave', expectedStats);
  });

  it.each([
    {
      name: 'the caster zone tracking is gone (cloud ended)',
      store: {
        'campaign.targetEffects': [{ target: 'Thug 1', effect: 'stinking_cloud', source: 'TestWizard', duration: 'concentration', dc: 18 }],
      },
    },
    {
      name: 'the live te sits on another creature, not the active one',
      store: {
        'campaign.targetEffects': [{ target: 'Rug', effect: 'stinking_cloud', source: 'TestWizard', duration: 'concentration', dc: 18 }],
        // tracking seeded ON PURPOSE: a target-filter regression would fire
        // the save off another creature's te instead of skipping it.
        'TestWizard._stinkingCloud_TestWizard': CLOUD_TRACKING,
      },
    },
  ])('does not force a CON save when $name', async ({ store }) => {
    seedActiveCombat('Thug 1', 2, [{ name: 'Thug 1' }]);
    seedStore(store);

    await expireStaleEffects('test-campaign');

    expect(processStinkingCloudAreaSave).not.toHaveBeenCalled();
  });
});