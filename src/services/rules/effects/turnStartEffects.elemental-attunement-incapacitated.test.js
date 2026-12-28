// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 17:52:37
// EA fu5 lane (fixpass#1128): the TURN-START incapacitated face of Elemental
// Attunement. 2024 classes.json EA row, verbatim: "The energy lasts for
// 10 minutes or until you have the Incapacitated condition." (PHB 2024,
// Warrior of the Elements, pp. 106-107). The Incapacitated clause wires at
// the turn-start condition-watch seam (endElementalAttunementIfIncapacitated,
// turnStartEffects.js — Wrath of the Sea CLA-393 / Cloak of Shadows /
// Draconic Flight CLA-096 / Starry Form SF2 precedent family):
//   1. incapacitated holder → primary flag nulled + the six dependent keys
//      clear-if-set + the three EA-derived buffs stripped by NAME + the
//      armed attunement clock CANCELLED (own-creature EA clocks only — a
//      foreign-monk EA clock AND a same-holder non-EA clock survive
//      byte-identical) + one exact end log — then idempotent silence on the
//      next turn start.
//   2. zero writes / zero logs when the holder is not incapacitated, and
//      when the attunement is not active (EA-shaped keys/queue as bait).
// Lane borders: the clock ARMS (activation commit + the release-effects
// shape) are owned by the ElementalAttunementModal tests (#1058);
// maturity/sweep seams by the expiration queue lanes; the per-hit benefits
// are attack-lane follow-ons.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock surface = the direct imports of turnStartEffects.js EXCEPT two that
// run for real: guardianOfFaithHandler (inert — characters=[] yields no
// holders) and targetEffectsBucket (the canonical drain-to-evict writer over
// the mocked store, so deleteRuntimeKey eviction is observable, not mocked —
// Starry-form test template). Only applyTurnStartEffects dispatch + the
// incapacitated end-clauses run for real; every other collaborator is inert.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(() => 1),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/handlers/spells/confusionTurnStartHandler.js', () => ({
  handleConfusionTurnStart: vi.fn(),
}));

vi.mock('./auraDamageService.js', () => ({
  applyAuraDamage: vi.fn(async () => {}),
  applyHolyNimbusDamage: vi.fn(async () => {}),
}));

vi.mock('./toppleCleanup.js', () => ({
  cleanUpToppleConditions: vi.fn(),
}));

vi.mock('../../encounters/monsterLegendaryUses.js', () => ({
  regainLegendaryUses: vi.fn(async () => {}),
}));

vi.mock('../../encounters/monsterRecharge.js', () => ({
  rollMonsterRecharges: vi.fn(async () => {}),
}));

vi.mock('../../rules/features/infernalWoundService.js', () => ({
  applyInfernalWoundBleedTurnStart: vi.fn(async () => {}),
}));

vi.mock('../features/constrictGrappleService.js', () => ({
  applyConstrictGrappleTurnStart: vi.fn(async () => {}),
}));

vi.mock('../features/whirlwindService.js', () => ({
  applyWhirlwindTurnStart: vi.fn(async () => {}),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { getName: (val) => String(val) },
}));

