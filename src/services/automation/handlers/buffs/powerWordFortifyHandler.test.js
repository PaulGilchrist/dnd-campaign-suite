// @maintained-by-ai 2026-10-15
// Hermetic unit suite for powerWordFortifyHandler: all deps mocked, no timers/network/server state.
// Pins stable contracts — slot-level substitution precedence, dice/arith expression evaluation,
// eligible-target filtering, guard refusals (zero side effects), confirm popup/log payloads.
// Deterministic: no churn needed unless the handler's own behaviour or message copy changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, confirmPowerWordFortify } from './powerWordFortifyHandler.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as tempHpService from './tempHpService.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as allySelection from '../../../../hooks/useAllySelection.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as diceRoller from '../../../dice/diceRoller.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const playerName = 'Cleric';

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 7,
    proficiency: 3,
    ...overrides,
  };
}

function makeAction(automation = {}, extra = {}) {
  return {
    name: 'Power Word Fortify',
    // The disk row (2024 spells.json power-word-fortify) AUTHORS
    // tempHpExpression — the hermetic fixture mirrors the row shape; a row
    // without one is corrupt and refuses (its own pin below).
    automation: { type: 'power_word_fortify', tempHpExpression: '120', ...automation },
    ...extra,
  };
}

function makeCombatContext(creatureNames) {
  return {
    creatures: creatureNames.map((name) => ({ name, type: 'creature', currentHp: 10, maxHp: 20 })),
    players: [{ name: playerName }],
    placedItems: [],
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('powerWordFortifyHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rangeCheck.isWithinRange.mockResolvedValue(true);
    rangeValidation.rangeToFeet.mockReturnValue(60);
    diceRoller.rollExpression.mockReturnValue({ total: 30, rolls: [15, 15], modifier: 0 });
    allySelection.getAllyList.mockReturnValue([playerName, 'Ally1', 'Ally2']);
    damageUtils.getCombatContext.mockResolvedValue(
      makeCombatContext([playerName, 'Ally1', 'Ally2']),
    );
  });

  // ── handle: temp HP expression resolution ────────────────────

  describe('temp HP expression resolution', () => {
    // Charter Class A (B5-13 no-fallback law — the expression-family face, the
    // #1076-fu4 slot-level sibling): the retired `return '120'` tail FABRICATED
    // the temp-HP pool for a corrupt cast row. The disk row AUTHORS
    // tempHpExpression ('120 + ((spellSlotLevel - 7) * 5)'), so a row without
    // one is corrupt: loud console.error + honest refusal, ZERO writes. This
    // pin documented the fabrication; flipped to the refusal behavior
    // (strongest form).
    it('Class A: refuses a cast row with no tempHpExpression (never fabricated the 120 pool)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const result = await handle(
        makeAction({ tempHpExpression: '' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('could not resolve its temporary HP pool');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    it('rolls dice for dice expressions and returns the total in payload', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 45, rolls: [20, 20, 5], modifier: 0 });

      const result = await handle(makeAction({ tempHpExpression: '3d6+9' }), makePlayerStats(), campaignName, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('3d6+9');
      expect(result.payload.totalTempHp).toBe(45);
    });

    it('evaluates arithmetic expression with auto.slotLevel when provided', async () => {
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10', slotLevel: 8 }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.totalTempHp).toBe(80);
    });

    it('uses paid spell.level over playerStats.level', async () => {
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10' }, { spell: { level: 9 } }),
        makePlayerStats({ level: 20 }),
        campaignName,
        null,
      );

      expect(result.payload.totalTempHp).toBe(90);
    });

    it('uses metaCtx.slotLevel for upcast when spell.level absent', async () => {
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10' }, { metaCtx: { slotLevel: 8 } }),
        makePlayerStats({ level: 20 }),
        campaignName,
        null,
      );

      expect(result.payload.totalTempHp).toBe(80);
    });

    // Class A #1076-fu4 (B5-13 no-fallback law): the retired
    // `... || playerStats.level || 7` tail FABRICATED Power Word Fortify's
    // spell slot onto a corrupt cast row — the character level and the hardcoded
    // 7 stood in for the spell slot level. These two pins documented those
    // fabrications; they are flipped to the refusal behavior (strongest form).
    // A row with no slot source refuses LOUD before the pool roll, ZERO writes.
    it('Class A #1076-fu4: refuses a cast row with no slot level (never fabricated playerStats.level)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10' }),
        makePlayerStats({ level: 7 }),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    it('Class A #1076-fu4: refuses a cast row with no slot level and no character level (never fabricated the default 7)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10' }),
        makePlayerStats({ level: undefined }),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    it('computes the canonical 2024 pool: 120 at lv7, 125 at lv8, 130 at lv9', async () => {
      const expr = '120 + ((spellSlotLevel - 7) * 5)';
      const atLevel = async (level) => (await handle(
        makeAction({ tempHpExpression: expr, maxTargets: 6 }, { spell: { level } }),
        makePlayerStats({ level: 20 }),
        campaignName,
        null,
      )).payload.totalTempHp;

      expect(await atLevel(7)).toBe(120);
      expect(await atLevel(8)).toBe(125);
      expect(await atLevel(9)).toBe(130);
    });

    it('handles plain numeric expressions without rolling dice', async () => {
      const result = await handle(
        makeAction({ tempHpExpression: '50' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(result.payload.totalTempHp).toBe(50);
    });
  });

  // ── handle: roll failure ─────────────────────────────────────

  describe('roll failure', () => {
    it('returns popup when rollExpression returns null for dice expression', async () => {
      diceRoller.rollExpression.mockReturnValue(null);

      const result = await handle(makeAction({ tempHpExpression: '2d8' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Power Word Fortify');
      expect(result.payload.description).toBe('Power Word Fortify failed to roll temporary HP.');
    });

    it('returns popup when parseInt fails for non-numeric expression', async () => {
      const result = await handle(
        makeAction({ tempHpExpression: 'not_a_number' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Power Word Fortify failed to roll temporary HP.');
    });
  });

  // ── handle: combat context ───────────────────────────────────

  describe('combat context validation', () => {
    it('returns null when combat context is unavailable', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toBeNull();
    });

    it('returns popup when combat context exists but creatures array is null', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: null, players: [], placedItems: [] });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Power Word Fortify: No allies within range.');
    });
  });

  // ── handle: ally resolution ──────────────────────────────────

  describe('ally resolution', () => {
    it('uses stored ally list when available and non-empty', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2']),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(allySelection.getAllyList).toHaveBeenCalledWith(playerName);
      expect(result.type).toBe('modal');
    });

    it('falls back to all combat creatures when ally list is empty', async () => {
      allySelection.getAllyList.mockReturnValue([]);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2', 'Enemy1']),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
    });

    it('includes the caster as a valid target', async () => {
      allySelection.getAllyList.mockReturnValue([playerName, 'Ally1', 'Ally2']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2']),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const targetNames = result.payload.creatureTargets.map((t) => t.name);
      expect(targetNames).toContain(playerName);
    });

    it('skips allies not found in combat context', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ghost']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1']),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets).toHaveLength(1);
      expect(result.payload.creatureTargets[0].name).toBe('Ally1');
    });
  });

  // ── handle: range checking ───────────────────────────────────

  describe('range checking', () => {
    it('filters out allies outside range', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2']),
      );

      rangeCheck.isWithinRange.mockResolvedValueOnce(true);   // Ally1 in range
      rangeCheck.isWithinRange.mockResolvedValueOnce(false);  // Ally2 out of range

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, 'Ally1', 60);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, 'Ally2', 60);
      expect(result.payload.creatureTargets).toHaveLength(1);
      expect(result.payload.creatureTargets[0].name).toBe('Ally1');
    });

    it('returns popup when no allies are within range', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2']),
      );

      rangeCheck.isWithinRange.mockResolvedValue(false);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Power Word Fortify: No allies within range.');
    });
  });

  // ── handle: range configuration ──────────────────────────────

  describe('range configuration', () => {
    it('uses default 60ft range when no range in automation', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rangeValidation.rangeToFeet).not.toHaveBeenCalled();
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, 'Ally1', 60);
      expect(result.type).toBe('modal');
    });

    it('converts range string to feet when provided', async () => {
      rangeValidation.rangeToFeet.mockReturnValue(30);

      const result = await handle(makeAction({ range: '30 ft' }), makePlayerStats(), campaignName, null);

      expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('30 ft');
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, 'Ally1', 30);
      expect(result.type).toBe('modal');
    });
  });

  // ── handle: modal return structure ───────────────────────────

  describe('modal return structure', () => {
    it('returns modal with correct payload structure', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1', 'Ally2']),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('powerWordFortifyTarget');
      expect(result.payload.action).toBeDefined();
      expect(result.payload.playerStats).toBeDefined();
      expect(result.payload.campaignName).toBe(campaignName);
      expect(result.payload.maxTargets).toBe(6);
      expect(result.payload.totalTempHp).toBe(120);
      expect(result.payload.tempHpExpression).toBe('120');
    });

    it('includes creatureTargets with name, type, currentHp, maxHp', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);

      const combatCtx = {
        creatures: [
          { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
          { name: 'Ally1', type: 'warrior', currentHp: 15, maxHp: 18 },
          { name: 'Ally2', type: 'ranger', currentHp: 8, maxHp: 12 },
        ],
        players: [{ name: playerName }],
        placedItems: [],
      };
      damageUtils.getCombatContext.mockResolvedValue(combatCtx);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.creatureTargets).toEqual([
        { name: 'Ally1', type: 'warrior', currentHp: 15, maxHp: 18 },
        { name: 'Ally2', type: 'ranger', currentHp: 8, maxHp: 12 },
      ]);
    });

    it('uses custom maxTargets from automation', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([playerName, 'Ally1']),
      );

      const result = await handle(makeAction({ maxTargets: 4 }), makePlayerStats(), campaignName, null);

      expect(result.payload.maxTargets).toBe(4);
    });
  });
});

