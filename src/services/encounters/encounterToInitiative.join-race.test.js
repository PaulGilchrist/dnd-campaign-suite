// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Regression: bug-two-tab-quick-spawn-lost-update-audit-divergence — two GM tabs
// clicking `Spawn 1× Goblin` in the same millisecond both read-modify-wrote the
// FULL combatSummary off pre-commit boards with NO baseVersion stamp: the last
// write won the board (ONE goblin) while the server appended BOTH audit trios —
// the chronicle claimed two joins + an initiative roll for a creature that never
// landed, and the loser saw success. Fix: the join and the encounter-load
// replace are GUARDED writers (same doctrine as the +NPC lane's spawnNpc and
// the server's staleCombatSummaryBase): strict read → derive baseVersion →
// mutate a clone → stamp boardVersion+1 → POST with baseVersion; a stale base
// 409s with NOTHING committed server-side, the loser re-applies ONCE, and a
// second conflict or any transport failure THROWS into the callers' honest
// failure toasts. The JOIN lane's strict-read abort, false-throw side effects
// and phantom-row immunity live in join-write-failure.test.js; the companion
// trio's row shape lives in joined-row-ack-window / encounter-seam.
//
// Deterministic simulation: loadCombatSummary/storage.set mocks are a fake
// server with jsonEntityCrud semantics (stale baseVersion ⇒ 409, match ⇒ store
// board AND append the companion rows — campaigns-changedata.js atomic-commit).
// Response shapes mirror production storage.js:184-187 — a guarded write
// resolves { ok, status }, a network failure { ok:false, status:0 }; a
// structured-less ack (fire-and-forget) still means success. Both racers run
// concurrently via the awaited pair; mocked promises are microtask-resolved, so
// the interleave is fixed: both reads see v0, A's POST commits (v1), B's 409s
// (its trio NEVER appends), B re-reads the FRESH board, renames the plain
// 'Goblin' → 'Goblin 1' (series-renumber law), lands 'Goblin 2' (v2).
import { cloneDeep } from 'lodash';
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

import { addMonstersToInitiative, loadEncounterToInitiative } from './encounterToInitiative.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { loadCombatSummary, setCombatSummaryCacheIfCurrent } from './combatData.js';

const CAMPAIGN = 'test-campaign';

const GOBLIN = {
  index: 'goblin', name: 'Goblin', type: 'humanoid', size: 'Small',
  challenge_rating: 0.25, xp: 50, hit_points: 7, armor_class: 15,
};

const JOINED = {
  type: 'encounter', action: 'joined', encounterName: 'Quick spawn', monsters: ['1x Goblin'],
};

const alice = () => ({ name: 'Alice', type: 'player', initiative: '', targetName: null });

// Fake server: { board, log } — boardVersion rides inside the value, companion
// rows append ONLY when the board commits (one request, one atomic tick).
let server;

const boardNames = () => server.board.creatures.map((c) => c.name);
const boardWriteCalls = () =>
  storage.set.mock.calls.filter(([key]) => key === 'combatSummary');

beforeEach(() => {
  vi.clearAllMocks();
  let nextRoll = 10;
  rollD20.mockImplementation(() => nextRoll++);
  server = { board: { round: 1, creatures: [alice()] }, log: [] };
  loadCombatSummary.mockImplementation(async () => cloneDeep(server.board));
  storage.set.mockImplementation(async (key, value, _campaign, opts) => {
    if (key !== 'combatSummary') return true;
    const current = Number(server.board?.boardVersion) || 0;
    if (opts && typeof opts.baseVersion === 'number' && opts.baseVersion !== current) {
      return { ok: false, status: 409 };
    }
    server.board = cloneDeep(value);
    if (opts && Array.isArray(opts.logEntries)) server.log.push(...cloneDeep(opts.logEntries));
    return { ok: true, status: 200 };
  });
});

