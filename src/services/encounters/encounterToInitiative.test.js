// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: encounter → initiative ENTRY transformation — this module's ASSEMBLY byte
// contracts. Initiative ROLL math is owned by the initiative lanes
// (initiativeService.test.js); IRV *resolution* is owned by
// src/services/npcs/monsterIrvUtils.test.js — this file proves only the WIRING of
// resolved IRV onto assembled creatures (the CLA-173 bug was vulnerabilities never
// copied at this seam). #1014 census baseline = this module's assembly byte contract:
// carrier bytes type:'npc', real creature type in monsterType (SP-094).
//
// Sibling lanes own these — do NOT re-prove them here:
//   • join naming / species-series law → encounterToInitiative.series-renumber.test.js
//   • roll-row honesty (negative-bonus sign formatting + qty-numbered
//     descriptions) → encounterToInitiative.join-log-honesty.test.js
//   • torn-window companion transport (rows ride the board POST) → joined-row-ack-window
//   • guarded writers / 409 races / strict reads → join-race + join-write-failure
//   • initiative-rolled dispatch + pending-OA drop → pending-oa-drop.test.js
//   • speed threading → speed-thread.test.js
//
// 2026-12-11 trim: IRV wiring folded into the byte-exact assembly test (same
// execution path); saveBonuses ×3 → one contract test (the toEqual pins ARE the
// six-key shape); phantasmal-halving ×2 tables → one both-lanes table (the join
// lane's second live copy had zero direct coverage); naming-collision it.each,
// qty log names and the dispatch proof removed as sibling-owned; the join
// byte-exact test trimmed to pure byte pins.
//
// 2026-12-25 trim: initiative_details parsing ×3 → the negative case only
// (positive/none are already pinned by the byte-exact and qty tests); the
// campaign-threading test sheds the redundant companion-rows expectation
// (the replace-lane companion is owned by party-fanout's replace describe +
// encounter-seam); getNextUniqueMonsterName's empty-base row dropped (no
// caller can produce an empty base — every caller guards `name || 'Unnamed'`);
// a console.error spy (mirrors join-write-failure) silences the intentional
// [AC] default line and lets #945's "honestly" claim actually assert it.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ────────────────────────────────────────

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));

vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));

// stampAuditText passthrough mock: the companion lanes stamp their own rows
// through the real funnel (pinned in logService's own suite); here it must not
// rewrite bytes the pins below assert verbatim.
vi.mock('../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
  stampAuditText: vi.fn((entry) => entry),
}));

// Graph note: zoneDurationClock + expirationQueue (real, unmocked) import these too.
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
  expandMonstersToCreatures,
  loadEncounterToInitiative,
  getNextUniqueMonsterName,
  addMonstersToInitiative,
  getMonsterSaveBonuses,
} from './encounterToInitiative.js';

import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { addEntry } from '../ui/logService.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { loadCombatSummary } from './combatData.js';

// ── Determinism re-arm (#1057) ─────────────────────────────────
// Every NPC consumes exactly ONE rollD20 call (the §82 ledger law: a
// normal-mode initiative row carries a single die — no phantom pool);
// tests override with explicit once-values, everything else lands on 10.
// The console.error spy mirrors join-write-failure.test.js: the module's
// intentional [AC] default line (missing armor_class) must not spew during
// the run, and #945's "honestly" claim asserts it.

let consoleSpy;

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  getRuntimeValue.mockReturnValue(null);
  addEntry.mockResolvedValue(undefined);
  loadCombatSummary.mockResolvedValue(null);
  consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleSpy.mockRestore();
});

// ── expandMonstersToCreatures ──────────────────────────────────

