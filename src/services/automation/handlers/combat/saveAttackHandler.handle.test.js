// @maintained-by-ai 2026-11-27
// Deterministic unit contract for handle()'s resource-cost
// consumption and variable damage/shape resolution (channel divinity & wild shape
// refusal popups, optionDetails merging, area-effect expiration, AoE-modal overlay
// lane incl. the awaited-getCombatContext regression pin). Pure logic
// through module-boundary mocks; stable unless runtime keys, popup copy, modal
// names, or payload shape change. isExhausted() booleans live in
// saveAttackHandler.exhausted.test.js; heal/condition/effect/damage-roll routing
// in saveAttackHandler.handle-2.test.js — do not cross-remove.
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
  setRuntimeObject: vi.fn().mockResolvedValue(undefined),
  getAllStoreKeys: vi.fn(() => []),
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

// overlayTargetId is a pure string parser — keep it REAL so the overlay-id
// round-trip (armed targetName → id looked up in fetched rows) is exercised;
// only the network fetch is mocked.
vi.mock('../../../maps/spellOverlayService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchSpellOverlays: vi.fn() };
});

// W13=A refusal rows (refusalLog.js) ride logService — mocked for call capture.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './saveAttackHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
import * as spellOverlayService from '../../../maps/spellOverlayService.js';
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

// Argument-keyed re-seed for getRuntimeValue (no call-order *Once chains):
// only the named runtime keys return their values, everything else reads null.
// Option key for 'Breath Weapon' is '_Breath_Weapon_option' (applyOptionDetails).
function seedRuntime(entries = {}) {
  runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
    Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null
  );
}

// Full-shape AoE modal expectation shared by the shape/option routing tests.
function expectAoeModal(result, action, playerStats, overrides = {}) {
  expect(result).toEqual({
    type: 'modal',
    modalName: 'saveAttackAoe',
    payload: {
      action,
      playerStats,
      campaignName,
      shape: 'cone',
      range: 30,
      damage: '1d8',
      damageType: '',
      saveType: 'DEX',
      saveDc: 13,
      dcSuccess: 'half',
      activeOverlay: null,
      ...overrides,
    },
  });
}

// ── Tests ──────────────────────────────────────────────────────

