// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 — deterministic unit contract for handle()'s
// routing lanes: tracked-uses cost (incl. the long_rest_or_expend_rage rage
// fallback reading the runtime store AND its _trackedResources mirror, and the
// Batch-#480 uses-budget corrupt-face loud gate),
// heal/condition modal routing, effect-only and condition popups, pushEffect
// normalization, and buildSaveAttackRollResult payload + notes composition
// (darkness-dispelled note only reachable when condition+damage bypasses the
// AoE modal guard). Pure logic through module-boundary mocks; resolveScaling/
// resolveUses and the canonical duration parsers (clauseDurationRounds/
// clauseDurationClock, zoneDurationClock.js) run REAL (pure) instead of
// mirrored mocks. Full-shape toEqual on popups/modals/roll results; it.each
// tables for refusal copy, rider copy, and attacker-position lanes;
// argument-keyed getRuntimeValue re-seeds (no *Once chains). Stable unless
// runtime keys, popup copy, modal names, or payload shape change.
// Cross-file lanes — do not cross-remove: channel-divinity / wild-shape
// consumption, shape-resolution and the AoE modal live in
// saveAttackHandler.handle.test.js; the W10(a) spend-on-confirm split lane
// (picker gate vs immediate spend, confirm-leg inertness for uses-less rows)
// lives in saveAttackHandler.spend-on-confirm.test.js; expirationQueue
// sweep/maturity semantics in rules/effects/expirationQueue.test.js.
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

// W13=A refusal rows (refusalLog.js) ride logService — mocked for call capture.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// NOTE: automationExpressions.js is intentionally NOT mocked — resolveScaling /
// resolveUses are pure and exercise their real selection logic here (CLA-208
// scaling). Its diceRoller import resolves to the mocked module above.

// ── Imports ────────────────────────────────────────────────────

import { handle } from './saveAttackHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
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

// Argument-keyed re-seed for the tracked-uses lane: 'Breath Weapon' →
// getRuntimeUsesKey → 'breathWeaponUses'.
function seedUses(value, rageValue = null) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) =>
    key === 'breathWeaponUses' ? value : key === 'ragePoints' ? rageValue : null
  );
}

// ── Tests ──────────────────────────────────────────────────────

