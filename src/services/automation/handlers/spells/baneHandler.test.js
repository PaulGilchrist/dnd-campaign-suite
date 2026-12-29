// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
// baneHandler lane contract — Bane popup-builder (automation registry 'bane:' @ index.js:606).
// Live dispatch: spellCastService/execution/index.js:290 → triggerSpells.handleBane →
// baneService.triggerBaneSpell → executeHandler → handle(). Live side effects: one
// resolveMapPositions + one getCombatContext read; ZERO state writes here — the
// concentration 'bane_penalty' targetEffect (-1d4 attacks/saves) is applied in the
// baneService/save lanes (duration is a concentration latch, never a clock).
// VESTIGIAL OUTPUT FLAG (enhanceAbility SP-039 precedent): 'bane_target_selection'
// currently has ZERO renderer consumers, and triggerSpells.handleBane discards
// triggerBaneSpell's return value — the live picker is spellGates.gateBane (own lane,
// spellGates.bane.test.js). The exact-key full-payload pin preserves the dispatch
// contract should the popup lane be rewired.
// bless/bane mirror seam (#1877): blessHandler.js is a near-clone of this module at
// source — its tests test its own file; the maxTargets ladder max(3, 3 + (slotLevel - 1))
// agrees with the gateBane lane caps (lv2→4, lv3→5, lv9→11) in spellGates.bane.test.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn((r) => {
    if (typeof r === 'number') return r;
    if (!r || typeof r !== 'string') return null;
    const m = String(r).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 30;
  }),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

// Class A #1115 (S43): the range-refusal leg writes ONE refusal row through
// logFeatureRefusal → addEntry (the refuse-must-log law) — mocked per the
// #1110 landed idiom (removeCurseHandler.test.js).
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { handle } from './baneHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

function makePlayerStats(overrides = {}) {
  // handle() consumes only playerStats.name (map-position seam).
  return { name: 'TestCaster', ...overrides };
}

function makeAction(overrides = {}) {
  // Merge-not-replace: automation overrides land INSIDE the { type: 'bane' } base.
  // Class A (#1072): the default spell carries Bane's disk-true level 1 — the
  // handler's slot guard refuses a slotless row, so the neutral fixture must be
  // honest. Class A #1115 (S43): the disk Bane rows author top-level range
  // '30 feet' (BOTH rulesets; the rows carry NO automation block), so the
  // neutral fixture carries the disk-authored range — a rangeless row refuses.
  return {
    name: 'Bane',
    spell: { level: 1, range: '30 feet' },
    ...overrides,
    automation: { type: 'bane', ...overrides.automation },
  };
}

describe('baneHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }, { name: 'Orc' }] });
    resolveMapPositions.mockResolvedValue({});
  });

  it('returns the automation_info popup when there is no combat context', async () => {
    getCombatContext.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Bane',
        description: 'No combat context found. Cannot apply Bane.',
      },
    });
  });

  it('returns the bane_target_selection popup with the exact full payload', async () => {
    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(getCombatContext).toHaveBeenCalledWith(campaignName);
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'bane_target_selection',
        name: 'Bane',
        creatureTargets: ['Goblin', 'Orc'],
        range: '30 feet',
        rangeFt: 30,
        maxTargets: 3,
        slotLevel: 1,
        attackerPos: null,
        automation: { type: 'bane' },
      },
    });
  });

  it('pins the range chain automation > spell — and refuses a corrupt chain with neither leg (Class A #1115)', async () => {
    const automationResult = await handle(
      makeAction({ automation: { range: '60 feet' } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(automationResult.payload.range).toBe('60 feet');
    expect(automationResult.payload.rangeFt).toBe(60);

    const spellResult = await handle(
      makeAction({ spell: { range: '45 feet', level: 1 } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(spellResult.payload.range).toBe('45 feet');
    expect(spellResult.payload.rangeFt).toBe(45);

    // The retired `|| '30 feet'` fabrication tail is GONE: a chain with
    // neither leg refuses loudly (popup + console.error, zero writes) — the
    // row is the sole author (#1092 S16 lineage: a book-true default is
    // still a fabrication).
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const corruptResult = await handle(
      makeAction({ spell: { level: 1 } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(corruptResult).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Bane',
        description: "Bane refused: the range could not be resolved from the automation block or the spell row. Nothing spent.",
      },
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('baneHandler');
    // W13-A (refusalLog.js:7-8): a corrupt range chain is NOT a rules
    // refusal row — console-only, NO bane_refused row (owner ruling
    // 2026-12-29; the 'range_missing' machine token retired with the row).
    expect(addEntry).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('pins the slot-level chain spellSlotLevel > spell.level, the max(3, …) floor, and refuses a slotless row (Class A #1072)', async () => {
    let result = await handle(makeAction({ spellSlotLevel: 3 }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(3);
    expect(result.payload.maxTargets).toBe(5);

    result = await handle(makeAction({ spell: { level: 4, range: '30 feet' } }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(4);
    expect(result.payload.maxTargets).toBe(6);

    // The Math.max(3, …) floor: a legal level 0 rides the guard but the
    // ladder never drops below 3 targets.
    result = await handle(makeAction({ spell: { level: 0, range: '30 feet' } }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(0);
    expect(result.payload.maxTargets).toBe(3);

    // The retired `|| 1` default — a slotless row now refuses LOUD (null,
    // console-only per the B3-1/A5 family shape), never fabricates Bane's base
    // slot into maxTargets/the payload.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    result = await handle({ name: 'Bane', spell: {}, automation: { type: 'bane' } }, makePlayerStats(), campaignName, mapName);
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('baneHandler');
    errorSpy.mockRestore();
  });

  it('passes the automation object through unchanged', async () => {
    const auto = { type: 'bane', saveType: 'CHA', saveDc: 15 };

    const result = await handle(makeAction({ automation: auto }), makePlayerStats(), campaignName, mapName);

    expect(result.payload.automation).toEqual(auto);
  });

  it('returns an empty creatureTargets when no creatures are in combat', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('bane_target_selection');
    expect(result.payload.creatureTargets).toEqual([]);
  });

  it('resolves attackerPos via resolveMapPositions(campaignName, mapName, casterName)', async () => {
    resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestCaster');
    expect(result.payload.attackerPos).toEqual({ gridX: 5, gridY: 10 });
  });

  it('reports null attackerPos and skips the resolver without a mapName', async () => {
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(resolveMapPositions).not.toHaveBeenCalled();
    expect(result.payload.attackerPos).toBeNull();
  });
});