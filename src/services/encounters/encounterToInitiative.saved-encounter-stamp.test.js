// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:00:22
// Lane: EB join → board loot-ledger name stamp (backlog 2026-12-06 BK).
//
// The Encounter Builder's join of a SAVED encounter passes the display name
// as `savedEncounterName`, and the join lane stamps it onto the board write
// (`combatSummary.encounterName`) so the Loot Awarded ledger rows name the
// real encounter (resolveLootEncounterName in items/lootGenerator.js). An
// anonymous join (quick spawn, unsaved draft) passes no name — the board
// NEVER grows the key, so awards keep the generic 'Combat' label and no
// stale or fabricated name can leak.
//
// Mock block mirrored from encounterToInitiative.speed-thread.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));
vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));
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
import storage from '../ui/storage.js';
import { rollD20 } from '../dice/diceRoller.js';
import { loadCombatSummary } from './combatData.js';

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  loadCombatSummary.mockResolvedValue(null);
  // Ack semantics of the guarded board writer (see storage.combat-summary-status).
  storage.set.mockResolvedValue(true);
});

const GOBLIN = { index: 'goblin', name: 'Goblin', qty: 1, hit_points: 7, armor_class: 12 };
const JOINED = (name) => ({ type: 'encounter', action: 'joined', encounterName: name, monsters: ['1x Goblin'] });

// The full-board payload handed to storage.set on the join write (the lane
// also storage.sets 'activeCreatureName' — select the board call only).
const writtenBoards = () => storage.set.mock.calls.filter(([key]) => key === 'combatSummary');
const writtenBoard = () => writtenBoards().at(-1)[1];

describe('EB join loot-ledger name stamp', () => {
  it('a saved-encounter join stamps the name onto the board write', async () => {
    await addMonstersToInitiative([GOBLIN], [], 'TestCampaign', JOINED('Crag Mole Lair'), { savedEncounterName: 'Crag Mole Lair' });
    expect(writtenBoard().encounterName).toBe('Crag Mole Lair');
  });

  // The joined ROW's own encounterName ('Quick spawn') must never leak onto
  // the board — the stamp comes ONLY from joinOptions.savedEncounterName.
  // (The no-log-row anonymous shape rides the same falsy branch; the joined
  // row below is the strictly stronger variant — pinned once, here.)
  it('a quick-spawn join (no saved name, generic joined row) writes no encounterName key at all', async () => {
    await addMonstersToInitiative([GOBLIN], [], 'TestCampaign', JOINED('Quick spawn'));
    expect('encounterName' in writtenBoard()).toBe(false);
  });

  it('a stamped board keeps its stamp when a later unnamed join clones it, and a named join overwrites it', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 1, creatures: [{ name: 'Goblin 1', type: 'npc' }], encounterName: 'Crag Mole Lair',
    });
    await addMonstersToInitiative([GOBLIN], [], 'TestCampaign', JOINED('Quick spawn'));
    expect(writtenBoard().encounterName).toBe('Crag Mole Lair');

    await addMonstersToInitiative([GOBLIN], [], 'TestCampaign', JOINED('Orc Ambush'), { savedEncounterName: 'Orc Ambush' });
    expect(writtenBoard().encounterName).toBe('Orc Ambush');
  });

  it('the single 409 re-apply re-stamps the same name on the re-based write', async () => {
    storage.set
      .mockResolvedValueOnce({ ok: false, status: 409 })
      .mockResolvedValueOnce(true);
    await addMonstersToInitiative([GOBLIN], [], 'TestCampaign', JOINED('Crag Mole Lair'), { savedEncounterName: 'Crag Mole Lair' });
    expect(writtenBoards()).toHaveLength(2);
    expect(writtenBoards()[0][1].encounterName).toBe('Crag Mole Lair');
    expect(writtenBoards()[1][1].encounterName).toBe('Crag Mole Lair');
  });
});
