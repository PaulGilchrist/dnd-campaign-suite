// @maintained-by-ai 2026-10-17
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

import { handle, applyLesserRestoration } from './lesserRestorationHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Wisdom', bonus: 2 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Lesser Restoration',
    // Class A #1110 fixture migration: the disk lesser_restoration automation
    // block authors range 'Touch' (BOTH rulesets) — the retired `auto.range ||
    // 'Touch'` tail is gone; a block without a range is corrupt and the
    // handle() guard refuses it (see the refusal pins).
    automation: { type: 'lesser_restoration', range: 'Touch', ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Ally1', type: 'player' },
    { name: 'TestCleric', type: 'player' },
    { name: 'Goblin', type: 'monster' },
  ],
};

describe('lesserRestorationHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('combat context validation', () => {
    it('should return popup when no combat context exists', async () => {
      getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Lesser Restoration');
      expect(result.payload.description).toBe('No combat context found. Cannot apply Lesser Restoration.');
    });
  });

  describe('target selection', () => {
    it('should include the caster as a self-target', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      getRuntimeValue.mockReturnValue([]);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const selfTarget = result.payload.targets.find(t => t.isSelf === true);
      expect(selfTarget).toEqual({
        name: 'TestCleric',
        hasApplicableConditions: false,
        conditions: [],
        isSelf: true,
      });
    });

    it('should exclude the caster from non-self creature targets', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      getRuntimeValue.mockReturnValue([]);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const nonSelfTargets = result.payload.targets.filter(t => t.isSelf !== true);
      const nonSelfNames = nonSelfTargets.map(t => t.name);
      expect(nonSelfNames).not.toContain('TestCleric');
    });

    it('should work with empty creature list', async () => {
      getCombatContext.mockResolvedValue({ creatures: [] });
      getRuntimeValue.mockReturnValue([]);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.targets.length).toBe(1);
      expect(result.payload.targets[0].name).toBe('TestCleric');
      expect(result.payload.targets[0].isSelf).toBe(true);
    });
  });

  describe('condition filtering', () => {
    it('should only include allowed conditions per target', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'activeConditions') {
          if (target === 'Ally1') return ['Blinded', 'Deafened', 'Paralyzed', 'Frightened', 'Restrained'];
          if (target === 'Goblin') return ['POISONED', 'Prone'];
          return [];
        }
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const allyTarget = result.payload.targets.find(t => t.name === 'Ally1');
      expect(allyTarget.conditions).toEqual(['Blinded', 'Deafened', 'Paralyzed']);
      expect(allyTarget.hasApplicableConditions).toBe(true);

      const goblinTarget = result.payload.targets.find(t => t.name === 'Goblin');
      expect(goblinTarget.conditions).toEqual(['POISONED']);
      expect(goblinTarget.hasApplicableConditions).toBe(true);
    });

    it('should reflect self conditions in self-target', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'activeConditions') {
          if (target === 'TestCleric') return ['Blinded', 'Poisoned'];
          return [];
        }
        return [];
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      const selfTarget = result.payload.targets.find(t => t.isSelf === true);
      expect(selfTarget.name).toBe('TestCleric');
      expect(selfTarget.conditions).toEqual(['Blinded', 'Poisoned']);
      expect(selfTarget.hasApplicableConditions).toBe(true);
    });
  });

  describe('payload configuration', () => {
    it('should include range from automation config; REFUSE with zero writes when the block carries no range (Class A #1110 — the retired Touch default is DELETED)', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      getRuntimeValue.mockReturnValue([]);

      const resultWithRange = await handle(makeAction({ range: '30 ft' }), makePlayerStats(), campaignName, null);
      expect(resultWithRange.payload.range).toBe('30 ft');

      // The corrupt face: a block without a range refuses loudly (popup +
      // refusal row + console.error) — the row is the sole author (owner
      // lineage #1092 S16; a book-true default is still a fabrication).
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const resultDefaultRange = await handle({ name: 'Lesser Restoration', automation: { type: 'lesser_restoration' } }, makePlayerStats(), campaignName, null);
      expect(resultDefaultRange).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Lesser Restoration',
          description: "Lesser Restoration refused: the automation block's range could not be resolved. Nothing spent.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[lesserRestorationHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):',
        { type: 'lesser_restoration' },
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        automationType: 'lesser_restoration_refused',
        reason: 'range_missing',
      }));
      errSpy.mockRestore();
    });
  });
});

describe('lesserRestorationHandler.applyLesserRestoration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('early return paths', () => {
    it('should return null when result is missing', async () => {
      const result = await applyLesserRestoration(makeAction(), makePlayerStats(), campaignName, null, null);
      expect(result).toBeNull();
    });

    it('should return null when result has no targetName', async () => {
      const result = await applyLesserRestoration(makeAction(), makePlayerStats(), campaignName, null, { condition: 'blinded' });
      expect(result).toBeNull();
    });

    it('should return info popup when no condition selected', async () => {
      const result = await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1' },
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Ally1: No condition selected.');
    });
  });

  describe('condition removal', () => {
    it('should remove the condition from activeConditions', async () => {
      getRuntimeValue.mockReturnValue(['Blinded', 'Poisoned', 'Frightened']);

      const result = await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1', condition: 'Blinded' },
      );

      expect(result).not.toBeNull();
      expect(result.payload.description).toBe('Ally1: Removed Blinded condition.');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Ally1',
        'activeConditions',
        ['Poisoned', 'Frightened'],
        campaignName,
      );
    });

    it('should match conditions case-insensitively and ignore whitespace', async () => {
      getRuntimeValue.mockReturnValue(['  BLINDED  ', 'POISONED']);

      await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1', condition: 'Blinded' },
      );

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Ally1',
        'activeConditions',
        ['POISONED'],
        campaignName,
      );
    });

    it('should not modify when condition is not present', async () => {
      getRuntimeValue.mockReturnValue(['Poisoned', 'Frightened']);

      const result = await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1', condition: 'Blinded' },
      );

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('Ally1: No applicable condition found to remove.');
    });
  });

  describe('logging and storage', () => {
    it('should log ability_use and spell_effect on successful removal', async () => {
      getRuntimeValue.mockReturnValue(['Blinded']);

      await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1', condition: 'Blinded' },
      );

      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestCleric',
        abilityName: 'Lesser Restoration',
        targetName: 'Ally1',
      }));
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'spell_effect',
        characterName: 'TestCleric',
        spellName: 'Lesser Restoration',
        targetName: 'Ally1',
        effects: ['Blinded condition removed'],
      }));
    });

    it('should not log when condition removal fails', async () => {
      getRuntimeValue.mockReturnValue(['Poisoned']);

      await applyLesserRestoration(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        { targetName: 'Ally1', condition: 'Blinded' },
      );

      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
