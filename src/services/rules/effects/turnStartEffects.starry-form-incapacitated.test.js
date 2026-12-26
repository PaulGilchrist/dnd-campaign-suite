// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// SF2 lane (fix#48 NEW QUEUE, owner ruling 2026-11-30): the TURN-START
// incapacitated face of Starry Form. 2024 classes.json Starry Form row,
// verbatim: "It ends early if you dismiss it (no action required), have the
// Incapacitated condition, or use this feature again." The Incapacitated
// clause wires at the turn-start condition-watch seam
// (endStarryFormIfIncapacitated, turnStartEffects.js — Wrath of the Sea
// CLA-393 / Cloak of Shadows / Draconic Flight CLA-096 precedent family):
//   1. incapacitated holder → buff stripped by NAME (Dragon mode re-stamps
//      effect 'fly_speed_20_hover', so effect-keying would miss it), own
//      starry_form targetEffect stripped (other sources survive), the armed
//      ceiling-clock entry CANCELLED (foreign-source clock survives), one
//      exact dissolve log — then idempotent silence on the next turn start.
//   2. zero writes / zero logs when the holder is not incapacitated, and for
//      foreign-holder bait (no Starry Form buff of their own).
// Lane borders: the clock ARMS (revert-then-arm dedupe on re-choose) are
// owned by starryFormHandler.test.js + twinklingConstellationHandler.test.js
// (SF3); maturity/sweep seams by starryFormHandler.test.js (Q8 drain matrix);
// dismiss stays a manual GM removal (badge lane owns removal UI).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock surface = the direct imports of turnStartEffects.js EXCEPT two that
// run for real: guardianOfFaithHandler (inert — characters=[] yields no
// holders) and targetEffectsBucket (the canonical drain-to-evict writer over
// the mocked store, so deleteRuntimeKey eviction is observable, not mocked).
// Only applyTurnStartEffects dispatch + the incapacitated end-clauses run for
// real; every other collaborator is inert.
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
const holder = 'StarDruid';

// Base-form buff + Dragon-mode re-stamped buff (effect fly_speed_20_hover,
// name still 'Starry Form' — the ender is NAME-keyed on purpose).
const STARRY_BUFF = { name: 'Starry Form', effect: 'starry_form', constellation: 'Archer', duration: '10_minutes' };
const DRAGON_BUFF = { name: 'Starry Form', effect: 'fly_speed_20_hover', constellation: 'Dragon', duration: '10_minutes', flySpeed: 20 };
const UNRELATED_BUFF = { name: 'Barkskin', effect: 'barkskin' };

const STARRY_TE = { effect: 'starry_form', source: holder, target: holder, constellation: 'Archer', duration: '10_minutes' };
// Foreign bait: another caster's starry te + clock must survive byte-identical.
const OTHER_TE = { effect: 'starry_form', source: 'OtherDruid', target: 'OtherDruid', constellation: 'Chalice' };

// Arming shape of the handlers' ceiling clock (starryFormHandler.js
// addExpiration effects arm).
const starryClock = (source) => ({
  target: source,
  effects: [
    { type: 'remove_active_buff', buffName: 'Starry Form' },
    { type: 'remove_target_effect', effectKey: 'starry_form', source, target: source },
  ],
  appliedRound: 1,
  expiryRounds: 100,
  expireOnCreatureName: null,
  until: 'combat',
});

// Stateful store (#1307 recipe): writes land where the next run reads, so the
// exact-write budget and the recurrence row are honest.
function stubStore({ buffs = [], conditions = [], targetEffects = [], queue = null } = {}) {
  const store = { activeBuffs: buffs, activeConditions: conditions, targetEffects, queue };
  getRuntimeValue.mockImplementation((name, prop) => {
    if (name === 'campaign') return prop === 'targetEffects' ? store.targetEffects : null;
    if (prop === 'targetEffects') return store.targetEffects;
    if (prop === 'pendingExpirations') return name === holder ? store.queue : null;
    return store[prop] ?? null;
  });
  setRuntimeValue.mockImplementation((name, prop, value) => {
    if (name === 'campaign' && prop === 'targetEffects') store.targetEffects = value;
    else if (prop === 'pendingExpirations') store.queue = value;
    else store[prop] = value;
    return Promise.resolve();
  });
  // Drain-to-evict mirror: deleting the te key reads back as an empty bucket
  // (every consumer guards with `|| []`).
  deleteRuntimeKey.mockImplementation((name, prop) => {
    if (name === 'campaign' && prop === 'targetEffects') store.targetEffects = [];
    return Promise.resolve();
  });
  return store;
}

