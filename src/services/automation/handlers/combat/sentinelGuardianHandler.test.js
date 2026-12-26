// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Pure handler contract: deterministic output from mocked damageUtils/logService deps.
// Owns handle() behavior ONLY — the sentinel_guardian token's collector routing is
// pinned in src/services/combat/automation/automationCollector.types.test.js and the
// info-builder face in automationInfoBuilder/reaction.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './sentinelGuardianHandler.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

// Deliberately NOT the real feature name: proves every path reads action.name
// (data-driven) instead of hard-coding "Sentinel - Guardian".
const action = { name: 'Guardian Reaction', automation: { type: 'sentinel_guardian' } };

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestFighter',
    level: 5,
    attacks: [
      { name: 'Longsword', type: 'Action', range: 'melee' },
      { name: 'Shortbow', type: 'Action', range: 'ranged' },
    ],
    ...overrides,
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'TestFighter', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestFighter', gridX: 5, gridY: 10 }],
  placedItems: [],
};

function mockTarget(name) {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  damageUtils.getTargetFromAttacker.mockReturnValue(name ? { name } : null);
}

// ── Tests ──────────────────────────────────────────────────────

describe('sentinelGuardianHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('commits attack_roll on the auto-target: context queried by campaignName, ability_use logged with the action name', async () => {
    const ps = makePlayerStats();
    mockTarget('Goblin');

    // 4th arg (mapName) is unused by the handler — pass a value to pin it is ignored.
    const result = await handle(action, ps, campaignName, 'IgnoredMap');

    expect(result.type).toBe('attack_roll');
    expect(result.payload.attack).toBe(ps.attacks[0]);
    expect(result.payload.targetName).toBe('Goblin');
    expect(result.payload.sourceName).toBe('Guardian Reaction');
    expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: ps.name,
        abilityName: 'Guardian Reaction',
        description: 'Guardian Reaction used against Goblin',
      }),
    );
  });

  it('selects the first Action-type melee attack, skipping non-melee and non-Action attacks', async () => {
    const ps = makePlayerStats({
      attacks: [
        { name: 'Rapier', type: 'Reaction', range: 'melee' },
        { name: 'Dagger', type: 'Bonus Action', range: 'melee' },
        { name: 'Battleaxe', type: 'Action', range: 'melee' },
        { name: 'Shortbow', type: 'Action', range: 'ranged' },
      ],
    });
    mockTarget('Goblin');

    const result = await handle(action, ps, campaignName, null);

    expect(result.payload.attack.name).toBe('Battleaxe');
  });

  it('falls back to the first attack when no melee Action attack is available', async () => {
    const ps = makePlayerStats({ attacks: [{ name: 'Shortbow', type: 'Action', range: 'ranged' }] });
    mockTarget('Goblin');

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('attack_roll');
    expect(result.payload.attack.name).toBe('Shortbow');
  });

  it('refuses with an info popup and logs nothing when no attack is available', async () => {
    const ps = makePlayerStats({ attacks: undefined });
    mockTarget('Goblin');

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Guardian Reaction: No melee attack available.');
    // Class-D log honesty (#925): the refusal path never claims a use — the
    // use row is stamped only on the committed attack_roll path (the no-target
    // paths below pin the same shape: addEntry not called).
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('refuses with an info popup and never queries the target when combat context is null', async () => {
    const ps = makePlayerStats();
    damageUtils.getCombatContext.mockResolvedValue(null);

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Guardian Reaction');
    expect(result.payload.description).toContain('No target selected');
    expect(damageUtils.getTargetFromAttacker).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('refuses with an info popup and logs nothing when the target lookup finds no target', async () => {
    const ps = makePlayerStats();
    mockTarget(null);

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Guardian Reaction');
    expect(result.payload.description).toContain('No target selected');
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('still commits attack_roll when the log write rejects', async () => {
    const ps = makePlayerStats();
    mockTarget('Goblin');
    logService.addEntry.mockRejectedValueOnce(new Error('log error'));

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('attack_roll');
    expect(result.payload.targetName).toBe('Goblin');
  });
});