// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:28:53
// Barrel lane for expirations.js → turnStartEffects.js: effect handlers NOT
// pinned elsewhere — ensureArray guard (full-message pin),
// vitalityOfTheTree_turn_start, aura_of_life_turn_start_heal (log included),
// confusion_turn_start (pure delegation to handleConfusionTurnStart — the
// wrapper writes NO log row of its own), and the regenerate turn seam
// as one parameterized exact-HP census (fix#356(a) one-authoritative-writer:
// typed-row expression pays once / flat-1 fallback control / inactive
// zero-write; stateful store so every currentHitPoints write is visible).
// Ownership: applyTurnStartEffects.test.js delegates the regenerate
// fallback tick + fix#356(a) latch HERE — this file owns the turn seam.
// (The formerly cited regenerateHandler.active.test.js is gone from disk;
// the surviving sibling lanes regenerateHandler.apply.test.js #1947 /
// regenerateHandler.sp096.test.js #1948 own the applyRegenerateEffect
// modal lane, not this seam — no overlap.) Orchestration dispatch/order
// lives in applyTurnStartEffects.test.js. Inner Radiance empty-list
// inertness: turnStartEffects_innerRadiance.test.js. addExpiration queue
// write: addExpiration.test.js / addExpiration.ba001-single-write.test.js;
// barrel-import smoke: this file's barrel lane.
// Fixed per owner ruling (test-maintain-gated.md, SESSION 25): the wrapper's
// duplicate re-log of the turn_start_behavior entry was DROPPED —
// confusionTurnStartHandler's log is the surviving single face (pinned live
// in confusionTurnStartHandler.test.js); the pin below asserts wrapper silence.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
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
  loadCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../automation/handlers/spells/confusionTurnStartHandler.js', () => ({
  handleConfusionTurnStart: vi.fn().mockResolvedValue({ behaviorText: 'Attacks nearest creature' }),
}));

vi.mock('../../combat/automation/automationExpressions.js', () => ({
  // Faithful-enough stub: numeric strings evaluate to their number so
  // healExpression pass-through is distinguishable from fixed heals.
  evaluateAutoExpression: vi.fn((expr) => (typeof expr === 'number' ? expr : Number(expr))),
}));

// The service/damage-chain mocks below cut the transitive import graph of
// the REAL auraDamageService / clearExpirationEffects / guardianOfFaithHandler
// modules (loaded via the barrel's expirationQueue → zoneDurationClock chain).
// Nothing in this file executes them; the mocks only keep the module graph
// light and side-effect-free at load.
vi.mock('../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../combat/summons/summonedCreatureService.js', () => ({
  removeSummonedCreatures: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/polymorphService.js', () => ({
  revertPolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/animalShapesService.js', () => ({
  revertAnimalShapes: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/truePolymorphService.js', () => ({
  revertTruePolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/shapechangeService.js', () => ({
  revertShapechange: vi.fn(),
}));

import { applyTurnStartEffects } from './expirations.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { handleConfusionTurnStart } from '../../automation/handlers/spells/confusionTurnStartHandler.js';

function resetMocks() {
  vi.clearAllMocks();
  localStorage.clear();
  window.dispatchEvent = vi.fn();
}

// ---------------------------------------------------------------------------
// ensureArray (private helper — tested via the barrel's applyTurnStartEffects)
// ---------------------------------------------------------------------------
describe('ensureArray', () => {
  it('rejects non-array turnStartEffects with the typed rejection message', async () => {
    getRuntimeValue.mockImplementation((name, prop) => {
      if (prop === 'targetEffects') return [];
      return null;
    });

    await expect(
      applyTurnStartEffects('TestCharacter', { turnStartEffects: 'not-an-array' }, 'TestCampaign'),
    ).rejects.toThrow('Expected array for turnStartEffects, got string');

    await expect(
      applyTurnStartEffects('TestCharacter', { turnStartEffects: null }, 'TestCampaign'),
    ).rejects.toThrow('Expected array for turnStartEffects, got null');
  });
});

