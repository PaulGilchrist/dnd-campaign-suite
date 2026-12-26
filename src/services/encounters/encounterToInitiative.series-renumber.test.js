// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: EB-join species-series renumbering law (owner decision 2026-11-09).
// Once a SECOND creature of the same species joins, ALL rows of that species
// are numbered consecutively — the former plain row becomes '<name> 1' (every
// field except `name` preserved) and the new join takes the next number, so a
// plain+suffixed mix ('Kobold' init 20 alongside 'Kobold 1' init 5, as the ER
// saw) can never remain on the board. First join keeps the plain name.
// The byte-assembly contract of this lane lives in encounterToInitiative.test.js;
// this file pins ONLY the numbering law, plus the two normalizeMonsterSeries
// unit rows no join-lane scenario can discriminate (lowest-FREE number over a
// gap; similarly-named species untouched). Empty-board qty fan-out, qty>1
// series continuation and the FRESH-board pointer re-anchor are pinned in
// quickMonsterSpawn.test.js, which drives this same addMonstersToInitiative
// lane; the RENAMED-head pointer face (the turn pointer never dangles on a row
// the join just renamed) rides the flagship second-join test below.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ────────────────────────────────────────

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

// ── Imports ─────────────────────────────────────────────────────

import { addMonstersToInitiative, normalizeMonsterSeries } from './encounterToInitiative.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { loadCombatSummary } from './combatData.js';

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  loadCombatSummary.mockResolvedValue(null);
});

function seedBoard(creatures) {
  loadCombatSummary.mockResolvedValue({ round: 1, creatures: creatures.map((c) => ({ ...c })) });
}

function join(name, qty = 1) {
  return addMonstersToInitiative([{ name, qty, hit_points: 7, armor_class: 12 }], [], 'TestCampaign');
}

const koboldRow = (overrides = {}) => ({
  name: 'Kobold',
  type: 'npc',
  monsterType: 'humanoid',
  size: 'Small',
  initiative: '20',
  targetName: null,
  ac: 12,
  resistances: [],
  immunities: [],
  vulnerabilities: [],
  concentration: null,
  maxHp: 7,
  currentHp: 5,
  saveBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
  monsterIndex: 'kobold',
  controller: 'GM',
  ...overrides,
});

// ── The numbering law, end to end through the join lane ────────

