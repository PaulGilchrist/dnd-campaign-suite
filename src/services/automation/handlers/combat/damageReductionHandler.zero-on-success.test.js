// @maintained-by-ai 2026-10-15
// damageReductionHandler — ZERO-ON-SUCCESS (Intervene Shield) lane of the damageReduction quint.
// Owns handle() dispatch into handleZeroOnSuccess, the handleZeroOnSuccess-internal shield
// gate, the interveneShieldTriggerRefusal gate table, the floor(rawDamage/2) heal maths, and
// the ability_use + hp_change log composition. Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates (requiresShield / requiresShieldOrWeapon, hasShield internals) -> damageReductionHandler.test.js
//   - 'falling' trigger gate + reaction round latch (Slow Fall) -> damageReductionHandler.slow-fall.test.js
//   - flat/typed reduction, matchesTrigger, deflect heal/log/popup -> damageReductionHandler.normal.test.js
//   - damage-reduced-to-0 redirect modal (redirect / executeRedirect / redirectSaveDc) -> damageReductionHandler.redirect.test.js
//   - redirectAttack missile-throw leg (2014 ki→ranged attack) -> damageReductionHandler.missile-throw.test.js
// The internal shield gate is pinned WITHOUT the requiresShield flag so the outer equipment
// gate stays inert (its inertness is main's canon) — the refusal proves the inner gate fired.
// Turn-based only; no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
  resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  // BATCH-3 (:1110) additive: the redirectAttack missile-throw leg resolves
  // through these canonical d20/dice primitives — carried so the handler's
  // static imports bind (the leg itself is pinned in .missile-throw.test.js).
  rollD20: vi.fn(),
  rollDisadvantage: vi.fn(),
  rollExpressionDoubled: vi.fn(),
  canRollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './damageReductionHandler.js';
import * as logService from '../../../ui/logService.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import { readFileSync } from 'node:fs';
import { collectAutomationFromFeatures } from '../../../combat/automation/automationCollector.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makeAction(automation = {}) {
  return {
    name: 'Defensive Reaction',
    automation: {
      type: 'damage_reduction',
      effect: 'zero_on_success',
      ...automation,
    },
  };
}

// PlayerStats that satisfy handleZeroOnSuccess's internal shield gate.
function shieldHolder(overrides = {}) {
  return {
    name: 'TestHero',
    inventory: { equipped: ['Shield'] },
    equipment: [{ name: 'Shield', armor_category: 'Shield' }],
    ...overrides,
  };
}

// A lastAttack attackEvent that passes every interveneShieldTriggerRefusal gate.
// Overrides MERGE onto the valid default, so each row invalidates one field.
function validSaveEvent(overrides = {}) {
  return {
    rollType: 'save',
    targetName: 'TestHero',
    saveType: 'DEX',
    saveResult: 'success',
    rawDamage: 10,
    attackerName: 'Goblin',
    ...overrides,
  };
}

function armSave(overrides) {
  damageRollback.findLastAttack.mockResolvedValue({ attackEvent: validSaveEvent(overrides) });
}

// Refusal popups carry no automationType — handleZeroOnSuccess's inner gate and
// interveneShieldTriggerRefusal omit it, so this distinguishes them from the outer
// equipmentRefusal shape. The row census lives in expectRefusalRow: since tail-D
// every gate on this lane logs exactly one W13=A row before its popup.
function expectRefusal(result, description) {
  expect(result.type).toBe('popup');
  expect(result.payload.type).toBe('automation_info');
  expect(result.payload.name).toBe('Defensive Reaction');
  expect(result.payload.description).toBe(description);
  expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
}

// Exact one-row census for the fleet refusal row (W13=A tail-D): one
// '<feature-slug>_refused' row with the gated reason token + the framed why.
// Unfrozen clock ⇒ count + objectContaining (the main lane's PP35 idiom).
function expectRefusalRow(reason, why) {
  expect(logService.addEntry).toHaveBeenCalledTimes(1);
  expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
    type: 'automation',
    automationType: 'defensive_reaction_refused',
    reason,
    characterName: 'TestHero',
    description: `Defensive Reaction refused: ${why} Nothing spent.`,
  }));
}

function loggedEntries(type) {
  return logService.addEntry.mock.calls.map(([, entry]) => entry).filter(e => e.type === type);
}