// ---------------------------------------------------------------------------
// applyTurnStartEffects — handler types not pinned in sibling lanes
// ---------------------------------------------------------------------------
describe('applyTurnStartEffects — additional effect types', () => {
  beforeEach(() => {
    resetMocks();
    getRuntimeValue.mockImplementation((_name, _prop, _campaign) => null);
  });

  describe('vitalityOfTheTree_turn_start effect', () => {
    it.each([
      // isRageActive's canon is the EXACT base-Rage NAME match (W15(a) — a
      // tag gate is the disproved #423 shape, pinned in isRageActive.test.js).
      // Fixtures keep the gate field unambiguous: the active row carries NO
      // effect tag, the inactive row carries a rage tag under a non-Rage name
      // so a tag-based mutant of the handler gate fails here too.
      ['Rage buff active', [{ name: 'Rage' }], true],
      ['no buff named Rage (a rage tag alone does not arm it)', [{ name: 'Haste', effect: 'rage' }], false],
    ])('sets vitalityOfTheTreeAvailable to %s', async (_case, activeBuffs, expected) => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return activeBuffs;
        return null;
      });

      await applyTurnStartEffects('TestCharacter', {
        turnStartEffects: [{ type: 'vitalityOfTheTree_turn_start' }],
      }, 'TestCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCharacter',
        'vitalityOfTheTreeAvailable',
        expected,
        'TestCampaign',
      );
    });
  });

  describe('aura_of_life_turn_start_heal effect', () => {
    it('heals dropped-to-0 character to 1 HP and logs the hp_change entry', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'auraOfLifeHpMaxProtected') return true;
        if (prop === 'hitPoints') return 20;
        if (prop === 'currentHitPoints') return 0;
        return null;
      });

      await applyTurnStartEffects('TestCharacter', {
        turnStartEffects: [{ type: 'aura_of_life_turn_start_heal' }],
      }, 'TestCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCharacter',
        'currentHitPoints',
        1,
        'TestCampaign',
      );
      expect(addEntry).toHaveBeenCalledWith('TestCampaign', {
        type: 'hp_change',
        targetName: 'TestCharacter',
        delta: 1,
        isHealing: true,
        sourceName: null,
        note: 'Aura of Life (1 HP at start of turn)',
      });
    });

    it.each([
      // Each row seeds hitPoints so the gate UNDER TEST is the operative
      // exit: unseeded, every row would also exit via the `storedMaxHp ==
      // null` early-return and a removed flag/>0 guard would slip past.
      ['protection flag false', { auraOfLifeHpMaxProtected: false, hitPoints: 20, currentHitPoints: 0 }],
      ['already above 0 HP', { auraOfLifeHpMaxProtected: true, hitPoints: 20, currentHitPoints: 5 }],
    ])('does not write currentHitPoints when %s', async (_case, values) => {
      getRuntimeValue.mockImplementation((name, prop) => values[prop] ?? null);

      await applyTurnStartEffects('TestCharacter', {
        turnStartEffects: [{ type: 'aura_of_life_turn_start_heal' }],
      }, 'TestCampaign');

      // Zero-write census over ALL currentHitPoints writes — value-blind, so
      // no bad write shape can slip past the gate assertion.
      expect(setRuntimeValue.mock.calls.filter(([, key]) => key === 'currentHitPoints')).toEqual([]);
      // No heal → no phantom hp_change row either.
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('confusion_turn_start effect', () => {
    it('delegates to handleConfusionTurnStart and writes NO log row of its own; the handler\'s single log is the surviving face (owner ruling SESSION 25)', async () => {
      handleConfusionTurnStart.mockResolvedValue({ behaviorText: 'Attacks nearest creature' });

      await applyTurnStartEffects('TestCharacter', {
        turnStartEffects: [{ type: 'confusion_turn_start' }],
      }, 'TestCampaign');

      expect(handleConfusionTurnStart).toHaveBeenCalledWith('TestCharacter', 'TestCampaign');
      // The wrapper must stay log-silent — its duplicate re-log was dropped;
      // the handler logs the behavior exactly once (pinned live in
      // confusionTurnStartHandler.test.js). A re-added re-log fails here.
      expect(addEntry).not.toHaveBeenCalled();

      // Delegate found no confusion te (the real handler returns null then) —
      // equally silent, no phantom row.
      handleConfusionTurnStart.mockResolvedValue(null);
      await applyTurnStartEffects('TestCharacter', {
        turnStartEffects: [{ type: 'confusion_turn_start' }],
      }, 'TestCampaign');

      expect(handleConfusionTurnStart).toHaveBeenCalledTimes(2);
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('regenerate_turn_start_heal effect — fix#356(a) exact-HP census', () => {
    // One-authoritative-writer: the typed disk-expression row (healExpression
    // from spells.json automation) and the flat-1 spell-buff tick heal the
    // SAME RAW event ("regains 1 hit point at the start of each of its
    // turns"). Pre-fix double-write made the old flat-mock arm
    // indistinguishable (+1 tick invisible, #1296 harvest). The stateful
    // store makes every currentHitPoints write visible, so "exactly once"
    // is a census, not a toHaveBeenCalledWith hope.
    it.each([
      [
        'typed disk-expression row + regenerateActive: the expression pays EXACTLY once (10+3=13); the flat-1 sibling tick skips via the turn-seam latch',
        true,
        [{ type: 'regenerate_turn_start_heal', healExpression: '3' }],
        [13],
      ],
      [
        'regenerateActive WITHOUT a typed row (cast lanes stamp the flag bare): the flat-1 fallback pays exactly once (10+1=11)',
        true,
        [],
        [11],
      ],
      [
        'regenerateActive false: no heal write at all',
        false,
        [{ type: 'regenerate_turn_start_heal', healExpression: '3' }],
        [],
      ],
    ])('%s', async (_case, regenerateActive, turnStartEffects, expectedWrites) => {
      const store = { regenerateActive, hitPoints: 20, currentHitPoints: 10 };
      getRuntimeValue.mockImplementation((_name, prop) => store[prop] ?? null);
      const hpWrites = [];
      setRuntimeValue.mockImplementation(async (_name, prop, value) => {
        if (prop === 'currentHitPoints') { hpWrites.push(value); store[prop] = value; }
      });

      await applyTurnStartEffects('TestCharacter', { turnStartEffects }, 'TestCampaign');

      expect(hpWrites).toEqual(expectedWrites);
    });
  });
});