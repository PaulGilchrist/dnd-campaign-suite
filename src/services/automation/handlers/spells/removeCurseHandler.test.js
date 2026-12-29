// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyRemoveCurse } from './removeCurseHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'TestCampaign';

const REFUSAL_CONSOLE_MSG =
  '[removeCurseHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Remove Curse',
    // Class A #1110 fixture migration: the disk remove_curse automation block
    // authors range 'Touch' (BOTH rulesets) — the retired `auto.range ||
    // 'Touch'` tail is gone; a block without a range is corrupt and the
    // handle() guard refuses it (see the refusal pins).
    automation: { type: 'remove_curse', range: 'Touch', ...automation },
  };
}

function makeCombatContext(creatures) {
  return {
    creatures: creatures || [
      { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
      { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
      // The caster also appears as a creature row — the picker must list the
      // caster ONCE, as the isSelf target, never as a duplicate creature target.
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
    placedItems: [],
  };
}

// Runtime-store stub keyed by "Name.property"; anything not stubbed reads as [].
function mockRuntime(values = {}) {
  getRuntimeValue.mockImplementation((name, prop) => values[`${name}.${prop}`] ?? []);
}

describe('removeCurseHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return automation_info popup when combat context is absent', async () => {
    getCombatContext.mockResolvedValue(null);
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Remove Curse');
    expect(result.payload.description).toContain('No combat context found');
  });

  it('should list self first, then every other creature exactly once, with hasCurse false when nothing is cursed', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    mockRuntime();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // Exact-array match: the caster creature row is filtered (no duplicate
    // non-self entry), self carries isSelf, and an empty runtime store flags
    // nobody as cursed (negative control).
    expect(result.payload.targets).toEqual([
      expect.objectContaining({ name: 'TestCaster', isSelf: true, hasCurse: false }),
      expect.objectContaining({ name: 'Goblin', hasCurse: false }),
      expect.objectContaining({ name: 'Orc', hasCurse: false }),
    ]);
  });

  it('should flag hasCurse per target from every curse source: cursed buffs (both shapes), attunement, cursed condition', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    mockRuntime({
      // Both authored curse shapes on one target — the length-2 cursedBuffs
      // assertion discriminates: a filter matching only ONE shape would fail.
      'Goblin.activeBuffs': [{ type: 'cursed', name: 'Hex' }, { cursed: true, name: 'Ill Omen' }],
      'Orc.attunement': [{ name: 'Cursed Ring' }],
      'TestCaster.activeConditions': ['cursed'],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
    const targets = result.payload.targets;

    const goblin = targets.find(t => t.name === 'Goblin');
    expect(goblin.hasCurse).toBe(true);
    expect(goblin.cursedBuffs).toHaveLength(2);

    const orc = targets.find(t => t.name === 'Orc');
    expect(orc.hasCurse).toBe(true);
    expect(orc.attunement).toEqual([{ name: 'Cursed Ring' }]);

    const self = targets.find(t => t.isSelf);
    expect(self.hasCurse).toBe(true);
  });

  it('should pass the authored range and automation block through to the picker payload', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    mockRuntime();

    const result = await handle(makeAction({ range: '30 ft', custom: true }), makePlayerStats(), campaignName, null);

    expect(result.payload.range).toBe('30 ft');
    expect(result.payload.automation.custom).toBe(true);
  });

  it.each([
    ['the automation block carries no range', { name: 'Remove Curse', automation: { type: 'remove_curse' } }, { type: 'remove_curse' }],
    ['the action carries no automation block at all', { name: 'Remove Curse' }, undefined],
  ])('should REFUSE with zero writes when %s (Class A #1110 — the retired Touch default is DELETED)', async (_label, action, loggedAutomation) => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    mockRuntime();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // The corrupt face: refusal popup + loud console.error, NO row, ZERO
    // writes (Class C W13-A alignment, owner ruling 2026-12-29 —
    // refusalLog.js:7-8 keeps developer data-hole guards console-only; the
    // row is the sole author, owner lineage #1092 S16; a book-true default
    // is still a fabrication).
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Remove Curse',
        description: "Remove Curse refused: the automation block's range could not be resolved. Nothing spent.",
      },
    });
    expect(errSpy).toHaveBeenCalledWith(REFUSAL_CONSOLE_MSG, loggedAutomation);
    // W13-A: console-only — NO remove_curse_refused row (the 'range_missing'
    // machine token retired with the row).
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('removeCurseHandler.applyRemoveCurse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null when the result or its targetName is missing', async () => {
    expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, null)).toBeNull();
    expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, undefined)).toBeNull();
    expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { selections: [] })).toBeNull();
    expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: '', selections: [] })).toBeNull();
  });

  it('should remove cursed buffs of BOTH authored shapes, preserve non-cursed buffs, and write nothing else', async () => {
    mockRuntime({
      'Goblin.activeBuffs': [
        { type: 'cursed', name: 'Cursed Sword' },
        { cursed: true, name: 'Hex' },
        { type: 'buff', name: 'Shield' },
      ],
    });

    const result = await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: 'Goblin' });

    // The preserved list proves the `cursed`-flag shape was stripped too —
    // a filter matching only type === 'cursed' would leave 'Hex' behind.
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [{ type: 'buff', name: 'Shield' }], campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'attunement', expect.anything(), campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'buff', action: 'removed', characterName: 'Goblin', buffName: 'Cursed Sword',
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'buff', action: 'removed', characterName: 'Goblin', buffName: 'Hex',
    }));
    // 2 buff rows + ability_use + spell_effect — no stray rows.
    expect(addEntry).toHaveBeenCalledTimes(4);
    expect(result.payload.description).toContain('2 cursed effect');
  });

  it('should break all attunement, report the count, and write nothing else', async () => {
    mockRuntime({
      'Goblin.attunement': [{ name: 'Cursed Ring' }, { name: 'Cursed Amulet' }],
    });

    const result = await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: 'Goblin' });

    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'attunement', [], campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeBuffs', expect.anything(), campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), campaignName);
    expect(result.payload.description).toContain('Attunement broken');
    expect(result.payload.description).toContain('2 attuned item');
  });

  it('should remove the cursed condition and only its metadata key, leaving other conditions intact', async () => {
    mockRuntime({
      'Goblin.activeConditions': ['cursed', 'blinded'],
      'Goblin.activeConditionMeta': { cursed: { dc: 15, ability: 'con' }, blinded: { dc: 10 } },
    });

    const result = await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: 'Goblin' });

    // Surgical: only 'cursed' is filtered from the condition list and only
    // the cursed meta key is deleted — 'blinded' survives both.
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['blinded'], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditionMeta', { blinded: { dc: 10 } }, campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeBuffs', expect.anything(), campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'attunement', expect.anything(), campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition', action: 'removed', characterName: 'Goblin', condition: 'Cursed', reason: 'Remove Curse',
    }));
    expect(result.payload.description).toContain('Cursed condition');
  });

  it('should strip every curse source in one cast and log the ability_use + spell_effect rows', async () => {
    mockRuntime({
      'Goblin.activeConditions': ['cursed'],
      'Goblin.activeBuffs': [{ type: 'cursed', name: 'Cursed Amulet' }],
      'Goblin.attunement': [{ name: 'Cursed Ring' }],
    });

    const result = await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: 'Goblin' });

    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', [], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'attunement', [], campaignName);
    expect(result.payload.description).toContain('Curse (removed 1 cursed effect(s))');
    expect(result.payload.description).toContain('Cursed condition');
    expect(result.payload.description).toContain('Attunement broken');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use', characterName: 'TestCaster', abilityName: 'Remove Curse', targetName: 'Goblin',
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'spell_effect', spellName: 'Remove Curse', targetName: 'Goblin',
      effects: expect.arrayContaining([
        expect.stringContaining('Curse'),
        expect.stringContaining('Cursed condition'),
        expect.stringContaining('Attunement'),
      ]),
    }));
    // 1 buff row + 1 condition row + ability_use + spell_effect.
    expect(addEntry).toHaveBeenCalledTimes(4);
  });

  it('should report no curses found and write nothing when only non-cursed buffs exist', async () => {
    mockRuntime({
      'Goblin.activeBuffs': [{ type: 'buff', name: 'Shield' }],
    });

    const result = await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: 'Goblin' });

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('No curses or attunement found');
    // Catches ANY unconditional write (e.g. a condition/attunement strip that
    // fires even when nothing cursed was found).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});