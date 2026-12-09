// @maintained-by-ai 2026-12-04
// Regression: bug-quick-spawn-preack-tear-board-commits-with-zero-log-rows
// (supersedes the keepalive fan-out shape pinned for its predecessor,
// bug-quick-spawn-encounter-joined-row-lost-mid-ack-window).
// A quick-spawn whose tab reloaded PRE-ACK (board POST already flushed,
// response never processed) committed the combatSummary rows while the whole
// join trio was never even issued — the client fires rows only after the ack
// resolves, and keepalive can only carry POSTs that were already built.
// Fix law pinned here:
//   1. The trio (per-instance roll rows + ONE party disclosure + the
//      producer's `joined` entry) rides the board write's OWN request as the
//      storage.set('combatSummary', …, { logEntries }) companion — the server
//      commits board + rows in one synchronous tick, so no tear can split
//      them: the single POST either reaches the server (all land) or is
//      aborted (nothing lands).
//   2. The join lane issues ZERO separate per-row POSTs (addEntry is not
//      called at all); the companion is a direct write, so every row passes
//      through the stampAuditText funnel (log POST schema-gate law).
//   3. The post-ack law holds: a board write the transport never acked
//      resolves false and throws — and the trio rode that same refused
//      request, so nothing lands anywhere.
// Harness mirrors the predecessor file (same mocked boundaries; the join lane
// and the spawn service are the REAL modules under test).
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
  deleteRuntimeKey: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
  getRuntimeKeysByPrefix: vi.fn(() => []),
}));
vi.mock('./combatData.js', () => ({
  loadCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
  setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
  saveMapData: vi.fn(),
}));

import { addMonstersToInitiative, loadEncounterToInitiative } from './encounterToInitiative.js';
import { quickSpawnMonster, QUICK_SPAWN_ENCOUNTER_NAME } from './quickMonsterSpawn.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { addEntry, stampAuditText } from '../ui/logService.js';
import { loadCombatSummary } from './combatData.js';

const CAMPAIGN = 'test-campaign';

const GOBLIN = {
  index: 'goblin', name: 'Goblin', type: 'humanoid', size: 'Small',
  challenge_rating: 0.25, xp: 50, environments: ['forest'],
  hit_points: 7, armor_class: 15, initiative_details: '+2',
};

const JOINED = {
  type: 'encounter',
  action: 'joined',
  encounterName: QUICK_SPAWN_ENCOUNTER_NAME,
  monsters: ['2x Goblin'],
};

// Board carrying a saved PC row so the party fan-out row also fires — the
// full trio (rolls + party + joined) must share the ONE committed request.
const liveBoard = () => ({
  round: 1,
  creatures: [{ name: 'Alice', type: 'player', initiative: '15', targetName: null }],
});

const boardWriteCall = () =>
  storage.set.mock.calls.find(([key]) => key === 'combatSummary');

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  addEntry.mockResolvedValue(undefined);
  stampAuditText.mockImplementation((entry) => entry);
  loadCombatSummary.mockResolvedValue(null);
  storage.set.mockImplementation((key) => Promise.resolve(key === 'combatSummary'));
});

describe('addMonstersToInitiative — the trio commits INSIDE the board write', () => {
  it('rides the full trio as the { logEntries } companion of the ONE combatSummary POST, joined row last', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());

    await addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);

    const call = boardWriteCall();
    expect(call).toBeTruthy();
    const entries = call[3].logEntries;
    // Per-instance roll rows + ONE party row + the producer's joined row,
    // in the trio's historical log order.
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(entries.filter((e) => e.type === 'automation')).toHaveLength(1);
    expect(entries.at(-1)).toEqual(JOINED);
    // Every companion row passes through the stampAuditText funnel.
    expect(stampAuditText).toHaveBeenCalledTimes(entries.length);
  });

  it('issues ZERO separate per-row POSTs (no fan-out lane survives the tear)', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());

    await addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);

    expect(addEntry).not.toHaveBeenCalled();
  });

  it('a board write the server refused (transport false) THROWS — the trio rode that same never-committed request (post-ack law)', async () => {
    storage.set.mockImplementation((key) => Promise.resolve(key !== 'combatSummary'));

    await expect(addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED)).rejects.toThrow();

    expect(addEntry).not.toHaveBeenCalled();
  });

  it('3-arg callers (no join entry) ride roll + party rows only', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN);

    const entries = boardWriteCall()[3].logEntries;
    expect(entries.some((e) => e.type === 'encounter')).toBe(false);
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(1);
    expect(entries.filter((e) => e.type === 'automation')).toHaveLength(1);
  });
});

describe('loadEncounterToInitiative — the fresh-load lane rides the same companion', () => {
  it('roll rows + the party disclosure commit inside the ONE board POST, not as pre-ack per-row POSTs (disclosure parity, backlog 2026-12-08 run CD)', async () => {
    await loadEncounterToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN);

    const call = boardWriteCall();
    expect(call).toBeTruthy();
    const entries = call[3].logEntries;
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    // The replace seeds the saved PC party like a join — the SAME
    // party_joined_initiative row the join lanes mint rides this companion.
    expect(entries.filter((e) => e.type === 'automation')).toHaveLength(1);
    expect(entries.find((e) => e.type === 'automation').description)
      .toContain('Party joined initiative (1 members)');
    expect(addEntry).not.toHaveBeenCalled();
  });
});

describe('quickSpawnMonster — the Quick spawn join is atomic with its board', () => {
  it('hands the EB-shaped joined entry into the board write companion (pre-ack tear can no longer lose the trio)', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());

    quickSpawnMonster(GOBLIN, 2, [{ name: 'Alice' }], CAMPAIGN);
    for (let i = 0; i < 40; i++) await Promise.resolve();

    // Even if the tab dies before any ack is processed, the trio already
    // rode the single durable request the server commits atomically.
    const entries = boardWriteCall()[3].logEntries;
    expect(entries.at(-1)).toEqual(JOINED);
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(entries.filter((e) => e.type === 'automation')).toHaveLength(1);
    expect(addEntry).not.toHaveBeenCalled();
  });
});
