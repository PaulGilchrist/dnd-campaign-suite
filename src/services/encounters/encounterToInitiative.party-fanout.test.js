// @maintained-by-ai 2026-12-09
// Improvement 2026-11-03 CL: EB join PC-party fan-out is undocumented UI-wise.
// Joining a monster via the Encounter Builder seeds ALL saved PCs onto the
// initiative board (type:player entries, party-alive model) with no log row.
// Fix: addMonstersToInitiative ships exactly ONE `automation` row per join —
// "Party joined initiative (N members)" — where N counts the PC combatants on
// the board being committed that match saved characters. No saved party (or
// none present on the board) → no row. The row rides the board POST's
// { logEntries } companion (torn-window law, bug-quick-spawn-preack-tear-
// board-commits-with-zero-log-rows): a board write the server never accepted
// lands neither board nor rows. Mock setup mirrors sibling
// encounterToInitiative.join-write-failure.test.js.
// Disclosure parity (backlog 2026-12-08 run CD): the whole-board REPLACE lane
// (loadEncounterToInitiative — auto-encounter accept / saved-encounter load)
// seeds the same full party onto the tracker, so it mints the same row via the
// same builder — one per committed replace, mirroring its started row.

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

// Rows ride the board POST's companion (see header): read the last join's
// committed rows, never a separate per-row POST lane.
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
    // Existing join noise preserved: one roll row per monster + ONE fan-out
    // row — both inside the ONE companion, no separate per-row POSTs.
    expect(lastJoinRows()).toHaveLength(2); // roll row + fan-out row
    expect(addEntry).not.toHaveBeenCalled();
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

  it('writes ONE row per join even when the party was already on the board (repeat join)', async () => {
    loadCombatSummary.mockResolvedValue(partyBoard());

    await addMonstersToInitiative(
      [{ name: 'Ogre', qty: 1, armor_class: 11 }], party(), 'TestCampaign');
    expect(fanOutRows()).toHaveLength(1);

    storage.set.mockClear();
    await addMonstersToInitiative(
      [{ name: 'Ogre', qty: 1, armor_class: 11 }], party(), 'TestCampaign');
    expect(fanOutRows()).toHaveLength(1);
  });

  it('zero-member suppression: no saved characters → NO fan-out row (roll rows unchanged)', async () => {
    loadCombatSummary.mockResolvedValue({ round: 1, creatures: [] });

    await addMonstersToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 13 }], [], 'TestCampaign');

    expect(fanOutRows()).toHaveLength(0);
    expect(lastJoinRows()).toHaveLength(1); // just the initiative roll row
  });

  it('zero-member suppression: saved characters but none seeded onto the board → NO fan-out row', async () => {
    loadCombatSummary.mockResolvedValue({ round: 1, creatures: [] });

    await addMonstersToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 13 }], party(), 'TestCampaign');

    expect(fanOutRows()).toHaveLength(0);
    expect(lastJoinRows()).toHaveLength(1); // just the initiative roll row
  });

  it('failed board write throws — the trio rode the never-accepted POST, zero phantom log rows', async () => {
    loadCombatSummary.mockResolvedValue(partyBoard());
    storage.set.mockResolvedValue({ ok: false, status: 0 });

    await expect(
      addMonstersToInitiative(
        [{ name: 'Goblin', qty: 1, armor_class: 13 }], party(), 'TestCampaign')
    ).rejects.toThrow('combatSummary board write failed');

    // No separate per-row POST exists to land on its own; the rows rode the
    // single request the server never accepted.
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// ── Disclosure parity (backlog 2026-12-08 run CD): the whole-board replace ──
// The auto-encounter accept (and saved-encounter load) replaces the board and
// seeds the same saved PC party a join does, so loadEncounterToInitiative must
// mint the SAME party row through the SAME builder, riding the replace's own
// companion. The replace is a NEW combat per commit — unlike the join lane's
// foe-gated single seam-open, every accepted replace re-mints its party row,
// mirroring its started row.
describe('loadEncounterToInitiative — replace-lane party disclosure (accept parity)', () => {
  // The started opener autoEncounterService passes on Accept.
  const SEAM = {
    type: 'encounter', action: 'started', encounterName: 'Ambush on the road',
    monsters: ['2x Goblin'],
  };

  it('an accept-shaped replace mints exactly ONE party row via the join-lane builder, alongside the existing rows', async () => {
    await loadEncounterToInitiative(
      [{ name: 'Goblin', qty: 2, armor_class: 15 }], party(), 'TestCampaign', SEAM);

    const rows = lastJoinRows();
    const partyRows = rows.filter((e) => e.type === 'automation');
    expect(partyRows).toHaveLength(1);
    expect(partyRows[0]).toMatchObject({
      type: 'automation',
      automationType: 'party_joined_initiative',
      characterName: 'Party',
      description: 'Party joined initiative (2 members) — the saved PC party is seeded onto the tracker with the encounter.',
    });
    expect(partyRows[0].timestamp).toEqual(expect.any(Number));
    // Existing accept law preserved: the started opener still rides FIRST and
    // one roll row per NPC still commits inside the SAME single POST.
    expect(rows[0]).toEqual(expect.objectContaining({
      type: 'encounter', action: 'started', encounterName: 'Ambush on the road',
    }));
    expect(rows.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(addEntry).not.toHaveBeenCalled();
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

  it('a replace the server refused (transport failure) throws — the party row rode the never-accepted POST', async () => {
    storage.set.mockResolvedValue({ ok: false, status: 0 });

    await expect(loadEncounterToInitiative(
      [{ name: 'Goblin', qty: 1, armor_class: 15 }], party(), 'TestCampaign', SEAM,
    )).rejects.toThrow('combatSummary board write failed');

    expect(addEntry).not.toHaveBeenCalled();
  });
});