describe('saveAttackHandler - handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    rangeValidation.rangeToFeet.mockReturnValue(30);
    damageUtils.getCombatContext.mockResolvedValue({});
    damageUtils.getAttackerTargetName.mockReturnValue(null);
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('handle - variable damage type', () => {
    it.each([
      { title: 'from subrace when variable', damageType: 'variable', subrace: { damage_resistance: 'fire' }, expected: 'fire' },
      { title: 'explicit kept despite subrace', damageType: 'lightning', subrace: { damage_resistance: 'fire' }, expected: 'lightning' },
      { title: 'variable kept when no subrace damage_resistance', damageType: 'variable', subrace: undefined, expected: 'variable' },
    ])('resolves damage type $title', async ({ damageType, subrace, expected }) => {
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [5, 5], modifier: 0 });

      const ps = makePlayerStats(subrace ? { race: { subrace } } : {});
      const result = await handle(makeAction({ damageType, damage: '2d6' }), ps, campaignName, null);

      expect(result.type).toBe('roll');
      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d6');
      expect(result.payload.contextConfig).toEqual({
        damageType: expected,
        saveDc: 13,
        saveType: 'DEX',
        dcSuccess: 'none',
        attackerName: 'TestCaster',
        conditionInflicted: null,
        shape: '',
      });
    });
  });

  describe('handle - variable shape resolution', () => {
    it.each([
      { title: 'without optionDetails', options: {} },
      // hasOptions but nothing chosen yet → still the cone fallback
      { title: 'with unchosen optionDetails', options: { hasOptions: true, optionDetails: { line: { shape: 'line' } } } },
    ])('falls back to cone for variable shape $title', async ({ options }) => {
      const action = makeAction({ shape: 'variable', damage: '1d8', ...options });
      const ps = makePlayerStats();

      const result = await handle(action, ps, campaignName, null);

      expectAoeModal(result, action, ps);
    });

    it('merges the chosen optionDetails over the base automation', async () => {
      seedRuntime({ _Breath_Weapon_option: 'line' });
      // The merged option overrides BOTH the variable shape and the base damage.
      const action = makeAction({
        shape: 'variable',
        damage: '1d8',
        hasOptions: true,
        optionDetails: {
          cone: { shape: 'cone' },
          line: { shape: 'line', damage: '6d6' },
        },
      });
      const ps = makePlayerStats();

      const result = await handle(action, ps, campaignName, null);

      expectAoeModal(result, action, ps, { shape: 'line', damage: '6d6', dcSuccess: 'none' });
    });
  });

  describe('handle - AoE modal overlay lane (awaited getCombatContext)', () => {
    // buildAoeModal must AWAIT getCombatContext (async damageUtils export) before
    // reading the attacker cs row target: without the await `cs` is a Promise,
    // getAttackerTargetName resolves nothing, and payload.activeOverlay is always
    // null — the overlay picker lane silently degrades to the fallback face.
    // Regression pin for bug-saveattackhandler-aoe-modal-missing-await-getcombatcontext.
    it('ships the live overlay row by reference on activeOverlay', async () => {
      const cs = { creatures: [{ name: 'TestCaster', targetName: 'overlay-zz1' }] };
      const overlay = { id: 'zz1', shape: 'sphere', startGridX: 4, startGridY: 4, radiusFt: 20 };
      damageUtils.getCombatContext.mockResolvedValue(cs);
      damageUtils.getAttackerTargetName.mockImplementation((ctx) => ctx === cs ? 'overlay-zz1' : null);
      spellOverlayService.fetchSpellOverlays.mockResolvedValue([overlay]);

      const result = await handle(makeAction({ shape: 'cone', damage: '1d8' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('saveAttackAoe');
      // The RESOLVED context (not a pending Promise) is handed to the reader,
      // and the real overlayTargetId parsed exactly one id from it.
      expect(damageUtils.getAttackerTargetName).toHaveBeenCalledWith(cs, 'TestCaster');
      expect(spellOverlayService.fetchSpellOverlays).toHaveBeenCalledTimes(1);
      expect(spellOverlayService.fetchSpellOverlays).toHaveBeenCalledWith(campaignName);
      // The overlay ships BY REFERENCE — identity, not a copy.
      expect(result.payload.activeOverlay).toBe(overlay);
    });

    it('ships activeOverlay null when the armed id matches no live row', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'TestCaster', targetName: 'overlay-gone' }] });
      damageUtils.getAttackerTargetName.mockReturnValue('overlay-gone');
      spellOverlayService.fetchSpellOverlays.mockResolvedValue([]);

      const result = await handle(makeAction({ shape: 'cone', damage: '1d8' }), makePlayerStats(), campaignName, null);

      expect(result.modalName).toBe('saveAttackAoe');
      expect(result.payload.activeOverlay).toBe(null);
    });

    it('ships activeOverlay null for a non-overlay-armed attacker without fetching', async () => {
      damageUtils.getAttackerTargetName.mockReturnValue('Victim One');

      const result = await handle(makeAction({ shape: 'cone', damage: '1d8' }), makePlayerStats(), campaignName, null);

      expect(result.modalName).toBe('saveAttackAoe');
      expect(result.payload.activeOverlay).toBe(null);
      expect(spellOverlayService.fetchSpellOverlays).not.toHaveBeenCalled();
    });
  });

  describe('handle - resource cost refusal and consumption', () => {
    // NOTE: consumeChannelDivinity looks up class data POSITIONALLY at
    // class_levels[level - 1], so those fixtures use level 1 with the entry at
    // index 0 (wild shape fixtures resolve via find by level).
    it.each([
      {
        title: 'no channel divinity charges',
        ps: { level: 1, class: { class_levels: [{ level: 1, channel_divinity: 2 }] } },
        automation: { resourceCost: 'channel_divinity' },
        seed: { channelDivinityCharges: 0 },
        description: 'No Channel Divinity charges remaining.',
        refusal: { reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' },
      },
      {
        title: 'insufficient wild shape uses (singular copy)',
        ps: { class: { class_levels: [{ level: 5, wild_shape: 1 }] } },
        automation: { resourceCost: 'wild_shape' },
        seed: { wildShapeUses: 0 },
        description: 'Breath Weapon: Not enough Wild Shape uses remaining. 1 use required.',
        refusal: { reason: 'not_enough_wild_shape_uses', why: 'not enough Wild Shape uses remaining (1 use required).' },
      },
      {
        title: 'doubleEmanation requires 2 uses (plural copy)',
        ps: { class: { class_levels: [{ level: 5, wild_shape: 2 }] } },
        automation: { resourceCost: 'wild_shape', doubleEmanation: true },
        seed: { wildShapeUses: 1 },
        description: 'Breath Weapon: Not enough Wild Shape uses remaining. 2 uses required.',
        refusal: { reason: 'not_enough_wild_shape_uses', why: 'not enough Wild Shape uses remaining (2 uses required).' },
      },
    ])('refuses with full popup and spends nothing when $title', async ({ ps: psOverrides, automation, seed, description, refusal }) => {
      seedRuntime(seed);

      const action = makeAction(automation);
      const result = await handle(action, makePlayerStats(psOverrides), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description,
          automation: action.automation,
        },
      });
      // zero-spend census: refusal halts before any write or roll
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      // W13=A (owner ruling 2026-11-30): one table-visible breath_weapon_refused row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'breath_weapon_refused',
        reason: refusal.reason,
        characterName: 'TestCaster',
        abilityName: 'Breath Weapon',
        description: `Breath Weapon refused: ${refusal.why} Nothing spent.`,
      }));
      addEntry.mockClear();
    });

    it.each([
      {
        title: 'channel divinity decrements by 1',
        ps: { level: 1, class: { class_levels: [{ level: 1, channel_divinity: 2 }] } },
        automation: { resourceCost: 'channel_divinity' },
        seed: { channelDivinityCharges: 2 },
        key: 'channelDivinityCharges',
        written: 1,
      },
      {
        title: 'wild shape decrements by 1',
        ps: { class: { class_levels: [{ level: 5, wild_shape: 2 }] } },
        automation: { resourceCost: 'wild_shape' },
        seed: { wildShapeUses: 2 },
        key: 'wildShapeUses',
        written: 1,
      },
      {
        title: 'doubleEmanation wild shape decrements by 2',
        ps: { class: { class_levels: [{ level: 5, wild_shape: 3 }] } },
        automation: { resourceCost: 'wild_shape', doubleEmanation: true },
        seed: { wildShapeUses: 3 },
        key: 'wildShapeUses',
        written: 1,
      },
    ])('$title and is the only runtime write', async ({ ps: psOverrides, automation, seed, key, written }) => {
      seedRuntime(seed);
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      await handle(makeAction(automation), makePlayerStats(psOverrides), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', key, written, campaignName);
    });
  });

  describe('handle - area-effect duration expiration', () => {
    it.each([
      {
        title: 'minute-clause duration converts to the finite ladder clock (D6=A canonical)',
        shape: 'cone',
        duration: '1_minute_rounds',
        expected: {
          attackerName: 'TestCaster',
          targetName: 'TestCaster',
          effects: [{ type: 'remove_active_buff', buffName: 'Breath Weapon' }],
          campaignName,
          // LANE G4 (owner ruling D6=A, 2026-11-29 — parseDurationRounds
          // RETIRED): the authored byte routes straight through the CANONICAL
          // ladder parser clauseDurationClock (zoneDurationClock.js:84-
          // 90) — the G1 interim backfill (0-sentinel → convert) is collapsed.
          // '1_minute_rounds' converts to FINITE rounds:10 + the DERIVED
          // sweepClassForRounds marker ('combat' at 10 rounds). Drain matrix
          // (fix#41/#43): a 'combat' clock drains at EVERY seam (initiative
          // roll, short rest, long rest) or at maturity appliedRound+10 —
          // whichever seam hits first.
          rounds: 10,
          until: 'combat',
        },
        drainSeams: { newCombat: true, shortRest: true, longRest: true },
        maturityRound: 10,
      },
      {
        title: 'underscore-suffixed area shape with explicit rounds',
        shape: 'emanation_30ft',
        duration: '2_rounds',
        expected: {
          attackerName: 'TestCaster',
          targetName: 'TestCaster',
          effects: [{ type: 'remove_active_buff', buffName: 'Breath Weapon' }],
          campaignName,
          rounds: 2,
        },
      },
      { title: 'non-area shape', shape: 'single_target', duration: '2_rounds', expected: null },
      { title: 'unparseable duration', shape: 'cone', duration: 'invalid', expected: null },
    ])('sets expiration only for area shape + parseable duration ($title)', async ({ shape, duration, expected, drainSeams, maturityRound }) => {
      seedRuntime({ wildShapeUses: 2 });
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = makeAction({ resourceCost: 'wild_shape', shape, duration });
      await handle(action, makePlayerStats({ class: { class_levels: [{ level: 5, wild_shape: 2 }] } }), campaignName, null);

      // LANE G4 pin: an AUTHORED byte that yields no canonical clock must go
      // LOUD-no-clock (the 'invalid' row); parsed rows and the non-area row
      // (guard returns before any clock math) stay silent.
      if (expected || shape === 'single_target') {
        expect(errSpy).not.toHaveBeenCalledWith(expect.stringContaining('saveAttackHandler:duration-unparseable'));
      } else {
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('saveAttackHandler:duration-unparseable'));
      }
      errSpy.mockRestore();

      if (expected) {
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith(expected);
        if (drainSeams) {
          // Real-table drain matrix (fix#41/#43 house pattern).
          const row = { target: 'TestCaster', effects: [{ type: 'remove_active_buff', buffName: 'Breath Weapon' }], appliedRound: 7, expiryRounds: maturityRound, expireOnCreatureName: null, until: expected.until };
          expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(drainSeams.newCombat);
          expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(drainSeams.shortRest);
          expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(drainSeams.longRest);
          expect(processExpirationList([row], 7 + maturityRound - 1, 'TestCaster', campaignName, 'Nobody'))
            .toEqual({ processed: [row], expiredCount: 0, changed: false });
          expect(processExpirationList([row], 7 + maturityRound, 'TestCaster', campaignName, 'Nobody'))
            .toEqual({ processed: [], expiredCount: 1, changed: true });
        }
      } else {
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      }
    });

    it('D6=A LOUD error, NO clock armed, when the authored byte names no canonical clause', async () => {
      // Day-scale text ('special_day') parses through NEITHER canonical
      // parser (clauseDurationClock matches minute|hour clauses only,
      // clauseDurationRounds matches finite counts only) → never fabricate a
      // clock (MA-1215): loud error + no expiration entry armed. Lane G4
      // flipped this pin off the retired parseDurationRounds 0-sentinel route.
      seedRuntime({ wildShapeUses: 2 });
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = makeAction({ resourceCost: 'wild_shape', shape: 'cone', duration: 'special_day' });
      await handle(action, makePlayerStats({ class: { class_levels: [{ level: 5, wild_shape: 2 }] } }), campaignName, null);

      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('saveAttackHandler:duration-unparseable'));
      errSpy.mockRestore();
    });
  });
});
