// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyGreaterRestoration } from './greaterRestorationHandler.js';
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

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Greater Restoration',
    // Class A #1110 fixture migration: the disk greater_restoration automation
    // block authors range 'Touch' (BOTH rulesets) — the retired `auto.range ||
    // 'Touch'` tail is gone; a block without a range is corrupt and the
    // handle() guard refuses it (see the refusal pins).
    automation: { type: 'greater_restoration', range: 'Touch', ...automation },
  };
}

function makeCombatContext(creatures) {
  return {
    creatures: creatures || [
      { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
      { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
    placedItems: [],
  };
}

describe('greaterRestorationHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return automation_info popup when no combat context exists', async () => {
    getCombatContext.mockResolvedValue(null);
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Greater Restoration');
    expect(result.payload.description).toContain('No combat context found');
  });

  it('should open selection popup with creature targets excluding the caster', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.type).toBe('greater_restoration_selection');
    expect(result.payload.creatureTargets).toEqual(['Goblin', 'Orc']);
  });

  it('should pass through range from config; REFUSE with zero writes when the range or the automation is absent (Class A #1110 — the retired Touch default is DELETED)', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());

    const withRange = await handle(makeAction({ range: '30 ft' }), makePlayerStats(), campaignName, null);
    expect(withRange.payload.range).toBe('30 ft');

    // The corrupt faces: a block without a range, and no automation block at
    // all, both refuse loudly (popup + console.error, NO row — Class C W13-A
    // alignment, owner ruling 2026-12-29; refusalLog.js:7-8 keeps developer
    // data-hole guards console-only) — the row is the sole author (owner
    // lineage #1092 S16; a book-true default is still a fabrication).
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const defaultRange = await handle({ name: 'Greater Restoration', automation: { type: 'greater_restoration' } }, makePlayerStats(), campaignName, null);
    expect(defaultRange).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Greater Restoration',
        description: "Greater Restoration refused: the automation block's range could not be resolved. Nothing spent.",
      },
    });

    const noAutomation = await handle({ name: 'Greater Restoration' }, makePlayerStats(), campaignName, null);
    expect(noAutomation.type).toBe('popup');
    expect(noAutomation.payload.type).toBe('automation_info');
    expect(noAutomation.payload.description).toContain('range could not be resolved');
    expect(errSpy).toHaveBeenCalledTimes(2);
    // W13-A (refusalLog.js:7-8): a corrupt automation range is NOT a rules
    // refusal row — console-only, NO greater_restoration_refused row (owner
    // ruling 2026-12-29; the 'range_missing' machine token retired with the
    // row). Both corrupt faces above stamp NOTHING.
    expect(addEntry).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('greaterRestorationHandler.applyGreaterRestoration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('early return paths', () => {
    it('should return null when result or targetName is missing', async () => {
      expect(await applyGreaterRestoration(makeAction(), makePlayerStats(), campaignName, null, null)).toBeNull();
      expect(await applyGreaterRestoration(makeAction(), makePlayerStats(), campaignName, null, undefined)).toBeNull();
      expect(await applyGreaterRestoration(makeAction(), makePlayerStats(), campaignName, null, { selections: [] })).toBeNull();
      expect(await applyGreaterRestoration(makeAction(), makePlayerStats(), campaignName, null, { targetName: '', selections: [] })).toBeNull();
    });
  });

  describe('exhaustion removal', () => {
    it('should reduce exhaustion level by 1', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'exhaustionLevel') return 2;
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'exhaustion' }] },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'exhaustionLevel', 1, campaignName);
      expect(result.payload.description).toContain('Exhaustion level');
    });
  });

  describe('condition removal', () => {
    it('should remove a matching condition from activeConditions and log ability_use + spell_effect entries', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'activeConditions') return ['Paralyzed', 'Frightened'];
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'condition', condition: 'Paralyzed' }] },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['Frightened'], campaignName);
      expect(result.payload.description).toContain('Paralyzed condition');

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestCaster',
          abilityName: 'Greater Restoration',
          targetName: 'Goblin',
        }),
      );

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'spell_effect',
          spellName: 'Greater Restoration',
          targetName: 'Goblin',
        }),
      );
    });

    it('should handle case-insensitive condition matching', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'activeConditions') return ['paralyzed'];
        return null;
      });

      await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'condition', condition: 'Paralyzed' }] },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', [], campaignName);
    });
  });

  describe('curse removal', () => {
    it('should remove both type:"cursed" and cursed-flag buffs, keep plain buffs, and log each removal', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'activeBuffs') return [
          { type: 'cursed', name: 'Cursed Sword' },
          { cursed: true, name: 'Hex' },
          { type: 'buff', name: 'Shield' },
        ];
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'curse' }] },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [{ type: 'buff', name: 'Shield' }], campaignName);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'buff', action: 'removed', buffName: 'Cursed Sword', reason: 'Greater Restoration' }),
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'buff', action: 'removed', buffName: 'Hex', reason: 'Greater Restoration' }),
      );
      expect(result.payload.description).toContain('Curse');
    });
  });

  describe('ability reduction restoration', () => {
    it('should restore reduced abilities, skip abilities already at original, and name them in the description', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'abilityReductions') return { strength: { original: 18, current: 10 }, dexterity: { original: 16, current: 16 } };
        if (prop === 'strength') return 10;
        if (prop === 'dexterity') return 16;
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'ability_reduction' }] },
      );

      // strength was reduced (current 10 !== original 18) → both keys restored.
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'strength_original', 18, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'strength', 18, campaignName);
      // dexterity already equals original → only the _original key is (re)written.
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'dexterity_original', 16, campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'dexterity', 16, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'abilityReductions', {}, campaignName);
      expect(result.payload.description).toContain('strength, dexterity');
    });
  });

  describe('hp max reduction restoration', () => {
    it.each([
      { label: 'raises current hp by the reduction', currentHitPoints: 15, expectedCurrent: 20 },
      { label: 'clamps current hp to the new max', currentHitPoints: 19, expectedCurrent: 24 },
      { label: 'defaults current hp to base hp when missing', currentHitPoints: null, expectedCurrent: 25 },
    ])('should restore hp max and adjust current hp: $label', async ({ currentHitPoints, expectedCurrent }) => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'hpMaxReduction') return 5;
        if (prop === 'hitPoints') return 20;
        if (prop === 'currentHitPoints') return currentHitPoints;
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin', selections: [{ type: 'hp_max_reduction' }] },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'hitPoints', 25, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'currentHitPoints', expectedCurrent, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'hpMaxReduction', 0, campaignName);
      expect(result.payload.description).toContain('Hit Point maximum reduction');
    });
  });

  describe('multiple selections', () => {
    it('should process all selections and apply all changes', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'exhaustionLevel') return 1;
        if (prop === 'activeConditions') return ['Paralyzed'];
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        {
          targetName: 'Goblin',
          selections: [
            { type: 'exhaustion' },
            { type: 'condition', condition: 'Paralyzed' },
          ],
        },
      );

      expect(result.payload.description).toContain('Exhaustion level');
      expect(result.payload.description).toContain('Paralyzed condition');
    });
  });

  describe('nothing removable', () => {
    it('should skip every remover, write nothing, log nothing, and return no-removable popup', async () => {
      getRuntimeValue.mockImplementation((target, prop) => {
        if (prop === 'activeConditions') return ['Frightened'];
        return null;
      });

      const result = await applyGreaterRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        {
          targetName: 'Goblin',
          selections: [
            { type: 'exhaustion' },
            { type: 'condition', condition: 'Paralyzed' },
            { type: 'curse' },
            { type: 'ability_reduction' },
            { type: 'hp_max_reduction' },
          ],
        },
      );

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No removable effects found');
    });
  });
});