describe('saveAttackHandler - handle (part 2)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    rangeValidation.rangeToFeet.mockReturnValue(30);
    runtimeState.getRuntimeValue.mockReturnValue(null);
    // Async contract (savePath.js getCombatContext is async) — a bare vi.fn()
    // would hand buildAoeModal a sync undefined and mask a dropped await.
    damageUtils.getCombatContext.mockResolvedValue(null);
  });

  describe('handle - uses cost', () => {
    // fixpass#586 RECHARGE-COPY FAMILY: the why + popup rest name tracks the
    // DATA row's recharge authorship (mutant-discriminating — a hardcoded Long
    // Rest mutant fails the short_rest row). The 5e Breath Weapon row
    // (public/data/races.json) authors recharge:'short_rest'; the 2024 twin
    // (public/data/2024/races.json Breath Weapon) authors 'long_rest'; the
    // rage class folds into the Long Rest side (its restore leg is
    // payWithRagePointOrRefuse, whose own copy stays fixed Long Rest — correct
    // for that class). NOTE (2026-12-19 owner ruling): Warping Implosion left
    // this family — the row now declares its own 'warping_implosion' type and
    // routes to the dedicated handler, never to saveAttackHandler (its lane:
    // automation/index.warpingImplosion.test.js).
    it.each([
      {
        title: 'short_rest uses-exhausted (5e Breath Weapon row)',
        recharge: 'short_rest',
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a Short Rest.',
        refusal: { reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Short Rest).' },
      },
      {
        title: 'long_rest uses-exhausted (2024 row)',
        recharge: 'long_rest',
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a Long Rest.',
        refusal: { reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' },
      },
      {
        title: 'long_rest_or_expend_rage with no rage',
        recharge: 'long_rest_or_expend_rage',
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a long rest.',
        refusal: { reason: 'no_uses_remaining_no_rage_points', why: 'no uses remaining and no Rage points available to expend instead (recharges on a Long Rest).' },
      },
    ])('refuses with popup when uses are 0 ($title)', async ({ recharge, expectedDescription, refusal }) => {
      seedUses(0);
      const action = makeAction({ usesMax: 1, recharge });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description: expectedDescription,
          automation: action.automation,
        },
      });
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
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
    });

    it.each([
      { title: 'from the runtime store', storedRage: 6, ps: {}, spent: 5 },
      {
        title: 'from the _trackedResources mirror when the runtime key is null',
        storedRage: null,
        ps: { _trackedResources: { ragePoints: { current: 4 } } },
        spent: 3,
      },
    ])('auto-spends one rage point ($title) and continues', async ({ storedRage, ps, spent }) => {
      seedUses(0, storedRage);
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const action = makeAction({ usesMax: 1, recharge: 'long_rest_or_expend_rage', damage: '1d6' });

      const result = await handle(action, makePlayerStats(ps), campaignName, null);

      expect(result.type).toBe('roll');
      expect(result.payload.formula).toBe('1d6');
      // zero-spend census: rage is the ONLY write
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'ragePoints', spent, campaignName);
      // the payment path leaves no W13=A refusal row — rows are refusal-only
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('decrements tracked uses by exactly one on successful use', async () => {
      seedUses(1);
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const action = makeAction({ usesMax: 1, damage: '1d6' });

      await handle(action, makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestCaster',
        'breathWeaponUses',
        0,
        campaignName,
      );
      // the payment path leaves no W13=A refusal row — rows are refusal-only
      expect(addEntry).not.toHaveBeenCalled();
    });

    // ── Corrupt buckets (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, and `NaN <= 0` is FALSE —
    // pre-fix the gate PASSED and the decrement / rage spend wrote NaN into the
    // runtime store. Validate-first: loud console.error naming the defect, the
    // leg's own refusal popup, ZERO writes, no refusal-log row (a corrupt store
    // is NOT a W13=A exhaustion row). Finite faces untouched — finiteness, not
    // typeof.
    // fixpass#586 RECHARGE-COPY FAMILY: the corrupt-bucket guard's popup names
    // the rest off the data row's recharge authorship too — the rage class
    // folds into the Long Rest side; a short_rest row's corrupt bucket names
    // Short Rest (mutant-discriminating). The expend_rage leg's OWN guard
    // (payWithRagePointOrRefuse) keeps its fixed long-rest copy — correct for
    // that class.
    it.each([
      {
        title: 'uses bucket',
        recharge: 'long_rest_or_expend_rage',
        seed: ['abc', null],
        errorPrefix: '[saveAttackHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:',
        errorArgs: ['TestCaster', 'breathWeaponUses', 'abc'],
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a Long Rest.',
      },
      {
        title: 'uses bucket on a short-rest row',
        recharge: 'short_rest',
        seed: ['abc', null],
        errorPrefix: '[saveAttackHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:',
        errorArgs: ['TestCaster', 'breathWeaponUses', 'abc'],
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a Short Rest.',
      },
      {
        title: 'rage bucket on the expend_rage leg',
        recharge: 'long_rest_or_expend_rage',
        seed: [0, 'abc'],
        errorPrefix: '[saveAttackHandler] Refusing rage-point spend — stored ragePoints is not a finite number:',
        errorArgs: ['TestCaster', 'abc'],
        expectedDescription: 'Breath Weapon has been used and cannot be used again until a long rest.',
      },
    ])('refuses loudly with zero writes when the stored $title is corrupt', async ({ recharge, seed: [usesValue, rageValue], errorPrefix, errorArgs, expectedDescription }) => {
      seedUses(usesValue, rageValue);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ usesMax: 1, recharge });
        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Breath Weapon',
            description: expectedDescription,
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(errorPrefix, ...errorArgs);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // A corrupt store is NOT a W13=A exhaustion row — no refusal-log row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Batch #480 (Class A B5-13): the retired `?? playerStats.level` tail
    // FABRICATED uses = level whenever resolveUses honestly refused — DEAD
    // before the item-9 census (resolveUses never returned null), REACHABLE
    // now that resolveUses refuses loudly on a corrupt level/proficiency face.
    // The loud gate refuses instead: BOTH honest-refusal faces of resolveUses
    // (corrupt proficiency_bonus face → null; class-matched _level spec on an
    // absent level → undefined). Falsifier: restoring the tail fabricates
    // level 5 — face 1 decrements the seeded bucket and proceeds, face 2
    // no-ops the declared budget silently — and neither refuses. The real
    // resolveUses runs here (automationExpressions intentionally unmocked);
    // its OWN loud refusal errors also fire and are legitimate.
    it.each([
      {
        title: 'corrupt proficiency face (uses: proficiency_bonus, no proficiency)',
        automation: { uses: 'proficiency_bonus', damage: '1d6' },
        ps: {},
      },
      {
        title: 'absent level face (class-matched _level spec, no level)',
        automation: { uses: 'barbarian_level', damage: '1d6' },
        ps: { class: { name: 'Barbarian' }, level: undefined },
      },
    ])('refuses loudly with zero writes when resolveUses refuses ($title)', async ({ automation, ps }) => {
      seedUses(3);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction(automation);

        const result = await handle(action, makePlayerStats(ps), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Breath Weapon',
            description: 'Breath Weapon refused: its automation block authors no usable uses budget. Nothing spent.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining('[saveAttackHandler] Refusing tracked-uses spend'),
          'TestCaster',
          automation.uses,
        );
        // Zero writes AND zero bucket reads — the gate precedes the bucket
        // (the seeded value was available but never consulted).
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(runtimeState.getRuntimeValue.mock.calls.some(([, key]) => key === 'breathWeaponUses')).toBe(false);
        // A corrupt budget face is NOT a W13=A exhaustion row — no refusal row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string uses bucket still decrements by exactly one, silently', async () => {
      // The new guard checks FINITENESS, not typeof — '2' coerces finite and
      // must ride the historical path exactly (no over-refusal).
      seedUses('2');
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ usesMax: 1, damage: '1d6' });

        await handle(action, makePlayerStats(), campaignName, null);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
          'TestCaster',
          'breathWeaponUses',
          1,
          campaignName,
        );
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('skips the whole uses lane when maxUses is 0 (at-will action)', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const action = makeAction({ usesMax: 0, damage: '1d6' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('roll');
      expect(result.payload.total).toBe(5);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // no refusal occurred, so no W13=A refusal row either
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  // Regression pin for the consumeTrackedUses phantom-decrement defect
  // (bug ledger run2#3404): the 4 uses-less data save_attack automations —
  // Grease (public/data/spells.json), Web ×2 (5e + 2024 spells.json),
  // Necrotic Shroud (public/data/2024/races.json) — phantom-decremented a
  // <action>Uses key on every cast, because resolveUses(ps, undefined) falls
  // through to playerStats.level (automationExpressions.js:12) and the lane
  // then false-refused the at-will spell after `level` casts ("has been used
  // and cannot be used again until a long rest"). The lane-inactive law is
  // the SHARED isTrackedUsesLaneActive predicate (saveAttackHandler.js —
  // one law for the exhaustion gate AND consumeTrackedUses): no
  // uses/usesMax ⇒ NO decrement, NO refusal, NO phantom <action>Uses write
  // or read — the same face the usesMax: 0 at-will test above already pins
  // for the explicit-zero shape. The uses-less condition-automation routing
  // face is pinned by the full setCondition payload test below; the
  // confirm-leg inertness for the same rows lives in
  // saveAttackHandler.spend-on-confirm.test.js.
  describe('handle - tracked-uses lane INACTIVE for uses-less automations', () => {
    // Stateful fake runtime store: setRuntimeValue writes, getRuntimeValue
    // reads back — repeated casts are observable only this way (a static
    // null mock cannot see the decrement land).
    function seedStatefulStore() {
      const store = new Map();
      runtimeState.getRuntimeValue.mockImplementation((_name, key) => (store.has(key) ? store.get(key) : null));
      runtimeState.setRuntimeValue.mockImplementation(async (_name, key, value) => { store.set(key, value); });
      return store;
    }

    it('casts past `level` with no false refusal and no phantom decrement or read', async () => {
      const store = seedStatefulStore();
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const ps = makePlayerStats(); // level 5
      const action = makeAction({ damage: '1d6' });

      // level + 1 casts: pre-fix, casts 1-5 decremented breathWeaponUses
      // 5→0 and cast 6 returned the false long-rest refusal popup.
      for (let cast = 1; cast <= ps.level + 1; cast++) {
        const result = await handle(action, ps, campaignName, null);
        expect(result.type, `cast ${cast} must not false-refuse`).toBe('roll');
      }

      // Zero-write census across every cast: the phantom key is never written…
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(store.has('breathWeaponUses')).toBe(false);
      // …and never even read — the lane never activates for a uses-less row.
      expect(runtimeState.getRuntimeValue.mock.calls.some(([, key]) => key === 'breathWeaponUses')).toBe(false);
    });
  });

  describe('handle - area + healing', () => {
    it('ships the full saveAttackHeal payload with default CON save and half dcSuccess', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ round: 2 });
      const action = makeAction({ shape: 'cone', healExpression: '2d4', damage: '1d6' });
      const ps = makePlayerStats();

      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'saveAttackHeal',
        payload: {
          // W10(a) spend-on-confirm transport (BATCH 5 item 5): the picker
          // confirm leg re-runs the cost at APPLY, so the payload carries the
          // action + playerStats the confirm needs (saveAttackAoe's shape).
          action,
          playerStats: ps,
          combatSummary: { round: 2 },
          attackerName: 'TestCaster',
          attackerPos: null,
          saveDc: 13,
          campaignName,
          mapData: null,
          featureName: 'Breath Weapon',
          saveType: 'CON',
          rangeFeet: 30,
          damageExpression: '1d6',
          damageType: '',
          healExpression: '2d4',
          dcSuccess: 'half',
          shape: 'cone',
          attackerGridX: undefined,
          attackerGridY: undefined,
        },
      });
      // no auto.range → emanation fallback measured from the resolved shape
      expect(rangeValidation.rangeToFeet.mock.calls).toEqual([['cone']]);

      // same branch, explicit saveType override
      const custom = await handle(
        makeAction({ shape: 'cone', healExpression: '2d4', saveType: 'WIS' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(custom.payload.saveType).toBe('WIS');
    });

    // CLA-208: real resolveScaling must select the highest entry <= level and
    // feed damage/heal independently; auto.range must bypass the fallback lane.
    it('resolves level scaling and auto.range into the saveAttackHeal payload', async () => {
      const action = makeAction({
        shape: 'sphere',
        range: '60_ft',
        damage: '2d6',
        healExpression: '2d4',
        scaling: { '10': '3d6', '14': '4d6' },
        healScaling: { '10': '3d6', '14': '4d8' },
      });

      const result = await handle(
        action,
        makePlayerStats({ level: 20 }),
        campaignName,
        null,
      );

      expect(result.modalName).toBe('saveAttackHeal');
      expect(result.payload.damageExpression).toBe('4d6');
      expect(result.payload.healExpression).toBe('4d8');
      expect(result.payload.rangeFeet).toBe(30); // rangeToFeet is mocked → returns 30
      expect(rangeValidation.rangeToFeet.mock.calls).toEqual([['60_ft']]);
    });

    it.each([
      {
        title: 'attacker found',
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        load: 'resolve',
        expectedPos: { gridX: 5, gridY: 10 },
        expectedGrid: [5, 10],
      },
      {
        title: 'attacker absent from map',
        players: [{ name: 'OtherPlayer', gridX: 1, gridY: 2 }],
        load: 'resolve',
        expectedPos: null,
        expectedGrid: [undefined, undefined],
      },
      {
        title: 'map load rejects',
        players: undefined,
        load: 'reject',
        expectedPos: null,
        expectedGrid: [undefined, undefined],
      },
    ])('resolves attackerPos when $title', async ({ players, load, expectedPos, expectedGrid }) => {
      // The reject row exercises the handler's catch-and-warn leg by design —
      // silenced so the suite output stays clean.
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      if (load === 'reject') {
        mapsService.loadMapData.mockRejectedValueOnce(new Error('not found'));
      } else {
        mapsService.loadMapData.mockResolvedValue({ players });
      }

      const action = makeAction({ shape: 'cone', healExpression: '2d4' });

      const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

      expect(result.type).toBe('modal');
      expect(result.payload.attackerPos).toEqual(expectedPos);
      expect(result.payload.attackerGridX).toBe(expectedGrid[0]);
      expect(result.payload.attackerGridY).toBe(expectedGrid[1]);
      warnSpy.mockRestore();
    });

    it('falls through to the damage roll (no modal) when healExpression has no area shape', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const action = makeAction({ healExpression: '2d4', damage: '1d6' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('roll');
      expect(result.modalName).toBeUndefined();
    });
  });

  describe('handle - condition inflicted', () => {
    it('ships the full setCondition modal payload with default WIS save', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ round: 2 });
      const action = makeAction({ shape: 'cone', conditionInflicted: 'Poisoned' });
      const ps = makePlayerStats();

      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'setCondition',
        payload: {
          // W10(a) spend-on-confirm transport (BATCH 5 item 5): the picker
          // confirm leg re-runs the cost at APPLY, so the payload carries the
          // action + playerStats the confirm needs (saveAttackAoe's shape).
          action,
          playerStats: ps,
          combatSummary: { round: 2 },
          attackerName: 'TestCaster',
          attackerPos: null,
          saveDc: 13,
          campaignName,
          mapData: null,
          featureName: 'Breath Weapon',
          conditionName: 'poisoned',
          saveType: 'WIS',
          rangeFeet: 30,
          durationRounds: undefined,
          // Lane G4: no authored duration byte on this fixture → the modal
          // thread keeps the pre-existing plain-hold contract (rounds
          // undefined, marker null — the `until` key rides only when the
          // canonical parsers derive a class).
          expirationUntil: null,
          shape: 'cone',
          attackerGridX: undefined,
          attackerGridY: undefined,
        },
      });

      // same branch, explicit saveType override
      const custom = await handle(
        makeAction({ shape: 'cone', conditionInflicted: 'Stunned', saveType: 'CON' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(custom.payload.saveType).toBe('CON');
    });

    it('G4 GREASE CURE: minute-clause duration arms {rounds:10, until:combat} into the setCondition modal; sub-minute N_rounds stays plain finite', async () => {
      // Owner-ruled cure (D6=A, 2026-11-29) for the 5e Grease save_attack
      // instant-death bug: the retired parseDurationRounds stamped 0 for the
      // disk byte '1 minute' (public/data/spells.json:5052) and
      // SetConditionModal armed expiryRounds:0 — the cast-time Prone matured
      // the SAME round it landed. The canonical parser threads the FINITE
      // count + derived class into the modal payload instead, matching the
      // grease_area_save twin. (Queue-side drain/maturity semantics for those
      // bytes are pinned in rules/effects/expirationQueue.test.js.)
      damageUtils.getCombatContext.mockResolvedValue({ round: 2 });

      const grease = await handle(
        makeAction({ shape: 'square', conditionInflicted: 'Prone', saveType: 'DEX', duration: '1 minute' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(grease.modalName).toBe('setCondition');
      expect(grease.payload.durationRounds).toBe(10);
      expect(grease.payload.expirationUntil).toBe('combat');

      // Sub-minute authored counts keep the PLAIN finite contract (no marker
      // — clauseDurationRounds precedent): '2_rounds' → rounds 2, until null.
      const subMinute = await handle(
        makeAction({ shape: 'square', conditionInflicted: 'Prone', saveType: 'DEX', duration: '2_rounds' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(subMinute.payload.durationRounds).toBe(2);
      expect(subMinute.payload.expirationUntil).toBeNull();
    });

    it.each([
      { condition: 'Poisoned', saveType: undefined, expectedSave: 'WIS' },
      { condition: 'Blinded', saveType: 'INT', expectedSave: 'INT' },
    ])('routes condition without area shape to a popup ($expectedSave default-vs-override)', async ({
      condition,
      saveType,
      expectedSave,
    }) => {
      const action = makeAction({ conditionInflicted: condition, ...(saveType ? { saveType } : {}) });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description: `Breath Weapon — ${expectedSave} save DC 13. On a failed save, target has the ${condition} condition.`,
          automation: action.automation,
        },
      });
    });

    it('bypasses the condition modal when damage is present, folding condition into contextConfig', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

      const action = makeAction({ shape: 'cone', conditionInflicted: 'Poisoned', damage: '1d6' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('roll');
      expect(result.payload.contextConfig.conditionInflicted).toBe('Poisoned');
    });
  });

  describe('handle - effect only (no damage)', () => {
    // Rider copy branches of getRiderDescription: explicit-value extraction
    // (speed_reduction), the speed_reduction default, and the raw-string
    // default leg. Push explicit-value extraction is pinned via the
    // roll-notes lane below ('5_ft' → 'pushed 5 ft'), so the popup table
    // needs no explicit-push row; the push NO-value face moved to its own
    // pin below (fixpass#1251 — it now errors loudly, so it left the
    // silent table).
    it.each([
      {
        title: 'speed_reduction with explicit value',
        automation: { effect: 'speed_reduction', effectValue: '15_ft' },
        description: "Breath Weapon — DEX save DC 13. On a failed save, the target's Speed is reduced by 15 ft.",
      },
      {
        title: 'speed_reduction defaults to 15 ft',
        automation: { effect: 'speed_reduction' },
        description: "Breath Weapon — DEX save DC 13. On a failed save, the target's Speed is reduced by 15 ft.",
      },
      {
        title: 'unknown effect renders raw string',
        automation: { effect: 'custom_effect' },
        description: 'Breath Weapon — DEX save DC 13. On a failed save, custom_effect.',
      },
    ])('returns the effect-only popup: $title', async ({ automation, description }) => {
      const action = makeAction(automation);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description,
          automation: action.automation,
        },
      });
    });

    // fixpass#1251 (S221 H4 — copy honesty): the retired `|| '10'` tail
    // laundered a valueless effectValue into "pushed 10 ft" — copy that
    // contradicts the book's 15 ft (Wrath of the Sea / Oceanic Gift) if it
    // ever fired. Honest absence now: no fabricated distance + loud error.
    // Falsifier: reverting the tail re-adds "10 ft" and silences the error.
    it('push without an authored effectValue logs the push without a fabricated distance (B5-13, fixpass#1251)', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = makeAction({ effect: 'push', saveType: 'STR' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Breath Weapon',
          description: 'Breath Weapon — STR save DC 13. On a failed save, the target is pushed.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[saveAttackHandler] push rider authors no effectValue distance — logging the push without a fabricated distance (B5-13):',
        undefined,
      );
      consoleErrorSpy.mockRestore();
    });
  });

  describe('handle - damage roll', () => {
    it('ships the full roll payload with defaulted contextConfig', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [7, 5], modifier: 0 });

      const action = makeAction({ damage: '2d6' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'roll',
        payload: {
          rollType: 'damage',
          name: 'Breath Weapon',
          formula: '2d6',
          total: 12,
          rolls: [7, 5],
          modifier: 0,
          notes: undefined,
          contextConfig: {
            damageType: '',
            saveDc: 13,
            saveType: 'DEX',
            dcSuccess: 'none',
            attackerName: 'TestCaster',
            conditionInflicted: null,
            shape: '',
          },
        },
      });
      // the expression handed to the roller is the resolved scaling/base expression
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d6');

      // same branch, explicit dcSuccess/saveType overrides ride through unlabelled
      const custom = await handle(
        makeAction({ damage: '1d8', dcSuccess: 1, saveType: 'CON' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(custom.payload.contextConfig.dcSuccess).toBe(1);
      expect(custom.payload.contextConfig.saveType).toBe('CON');
    });

    // An area shape with damage only reaches the roll path (buildSaveAttackRollResult,
    // where the darkness-dispelled note lives) when conditionInflicted bypasses the
    // saveAttackAoe modal guard — the AoE modal itself is pinned in handle.test.js.
    // The plain rider-note face ('pushed N ft') is pinned by the pushEffect
    // normalization table below — no duplicate row here.
    it.each([
      {
        title: 'darkness only (area via condition bypass)',
        automation: { damage: '1d8', shape: 'cone', conditionInflicted: 'Poisoned' },
        notes: 'Magical Darkness in the area is dispelled.',
      },
      {
        title: 'darkness then rider, space-joined',
        automation: { damage: '1d8', shape: 'cone', conditionInflicted: 'Poisoned', effect: 'push', effectValue: '5_ft' },
        notes: 'Magical Darkness in the area is dispelled. the target is pushed 5 ft',
      },
    ])('composes roll notes: $title', async ({ automation, notes }) => {
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [10], modifier: 0 });

      const result = await handle(makeAction(automation), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('roll');
      expect(result.payload.notes).toBe(notes);
    });

    it('returns null when rollExpression fails', async () => {
      diceRoller.rollExpression.mockReturnValue(null);

      const result = await handle(makeAction({ damage: '2d6' }), makePlayerStats(), campaignName, null);

      expect(result).toBeNull();
    });
  });

  describe('handle - pushEffect normalization', () => {
    it.each([
      {
        title: 'fills effect when effect is missing',
        automation: { damage: '1d8', pushEffect: 'push', effectValue: '10_ft' },
        notes: 'the target is pushed 10 ft',
      },
      {
        title: 'does not override an existing effect',
        automation: { damage: '1d8', pushEffect: 'push', effect: 'speed_reduction', effectValue: '20_ft' },
        notes: "the target's Speed is reduced by 20 ft",
      },
    ])('normalizes pushEffect: $title', async ({ automation, notes }) => {
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [10], modifier: 0 });

      const result = await handle(makeAction(automation), makePlayerStats(), campaignName, null);

      expect(result.payload.notes).toBe(notes);
    });
  });
});