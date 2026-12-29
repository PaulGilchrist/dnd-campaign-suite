// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 12:20:18
// Deterministic contract test for divineSparkHandler: all seams (runtime store,
// target resolver, log service) are mocked and Date.now is frozen. The handler
// is READ-ONLY (pay-at-CONFIRM move, 2026-11-05): it never writes charges and
// never logs an activation row — refusal rows are its only commits. Coverage:
// charge-pool derivation, no-charge gate ordering, no-legal-target refusals
// (zero spend), full modal payload schema, WIS/damage-type derivation.
// Class A #1098 (the #1098 automation-row Radiant family): the damageTypes
// validate-first guard is pinned in the derivation suite below — a typeless/
// empty/blank-element pair refuses loudly (popup only, NO row — W13-A
// console-only; no modal, no spend); makeAction's default automation DECLARES the disk pair so the
// gate-order tests exercise their OWN face on a healthy row.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockReturnValue(Promise.resolve()),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './divineSparkHandler.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const FROZEN_NOW = 1700000000000;

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    level: 5,
    class: {
      // find()-compatible: a level-matched entry (the handler resolves via
      // find(cl => cl.level === level), which throws on sparse undefined holes).
      class_levels: [{ level: 5, channel_divinity: 2 }],
    },
    abilities: [
      { name: 'Wisdom', bonus: 2 },
    ],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Divine Spark',
    automation: {
      type: 'divine_spark',
      // The disk row (2024/classes.json Divine Spark) DECLARES the pair —
      // the fixture mirrors it so the gate-order tests below exercise their
      // OWN face (charge/target/NaN) on a healthy row. Class A #1098: the
      // handler validate-firsts damageTypes (a typeless row refuses), so a
      // typeless fixture would short-circuit every gate-order pin.
      damageTypes: ['Necrotic', 'Radiant'],
      ...automation,
    },
  };
}

// The refusal log row the handler commits for target refusals (full shape,
// frozen timestamp) — reused by the refusal family's exact addEntry census.
function refusalRow(reason) {
  return [campaignName, {
    type: 'automation',
    characterName: 'TestHero',
    abilityName: 'Divine Spark',
    automationType: 'divine_spark',
    automationDetail: 'divine_spark_refused',
    reason,
    description: `Divine Spark refused — ${reason}`,
    timestamp: FROZEN_NOW,
  }];
}

// W13=A fleet refusal-row family shape (refusalLog.js): '<feature-slug>_refused'
// rides automationType for the Channel Divinity spent arm.
function cdRefusalRow() {
  return [campaignName, {
    type: 'automation',
    automationType: 'divine_spark_refused',
    reason: 'no_channel_divinity_charges',
    characterName: 'TestHero',
    abilityName: 'Divine Spark',
    description: 'Divine Spark refused: no Channel Divinity charges remaining. Nothing spent.',
    timestamp: FROZEN_NOW,
  }];
}

// ── Tests ──────────────────────────────────────────────────────

