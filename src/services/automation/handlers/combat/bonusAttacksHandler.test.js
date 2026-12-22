// bonusAttacksHandler main lane — generic handle()/applyFlurryOfBlows mechanics:
// popup/modal payload structure, corrupt weapon-row refusal (Class A #1045 —
// the 1d4+0/Bludgeoning fabrication faces are retired), hit/crit/miss
// arithmetic, attack and damage log shapes, openHandTargets attach/dedupe,
// invisibility gating, null-result robustness, pluralization, and
// total-damage accounting.
//
// Lane ownership (bonusAttacksHandler trio):
// - cla143 sibling owns resolveFlurryWeaponStats unarmed_strike die selection +
//   rolled-vs-applied honesty in buildFlurryAbilityDesc.
// - cla144 sibling owns the Flurry of Healing and Harm lane: heal-formula
//   resolution, Hand of Harm automation lookup branches, scaling/alsoInflicts,
//   awaited applyDamageToTarget reads, the hasFlurryHealingHarm gate, and the
//   SOLE flurryHealingHarmUses decrement pins. Its header documents that the
//   main file's embedded describe('Flurry of Healing and Harm integration') may
//   be dropped — verified 2026-10-15: 6 of its 7 tests are superseded there.
//   The 7th (heal→harm lane switch when uses exhaust MID-flurry, uses=1 with
//   2 strikes) is pinned ONLY below — cla144's heal tests all run uses >=
//   attacks and its harm tests start at uses=0, so a stale-threaded-counter
//   bug would slip past cla144. If cla144 absorbs that seam, delete it here.
// All module boundaries are mocked; pins are deterministic handler contracts.
// @maintained-by-ai 2026-10-15
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
  rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  buildSaveDc: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyFlurryOfBlows } from './bonusAttacksHandler.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { applyHealingDirectly } from '../../common/healingRoll.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    // Ruling 4.6 (#883 residual): the ability_use row fires ONLY when the RAW
    // gate (canUseMartialArts — #42/B2-5 template) holds. The base fixture is
    // the RAW-true UNARMED face: a Monk with nothing equipped (equipped: [] —
    // no armor/shield lookups, every() vacuous). Tests that need the gate
    // CLOSED override class/inventory/equipment (see the ruling-4.6 describe).
    class: { name: 'Monk' },
    inventory: { equipped: [] },
    attacks: [{ hitBonus: 6, damage: '1d6+3', damageType: 'Bludgeoning' }],
    ...overrides,
  };
}

function makeCreature(name, hp = 10, ac = 12) {
  return { name, currentHp: hp, maxHp: hp, ac };
}

function makeCombatSummary(creatures) {
  return { creatures };
}

function mockDefaultDamageResult() {
  applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });
  rollExpression.mockReturnValue({ total: 5, rolls: [3, 2], modifier: 0 });
  rollExpressionDoubled.mockReturnValue({ total: 10, rolls: [3, 2, 3, 2], modifier: 0 });
}

// ── Tests ──────────────────────────────────────────────────────

