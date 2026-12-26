// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// prismaticSpray SEXTET (#1940-#1944) — lane #1942 .rays: the PRISMATIC_RAYS table itself.
//
// SEAM MAP lives in prismaticSprayHandler.damage-regression.test.js — READ FIRST.
// Closed lanes: .damage-regression owns the SP-092 12d6 fix sites (table default,
// queueRaySave fallback, spells.json) and roll-expression threading — we pin
// damageFormula '12d6' here as payload-shaped row content ONLY; the 10d6-vs-12d6
// regression ownership is theirs (cross-ref). .handle owns per-creature ray
// dispatch counts incl. the two-prompt 8-count. .save-results owns immunity-skip
// plumbing, save_result/addTargetResult wiring, zero-damage guards, ability_use
// entries. .summaries owns popup text. .helpers owns isPrismaticSprayBlocked.
//
// Trimmed/merged here (2026-12-25 pass — same-execution-path consolidation):
//   • status-rows-ignore-immunity: 2 cases → 1 — both cases carried the byte-
//     identical immunity list; rows 6 and 7 exercise the same never-consult
//     mechanism (DAMAGE_RAY_TYPES gates rows 1-5 alone).
//   • Indigo & Violet condition-write dedup, targetEffect append and condition
//     log entry: 6 tests → 3 parameterized pairs (identical shape, row data only).
//   • Indigo activeConditionMeta + tracking key → 1 cohesive test: both writes
//     arm the SAME recurring CON-save lane.
//   • no-expiration tripwire: 2 cases → 1 test running both producers.
//   • STRENGTHENED: the Indigo tracking-key pin now targets a multi-word name
//     ('Thug 1' → key '_prismaticSprayIndigo_Thug_1'). 'Goblin' has no
//     whitespace, so the old pin could not fail on a missing \s+→'_'
//     normalization — and the consumer (saveResultHandlers.js:140) builds the
//     SAME key, so a producer regression would silently break the recurring-
//     save lane for multi-word targets.
//
// Verified at source (prismaticSprayHandler.js L51-59): the table has SEVEN rows —
// an d8 roll of 8 is NOT a row, it re-rolls 2d7 and picks two rows in roll order.
// Row 6 (Indigo) type='restrained' and row 7 (Violet) type='banished' carry no
// damage; Violet's row type 'banished' maps via STATUS_RAY_META to the Blinded
// condition (banishment is the fail-of-WIS-save outcome, not the condition).
// PRISMATIC_RAYS is module-private, so the canonical pin is strict exact-key
// toEqual over each row's full save-listener payload, across all 7 rows, plus
// the strict ordered payload/condition arrays for the 8-re-roll mapping.
// Turn-based only: the blindedAt tracking marker is a stamp read at initiative
// seams, never a game timer — pinned as expect.any(Number).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => Promise.resolve()),
  computeDamageAfterSave: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './prismaticSprayHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestWizard';
const targetName = 'Goblin';

// Single-target arena so every createSaveListener call maps 1:1 to a table row.
// .handle owns multi-target dispatch; .save-results owns immunity plumbing.
// `target` overridable for the tracking-key normalization pin (multi-word name).
function makeContext(immunities = [], target = targetName) {
  return {
    creatures: [
      { name: target, type: 'monster', weaknessesAndResistivities: { immunities } },
      { name: casterName, gridX: 5, gridY: 10 },
    ],
    players: [{ name: casterName, gridX: 5, gridY: 10 }],
    placedItems: [],
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Prismatic Spray',
    automation: {
      type: 'prismatic_spray',
      saveType: 'DEX',
      saveDc: 15,
      damage: '12d6',
      ...automation,
    },
  };
}

function makePlayerStats() {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
  };
}

const originalRandom = Math.random;

// Force the d8 first roll of pickRays (one random draw per target).
function forceRoll(dieValue) {
  Math.random = () => (dieValue - 0.5) / 8;
}

// Force an exact draw sequence: [d8 first roll, then 2d7 draws for the 8-case].
function forceSequence(values) {
  let i = 0;
  Math.random = () => values[Math.min(i++, values.length - 1)];
}

const d7 = dieValue => (dieValue - 0.5) / 7;
const d8 = dieValue => (dieValue - 0.5) / 8;

// Full exact save-listener payload per row type. damageFormula '12d6' is pinned
// as exact row content here; formula-threading/regression is .damage-regression's.
// (B7-A #30/S268: the dead heightenTarget disadvantage key is gone.)
const damagePayload = damageType => ({
  targetName,
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  damageFormula: '12d6',
  damageType,
});