describe('expandMonstersToCreatures', () => {
  it('assembles a lone monster byte-exact onto the initiative entry — carrier contract + resolved-IRV wiring (#1014/SP-094, CLA-173)', async () => {
    rollD20.mockReturnValueOnce(14);
    const monster = {
      name: 'Goblin', type: 'humanoid', size: 'Small', qty: 1,
      hit_points: 10, armor_class: 13, initiative_details: '+2',
      damage_resistances: ['Acid', 'Cold'],
      damage_immunities: ['Necrotic', 'Poison'],
      damage_vulnerabilities: ['Radiant'],
      condition_immunities: ['Exhaustion'],
    };

    const { creatures } = await expandMonstersToCreatures([monster], [], 'TestCampaign');

    expect(creatures).toEqual([{
      name: 'Goblin',
      type: 'npc',                 // carrier byte; real type below (#1014/SP-094)
      monsterType: 'humanoid',
      size: 'Small',              // MN-015 size gate byte
      speed: null,                // movement-budget parity byte (fixture authors no speed)
      initiative: '16',          // string(14 + 2)
      targetName: null,
      ac: 13,
      resistances: ['Acid', 'Cold'],       // CLA-173: resolved IRV copied at this seam
      immunities: ['Necrotic', 'Poison'], // condition_immunities never merge in
      vulnerabilities: ['Radiant'],
      concentration: null,
      maxHp: 10,
      currentHp: 10,
      saveBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    }]);
  });

  it('defaults a missing stat block to hp 10 / ac 10 — the AC default is honest: it logs its [AC] line (#945)', async () => {
    const { creatures } = await expandMonstersToCreatures([{ name: 'Shadow', qty: 1 }], [], 'TestCampaign');

    expect(creatures[0].maxHp).toBe(10);
    expect(creatures[0].currentHp).toBe(10);
    expect(creatures[0].ac).toBe(10);
    // The AC default is never silent: the [AC] line names the monster (#945).
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('[AC] Monster "Shadow" has no armor_class defined'));
  });

  it('expands qty 3 into three distinct numbered entries with independent rolls (#948)', async () => {
    rollD20
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(12)
      .mockReturnValueOnce(14);

    const { creatures } = await expandMonstersToCreatures(
      [{ name: 'Orc', qty: 3, hit_points: 15, armor_class: 13 }], [], 'TestCampaign');

    expect(creatures.map((c) => [c.name, c.initiative, c.maxHp, c.currentHp])).toEqual([
      ['Orc 1', '10', 15, 15],
      ['Orc 2', '12', 15, 15],
      ['Orc 3', '14', 15, 15],
    ]);
  });

  // Negative-bonus parse at the CREATURE level — the only angle no sibling
  // pins (join-log-honesty pins the row description's sign formatting, the
  // byte-exact test above pins the positive parse, the qty test pins none).
  it('folds a negative initiative_details bonus into the entry total', async () => {
    const { creatures } = await expandMonstersToCreatures(
      [{ name: 'M', qty: 1, armor_class: 10, initiative_details: '-3' }], [], 'TestCampaign');

    expect(creatures[0].initiative).toBe('7'); // string(10 + -3); die lands on 10
  });

  // saveBonuses contract (CLA-303): the producer emits EXACTLY six
  // lowercase-abbreviation keys — the toEqual pins below ARE that shape pin
  // (an extra or missing key fails them). Readers normalize incoming saveType
  // ('Dexterity' | 'DEX' | 'dex') into this shape via normalizeSaveType()
  // from applyDamage.js. If a pin fails, fix the readers — do not retype it.
  // INPUT saving_throws rows are split-shape on disk (58 rows 'dex', 16 rows
  // 'dexterity' — e.g. Adult Blue Dracolich): both shapes are harvested so a
  // real save modifier is never silently replaced by the raw ability modifier.
  it('derives saveBonuses: six-key shape; saving_throws (abbr or full name) wins, ability_score_modifiers falls back, else 0', () => {
    // precedence ladder: saving_throws modifier wins, an empty row and absent
    // rows fall back to ability_score_modifiers, then to 0
    expect(getMonsterSaveBonuses({
      saving_throws: { con: { modifier: 5 }, str: {} },
      ability_score_modifiers: { con: 4, str: 2, dex: 1 },
    })).toEqual({ str: 2, dex: 1, con: 5, int: 0, wis: 0, cha: 0 });

    // full-name-keyed disk bytes (Adult Blue Dracolich shape) — no silent
    // ability-modifier substitution
    expect(getMonsterSaveBonuses({
      saving_throws: { dexterity: { modifier: 6 }, constitution: { modifier: 12 }, wisdom: { modifier: 8 }, charisma: { modifier: 10 } },
      ability_score_modifiers: { str: 1, dex: 2, con: 3, int: 4, wis: 5, cha: 6 },
    })).toEqual({ str: 1, dex: 6, con: 12, int: 4, wis: 8, cha: 10 });

    // saving_throws with no ability map at all: still exactly six keys
    expect(getMonsterSaveBonuses({ saving_throws: { dex: { modifier: 7 } } }))
      .toEqual({ str: 0, dex: 7, con: 0, int: 0, wis: 0, cha: 0 });
  });

  // Phantasmal Creatures HP halving lives in TWO live copies inside this
  // module (expand lane + join lane); the third copy in initiativeService.js
  // is pinned by initiativeService.test.js. One table proves both lanes here —
  // the join-lane copy otherwise had zero direct coverage.
  const spiritRow = async ({ lane, name, list, hp }) => {
    getRuntimeValue.mockImplementation((_char, prop) =>
      prop === '_phantasmalCreatures_list' ? list : null);
    const monster = [{ name, qty: 1, hit_points: hp, armor_class: 10 }];
    const chars = [{ name: 'Druid', computedStats: {} }];
    if (lane === 'join') {
      const summary = await addMonstersToInitiative(monster, chars, 'TestCampaign');
      return summary.creatures.find((c) => c.type === 'npc');
    }
    const { creatures } = await expandMonstersToCreatures(monster, chars, 'TestCampaign');
    return creatures.find((c) => c.type === 'npc');
  };

  it.each([
    { label: 'halves (floor) Bestial Spirit when a character lists it', lane: 'expand', name: 'Bestial Spirit', list: ['Bestial Spirit'], hp: 21, expected: 10 },
    { label: 'halves (floor) Fey Spirit when a character lists it', lane: 'expand', name: 'Fey Spirit', list: ['Fey Spirit'], hp: 20, expected: 10 },
    { label: 'halves on the join lane too (the second live copy)', lane: 'join', name: 'Bestial Spirit', list: ['Bestial Spirit'], hp: 21, expected: 10 },
    { label: 'does not halve when the list lacks the summon (#936)', lane: 'expand', name: 'Bestial Spirit', list: ['Other Summon'], hp: 20, expected: 20 },
    { label: 'does not halve when no phantasmal list exists (#936)', lane: 'expand', name: 'Bestial Spirit', list: null, hp: 20, expected: 20 },
  ])('phantasmal HP: $label', async ({ lane, name, list, hp, expected }) => {
    const creature = await spiritRow({ lane, name, list, hp });
    expect(creature).toMatchObject({ maxHp: expected, currentHp: expected });
  });

  it('creates minimal player entries sorted alphabetically and never rolls for them (#948)', async () => {
    const chars = [{ name: 'Zebra', computedStats: {} }, { name: 'Alpha', computedStats: {} }];

    const { creatures } = await expandMonstersToCreatures(
      [{ name: 'Goblin', qty: 1, armor_class: 11 }], chars, 'TestCampaign');

    expect(creatures.filter((c) => c.type === 'player')).toEqual([
      { name: 'Alpha', type: 'player', initiative: '', targetName: null, concentration: null },
      { name: 'Zebra', type: 'player', initiative: '', targetName: null, concentration: null },
    ]);
    // Exactly one die consumed — the Goblin's. Players never roll.
    expect(rollD20).toHaveBeenCalledTimes(1);
  });
});

