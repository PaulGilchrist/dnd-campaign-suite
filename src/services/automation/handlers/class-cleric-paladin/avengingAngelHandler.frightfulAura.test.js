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

// condition-immunity oracle (isConditionImmune2024) mocked wholesale: this lane
// owns the handler's Frightful Aura gate; the oracle itself is proven in
// charmImmunity.test.js. Default false = the non-immune face every pre-gate pin
// rides; the #34(i) tests below flip it per target.
vi.mock('../../../rules/features/charmImmunity.js', () => ({
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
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
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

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
    isConditionImmune2024.mockResolvedValue(false);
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
    const roster = [{ name: 'Goblin1' }, { name: 'FarEnemy' }];

    await handle(makeAction(), makePlayerStats(), campaignName, null, roster);

    // Ruling #34(i) gate: consulted per in-range target on the THREADED roster
    // (never the runtime 'characters' bucket), and NOT for out-of-range targets
    // (they are never affected — no save_result row, immune or not).
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin1' }, roster, 'frightened');
    expect(isConditionImmune2024).not.toHaveBeenCalledWith({ name: 'FarEnemy' }, roster, 'frightened');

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
    const roster = [{ name: 'EnemyPlayer' }];

    await handle(makeAction(), makePlayerStats(), campaignName, null, roster);

    // Ruling #34(i) gate: the player save-resolve branch consults the oracle
    // on the threaded roster BEFORE arming the prompt (non-immune face).
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'EnemyPlayer' }, roster, 'frightened');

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

  // Ruling #34(i) (owner DECIDED, SESSION 34 wave 2 — ledger #34(i) deferred
  // lane): the 2024 GENERAL condition-immunity rule (2024 PHB p.28) — a 2024
  // creature immune to Frightened AUTOMATICALLY SUCCEEDS on Frightful Aura.
  // The #1037 auto-success face: an immune save_result row naming the
  // condition, zero condition writes, NO save at all (no GM-side roll on the
  // NPC face, no prompt on the player face), all-or-nothing per #34(iv) (no
  // aura tracking, no expiration). The gate sits ONE consult per target,
  // behind the range/ally/self filters and BEFORE the NPC/player branch split.
  describe('ruling #34(i) — Frightened-immunity gate', () => {
    it('immune NPC auto-succeeds — no roll, no save-result broadcast, no frightened, no expiration, no aura tracking', async () => {
      const roster = [{ name: 'SpiritGuardian', rules: '2024', immunities: ['frightened'] }];
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'SpiritGuardian', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        ],
      });
      isConditionImmune2024.mockResolvedValue(true);

      await handle(makeAction(), makePlayerStats(), campaignName, null, roster);

      // The oracle was consulted on the THREADED roster, by name only.
      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'SpiritGuardian' }, roster, 'frightened');
      // All-or-nothing per #34(iv): NO save at all — the GM-side roll never
      // happens and no result is broadcast for it.
      expect(rollD20).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      // Zero condition writes, no expiration, the immune target is NOT aura-tracked.
      expect(setRuntimeValue).not.toHaveBeenCalledWith('SpiritGuardian', 'activeConditions', expect.anything(), campaignName);
      expect(addExpiration).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', [], campaignName);
      // The #1037 audit face: the save_result row names the condition.
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        characterName: 'TestPaladin',
        targetName: 'SpiritGuardian',
        saveType: 'WIS',
        success: true,
        description: 'SpiritGuardian automatically succeeds on the WIS save against Frightful Aura (immune to the Frightened condition).',
      }));
    });

    it('immune player auto-succeeds — the save prompt is never armed, no frightened, no expiration', async () => {
      const roster = [{ name: 'EnemyPlayer', rules: '2024', immunities: ['frightened'] }];
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'EnemyPlayer', type: 'player' },
        ],
      });
      isConditionImmune2024.mockResolvedValue(true);

      await handle(makeAction(), makePlayerStats(), campaignName, null, roster);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'EnemyPlayer' }, roster, 'frightened');
      // All-or-nothing per #34(iv): the player save-resolve branch never runs —
      // no prompt, zero condition writes, no expiration, no aura tracking.
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalledWith('EnemyPlayer', 'activeConditions', expect.anything(), campaignName);
      expect(addExpiration).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', [], campaignName);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        characterName: 'TestPaladin',
        targetName: 'EnemyPlayer',
        saveType: 'WIS',
        success: true,
        description: 'EnemyPlayer automatically succeeds on the WIS save against Frightful Aura (immune to the Frightened condition).',
      }));
    });

    it('mixed aura — only the immune target is skipped; the non-immune target is Frightened (per-target)', async () => {
      const roster = [{ name: 'SpiritGuardian', rules: '2024', immunities: ['frightened'] }];
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'SpiritGuardian', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
          { name: 'Goblin', type: 'npc', saveBonuses: { wis: 0 }, conditions: [] },
        ],
      });
      // Per-target oracle: immune ONLY for the Spirit Guardian.
      isConditionImmune2024.mockImplementation(async (creature) => creature.name === 'SpiritGuardian');
      rollD20.mockReturnValue(1); // Goblin: 1 + 0 < saveDc 14 = fail
      utils.guid.mockReturnValue('test-guid');

      await handle(makeAction(), makePlayerStats(), campaignName, null, roster);

      // Immune face: no roll/result/condition/expiration/aura for it...
      expect(sendSaveResult).not.toHaveBeenCalledWith(campaignName, 'SpiritGuardian', expect.anything());
      expect(setRuntimeValue).not.toHaveBeenCalledWith('SpiritGuardian', 'activeConditions', expect.anything(), campaignName);
      // ...non-immune face (the strongest form): rolled, failed, Frightened,
      // expiration scheduled, aura-tracked.
      expect(sendSaveResult).toHaveBeenCalledWith(campaignName, 'Goblin', expect.objectContaining({ success: false }));
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['frightened'], campaignName);
      expect(addExpiration).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', ['Goblin'], campaignName);
    });
  });

  // B7-B #22 regression: the aura-tracking key's write race. The simulated
  // server queues every aura-key write in issue order and applies it ONLY when
  // this test flushes — the exact in-flight window (§6-#18) the un-awaited
  // append lived in. PRE-FIX DISCRIMINATOR: the old synchronous .then
  // callback pair both read the empty list and both issued only their own
  // name before any write landed — the FIFO flush leaves the LAST issue
  // standing (PlayerA lost). POST-FIX the chain reads at write time: append A
  // lands, append B reads it and stacks — both names survive.
  describe('concurrent player-save aura appends', () => {
    afterEach(() => {
      // Restore the file-default resolve-everything mock so this lane's
      // deferred aura writes can never leak into a sibling test.
      setRuntimeValue.mockImplementation(() => Promise.resolve(undefined));
    });

    it('two simultaneous failures both survive — read-at-write chaining, not last-issue-wins', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'PlayerA', type: 'player' },
          { name: 'PlayerB', type: 'player' },
        ],
      });
      vi.mocked(createSaveListener).mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: false, roll: 5, total: 8 }),
      });

      let auraStore = [];
      const pendingAuraWrites = [];
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'avengingAngelAuraTargets') return auraStore;
        if (key === 'avengingAngelActive') return false;
        if (key === 'activeBuffs') return [];
        return null;
      });
      // Simulated server: aura-key writes are issued into a queue and land
      // (store update + POST resolution) ONLY when this test releases them —
      // the in-flight window (§6-#18). The serialization contract is
      // observable at the queue: a chained writer STALLS at its first
      // unresolved write; an unchained writer issues every append at once.
      setRuntimeValue.mockImplementation((name, key, value) => {
        if (key === 'avengingAngelAuraTargets') {
          return new Promise((resolve) => {
            pendingAuraWrites.push({ value, resolve });
          });
        }
        return Promise.resolve();
      });

      const handlePromise = handle(makeAction(), makePlayerStats(), campaignName, null);
      // Phase 1 — SETUP: let the activation cascade run. handle() clears the
      // aura key BEFORE resolveFrightfulAura (the lane's FIRST aura write) and
      // suspends on it under this deferred mock — land the clear, then yield
      // again so the frightful-aura cascade (listeners → callbacks → baseline)
      // runs to its stall point.
      await new Promise(resolve => setTimeout(resolve, 0));
      while (pendingAuraWrites.length > 0) {
        const { value, resolve } = pendingAuraWrites.shift();
        auraStore = value;
        resolve();
      }
      await new Promise(resolve => setTimeout(resolve, 0));

      // Phase 2 — THE PIN: post-fix, EXACTLY ONE aura write is in flight — the
      // chain stalls behind the first unresolved write, so no second append can
      // read a stale list. PRE-FIX DISCRIMINATOR: the un-awaited callback pair
      // each read the empty list and issued their own-name append immediately,
      // plus the baseline — three in flight, two self-only.
      expect(pendingAuraWrites.length).toBe(1);

      // Phase 3 — release the queue in FIFO order (the server's apply order),
      // yielding between releases so the chain resumes and issues the next
      // write. Bounded: 20 rounds ≫ the 3-write worst case.
      for (let i = 0; i < 20 && pendingAuraWrites.length > 0; i++) {
        while (pendingAuraWrites.length > 0) {
          const { value, resolve } = pendingAuraWrites.shift();
          auraStore = value;
          resolve();
        }
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      await handlePromise;

      // Both failed savers are tracked — the second append READ the first's
      // landed value (read-at-write inside the chain), it did not race it.
      expect(auraStore).toEqual(['PlayerA', 'PlayerB']);
      // The awaited frightened writes landed for BOTH targets (§6-#18).
      expect(setRuntimeValue).toHaveBeenCalledWith('PlayerA', 'activeConditions', ['frightened'], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('PlayerB', 'activeConditions', ['frightened'], campaignName);
    });
  });
});