describe('divineSparkHandler.handle', () => {
  let nowSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  // Rules text (public/data/2024/classes.json Cleric lv2): "another creature
  // you can see within 30 feet of yourself". Regression (bug-divine-spark-no-
  // target-self-harms): an unarmed row-click used to fall back to
  // `playerStats.name`, silently self-targeting; the old handler also spent a
  // charge before refusing. Every refusal must commit ZERO writes, and the
  // charge gate must fire before the target seam is even consulted.
  describe('refusal family (full popup shape, zero-spend censuses)', () => {
    it.each([
      {
        label: 'zero stored charges — refuses before the target seam is consulted',
        stats: makePlayerStats(),
        stored: 0,
        armed: undefined,
        description: 'No Channel Divinity charges remaining.',
        targetCalls: [],
        // W13=A (owner ruling 2026-11-30): table-visible refusal row.
        logCalls: [cdRefusalRow()],
      },
      {
        label: 'derived pool is zero (lv1, no class entry, key absent) — same refusal',
        stats: makePlayerStats({ level: 1, class: undefined }),
        stored: undefined,
        armed: undefined,
        description: 'No Channel Divinity charges remaining.',
        targetCalls: [],
        logCalls: [cdRefusalRow()],
      },
      {
        label: 'authored channel_divinity: 0 at the level entry (?? not ||) — refuses, never falls through to class_specific',
        stats: makePlayerStats({
          level: 3,
          class: {
            class_levels: [
              {
                level: 3,
                channel_divinity: 0,
                class_specific: { channel_divinity_charges: 4 },
              },
            ],
          },
        }),
        stored: undefined,
        armed: undefined,
        description: 'No Channel Divinity charges remaining.',
        targetCalls: [],
        logCalls: [cdRefusalRow()],
      },
      {
        label: 'no target armed — refuses with reason no_target',
        stats: makePlayerStats(),
        stored: 2,
        armed: null,
        description: 'No target selected — Divine Spark requires another creature within 30 feet.',
        targetCalls: [[campaignName, 'TestHero']],
        logCalls: [refusalRow('no_target')],
      },
      {
        label: 'armed target is the caster — refuses with reason cannot_target_self',
        stats: makePlayerStats(),
        stored: 2,
        armed: { target: { name: 'TestHero' } },
        description: "You can't target yourself with Divine Spark — it requires another creature.",
        targetCalls: [[campaignName, 'TestHero']],
        logCalls: [refusalRow('cannot_target_self')],
      },
    ])('$label', async ({ stats, stored, armed, description, targetCalls, logCalls }) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(stored);
      targetResolver.resolveTarget.mockResolvedValue(armed);

      const action = makeAction();
      const result = await handle(action, stats, campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: action.name,
          automationType: 'divine_spark',
          description,
          automation: action.automation,
        },
      });
      // Zero-spend census: the charge key is read, never written; the only
      // permitted commit is the exact refusal log row (or none pre-gate).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(targetResolver.resolveTarget.mock.calls).toEqual(targetCalls);
      expect(logService.addEntry.mock.calls).toEqual(logCalls);
    });
  });

  // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
  // fixpass#18 idiom (revivificationHandler run2#1831 precedent): resolveSparkCharges
  // coerces a non-numeric bucket to NaN through Number(), `NaN <= 0` is FALSE —
  // pre-fix the gate PASSED and the modal payload would carry NaN into
  // DivineSparkModal's confirm spend. Validate-first: loud console.error, the
  // exhaustion popup, ZERO writes. The handler is READ-ONLY (pay-at-CONFIRM), so
  // the census is resolveTarget/addEntry NOT consulted + zero setRuntimeValue.
  // A corrupt store is NOT a W13=A exhaustion row. Finite faces untouched.
  it.each([
    ['a non-numeric string', 'abc'],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(corrupt);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const action = makeAction();
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Divine Spark',
          automationType: 'divine_spark',
          description: 'No Channel Divinity charges remaining.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[divineSparkHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
        'TestHero',
      );
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      // Gate ORDER: the refusal short-circuits before the target seam is consulted.
      expect(targetResolver.resolveTarget.mock.calls).toEqual([]);
      // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
      expect(logService.addEntry.mock.calls).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string bucket still opens the modal, silently', async () => {
    // The guard checks FINITENESS, not typeof — '2' coerces finite and must ride
    // the historical path exactly (no over-refusal).
    useRuntimeState.getRuntimeValue.mockReturnValue('2');
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.channelDivinityCharges).toBe(2);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // Pay-at-CONFIRM (2026-11-05): the charge write + ability_use spend log live
  // in DivineSparkModal's branch-confirm. The happy-path handler commits
  // NOTHING — full modal payload plus exact zero censuses across every
  // write/log seam.
  it('happy path: full modal payload, charges read once, target resolved once, zero writes, zero log rows', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });

    const ps = makePlayerStats();
    const action = makeAction();
    const result = await handle(action, ps, campaignName, null);

    expect(result).toEqual({
      type: 'modal',
      modalName: 'divineSpark',
      payload: {
        featureName: action.name,
        attackerName: ps.name,
        targetName: 'Ally',
        campaignName,
        channelDivinityCharges: 2,
        healExpression: '1d8 + 2',
        damageExpression: '1d8 + 2',
        damageTypes: ['Necrotic', 'Radiant'],
        saveType: 'CON',
        wisModifier: 2,
      },
    });
    // Zero-spend census: the charge key is read exactly once, the target seam
    // is consulted exactly once, and nothing is written or logged — the spend
    // happens at DivineSparkModal's branch-confirm, not here.
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([['TestHero', 'channelDivinityCharges']]);
    expect(targetResolver.resolveTarget.mock.calls).toEqual([[campaignName, 'TestHero']]);
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
  });

  // resolveSparkCharges precedence: stored value (even above class max) wins;
  // absent key falls back to class entry → class_specific → level table
  // (CLA-092: mirrors 2024 classes.json Cleric 2/3/4 charges).
  describe('charge pool derivation for the modal header', () => {
    it.each([
      {
        label: 'stored 3 wins over class max 2 (pay-at-confirm base)',
        stats: makePlayerStats(),
        stored: 3,
        expected: 3,
      },
      {
        label: 'key absent → class entry channel_divinity max',
        stats: makePlayerStats(),
        stored: undefined,
        expected: 2,
      },
      {
        label: 'CLA-092: lv8 with no class_levels entry falls back to 3 (classes.json), not 2',
        stats: makePlayerStats({ level: 8, class: undefined }),
        stored: undefined,
        expected: 3,
      },
    ])('$label', async ({ stats, stored, expected }) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(stored);
      targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });

      const result = await handle(makeAction(), stats, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.channelDivinityCharges).toBe(expected);
    });
  });

  describe('wisModifier derivation', () => {
    // Flip (modifier-laundering census — Class A): the retired
    // `wis?.bonus || 0` tail laundered a MISSING Wisdom row to a fabricated
    // `1d8 + 0`; this table formerly pinned that laundered face as
    // `${undefined} → 0 → '1d8 + 0'`. The validate-first guard now REFUSES a
    // missing/corrupt row (pinned in the refusal suite below); the rules-TRUE
    // faces (3 / rules-true 0 / −1) ride byte-identical, and the table gains
    // the rules-true-0 row the old table never carried. (The finite-coercion
    // face — a numeric-string bonus — stays untouched, finiteness not typeof.)
    it.each`
      wisBonus | expectedWisModifier | expectedExpression
      ${3}     | ${3}                | ${'1d8 + 3'}
      ${0}     | ${0}                | ${'1d8 + 0'}
      ${-1}    | ${-1}               | ${'1d8 - 1'}
    `('uses the rules-true Wisdom modifier ($wisBonus) — 0/negative pass byte-identical', async ({ wisBonus, expectedWisModifier, expectedExpression }) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(2);
      targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });

      const ps = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: wisBonus }] });

      const result = await handle(makeAction(), ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.wisModifier).toBe(expectedWisModifier);
      expect(result.payload.healExpression).toBe(expectedExpression);
      expect(result.payload.damageExpression).toBe(expectedExpression);
    });
  });

  // Class A modifier-laundering census (validate-first guard at the lane
  // entry): a missing Wisdom row / undefined bonus / non-numeric bonus
  // coerces Number(...) → NaN → the guard REFUSES loudly BEFORE the target
  // seam — popup, ZERO writes, NO modal formula (the fabricated '1d8 + 0'
  // that the modal's UNGATED heal branch used to roll into a heal write +
  // charge spend is dead), and NO refusal-log row (W13-A data-hole guard —
  // console-only). The modal's resolveSparkSaveDc refusal gates the HARM
  // branch only — this guard is what closes the HEAL branch's face.
  it.each([
    ['the Wisdom row is missing', [{ name: 'Strength', bonus: 3 }]],
    ['the Wisdom bonus is undefined', [{ name: 'Wisdom', bonus: undefined }]],
    ['the Wisdom bonus is a non-numeric string', [{ name: 'Wisdom', bonus: 'abc' }]],
  ])('refuses loudly with zero writes when %s — no modal, no fabricated 1d8 + 0, no refusal row', async (_label, abilities) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const action = makeAction();
      const result = await handle(action, makePlayerStats({ abilities }), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Divine Spark',
          automationType: 'divine_spark',
          description: "Divine Spark refused — the character's Wisdom bonus is missing or corrupt. Nothing was spent.",
          automation: action.automation,
        },
      });
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(String(errSpy.mock.calls[0][0])).toContain('Wisdom');
      // Zero writes + gate ORDER: the charges bucket is read (the guard sits
      // after the charge gates), then the refusal short-circuits BEFORE the
      // target seam; nothing is written or logged.
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([['TestHero', 'channelDivinityCharges']]);
      expect(targetResolver.resolveTarget.mock.calls).toEqual([]);
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(logService.addEntry.mock.calls).toEqual([]);
    } finally {
      errSpy.mockRestore();
    }
  });

  // fixpass#386 regression: negative WIS (score 8 = −1 is ordinary; disk row
  // 2024 classes.json Divine Spark '1d8 + WIS modifier') — the handler used
  // to build '1d8 + -1' INLINE, and parseExpression's whitespace strip
  // (diceRoller.js:82-87) collapses it to '1d8+-1' whose '+-' can never
  // match its tail → rollExpression NULL on BOTH the modal's heal (:130) and
  // damage (:190) branches. The payload must now be sign-aware AND roll
  // non-null through the real lane with the correct total on both branches.
  it('negative-WIS payload is sign-aware and rolls non-null on BOTH branches with the correct total (fixpass#386)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });

    const ps = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] });
    const result = await handle(makeAction(), ps, campaignName, null);

    expect(result.payload.healExpression).toBe('1d8 - 1');
    expect(result.payload.damageExpression).toBe('1d8 - 1');
    // The defect-class shape itself parses to null — the reason construction
    // is sign-aware (whitespace strip BEFORE the ([+-]\d+)+ tail match).
    expect(rollExpression('1d8 + -1')).toBeNull();

    // Pin the die face: Math.random 0.5 → rollDie(8) = 5 → total 5 − 1 = 4,
    // through the real parseExpression + rollExpression lane the modal drives.
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const heal = rollExpression(result.payload.healExpression);
      const damage = rollExpression(result.payload.damageExpression);
      expect(heal).not.toBeNull();
      expect(damage).not.toBeNull();
      expect(heal.rolls).toEqual([5]);
      expect(heal.total).toBe(4);
      expect(damage.rolls).toEqual([5]);
      expect(damage.total).toBe(4);
    } finally {
      randomSpy.mockRestore();
    }
  });

  describe('damageTypes/saveType derivation', () => {
    // Healthy faces: a declared pair passes through verbatim; the saveType
    // default rides a DECLARED pair (the `|| 'CON'` leg is a separate face —
    // outside the damage-type fence).
    it.each`
      label                                     | automation                                              | expectedDamageTypes          | expectedSaveType
      ${'passes through auto values'}           | ${{ damageTypes: ['Fire', 'Cold'], saveType: 'WIS' }}   | ${['Fire', 'Cold']}          | ${'WIS'}
      ${'defaults saveType on a declared pair'} | ${{ damageTypes: ['Necrotic', 'Radiant'], saveType: null }} | ${['Necrotic', 'Radiant']} | ${'CON'}
    `('$label', async ({ automation, expectedDamageTypes, expectedSaveType }) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(2);
      targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });

      const result = await handle(makeAction(automation), makePlayerStats(), campaignName, null);

      expect(result.payload.damageTypes).toEqual(expectedDamageTypes);
      expect(result.payload.saveType).toBe(expectedSaveType);
    });

    // Class A #1098 (the #1098 automation-row Radiant family, the
    // searingVengeanceHandler data-hole twin) + W13-A class-C alignment (owner
    // ruling 2026-12-29): a typeless / empty / blank-element damageTypes pair
    // is corrupt-only (the sole disk row — 2024/classes.json Divine Spark —
    // declares ["Necrotic", "Radiant"]; the 5e classes.json hit is only a name
    // inside the Channel Divinity resource_pool effects list — not an authored
    // row). The retired `|| ['Necrotic', 'Radiant']` tail fabricated the pair —
    // and the modal's own `damageTypes[0] || 'Radiant'` (DivineSparkModal.
    // jsx:63) would fabricate the choice face on top. The guard refuses
    // LOUDLY before any read/fetch, ZERO fabricated writes (no modal, no
    // spend) — and corrupt-only → a DEVELOPER data-hole: console-only, NO
    // campaign-log row (the 'damage_types_missing' token retired with the row;
    // refusalLog.js:7-8). The RULE-BLOCKED faces (no charges, no target,
    // self-target) KEEP their rows.
    it.each([
      ['null', null],
      ['an empty array', []],
      ['a blank element', ['Necrotic', '']],
    ])('refuses the press when damageTypes is %s — popup only with NO row, no modal, no spend', async (_label, damageTypes) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(2);
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ damageTypes });

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Divine Spark',
            automationType: 'divine_spark',
            description: "Divine Spark refused — the automation row's damage types could not be resolved. Nothing spent.",
            automation: action.automation,
          },
        });
        // Zero fabricated writes AND zero log rows: the W13-A console-only
        // data-hole shape commits NOTHING (the target seam and the charge
        // bucket are never consulted — the guard precedes them).
        expect(logService.addEntry.mock.calls).toEqual([]);
        expect(targetResolver.resolveTarget.mock.calls).toEqual([]);
        expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([]);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageTypes');
      } finally {
        errSpy.mockRestore();
      }
    });
  });
});
