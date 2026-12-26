// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: the expireStaleEffects WIRING face + the applyTurnStartEffects turn-seam
// clears owned here. The round-arithmetic truth table itself (the >= boundary,
// Infinity/missing-rounds corruption rows) is owned by expirationQueue.test.js;
// pinned HERE is that expireStaleEffects DRIVES the real expirationQueue through
// the getCurrentCombatRound seam: survives/expires rows carrying the exact
// clear-dispatch contract (full multi-type batch, whole array, 5-arg entry
// ride-along) and the queue rewrite, the expireOnCreatureName seam (operator is
// strict `>`), no-Date.now determinism, and quiet error recovery. Real-clear
// E2E + mixed-batch survivor rewrite: expireStaleEffects.test.js; per-type
// clear internals: clearExpirationEffects*.test.js; sleet targetStats threading
// E2E (the computedStats-preference owner): expireStaleEffects.immunity-threading
// .test.js; sleet handler internals + gate order: sleetStormHandler.areaSave
// .test.js (which cites this file for the enumeration seam — caster-skip,
// prone-skip, tracking-absent inertness). applyTurnStartEffects lanes owned
// here (cited by the applyTurnStartEffects.test.js header): cloak_of_shadows
// incapacitated strip, Topple prone boundary (currentRound >= appliedRound + 1
// via the real toppleCleanup), Wild Magic "end of your next turn" expiry,
// once-per-turn flag clears (the portentUsedThisTurn row is owned by
// turnStartEffects_additional.test.js). Wild Magic CURRENT-turn filter lives in
// the expireStaleEffects lane below. FT-082 te option-scoping:
// turnStartEffects_additional.test.js. Original :275 cite preserved: "damage
// application is tested in applyAuraDamage.test.js" (plus
// turnStartEffects_innerRadiance.test.js and expirations_applyAuraDamage
// .test.js — innerRadiance aura damage is NOT this lane; the vacuous
// innerRadiance probe that stood here was removed).
// No-timers policy: the round is read ONLY through the getCurrentCombatRound
// seam — determinism proven by the negative test below.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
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
  getCurrentCombatRound: vi.fn(),
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// Consequence routing is pinned here; the real per-type switch is owned by
// clearExpirationEffects*.test.js lanes.
vi.mock('./clearExpirationEffects.js', () => ({
  clearExpirationEffects: vi.fn(),
  // §15 mock-surface: NB-1 registerExpiryLegHandler (lane B 2026-11-29).
  registerExpiryLegHandler: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/sleetStormHandler.js', () => ({
  processSleetStormAreaSave: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../automation/handlers/spells/stinkingCloudHandler.js', () => ({
  processStinkingCloudAreaSave: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../automation/handlers/spells/webAreaSaveHandler.js', () => ({
  processWebAreaSave: vi.fn().mockResolvedValue(undefined),
}));