// ── loadEncounterToInitiative ──────────────────────────────────

describe('loadEncounterToInitiative', () => {
  it('sorts creatures by initiative descending with distinguishable bytes (#1036)', async () => {
    rollD20
      .mockReturnValueOnce(8)    // Dragon +2 → 10
      .mockReturnValueOnce(20)    // Goblin    → 20
      .mockReturnValueOnce(15);    // Orc       → 15

    const monsters = [
      createInitMonster('Dragon', '+2'),
      createInitMonster('Goblin'),
      createInitMonster('Orc'),
    ];
    const result = await loadEncounterToInitiative(monsters, [], 'TestCampaign');

    expect(result.combatSummary.creatures.filter((c) => c.type === 'npc').map((c) => c.name))
      .toEqual(['Goblin', 'Orc', 'Dragon']);
    expect(result.firstName).toBe('Goblin');
    expect(result.combatSummary.round).toBe(1);
  });

  it('threads the campaign into both storage writes (#934)', async () => {
    await loadEncounterToInitiative([createInitMonster('Goblin')], [], 'TestCampaign');

    // Companion-row content is owned by party-fanout's replace describe +
    // encounter-seam; only the campaign threading is pinned here.
    expect(storage.set).toHaveBeenCalledWith(
      'combatSummary',
      expect.objectContaining({ round: 1, creatures: expect.any(Array) }),
      'TestCampaign',
      expect.any(Object));
    expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Goblin', 'TestCampaign');
  });

  it.each([
    ['empty roster', [], [], []],
    ['players only — no rolls, plain entry first', [], [{ name: 'Hero', computedStats: {} }], ['Hero']],
  ])('handles %s', async (_label, monsters, chars, expectedNames) => {
    const result = await loadEncounterToInitiative(monsters, chars, 'TestCampaign');

    expect(result.combatSummary.creatures.map((c) => c.name)).toEqual(expectedNames);
    expect(result.firstName).toBe(expectedNames[0]);
    expect(storage.set).toHaveBeenCalledWith('activeCreatureName', expectedNames[0], 'TestCampaign');
    expect(rollD20).toHaveBeenCalledTimes(monsters.length); // one die per NPC, none for players
    // Rows riding the board POST companion (and zero separate per-row POSTs)
    // are pinned by encounter-seam.test.js (join-lane trio order +
    // stamp-funnel census) and party-fanout.test.js (party-disclosure row)
    // for rosters that carry rows.
    expect(addEntry).not.toHaveBeenCalled();
  });

  // Entry byte: total is the raw die and bonus is logged separately (the UI adds
  // them) — asserted as-is; a normal-mode row carries exactly one die (§82 law).
  // The row is also self-describing (join honest-row law): description names
  // the monster, the die, the sign-formatted bonus, and the initiative total.
  it.each([
    ['normal roll with bonus', '+5', 14, { total: 14, bonus: 5, isNatural20: false, isNatural1: false, description: 'Goblin rolled initiative: d20 14 + 5 = 19' }],
    ['natural 20', undefined, 20, { total: 20, bonus: 0, isNatural20: true, isNatural1: false, description: 'Goblin rolled initiative: d20 20 + 0 = 20' }],
    ['natural 1', undefined, 1, { total: 1, bonus: 0, isNatural20: false, isNatural1: true, description: 'Goblin rolled initiative: d20 1 + 0 = 1' }],
  ])('logs one initiative roll entry per npc — %s', async (_label, details, die, expectedTail) => {
    rollD20.mockReturnValueOnce(die);
    const monster = createInitMonster('Goblin', details);

    await loadEncounterToInitiative([monster], [], 'TestCampaign');

    // The roll row rides the board write's companion (torn-window law, bug-
    // quick-spawn-preack-tear-board-commits-with-zero-log-rows): byte shape
    // unchanged, transport changed from a per-row POST to the ONE board POST.
    expect(loadLaneRollEntries()).toEqual([{
      type: 'roll',
      characterName: 'Goblin',
      rollType: 'initiative',
      name: 'Initiative',
      // A second die must NOT surface: exactly one roll per NPC (§82).
      rolls: [die],
      mode: 'normal',
      ...expectedTail,
    }]);
  });
});