describe('EB join species-series renumbering law', () => {
  it('first join of a species keeps the plain name — numbering starts at the second creature', async () => {
    seedBoard([{ name: 'Hero', type: 'player', initiative: '18' }]);

    const result = await join('Kobold');

    expect(result.creatures.filter((c) => /^Kobold/.test(c.name)).map((c) => c.name))
      .toEqual(['Kobold']);
  });

  it('second join renumbers the series — plain row becomes Kobold 1 keeping its initiative and every other field, the new row is Kobold 2, no plain row remains, other species and +NPC placeholders untouched, and the turn pointer re-anchors onto the renamed board head (never dangles on a vanished name)', async () => {
    rollD20.mockReturnValueOnce(5); // new join initiative 5
    seedBoard([
      { name: 'Hero', type: 'player', initiative: '18' },
      koboldRow(),
      koboldRow({ name: 'Goblin', monsterIndex: 'goblin', initiative: '9', currentHp: 9, maxHp: 9 }),
      { name: 'NPC 1', type: 'npc', initiative: '' },
    ]);

    const result = await join('Kobold');
    const kobolds = result.creatures.filter((c) => /^Kobold \d+$/.test(c.name));

    expect(kobolds.map((c) => [c.name, c.initiative])).toEqual([
      ['Kobold 1', '20'], // former plain row — KEPT its initiative (cards/log read the new name)
      ['Kobold 2', '5'],  // the new join
    ]);
    // No mixed plain+suffixed state after the join.
    expect(result.creatures.some((c) => c.name === 'Kobold')).toBe(false);
    // The rename changed ONLY the name — every other field survives (the
    // full-field pin of the renamed row; the join BYTE contract itself is
    // encounterToInitiative.test.js's).
    const renamed = result.creatures.find((c) => c.name === 'Kobold 1');
    expect(renamed).toEqual({ ...koboldRow(), name: 'Kobold 1' });
    // Other species and +NPC placeholders untouched.
    expect(result.creatures.some((c) => c.name === 'Goblin')).toBe(true);
    expect(result.creatures.some((c) => c.name === 'NPC 1')).toBe(true);
    // Pointer law: the board head here is the RENAMED row (init 20 > Hero 18),
    // so the re-anchor must carry the new name — a pointer written before the
    // rename (or off the pre-join head) would dangle on 'Kobold'.
    expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Kobold 1', 'TestCampaign');
  });

  it('a lone join continues an existing series — Kobold 1/2 on the board, the join is Kobold 3 (no renumbering needed)', async () => {
    rollD20.mockReturnValueOnce(5);
    seedBoard([koboldRow({ name: 'Kobold 1' }), koboldRow({ name: 'Kobold 2', initiative: '5' })]);

    const result = await join('Kobold');

    expect(result.creatures.filter((c) => /^Kobold/.test(c.name)).map((c) => c.name).sort())
      .toEqual(['Kobold 1', 'Kobold 2', 'Kobold 3']);
  });

  it('a qty>1 join onto an existing plain row numbers the whole series (plain + 3 joins = 1..4)', async () => {
    seedBoard([koboldRow()]); // legacy plain 'Kobold' on the board
    const result = await join('Kobold', 3); // plain row on board + qty 3 fan-out

    expect(result.creatures.filter((c) => /^Kobold/.test(c.name)).map((c) => c.name).sort())
      .toEqual(['Kobold 1', 'Kobold 2', 'Kobold 3', 'Kobold 4']);
    expect(result.creatures.some((c) => c.name === 'Kobold')).toBe(false);
  });

  it('a PC row of the same species is never renamed; the AWAY monster row renumbers like any monster and keeps its away flag', async () => {
    rollD20.mockReturnValueOnce(5);
    seedBoard([
      { name: 'Kobold', type: 'player', initiative: '18' }, // player-row guard: stays plain
      koboldRow({ away: true }),                            // away monster: renamed, flag kept
    ]);

    const result = await join('Kobold');

    const player = result.creatures.find((c) => c.type === 'player');
    expect(player.name).toBe('Kobold');
    const renamed = result.creatures.find((c) => c.name === 'Kobold 1');
    expect(renamed.away).toBe(true);
    // The series is exactly {Kobold 1 (renamed away row), Kobold 2 (the join)}:
    // the draw lands past the renamed away row, never on the PC's plain name,
    // and no stray number appears.
    expect(result.creatures.filter((c) => /^Kobold \d+$/.test(c.name)).map((c) => c.name).sort())
      .toEqual(['Kobold 1', 'Kobold 2']);
  });
});

// ── Direct unit of the helper ───────────────────────────────────

describe('normalizeMonsterSeries', () => {
  // Side-effect pins only (2026-12-14 dead-boolean removal): the helper is
  // void — both call sites discard any return — so the rows assert the RENAME
  // (the live behavior), never a return value.
  it.each([
    [
      'a plain row takes the LOWEST FREE number in its series, not max+1 (Kobold 2 already taken → plain becomes Kobold 1)',
      [{ name: 'Kobold' }, { name: 'Kobold 2' }], 'Kobold', ['Kobold 1', 'Kobold 2'],
    ],
    [
      'similarly-named species are never rename candidates',
      [{ name: 'Kobold King' }], 'Kobold', ['Kobold King'],
    ],
  ])('%s', (_label, creatures, base, expectedNames) => {
    const rows = creatures.map((c) => ({ type: 'npc', ...c }));
    normalizeMonsterSeries(base, rows);
    expect(rows.map((c) => c.name)).toEqual(expectedNames);
  });
});
