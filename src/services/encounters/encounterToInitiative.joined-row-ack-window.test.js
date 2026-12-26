// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: the torn-window companion law, END-TO-END through its motivating
// producer (Quick spawn). Regression: bug-quick-spawn-preack-tear-board-
// commits-with-zero-log-rows (supersedes bug-quick-spawn-encounter-joined-
// row-lost-mid-ack-window): a quick-spawn whose tab reloaded PRE-ACK (board
// POST already flushed, response never processed) committed the combatSummary
// rows while the whole join trio was never even issued — the client fired rows
// only after the ack resolves, and keepalive can only carry POSTs that were
// already built. Fix law pinned here: the trio (per-instance roll rows + ONE
// party disclosure + the seam opener + the producer's EB-shaped `joined`
// entry) rides the board write's OWN request as the storage.set('combatSummary',
// …, { logEntries }) companion — the server commits board + rows in one
// synchronous tick, so the single POST either reaches the server (all land) or
// is aborted (nothing lands); the join lane issues ZERO separate per-row POSTs.
//
// 2026-12-13 trim: the sibling suite now owns the lane-by-lane pins — the join
// lane's trio order + stamp-funnel census (encounter-seam.test.js), the party-
// disclosure row law (party-fanout.test.js), the refused-write throw
// (party-fanout + join-race), the 3-arg no-disclosure caller (encounter-seam),
// the replace-lane companion (party-fanout's replace describe), the quick-
// spawn seam shape (quickMonsterSpawn.test.js), qty-expanded roll rows
// (join-log-honesty). What ONLY this file pins is the end-to-end atomicity of
// the regression scenario itself: ONE quick spawn = ONE combatSummary POST
// carrying the WHOLE trio.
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

// Board carrying a saved PC so the party fan-out row also fires — the FULL
// trio (rolls + party + seam opener + joined) must share the ONE request.
const liveBoard = () => ({
  round: 1,
  creatures: [{ name: 'Alice', type: 'player', initiative: '15', targetName: null }],
});

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  addEntry.mockResolvedValue(undefined);
  stampAuditText.mockImplementation((entry) => entry);
  loadCombatSummary.mockResolvedValue(liveBoard());
  storage.set.mockImplementation((key) => Promise.resolve(key === 'combatSummary'));
});

describe('quickSpawnMonster — the join is atomic with its board (pre-ack tear law)', () => {
  it('ONE quick spawn = ONE combatSummary POST whose { logEntries } companion carries the whole trio — rolls + party disclosure + seam opener + the producer\'s EB-shaped joined row LAST, and zero separate per-row POSTs', async () => {
    await quickSpawnMonster(GOBLIN, 2, [{ name: 'Alice' }], CAMPAIGN);

    const writes = storage.set.mock.calls.filter(([key]) => key === 'combatSummary');
    // Atomicity: the trio rides the board's OWN request — no second request
    // exists for a pre-ack tear to split off.
    expect(writes).toHaveLength(1);
    const entries = writes[0][3].logEntries;
    // Per-instance roll rows (qty 2) + ONE party disclosure row.
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(entries.filter((e) => e.type === 'automation')).toHaveLength(1);
    // The foe-free board opens the seam, and the producer's joined row rides
    // LAST, byte-identical to the EB shape the service mints.
    expect(entries.filter((e) => e.type === 'encounter').map((e) => e.action))
      .toEqual(['started', 'joined']);
    expect(entries.at(-1)).toEqual({
      type: 'encounter',
      action: 'joined',
      encounterName: QUICK_SPAWN_ENCOUNTER_NAME,
      monsters: ['2x Goblin'],
    });
    // Every companion row pays the stampAuditText funnel (log POST schema-
    // gate law) and NO separate per-row POST lane survives.
    expect(stampAuditText).toHaveBeenCalledTimes(entries.length);
    expect(addEntry).not.toHaveBeenCalled();
  });
});
