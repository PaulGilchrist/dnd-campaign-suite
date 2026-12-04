// @maintained-by-ai 2026-12-04
// Regression: bug-quick-spawn-encounter-joined-row-lost-mid-ack-window.
// A quick-spawn whose tab reloaded in the window between the board ack and
// the follow-up joined-row POST permanently lost its `Encounter Joined` row
// while the initiative-roll and party rows (issued in the join lane's
// synchronous post-ack fan-out) stayed committed — a silent hole in the
// append-only audit log. Fix law pinned here:
//   1. The producer's `joined` entry rides addMonstersToInitiative's OWN
//      post-ack fan-out window — it is issued in the same synchronous burst
//      as the roll/party rows, never after a later awaited store write, so a
//      reload that lets the roll rows land can no longer miss the joined row.
//   2. Every join-fan-out row POSTs with `{ keepalive: true }` so an issued
//      but un-flushed request survives the unload (pagehide-keepalive idiom).
//   3. The post-ack law holds: a rejected board write lands ZERO rows,
//      joined included.
// Harness mirrors quickMonsterSpawn.test.js (same mocked boundaries; the join
// lane and the spawn service are the REAL modules under test).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));
vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));
vi.mock('../ui/logService.js', () => ({ addEntry: vi.fn().mockResolvedValue(undefined) }));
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
}));
vi.mock('../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
  saveMapData: vi.fn(),
}));

import { addMonstersToInitiative } from './encounterToInitiative.js';
import { quickSpawnMonster, QUICK_SPAWN_ENCOUNTER_NAME } from './quickMonsterSpawn.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { addEntry } from '../ui/logService.js';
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
// full trio (rolls + party + joined) must share the ONE durable window.
const liveBoard = () => ({
  round: 1,
  creatures: [{ name: 'Alice', type: 'player', initiative: '15', targetName: null }],
});

// Flush enough microtask hops for every `await` up to the
// activeCreatureName write to resolve and its synchronous fan-out to run.
const drainMicrotasks = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

const logRows = () => addEntry.mock.calls.map(([, entry]) => entry);
const joinedRows = () => logRows().filter((e) => e.type === 'encounter');

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  addEntry.mockResolvedValue(undefined);
  loadCombatSummary.mockResolvedValue(null);
});

describe('addMonstersToInitiative — joined row shares the acked fan-out window', () => {
  it('kills the torn window: with the ack-GATED follow-up write stuck pending forever (the reload seam), the joined row was ALREADY issued beside the roll/party rows', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());
    storage.set.mockImplementation((key) =>
      key === 'combatSummary'
        ? Promise.resolve(true)
        // The activeCreatureName write never acks — the tab dies right here.
        : new Promise(() => {}));

    // Deliberately NOT awaited: the promise stays pending forever.
    addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);
    await drainMicrotasks();

    // Pre-fix the joined POST lived behind this await — it never fired.
    expect(joinedRows()).toEqual([JOINED]);
    // Same synchronous window: per-instance roll rows + ONE party row.
    expect(logRows().filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(logRows().filter((e) => e.type === 'automation')).toHaveLength(1);
    // The joined row lands LAST (the trio's historical log order).
    expect(addEntry.mock.calls.at(-1)[1]).toBe(JOINED);
  });

  it('fan-out rows (rolls + party + joined) all POST with keepalive:true', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());
    storage.set.mockImplementation((key) => Promise.resolve(key === 'combatSummary'));

    await addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);

    expect(addEntry).toHaveBeenCalledTimes(4);
    for (const call of addEntry.mock.calls) {
      expect(call[2]).toEqual({ keepalive: true });
    }
    expect(joinedRows()).toEqual([JOINED]);
  });

  it('a REJECTED board write lands zero rows — the joined entry included (post-ack law)', async () => {
    storage.set.mockResolvedValue(false);

    await expect(addMonstersToInitiative(
      [{ ...GOBLIN, qty: 2 }], [{ name: 'Alice' }], CAMPAIGN, JOINED)).rejects.toThrow();

    expect(addEntry).not.toHaveBeenCalled();
  });

  it('3-arg callers (no join entry) keep the historical roll/party rows only', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());
    storage.set.mockImplementation((key) => Promise.resolve(key === 'combatSummary'));

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN);

    expect(joinedRows()).toEqual([]);
    expect(addEntry).toHaveBeenCalledTimes(2); // roll + party
  });
});

describe('quickSpawnMonster — the Quick spawn join never loses its audit row', () => {
  it('hands the EB-shaped joined entry to the join lane and it lands keepalive, in the acked window (reload after the board commit keeps the trio)', async () => {
    loadCombatSummary.mockResolvedValue(liveBoard());
    storage.set.mockImplementation((key) =>
      key === 'combatSummary'
        ? Promise.resolve(true)
        : new Promise(() => {})); // tab reload at the historical tear seam

    quickSpawnMonster(GOBLIN, 2, [{ name: 'Alice' }], CAMPAIGN);
    await drainMicrotasks();

    // Board committed, rolls + party + joined ALL already issued.
    expect(joinedRows()).toEqual([JOINED]);
    expect(logRows().filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(logRows().filter((e) => e.type === 'automation')).toHaveLength(1);
    for (const call of addEntry.mock.calls) {
      expect(call[2]).toEqual({ keepalive: true });
    }
  });
});
