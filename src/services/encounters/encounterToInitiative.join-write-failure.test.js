// @maintained-by-ai 2026-12-12
// Regression: bug-eb-join-swallowed-network-fail-phantom-row — when the
// combatSummary board write failed (network abort lane), storage.set swallowed
// the rejection AND addMonstersToInitiative never awaited it, so the join
// RESOLVED: handleJoinEncounter's catch never fired, the durable `joined` log
// row persisted, initiative-roll rows logged for creatures that never landed,
// and the UI navigated to a board that never received the join. Additionally
// the read side conflated a GET blip with "no combat" and silently normalized
// a live board away.
// This file pins the THREE contracts no sibling test covers:
//   1. the JOIN lane reads STRICT — a rejected read aborts before ANY write or
//      log row (read-blip doctrine at the addMonstersToInitiative seam;
//      join-race.test.js pins the same doctrine for the replace lane only);
//   2. the join mutates a COPY — a failed write throws, leaks no post-ack side
//      effect (activeCreatureName, initiative-rolled), and leaves the sync
//      cache's board object unmutated (no client-side phantom rows);
//   3. the failure-class console census (fixpass#94 follow-on 2026-12-14,
//      c5d784d1f single-layer canon) — every join write-failure class owns
//      EXACTLY ONE app console line, with the service as sole logger for the
//      class only it can see (the plain-HTTP-rejection line was the #94
//      observability gap: zero loggers at any layer pre-fix).
// The false-throw itself, the companion { logEntries } shape, ack-publish and
// the happy-path join are pinned in join-race / joined-row-ack-window /
// encounterToInitiative.test.js / pending-oa-drop.test.js — not re-pinned here.
// Mock setup mirrors sibling encounterToInitiative.empty-summary.test.js.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { addEntry } from '../ui/logService.js';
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
  it('reads the board in STRICT mode; a rejected read aborts the join before ANY write or log', async () => {
    loadCombatSummary.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      addMonstersToInitiative([{ name: 'Ogre', qty: 1, armor_class: 13 }], [], 'TestCampaign')
    ).rejects.toThrow(TypeError);

    // #1010 transport stays change-data; strict is the join-lane extra.
    expect(loadCombatSummary).toHaveBeenCalledWith('TestCampaign', { strict: true });
    // A blipped READ must never normalize a possibly-live board away:
    expect(storage.set).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled(); // zero phantom rows of any kind
  });

  it('board write rejected (resolves false) THROWS — no activeCreatureName, no navigate event, and the cached board object is never mutated (no client-side phantom rows)', async () => {
    const board = liveBoard();
    loadCombatSummary.mockResolvedValue(board);
    storage.set.mockResolvedValue(false); // storage.js honest status after network failure
    const rolledListener = vi.fn();
    window.addEventListener('initiative-rolled', rolledListener);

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

    window.removeEventListener('initiative-rolled', rolledListener);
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

  it('a plain HTTP rejection (non-409) logs EXACTLY ONE service line — the #94 gap closed', async () => {
    storage.set.mockResolvedValue({ ok: false, status: 500 });

    await expect(
      addMonstersToInitiative(GOBLIN, [], 'TestCampaign')
    ).rejects.toThrow('combatSummary board write failed');

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith(
      '[addMonstersToInitiative] join write failed — the server rejected the board write with HTTP 500'
    );
  });

  it('the network shape (status 0) stays SILENT here — storage.js owns that one line', async () => {
    storage.set.mockResolvedValue({ ok: false, status: 0 });

    await expect(
      addMonstersToInitiative(GOBLIN, [], 'TestCampaign')
    ).rejects.toThrow('combatSummary board write failed');

    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('the legacy false mock shape stays silent — it represents the same network failure', async () => {
    storage.set.mockResolvedValue(false);

    await expect(
      addMonstersToInitiative(GOBLIN, [], 'TestCampaign')
    ).rejects.toThrow('combatSummary board write failed');

    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('a double 409 logs EXACTLY ONE line — the 409-refusal sibling (the first conflict retries silently)', async () => {
    storage.set.mockResolvedValue({ ok: false, status: 409 });

    await expect(
      addMonstersToInitiative(GOBLIN, [], 'TestCampaign')
    ).rejects.toThrow('kept changing in another tab');

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith(
      '[addMonstersToInitiative] join write rejected — the initiative board kept changing in another tab (409)'
    );
  });
});
