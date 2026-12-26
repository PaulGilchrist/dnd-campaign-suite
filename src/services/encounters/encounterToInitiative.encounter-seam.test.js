// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-08
// Regression: bug-encounter-seam-never-stamped-in-live-play — the chronicle
// (chronicleService STORY_ENCOUNTER_ACTIONS), the narrator (narrationService
// encounterDescriptor) and the Log trophy chrome (LogEncounterEntry) all
// render/speak `encounter|started` rows, but NO live producer ever stamped
// one. Fix direction (owner ruling 2026-12-08): wire the PRODUCERS.
// Laws pinned here:
//   1. The FIRST real foes joining a foe-free board open the seam: an
//      `encounter/started` row with the producer's joined-disclosure shape
//      (encounterName + `N× Name` monsters) rides the board write's
//      { logEntries } companion directly before the joined row — it commits
//      atomically with the board it opens (torn-window law intact).
//   2. A reinforcements join onto a board that already carries a real foe
//      never re-opens the seam (joined row only).
//   3. The foe classifier is the CLEAR BANK'S law: a bare "+NPC" placeholder
//      is a bookkeeping slot, not a foe — a placeholder-only board still
//      opens the seam on the first monster join.
//   4. Callers that pass no join disclosure (3-arg playtest lane) mint zero
//      encounter rows.
//   5. The whole-board replace lane (loadEncounterToInitiative, auto-encounter)
//      carries the producer-supplied seam row FIRST in the companion; the
//      seam row passes through the stampAuditText funnel like every other
//      companion row.
// Harness mirrors the sibling ack-window lane (same mocked boundaries; the
// join lane is the REAL module under test).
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

import { addMonstersToInitiative, loadEncounterToInitiative } from './encounterToInitiative.js';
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

const JOINED = {
  type: 'encounter',
  action: 'joined',
  encounterName: 'Quick spawn',
  monsters: ['1x Goblin'],
};

const boardWriteCall = () =>
  storage.set.mock.calls.find(([key]) => key === 'combatSummary');
const companionEntries = () => boardWriteCall()[3].logEntries;

beforeEach(() => {
  vi.clearAllMocks();
  rollD20.mockReturnValue(10);
  addEntry.mockResolvedValue(undefined);
  stampAuditText.mockImplementation((entry) => entry);
  loadCombatSummary.mockResolvedValue(null);
  storage.set.mockImplementation((key) => Promise.resolve(key === 'combatSummary'));
});

describe('encounter/started seam opener — the join lane', () => {
  it('the first foes onto a foe-free board stamp started (joined shape) BEFORE the joined row, on the same companion', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 1,
      creatures: [{ name: 'Alice', type: 'player', initiative: '15', targetName: null }],
    });

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);

    const entries = companionEntries();
    const started = entries.filter((e) => e.type === 'encounter' && e.action === 'started');
    const joined = entries.filter((e) => e.type === 'encounter' && e.action === 'joined');
    expect(started).toEqual([{
      type: 'encounter', action: 'started', encounterName: 'Quick spawn', monsters: ['1x Goblin'],
    }]);
    expect(joined).toEqual([JOINED]);
    // Seam opens before its disclosure row, and the joined row stays LAST
    // (historical byte contract of the trio's log order).
    expect(entries.indexOf(started[0])).toBeLessThan(entries.indexOf(joined[0]));
    expect(entries.at(-1)).toEqual(JOINED);
    // No per-row POST survives: every companion row pays the stamp funnel.
    expect(addEntry).not.toHaveBeenCalled();
    expect(stampAuditText).toHaveBeenCalledTimes(entries.length);
  });

  it('a reinforcements join onto a board that already carries a real foe stamps joined only — the seam never re-opens', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 2,
      creatures: [
        { name: 'Alice', type: 'player', initiative: '15', targetName: null },
        { name: 'Goblin 1', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 },
      ],
    });

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [{ name: 'Alice' }], CAMPAIGN, JOINED);

    const entries = companionEntries();
    expect(entries.some((e) => e.action === 'started')).toBe(false);
    expect(entries.filter((e) => e.action === 'joined')).toHaveLength(1);
  });

  it('a bare "+NPC" placeholder is not a foe — the first monster join onto a placeholder-only board still opens the seam', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 1,
      creatures: [{ name: 'NPC 1', type: 'npc', ac: 10, maxHp: 10, currentHp: 10 }],
    });

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN, JOINED);

    const entries = companionEntries();
    expect(entries.filter((e) => e.action === 'started')).toHaveLength(1);
  });

  it('a fresh (missing) board opens the seam too — quick-spawn-onto-nothing IS an encounter start', async () => {
    loadCombatSummary.mockResolvedValue(null);

    await addMonstersToInitiative([{ ...GOBLIN, qty: 2 }], [], CAMPAIGN, { ...JOINED, monsters: ['2x Goblin'] });

    const entries = companionEntries();
    expect(entries.filter((e) => e.action === 'started')).toEqual([{
      type: 'encounter', action: 'started', encounterName: 'Quick spawn', monsters: ['2x Goblin'],
    }]);
  });

  it('3-arg callers (no join disclosure — playtest lane) mint ZERO encounter rows', async () => {
    loadCombatSummary.mockResolvedValue(null);

    await addMonstersToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);

    expect(companionEntries().some((e) => e.type === 'encounter')).toBe(false);
  });
});

describe('encounter seam opener — the whole-board replace lane (auto-encounter)', () => {
  it('a producer-supplied seam row rides the ONE board POST FIRST; no seam row ⇒ roll rows only (historical bytes)', async () => {
    const seam = {
      type: 'encounter', action: 'started', encounterName: 'Ambush on the road', monsters: ['2x Goblin'],
    };

    await loadEncounterToInitiative([{ ...GOBLIN, qty: 2 }], [], CAMPAIGN, seam);

    const entries = companionEntries();
    expect(entries[0]).toEqual(seam);
    expect(entries.filter((e) => e.rollType === 'initiative')).toHaveLength(2);
    expect(addEntry).not.toHaveBeenCalled();

    await loadEncounterToInitiative([{ ...GOBLIN, qty: 1 }], [], CAMPAIGN);
    const plain = storage.set.mock.calls.filter(([key]) => key === 'combatSummary').at(-1)[3].logEntries;
    expect(plain.some((e) => e.type === 'encounter')).toBe(false);
  });
});
