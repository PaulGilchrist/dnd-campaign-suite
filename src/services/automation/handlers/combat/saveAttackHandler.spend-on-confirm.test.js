// @maintained-by-ai 2026-12-19
// W10(a) SPEND ON CONFIRM split-lane contract (owner ruling 2026-12-19 BATCH
// 5 item 5 — the save-attack family): the PICKER routes (saveAttackHeal /
// setCondition / saveAttackAoe) GATE at handle() with ZERO writes — a
// cancelled pick wastes nothing — and spend through confirmSaveAttackPickerSpend
// at the picker's confirm leg (the bucket re-reads fresh: dwell-drain refuses
// honestly with zero spend). The IMMEDIATE routes (condition popup, effect
// popup, damage roll) keep their handle-time spend — pinned unchanged in
// saveAttackHandler.handle.test.js / handle-2.test.js (their fixtures ride the
// roll route); do not cross-remove those. Lane law mirrors
// zealousPresenceHandler's expendUseOrRage consumeUses flag and the
// celestialRevelationGates idiom. Pure logic through module-boundary mocks.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getAttackerTargetName: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
  resolveUses: vi.fn(),
  resolveScaling: vi.fn(),
}));

vi.mock('../../../maps/spellOverlayService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchSpellOverlays: vi.fn() };
});

// W13=A refusal rows (refusalLog.js) ride logService — mocked for call capture.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, confirmSaveAttackPickerSpend, hasSaveAttackPickerSpendLane } from './saveAttackHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Breath Weapon',
    automation: {
      type: 'save_attack',
      ...automation,
    },
  };
}

// Argument-keyed re-seed for getRuntimeValue: only the named runtime keys
// return their values, everything else reads null.
function seedRuntime(entries = {}) {
  runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
    Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null
  );
}

// The three picker-route fixtures — one per picker modal, each carrying a
// declared spend lane (the hasSaveAttackPickerSpendLane truth set).
const PICKER_FIXTURES = [
  {
    title: 'saveAttackAoe route (area damage + tracked uses)',
    automation: { shape: 'cone', damage: '1d8', usesMax: 1, recharge: 'short_rest' },
    modalName: 'saveAttackAoe',
    seed: { breathWeaponUses: 1 },
  },
  {
    title: 'setCondition route (condition + tracked uses with rage fallback)',
    automation: { shape: 'emanation_10_ft', conditionInflicted: 'frightened', uses: 1, resourceKey: 'intimidatingPresenceUses', recharge: 'long_rest_or_expend_rage' },
    modalName: 'setCondition',
    seed: { intimidatingPresenceUses: 1 },
  },
  {
    title: 'saveAttackHeal route (area heal + wild shape)',
    automation: { shape: 'sphere', damage: '2d6', healExpression: '2d6', resourceCost: 'wild_shape' },
    modalName: 'saveAttackHeal',
    seed: { wildShapeUses: 2 },
    ps: { class: { class_levels: [{ level: 5, wild_shape: 2 }] } },
  },
];

// ── Tests ──────────────────────────────────────────────────────

