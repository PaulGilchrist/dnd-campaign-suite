// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression: bug-eb-join-empty-combatsummary-silent-fail — a corrupted,
// creature-less combatSummary (the store holding `{}` — truthy but with no
// `creatures` array) made addMonstersToInitiative die on
// `combatSummary.creatures.some(...)` (TypeError reading 'some'), silently
// aborting the Join Encounter lane mid-way while the pre-written
// `encounter/joined` log row stood in the campaign log. Fix: normalize
// missing OR creature-less summaries to a fresh { round: 1, creatures: [] }
// (the Array.isArray half of the guard in joinMonstersAttempt — the
// null-summary half is covered by the sibling encounterToInitiative.test.js,
// whose default lane loads a null summary).
// Mock setup mirrors sibling encounterToInitiative.test.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));

vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));

// stampAuditText passthrough: the companion lanes stamp their own rows
// through the real funnel (pinned in logService's own suites).
vi.mock('../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
  stampAuditText: vi.fn((entry) => entry),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('./combatData.js', () => ({
  loadCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
  setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));

import { addMonstersToInitiative } from './encounterToInitiative.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { loadCombatSummary } from './combatData.js';

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
});

describe('addMonstersToInitiative — corrupted creature-less combatSummary', () => {
  it('a corrupted {} in the store self-heals to a fresh board instead of throwing', async () => {
    loadCombatSummary.mockResolvedValue({});

    const result = await addMonstersToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 13 }], [], 'TestCampaign');

    // Join SUCCEEDS: lone monster with a new name keeps it plain (the same
    // contract as the null-summary lane — `{}` is exactly a new combat).
    expect(result.round).toBe(1);
    expect(result.creatures).toHaveLength(1);
    expect(result.creatures[0]).toMatchObject({ name: 'Goblin', type: 'npc', ac: 13 });
    // The healed board reaches the store — no silent half-write. (The roll
    // row rides the write's { logEntries } companion — torn-window law,
    // pinned in joined-row-ack-window.test.js.)
    expect(storage.set).toHaveBeenCalledWith(
      'combatSummary',
      expect.objectContaining({ round: 1, creatures: [expect.objectContaining({ name: 'Goblin' })] }),
      'TestCampaign',
      expect.objectContaining({ logEntries: expect.any(Array) }));
    // The lane ran to COMPLETION — the regression aborted mid-way, before
    // this final pointer write.
    expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Goblin', 'TestCampaign');
  });
});