function setupMocks() {
  logService.addEntry.mockResolvedValue({});
  damageRollback.findLastAttack.mockResolvedValue({ attackEvent: validSaveEvent() });
  damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
  // Pass-through heal: whatever amount reaches the heal is what comes back, so pins
  // exercise the real floor(rawDamage / 2) arithmetic rather than a fixed mock number.
  applyHealing.applyHealingToTarget.mockImplementation((_cs, _name, amount) =>
    Promise.resolve({ actualHeal: amount }),
  );
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageReductionHandler — zero_on_success (Intervene Shield)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setupMocks();
  });

  describe('internal shield gate', () => {
    it('refuses without a shield, before findLastAttack or any heal', async () => {
      // No requiresShield flag: the outer equipmentRefusal is inert, so this refusal can
      // only have come from handleZeroOnSuccess's own hasShield check.
      const ps = shieldHolder({ inventory: { equipped: [] }, equipment: [] });

      const result = await handle(makeAction(), ps, campaignName, null);

      expectRefusal(result, 'Defensive Reaction: You must be holding a Shield to use this Reaction.');
      expect(damageRollback.findLastAttack).not.toHaveBeenCalled();
      // W13=A tail-D: the inner gate now carries the fleet row (token REUSED
      // byte-exact from the outer equipmentRefusal shield leg).
      expectRefusalRow('no_shield_equipped', 'you must be holding a Shield to use this Reaction.');
    });
  });

  describe('interveneShieldTriggerRefusal gate table', () => {
    // Columns: label / record override / popup copy / W13=A reason token / row why
    // (the popup copy minus the feature prefix, first letter lowercased — the
    // handler derives it from the copy inside refuse()).
    const rows = [
      ['no lastAttack event', null, 'No recent attack or saving throw found.', 'no_recent_roll', 'no recent attack or saving throw found.'],
      ['not a saving throw', { rollType: 'attack' }, 'The last roll was not a saving throw.', 'not_a_saving_throw', 'the last roll was not a saving throw.'],
      ['holder not the target', { targetName: 'Ally' }, 'You were not the target of the last saving throw.', 'not_target_of_last_attack', 'you were not the target of the last saving throw.'],
      ['not a DEX save', { saveType: 'CON' }, 'The last saving throw was not a Dexterity save.', 'not_a_dexterity_save', 'the last saving throw was not a Dexterity save.'],
      ['save did not succeed', { saveResult: 'failure' }, 'The last saving throw did not succeed.', 'save_failed', 'the last saving throw did not succeed.'],
      ['no damage dealt', { rawDamage: 0 }, 'No damage was dealt by the last attack.', 'no_damage_dealt', 'no damage was dealt by the last attack.'],
    ];

    it.each(rows)('refuses when %s', async (_name, override, message, reason, why) => {
      damageRollback.findLastAttack.mockResolvedValue(
        override === null ? { attackEvent: null } : { attackEvent: validSaveEvent(override) },
      );

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expectRefusal(result, `Defensive Reaction: ${message}`);
      expectRefusalRow(reason, why);
    });

    it('first failing gate wins when several conditions fail', async () => {
      armSave({ rollType: 'attack', targetName: 'Ally', saveType: 'CON' });

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expect(result.payload.description).toBe('Defensive Reaction: The last roll was not a saving throw.');
      // W13=A tail-D: the row censuses the FIRST failing gate's token (rollType),
      // not the later target/saveType ones.
      expectRefusalRow('not_a_saving_throw', 'the last roll was not a saving throw.');
    });
  });

  describe('heal and logging', () => {
    it('heals half rawDamage and logs ability_use plus hp_change', async () => {
      const ps = shieldHolder({ computedStats: { currentHp: 20, maxHp: 50 } });
      armSave({ rawDamage: 20 });

      const result = await handle(makeAction(), ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.automationType).toBe('damage_reduction');
      expect(result.payload.description).toBe('Defensive Reaction: You interpose your shield and heal for 10 HP!');
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'TestHero',
        10,
        campaignName,
      );
      expect(loggedEntries('ability_use')).toEqual([
        expect.objectContaining({
          characterName: 'TestHero',
          abilityName: 'Defensive Reaction',
          // fixpass#325: the heal log interpolates the action's own name — this
          // fixture carries a CUSTOM name (stock row: 'Intervene Shield'), so
          // the pin proves the custom name reaches BOTH the abilityName field
          // and the description (the pre-fix hardcoded byte pinned the stock
          // name beside the custom abilityName — the coexistence defect).
          description: "TestHero used Defensive Reaction to heal for 10 HP after a successful Dexterity save against Goblin's attack.",
        }),
      ]);
      expect(loggedEntries('hp_change')).toEqual([
        expect.objectContaining({
          targetName: 'TestHero',
          delta: 10,
          currentHp: 20,
          maxHp: 50,
          isHealing: true,
          abilityName: 'Defensive Reaction',
        }),
      ]);
    });

    it('floors odd rawDamage', async () => {
      armSave({ rawDamage: 11 });

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'TestHero',
        5,
        campaignName,
      );
      expect(result.payload.description).toBe('Defensive Reaction: You interpose your shield and heal for 5 HP!');
    });

    it('uses primaryDamage fallback through the damage gate and the heal', async () => {
      armSave({ rawDamage: 0, primaryDamage: 16 });

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expect(result.payload.description).toBe('Defensive Reaction: You interpose your shield and heal for 8 HP!');
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'TestHero',
        8,
        campaignName,
      );
    });

    it('does not heal without a combat context but still logs the ability_use', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expect(result.payload.description).toBe('Defensive Reaction: You interpose your shield and heal for 0 HP!');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(loggedEntries('hp_change')).toHaveLength(0);
      expect(loggedEntries('ability_use')).toHaveLength(1);
    });

    it('does not throw when addEntry rejects (both log writes are caught)', async () => {
      logService.addEntry.mockRejectedValue(new Error('log save failed'));

      const result = await handle(makeAction(), shieldHolder(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(logService.addEntry).toHaveBeenCalledTimes(2);
    });
  });
});