// ── confirmPowerWordFortify ──────────────────────────────────────

describe('confirmPowerWordFortify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    logService.addEntry.mockResolvedValue(undefined);
  });

  it('grants temp HP to each selected target', async () => {
    const distribution = { Ally1: 20, Ally2: 30 };
    const action = makeAction();
    const ps = makePlayerStats();

    await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 50,
    tempHpExpression: '2d8+4',
});

    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally2', 30, campaignName);
  });

  it('skips targets with zero or negative grant amount', async () => {
    const distribution = { Ally1: 20, Ally2: 0, Ally3: -5 };
    const action = makeAction();
    const ps = makePlayerStats();

    await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 20,
    tempHpExpression: '2d8+4',
});

    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
    expect(tempHpService.setTempHp).not.toHaveBeenCalledWith('Ally2', 0, campaignName);
    expect(tempHpService.setTempHp).not.toHaveBeenCalledWith('Ally3', -5, campaignName);
  });

  it('logs a temp_hp entry for each target receiving temp HP (#7 family conversion)', async () => {
    const distribution = { Ally1: 15, Ally2: 25 };
    const action = makeAction();
    const ps = makePlayerStats();

    await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 40,
    tempHpExpression: '2d6+6',
});

    // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the temp-HP grant rides the
    // dedicated temp_hp row class — NOT the heal hp_change family (the old
    // shape: type hp_change + isTempHp + delta + note + formula). Canonical
    // stamps: targetName/amount/sourceName/description (the pool bytes ride
    // the description).
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'temp_hp',
        targetName: 'Ally1',
        amount: 15,
        sourceName: 'Power Word Fortify',
        description: 'Cleric grants 15 temporary hit points to Ally1 from Power Word Fortify (pool rolled 2d6+6).',
      }),
    );

    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'temp_hp',
        targetName: 'Ally2',
        amount: 25,
        sourceName: 'Power Word Fortify',
        description: 'Cleric grants 25 temporary hit points to Ally2 from Power Word Fortify (pool rolled 2d6+6).',
      }),
    );
  });

  it('returns a popup with distribution summary', async () => {
    const distribution = { Ally1: 20, Ally2: 30 };
    const action = makeAction();
    const ps = makePlayerStats();
    const totalTempHp = 50;

    const result = await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp,
    tempHpExpression: '2d8+4',
});

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Power Word Fortify');
    expect(result.payload.automationType).toBe('power_word_fortify');
    expect(result.payload.description).toBe('Power Word Fortify: 50 temp HP distributed — Ally1: 20, Ally2: 30.');
  });

  it('handles empty distribution (no targets selected)', async () => {
    const distribution = {};
    const action = makeAction();
    const ps = makePlayerStats();

    const result = await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 0,
    tempHpExpression: '2d8+4',
});

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Power Word Fortify: 0 temp HP distributed — none.');
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
  });

  it('dispatches combat-summary-updated event', async () => {
    const distribution = { Ally1: 20 };
    const action = makeAction();
    const ps = makePlayerStats();

    const originalDispatch = window.dispatchEvent;
    let eventFired = null;
    window.dispatchEvent = vi.fn((event) => { eventFired = event; });

    await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 20,
    tempHpExpression: '2d8+4',
});

    expect(window.dispatchEvent).toHaveBeenCalled();
    expect(eventFired).toBeInstanceOf(CustomEvent);
    expect(eventFired.type).toBe('combat-summary-updated');

    window.dispatchEvent = originalDispatch;
  });

  it('handles errors from addEntry gracefully', async () => {
    const distribution = { Ally1: 20 };
    const action = makeAction();
    const ps = makePlayerStats();

    logService.addEntry.mockRejectedValue(new Error('log failed'));

    const result = await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 20,
    tempHpExpression: '2d8+4',
});

    expect(result.type).toBe('popup');
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
  });

  it('refuses distributions exceeding maxTargets with zero temp HP writes', async () => {
    const distribution = { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10 };
    const action = makeAction({ maxTargets: 6 });
    const ps = makePlayerStats();

    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    const result = await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 120,
    tempHpExpression: '120',
});

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Power Word Fortify: cannot fortify 7 targets — max 6.');
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(dispatchSpy).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'power_word_fortify_refused',
        description: 'Power Word Fortify refused — target_cap_exceeded (7 selected, max 6)',
      }),
    );
    dispatchSpy.mockRestore();
  });

  it('refuses pooled distributions exceeding totalTempHp with zero temp HP writes', async () => {
    const distribution = { Ally1: 100, Ally2: 100 };
    const action = makeAction({ maxTargets: 6 });
    const ps = makePlayerStats();

    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    const result = await confirmPowerWordFortify({
    action,
    playerStats: ps,
    campaignName,
    distribution,
    totalTempHp: 120,
    tempHpExpression: '120',
});

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Power Word Fortify: allocated 200 temp HP exceeds the pool of 120.');
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(dispatchSpy).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'power_word_fortify_refused',
        description: 'Power Word Fortify refused — pool_exceeded (200 allocated, pool 120)',
      }),
    );
    dispatchSpy.mockRestore();
  });
});
