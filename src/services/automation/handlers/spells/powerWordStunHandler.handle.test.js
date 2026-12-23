// @maintained-by-ai 2026-12-11
/**
 * SOLE lane for powerWordStunHandler.js — LIVE via automation/index.js:249,557
 * (`power_word_stun` dispatch). powerWordStunService.test.js vi.mock's
 * executeHandler and cites THIS lane for HP banding/condition writes, so nothing
 * here duplicates sibling coverage.
 * 2024 RAW pinned (2024 spells.json Power Word Stun verbatim: "If the target has
 * 150 Hit Points or fewer, it has the Stunned condition. Otherwise, its Speed is 0
 * until the start of your next turn"): ≤150 (boundary INCLUDED — pinned at exactly
 * 150 via the hit_points.current fallback fixture) → stunned, no save, with
 * activeConditionMeta { dc, ability:'con' } for recurring CON saves; >150
 * (2024 caster) → speed_zero with addExpiration expireOnCreatureName=caster
 * (turn-seam expiry, rounds: undefined). Unknown HP (no currentHp, no
 * hit_points.current) on a 2024 caster falls to the speed_zero branch —
 * pinned behavior, not a rules claim.
 * Consolidated 2026-12-11 (19 → 10): per-path log/meta/expiration assertions folded
 * into the two comprehensive path tests; the two non-array coercion tests merged
 * (same Array.isArray-false branch); the >150 hit_points fallback test dropped
 * (fallback pinned once, at the RAW boundary); the addEntry-rejection speed_zero
 * twin dropped (identical .catch pattern); the no-automation edge test dropped
 * (production dispatch is keyed on automation.type — unreachable branch).
 * Mock isolation: addEntry's resolve implementation is re-armed in beforeEach so a
 * rejecting test cannot leak its implementation (vi.clearAllMocks keeps impls).
 * Added 2026-12-18 (10 → 11): speed_zero non-array coercion twin (backlog :721 —
 * mirrors the handler's :12-13 Array.isArray guard onto the speed_zero path;
 * string input would spread char-by-char unguarded).
 * Migrated 2026-12-21 (#925 Class-D, B2-3 no-save-no-claim): the cast-time
 * save_result row (success:false, rollType 'save-power-word-stun') is REMOVED —
 * Power Word Stun rolls no save at cast in either edition; the honest rows are
 * the per-band condition-applied entry + the counterspell ledger. Both band
 * tests now pin the ABSENCE of any save_result row (strongest form: filter all
 * addEntry calls), and the Stunned path pins its condition-applied row.
 * Split 2026-12-23 (#1198 S178, mirroring the #1046 fleshToStone edition split):
 * the >150 band was ungated — the 2024 speed_zero face ran for 5e casters too,
 * though the 5e text says "Otherwise, the spell has no effect". Now: 2024 caster
 * (rules:'2024') → speed_zero (face byte-identical to the pre-split pins; the
 * unknown-HP routing pin follows the 2024 caster); 5e caster (default/absent
 * rules) → NO effect: zero setRuntimeValue/addExpiration/addTargetResult writes,
 * one ability_use cast row, no condition/save_result rows. The dead actionsTaken
 * local (declared+pushed, never read — Class E trace in the fixpass record) was
 * deleted with the restructure.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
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

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

import { handle } from './powerWordStunHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

const campaignName = 'test-campaign';
const casterName = 'TestCaster';

function makeAction() {
  return { name: 'Power Word Stun', automation: { type: 'power_word_stun', saveDc: 15 } };
}

function makePlayerStats(rules) {
  // #1198 edition split (mirrors fleshToStoneHandler.test.js:66-77): the >150
  // face is driven by the caster's rules field (is2024, explicit-wins defaults
  // '5e') — 2024 → Speed 0 anchor, 5e (default/absent) → the spell has no effect.
  return {
    name: casterName,
    ...(rules ? { rules } : {}),
  };
}

const lowHpContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const highHpContext = {
  creatures: [
    { name: 'Dragon', type: 'monster', currentHp: 300, maxHp: 500 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const mysteryHpContext = {
  creatures: [
    { name: 'Mystery', type: 'monster' },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

function setupMocks({ context, targetName, conditions = [], meta = {} }) {
  getCombatContext.mockResolvedValue(context);
  buildSaveDc.mockReturnValue(15);
  resolveTarget.mockResolvedValue({ target: { name: targetName } });
  getRuntimeValue.mockImplementation((_entity, key) => {
    if (key === 'activeConditions') return conditions;
    if (key === 'activeConditionMeta') return meta;
    return null;
  });
}

function conditionsWrittenTo(targetName) {
  const call = setRuntimeValue.mock.calls.find(
    c => c[0] === targetName && c[1] === 'activeConditions'
  );
  return call?.[2];
}

describe('powerWordStunHandler.handle - guard paths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should return an automation_info popup when combat has no creatures', async () => {
    for (const context of [null, {}, { creatures: [] }]) {
      getCombatContext.mockResolvedValue(context);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    }
  });

  it('should return an automation_info popup when no target is resolved', async () => {
    getCombatContext.mockResolvedValue(lowHpContext);
    for (const resolved of [null, {}, { target: {} }]) {
      resolveTarget.mockResolvedValue(resolved);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No target selected');
    }
  });
});

describe('powerWordStunHandler.handle - target with 150 HP or fewer (Stunned)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should apply Stunned + CON-save meta, log NO save_result (B2-3 saveless), and report the HP band', async () => {
    setupMocks({ context: lowHpContext, targetName: 'Goblin' });
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      casterName,
      spellName: 'Power Word Stun',
      saveType: 'CON',
      saveDc: 15,
      attackScope: 'single',
    }));
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      saveResult: 'failure',
      conditions: ['stunned'],
      appliedDamage: 0,
    }));
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['stunned'], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      'activeConditionMeta',
      { stunned: { dc: 15, ability: 'con' } },
      campaignName,
    );
    // B2-3 no-save-no-claim (#925 Class-D): the cast rolls no save in either
    // edition (the CON save is the end-of-turn repeat, pinned via the meta
    // above), so NO save_result row may exist in the log.
    expect(addEntry.mock.calls.filter(c => c[1]?.type === 'save_result')).toHaveLength(0);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Stunned',
    }));
    expect(result.payload.description).toContain('Stunned');
    expect(result.payload.description).toContain('5 HP');
    expect(result.payload.description).toContain('150 or fewer');
  });

  it('should replace an existing stunned condition instead of duplicating it', async () => {
    setupMocks({ context: lowHpContext, targetName: 'Goblin', conditions: ['stunned', 'Frightened'] });
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(conditionsWrittenTo('Goblin')).toEqual(['Frightened', 'stunned']);
  });

  it('should coerce non-array stored conditions (null or string) to a clean list', async () => {
    for (const stored of [null, 'stunned']) {
      vi.clearAllMocks();
      setupMocks({ context: lowHpContext, targetName: 'Goblin', conditions: stored });
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(conditionsWrittenTo('Goblin')).toEqual(['stunned']);
    }
  });
});

describe('powerWordStunHandler.handle - 2024 target with more than 150 HP (Speed 0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should apply speed_zero with caster-turn expiration, log it, and store no stun meta', async () => {
    setupMocks({ context: highHpContext, targetName: 'Dragon' });
    const result = await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith('Dragon', 'activeConditions', ['speed_zero'], campaignName);
    expect(setRuntimeValue.mock.calls.some(call => call[1] === 'activeConditionMeta')).toBe(false);
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Dragon',
      saveResult: 'failure',
      conditions: ['speed_zero'],
      appliedDamage: 0,
    }));
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: casterName,
      targetName: 'Dragon',
      effects: [expect.objectContaining({ type: 'speed_zero', condition: 'speed_zero' })],
      campaignName,
      rounds: undefined,
      expireOnCreatureName: casterName,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Dragon',
      condition: 'Speed 0',
    }));
    // B2-3 (#925 Class-D): the former shared cast-time save_result row is gone
    // for this band too — no save is rolled at cast in either edition.
    expect(addEntry.mock.calls.filter(c => c[1]?.type === 'save_result')).toHaveLength(0);
    expect(result.payload.description).toContain('Speed is 0');
    expect(result.payload.description).toContain('more than 150');
    expect(result.payload.description).toContain('300 HP');
  });

  it('should append speed_zero to existing conditions without filtering', async () => {
    setupMocks({ context: highHpContext, targetName: 'Dragon', conditions: ['frightened'] });
    await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

    expect(conditionsWrittenTo('Dragon')).toEqual(['frightened', 'speed_zero']);
  });

  it('should coerce non-array stored conditions (null or string) to a clean list', async () => {
    for (const stored of [null, 'frightened']) {
      vi.clearAllMocks();
      setupMocks({ context: highHpContext, targetName: 'Dragon', conditions: stored });
      await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

      expect(conditionsWrittenTo('Dragon')).toEqual(['speed_zero']);
    }
  });
});

describe('powerWordStunHandler.handle - 5e target with more than 150 HP (no effect)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should apply NOTHING (zero condition/expiration/ledger writes) and log one ability_use cast row', async () => {
    setupMocks({ context: highHpContext, targetName: 'Dragon' });
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // 5e SRD 5.1: "Otherwise, the spell has no effect." — no condition, no
    // expiration, no counterspell-ledger row (nothing applied → nothing to roll back).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addTargetResult).not.toHaveBeenCalled();
    // The cast ledger stays (the spell WAS cast — pre-branch, slot spent).
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      casterName,
      spellName: 'Power Word Stun',
    }));
    // B2-3 (#925 Class-D): no save_result row in any band; the no-effect band's
    // honest row is the ability_use cast entry — and NO condition row exists.
    expect(addEntry.mock.calls.filter(c => c[1]?.type === 'save_result')).toHaveLength(0);
    expect(addEntry.mock.calls.filter(c => c[1]?.type === 'condition')).toHaveLength(0);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: casterName,
      abilityName: 'Power Word Stun',
    }));
    expect(result.payload.description).toContain('no effect');
    expect(result.payload.description).toContain('300 HP');
    expect(result.payload.description).toContain('more than 150');
  });
});

describe('powerWordStunHandler.handle - HP lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should resolve HP via hit_points.current fallback and treat exactly 150 as stunned (RAW "150 or fewer")', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Blob', type: 'monster', hit_points: { current: 150 } },
        { name: casterName, gridX: 5, gridY: 10 },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    });
    resolveTarget.mockResolvedValue({ target: { name: 'Blob' } });
    buildSaveDc.mockReturnValue(15);
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('150 HP');
    expect(result.payload.description).toContain('Stunned');
    expect(conditionsWrittenTo('Blob')).toEqual(['stunned']);
  });

  it('should route unknown HP (no currentHp, no hit_points.current) to the 5e no-effect branch', async () => {
    // #1198: the 5e text's only non-stun outcome is "the spell has no effect" —
    // an unknown-HP target cannot be proven ≤150, so the stun band cannot fire.
    getCombatContext.mockResolvedValue(mysteryHpContext);
    resolveTarget.mockResolvedValue({ target: { name: 'Mystery' } });
    buildSaveDc.mockReturnValue(15);
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    expect(result.payload.description).toContain('unknown HP');
    expect(result.payload.description).toContain('no effect');
  });

  it('should route unknown HP to the speed_zero branch for a 2024 caster', async () => {
    // The pre-split unknown-HP routing pin, preserved on the edition whose else
    // band IS Speed 0 ("Otherwise, its Speed is 0 until the start of your next
    // turn") — the 2024 text's only non-stun outcome.
    getCombatContext.mockResolvedValue(mysteryHpContext);
    resolveTarget.mockResolvedValue({ target: { name: 'Mystery' } });
    buildSaveDc.mockReturnValue(15);
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

    expect(result.payload.description).toContain('unknown HP');
    expect(result.payload.description).toContain('Speed is 0');
    expect(conditionsWrittenTo('Mystery')).toEqual(['speed_zero']);
  });
});

describe('powerWordStunHandler.handle - log failure resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockImplementation(() => Promise.resolve());
  });

  it('should still apply Stunned and return the popup when addEntry rejects', async () => {
    setupMocks({ context: lowHpContext, targetName: 'Goblin' });
    addEntry.mockImplementation(() => Promise.reject(new Error('log error')));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(conditionsWrittenTo('Goblin')).toEqual(['stunned']);
    expect(result.payload.description).toContain('Stunned');
  });
});