vi.mock('../../ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

import { applyTurnStartEffects } from './turnStartEffects.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const holder = 'ElementalMonk';

// The three EA-derived buffs (the modal release list's remove_active_buff
// names) + foreign bait that must survive byte-identical.
const STRIDE_BUFF = { name: 'Stride of the Elements', effect: 'ice_walk' };
const EPITOME_BUFF = { name: 'Elemental Epitome', effect: 'epitome_resistance', damageType: 'Lightning' };
const DESTRUCTIVE_BUFF = { name: 'Destructive Stride', effect: 'destructive_stride' };
const UNRELATED_BUFF = { name: 'Barkskin', effect: 'barkskin' };

// Arming shape of the modal's attunement clock (ElementalAttunementModal.jsx
// addExpiration effects arm — the full canonical deactivation set).
const eaClock = (source) => ({
  target: source,
  effects: [
    { type: 'clear_runtime_value', creatureName: source, key: 'elementalAttunementActive' },
    { type: 'remove_active_buff', buffName: 'Stride of the Elements' },
    { type: 'remove_active_buff', buffName: 'Elemental Epitome' },
    { type: 'remove_active_buff', buffName: 'Destructive Stride' },
    { type: 'clear_runtime_value', creatureName: source, key: 'elementalEpitomeActive' },
    { type: 'clear_runtime_value', creatureName: source, key: 'epitomeResistanceType' },
    { type: 'clear_runtime_value', creatureName: source, key: 'epitomeEmpoweredUsedRound' },
    { type: 'clear_runtime_value', creatureName: source, key: 'destructiveStrideActive' },
    { type: 'clear_runtime_value', creatureName: source, key: 'destructiveStrideDamageType' },
    { type: 'clear_runtime_value', creatureName: source, key: '_Destructive_Stride_usedRound' },
  ],
  appliedRound: 1,
  expiryRounds: 100,
  expireOnCreatureName: null,
  until: 'combat',
});

// Stateful store (#1307 recipe): writes land where the next run reads, so the
// exact-write budget and the recurrence row are honest.
function stubStore({ conditions = [], buffs = [], keys = {}, queue = null } = {}) {
  const store = { activeConditions: conditions, activeBuffs: buffs, queue, ...keys };
  getRuntimeValue.mockImplementation((name, prop) => {
    if (prop === 'targetEffects') return store.targetEffects ?? [];
    if (prop === 'pendingExpirations') return name === holder ? store.queue : null;
    return store[prop] ?? null;
  });
  setRuntimeValue.mockImplementation((name, prop, value) => {
    if (prop === 'pendingExpirations') store.queue = value;
    else store[prop] = value;
    return Promise.resolve();
  });
  // Drain-to-evict mirror: deleting the te key reads back as an empty bucket
  // (every consumer guards with `|| []`).
  deleteRuntimeKey.mockImplementation((name, prop) => {
    if (prop === 'targetEffects') store.targetEffects = [];
    return Promise.resolve();
  });
  return store;
}

describe('EA fu5 endElementalAttunementIfIncapacitated turn-start lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // vitest-4 re-seed: the log promise the source .catch()es must survive clears.
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('ends the attunement at turn start: flag + dependent keys + EA buffs stripped, own clock cancelled, foreign entries survive, exact end log', async () => {
    const foreignClock = eaClock('OtherMonk');
    // Real foreign shape on the SAME holder: the Clairvoyant Combatant clock
    // (ClairvoyantCombatantModal.jsx addExpiration) clears a different key on
    // the same queue — the matcher's key leg must not cancel it.
    const clairvoyantClock = {
      target: holder,
      effects: [
        { type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: holder, target: 'Orc' },
        { type: 'remove_active_buff', buffName: 'Clairvoyant Combatant' },
        { type: 'clear_runtime_value', creatureName: holder, key: 'clairvoyantCombatantTarget' },
      ],
      appliedRound: 1,
      expiryRounds: 10,
      expireOnCreatureName: null,
      until: 'combat',
    };
    const ownClock = eaClock(holder);
    // Capitalised condition pins the guard's case-normalising read.
    const store = stubStore({
      conditions: ['Incapacitated'],
      buffs: [STRIDE_BUFF, EPITOME_BUFF, DESTRUCTIVE_BUFF, UNRELATED_BUFF],
      keys: {
        elementalAttunementActive: true,
        elementalEpitomeActive: true,
        epitomeResistanceType: 'Lightning',
        epitomeEmpoweredUsedRound: { round: 3, activeCreature: holder },
        destructiveStrideActive: true,
        destructiveStrideDamageType: 'Fire',
        _Destructive_Stride_usedRound: { round: 3, targets: ['Goblin'] },
      },
      queue: [foreignClock, ownClock, clairvoyantClock],
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    // Exact write budget: flag + six dependent keys + buff lane + clock
    // queue — nine writes, each lane writing its survivors, never a blind
    // blank.
    expect(setRuntimeValue).toHaveBeenCalledTimes(9);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'elementalAttunementActive', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'elementalEpitomeActive', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'epitomeResistanceType', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'epitomeEmpoweredUsedRound', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'destructiveStrideActive', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'destructiveStrideDamageType', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, '_Destructive_Stride_usedRound', null, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [UNRELATED_BUFF], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'pendingExpirations', [foreignClock, clairvoyantClock], campaignName);
    expect(store.elementalAttunementActive).toBeNull();
    expect(store.activeBuffs).toEqual([UNRELATED_BUFF]);
    expect(store.queue).toEqual([foreignClock, clairvoyantClock]);
    expect(store.queue[0]).toBe(foreignClock); // byte-identical survivor
    expect(store.queue[1]).toBe(clairvoyantClock); // same-holder, different key — survivor

    // Exact log bytes of the Incapacitated end text.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: holder,
      abilityName: 'Elemental Attunement',
      description: `${holder}'s Elemental Attunement ended early due to the Incapacitated condition.`,
    });

    // Recurrence row: attunement already down — next turn start is fully silent.
    setRuntimeValue.mockClear();
    addEntry.mockClear();
    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it.each([
    {
      // Everything armed (flag, buffs, clock) — only the condition is
      // missing: pins the condition guard's early return.
      label: 'holder is not incapacitated',
      conditions: ['Poisoned'],
      buffs: [STRIDE_BUFF],
      keys: { elementalAttunementActive: true },
      queue: [eaClock(holder)],
    },
    {
      // Incapacitated, but the attunement is NOT active: pins the flag
      // guard's early return (EA-shaped keys/queue bait must survive —
      // a clock for an inactive attunement is owned by another seam).
      label: 'EA not active (incapacitated holder, EA-shaped bait)',
      conditions: ['Incapacitated'],
      buffs: [UNRELATED_BUFF],
      keys: { elementalEpitomeActive: true, epitomeResistanceType: 'Lightning' },
      queue: [eaClock(holder)],
    },
  ])('leaves the attunement standing — $label (zero writes, zero logs)', async ({ conditions, buffs, keys, queue }) => {
    const store = stubStore({ conditions, buffs, keys, queue });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(store.activeBuffs).toEqual(buffs);
  });

  it('writes only the flag when no dependent surface is set (no blind buff/queue writes)', async () => {
    stubStore({
      conditions: ['incapacitated'],
      buffs: [UNRELATED_BUFF],
      keys: { elementalAttunementActive: true },
      queue: [],
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    // Exactly ONE write — the flag; the buff lane removed nothing and the
    // empty queue trims to itself, so neither write is fabricated.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'elementalAttunementActive', null, campaignName);
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  it('tolerates a corrupt (null) clock queue: attunement still ends, no fabricated queue write', async () => {
    const store = stubStore({
      conditions: ['incapacitated'],
      buffs: [STRIDE_BUFF],
      keys: { elementalAttunementActive: true, elementalEpitomeActive: true },
      queue: null,
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    // flag + one dependent key + buff strip — three writes, queue untouched.
    expect(setRuntimeValue).toHaveBeenCalledTimes(3);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(holder, 'pendingExpirations', expect.anything(), campaignName);
    expect(store.elementalAttunementActive).toBeNull();
    expect(store.activeBuffs).toEqual([]);
  });
});
