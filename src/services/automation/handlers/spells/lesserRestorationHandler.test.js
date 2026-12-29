// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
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
// The handler reads only playerStats.name — keep the fixture minimal.
const playerStats = { name: 'TestCleric' };

function makeAction(automation = {}) {
  return {
    name: 'Lesser Restoration',
    // Class A #1110 fixture migration: the disk lesser_restoration automation
    // block authors range 'Touch' (BOTH rulesets) — the retired `auto.range ||
    // 'Touch'` tail is gone; a block without a range is corrupt and the
    // handle() guard refuses it (see the refusal pin).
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

  it('should refuse with a popup when no combat context exists', async () => {
    getCombatContext.mockResolvedValue(null);

    const result = await handle(makeAction(), playerStats, campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Lesser Restoration',
        description: 'No combat context found. Cannot apply Lesser Restoration.',
      },
    });
  });

  it('should list the caster as a self-target first, then the other creatures, never duplicating the caster', async () => {
    getCombatContext.mockResolvedValue(baseCombatContext);
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeAction(), playerStats, campaignName, null);

    expect(result.payload.targets).toEqual([
      { name: 'TestCleric', hasApplicableConditions: false, conditions: [], isSelf: true },
      { name: 'Ally1', hasApplicableConditions: false, conditions: [] },
      { name: 'Goblin', hasApplicableConditions: false, conditions: [] },
    ]);
  });

  it('should offer only the self-target when the creature list is empty', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeAction(), playerStats, campaignName, null);

    expect(result.payload.targets).toEqual([
      { name: 'TestCleric', hasApplicableConditions: false, conditions: [], isSelf: true },
    ]);
  });

  it('should offer only Lesser Restoration-allowed conditions per target', async () => {
    getCombatContext.mockResolvedValue(baseCombatContext);
    getRuntimeValue.mockImplementation((target, key) => {
      if (key === 'activeConditions') {
        if (target === 'Ally1') return ['Blinded', 'Deafened', 'Paralyzed', 'Frightened', 'Restrained'];
        if (target === 'Goblin') return ['POISONED', 'Prone'];
      }
      return [];
    });

    const result = await handle(makeAction(), playerStats, campaignName, null);

    const allyTarget = result.payload.targets.find(t => t.name === 'Ally1');
    expect(allyTarget.conditions).toEqual(['Blinded', 'Deafened', 'Paralyzed']);
    expect(allyTarget.hasApplicableConditions).toBe(true);

    const goblinTarget = result.payload.targets.find(t => t.name === 'Goblin');
    expect(goblinTarget.conditions).toEqual(['POISONED']);
    expect(goblinTarget.hasApplicableConditions).toBe(true);
  });

  it('should filter the caster\'s own conditions through the same allowed list', async () => {
    getCombatContext.mockResolvedValue(baseCombatContext);
    getRuntimeValue.mockImplementation((target, key) => {
      if (key === 'activeConditions' && target === 'TestCleric') {
        return ['Blinded', 'Poisoned', 'Frightened'];
      }
      return [];
    });

    const result = await handle(makeAction(), playerStats, campaignName, null);

    const selfTarget = result.payload.targets.find(t => t.isSelf === true);
    expect(selfTarget.name).toBe('TestCleric');
    expect(selfTarget.conditions).toEqual(['Blinded', 'Poisoned']);
    expect(selfTarget.hasApplicableConditions).toBe(true);
  });

  it('should pass the authored range through; REFUSE with zero writes when the block carries no range (Class A #1110 — the retired Touch default is DELETED)', async () => {
    getCombatContext.mockResolvedValue(baseCombatContext);
    getRuntimeValue.mockReturnValue([]);

    const resultWithRange = await handle(makeAction({ range: '30 ft' }), playerStats, campaignName, null);
    expect(resultWithRange.payload.range).toBe('30 ft');

    // The corrupt face: a block without a range refuses loudly (popup +
    // console.error, NO row — Class C W13-A alignment, owner ruling
    // 2026-12-29; refusalLog.js:7-8 keeps developer data-hole guards
    // console-only) — the row is the sole author (owner lineage #1092 S16;
    // a book-true default is still a fabrication).
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const refused = await handle({ name: 'Lesser Restoration', automation: { type: 'lesser_restoration' } }, playerStats, campaignName, null);
    expect(refused).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Lesser Restoration',
        description: "Lesser Restoration refused: the automation block's range could not be resolved. Nothing spent.",
      },
    });
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('[lesserRestorationHandler]'),
      { type: 'lesser_restoration' },
    );
    // W13-A (refusalLog.js:7-8): a corrupt automation range is NOT a rules
    // refusal row — console-only, NO lesser_restoration_refused row (owner
    // ruling 2026-12-29; the 'range_missing' machine token retired with the
    // row).
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('lesserRestorationHandler.applyLesserRestoration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null when the picker result is missing or carries no targetName', async () => {
    expect(await applyLesserRestoration(makeAction(), playerStats, campaignName, null, null)).toBeNull();
    expect(await applyLesserRestoration(makeAction(), playerStats, campaignName, null, { condition: 'blinded' })).toBeNull();
  });

  it('should return an info popup when no condition is selected', async () => {
    const result = await applyLesserRestoration(
      makeAction(),
      playerStats,
      campaignName,
      null,
      { targetName: 'Ally1' },
    );

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Lesser Restoration',
        description: 'Ally1: No condition selected.',
      },
    });
  });

  it('should strip the condition from activeConditions, report it, and log ability_use + spell_effect', async () => {
    getRuntimeValue.mockReturnValue(['Blinded', 'Poisoned', 'Frightened']);

    const result = await applyLesserRestoration(
      makeAction(),
      playerStats,
      campaignName,
      null,
      { targetName: 'Ally1', condition: 'Blinded' },
    );

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Ally1',
      'activeConditions',
      ['Poisoned', 'Frightened'],
      campaignName,
    );
    expect(result.payload.description).toBe('Ally1: Removed Blinded condition.');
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

  it('should match the stored condition case-insensitively and ignore surrounding whitespace', async () => {
    getRuntimeValue.mockReturnValue(['  BLINDED  ', 'POISONED']);

    await applyLesserRestoration(
      makeAction(),
      playerStats,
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

  it('should write and log nothing when the target has no matching condition', async () => {
    getRuntimeValue.mockReturnValue(['Poisoned', 'Frightened']);

    const result = await applyLesserRestoration(
      makeAction(),
      playerStats,
      campaignName,
      null,
      { targetName: 'Ally1', condition: 'Blinded' },
    );

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(result.payload.description).toBe('Ally1: No applicable condition found to remove.');
  });
});