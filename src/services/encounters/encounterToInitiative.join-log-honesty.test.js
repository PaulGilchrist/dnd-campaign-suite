// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: EB join/load initiative-row HONESTY (improve eb-join-dangling-roll-row,
// 2026-11-18; trimmed + lane-parameterized 2026-12-13). The join seams used to
// emit a bare `roll | <Monster>` row — a type:'roll' entry whose characterName
// is a monster and which lacked description/message AND targetName (the TA-era
// "dangling roll row" face).
// Law pinned here: every join-lane initiative row is self-describing — it names
// the monster (numbered when qty-expanded) and its description carries the die,
// the sign-formatted bonus and the total. Exact per-row pins on
// characterName + description SUBSUME the old dangling-row census (a dangling
// row has no description to pin) and the row count is pinned by toHaveLength.
//
// 2026-12-13 trim: the load lane's single positive-bonus row shape is pinned
// byte-exact (full toEqual) by encounterToInitiative.test.js — that pin
// supersedes the toMatchObject census version that lived here. The two honesty
// axes no sibling covers (negative-bonus sign formatting, qty-numbered instance
// names) now run through BOTH lanes in one table: the load and join seams share
// the same buildRollEntry builder, and the join lane's row bytes were previously
// unpinned anywhere (its characterName was not even asserted). Assembly/byte
// contracts stay in encounterToInitiative.test.js; companion transport in
// joined-row-ack-window.test.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (mirror sibling encounterToInitiative.test.js) ──
// Boundary mocks only (dice randomness, server writes, log POSTs, runtime
// store, board reads) — the module under test runs for real.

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

// ── Imports ─────────────────────────────────────────────────────

import {
  loadEncounterToInitiative,
  addMonstersToInitiative,
} from './encounterToInitiative.js';

import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';

// Determinism re-arm: every NPC consumes exactly one d20; cases override with
// an explicit value, everything else lands on 10.
beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
});

// The trio rides the board POST's { logEntries } companion (torn-window law,
// bug-quick-spawn-preack-tear-board-commits-with-zero-log-rows) — the honesty
// census reads the companion rows of the last combatSummary write, never a
// separate per-row POST.
function monsterRollRows() {
  const call = storage.set.mock.calls.filter(([key]) => key === 'combatSummary').at(-1);
  return (call?.[3]?.logEntries || []).filter((e) => e.type === 'roll');
}

const runLane = {
  load: (monsters) => loadEncounterToInitiative(monsters, [], 'TestCampaign'),
  join: (monsters) => addMonstersToInitiative(monsters, [], 'TestCampaign'),
};

const SKELETON_MINUS_1 = {
  label: 'sign-formats a negative initiative bonus (never "d20 5 + -1")',
  monsters: [{ name: 'Skeleton', qty: 1, hit_points: 13, armor_class: 13, initiative_details: '-1' }],
  die: 5,
  expectedRows: [
    { characterName: 'Skeleton', description: 'Skeleton rolled initiative: d20 5 - 1 = 4' },
  ],
};

const WOLF_QTY_2 = {
  label: 'describes every qty-expanded instance by its numbered name',
  monsters: [{ name: 'Wolf', qty: 2, hit_points: 11, armor_class: 12 }],
  die: 10,
  expectedRows: [
    { characterName: 'Wolf 1', description: 'Wolf 1 rolled initiative: d20 10 + 0 = 10' },
    { characterName: 'Wolf 2', description: 'Wolf 2 rolled initiative: d20 10 + 0 = 10' },
  ],
};

describe('join/load initiative roll rows are self-describing (honesty lane)', () => {
  it.each([
    { lane: 'load', ...SKELETON_MINUS_1 },
    { lane: 'join', ...SKELETON_MINUS_1 },
    { lane: 'load', ...WOLF_QTY_2 },
    { lane: 'join', ...WOLF_QTY_2 },
  ])('$lane lane: $label', async ({ lane, monsters, die, expectedRows }) => {
    rollD20.mockReturnValue(die);
    await runLane[lane](monsters);

    const rows = monsterRollRows();
    expect(rows).toHaveLength(expectedRows.length);
    expect(rows.map(({ characterName, description }) => ({ characterName, description })))
      .toEqual(expectedRows);
  });
});