// Companion rows carried by the most recent combatSummary write (torn-window
// law: rows ride the board POST body, never a separate addEntry call).
const loadLaneRollEntries = () => {
  const call = storage.set.mock.calls.filter(([key]) => key === 'combatSummary').at(-1);
  return (call?.[3]?.logEntries || []).filter((e) => e.rollType === 'initiative');
};

function createInitMonster(name, initiativeDetails) {
  const monster = { name, qty: 1, hit_points: 10, armor_class: 13 };
  if (initiativeDetails !== undefined) monster.initiative_details = initiativeDetails;
  return monster;
}

// ── getNextUniqueMonsterName ───────────────────────────────────

describe('getNextUniqueMonsterName', () => {
  it.each([
    ['no collision at all', [], 'Goblin', 'Goblin 1'],
    ['plain base name already present', [{ name: 'Goblin' }], 'Goblin', 'Goblin 1'],
    ['continues a sequential series', [{ name: 'Goblin 1' }, { name: 'Goblin 2' }], 'Goblin', 'Goblin 3'],
    ['uses max, not count, for non-sequential numbers', [{ name: 'Goblin 1' }, { name: 'Goblin 5' }], 'Goblin', 'Goblin 6'],
    ['ignores similarly-named but unnumbered creatures', [{ name: 'Goblin 1' }, { name: 'Goblin King' }], 'Goblin', 'Goblin 2'],
    ['escapes regex characters in the name', [{ name: 'Goblin (Elite)' }, { name: 'Goblin (Elite) 1' }], 'Goblin (Elite)', 'Goblin (Elite) 2'],
  ])('%s', (_label, creatures, base, expected) => {
    expect(getNextUniqueMonsterName(base, creatures)).toBe(expected);
  });
});

