// @maintained-by-ai 2026-12-05
// Regression: bug-two-tab-quick-spawn-lost-update-audit-divergence — two GM tabs
// clicking `Spawn 1× Goblin` in the same millisecond both read-modify-wrote the
// FULL combatSummary off pre-commit boards with NO baseVersion stamp, so each
// full-board POST committed WITH its own `{ logEntries }` audit trio attached:
// the last write won the board (ONE goblin) while the server appended BOTH trios
// — the chronicle permanently claimed two joins + an initiative roll for a
// creature that never landed, and the loser saw success (zero toast, zero 409).
// Fix: the join and the encounter-load replace are now GUARDED writers, mirroring
// the +NPC lane's doctrine (createCreatureHandlers.js spawnNpc + the server's
// staleCombatSummaryBase): strict read → derive baseVersion → mutate a clone →
// stamp boardVersion+1 → POST with baseVersion; a stale base 409s with NOTHING
// committed server-side, the loser re-reads and re-applies ONCE (the numbering
// helpers continue the series off the fresh names), a second conflict or any
// transport failure THROWS into the callers' honest failure toasts.
//
// Deterministic simulation: loadCombatSummary/storage.set mock a fake server with
// jsonEntityCrud semantics (stale baseVersion ⇒ 409, match ⇒ store board AND
// append the companion rows — campaigns-changedata.js atomic-commit semantics).
// Both tabs run concurrently via the awaited pair; mocked promises are microtask-
// resolved, so the interleave is fixed: both reads see v0, A's POST commits (v1),
// B's POST 409s (its trio NEVER appends), B re-reads the FRESH board, renames the
// plain 'Goblin' → 'Goblin 1' (series-renumber law), lands 'Goblin 2' (v2).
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
import { addEntry } from '../ui/logService.js';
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
  addEntry.mockResolvedValue(undefined);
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

  it('a single join carries baseVersion + stamps the successor boardVersion on the ONE guarded POST', async () => {
    server.board = { round: 1, creatures: [alice()], boardVersion: 4 };

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);

    expect(storage.set).toHaveBeenCalledWith(
      'combatSummary',
      expect.objectContaining({ boardVersion: 5 }),
      CAMPAIGN,
      expect.objectContaining({ baseVersion: 4, logEntries: expect.any(Array) }),
    );
    expect(server.board.boardVersion).toBe(5);
  });

  it('a board that keeps changing 409s twice, re-applies ONCE, then THROWS into the caller toast — never silently', async () => {
    storage.set.mockImplementation(async () => ({ ok: false, status: 409 }));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN, JOINED),
    ).rejects.toThrow('kept changing in another tab');

    expect(boardWriteCalls()).toHaveLength(2); // initial + single retry — bounded
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('kept changing in another tab (409)'));
    // Nothing was published client-side — the tab never claims an unacknowledged join.
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(0);
    errorSpy.mockRestore();
  });

  it('a transport/HTTP failure (non-409) throws with zero retry (EB-join honest-failure contract)', async () => {
    storage.set.mockImplementation(async () => ({ ok: false, status: 0 }));

    await expect(
      addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('combatSummary board write failed');

    expect(boardWriteCalls()).toHaveLength(1);
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(0);
  });

  it('legacy mocks resolving TRUE keep the historical success semantics', async () => {
    storage.set.mockImplementation(async (key) => key === 'combatSummary');

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);

    expect(setCombatSummaryCacheIfCurrent).toHaveBeenCalled();
    expect(server.log).toHaveLength(0); // mock server stores nothing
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
  });

  it('a failed strict version read aborts honestly — zero writes (EB-join read-blip doctrine)', async () => {
    loadCombatSummary.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      loadEncounterToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('could not be read');

    expect(boardWriteCalls()).toHaveLength(0);
    expect(server.log).toHaveLength(0);
  });

  it('a board write the server refused (transport false) throws — the roll trio rode that same never-committed request', async () => {
    storage.set.mockImplementation(async (key) => key !== 'combatSummary');

    await expect(
      loadEncounterToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN),
    ).rejects.toThrow('combatSummary board write failed');

    expect(addEntry).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(0);
    expect(setCombatSummaryCacheIfCurrent).not.toHaveBeenCalled();
  });
});
