// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Nature's Sanctuary handler unit tests (activation handle, move handleMove,
// activateNaturesSanctuary, moveNaturesSanctuary). Fully deterministic: every
// external dependency (runtime store, expiration queue, log, combat context,
// range parsing) is mocked — the shared refusalLog helper runs REAL on top of
// the mocked logService; assertions are exact-key / full-args pins on the
// handler's stable contract.
// Lanes owned elsewhere: refusal-row byte shape (common/refusalLog.test.js),
// resistance notices + cover application
// (buildAttackContext-*/contextBuilder-map.test.js), remove_natures_sanctuary
// expiry effects (clearExpirationEffects.test.js), Sanctuary badge rendering
// (CharSummary-Badges.test.jsx), modal confirm wiring
// (CharActionModals.target-selection-handlers.test.jsx).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

import { handle, handleMove, activateNaturesSanctuary, moveNaturesSanctuary } from './naturesSanctuaryHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Druid',
    level: 14,
    class: {
      name: 'Druid',
      class_levels: [{ level: 14, wild_shape: 4 }],
      major: { type: 'Temperate' },
      ...overrides.class,
    },
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    name: "Nature's Sanctuary",
    description:
      'As a Magic action, expend Wild Shape to cause spectral trees and vines...',
    automation: {
      type: 'nature_sanctuary',
      range: '120_ft',
      cubeSize: 15,
      duration: '1_minute',
      moveRange: 60,
      movesPerDuration: 1,
      resourceCost: 'wild_shape',
      casting_time: '1 action',
      ...overrides.automation,
    },
    ...overrides,
  };
}

function makeMoveAction(overrides = {}) {
  return {
    name: "Nature's Sanctuary (Move)",
    automation: {
      type: 'nature_sanctuary_move',
      moveRange: 60,
      movesPerDuration: 1,
      ...overrides.automation,
    },
    ...overrides,
  };
}

const mockCreatures = [
  { name: 'Druid', type: 'player', currentHp: 50, maxHp: 50 },
  { name: 'Goblin', type: 'monster', currentHp: 7, maxHp: 7 },
  { name: 'Wolf', type: 'monster', currentHp: 11, maxHp: 11 },
  { name: 'Ally', type: 'npc', currentHp: 30, maxHp: 30 },
];

function mockWildShapeAvailable() {
  useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
    if (key === 'wildShapeUses') return 3;
    return null;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  rangeValidation.rangeToFeet.mockReturnValue(120);
  damageUtils.getCombatContext.mockResolvedValue({ creatures: mockCreatures });
});

