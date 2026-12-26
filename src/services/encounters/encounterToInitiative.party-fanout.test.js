// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// PC-party fan-out disclosure (party-alive model): joining an encounter seeds
// EVERY saved PC onto the initiative board as type:player combatants — the
// board silently growing confused GMs, so addMonstersToInitiative ships
// exactly ONE `automation` row per join — "Party joined initiative (N
// members)" — where N counts the PC combatants on the board being committed
// that match saved characters (no saved party, or none present on the board
// ⇒ no row). The row rides the board POST's { logEntries } companion
// (torn-window law, bug-quick-spawn-preack-tear-board-commits-with-zero-log-
// rows): a board write the server never accepted lands neither board nor rows.
// Disclosure parity (backlog 2026-12-08 run CD): the whole-board REPLACE lane
// (loadEncounterToInitiative — auto-encounter accept / saved-encounter load)
// seeds the same full party, so EVERY accepted replace re-mints the same row
// through the SAME builder — a replace is a new combat per commit, unlike the
// join lane's foe-gated single seam-open.
// Scope: ONLY the party-row laws. The refused-write false-throw is owned by
// join-race.test.js (both lanes, with no-retry / no-publish / zero-committed-
// rows teeth), the trio order + stamp-census by encounter-seam /
// joined-row-ack-window, and join mechanics by encounterToInitiative.test.js.
// Mock setup mirrors sibling encounterToInitiative.join-write-failure.test.js.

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
import { loadCombatSummary } from './combatData.js';

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  loadCombatSummary.mockResolvedValue(null);
  storage.set.mockResolvedValue(true); // default: server acks the board write
});

const party = () => [{ name: 'Thorin' }, { name: 'Elara' }];

// Board as the campaign-select seed / Initiative mount merge leaves it:
// every saved PC present as a type:player combatant.
const partyBoard = () => ({
  round: 1,
  creatures: [
    { name: 'Thorin', type: 'player', initiative: '' },
    { name: 'Elara', type: 'player', initiative: '' },
  ],
});

// Rows ride the board POST's companion (see header): read the last committed
// write's rows, never a separate per-row POST lane.
const lastJoinRows = () =>
  storage.set.mock.calls
    .filter(([key]) => key === 'combatSummary')
    .at(-1)?.[3]?.logEntries || [];

const fanOutRows = () => lastJoinRows().filter((e) => e.type === 'automation');

describe('addMonstersToInitiative — PC-party fan-out disclosure row', () => {
  it('writes exactly ONE automation row per join, of the form "Party joined initiative (N members)"', async () => {
    loadCombatSummary.mockResolvedValue(partyBoard());

    await addMonstersToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 13 }], party(), 'TestCampaign');

    const rows = fanOutRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      automationType: 'party_joined_initiative',
      characterName: 'Party',
      description: 'Party joined initiative (2 members) — the saved PC party is seeded onto the tracker with the encounter.',
    });
    expect(rows[0].timestamp).toEqual(expect.any(Number));
    // One roll row per monster + ONE fan-out row — both inside the ONE
    // companion, and the join mints no extra rows.
    expect(lastJoinRows()).toHaveLength(2);
  });

  it('N counts only PC combatants matching saved characters — monsters and ghost party rows never inflate it', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 2,
      creatures: [
        { name: 'Thorin', type: 'player', initiative: '18' },
        { name: 'Elara', type: 'player', initiative: '11' },
        { name: 'DeletedChar', type: 'player', initiative: '9' }, // no character file
        { name: 'Goblin', type: 'npc', initiative: '12' },
      ],
    });

    await addMonstersToInitiative(
      // 2 goblins joining → 2 new npc rows, but N stays the 2 matched PCs.
      [{ name: 'Goblin', qty: 2, armor_class: 13 }], party(), 'TestCampaign');

    const rows = fanOutRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].description).toContain('Party joined initiative (2 members)');
  });

  it.each([
    ['no saved characters', []],
    ['saved characters but none seeded onto the board', party()],
  ])('zero-member suppression: %s → NO fan-out row (roll row unchanged)', async (_label, characters) => {
    loadCombatSummary.mockResolvedValue({ round: 1, creatures: [] });

    await addMonstersToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 13 }], characters, 'TestCampaign');

    expect(fanOutRows()).toHaveLength(0);
    expect(lastJoinRows()).toHaveLength(1); // just the initiative roll row
  });
});

// ── Disclosure parity (backlog 2026-12-08 run CD): the whole-board replace ──
describe('loadEncounterToInitiative — replace-lane party disclosure (accept parity)', () => {
  // The started opener autoEncounterService passes on Accept.
  const SEAM = {
    type: 'encounter', action: 'started', encounterName: 'Ambush on the road',
    monsters: ['2x Goblin'],
  };

  it('an accept-shaped replace mints exactly ONE party row through the SAME builder as the join lane — full shape parity', async () => {
    await loadEncounterToInitiative(
      [{ name: 'Goblin', qty: 2, armor_class: 15 }], party(), 'TestCampaign', SEAM);

    const rows = fanOutRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      automationType: 'party_joined_initiative',
      characterName: 'Party',
      description: 'Party joined initiative (2 members) — the saved PC party is seeded onto the tracker with the encounter.',
    });
    expect(rows[0].timestamp).toEqual(expect.any(Number));
  });

  it('a second accept onto a foe-bearing board re-mints its own party row — mirroring its second started row (replace = new combat)', async () => {
    await loadEncounterToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 15 }], party(), 'TestCampaign', SEAM);
    await loadEncounterToInitiative(
      [{ name: 'Ogre', qty: 1, armor_class: 11 }], party(), 'TestCampaign',
      { ...SEAM, encounterName: 'Ambush on the road', monsters: ['1x Ogre'] });

    const writes = storage.set.mock.calls.filter(([key]) => key === 'combatSummary');
    expect(writes).toHaveLength(2);
    for (const write of writes) {
      const rows = write[3].logEntries;
      expect(rows.filter((e) => e.action === 'started')).toHaveLength(1);
      expect(rows.filter((e) => e.type === 'automation')).toHaveLength(1);
    }
  });

  it('zero-member suppression: replace with no saved party → no party row (roll + started rows unchanged)', async () => {
    await loadEncounterToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 15 }], [], 'TestCampaign', SEAM);

    expect(fanOutRows()).toHaveLength(0);
    const rows = lastJoinRows();
    expect(rows).toHaveLength(2); // started opener + one roll row
  });
});