// ── addMonstersToInitiative ────────────────────────────────────
// Naming-collision law (plain keeps / series continuation / next free number /
// fresh round 1) is owned end-to-end by encounterToInitiative.series-renumber
// .test.js + .empty-summary.test.js; round survival on a live board by
// join-write-failure.test.js. Only this module's join BYTE contract stays here.

describe('addMonstersToInitiative', () => {
  it('joins byte-exact: monsterIndex, carrier type, size, ac fallback, IRV, sorted with existing (#1014/CLA-173)', async () => {
    rollD20.mockReturnValueOnce(12);
    loadCombatSummary.mockResolvedValue({
      round: 2,
      creatures: [{ name: 'Shadow', type: 'npc', initiative: '5' }],
    });
    const monster = {
      index: 'shadow', name: 'Shadow', type: 'aberration', size: 'Medium', qty: 1,
      hit_points: 45, initiative_details: '+1',
      damage_resistances: ['Acid', 'Cold'],
      damage_immunities: ['Necrotic', 'Poison'],
      damage_vulnerabilities: ['Radiant'],
      condition_immunities: ['Exhaustion'],
    };

    const result = await addMonstersToInitiative([monster], [], 'TestCampaign');

    // Series-renumber law (owner 2026-11-09): the second of a kind renumbers
    // the whole series — the pre-existing plain 'Shadow' row became
    // 'Shadow 1' (initiative preserved) and the join lands as 'Shadow 2'.
    expect(result.creatures[0]).toEqual({
      name: 'Shadow 2',           // series existed → collision-free numbering
      type: 'npc',               // carrier byte; real type in monsterType (#1014/SP-094)
      monsterType: 'aberration',
      size: 'Medium',           // MN-015
      speed: null,                // movement-budget parity byte (fixture authors no speed)
      initiative: '13',         // 12 + 1, and 13 > 5 so it sorts first
      targetName: null,
      ac: 10,                   // missing armor_class honest fallback (#945)
      resistances: ['Acid', 'Cold'],
      immunities: ['Necrotic', 'Poison'],
      vulnerabilities: ['Radiant'], // CLA-173: vulnerabilities copied at this seam
      concentration: null,
      maxHp: 45,
      currentHp: 45,
      saveBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      monsterIndex: 'shadow',
    });
    expect(result.creatures[1]).toEqual({
      name: 'Shadow 1',          // former plain row, renamed — only `name` changed
      type: 'npc',
      initiative: '5',
    });
    expect(result.round).toBe(2); // the existing board's round survives the join
  });
});