describe('bonusAttacksHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(null);
    getTargetFromAttacker.mockReturnValue(null);
    getRuntimeValue.mockReturnValue(null);
    mockDefaultDamageResult();
  });

  describe('handle', () => {
    const action = {
      name: 'Heightened Flurry of Blows',
      automation: {
        type: 'bonus_attacks',
        attacks: 3,
        attackType: 'unarmed_strike',
      },
    };

    it('returns popup with automation_info type when no combat context', async () => {
      const result = await handle(action, makePlayerStats(), campaignName, mapName);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe(action.name);
      expect(result.payload.description).toContain('No combat context found');
      expect(result.payload.description).toContain(action.name);
      expect(result.payload.automation).toBe(action.automation);
    });

    it('returns popup with "No valid targets found" when combat has no creatures or only the player', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([]));
      let result = await handle(action, makePlayerStats(), campaignName, mapName);
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No valid targets found');

      getCombatSummary.mockReturnValue(makeCombatSummary([makeCreature('TestMonk', 20, 12)]));
      result = await handle(action, makePlayerStats(), campaignName, mapName);
      expect(result.payload.description).toContain('No valid targets found');
    });

    it('returns modal with creature targets excluding the player', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([
        makeCreature('TestMonk', 20, 12),
        makeCreature('Goblin', 7, 15),
        makeCreature('Orc', 15, 13),
      ]));

      const result = await handle(action, makePlayerStats(), campaignName, mapName);
      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('flurryOfBlows');
      expect(result.payload.creatureTargets).toEqual(['Goblin', 'Orc']);
      expect(result.payload.numAttacks).toBe(3);
      expect(result.payload.attackBonus).toBe(6);
      expect(result.payload.damageFormula).toBe('1d6+3');
      expect(result.payload.damageType).toBe('Bludgeoning');
      expect(result.payload.currentTargetName).toBeNull();
      expect(result.payload.campaignName).toBe(campaignName);
      expect(result.payload.mapName).toBe(mapName);
    });

    // No-fallback law (charter Class A — fixpass#1045 family sweep): this test
    // PREVIOUSLY pinned the resolveFlurryWeaponStats fabrication (attackBonus 0
    // / '1d4+0' / 'Bludgeoning' for a missing/corrupt attack row) — flipped to
    // the refusal behavior (strongest form): loud console.error + honest popup,
    // no modal, ZERO writes. Every builder row carries damageType (monk unarmed
    // rows stamp 'Bludgeoning'; weapon rows derive the equipment damage_type),
    // so a row missing the face is corrupt — never a monk row.
    it('refuses a missing/corrupt attack row — never fabricates 0/1d4+0/Bludgeoning (Class A #1045)', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([makeCreature('Goblin', 7, 15)]));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        let playerStats = makePlayerStats({ attacks: undefined });
        let result = await handle(action, playerStats, campaignName, mapName);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No weapon damage type found');
        expect(result.modalName).toBeUndefined();

        playerStats = makePlayerStats({ attacks: [undefined] });
        result = await handle(action, playerStats, campaignName, mapName);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No weapon damage type found');
        expect(result.modalName).toBeUndefined();

        expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // No-fallback law (charter Class A — fixpass#1065, the #1045 sibling faces
    // in resolveFlurryWeaponStats — the #1054 warMagicSpellHandler triplet
    // shape): the resolver's `entry?.hitBonus ?? 0` + `entry?.damage ??
    // '1d4+0'` tails FABRICATED a 0 to-hit + a 1d4+0 formula for a row that
    // kept its damageType but lost hitBonus/damage — every builder row authors
    // all faces, so absence is a defect row. The combined-corrupt guard now
    // refuses BEFORE the modal (ZERO writes); the loud console.error names the
    // defect + the corrupt row. The legal-0 leg pins the finiteness (not
    // truthiness) guard — a real hitBonus: 0 still rides.
    it('refuses a row missing hitBonus or damage — never fabricates 0/1d4+0 (Class A #1065)', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([makeCreature('Goblin', 7, 15)]));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        let playerStats = makePlayerStats({ attacks: [{ damage: '1d6+3', damageType: 'Bludgeoning' }] });
        let result = await handle(action, playerStats, campaignName, mapName);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Cannot use');
        expect(result.modalName).toBeUndefined();

        playerStats = makePlayerStats({ attacks: [{ hitBonus: 6, damageType: 'Bludgeoning' }] });
        result = await handle(action, playerStats, campaignName, mapName);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Cannot use');
        expect(result.modalName).toBeUndefined();

        // PP48 legal-0: finiteness, not truthiness — a legal hitBonus: 0 rides.
        playerStats = makePlayerStats({ attacks: [{ hitBonus: 0, damage: '1d6+3', damageType: 'Bludgeoning' }] });
        result = await handle(action, playerStats, campaignName, mapName);
        expect(result.type).toBe('modal');
        expect(result.payload.attackBonus).toBe(0);

        expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('passes action and playerStats through in modal payload', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([makeCreature('Goblin', 7, 15)]));
      const playerStats = makePlayerStats();
      const result = await handle(action, playerStats, campaignName, mapName);
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(playerStats);
    });

    // F29 (fixpass#973 — charter Class A) regression faces: the old
    // `auto.attacks || 3` tail FABRICATED three strikes (the 2024 lv10
    // Heightened Flurry count) for any row omitting the count. Every book
    // producer authors a positive integer (2014/2024 Flurry of Blows: 2;
    // 2024 Heightened Flurry: 3), so absence/zero is a defect row — refuse
    // loudly and validate-first (before any campaign lookup), never fabricate.
    it('refuses with a popup when the automation authors no attack count — never fabricates 3 (F29)', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const noCountAction = { name: 'Broken Flurry', automation: { type: 'bonus_attacks', attackType: 'unarmed_strike' } };
      const result = await handle(noCountAction, makePlayerStats(), campaignName, mapName);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No attack count found');
      expect(result.payload.automation).toBe(noCountAction.automation);
      expect(getCombatSummary).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('refuses attacks: 0 — zero is not a book attack count, never fabricates 3 (F29)', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const zeroAction = { name: 'Zero Flurry', automation: { type: 'bonus_attacks', attacks: 0 } };
      const result = await handle(zeroAction, makePlayerStats(), campaignName, mapName);
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No attack count found');
      expect(getCombatSummary).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('applyFlurryOfBlows', () => {
    const action = {
      name: 'Heightened Flurry of Blows',
      automation: {
        type: 'bonus_attacks',
        attacks: 3,
      },
    };

    const combatSummary = makeCombatSummary([
      makeCreature('TestMonk', 20, 12),
      makeCreature('Goblin', 7, 15),
      makeCreature('Orc', 15, 13),
    ]);

    it('returns null when distribution is falsy or combat summary is unavailable', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      let result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: null, numAttacks: 3 });
      expect(result).toBeNull();

      getCombatSummary.mockReturnValue(null);
      result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result).toBeNull();
    });

    // No-fallback law (charter Class A — fixpass#1045 family sweep): the
    // recompute path refuses the corrupt weapon row BEFORE every roll/damage/
    // log write — zero strikes, zero damage, zero runtime writes, loud
    // console.error (the handle-modal sibling refuses the same face above).
    it('refuses a corrupt weapon row with zero strikes and zero writes (Class A #1045)', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const result = await applyFlurryOfBlows({
          action, playerStats: makePlayerStats({ attacks: undefined }), campaignName,
          _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1,
        });

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No weapon damage type found');
        expect(rollD20).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('skips targets with 0 attacks and logs ability use', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      const result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 0, Orc: 3 }, numAttacks: 3 });
      expect(result.type).toBe('popup');
      expect(addEntry).toHaveBeenCalled();
      const abilityUseEntry = addEntry.mock.calls.find(
        call => call[1].type === 'ability_use'
      );
      expect(abilityUseEntry).toBeDefined();
      expect(abilityUseEntry[1].description).toContain('making 3 unarmed strikes');
      expect(abilityUseEntry[1].description).toContain('Total damage dealt: 0');
    });

    it('performs correct number of attacks per target', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20)
        .mockReturnValueOnce(18)
        .mockReturnValueOnce(12)
        .mockReturnValueOnce(20);

      const result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 2, Orc: 1 }, numAttacks: 3 });

      expect(rollD20).toHaveBeenCalledTimes(3);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('3/3 hits');
      expect(result.payload.description).toContain('1 critical');
    });

    it('includes detailed attack results for hits, misses, and crits', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20)
        .mockReturnValueOnce(1)   // natural 1 → auto miss
        .mockReturnValueOnce(20)  // natural 20 → crit
        .mockReturnValueOnce(10); // normal hit (6+10=16 >= 15)

      const result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1, Orc: 2 }, numAttacks: 3 });

      const desc = result.payload.description;
      expect(desc).toContain('Miss');
      expect(desc).toContain('CRIT');
      expect(desc).toContain('Hit');
      expect(desc).toContain('AC 15');
      expect(desc).toContain('AC 13');
      expect(desc).toContain('doubled dice');
      expect(desc).toContain('Bludgeoning');
      expect(desc).toContain('d20: 1 + 6 = 7');
      expect(desc).toContain('d20: 20 + 6 = 26');
    });

    it('does not deal damage on natural 1 (auto miss)', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(1);

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });

      expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('uses doubled damage dice on crit and normal dice on non-crit hit', async () => {
      getCombatSummary.mockReturnValue(combatSummary);

      vi.mocked(rollD20).mockReturnValue(20);
      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6+3');
      expect(rollExpression).not.toHaveBeenCalled();

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      mockDefaultDamageResult();
      vi.mocked(rollD20).mockReturnValue(15);
      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(rollExpression).toHaveBeenCalledWith('1d6+3');
      expect(rollExpressionDoubled).not.toHaveBeenCalled();
    });

    it('includes openHandTargets when player has open_hand_technique and hits, and excludes it when missing, missing, or attack misses', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      const actionWithOpenHand = {
        name: 'Flurry of Blows',
        automation: {
          type: 'bonus_attacks',
          attacks: 1,
        },
      };

      const playerStatsWithOpenHand = makePlayerStats({
        automation: {
          actions: [
            { type: 'open_hand_technique', name: 'Open Hand Technique' },
          ],
        },
      });

      // Has feature and hits → includes openHandTargets
      let result = await applyFlurryOfBlows({ action: actionWithOpenHand, playerStats: playerStatsWithOpenHand, campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toEqual([
        {
          targetName: 'Goblin',
          action: { type: 'open_hand_technique', name: 'Open Hand Technique' },
          playerStats: playerStatsWithOpenHand,
          campaignName,
          mapName,
        },
      ]);

      // No feature → no openHandTargets
      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      mockDefaultDamageResult();
      vi.mocked(rollD20).mockReturnValue(18);
      result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toBeUndefined();

      // Miss → no openHandTargets
      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(1);
      result = await applyFlurryOfBlows({ action: actionWithOpenHand, playerStats: playerStatsWithOpenHand, campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toBeUndefined();

      // Hits but 0 damage → still includes openHandTargets
      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 7 });
      result = await applyFlurryOfBlows({ action: actionWithOpenHand, playerStats: playerStatsWithOpenHand, campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toEqual([
        {
          targetName: 'Goblin',
          action: { type: 'open_hand_technique', name: 'Open Hand Technique' },
          playerStats: playerStatsWithOpenHand,
          campaignName,
          mapName,
        },
      ]);
    });

    it('only includes openHandTargets once per target even with multiple hits', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      const actionWithOpenHand = {
        name: 'Flurry of Blows',
        automation: {
          type: 'bonus_attacks',
          attacks: 3,
        },
      };

      const playerStatsWithOpenHand = makePlayerStats({
        automation: {
          actions: [
            { type: 'open_hand_technique', name: 'Open Hand Technique' },
          ],
        },
      });

      const result = await applyFlurryOfBlows({ action: actionWithOpenHand, playerStats: playerStatsWithOpenHand, campaignName, _mapName: mapName, distribution: { Goblin: 3 }, numAttacks: 3 });

      expect(result.openHandTargets).toHaveLength(1);
      expect(result.openHandTargets[0].targetName).toBe('Goblin');
    });

    it('skips targets not in combat or self when they appear in distribution', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);

      let result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { UnknownEnemy: 2, Goblin: 1 }, numAttacks: 3 });
      expect(rollD20).toHaveBeenCalledTimes(1);
      expect(result.type).toBe('popup');

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { TestMonk: 2, Goblin: 1 }, numAttacks: 3 });
      expect(rollD20).toHaveBeenCalledTimes(1);
      expect(result.type).toBe('popup');
    });

    it('logs attack roll, damage, and hp_change entries on hit but not on miss', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });

      let attackEntries = addEntry.mock.calls.filter(
        call => call[1].rollType === 'attack'
      );
      expect(attackEntries.length).toBe(1);
      expect(attackEntries[0][1].characterName).toBe('TestMonk');
      expect(attackEntries[0][1].targetName).toBe('Goblin');
      expect(attackEntries[0][1].targetAc).toBe(15);
      expect(attackEntries[0][1].hit).toBe(true);

      let damageEntries = addEntry.mock.calls.filter(
        call => call[1].rollType === 'damage'
      );
      expect(damageEntries.length).toBe(1);

      let hpEntries = addEntry.mock.calls.filter(
        call => call[1].type === 'hp_change'
      );
      expect(hpEntries.length).toBe(1);
      expect(hpEntries[0][1].delta).toBe(-4);
      expect(hpEntries[0][1].sourceName).toBe('TestMonk');

      // Now test miss path
      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(1);

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });

      attackEntries = addEntry.mock.calls.filter(
        call => call[1].rollType === 'attack'
      );
      expect(attackEntries.length).toBe(1);
      expect(attackEntries[0][1].hit).toBe(false);

      damageEntries = addEntry.mock.calls.filter(
        call => call[1].rollType === 'damage'
      );
      expect(damageEntries.length).toBe(0);

      hpEntries = addEntry.mock.calls.filter(
        call => call[1].type === 'hp_change'
      );
      expect(hpEntries.length).toBe(0);
    });

    // fixpass⚠#310 (PP39 tri-state + PP75): the retired `ac || 10` fabrication
    // face flipped to the honest one — a creature with no ac on the combat
    // summary renders 'N/A' + 'AC —', the verdict stays null, and no damage
    // rolls (the hit gate is null-exact). A legal ac: 0 keeps computing (PP48).
    it('renders a creature with no AC honestly — no verdict, no damage', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([
        makeCreature('TestMonk', 20, 12),
        { name: 'Mystery', currentHp: 5, maxHp: 5 },
      ]));
      vi.mocked(rollD20).mockReturnValue(12);

      const result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Mystery: 1 }, numAttacks: 1 });

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('AC —');
      expect(result.payload.description).toContain('N/A');
      expect(result.payload.description).not.toContain('AC 10');
      const attackEntry = addEntry.mock.calls.find(call => call[1].rollType === 'attack');
      expect(attackEntry[1].targetAc).toBeNull();
      expect(attackEntry[1].hit).toBeNull();
      expect(applyDamageToTarget.mock.calls).toEqual([]);
    });

    it('computes against a legal AC-0 target instead of falling it through to 10', async () => {
      getCombatSummary.mockReturnValue(makeCombatSummary([
        makeCreature('TestMonk', 20, 12),
        makeCreature('GlassGolem', 5, 0),
      ]));
      // d20(2) + 6 = 8 lands BELOW the fabricated 10: under the retired
      // `|| 10` this read as a MISS; the legal AC-0 verdict is 8 >= 0 → HIT.
      vi.mocked(rollD20).mockReturnValue(2);

      const result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { GlassGolem: 1 }, numAttacks: 1 });

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('AC 0');
      const attackEntry = addEntry.mock.calls.find(call => call[1].rollType === 'attack');
      expect(attackEntry[1].targetAc).toBe(0);
      expect(attackEntry[1].hit).toBe(true);
      expect(applyDamageToTarget).toHaveBeenCalled();
    });

    // No-fallback law (charter Class A — fixpass#1051, the #1047 A13/A14
    // roll-tail family): this test PREVIOUSLY pinned the laundering tails
    // (`rollResult?.total || 0` / `applyResult?.finalDamage || 0` → a "0
    // damage" popup claim for a roll that never happened / an application the
    // engine refused) — flipped to the refusal behavior (strongest form):
    // loud console.error + honest refusal popup, ZERO writes on the corrupt
    // face. A legal total: 0 / finalDamage: 0 rides through untouched
    // (PP48 legal-0 — pinned as the third face below).
    it('refuses a corrupt damage roll or an engine-refused application — never launders "0 damage" (Class A #1051)', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        // Roll-tail face: rollExpression null (unparseable formula — the #945
        // contract) → the strike refuses BEFORE the apply: zero apply calls,
        // zero rows, zero writes, loud console.error, refusal popup.
        getCombatSummary.mockReturnValue(combatSummary);
        vi.mocked(rollD20).mockReturnValue(18);
        rollExpression.mockReturnValue(null);

        let result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('no valid result');
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('flurry damage roll returned no valid result'), '1d6+3', null);

        // Apply-tail face: applyDamageToTarget null (its documented refusal
        // contract) → the strike refuses: the roll was real (it ran) but the
        // application never happened — no rows, no writes, refusal popup.
        vi.clearAllMocks();
        getCombatSummary.mockReturnValue(combatSummary);
        vi.mocked(rollD20).mockReturnValue(18);
        mockDefaultDamageResult();
        applyDamageToTarget.mockReturnValue(null);

        result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('no valid result');
        expect(applyDamageToTarget).toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('applyDamageToTarget returned no damage result'), 'Goblin', 5, null);

        // PP48 legal-0: a LEGAL total: 0 roll (die 1 + modifier -1) is a real
        // roll — it rides through untouched: the apply runs with raw 0, the
        // damage row commits with total/finalDamage 0, NO refusal fires.
        vi.clearAllMocks();
        getCombatSummary.mockReturnValue(combatSummary);
        vi.mocked(rollD20).mockReturnValue(18);
        rollExpression.mockReturnValue({ total: 0, rolls: [1], modifier: -1 });
        applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 7 });

        result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
        expect(result.type).toBe('popup');
        expect(applyDamageToTarget).toHaveBeenCalledWith(combatSummary, 'Goblin', 0, ['Bludgeoning'], expect.objectContaining({ attackerName: 'TestMonk' }));
        expect(consoleErrorSpy).not.toHaveBeenCalled();
        const damageEntry = addEntry.mock.calls.find(call => call[1].rollType === 'damage');
        expect(damageEntry[1].total).toBe(0);
        expect(damageEntry[1].finalDamage).toBe(0);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('ends invisibility when dealing damage > 0 but not when damage is 0', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith(
        'TestMonk',
        campaignName
      );

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 7 });

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    });

    it('handles playerStats.automation being undefined or missing actions array', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      let playerStats = makePlayerStats({ automation: undefined });
      let result = await applyFlurryOfBlows({ action: action, playerStats: playerStats, campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toBeUndefined();

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      playerStats = makePlayerStats({ automation: {} });
      result = await applyFlurryOfBlows({ action: action, playerStats: playerStats, campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.openHandTargets).toBeUndefined();
    });

    it('reports correct pluralization for crit count: "1 critical" vs "X criticals"', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(20);

      let result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.payload.description).toContain('1 critical');

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(20);

      result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 2 }, numAttacks: 2 });
      expect(result.payload.description).toContain('2 criticals');

      vi.clearAllMocks();
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(10);

      result = await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.payload.description).toContain('0 criticals');
    });

    it('accumulates total damage across multiple targets and logs ability_use entry', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });

      await applyFlurryOfBlows({ action: action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 2 }, numAttacks: 2 });

      const abilityEntries = addEntry.mock.calls.filter(
        call => call[1].type === 'ability_use'
      );
      expect(abilityEntries.length).toBe(1);
      expect(abilityEntries[0][1].abilityName).toBe(action.name);
      expect(abilityEntries[0][1].description).toContain('2 unarmed strikes');
      expect(abilityEntries[0][1].description).toContain('Total damage dealt: 8');
    });

    // Kept from the main suite's embedded describe('Flurry of Healing and Harm
    // integration') — the ONLY pin of the mid-flurry heal→harm lane switch:
    // healing strikes consume the threaded flurryHealingHarmUses counter and
    // the FIRST strike after it exhausts must take the damage lane and arm a
    // Hand of Harm CON save. A getRuntimeValue mock returning a constant uses=1
    // proves the loop threads the decremented local, not a stale re-read.
    // cla144 cannot catch this: its heal tests all run uses >= attacks (7/1,
    // 2/2) and its harm tests all start at uses=0. If cla144 ever absorbs the
    // seam, delete this test here.
    it('switches from Hand of Healing to Hand of Harm mid-flurry when uses exhaust', async () => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      vi.mocked(rollExpression).mockReturnValue({ total: 9, rolls: [6, 3], modifier: 0 });
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });
      applyHealingDirectly.mockReturnValue({ newHp: 15, actualHeal: 5, maxHp: 20 });
      buildSaveDc.mockReturnValue(14);
      createSaveListener.mockReturnValue({
        promptId: 'switch-prompt',
        promise: Promise.resolve({ promptId: 'switch-prompt', success: true }),
      });
      getRuntimeValue.mockImplementation((key, field, _cn) => {
        if (key === 'TestMonk' && field === 'flurryHealingHarmUses') return 1;
        return null;
      });

      const playerStats = makePlayerStats({
        level: 11,
        abilities: [{ name: 'Wisdom', bonus: 3 }],
        class: { name: 'Monk', class_levels: [{ level: 11, martial_arts_die: 6 }] },
        specialActions: [
          { name: 'Flurry of Healing and Harm' },
          {
            name: 'Hand of Harm',
            automation: {
              type: 'reaction_damage',
              damageExpression: '2d6',
              damageType: 'Necrotic',
              saveType: 'CON',
              saveDc: 14,
              scaling: { 11: '2d6', 17: '3d6' },
              alsoInflicts: 'disadvantage_next_attack',
            },
          },
        ],
      });

      const result = await applyFlurryOfBlows({ action: action, playerStats, campaignName, _mapName: mapName, distribution: { Goblin: 2 }, numAttacks: 2, healingTarget: 'Goblin' });

      // Strike 1 heals and burns the last use...
      expect(applyHealingDirectly).toHaveBeenCalledTimes(1);
      // Owner Q13 (2026-12-19): 5th arg = the target's own max — Goblin's
      // combatSummary row max (7, monster leg), never the healer's frame.
      expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 9, campaignName, 7);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'flurryHealingHarmUses', 0, campaignName);

      // ...strike 2 takes the harm lane: normal attack damage, CON save armed.
      expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 14,
      }));
      expect(result.handOfHarmSavePromises).toHaveLength(1);

      // Passing the save lets the handler's listener detach itself — no leak.
      const removeSpy = vi.spyOn(window, 'removeEventListener');
      window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'switch-prompt', success: true } }));
      await vi.waitFor(() => expect(removeSpy).toHaveBeenCalledWith('save-result', expect.any(Function)));
      removeSpy.mockRestore();
    });
  });

  // Ruling 4.6 (#883 residual — owner-adjudicated 2026-12-21): the MA
  // bonus-action ability_use row fires ONLY when the RAW conditions hold —
  // the #42/B2-5 template gate (attackWeaponUtils.canUseMartialArts). The
  // firing site (applyFlurryOfBlows) is SHARED by both editions (every Flurry
  // producer — 2014 Flurry of Blows + 2024 Flurry/Heightened Flurry —
  // dispatches through this one handler), and the template gate is edition-
  // agnostic by construction: ONE gate, both books' Martial Arts texts cited
  // in its doc (2014: "unarmed or wielding only monk weapons and you aren't
  // wearing armor or wielding a shield" / 2024: "unarmed or wielding only
  // Monk weapons and not wearing armor or wielding a Shield") — so the gate
  // evaluates the same RAW truth per edition with no branching. LOG ROW ONLY:
  // when the conditions fail the flurry still resolves (spend/modal economy =
  // #973's guarded face + the picker/success lanes, untouched) and the ledger
  // simply never claims the use.
  describe('ruling 4.6 — MA bonus-action row RAW gate', () => {
    const action = { name: 'Flurry of Blows', automation: { type: 'bonus_attacks', attacks: 1, attackType: 'unarmed_strike' } };
    const combatSummary = makeCombatSummary([
      makeCreature('TestMonk', 20, 12),
      makeCreature('Goblin', 7, 15),
    ]);

    beforeEach(() => {
      getCombatSummary.mockReturnValue(combatSummary);
      vi.mocked(rollD20).mockReturnValue(18);
      applyDamageToTarget.mockReturnValue({ finalDamage: 4, newHp: 6 });
    });

    function abilityUseEntries() {
      return addEntry.mock.calls.filter(call => call[1].type === 'ability_use');
    }

    // Positive face: the RAW-true UNARMED monk (base fixture) — the row fires
    // with the exact ledger content. rolled == applied (4) so the CLA-143
    // clamp note stays out of the pinned bytes.
    it('fires the row with exact content when the RAW conditions hold (unarmed monk)', async () => {
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0 });
      const result = await applyFlurryOfBlows({ action, playerStats: makePlayerStats(), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      expect(result.type).toBe('popup');
      const entries = abilityUseEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toEqual([campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestMonk',
        abilityName: 'Flurry of Blows',
        description: 'TestMonk used Flurry of Blows, making 1 unarmed strikes. Total damage dealt: 4.',
      })]);
    });

    // Negative faces — each RAW-condition dimension of the template gate
    // closed. Catalog rows mirror public/data/equipment.json (read-only census
    // 2026-12-21): Plate Armor = Armor/Heavy · Shield = Shield category ·
    // Longsword = Weapon, ['Versatile'] (NO Monk).
    it.each([
      ['wearing armor', { inventory: { equipped: ['Plate Armor'] }, equipment: [{ name: 'Plate Armor', equipment_category: 'Armor', armor_category: 'Heavy' }] }],
      ['wielding a shield', { inventory: { equipped: ['Shield'] }, equipment: [{ name: 'Shield', equipment_category: 'Shield', armor_category: 'Shield' }] }],
      ['wielding a non-monk weapon', { inventory: { equipped: ['Longsword'] }, equipment: [{ name: 'Longsword', equipment_category: 'Weapon', properties: ['Versatile'] }] }],
      ['not a Monk', { class: { name: 'Fighter' } }],
    ])('omits the row when the RAW conditions fail — %s — while the flurry still resolves (row-only scope)', async (_label, overrides) => {
      const result = await applyFlurryOfBlows({ action, playerStats: makePlayerStats(overrides), campaignName, _mapName: mapName, distribution: { Goblin: 1 }, numAttacks: 1 });
      // The row is ABSENT — the ledger never claims a Martial Arts use the
      // RAW conditions forbid (the positive pin above proves the exact-content
      // fire when they hold).
      expect(abilityUseEntries()).toHaveLength(0);
      // ...but the LOG-ROW-ONLY scope holds: the strike still rolls, damage
      // still applies, the popup still returns (#973's guarded face + the
      // picker/success lanes untouched).
      expect(rollD20).toHaveBeenCalledTimes(1);
      expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('1/1 hits');
    });
  });
});