describe('addMonstersToInitiative — two-tab simultaneous join race (bug-two-tab-quick-spawn-lost-update-audit-divergence)', () => {
  it('both spawns LAND: the 409 loser re-applies onto the fresh board, the chronicle keeps exactly one trio per surviving creature', async () => {
    const a = addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);
    const b = addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);
    await Promise.all([a, b]);

    // Pre-fix this ended at ONE bare 'Goblin' (last write won, zero feedback)
    // with SIX log rows auditing TWO creatures. Post-fix the series continues:
    expect(boardNames()).toEqual(expect.arrayContaining(['Alice', 'Goblin 1', 'Goblin 2']));
    expect(boardNames()).toHaveLength(3);
    expect(server.board.boardVersion).toBe(2);

    // Three combatSummary POSTs: A's winner + B's rejected stale attempt + B's
    // re-applied retry — and the 409 attempt appended NOTHING.
    expect(boardWriteCalls()).toHaveLength(3);
    // Exactly two trios ever reached the server: 2 roll rows + 2 party rows +
    // 2 joined rows. The rejected attempt's trio (rolled init 11) never landed.
    expect(server.log.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(server.log.filter((e) => e.type === 'automation')).toHaveLength(2);
    // Encounter rows: 2 joined + exactly ONE started — both racers computed
    // their gate off the foe-free board, but the loser's first trio 409'd with
    // nothing committed, and its retry onto the foed board never re-opens the
    // seam (seam-open gate, owner ruling 2026-12-08).
    expect(server.log.filter((e) => e.type === 'encounter')).toHaveLength(3);
    expect(server.log.filter((e) => e.action === 'started')).toHaveLength(1);
    // INVARIANT: every initiative roll row matches a SURVIVING board row — no
    // chronicle row for a creature the board never kept.
    const survivingInitiatives = new Set(
      server.board.creatures.filter((c) => c.type === 'npc').map((c) => c.initiative));
    for (const entry of server.log.filter((e) => e.rollType === 'initiative')) {
      expect(survivingInitiatives).toContain(String(entry.total));
    }
  });

  it('a join onto a versioned board derives its base from the CURRENT version — commits on the FIRST write, stamps boardVersion+1', async () => {
    server.board = { round: 1, creatures: [alice()], boardVersion: 4 };

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);

    // A correctly derived base (4) matches the server, so no stale-409 rebase
    // is needed; a hardcoded or stale base would 409 here and the bounded
    // retry would then throw.
    expect(boardWriteCalls()).toHaveLength(1);
    expect(server.board.boardVersion).toBe(5);
    expect(server.board.creatures).toHaveLength(2); // the join itself committed
  });

  it('a board that keeps changing 409s twice, re-applies ONCE, then THROWS into the caller toast — never silently', async () => {
    storage.set.mockImplementation(async () => ({ ok: false, status: 409 }));

    await expect(
      addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN, JOINED),
    ).rejects.toThrow('kept changing in another tab');

    expect(boardWriteCalls()).toHaveLength(2); // initial + single retry — bounded
    // Nothing was published client-side — the tab never claims an unacknowledged join.
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(0);
  });

  it('a transport failure (non-409) throws with zero retry — the join never claims creatures the server never received', async () => {
    // Production guarded-write network-failure shape (storage.js:187).
    storage.set.mockImplementation(async () => ({ ok: false, status: 0 }));

    await expect(
      addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('the server never received the joined creatures');

    expect(boardWriteCalls()).toHaveLength(1); // non-409 is NOT retried
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(0);
  });

  it('a structured-less ack (fire-and-forget TRUE) still counts as success — the join publishes exactly once', async () => {
    storage.set.mockImplementation(async (key) => key === 'combatSummary');

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);

    expect(setCombatSummaryCacheIfCurrent).toHaveBeenCalledTimes(1);
  });
});

describe('loadEncounterToInitiative — the whole-board replace is a guarded writer', () => {
  it('stamps the successor version off the CURRENT board and rebases once on 409, resending the same rolled rows exactly once', async () => {
    server.board = { round: 4, creatures: [alice()], boardVersion: 3 };
    let writes = 0;
    storage.set.mockImplementation(async (key, value, _campaign, opts) => {
      if (key !== 'combatSummary') return true;
      writes += 1;
      if (writes === 1) return { ok: false, status: 409 };
      server.board = cloneDeep(value);
      if (opts && Array.isArray(opts.logEntries)) server.log.push(...cloneDeep(opts.logEntries));
      return { ok: true, status: 200 };
    });

    const { combatSummary } = await loadEncounterToInitiative(
      [{ ...GOBLIN, qty: 2 }], [], CAMPAIGN);

    expect(writes).toBe(2); // initial + single re-based retry — bounded
    expect(server.board.boardVersion).toBe(4); // rebased onto the current 3
    // The replace is base-independent: the SAME rolled board + rows are
    // resent, committed EXACTLY once (no duplicate roll rows).
    expect(server.log.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(combatSummary.creatures).toHaveLength(2);
    // Ack-then-publish: the cache sees the ACCEPTED (rebased) board exactly
    // once — the 409 attempt publishes nothing.
    expect(setCombatSummaryCacheIfCurrent).toHaveBeenCalledTimes(1);
    expect(setCombatSummaryCacheIfCurrent).toHaveBeenCalledWith(
      expect.objectContaining({ boardVersion: 4 }), CAMPAIGN);
  });

  it('a failed strict version read aborts honestly — zero writes (EB-join read-blip doctrine)', async () => {
    loadCombatSummary.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      loadEncounterToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('could not be read');

    expect(boardWriteCalls()).toHaveLength(0);
    expect(server.log).toHaveLength(0);
  });

  it('a board write the server refused (transport failure) throws — the roll trio rode that same never-committed request', async () => {
    // Production guarded-write network-failure shape (storage.js:187).
    storage.set.mockImplementation(async (key) =>
      key === 'combatSummary' ? { ok: false, status: 0 } : true);

    await expect(
      loadEncounterToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('the server never received the loaded encounter');

    expect(boardWriteCalls()).toHaveLength(1); // non-409 is NOT retried
    expect(server.log).toHaveLength(0);
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
  });
});