// ── PP60 row 7 (fixpass#755) — the 5e Shield Master DISK ROW: data→collector→
// handler drill. The handler lane above is ruleset-agnostic (handle() dispatches
// on auto.effect === 'zero_on_success'; the interveneShieldTriggerRefusal gate
// table reads the SAVE record — rollType/saveType/saveResult — never the row),
// so this drill proves the 5e row's authored automation — mirroring the 2024
// Intervene Shield shape (2024/feats.json) — collects into the reactions bucket
// and is consumed by the SAME handle() path end-to-end. The retained benefit-2
// row (shield_bonus_to_saves / shield_ac_bonus — inert pending an equipped-
// shield AC lookup, which has no token precedent) must still collect unchanged.
describe('5e Shield Master disk row — zero_on_success consumption (PP60 row 7)', () => {
  const feats5e = JSON.parse(readFileSync('public/data/feats.json', 'utf8'));
  const shieldMaster = feats5e.find(f => f.index === 'shield-master');

  beforeEach(() => {
    vi.resetAllMocks();
    logService.addEntry.mockResolvedValue({});
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
    // Pass-through heal (the main suite's idiom): pins exercise the real
    // floor(rawDamage / 2) arithmetic.
    applyHealing.applyHealingToTarget.mockImplementation((_cs, _name, amount) =>
      Promise.resolve({ actualHeal: amount }),
    );
    damageRollback.findLastAttack.mockResolvedValue({ attackEvent: validSaveEvent() });
  });

  it('the row authors the zero_on_success automation mirroring the 2024 Intervene Shield shape', () => {
    const entries = Array.isArray(shieldMaster.automation) ? shieldMaster.automation : [shieldMaster.automation];
    expect(entries.find(a => a.effect === 'zero_on_success')).toMatchObject({
      type: 'damage_reduction',
      trigger: 'dex_save_for_half_damage_with_shield',
      effect: 'zero_on_success',
      reaction: true,
      saveType: 'DEX',
      requiresShield: true,
      casting_time: '1 reaction',
    });
  });

  it('collects the reaction entry + the retained passive, and handle() heals through the shared lane', async () => {
    const collected = collectAutomationFromFeatures([shieldMaster], shieldHolder());

    const zeroAction = collected.reactions.find(r => r.effect === 'zero_on_success');
    expect(zeroAction).toBeDefined();
    expect(zeroAction).toMatchObject({
      type: 'damage_reduction',
      trigger: 'dex_save_for_half_damage_with_shield',
      reaction: true,
      requiresShield: true,
    });

    // The array shape did not disturb the retained benefit-2 entry.
    const savesPassive = collected.passives.find(p => p.effect === 'shield_bonus_to_saves');
    expect(savesPassive).toBeDefined();
    expect(savesPassive.bonusExpression).toBe('shield_ac_bonus');

    armSave({ rawDamage: 20 });
    const result = await handle({ name: 'Shield Master', automation: zeroAction }, shieldHolder(), campaignName, null);

    expect(result.payload.description).toBe('Shield Master: You interpose your shield and heal for 10 HP!');
    expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'TestHero', 10, campaignName);
  });
});