describe('SF2 endStarryFormIfIncapacitated turn-start lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // vitest-4 re-seed: the log promise the source .catch()es must survive clears.
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('ends the form at turn start: buff by name + own te + own clock stripped, foreign entries survive, exact dissolve log', async () => {
    const foreignClock = starryClock('OtherDruid');
    const ownClock = starryClock(holder);
    // Capitalised condition pins the guard's case-normalising read.
    const store = stubStore({
      buffs: [STARRY_BUFF, UNRELATED_BUFF],
      conditions: ['Incapacitated'],
      targetEffects: [STARRY_TE, OTHER_TE],
      queue: [foreignClock, ownClock],
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    // Exact write budget: buff lane + te lane + clock queue — three writes,
    // each with the survivors array, never a blanking [].
    expect(setRuntimeValue).toHaveBeenCalledTimes(3);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [UNRELATED_BUFF], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [OTHER_TE], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'pendingExpirations', [foreignClock], campaignName);
    expect(store.activeBuffs).toEqual([UNRELATED_BUFF]);
    expect(store.targetEffects).toEqual([OTHER_TE]);
    expect(store.queue).toEqual([foreignClock]);
    expect(store.queue[0]).toBe(foreignClock); // byte-identical survivor

    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: holder,
      abilityName: 'Starry Form',
      description: `${holder}'s Starry Form ended early due to the Incapacitated condition.`,
    });

    // Recurrence row: form already down — next turn start is fully silent.
    setRuntimeValue.mockClear();
    addEntry.mockClear();
    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('strips the Dragon-mode buff too (name-keyed: effect is re-stamped fly_speed_20_hover)', async () => {
    const store = stubStore({
      buffs: [DRAGON_BUFF],
      conditions: ['incapacitated'],
      targetEffects: [{ ...STARRY_TE, effect: 'starry_form', constellation: 'Dragon' }],
      queue: [],
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    expect(store.activeBuffs).toEqual([]);
    expect(store.targetEffects).toEqual([]);
    // Queue empty at the seam: nothing to trim, so no queue write fabricated.
    // setRuntimeValue sees only the activeBuffs write — the te drain evicts:
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(holder, 'pendingExpirations', expect.anything(), campaignName);
  });

  it.each([
    {
      // Everything armed (buff, own te, own clock) — only the condition is
      // missing: pins the condition guard's early return.
      label: 'holder is not incapacitated',
      buffs: [STARRY_BUFF, UNRELATED_BUFF],
      conditions: ['Poisoned'],
      targetEffects: [STARRY_TE],
      queue: [starryClock(holder)],
    },
    {
      // Incapacitated, but no Starry Form buff of their own: pins the
      // buff-presence guard's early return (foreign te bait must survive).
      label: 'foreign holder bait (incapacitated, no Starry Form buff of their own)',
      buffs: [UNRELATED_BUFF],
      conditions: ['Incapacitated'],
      targetEffects: [STARRY_TE, OTHER_TE],
      queue: [],
    },
  ])('leaves the form standing — $label (zero writes, zero logs)', async ({ buffs, conditions, targetEffects, queue }) => {
    const store = stubStore({ buffs, conditions, targetEffects, queue });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(store.activeBuffs).toEqual(buffs);
    expect(store.targetEffects).toEqual(targetEffects);
  });

  it('tolerates a corrupt (non-array) clock queue: buff still stripped, no throw, no fabricated queue write', async () => {
    const store = stubStore({
      buffs: [STARRY_BUFF],
      conditions: ['incapacitated'],
      targetEffects: [],
      queue: null,
    });

    await applyTurnStartEffects(holder, { turnStartEffects: [] }, campaignName, []);

    // Buff stripped, te absent (no te write fabricated), queue null (no queue
    // write fabricated).
    expect(store.activeBuffs).toEqual([]);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(holder, 'activeBuffs', [], campaignName);
  });
});
