// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Hermetic unit suite for powerWordFortifyHandler: all deps mocked, no timers/network/server state.
// Pins stable contracts — slot-level substitution precedence, dice/arith expression evaluation,
// eligible-target filtering, guard refusals (zero side effects), confirm popup/log payloads.
// One test per observable execution path; Class A (B5-13 no-fallback) refusals stay pinned.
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

function makeCombatContext(creatures) {
  return {
    creatures: creatures.map((c) => ({
      name: c.name,
      type: c.type || 'creature',
      currentHp: c.currentHp ?? 10,
      maxHp: c.maxHp ?? 20,
    })),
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
      makeCombatContext([{ name: playerName }, { name: 'Ally1' }, { name: 'Ally2' }]),
    );
  });

  // ── handle: temp HP pool resolution ──────────────────────────

  describe('temp HP pool resolution', () => {
    // Charter Class A (B5-13 no-fallback law — the expression-family face, the
    // #1076-fu4 slot-level sibling): the retired `return '120'` tail FABRICATED
    // the temp-HP pool for a corrupt cast row. The disk row AUTHORS
    // tempHpExpression ('120 + ((spellSlotLevel - 7) * 5)'), so a row without
    // one is corrupt: loud console.error + honest refusal, ZERO writes.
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

      const result = await handle(
        makeAction({ tempHpExpression: '3d6+9' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('3d6+9');
      expect(result.payload.totalTempHp).toBe(45);
    });

    // The three real slot sources (auto.slotLevel ?? metaCtx.slotLevel ??
    // spell.level) and their precedence — plus the negative guarantee that
    // playerStats.level (20 here) NEVER stands in for the spell slot.
    it('resolves spellSlotLevel from auto.slotLevel, metaCtx.slotLevel, or spell.level (first present wins; never playerStats.level)', async () => {
      const totalFor = async (automation, extra) => (await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10', ...automation }, extra),
        makePlayerStats({ level: 20 }),
        campaignName,
        null,
      )).payload.totalTempHp;

      expect(await totalFor({ slotLevel: 8 })).toBe(80); // automation.slotLevel
      expect(await totalFor({}, { metaCtx: { slotLevel: 8 } })).toBe(80); // upcast via metaCtx
      expect(await totalFor({}, { spell: { level: 9 } })).toBe(90); // paid spell.level
      expect(await totalFor({ slotLevel: 8 }, { spell: { level: 9 } })).toBe(80); // auto.slotLevel wins
      expect(await totalFor({}, { metaCtx: { slotLevel: 8 }, spell: { level: 9 } })).toBe(80); // metaCtx wins over spell.level
    });

    // Class A #1076-fu4 (B5-13 no-fallback law): the retired
    // `... || playerStats.level || 7` tail FABRICATED Power Word Fortify's
    // spell slot onto a corrupt cast row — the character level (and the
    // hardcoded 7) stood in for the spell slot level. A row whose expression
    // substitutes spellSlotLevel but with no slot source refuses LOUD before
    // the pool roll, ZERO writes.
    it('Class A #1076-fu4: refuses a cast row needing a slot level when no slot source exists (never fabricated playerStats.level or the default 7)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const result = await handle(
        makeAction({ tempHpExpression: 'spellSlotLevel * 10' }),
        makePlayerStats({ level: 7 }),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('could not resolve its temporary HP pool');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    // The canonical 2024 disk-row expression ('120 + ((spellSlotLevel - 7) * 5)'
    // from public/data/2024/spells.json power-word-fortify) — the pool the
    // rules actually author, at levels 7/8/9. Also pins that pure arithmetic
    // never goes through the dice roller.
    it('computes the canonical 2024 pool: 120 at lv7, 125 at lv8, 130 at lv9, without rolling dice', async () => {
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
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    });
  });

  // ── handle: roll failure ─────────────────────────────────────

  describe('roll failure', () => {
    it('returns the failed-to-roll popup when the dice roll dies or the expression is unparseable', async () => {
      diceRoller.rollExpression.mockReturnValue(null);

      const deadRoll = await handle(
        makeAction({ tempHpExpression: '2d8' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(deadRoll.type).toBe('popup');
      expect(deadRoll.payload.type).toBe('automation_info');
      expect(deadRoll.payload.name).toBe('Power Word Fortify');
      expect(deadRoll.payload.description).toBe('Power Word Fortify failed to roll temporary HP.');

      const unparseable = await handle(
        makeAction({ tempHpExpression: 'not_a_number' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(unparseable.type).toBe('popup');
      expect(unparseable.payload.description).toBe('Power Word Fortify failed to roll temporary HP.');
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

  // ── handle: target selection ─────────────────────────────────

  describe('target selection', () => {
    it('falls back to all combat creatures when the ally list is empty', async () => {
      allySelection.getAllyList.mockReturnValue([]);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([{ name: playerName }, { name: 'Ally1' }, { name: 'Ally2' }, { name: 'Enemy1' }]),
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets.map((t) => t.name)).toEqual([
        playerName,
        'Ally1',
        'Ally2',
        'Enemy1',
      ]);
    });

    it('targets in-range allies (caster included), drops out-of-range and unknown names, preserving creature fields', async () => {
      allySelection.getAllyList.mockReturnValue([playerName, 'Ally1', 'Ally2', 'Ghost']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([
          { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
          { name: 'Ally1', type: 'warrior', currentHp: 15, maxHp: 18 },
          { name: 'Ally2', type: 'ranger', currentHp: 8, maxHp: 12 },
        ]),
      );

      rangeCheck.isWithinRange.mockResolvedValueOnce(true); // caster in range
      rangeCheck.isWithinRange.mockResolvedValueOnce(true); // Ally1 in range
      rangeCheck.isWithinRange.mockResolvedValueOnce(false); // Ally2 out of range

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, 'Ally1', 60);
      // Exact list: caster included, Ally2 dropped (range), Ghost dropped
      // (not a creature), fields passed through untouched.
      expect(result.payload.creatureTargets).toEqual([
        { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
        { name: 'Ally1', type: 'warrior', currentHp: 15, maxHp: 18 },
      ]);
    });

    it('returns popup when no allies are within range', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1', 'Ally2']);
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
    it('returns the target-picker modal with the full payload contract (default and authored maxTargets)', async () => {
      allySelection.getAllyList.mockReturnValue(['Ally1']);

      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([{ name: playerName }, { name: 'Ally1' }]),
      );

      const action = makeAction();
      const playerStats = makePlayerStats();
      const result = await handle(action, playerStats, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('powerWordFortifyTarget');
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(playerStats);
      expect(result.payload.campaignName).toBe(campaignName);
      expect(result.payload.maxTargets).toBe(6);
      expect(result.payload.totalTempHp).toBe(120);
      expect(result.payload.tempHpExpression).toBe('120');

      const capped = await handle(makeAction({ maxTargets: 4 }), makePlayerStats(), campaignName, null);
      expect(capped.payload.maxTargets).toBe(4);
    });
  });
});

// ── confirmPowerWordFortify ──────────────────────────────────────

describe('confirmPowerWordFortify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    logService.addEntry.mockResolvedValue(undefined);
  });

  it('happy path: grants each target, logs the temp_hp family rows, refreshes combat summary, returns the distribution popup', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 20, Ally2: 30 },
      totalTempHp: 50,
      tempHpExpression: '2d8+4',
    });

    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally2', 30, campaignName);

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
        amount: 20,
        sourceName: 'Power Word Fortify',
        description: 'Cleric grants 20 temporary hit points to Ally1 from Power Word Fortify (pool rolled 2d8+4).',
      }),
    );
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'temp_hp',
        targetName: 'Ally2',
        amount: 30,
        sourceName: 'Power Word Fortify',
        description: 'Cleric grants 30 temporary hit points to Ally2 from Power Word Fortify (pool rolled 2d8+4).',
      }),
    );

    const event = dispatchSpy.mock.calls[0]?.[0];
    expect(event).toBeInstanceOf(CustomEvent);
    expect(event.type).toBe('combat-summary-updated');

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Power Word Fortify');
    expect(result.payload.automationType).toBe('power_word_fortify');
    expect(result.payload.description).toBe('Power Word Fortify: 50 temp HP distributed (pool 50) — Ally1: 20, Ally2: 30.');

    dispatchSpy.mockRestore();
  });

  it('skips targets with zero or negative grant amount', async () => {
    await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 20, Ally2: 0, Ally3: -5 },
      totalTempHp: 20,
      tempHpExpression: '2d8+4',
    });

    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
    expect(tempHpService.setTempHp).not.toHaveBeenCalledWith('Ally2', 0, campaignName);
    expect(tempHpService.setTempHp).not.toHaveBeenCalledWith('Ally3', -5, campaignName);
  });

  it('handles empty distribution (no targets selected)', async () => {
    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: {},
      totalTempHp: 0,
      tempHpExpression: '2d8+4',
    });

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Power Word Fortify: 0 temp HP distributed (pool 0) — none.');
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
  });

  it('survives a logging failure: temp HP still granted, popup still returned, error logged loudly', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
    logService.addEntry.mockRejectedValue(new Error('log failed'));

    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 20 },
      totalTempHp: 20,
      tempHpExpression: '2d8+4',
    });

    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 20, campaignName);
    expect(result.type).toBe('popup');
    expect(consoleSpy).toHaveBeenCalledWith('[powerWordFortify] Error:', expect.any(Error));
    consoleSpy.mockRestore();
  });

  it('refuses distributions exceeding maxTargets with zero temp HP writes', async () => {
    const distribution = { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10 };
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const result = await confirmPowerWordFortify({
      action: makeAction({ maxTargets: 6 }),
      playerStats: makePlayerStats(),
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
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const result = await confirmPowerWordFortify({
      action: makeAction({ maxTargets: 6 }),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 100, Ally2: 100 },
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