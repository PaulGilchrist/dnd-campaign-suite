// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression: bug-eb-join-swallowed-network-fail-phantom-row — when the
// combatSummary board write failed (network abort lane), storage.set swallowed
// the rejection AND addMonstersToInitiative never awaited it, so the join
// RESOLVED: handleJoinEncounter's catch never fired, the durable `joined` log
// row persisted, initiative-roll rows logged for creatures that never landed,
// and the UI navigated to a board that never received the join. Additionally
// the read side conflated a GET blip with "no combat" and silently normalized
// a live board away.
// This file pins the contracts no sibling test covers:
//   1. the JOIN lane reads STRICT — a rejected read aborts before ANY write
//      (read-blip doctrine at the addMonstersToInitiative seam;
//      join-race.test.js pins the same doctrine for the replace lane only);
//   2. the join mutates a COPY — a failed write throws, leaks no post-ack side
//      effect (activeCreatureName, initiative-rolled), and leaves the sync
//      cache's board object unmutated (no client-side phantom rows);
//   3. the failure-class console census (fixpass#94 follow-on 2026-12-14,
//      c5d784d1f single-layer canon) — one parameterized table: every join
//      write-failure class owns EXACTLY ONE app console line, with the service
//      as sole logger for the class only it can see (the plain-HTTP-rejection
//      line was the #94 observability gap: zero loggers at any layer pre-fix).
// The false-throw itself (party-fanout / join-race), the companion
// { logEntries } trio order (encounter-seam) + party-disclosure row
// (party-fanout), ack-publish (joined-row-ack-window) and the happy-path join
// (encounterToInitiative.test.js / pending-oa-drop.test.js) are pinned by
// siblings — not re-pinned here. The 409 RETRY semantics (bounded re-apply,
// zero publish on final refusal) are join-race.test.js's lane — the census
// table below only counts the console lines of the final refusal.
// Mock setup mirrors sibling encounterToInitiative.empty-summary.test.js.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));

vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));

// Only stampAuditText is imported by the source — the join lane's rows ride the
// board write's { logEntries } companion, never logService.addEntry.
vi.mock('../ui/logService.js', () => ({
  addEntry: vi.fn(),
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

let consoleSpy;

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  loadCombatSummary.mockResolvedValue(null);
  storage.set.mockResolvedValue(true); // default: server acks the board write
  consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleSpy.mockRestore();
});

const liveBoard = () => ({
  round: 3,
  creatures: [
    { name: 'Thorin', type: 'player', initiative: '18' },
    { name: 'Goblin', type: 'npc', initiative: '12' },
  ],
});

describe('addMonstersToInitiative — swallowed network-failure phantom join', () => {
  it('reads the board in STRICT mode; a rejected read aborts the join before ANY write', async () => {
    loadCombatSummary.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      addMonstersToInitiative([{ name: 'Ogre', qty: 1, armor_class: 13 }], [], 'TestCampaign')
    ).rejects.toThrow(TypeError);

    // #1010 transport stays change-data; strict is the join-lane extra.
    expect(loadCombatSummary).toHaveBeenCalledWith('TestCampaign', { strict: true });
    // A blipped READ must never normalize a possibly-live board away.
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('board write rejected (resolves { ok: false, status: 0 }) THROWS — no activeCreatureName, no navigate event, and the cached board object is never mutated (no client-side phantom rows)', async () => {
    const board = liveBoard();
    loadCombatSummary.mockResolvedValue(board);
    // Production guarded-write network-failure shape (storage.js:187).
    storage.set.mockResolvedValue({ ok: false, status: 0 });
    const rolledListener = vi.fn();
    window.addEventListener('initiative-rolled', rolledListener);

    try {
      await expect(
        addMonstersToInitiative([{ name: 'Goblin', qty: 1, armor_class: 13 }], [], 'TestCampaign')
      ).rejects.toThrow('combatSummary board write failed');

      // Post-ack side effects never leak before the server acks:
      expect(storage.set).not.toHaveBeenCalledWith('activeCreatureName', expect.anything(), expect.anything());
      expect(rolledListener).not.toHaveBeenCalled(); // handleJoinEncounter never navigates
      // The object loadCombatSummary cached is shared with sync readers — the
      // join mutates a COPY (including the series-renumber rename), so a failed
      // write leaves zero phantom rows client-side.
      expect(board.creatures.map((c) => c.name)).toEqual(['Thorin', 'Goblin']);
    } finally {
      window.removeEventListener('initiative-rolled', rolledListener);
    }
  });
});

describe('addMonstersToInitiative — failure-class console census (fixpass#94 follow-on, c5d784d1f)', () => {
  // Every join write-failure class owns EXACTLY ONE app console line, and the
  // service is the sole logger for the class only it can see:
  //   network drop  → storage.js's [storage:error] network catch — the service
  //                   must NOT stack on it (status-0 gate)
  //   409 twice     → the 409-refusal line (the first conflict retries silently)
  //   plain HTTP    → the rejection line below — was ZERO loggers at any layer
  //                   pre-fix (the #94 observability gap)
  // The strict-read class is owned by getCombatContext's fetch line
  // (damageUtils.js) — pinned in its own lane, not re-pinned here.
  // armor_class on the monster keeps the unrelated [AC] default line out of
  // the census.
  const GOBLIN = [{ name: 'Goblin', qty: 1, armor_class: 15 }];

  const census = [
    {
      title: 'a plain HTTP rejection (non-409) logs EXACTLY ONE service line — the #94 gap closed',
      status: 500,
      throws: 'combatSummary board write failed',
      consoleLines: [
        '[addMonstersToInitiative] join write failed — the server rejected the board write with HTTP 500',
      ],
    },
    {
      title: 'the network shape (status 0) stays SILENT here — storage.js owns that one line',
      status: 0,
      throws: 'combatSummary board write failed',
      consoleLines: [],
    },
    {
      title: 'a double 409 logs EXACTLY ONE line — the 409-refusal sibling (the first conflict retries silently)',
      status: 409,
      throws: 'kept changing in another tab',
      consoleLines: [
        '[addMonstersToInitiative] join write rejected — the initiative board kept changing in another tab (409)',
      ],
    },
  ];

  // Full list equality pins the census in BOTH directions: the class's own
  // line is present exactly once, and no other class's line stacks on it.
  it.each(census)('$title', async ({ status, throws, consoleLines }) => {
    storage.set.mockResolvedValue({ ok: false, status });

    await expect(
      addMonstersToInitiative(GOBLIN, [], 'TestCampaign')
    ).rejects.toThrow(throws);

    expect(consoleSpy.mock.calls.map(([message]) => message)).toEqual(consoleLines);
  });
});