// @maintained-by-ai 2026-10-15
// Contract tests for the Font of Inspiration automation handler.
// Deterministic: handle(action, playerStats, campaignName) is a pure function of
// (action name, charisma bonus, spell slot maxes, runtime state) → popup payload +
// runtime writes + log entry. Runtime state is mocked as a consistent state map (not
// positional return sequences) so tests stay stable as long as handler behaviour holds.
// Note: the handler's "No spell slots of level N available" branch is defensive dead
// code (findLowestAvailableSpellSlot already guarantees stored > 0 in the same tick),
// so no test constructs that impossible state.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './fontOfInspirationHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const playerName = 'TestBard';

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 5,
    abilities: [
      { name: 'Charisma', bonus: 3 },
    ],
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 2,
      spell_slots_level_4: 1,
    },
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    automation: {
      type: 'font_of_inspiration',
      ...overrides.automation,
    },
    ...('name' in overrides ? { name: overrides.name } : {}),
  };
}

// Consistent runtime state shared by both reads and writes of a test.
// Keys are runtime store keys (the handler only ever reads one character per call).
function mockRuntimeState(state = {}) {
  useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => state[key]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('fontOfInspirationHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('bardic inspiration at maximum', () => {
    it('returns info popup and writes nothing when uses are at maximum', async () => {
      mockRuntimeState({ bardicInspirationUses: 3 });
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Font of Inspiration');
      expect(result.payload.description).toBe(
        'Font of Inspiration: Bardic Inspiration uses are already at maximum (3/3).'
      );
      expect(result.payload.automation).toEqual(action.automation);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('caps the popup display at max when stored uses exceed max', async () => {
      mockRuntimeState({ bardicInspirationUses: 5 });
      const ps = makePlayerStats({ abilities: [{ name: 'Charisma', bonus: 2 }] });

      const result = await handle(makeAction(), ps, campaignName, null);

      expect(result.payload.description).toBe(
        'Font of Inspiration: Bardic Inspiration uses are already at maximum (2/2).'
      );
    });

    it('treats null or undefined stored uses as maximum', async () => {
      for (const stored of [null, undefined]) {
        mockRuntimeState({ bardicInspirationUses: stored });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toBe(
          'Font of Inspiration: Bardic Inspiration uses are already at maximum (3/3).'
        );
      }
    });
  });

  // ── W1(a) minimum-1 floor — CHA≤10 / missing CHA (read-side max) ──
  // Owner ruling SESSION 20 (W1(a)): "uses = max(1, CHA modifier)"; RAW (both
  // rulesets' Bardic Inspiration): "Charisma modifier (minimum of once)".
  // getBardicInspirationMax was the un-floored `charisma?.bonus || 0` read —
  // a CHA≤10 bard (or a missing CHA entry) saw "already at maximum (0/0)" and
  // could NEVER spend a Font of Inspiration slot: fail-closed (honest
  // direction), but not RAW's "minimum of once". C5 floored the DATA rows
  // (uses_expression "CHA modifier_min_1" — bardicInspirationHandler.test.js
  // census) and the short-rest re-seed (restRules-shortRest.js
  // addFontOfInspirationUpdates); B3-2 floored the reaction read
  // (reactionDebuffHandler resolveUsesBudget); this lane owns the FoI
  // spend-gate read — same Math.max(bonus || 0, 1) shape as the sibling
  // maxGD/maxWP seed floors in trackedResources.js.
  describe('W1(a) minimum-1 floor — CHA≤10 / missing CHA', () => {
    it.each([
      ['CHA 10 (bonus 0)', [{ name: 'Charisma', bonus: 0 }]],
      ['CHA 8 (bonus -2)', [{ name: 'Charisma', bonus: -2 }]],
      ['Charisma ability missing', []],
      ['abilities undefined', undefined],
    ])('%s: a 0-use bard is BELOW the floored max — the slot SPENDS (regain 0→1)', async (_label, abilities) => {
      mockRuntimeState({ bardicInspirationUses: 0, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), makePlayerStats({ abilities }), campaignName, null);

      // The discriminator vs the un-floored read: `0 >= 0` was TRUE →
      // "already at maximum (0/0)" refusal, ZERO writes (the old
      // 'defaults max to 0 when Charisma ability is missing or undefined'
      // pin). Post-floor the slot spends and the pool regains to the floored 1.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1, playerName, 'spell_slots_level_1', 3, campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2, playerName, 'bardicInspirationUses', 1, campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 1/1.'
      );
    });

    it.each([
      ['CHA 10 (bonus 0)', [{ name: 'Charisma', bonus: 0 }]],
      ['CHA 8 (bonus -2)', [{ name: 'Charisma', bonus: -2 }]],
    ])('%s: at the floored max the regain REFUSES — the gate fires at 1/1 where the raw 0 max called EVERY state "maximum"', async (_label, abilities) => {
      mockRuntimeState({ bardicInspirationUses: 1, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), makePlayerStats({ abilities }), campaignName, null);

      expect(result.payload.description).toBe(
        'Font of Inspiration: Bardic Inspiration uses are already at maximum (1/1).'
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('spell slot selection', () => {
    it('returns info popup and writes nothing when every spell slot is expended', async () => {
      mockRuntimeState({
        bardicInspirationUses: 2,
        spell_slots_level_1: 0,
        spell_slots_level_2: 0,
        spell_slots_level_3: 0,
        spell_slots_level_4: 0,
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Font of Inspiration: No spell slots available to expend.'
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('expends the lowest available spell slot level, skipping empty lower levels', async () => {
      mockRuntimeState({
        bardicInspirationUses: 2,
        spell_slots_level_1: 0,
        spell_slots_level_2: 0,
        spell_slots_level_3: 2,
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        playerName,
        'spell_slots_level_3',
        1,
        campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 3 spell slot. Bardic Inspiration uses: 3/3.'
      );
    });

    it('treats null stored slots as full and skips empty lower levels', async () => {
      mockRuntimeState({
        bardicInspirationUses: 1,
        spell_slots_level_1: 0,
        spell_slots_level_2: null,
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        playerName,
        'spell_slots_level_2',
        2,
        campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 2 spell slot. Bardic Inspiration uses: 2/3.'
      );
    });
  });

  describe('successful font of inspiration', () => {
    it('decrements the spell slot and increments bardic inspiration uses for the given player', async () => {
      const ps = makePlayerStats({ name: 'Eldara the Wise' });
      mockRuntimeState({ bardicInspirationUses: 2, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        'Eldara the Wise',
        'spell_slots_level_1',
        3,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2,
        'Eldara the Wise',
        'bardicInspirationUses',
        3,
        campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 3/3.'
      );
      expect(result.payload.automation).toEqual(makeAction().automation);
    });

    it('logs the ability use with correct data', async () => {
      mockRuntimeState({ bardicInspirationUses: 2, spell_slots_level_1: 4 });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Font of Inspiration',
        description: 'TestBard used Font of Inspiration: expended a level 1 spell slot to regain 1 Bardic Inspiration use.',
        timestamp: expect.any(Number),
      });
    });

    it('converts string runtime values to numbers', async () => {
      mockRuntimeState({ bardicInspirationUses: '2', spell_slots_level_1: '3' });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        playerName,
        'spell_slots_level_1',
        2,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2,
        playerName,
        'bardicInspirationUses',
        3,
        campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 3/3.'
      );
    });

    it('treats negative stored bardic inspiration uses as below maximum', async () => {
      mockRuntimeState({ bardicInspirationUses: -1, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2,
        playerName,
        'bardicInspirationUses',
        0,
        campaignName,
      );
    });
  });

  describe('feature name', () => {
    it('defaults the feature name when action.name is missing or empty', async () => {
      for (const overrides of [{}, { name: '' }]) {
        mockRuntimeState({ bardicInspirationUses: 3 });

        const result = await handle(makeAction(overrides), makePlayerStats(), campaignName, null);

        expect(result.payload.name).toBe('Font of Inspiration');
      }
    });

    it('uses the custom name in popup, description, and log entry', async () => {
      mockRuntimeState({ bardicInspirationUses: 2, spell_slots_level_1: 4 });
      const action = makeAction({ name: 'Inspiration Surge' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.name).toBe('Inspiration Surge');
      expect(result.payload.description).toBe(
        'Inspiration Surge: Expended a level 1 spell slot. Bardic Inspiration uses: 3/3.'
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Inspiration Surge',
        description: 'TestBard used Inspiration Surge: expended a level 1 spell slot to regain 1 Bardic Inspiration use.',
        timestamp: expect.any(Number),
      });
    });
  });

  // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): two coupled leaks in the
  // SAME :73-74 write batch (slot spend + BI regain commit together). Finite
  // faces are already covered by 'converts string runtime values to numbers'
  // above — the guard checks finiteness, not typeof.
  describe('NaN-GATE corrupt stored buckets', () => {
    // biStored leak: a non-numeric bardicInspirationUses coerces to NaN, and
    // `NaN >= biMax` is FALSE — the at-maximum gate would PASS and the regain
    // write would store NaN+1. The guard is the FIRST check, so every corrupt
    // face reaches it. Loud console.error, ZERO writes, no log rows.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an object', {}],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('refuses the regain loudly when bardicInspirationUses is %s', async (_label, uses) => {
      mockRuntimeState({ bardicInspirationUses: uses, spell_slots_level_1: 4 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction();
        const result = await handle(action, makePlayerStats(), campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Font of Inspiration',
            description: 'Font of Inspiration: stored Bardic Inspiration uses are invalid — nothing was expended.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[fontOfInspirationHandler] Refusing regain — stored bardicInspirationUses is not a finite number:',
          playerName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // slotStored leak: findLowestAvailableSpellSlot's `stored > 0` select filter
    // BLOCKS a NaN bucket (NaN > 0 is FALSE — it skips to a lower level or
    // returns null) but PASSES Infinity, and `Infinity <= 0` is also FALSE — so
    // an infinite stored slot would spend Infinity−1. Only the Infinity face
    // leaks here (NaN is filtered upstream). Loud console.error, ZERO writes.
    it('refuses the slot spend loudly when the stored slot counter is Infinity', async () => {
      mockRuntimeState({ bardicInspirationUses: 0, spell_slots_level_1: Infinity });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction();
        const result = await handle(action, makePlayerStats(), campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Font of Inspiration',
            description: 'Font of Inspiration: No spell slots of level 1 available.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[fontOfInspirationHandler] Refusing slot spend — stored spell-slot counter is not a finite number:',
          playerName,
          'spell_slots_level_1',
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });
});