// Exact-key equality also pins the ABSENCE of damageFormula/damageType —
// the no-damage signature of the two special status rows.
const statusPayload = {
  targetName,
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'none',
};

// Canonical 7-row table, verified byte-for-byte against PRISMATIC_RAYS at source.
const RAY_TABLE = [
  { roll: 1, name: 'Red', payload: damagePayload('fire') },
  { roll: 2, name: 'Orange', payload: damagePayload('acid') },
  { roll: 3, name: 'Yellow', payload: damagePayload('lightning') },
  { roll: 4, name: 'Green', payload: damagePayload('poison') },
  { roll: 5, name: 'Blue', payload: damagePayload('cold') },
  { roll: 6, name: 'Indigo', payload: statusPayload },
  { roll: 7, name: 'Violet', payload: statusPayload },
];

// ── Tests ──────────────────────────────────────────────────────

describe('PRISMATIC_RAYS canonical table (#1942 rays lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeContext());
    savePrompt.buildSaveDc.mockReturnValue(15);
    diceRoller.rollExpression.mockReturnValue({ total: 30 });
    applyDamage.computeDamageAfterSave.mockReturnValue(15);
    savePrompt.createSaveListener.mockReturnValue({
      promptId: 'prismatic-prompt',
      promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
    });
  });

  afterEach(() => {
    Math.random = originalRandom;
  });

  describe('d8 selection mapping — one row, exact payload', () => {
    it.each(RAY_TABLE)(
      'roll $roll selects $name with exact save payload',
      async ({ roll, payload }) => {
        forceRoll(roll);
        await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
        expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, payload);
      },
    );
  });

  describe('d8 special case — roll 8 re-rolls 2d7 for two table rows', () => {
    it('maps 8 then (1,2) to fire-then-acid half-damage payloads, in roll order', async () => {
      forceSequence([d8(8), d7(1), d7(2)]);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener.mock.calls.map(c => c[1])).toEqual([
        damagePayload('fire'),
        damagePayload('acid'),
      ]);
    });

    it('maps 8 then (6,7) to two status prompts and applies Restrained-then-Blinded in order', async () => {
      forceSequence([d8(8), d7(6), d7(7)]);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener.mock.calls.map(c => c[1])).toEqual([
        statusPayload,
        statusPayload,
      ]);
      const conditionWrites = useRuntimeState.setRuntimeValue.mock.calls
        .filter(c => c[1] === 'activeConditions')
        .map(c => c[2]);
      expect(conditionWrites).toEqual([['restrained'], ['blinded']]);
    });
  });

  describe('status rows ignore immunity (table contract)', () => {
    // The damage-row immunity gate lives in .save-results (it pins roll 1 +
    // fire immunity, case-insensitively); this pins the OTHER half of the
    // table contract: rows 6-7 types ('restrained'/'banished') never consult
    // the cs-row immunity list — DAMAGE_RAY_TYPES gates rows 1-5 alone.
    // (The roster-threaded CONDITION-immunity gate is .cast-immunity's lane.)
    it('the Indigo row still queues its save even when the target lists every status word as immune', async () => {
      damageUtils.getCombatContext.mockResolvedValue(makeContext(['restrained', 'blinded', 'banished']));
      forceRoll(6);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, statusPayload);
    });
  });

  describe('status row application (rows 6-7: Indigo Restrained / Violet Blinded)', () => {
    // The two status rows share one write shape (condition dedup+append,
    // targetEffect registration, condition log entry) with row-specific data —
    // pinned as parameterized pairs, not per-row mirrors.
    it.each([
      {
        roll: 6,
        ray: 'Indigo',
        condition: 'restrained',
        existing: ['Restrained', 'blinded'],
        expected: ['blinded', 'restrained'],
      },
      {
        roll: 7,
        ray: 'Violet',
        condition: 'blinded',
        existing: ['Blinded', 'restrained'],
        expected: ['restrained', 'blinded'],
      },
    ])('$ray (roll $roll) writes $condition to activeConditions, deduplicating case-insensitively', async ({ roll, condition, existing, expected }) => {
      forceRoll(roll);

      // Fresh target: the bare condition is appended.
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        targetName, 'activeConditions', [condition], campaignName,
      );

      // Existing same-condition entry under different casing: filtered out,
      // re-appended once — no duplicate, other conditions preserved.
      useRuntimeState.setRuntimeValue.mockClear();
      useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
        (name === targetName && key === 'activeConditions' ? existing : null));
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        targetName, 'activeConditions', expected, campaignName,
      );
    });

    it.each([
      { roll: 6, effect: 'prismatic_spray_indigo' },
      { roll: 7, effect: 'prismatic_spray_violet' },
    ])('roll $roll ($effect) appends the exact targetEffect row', async ({ roll, effect }) => {
      forceRoll(roll);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [{ target: targetName, effect, source: casterName, dc: 15 }],
        campaignName,
      );
    });

    it.each([
      {
        roll: 6,
        ray: 'Indigo',
        condition: 'Restrained',
        entry: {
          type: 'condition',
          action: 'applied',
          characterName: targetName,
          condition: 'Restrained',
          reason: 'Prismatic Spray (Indigo ray)',
          note: 'Goblin is Restrained by Prismatic Spray. At end of each turn, make CON save (DC 15). 3 successes = spell ends. 3 failures = Petrified.',
          timestamp: expect.any(Number),
        },
      },
      {
        roll: 7,
        ray: 'Violet',
        condition: 'Blinded',
        entry: {
          type: 'condition',
          action: 'applied',
          characterName: targetName,
          condition: 'Blinded',
          reason: 'Prismatic Spray (Violet ray)',
          note: "Goblin is Blinded by Prismatic Spray. At start of TestWizard's next turn, make WIS save (DC 15). Success = blinded ends. Failure = banished to another plane.",
          timestamp: expect.any(Number),
        },
      },
    ])('$ray (roll $roll) logs the full $condition condition entry (turn-based wording, no clock)', async ({ roll, entry }) => {
      forceRoll(roll);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, entry);
    });

    it('Indigo arms the recurring CON-save lane: condition meta + underscore-normalized tracking key', async () => {
      forceRoll(6);
      // Multi-word target: the tracking key must normalize whitespace (\s+ → '_')
      // — the consumer (saveResultHandlers.js:140) builds the SAME key and would
      // miss the recurring-save lane for un-normalized names.
      damageUtils.getCombatContext.mockResolvedValue(makeContext([], 'Thug 1'));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Thug 1',
        'activeConditionMeta',
        { restrained: { dc: 15, ability: 'con' } },
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        '_prismaticSprayIndigo_Thug_1',
        { successes: 0, failures: 0, dc: 15, casterName },
        campaignName,
      );
    });

    it('Indigo replaces only the same caster-source targetEffect entry; a rival caster entry is kept', async () => {
      forceRoll(6);
      useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') {
          return [
            { target: targetName, effect: 'prismatic_spray_indigo', source: casterName, dc: 12 },
            { target: targetName, effect: 'prismatic_spray_indigo', source: 'RivalWizard', dc: 13 },
          ];
        }
        return null;
      });
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Same target+effect+source → in-place replace (dc 12→15); rival entry survives.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          { target: targetName, effect: 'prismatic_spray_indigo', source: casterName, dc: 15 },
          { target: targetName, effect: 'prismatic_spray_indigo', source: 'RivalWizard', dc: 13 },
        ],
        campaignName,
      );
    });

    it('Violet stamps tracking with caster, dc and a blindedAt marker (never a game timer)', async () => {
      forceRoll(7);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        '_prismaticSprayViolet_Goblin',
        { casterName, dc: 15, blindedAt: expect.any(Number) },
        campaignName,
      );
    });
  });

  describe('Instantaneous rows register no expiration clock (LANE G1)', () => {
    // Owner ruling D4 batch, 2026-11-29: the ghost addExpiration (no rounds/
    // no until) in applyIndigoEffect/applyVioletEffect was DEAD RESIDUE and
    // is DELETED — the spell authors 'Instantaneous', so there is no clock to
    // arm. The tracking lane clears exactly what these producers write:
    // saveResultHandlers.js:139-151/:192-196 (Indigo: `restrained` + te +
    // `_prismaticSprayIndigo_*` key) and :259-269/:293-299 (Violet: `blinded`
    // + te + `_prismaticSprayViolet_*` key), and the rest/initiative purge
    // repeats the strip (clearAllExpirationEffects.js:157-196). Tripwire: this
    // pin fails only if a clock is ever re-introduced into either producer.
    it('Indigo and Violet rows queue no addExpiration clock', async () => {
      forceRoll(6);
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      forceRoll(7);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
  });
});