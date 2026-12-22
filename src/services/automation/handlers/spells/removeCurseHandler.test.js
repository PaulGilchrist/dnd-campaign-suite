// @maintained-by-ai 2026-10-17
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
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
    placedItems: [],
  };
}

describe('removeCurseHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('combat context validation', () => {
    it('should return automation_info popup when combat context is absent', async () => {
      getCombatContext.mockResolvedValue(null);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Remove Curse');
      expect(result.payload.description).toContain('No combat context found');
    });
  });

  describe('target listing', () => {
    it('should include all creatures except caster in targets', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.targets).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'Goblin' }),
          expect.objectContaining({ name: 'Orc' }),
        ]),
      );
    });

    it('should include self as a target with isSelf flag', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const selfTarget = result.payload.targets.find(t => t.isSelf);
      expect(selfTarget).toBeDefined();
      expect(selfTarget.name).toBe('TestCaster');
    });

    it('should exclude caster from non-self creature targets', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation(() => []);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const casterTargets = result.payload.targets.filter(t => t.name === 'TestCaster' && !t.isSelf);
      expect(casterTargets).toHaveLength(0);
    });

    it('should report hasCurse for creatures with cursed buffs', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs' && name === 'Goblin') return [{ type: 'cursed', name: 'Cursed Amulet' }];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const goblinTarget = result.payload.targets.find(t => t.name === 'Goblin');
      expect(goblinTarget.hasCurse).toBe(true);
      expect(goblinTarget.cursedBuffs).toHaveLength(1);
    });

    it('should report hasCurse for creatures with cursed flag on buff', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs' && name === 'Goblin') return [{ cursed: true, name: 'Hex' }];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const goblinTarget = result.payload.targets.find(t => t.name === 'Goblin');
      expect(goblinTarget.hasCurse).toBe(true);
    });

    it('should report hasCurse for creatures with attuned cursed items', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'attunement' && name === 'Orc') return [{ name: 'Cursed Ring' }];
        if (prop === 'activeBuffs') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const orcTarget = result.payload.targets.find(t => t.name === 'Orc');
      expect(orcTarget.hasCurse).toBe(true);
      expect(orcTarget.attunement).toHaveLength(1);
    });

    it('should report hasCurse when caster has cursed buffs', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs' && name === 'TestCaster') return [{ type: 'cursed', name: 'Cursed Shield' }];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const selfTarget = result.payload.targets.find(t => t.isSelf);
      expect(selfTarget.hasCurse).toBe(true);
    });

    it('should report hasCurse for creatures with cursed condition in activeConditions', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions' && name === 'Goblin') return ['cursed'];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const goblinTarget = result.payload.targets.find(t => t.name === 'Goblin');
      expect(goblinTarget.hasCurse).toBe(true);
    });

    it('should report hasCurse for self with cursed condition in activeConditions', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions' && name === 'TestCaster') return ['cursed'];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const selfTarget = result.payload.targets.find(t => t.isSelf);
      expect(selfTarget.hasCurse).toBe(true);
    });

    it('should pass range from automation config', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation(() => []);

      const result = await handle(makeAction({ range: '30 ft' }), makePlayerStats(), campaignName, null);

      expect(result.payload.range).toBe('30 ft');
    });

    it('should REFUSE with zero writes when the automation block carries no range (Class A #1110 — the retired Touch default is DELETED)', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation(() => []);
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // The corrupt face: a block without a range refuses loudly (popup +
      // refusal row + console.error) — the row is the sole author (owner
      // lineage #1092 S16; a book-true default is still a fabrication).
      const result = await handle({ name: 'Remove Curse', automation: { type: 'remove_curse' } }, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Remove Curse',
          description: "Remove Curse refused: the automation block's range could not be resolved. Nothing spent.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[removeCurseHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):',
        { type: 'remove_curse' },
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        automationType: 'remove_curse_refused',
        reason: 'range_missing',
      }));
      errSpy.mockRestore();
    });

    it('should pass automation object in payload', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation(() => []);

      const result = await handle(makeAction({ custom: true }), makePlayerStats(), campaignName, null);

      expect(result.payload.automation.custom).toBe(true);
    });

    it('should REFUSE with zero writes when the action carries no automation object (Class A #1110 — the retired Touch default is DELETED)', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext());
      getRuntimeValue.mockImplementation(() => []);
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // The corrupt face: no automation block at all → auto {} → no range →
      // refusal (the picker never opens; zero writes).
      const result = await handle({ name: 'Remove Curse' }, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('range could not be resolved');
      expect(errSpy).toHaveBeenCalledWith(
        '[removeCurseHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):',
        undefined,
      );
      errSpy.mockRestore();
    });

    it('should return only self target when no other creatures exist', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [],
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        placedItems: [],
      });
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs' && name === 'TestCaster') return [];
        if (prop === 'attunement' && name === 'TestCaster') return [];
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.targets).toHaveLength(1);
      expect(result.payload.targets[0].isSelf).toBe(true);
      expect(result.payload.targets[0].name).toBe('TestCaster');
    });
  });
});

