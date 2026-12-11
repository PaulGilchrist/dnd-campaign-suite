// @maintained-by-ai 2026-12-11
// Unit lane for resolveFrightfulAura() save/apply via handle(): aura targeting
// (allies / caster / out-of-range skipped), NPC auto-save resolution with the
// per-ruleset expiration window, aura-target storage, and player save-prompt
// branching (fail / success / rejected listener). The activation state machine
// lives in avengingAngelHandler.test.js; pure readers isAuraTarget()/isActive()
// and damage cleanup have sibling suites. The sweep-seam drain behavior of the
// {rounds, until} pairs pinned here is proven in expirationQueue.test.js, and
// the inverse-clear dispatch of the effect legs in clearExpirationEffects.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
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

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: {
    guid: vi.fn(),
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
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import utils from '../../../ui/utils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';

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

// First-use activation runtime state: angel not yet active, no buffs carried,
// every other key null (restUsed falsy ⇒ first-use path, conditions empty).
function mockFirstUseRuntimeState() {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'avengingAngelActive') return false;
    if (key === 'activeBuffs') return [];
    return null;
  });
}

describe('avengingAngelHandler.handle - frightfulAura', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAllyList.mockReturnValue([]);
    isWithinRange.mockResolvedValue(true);
    mockFirstUseRuntimeState();
  });

  it('targets exactly the in-range, non-ally, non-self enemies who fail their save', async () => {
    getAllyList.mockReturnValue(['Ally1', 'Ally2']);
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Ally1', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        { name: 'Ally2', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        { name: 'TestPaladin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        { name: 'FarEnemy', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        { name: 'Goblin1', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        { name: 'Goblin2', type: 'npc', saveBonuses: { wis: 20 }, conditions: [] },
        { name: 'Goblin3', type: 'npc', saveBonuses: { wis: 1 }, conditions: [] },
      ],
    });
    isWithinRange.mockImplementation(async (source, target) => target !== 'FarEnemy');
    rollD20.mockReturnValue(1);
    utils.guid.mockReturnValue('test-guid');

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // Skipped entirely — allies, the caster, out-of-range: no save result sent.
    expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'Ally1', expect.anything());
    expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'Ally2', expect.anything());
    expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'TestPaladin', expect.anything());
    expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'FarEnemy', expect.anything());
    // In-range NPCs all roll against saveDc 14 (buildSaveDc mock = 8 + CHA 3 + prof 3), roll 1.
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin1', expect.objectContaining({ success: false, roll: 1, saveBonus: 0 }));
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin2', expect.objectContaining({ success: true }));
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin3', expect.objectContaining({ success: false, roll: 1, saveBonus: 1 }));
    // Only the failures become frightened; the successful save is untouched.
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin1', 'activeConditions', ['frightened'], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin3', 'activeConditions', ['frightened'], campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin2', 'activeConditions', expect.anything(), campaignName);
    // Expirations only for failures (the {rounds, until} window pin lives in the it.each below).
    expect(addExpiration).toHaveBeenCalledTimes(2);
    // Aura-target list holds exactly the in-range failures, in encounter order.
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', ['Goblin1', 'Goblin3'], campaignName);
  });

  // LANE G1 (owner ruling D4=A 2026-11-29) + LANE G5 (owner ruling W1=A
  // 2026-11-30): the Avenging Angel feature window is authored PER RULESET —
  // 5e "For 1 hour" (classes.json:8373) ⇒ FINITE 600-round clock; 2024 "for 10
  // minutes" (classes.json:7943) ⇒ 100-round clock. The sweep class is DERIVED
  // by the real sweepClassForRounds (durationLadder.js is a zero-import leaf and
  // is NOT mocked), so the raw-arg pins below prove the producer wrote the right
  // count+marker pair. The effects array is the EXACT INVERSE of what the drain
  // dispatch must undo (frightened condition strip + aura-tracking leg). Seam/
  // maturity behavior of both pairs is proven in expirationQueue.test.js; the
  // effect-leg dispatch in clearExpirationEffects.test.js.
  it.each([
    ['5e (rules field absent — binary-idiom default)', undefined, 600, 'rest'],
    ['2024', '2024', 100, 'combat'],
  ])('NPC fails save — %s: frightened applied and %i-round "%s" expiration scheduled', async (label, rules, rounds, until) => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Goblin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
      ],
    });
    rollD20.mockReturnValue(5);
    utils.guid.mockReturnValue('test-guid');

    await handle(makeAction(), makePlayerStats({ rules }), campaignName, null);

    // saveDc 14; roll 5 + wis 0 = 5 < 14 = fail
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin', expect.objectContaining({
      success: false,
      roll: 5,
      saveBonus: 0,
      rawRolls: [5, 5],
    }));
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['frightened'], campaignName);
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestPaladin',
      targetName: 'Goblin',
      effects: [
        { type: 'condition', condition: 'frightened' },
        { type: 'avenging_angel_aura' },
      ],
      campaignName,
      rounds,
      until,
    });
  });

  it('NPC that succeeds on the save gets the result but no frightened and no expiration', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Goblin', type: 'npc', saveBonuses: { wis: 20 }, conditions: [] },
      ],
    });
    rollD20.mockReturnValue(1);
    utils.guid.mockReturnValue('test-guid');

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // saveDc 14; roll 1 + 20 = 21 >= 14 = success
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin', expect.objectContaining({
      success: true,
      roll: 1,
      saveBonus: 20,
      total: 21,
    }));
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), campaignName);
    expect(addExpiration).not.toHaveBeenCalled();
  });

  it('falls back through saveBonuses: missing bonuses → 0, wisdom key → its value', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'NoBonusGoblin', type: 'npc', conditions: [] },
        { name: 'WisdomGoblin', type: 'npc', saveBonuses: { wisdom: 5 }, conditions: [] },
      ],
    });
    rollD20.mockReturnValue(1);
    utils.guid.mockReturnValue('test-guid');

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // Both fail against saveDc 14: 1 + 0 = 1 and 1 + 5 = 6.
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'NoBonusGoblin', expect.objectContaining({
      success: false,
      saveBonus: 0,
    }));
    expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'WisdomGoblin', expect.objectContaining({
      success: false,
      saveBonus: 5,
    }));
  });

  it('player who fails the prompted save gets frightened, the expiration, and a save_result log', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'EnemyPlayer', type: 'player' },
      ],
    });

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
      expect(setRuntimeValue).toHaveBeenCalledWith('EnemyPlayer', 'activeConditions', ['frightened'], campaignName);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        targetName: 'EnemyPlayer',
        success: false,
      }));
    });
  });

  it('player who succeeds gets only a save_result log — no auto-save result, no expiration', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'EnemyPlayer', type: 'player' },
      ],
    });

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

  it('swallows a rejected save-listener promise without side-effects', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'EnemyPlayer', type: 'player' },
      ],
    });

    vi.mocked(createSaveListener).mockReturnValue({
      promptId: 'test-prompt-id',
      promise: Promise.reject(new Error('save listener error')),
    });

    await expect(
      handle(makeAction(), makePlayerStats(), campaignName, null)
    ).resolves.toBeDefined();

    // Let the .catch leg run before asserting the absence of side-effects.
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      targetName: 'EnemyPlayer',
    }));
    expect(addExpiration).not.toHaveBeenCalled();
  });
});