// Inert under these fixtures (no matching turnStartEffects entries); mocked
// only to keep the import chain off unrelated services.
vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => (typeof expr === 'number' ? expr : 1)),
}));
vi.mock('../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));
vi.mock('../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));
vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));
vi.mock('../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));
vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

import { expireStaleEffects } from './expireStaleEffects.js';
import { applyTurnStartEffects, KEY } from './turnStartEffects.js';
import { clearExpirationEffects } from './clearExpirationEffects.js';
import { processSleetStormAreaSave } from '../../automation/handlers/spells/sleetStormHandler.js';
import { addEntry } from '../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound, getActiveCreatureName, getCombatSummary } from '../../encounters/combatData.js';

const CAMPAIGN = 'test-campaign';

// mockClear keeps implementations — reset the mutable seams so a throwing or
// seeded stub from a previous test can never leak into the next.
function resetMocks() {
  vi.clearAllMocks();
  getRuntimeValue.mockReset().mockReturnValue(null);
  getCombatSummary.mockReset().mockReturnValue(null);
  getCurrentCombatRound.mockReset();
  getActiveCreatureName.mockReset();
}

function seedStore(values) {
  getRuntimeValue.mockImplementation((name, prop) => {
    const key = `${name}.${prop}`;
    return key in values ? values[key] : null;
  });
}

function seedActiveCombat(activeName, currentRound) {
  getCurrentCombatRound.mockReturnValue(currentRound);
  getActiveCreatureName.mockReturnValue(activeName);
  getCombatSummary.mockReturnValue({ creatures: [{ name: activeName }] });
}

// ---------------------------------------------------------------------------
// Queue maturity WIRING — expireStaleEffects (real) driving the real
// expirationQueue: the round flows in through the getCurrentCombatRound seam,
// the matured entry dispatches its FULL effects batch, the queue is rewritten.
// Arithmetic edges (Infinity, missing/NaN rounds) are pinned in
// expirationQueue.test.js; the Infinity design-hold also rides the creature-
// seam test below (its hold phase fails if Infinity ever matures at the round
// seam).
// ---------------------------------------------------------------------------
describe('expireStaleEffects — queue maturity wiring (round seam)', () => {
  beforeEach(() => {
    resetMocks();
    seedActiveCombat('Caster', 3);
  });

  it.each([
    { label: 'survives one round before the expiry round', appliedRound: 3, expiryRounds: 2, currentRound: 4, expires: false },
    { label: 'expires on the exact expiry round (operator >=, honestly pinned)', appliedRound: 3, expiryRounds: 2, currentRound: 5, expires: true },
  ])('$label', async ({ appliedRound, expiryRounds, currentRound, expires }) => {
    // Multi-type batch on purpose: the expiry row pins the WHOLE-ARRAY dispatch
    // contract — one clearExpirationEffects call carrying every effect leg,
    // with the entry riding along as the 5th arg.
    const entry = {
      target: 'Orc',
      effects: [
        { type: 'condition', condition: 'restrained' },
        { type: 'remove_target_effect', effect: 'slow', source: 'Caster' },
      ],
      appliedRound,
      expiryRounds,
      expireOnCreatureName: null,
    };
    seedActiveCombat('Caster', currentRound);
    seedStore({ 'Caster.pendingExpirations': [entry] });

    await expireStaleEffects(CAMPAIGN, 'Caster');

    if (expires) {
      expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
      expect(clearExpirationEffects).toHaveBeenCalledWith(entry.effects, 'Orc', 'Caster', CAMPAIGN, entry);
      expect(setRuntimeValue).toHaveBeenCalledWith('Caster', KEY, [], CAMPAIGN);
    } else {
      expect(clearExpirationEffects).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
  });

  it('matures on the expireOnCreatureName seam with strict > — holds on the applied round itself, fires the round after', async () => {
    const entry = { target: 'Orc', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 3, expiryRounds: Infinity, expireOnCreatureName: 'Caster' };
    seedActiveCombat('Caster', 3);
    seedStore({ 'Caster.pendingExpirations': [entry] });

    await expireStaleEffects(CAMPAIGN, 'Caster');
    expect(clearExpirationEffects).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    resetMocks();
    seedActiveCombat('Caster', 4);
    seedStore({ 'Caster.pendingExpirations': [entry] });

    await expireStaleEffects(CAMPAIGN, 'Caster');
    expect(clearExpirationEffects).toHaveBeenCalledWith(entry.effects, 'Orc', 'Caster', CAMPAIGN, entry);
    expect(setRuntimeValue).toHaveBeenCalledWith('Caster', KEY, [], CAMPAIGN);
  });

  it('is deterministic — the round comes from the getCurrentCombatRound seam only, never Date.now', async () => {
    const nowSpy = vi.spyOn(Date, 'now');
    seedActiveCombat('Caster', 4);
    seedStore({ 'Caster.pendingExpirations': [{ target: 'Orc', effects: [], appliedRound: 3, expiryRounds: 2, expireOnCreatureName: null }] });

    await expireStaleEffects(CAMPAIGN, 'Caster');

    expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);
    expect(nowSpy).not.toHaveBeenCalled();
    nowSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Sleet Storm recurring turn-start DEX saves (Phase 3) — the enumeration seam
// (sleetStormHandler.areaSave.test.js cites this file for it): caster-skip,
// prone-skip, tracking-absent inertness, 5-arg dispatch. Stats threading is
// owned end-to-end by expireStaleEffects.immunity-threading.test.js.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — Sleet Storm recurring saves', () => {
  beforeEach(() => {
    resetMocks();
    seedActiveCombat('Caster', 3);
  });

  it('forces the area save at the caster tracking DC/map for live targets, skipping the caster itself', async () => {
    seedStore({
      'Caster._sleetStorm_Caster': { saveDc: 14, mapName: 'Cave' },
      'campaign.targetEffects': [
        { effect: 'sleet_storm', source: 'Caster', target: 'Orc' },
        { effect: 'sleet_storm', source: 'Caster', target: 'Caster' },
      ],
      'Orc.activeConditions': [],
    });

    await expireStaleEffects(CAMPAIGN, 'Caster');

    expect(processSleetStormAreaSave).toHaveBeenCalledTimes(1);
    // 5-arg dispatch (Option A, bug-zone-save-computedstats-bucket-has-no-
    // producer): caster, target, campaign, tracking mapName, roster-resolved
    // targetStats — undefined here (no characters threaded).
    expect(processSleetStormAreaSave).toHaveBeenCalledWith('Caster', 'Orc', CAMPAIGN, 'Cave', undefined);
  });

  it('skips a target that is already prone (no re-save)', async () => {
    seedStore({
      'Caster._sleetStorm_Caster': { saveDc: 14, mapName: 'Cave' },
      'campaign.targetEffects': [{ effect: 'sleet_storm', source: 'Caster', target: 'Orc' }],
      'Orc.activeConditions': ['prone', 'fatigued'],
    });

    await expireStaleEffects(CAMPAIGN, 'Caster');

    expect(processSleetStormAreaSave).not.toHaveBeenCalled();
  });

  it('is inert when the caster has no sleet storm tracking (spell ended)', async () => {
    seedStore({
      'campaign.targetEffects': [{ effect: 'sleet_storm', source: 'Caster', target: 'Orc' }],
      'Orc.activeConditions': [],
    });

    await expireStaleEffects(CAMPAIGN, 'Caster');

    expect(processSleetStormAreaSave).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Wild Magic Surge "end of your current turn" filter (Phase 1 side of
// expireStaleEffects). "end of your next turn" is owned by the
// applyTurnStartEffects lane below.
// ---------------------------------------------------------------------------
describe('expireStaleEffects — Wild Magic current-turn surge filter', () => {
  beforeEach(() => {
    resetMocks();
    seedActiveCombat('Wild Mage', 3);
  });

  it('drops "end of your current turn" entries (case/whitespace tolerant) and writes nothing when no entry matches', async () => {
    seedStore({
      'Wild Mage.wildMagicSurgeEffects': [
        { duration: ' End Of Your Current Turn ', type: 'surged' },
        { duration: '1 minute', type: 'keep_me' },
      ],
    });

    await expireStaleEffects(CAMPAIGN, 'Wild Mage');

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Wild Mage',
      'wildMagicSurgeEffects',
      [{ duration: '1 minute', type: 'keep_me' }],
      CAMPAIGN,
      true,
    );

    // No-match pass: the filter's byte-parity guard — the store is not
    // rewritten when nothing was dropped.
    seedStore({
      'Wild Mage.wildMagicSurgeEffects': [{ duration: '1 minute', type: 'keep_me' }],
    });

    await expireStaleEffects(CAMPAIGN, 'Wild Mage');

    const surgeWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === 'wildMagicSurgeEffects');
    expect(surgeWrites).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Error recovery
// ---------------------------------------------------------------------------
describe('expireStaleEffects — error recovery', () => {
  it('resolves quietly with zero writes when getCombatSummary throws', async () => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(5);
    getActiveCreatureName.mockReturnValue('Goblin');
    getCombatSummary.mockImplementation(() => { throw new Error('summary offline'); });

    await expect(expireStaleEffects(CAMPAIGN)).resolves.toBeUndefined();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// applyTurnStartEffects — cloak of shadows ends early when incapacitated
// (lane cited by applyTurnStartEffects.test.js header)
// ---------------------------------------------------------------------------
describe('applyTurnStartEffects — cloak_of_shadows', () => {
  beforeEach(() => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(2);
  });

  it('strips the buff and Invisible condition, clears the invisibility key, and logs when incapacitated', async () => {
    seedStore({
      'TestCharacter.activeBuffs': [{ effect: 'cloak_of_shadows' }, { effect: 'other' }],
      'TestCharacter.activeConditions': ['invisible', 'incapacitated', 'fatigued'],
    });

    await applyTurnStartEffects('TestCharacter', { turnStartEffects: [] }, CAMPAIGN);

    expect(setRuntimeValue).toHaveBeenCalledWith('TestCharacter', 'activeBuffs', [{ effect: 'other' }], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestCharacter', 'activeConditions', ['incapacitated', 'fatigued'], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_activeInvisibility_TestCharacter', null, CAMPAIGN);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestCharacter',
      abilityName: 'Cloak of Shadows',
    }));
  });

  it('leaves the cloak standing when not incapacitated (zero writes)', async () => {
    seedStore({
      'TestCharacter.activeBuffs': [{ effect: 'cloak_of_shadows' }],
      'TestCharacter.activeConditions': ['fatigued'],
    });

    await applyTurnStartEffects('TestCharacter', { turnStartEffects: [] }, CAMPAIGN);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// applyTurnStartEffects — Topple prone cleanup boundary (currentRound >=
// appliedRound + 1, via the real toppleCleanup)
// ---------------------------------------------------------------------------
describe('applyTurnStartEffects — topple prone boundary', () => {
  beforeEach(() => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(2);
  });

  it.each([
    { label: 'clears prone on the exact expiry round (2 >= 1 + 1)', appliedRound: 1, expires: true },
    { label: 'keeps prone before the expiry round (2 >= 2 + 1 is false)', appliedRound: 2, expires: false },
  ])('$label', async ({ appliedRound, expires }) => {
    seedStore({
      'campaign.targetEffects': [{ effect: 'topple', target: 'Orc', appliedRound }],
      'Orc.activeConditions': ['prone', 'poisoned'],
    });

    await applyTurnStartEffects('TestCharacter', { turnStartEffects: [] }, CAMPAIGN);

    if (expires) {
      expect(setRuntimeValue).toHaveBeenCalledWith('Orc', 'activeConditions', ['poisoned'], CAMPAIGN);
      expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    } else {
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
  });
});

// ---------------------------------------------------------------------------
// applyTurnStartEffects — Wild Magic next-turn surge expiry. BOTH consumers run
// in one invocation: "start of your next turn" pre-handler-loop and "end of
// your next turn" post-loop (turnStartEffects.js) — all three authored surge
// durations (wild-magic-surge.json) now have a pinned consumer.
// ---------------------------------------------------------------------------
describe('applyTurnStartEffects — Wild Magic next-turn surge expiry', () => {
  beforeEach(() => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(2);
  });

  it('removes "start of your next turn" AND "end of your next turn" surge effects at next-turn start, keeping others', async () => {
    // The static seed store means both calls filter the SAME seed — each write
    // proves its call's duration text: write #1 dropped only the 'start' row,
    // write #2 dropped only the 'end' row; the '1 minute' row survives both.
    seedStore({
      'TestCharacter.wildMagicSurgeEffects': [
        { duration: 'start of your next turn', type: 'start_row' },
        { duration: 'end of your next turn', type: 'end_row' },
        { duration: '1 minute', type: 'keep_me' },
      ],
    });

    await applyTurnStartEffects('TestCharacter', { turnStartEffects: [] }, CAMPAIGN);

    const surgeWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === 'wildMagicSurgeEffects');
    expect(surgeWrites).toEqual([
      ['TestCharacter', 'wildMagicSurgeEffects', [{ duration: 'end of your next turn', type: 'end_row' }, { duration: '1 minute', type: 'keep_me' }], CAMPAIGN, true],
      ['TestCharacter', 'wildMagicSurgeEffects', [{ duration: 'start of your next turn', type: 'start_row' }, { duration: '1 minute', type: 'keep_me' }], CAMPAIGN, true],
    ]);
  });
});

// ---------------------------------------------------------------------------
// applyTurnStartEffects — once-per-turn flag clears (clearFlagIfSet seam).
// The portentUsedThisTurn clear row is owned by
// turnStartEffects_additional.test.js.
// ---------------------------------------------------------------------------
describe('applyTurnStartEffects — once-per-turn flag clears', () => {
  beforeEach(() => {
    resetMocks();
    getCurrentCombatRound.mockReturnValue(2);
  });

  it.each([
    { flag: '_recklessAttack_offeredThisTurn', value: true, clears: true },
    { flag: 'piercerPunctureUsedThisTurn', value: true, clears: true },
    { flag: '_Savage_Attacker_usedRound', value: true, clears: true },
    { flag: 'piercerPunctureUsedThisTurn', value: null, clears: false },
  ])('clears $flag to null when set: $clears', async ({ flag, value, clears }) => {
    seedStore({ [`TestCharacter.${flag}`]: value });

    await applyTurnStartEffects('TestCharacter', { turnStartEffects: [] }, CAMPAIGN);

    const flagWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === flag);
    if (clears) {
      expect(flagWrites).toEqual([['TestCharacter', flag, null, CAMPAIGN]]);
    } else {
      expect(flagWrites).toEqual([]);
    }
  });
});