describe('removeCurseHandler.applyRemoveCurse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('early return paths', () => {
    it('should return null when result is null or undefined', async () => {
      expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, null)).toBeNull();
      expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, undefined)).toBeNull();
    });

    it('should return null when result has no targetName or empty targetName', async () => {
      expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { selections: [] })).toBeNull();
      expect(await applyRemoveCurse(makeAction(), makePlayerStats(), campaignName, null, { targetName: '', selections: [] })).toBeNull();
    });
  });

  describe('cursed buff removal', () => {
    it('should remove cursed buffs and preserve non-cursed buffs', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Sword' }, { type: 'buff', name: 'Shield' }];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [{ type: 'buff', name: 'Shield' }], campaignName);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'buff', action: 'removed', buffName: 'Cursed Sword' }),
      );
      expect(result.payload.description).toContain('Curse');
    });

    it('should remove multiple cursed buffs', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [
          { type: 'cursed', name: 'Cursed Sword' },
          { cursed: true, name: 'Hex' },
          { type: 'buff', name: 'Shield' },
        ];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [{ type: 'buff', name: 'Shield' }], campaignName);
      expect(addEntry).toHaveBeenCalledTimes(4);
      expect(result.payload.description).toContain('2 cursed effect');
    });

    it('should remove buffs with cursed flag set to true', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ cursed: true, name: 'Hex' }];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [], campaignName);
      expect(result.payload.description).toContain('Curse');
    });

    it('should not call setRuntimeValue when no cursed buffs exist', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'buff', name: 'Shield' }];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeBuffs', expect.anything(), campaignName);
    });
  });

  describe('attunement removal', () => {
    it('should break all attunement and log the count', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [{ name: 'Cursed Ring' }];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'attunement', [], campaignName);
      expect(result.payload.description).toContain('Attunement broken');
    });

    it('should break multiple attunements', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [{ name: 'Cursed Ring' }, { name: 'Cursed Amulet' }];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'attunement', [], campaignName);
      expect(result.payload.description).toContain('2 attuned item');
    });

    it('should not call setRuntimeValue for attunement when none exist', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'attunement', expect.anything(), campaignName);
    });
  });

  describe('cursed condition removal', () => {
    it('should remove cursed condition from activeConditions', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions') return ['cursed'];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', [], campaignName);
      expect(result.payload.description).toContain('Cursed condition');
    });

    it('should remove cursed condition metadata from activeConditionMeta', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions') return ['cursed'];
        if (prop === 'activeConditionMeta') return { cursed: { dc: 15, ability: 'con' } };
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditionMeta', {}, campaignName);
    });

    it('should log condition removed entry when cursed condition is found', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions') return ['cursed'];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition',
          action: 'removed',
          characterName: 'Goblin',
          condition: 'Cursed',
          reason: 'Remove Curse',
        }),
      );
    });

    it('should not call setRuntimeValue for conditions when no cursed condition exists', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions') return ['blinded'];
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), campaignName);
    });

    it('should remove both cursed condition and cursed buffs together', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeConditions') return ['cursed'];
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Sword' }];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', [], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [], campaignName);
      expect(result.payload.description).toContain('Cursed condition');
      expect(result.payload.description).toContain('Curse');
    });
  });

  describe('combined curse and attunement removal', () => {
    it('should remove both cursed buffs and break attunement', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Sword' }];
        if (prop === 'attunement') return [{ name: 'Cursed Ring' }];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeBuffs', [], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'attunement', [], campaignName);
      expect(result.payload.description).toContain('Curse');
      expect(result.payload.description).toContain('Attunement broken');
    });
  });

  describe('no curses found', () => {
    it('should return info popup when no curses or attunement exist', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No curses or attunement found');
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('should return info popup when only non-cursed buffs exist', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'buff', name: 'Shield' }];
        if (prop === 'attunement') return [];
        return [];
      });

      const result = await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(result.payload.description).toContain('No curses or attunement found');
    });
  });

  describe('logging', () => {
    it('should log ability_use entry when cursed buffs are removed', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Amulet' }];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestCaster',
          abilityName: 'Remove Curse',
          targetName: 'Goblin',
        }),
      );
    });

    it('should log spell_effect entry when effects are removed', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Amulet' }];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'spell_effect',
          spellName: 'Remove Curse',
          targetName: 'Goblin',
        }),
      );
    });

    it('should log spell_effect with removed items in effects array', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [{ type: 'cursed', name: 'Cursed Amulet' }];
        if (prop === 'attunement') return [{ name: 'Cursed Ring' }];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          effects: expect.arrayContaining([
            expect.stringContaining('Curse'),
            expect.stringContaining('Attunement'),
          ]),
        }),
      );
    });

    it('should not log when no curses or attunement are found', async () => {
      getRuntimeValue.mockImplementation((name, prop) => {
        if (prop === 'activeBuffs') return [];
        if (prop === 'attunement') return [];
        return [];
      });

      await applyRemoveCurse(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Goblin' },
      );

      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
