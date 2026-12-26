// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Contract tests for the Font of Inspiration automation handler.
// Deterministic: handle(action, playerStats, campaignName) is a pure function of
// (action name, charisma bonus, spell slot maxes, runtime state) → popup payload +
// runtime writes + log entry. Runtime state is mocked as a consistent state map (not
// positional return sequences) so tests stay stable as long as handler behaviour holds.
// Note: the handler's `slotStored <= 0` refuse branch (fontOfInspirationHandler.js:114)
// is defensive dead code — findLowestAvailableSpellSlot already guarantees stored > 0
// in the same tick — so no test constructs that impossible state.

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

// Shared assertion for the two validate-first guards (NaN-GATE family): a corrupt
// bucket must produce a loud console.error, the honest refusal popup, ZERO runtime
// writes and zero log rows.
async function expectLoudRefusal(action, playerStats, expectedPopup, expectedErrorArgs) {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const result = await handle(action, playerStats, campaignName, null);
    expect(result).toEqual(expectedPopup);
    expect(consoleErrorSpy).toHaveBeenCalledWith(...expectedErrorArgs);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  } finally {
    consoleErrorSpy.mockRestore();
  }
}

// ── Tests ──────────────────────────────────────────────────────

describe('fontOfInspirationHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // One gate: `biStored >= biMax` refuses with the (max/max) popup and ZERO writes.
  // The cases pin its boundary faces — stored == max, stored > max (the display must
  // cap at biMax, never echo a corrupt stored value), and a missing key (defaults to
  // max via the `biCurrent != null` leg).
  describe('at-maximum gate', () => {
    it.each([
      ['at maximum', 3],
      ['above maximum', 5],
      ['missing from the store', undefined],
    ])('refuses with the maximum popup when uses are %s', async (_label, stored) => {
      mockRuntimeState({ bardicInspirationUses: stored });
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Font of Inspiration',
          description: 'Font of Inspiration: Bardic Inspiration uses are already at maximum (3/3).',
          automation: action.automation,
        },
      });
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  // ── W1(a) minimum-1 floor — CHA≤10 / missing CHA (read-side max) ──
  // Owner ruling SESSION 20 (W1(a)): "uses = max(1, CHA modifier)"; RAW (both
  // rulesets' Bardic Inspiration): "Charisma modifier (minimum of once)".
  // getBardicInspirationMax floors with Math.max(charisma?.bonus || 0, 1); C5
  // floored the data rows, the short-rest re-seed and the reaction read the same
  // way. The cases pin the two distinct read legs of `charisma?.bonus || 0`: a
  // truthy negative bonus, and a missing Charisma entry (falsy → 0, floored to 1).
  describe('W1(a) minimum-1 floor — CHA≤10 / missing CHA', () => {
    it.each([
      ['CHA 8 (bonus -2)', [{ name: 'Charisma', bonus: -2 }]],
      ['Charisma ability missing', []],
    ])('%s: a 0-use bard is BELOW the floored max — the slot SPENDS (regain 0→1)', async (_label, abilities) => {
      mockRuntimeState({ bardicInspirationUses: 0, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), makePlayerStats({ abilities }), campaignName, null);

      // The discriminator vs the un-floored read: `0 >= 0` was TRUE →
      // "already at maximum (0/0)" refusal, ZERO writes. Post-floor the slot
      // spends and the pool regains to the floored 1.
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

    it('at the floored max the regain REFUSES — the gate fires at 1/1', async () => {
      mockRuntimeState({ bardicInspirationUses: 1, spell_slots_level_1: 4 });

      const result = await handle(
        makeAction(),
        makePlayerStats({ abilities: [{ name: 'Charisma', bonus: -2 }] }),
        campaignName,
        null,
      );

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

    it('expends the lowest available slot — skipping empty levels and treating null as full', async () => {
      mockRuntimeState({
        bardicInspirationUses: 1,
        spell_slots_level_1: 0,
        spell_slots_level_2: null,
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1, playerName, 'spell_slots_level_2', 2, campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 2 spell slot. Bardic Inspiration uses: 2/3.'
      );
    });
  });

  describe('successful expenditure', () => {
    it('spends the lowest slot, regains one use for the named player, and logs the ability use', async () => {
      const ps = makePlayerStats({ name: 'Eldara the Wise' });
      mockRuntimeState({ bardicInspirationUses: 2, spell_slots_level_1: 4 });
      const action = makeAction();

      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Font of Inspiration',
          description: 'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 3/3.',
          automation: action.automation,
        },
      });
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1, 'Eldara the Wise', 'spell_slots_level_1', 3, campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2, 'Eldara the Wise', 'bardicInspirationUses', 3, campaignName,
      );
      // Every automation must log to the campaign log when triggered.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'Eldara the Wise',
        abilityName: 'Font of Inspiration',
        description: 'Eldara the Wise used Font of Inspiration: expended a level 1 spell slot to regain 1 Bardic Inspiration use.',
        timestamp: expect.any(Number),
      });
    });

    it('converts string runtime values to numbers', async () => {
      mockRuntimeState({ bardicInspirationUses: '2', spell_slots_level_1: '3' });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1, playerName, 'spell_slots_level_1', 2, campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2, playerName, 'bardicInspirationUses', 3, campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 3/3.'
      );
    });

    it('treats negative stored uses as below maximum — regain lands on 0, unclamped', async () => {
      mockRuntimeState({ bardicInspirationUses: -1, spell_slots_level_1: 4 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        1, playerName, 'spell_slots_level_1', 3, campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenNthCalledWith(
        2, playerName, 'bardicInspirationUses', 0, campaignName,
      );
      expect(result.payload.description).toBe(
        'Font of Inspiration: Expended a level 1 spell slot. Bardic Inspiration uses: 0/3.'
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
  // SAME write batch (slot spend + BI regain commit together). The guard is the
  // FIRST check, so every corrupt face reaches it. Finiteness, not typeof — the
  // finite string faces are covered by 'converts string runtime values to numbers'
  // above; these pin the two non-finite input classes.
  describe('NaN-GATE corrupt stored buckets', () => {
    // biStored leak: a non-numeric bucket coerces to NaN through Number(), and
    // `NaN >= biMax` is FALSE — the at-maximum gate would PASS and the regain
    // write would store NaN+1.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses the regain loudly when bardicInspirationUses is %s', async (_label, uses) => {
      mockRuntimeState({ bardicInspirationUses: uses, spell_slots_level_1: 4 });
      const action = makeAction();

      await expectLoudRefusal(
        action,
        makePlayerStats(),
        {
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Font of Inspiration',
            description: 'Font of Inspiration: stored Bardic Inspiration uses are invalid — nothing was expended.',
            automation: action.automation,
          },
        },
        [
          '[fontOfInspirationHandler] Refusing regain — stored bardicInspirationUses is not a finite number:',
          playerName,
        ],
      );
    });

    // slotStored leak: findLowestAvailableSpellSlot's `stored > 0` select filter
    // BLOCKS a NaN bucket (NaN > 0 is FALSE — it skips or returns null) but PASSES
    // Infinity, and `Infinity <= 0` is also FALSE — so an infinite stored slot
    // would spend Infinity−1. Only the Infinity face leaks here (NaN is filtered
    // upstream).
    it('refuses the slot spend loudly when the stored slot counter is Infinity', async () => {
      mockRuntimeState({ bardicInspirationUses: 0, spell_slots_level_1: Infinity });
      const action = makeAction();

      await expectLoudRefusal(
        action,
        makePlayerStats(),
        {
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Font of Inspiration',
            description: 'Font of Inspiration: No spell slots of level 1 available.',
            automation: action.automation,
          },
        },
        [
          '[fontOfInspirationHandler] Refusing slot spend — stored spell-slot counter is not a finite number:',
          playerName,
          'spell_slots_level_1',
        ],
      );
    });
  });
});