describe("Nature's Sanctuary Handler", () => {
  describe('handle (activation)', () => {
    it('returns creature-selection modal with all combatants and isMove=false', async () => {
      mockWildShapeAvailable();

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('naturesSanctuaryCreatures');
      expect(result.payload.creatureTargets).toHaveLength(4);
      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Druid', 'Goblin', 'Wolf', 'Ally']);
      expect(result.payload.isMove).toBe(false);
      expect(result.payload.defaultSelected).toBeUndefined();
    });

    it('returns refusal popup with zero spend when no wild shape uses remain', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'wildShapeUses') return 0;
        return null;
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain(
        "No Wild Shape uses remaining",
      );
      // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      // The refusal-row byte shape is pinned generically in
      // common/refusalLog.test.js; pin only THIS path's wiring here.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'natures_sanctuary_refused',
        reason: 'no_wild_shape_uses',
      }));
    });

    // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): a non-numeric
    // wildShapeUses bucket coerces to NaN through Number(), and `NaN <= 0` is
    // FALSE — pre-fix a corrupt bucket sailed the gate, armed the resistance
    // write + expiration clock and opened the modal. The guard refuses with the
    // gate's own popup: loud console.error, ZERO writes, NO refusal-log row (a
    // corrupt store is NOT a uses-exhausted row — contrast the test above, which
    // logs one). Two representative non-finite classes cover the single
    // Number.isFinite branch: a corrupt string (coerces to NaN, like an object
    // bucket or a NaN literal would) and Infinity (a genuine number that is not
    // finite — finiteness, not typeof).
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when wildShapeUses is %s', async (_label, uses) => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'wildShapeUses') return uses;
        return null;
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction();
        const result = await handle(action, makePlayerStats(), campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: "Nature's Sanctuary",
            description: "Nature's Sanctuary: No Wild Shape uses remaining.",
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[naturesSanctuaryHandler] Refusing activation — stored wildShapeUses is not a finite number:',
          'Druid',
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('returns error when sanctuary is already active', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'wildShapeUses') return 3;
        if (key === 'naturesSanctuaryActive') return true;
        return null;
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('already active');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('resolves each Circle of the Land type to its Nature\'s Ward resistance; unmapped land writes none', async () => {
      mockWildShapeAvailable();

      // Disk RAW: 2024 classes.json landMappings {arid: Fire, polar: Cold,
      // temperate: Lightning, tropical: Poison} — every disk land type must
      // resolve to its damage resistance on the runtime key.
      const mappings = [
        ['Temperate', 'Lightning'],
        ['Arid', 'Fire'],
        ['Polar', 'Cold'],
        ['Tropical', 'Poison'],
      ];
      for (const [landType, expectedResistance] of mappings) {
        await handle(
          makeAction(),
          makePlayerStats({ class: { major: { type: landType } } }),
          campaignName,
          null,
        );
        expect(
          useRuntimeState.setRuntimeValue,
        ).toHaveBeenCalledWith(
          'Druid',
          'naturesSanctuaryResistance',
          expectedResistance,
          campaignName,
        );
      }

      // A land type outside the table must NOT write a (null) resistance key.
      useRuntimeState.setRuntimeValue.mockClear();
      await handle(
        makeAction(),
        makePlayerStats({ class: { major: { type: 'Savanna' } } }),
        campaignName,
        null,
      );
      const resistanceWrites = useRuntimeState.setRuntimeValue.mock.calls
        .filter(call => call[1] === 'naturesSanctuaryResistance');
      expect(resistanceWrites).toHaveLength(0);
    });

    it('throws LOUD on a missing/unparseable duration before any state write (no-fallbacks law)', async () => {
      mockWildShapeAvailable();

      for (const duration of [undefined, '', 'whenever', '2 fortnights']) {
        await expect(
          handle(makeAction({ automation: { duration } }), makePlayerStats(), campaignName, null),
        ).rejects.toThrow(/unparseable duration/);
      }

      // Refusal legs leave ZERO state behind: no resistance write, no clock.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    // Owner duration law (2026-11-29) + CLA-235: every authored duration arms
    // a FINITE round count — ≥1 minute converts at 1 round = 6 seconds (the
    // disk '1_minute' from 2024 classes.json Circle of the Land 14, "Lasts 1
    // minute" → 10 rounds + until:'combat' sweep marker; a no-rounds entry
    // WITHOUT the marker is designed-immortal), while a genuinely sub-minute
    // N_rounds passes through with NO sweep marker (until: null). The exact
    // full-object match pins rounds AND the marker verdict together.
    it.each([
      ['the disk "1_minute" duration', '1_minute', 10, 'combat'],
      ['a finite sub-minute N_rounds duration', '3_rounds', 3, null],
    ])('arms %s as the finite clock the duration law dictates', async (_label, duration, rounds, until) => {
      mockWildShapeAvailable();

      await handle(makeAction({ automation: { duration } }), makePlayerStats(), campaignName, null);

      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'Druid',
        targetName: 'Druid',
        effects: [{ type: 'remove_natures_sanctuary' }],
        campaignName,
        rounds,
        until,
      });
    });
  });

  describe('handleMove', () => {
    it('returns modal with creature targets and defaultSelected', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryActive') return true;
        if (key === 'naturesSanctuaryCreatures') return ['Goblin', 'Wolf'];
        return null;
      });

      const result = await handleMove(makeMoveAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('naturesSanctuaryCreatures');
      expect(result.payload.creatureTargets).toHaveLength(4);
      expect(result.payload.defaultSelected).toEqual(['Goblin', 'Wolf']);
      expect(result.payload.isMove).toBe(true);
    });

    it('returns error when sanctuary not active', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryActive') return null;
        return null;
      });

      const result = await handleMove(makeMoveAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('not currently active');
    });

    it('blocks the move modal when the per-duration moves are exhausted (CLA-235)', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryActive') return true;
        if (key === 'naturesSanctuaryMoves') return 1;
        return null;
      });

      const result = await handleMove(makeMoveAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No sanctuary moves remaining (1/1 used');
    });
  });

  describe('activateNaturesSanctuary', () => {
    it('activates sanctuary and stores creature list', async () => {
      mockWildShapeAvailable();

      const result = await activateNaturesSanctuary(makeAction(), makePlayerStats(), campaignName, null, ['Goblin', 'Wolf', 'Ally']);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe("Nature's Sanctuary");
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Druid',
        'wildShapeUses',
        2,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Druid',
        'naturesSanctuaryActive',
        true,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Druid',
        'naturesSanctuaryCreatures',
        ['Goblin', 'Wolf', 'Ally'],
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Druid',
        'naturesSanctuaryRange',
        120,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Druid',
        'naturesSanctuaryMoves',
        0,
        campaignName,
      );
      // The clock is armed by handle() only — activation never re-arms it.
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'Druid',
        abilityName: "Nature's Sanctuary",
        description: expect.stringContaining('Goblin, Wolf, Ally'),
        timestamp: expect.any(Number),
      });
    });

    // FT-046 slice-then-gate (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the spend AND the
    // activation commit gate on a NON-EMPTY target slice. Pre-fix the
    // wildShapeUses−1 spend ran BEFORE the target list was read, so an empty
    // confirm burned a Wild Shape use and activated an empty sanctuary. The
    // honest event record (log row + popup) stays unconditional.
    it('a zero-target confirm spends no use and activates nothing — zero-write census with the honest "none" record', async () => {
      mockWildShapeAvailable();

      const result = await activateNaturesSanctuary(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(result.type).toBe('popup');
      // Zero-write census: no wildShapeUses spend, no activation flag, no
      // creature list, no range, no move-counter reset — the store is untouched.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // The spend lane never even reads the uses bucket (slice-then-gate).
      const usesReads = useRuntimeState.getRuntimeValue.mock.calls.filter(c => c[1] === 'wildShapeUses');
      expect(usesReads).toHaveLength(0);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: expect.stringContaining('covering 0 creature(s): none'),
      }));
      expect(result.payload.description).toContain('0 creature(s) have Half Cover');
    });

    // NaN-GATE family PART 2(3): the modal-confirm WRITE-LANE choke point
    // re-reads the store fresh. A corrupt wildShapeUses bucket would write NaN−1
    // (this write has NO gate of its own — the handle() prescreen above is a
    // different call at a different time). The guard refuses loudly, ZERO
    // writes, NO refusal-log row. Same two representative non-finite classes as
    // the handle() leg: a corrupt string (→ NaN) and Infinity (finite typeof,
    // non-finite value).
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when wildShapeUses is %s on the confirm leg', async (_label, uses) => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'wildShapeUses') return uses;
        return null;
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction();
        const result = await activateNaturesSanctuary(action, makePlayerStats(), campaignName, null, ['Goblin']);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: "Nature's Sanctuary",
            automationType: 'nature_sanctuary',
            description: "Nature's Sanctuary: No Wild Shape uses remaining.",
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[naturesSanctuaryHandler] Refusing activation spend — stored wildShapeUses is not a finite number:',
          'Druid',
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('moveNaturesSanctuary', () => {
    // One row per delta branch: added-only, removed-only, no-change. (A
    // both-directions row is subsumed — each fragment is pinned in isolation
    // here and the handler appends both unconditionally when present.) Each
    // row also pins the NEGATIVE fragments (no phantom Added/Removed copy)
    // and that a successful move never re-enqueues the expiration clock.
    it.each([
      ['added creatures', ['Goblin', 'Wolf'], ['Goblin', 'Wolf', 'Ally', 'Orc'], ['Added: Ally, Orc'], ['Removed:']],
      ['removed creatures', ['Goblin', 'Wolf', 'Ally'], ['Goblin'], ['Removed: Wolf, Ally'], ['Added:']],
      ['no changes', ['Goblin', 'Wolf'], ['Goblin', 'Wolf'], ['No creatures added or removed'], ['Added:', 'Removed:']],
    ])(
      'updates the creature list and logs delta with %s, consuming one move (CLA-235)',
      async (_label, existing, finalTargets, expectedFragments, forbiddenFragments) => {
        useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
          if (key === 'naturesSanctuaryCreatures') return existing;
          if (key === 'naturesSanctuaryMoves') return 0;
          return null;
        });

        const result = await moveNaturesSanctuary(makeMoveAction(), makePlayerStats(), campaignName, finalTargets);

        expect(result.type).toBe('popup');
        expect(result.payload.description).not.toContain('No sanctuary moves remaining');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
          'Druid',
          'naturesSanctuaryCreatures',
          finalTargets,
          campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
          'Druid',
          'naturesSanctuaryMoves',
          1,
          campaignName,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
          type: 'ability_use',
          characterName: 'Druid',
          abilityName: "Nature's Sanctuary (Move)",
          description: expect.stringContaining("moved Nature's Sanctuary up to 60 feet"),
          timestamp: expect.any(Number),
        });
        const logged = logService.addEntry.mock.calls[0][1].description;
        expectedFragments.forEach(fragment => expect(logged).toContain(fragment));
        forbiddenFragments.forEach(fragment => expect(logged).not.toContain(fragment));
        // The move leg never re-enqueues or re-arms the expiration clock.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      },
    );

    // FT-046 slice-then-gate (owner ruling 2026-12-17): the creature-list write
    // AND the move-counter spend gate on a NON-EMPTY slice — pre-fix
    // movesUsed+1 was unguarded on targets, so an empty confirm consumed a
    // move and overwrote the covered list with []. The zero face gets its own
    // honest copy (the delta copy would claim removals that never happened);
    // the ability_use row + popup stay unconditional (#466 honest-event-record).
    it('a zero-target confirm consumes no move, leaves the creature list untouched, and logs the honest no-op', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryCreatures') return ['Goblin', 'Wolf'];
        if (key === 'naturesSanctuaryMoves') return 0;
        return null;
      });

      const result = await moveNaturesSanctuary(makeMoveAction(), makePlayerStats(), campaignName, []);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'No targets selected — the sanctuary did not move and no move was consumed.',
      );
      // Zero-write census: no creature-list overwrite, no move-counter spend.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'Druid',
        abilityName: "Nature's Sanctuary (Move)",
        description: "Druid tried to move Nature's Sanctuary with no targets selected — nothing moved and no move was consumed.",
        timestamp: expect.any(Number),
      }));
    });

    it('blocks the second move after the per-duration move is spent and logs the block (CLA-235)', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryMoves') return 1;
        if (key === 'naturesSanctuaryCreatures') return ['Goblin'];
        return null;
      });

      const result = await moveNaturesSanctuary(makeMoveAction(), makePlayerStats(), campaignName, ['Goblin', 'Wolf']);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No sanctuary moves remaining (1/1 used');
      // Creature list must NOT be updated when blocked
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'Druid',
        'naturesSanctuaryCreatures',
        ['Goblin', 'Wolf'],
        campaignName,
      );
      // The block is logged
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'Druid',
        description: expect.stringContaining('no moves remaining'),
      }));
    });

    it('uses the custom move range from the automation config, not a hardcoded 60', async () => {
      const action = makeMoveAction({
        automation: { moveRange: 30 },
      });

      useRuntimeState.getRuntimeValue.mockImplementation((player, key) => {
        if (key === 'naturesSanctuaryCreatures') return ['Goblin'];
        return null;
      });

      const result = await moveNaturesSanctuary(action, makePlayerStats(), campaignName, ['Goblin']);

      expect(result.payload.description).toContain('30 feet');
      expect(logService.addEntry.mock.calls[0][1].description).toContain('up to 30 feet');
    });
  });
});