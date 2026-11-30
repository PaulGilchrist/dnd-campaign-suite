// @maintained-by-ai 2026-10-15
// Unit lane for resolveFrightfulAura() save/apply via handle(): creature filtering,
// NPC auto-saves, player save-prompt branching, aura-target storage, rejection handling.
// Activation state machine lives in avengingAngelHandler.test.js; pure readers
// isAuraTarget()/isActive() and damage cleanup have their own sibling suites.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
  setRuntimeObject: vi.fn().mockResolvedValue(undefined),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: {
    guid: vi.fn(),
    getName: vi.fn((n) => n),
  },
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn().mockReturnValue([]),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn().mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve({ success: false, roll: 12, total: 15 }),
  }),
  buildSaveDc: vi.fn().mockReturnValue(14),
}));

import { handle } from './avengingAngelHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollD20 } from '../../../dice/diceRoller.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import utils from '../../../ui/utils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestPaladin',
    level: 7,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Avenging Angel',
    automation: { type: 'avenging_angel', flySpeed: 60, hover: false, ...automation },
  };
}

describe('avengingAngelHandler.handle - frightfulAura', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllyList.mockReturnValue([]);
    isWithinRange.mockResolvedValue(true);
  });

  describe('creature filtering', () => {
    it('should skip allies, player name, and out-of-range creatures', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getAllyList.mockReturnValue(['FriendlyNPC']);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'FriendlyNPC', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
          { name: 'TestPaladin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
          { name: 'CloseEnemy', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
          { name: 'FarEnemy', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        ],
      });
      isWithinRange.mockImplementation(async (source, target) => target === 'CloseEnemy');
      rollD20.mockReturnValue(1);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'FriendlyNPC', expect.anything());
      expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'TestPaladin', expect.anything());
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'CloseEnemy', expect.anything());
      expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'FarEnemy', expect.anything());
    });
  });

  describe('NPC save resolution', () => {
    it('should apply frightened and addExpiration when NPC fails save', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        ],
      });
      rollD20.mockReturnValue(5);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // saveDc = 8 + 3 + 3 = 14, roll 5 + 0 = 5 < 14 = fail
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin', expect.objectContaining({
        success: false,
        roll: 5,
        saveBonus: 0,
        rawRolls: [5, 5],
      }));
      // LANE G1 (owner ruling D4=A 2026-11-29): exact raw-arg pin — the
      // authored "For 1 hour" window (5e classes.json:8373) converts to a
      // FINITE 600-round clock + the DERIVED ladder class (600 ⇒ 'rest'),
      // and the entry's effects are the EXACT INVERSE of what this producer
      // writes (frightened condition + aura-target tracking row).
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestPaladin',
        targetName: 'Goblin',
        effects: [
          { type: 'condition', condition: 'frightened' },
          { type: 'avenging_angel_aura' },
        ],
        campaignName,
        rounds: 600,
        until: 'rest',
      });
      // Real-table drain matrix (fix#41/#43 house pattern): an initiative
      // roll NEVER drains an hour-scale clock; a short OR long rest does;
      // maturity lands exactly at appliedRound + 600 — whichever-first.
      // INVERSE-CLEAR check: at the 607 maturity the REAL clearExpirationEffects
      // dispatch runs both legs — the frightened condition strip AND
      // handleAvengingAngelAura (the aura-tracking leg, reachable for the
      // first time; the aura key must be the array the producer stores,
      // which it seeds at activation).
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelAuraTargets') return ['Goblin'];
        return null;
      });
      const row = { target: 'Goblin', effects: [{ type: 'condition', condition: 'frightened' }, { type: 'avenging_angel_aura' }], appliedRound: 7, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 606, 'TestPaladin', campaignName, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 607, 'TestPaladin', campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
      // Aura leg actually fired: the target was filtered out of the list.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestPaladin', 'avengingAngelAuraTargets', [], campaignName
      );
    });

    // G5 (owner ruling W1=A 2026-11-30) — 2024 leg: the 2024 disk row
    // (classes.json:7943 "for 10 minutes") converts to a FINITE 100-round
    // clock + the DERIVED class (100 ⇒ 'combat'): the matrix FLIPS against
    // the 5e leg above — a new initiative roll NOW drains it, and maturity
    // lands at appliedRound + 100.
    it('2024 caster: frightfulAura clock is {100,combat} — drains at newCombat and rests, matures at +100', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        ],
      });
      rollD20.mockReturnValue(5);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestPaladin',
        targetName: 'Goblin',
        effects: [
          { type: 'condition', condition: 'frightened' },
          { type: 'avenging_angel_aura' },
        ],
        campaignName,
        rounds: 100,
        until: 'combat',
      });
      const row = { target: 'Goblin', effects: [{ type: 'condition', condition: 'frightened' }, { type: 'avenging_angel_aura' }], appliedRound: 7, expiryRounds: 100, expireOnCreatureName: null, until: 'combat' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      // Aura leg needs the array the producer stores (clearExpirationEffects
      // handleAvengingAngelAura is loud on a missing array — same re-mock as
      // the 600-round leg above).
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelAuraTargets') return ['Goblin'];
        return null;
      });
      expect(processExpirationList([row], 106, 'TestPaladin', campaignName, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 107, 'TestPaladin', campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
    });

    it('should send save result but not apply frightened when NPC succeeds', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'npc', saveBonuses: { wis: 20 }, conditions: [] },
        ],
      });
      rollD20.mockReturnValue(1);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // saveDc = 8 + 3 + 3 = 14, roll 1 + 20 = 21 >= 14 = success
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin', expect.objectContaining({
        success: true,
      }));
      expect(addExpiration).not.toHaveBeenCalled();
    });

    it('should handle missing saveBonuses and fallback to wisdom key', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });

      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'NoBonusGoblin', type: 'npc', conditions: [] },
          { name: 'WisdomGoblin', type: 'npc', saveBonuses: { wisdom: 5 }, conditions: [] },
        ],
      });
      rollD20.mockReturnValue(1);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // NoBonusGoblin: saveBonus defaults to 0, roll 1 + 0 = 1 < 14 = fail
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'NoBonusGoblin', expect.objectContaining({
        success: false,
        saveBonus: 0,
      }));
      // WisdomGoblin: saveBonus from wisdom key = 5, roll 1 + 5 = 6 < 14 = fail
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'WisdomGoblin', expect.objectContaining({
        success: false,
        saveBonus: 5,
      }));
    });
  });

  describe('storage', () => {
    it('should store only failed NPCs when mixing allies, successful, and failed NPCs', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getAllyList.mockReturnValue(['Ally1', 'Ally2']);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Ally1', type: 'npc', conditions: [] },
          { name: 'Goblin1', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
          { name: 'Ally2', type: 'npc', conditions: [] },
          { name: 'Goblin2', type: 'npc', saveBonuses: { wis: 20 }, conditions: [] },
          { name: 'Goblin3', type: 'npc', saveBonuses: { wis: 1 }, conditions: [] },
        ],
      });
      rollD20.mockReturnValue(1);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Ally1, Ally2 skipped; Goblin1 fails (1<14); Goblin2 succeeds (21>=14); Goblin3 fails (2<14)
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestPaladin',
        'avengingAngelAuraTargets',
        ['Goblin1', 'Goblin3'],
        campaignName,
      );
    });
  });

  describe('player creature handling', () => {
    it('should apply condition and log save_result when player fails save', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'EnemyPlayer', type: 'player' },
        ],
      });
      rollD20.mockReturnValue(20);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      vi.mocked(createSaveListener).mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: false, roll: 5, total: 8 }),
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      await vi.waitFor(() => {
        expect(addExpiration).toHaveBeenCalledWith({
          attackerName: 'TestPaladin',
          targetName: 'EnemyPlayer',
          effects: [
            { type: 'condition', condition: 'frightened' },
            { type: 'avenging_angel_aura' },
          ],
          campaignName,
          rounds: 600,
          until: 'rest',
        });
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'save_result',
          targetName: 'EnemyPlayer',
          success: false,
        }));
      });
    });

    it('should log save_result entry when player succeeds on WIS save', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'EnemyPlayer', type: 'player' },
        ],
      });
      rollD20.mockReturnValue(20);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      vi.mocked(createSaveListener).mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: true, roll: 15, total: 18 }),
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      await vi.waitFor(() => {
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          targetName: 'EnemyPlayer',
          saveType: 'WIS',
          saveDc: 14,
          dcSuccess: false,
        }));
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'save_result',
          targetName: 'EnemyPlayer',
          success: true,
          saveType: 'WIS',
          saveDc: 14,
        }));
      });

      expect(sendSaveResult).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should handle createSaveListener promise rejection without throwing', async () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'EnemyPlayer', type: 'player' },
        ],
      });
      rollD20.mockReturnValue(20);
      getAbilityModifier.mockReturnValue(3);
      utils.guid.mockReturnValue('test-guid');

      vi.mocked(createSaveListener).mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.reject(new Error('save listener error')),
      });

      await expect(
        handle(makeAction(), makePlayerStats(), campaignName, null)
      ).resolves.toBeDefined();

      await new Promise(resolve => setTimeout(resolve, 10));

      // Rejection must be swallowed with no frightened side-effects for the player
      expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        targetName: 'EnemyPlayer',
      }));
      expect(addExpiration).not.toHaveBeenCalled();
    });
  });
});