describe('saveAttackHandler - W10(a) spend-on-confirm split lane', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    rangeValidation.rangeToFeet.mockReturnValue(30);
    damageUtils.getCombatContext.mockResolvedValue({});
    damageUtils.getAttackerTargetName.mockReturnValue(null);
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('hasSaveAttackPickerSpendLane predicate', () => {
    it.each([
      { title: 'channel divinity', automation: { resourceCost: 'channel_divinity' }, expected: true },
      { title: 'wild shape', automation: { resourceCost: 'wild_shape' }, expected: true },
      { title: 'tracked uses (uses declared)', automation: { uses: 1 }, expected: true },
      { title: 'tracked uses (usesMax declared)', automation: { usesMax: 2 }, expected: true },
      { title: 'uses-less spell row (Grease/Web shape)', automation: { conditionInflicted: 'Prone', shape: 'square' }, expected: false },
      { title: 'uses-less damage row', automation: { damage: '1d8' }, expected: false },
      { title: 'spell_slot cost alone is not this handler\'s lane', automation: { resourceCost: 'spell_slot' }, expected: false },
    ])('is $title → $expected', ({ automation, expected }) => {
      expect(hasSaveAttackPickerSpendLane(makeAction(automation))).toBe(expected);
    });

    it('is inert for an automation-less action (the MonsterCardModal monster host shape)', () => {
      expect(hasSaveAttackPickerSpendLane({ name: 'Fire Breath', save_dc: 18 })).toBe(false);
      expect(hasSaveAttackPickerSpendLane(undefined)).toBe(false);
    });
  });

  describe('handle() GATES the picker routes with zero writes', () => {
    it.each(PICKER_FIXTURES)('$title opens its picker without spending', async ({ automation, modalName, seed, ps }) => {
      seedRuntime(seed);
      const action = makeAction(automation);

      const result = await handle(action, makePlayerStats(ps), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe(modalName);
      // ZERO-write census: the gate read the bucket but wrote nothing — the
      // cancelled pick (onClose/onSkip) leaves the resource intact.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('the picker-route refusal still fires at handle time (exhausted before the picker opens)', async () => {
      seedRuntime({ breathWeaponUses: 0 });
      const action = makeAction({ shape: 'cone', damage: '1d8', usesMax: 1, recharge: 'short_rest' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description: 'Breath Weapon has been used and cannot be used again until a Short Rest.',
          automation: action.automation,
        },
      });
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=A refusal row, zero spend.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'breath_weapon_refused',
        reason: 'no_uses_remaining',
      }));
    });
  });

  describe('confirmSaveAttackPickerSpend is the ONE spend leg', () => {
    it('spends the tracked uses exactly once and returns null when available', async () => {
      seedRuntime({ breathWeaponUses: 1 });
      const action = makeAction({ shape: 'cone', damage: '1d8', usesMax: 1, recharge: 'short_rest' });

      const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'cone');

      expect(refusal).toBeNull();
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'breathWeaponUses', 0, campaignName);
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('the picker-dwell drain refuses honestly at confirm with zero spend (W13=A row + popup)', async () => {
      // The bucket was 1 at handle() (gate passed, picker opened) and a
      // concurrent tab drained it while the picker dwelled.
      seedRuntime({ breathWeaponUses: 0 });
      const action = makeAction({ shape: 'cone', damage: '1d8', usesMax: 1, recharge: 'short_rest' });

      const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'cone');

      expect(refusal).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description: 'Breath Weapon has been used and cannot be used again until a Short Rest.',
          automation: action.automation,
        },
      });
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'breath_weapon_refused',
        reason: 'no_uses_remaining',
      }));
    });

    it('refuses loudly with zero writes when the stored uses bucket is corrupt at confirm (#18 NaN-GATE)', async () => {
      seedRuntime({ breathWeaponUses: 'abc' });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ shape: 'cone', damage: '1d8', usesMax: 1, recharge: 'short_rest' });

        const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'cone');

        expect(refusal.type).toBe('popup');
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[saveAttackHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:',
          'TestCaster', 'breathWeaponUses', 'abc',
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // A corrupt store is NOT a W13=A exhaustion row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('decrements Channel Divinity by 1 at confirm', async () => {
      seedRuntime({ channelDivinityCharges: 2 });
      const action = makeAction({ shape: 'cone', damage: '1d8', resourceCost: 'channel_divinity' });
      const ps = makePlayerStats({ level: 1, class: { class_levels: [{ level: 1, channel_divinity: 2 }] } });

      const refusal = await confirmSaveAttackPickerSpend(action, ps, campaignName, 'cone');

      expect(refusal).toBeNull();
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'channelDivinityCharges', 1, campaignName);
    });

    it('decrements Wild Shape by 1 at confirm and arms the area-duration expiration beside the decrement', async () => {
      seedRuntime({ wildShapeUses: 2 });
      const action = makeAction({ shape: 'sphere', damage: '2d6', healExpression: '2d6', resourceCost: 'wild_shape', duration: '1_minute_rounds' });
      const ps = makePlayerStats({ class: { class_levels: [{ level: 5, wild_shape: 2 }] } });

      const refusal = await confirmSaveAttackPickerSpend(action, ps, campaignName, 'sphere');

      expect(refusal).toBeNull();
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'wildShapeUses', 1, campaignName);
      // The expiration is part of the SPEND commit — it rides the confirm leg,
      // never the handle-time gate.
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'TestCaster',
        effects: [{ type: 'remove_active_buff', buffName: 'Breath Weapon' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('the wild-shape dwell drain refuses at confirm with zero spend', async () => {
      seedRuntime({ wildShapeUses: 0 });
      const action = makeAction({ shape: 'sphere', damage: '2d6', healExpression: '2d6', resourceCost: 'wild_shape' });
      const ps = makePlayerStats({ class: { class_levels: [{ level: 5, wild_shape: 2 }] } });

      const refusal = await confirmSaveAttackPickerSpend(action, ps, campaignName, 'sphere');

      expect(refusal.type).toBe('popup');
      expect(refusal.payload.description).toBe('Breath Weapon: Not enough Wild Shape uses remaining. 1 use required.');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('pays one Rage point at confirm when the uses are exhausted (long_rest_or_expend_rage)', async () => {
      seedRuntime({ intimidatingPresenceUses: 0, ragePoints: 3 });
      const action = makeAction({ shape: 'emanation_10_ft', conditionInflicted: 'frightened', uses: 1, resourceKey: 'intimidatingPresenceUses', recharge: 'long_rest_or_expend_rage' });

      const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'emanation_10_ft');

      expect(refusal).toBeNull();
      // zero-spend census: rage is the ONLY write.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'ragePoints', 2, campaignName);
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses with the compound row and zero writes when uses AND rage are both empty at confirm', async () => {
      seedRuntime({ intimidatingPresenceUses: 0, ragePoints: 0 });
      const action = makeAction({ shape: 'emanation_10_ft', conditionInflicted: 'frightened', uses: 1, resourceKey: 'intimidatingPresenceUses', recharge: 'long_rest_or_expend_rage' });

      const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'emanation_10_ft');

      expect(refusal.type).toBe('popup');
      expect(refusal.payload.description).toBe('Breath Weapon has been used and cannot be used again until a long rest.');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        reason: 'no_uses_remaining_no_rage_points',
      }));
    });

    it('is inert for an automation-less action (monster host) — zero reads, zero writes', async () => {
      const result = await confirmSaveAttackPickerSpend({ name: 'Fire Breath' }, { name: 'Ancient Red Dragon' }, campaignName, 'cone');

      expect(result).toBeNull();
      expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('is inert for a uses-less row (Grease/Web/Necrotic Shroud) — zero writes', async () => {
      seedRuntime({});
      const action = makeAction({ shape: 'square', conditionInflicted: 'Prone', duration: '1 minute' });

      const refusal = await confirmSaveAttackPickerSpend(action, makePlayerStats(), campaignName, 'square');

      expect(refusal).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('the immediate routes keep the handle-time spend (lane law)', () => {
    it('a damage roll (no picker) spends at handle time — the open IS the commit', async () => {
      seedRuntime({ breathWeaponUses: 1 });
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
      const action = makeAction({ damage: '1d6', usesMax: 1, recharge: 'short_rest' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('roll');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'breathWeaponUses', 0, campaignName);
    });
  });
});