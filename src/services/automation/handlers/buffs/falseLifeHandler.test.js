// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic contract tests for the pure falseLifeHandler: dice, log, and
// temp-HP side effects are mocked, so the suite pins slot/expression selection,
// the validate-first refusals (no-fallback law), temp-HP application, the
// dedicated temp_hp log class, and popup payloads without touching app moving
// parts. falseLifeService.test.js owns the service lane (envelope + passthrough);
// this file owns handler-side behavior only.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The #1099 edition-lane pins lock the composed lane against the REAL disk rows
// (imported, not hand-copied — zero drift): both editions ship complete
// heal_at_slot_level ladders (5e '1d4 + 4' base +5/slot; 2024 '2d4 + 4' base
// +5/slot — book-true).
import spells5e from '../../../../../public/data/spells.json';
import spells2024 from '../../../../../public/data/2024/spells.json';

vi.mock('../../../dice/diceRoller.js', () => ({ rollExpression: vi.fn() }));
vi.mock('../../../ui/logService.js', () => ({ addEntry: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./tempHpService.js', () => ({ setTempHp: vi.fn() }));

import { handle } from './falseLifeHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as logService from '../../../ui/logService.js';
import * as tempHpService from './tempHpService.js';

const CAMPAIGN_NAME = 'test-campaign';

const falseLife5e = spells5e.find((s) => s.name === 'False Life');
const falseLife2024 = spells2024.find((s) => s.name === 'False Life');

function makePlayerStats(overrides = {}) {
  return { name: 'TestHero', ...overrides };
}

function makeAction(overrides = {}) {
  return {
    name: 'False Life',
    automation: { tempHpExpression: '2d4+4', ...overrides.automation },
    // The default fixture authors False Life's disk-true level 1 (both editions'
    // index "false-life") so the neutral row honestly passes the handler's slot
    // guard; tests that pin the slot chain override `spell` wholesale.
    spell: { level: 1 },
    ...overrides,
  };
}

function successRoll(total, formula) {
  return { total, rolls: [], modifier: 0, formula };
}

// The exact envelope falseLifeService stamps — automation carries ONLY the
// routing type (the retired hardcoded tempHpExpression synthesis, a 2024 value
// fabricated for BOTH editions, is removed; the handler resolves temp HP from
// the disk ladder or an authored face).
const serviceEnvelope = (spell, spellSlotLevel) => ({
  name: 'False Life',
  automation: { type: 'false_life' },
  spell,
  spellSlotLevel,
});

// Shared assertions for the validate-first refusals: null result, one loud
// console.error naming the defect, and zero writes (no roll, no temp HP, no log).
function expectLoudRefusal(result, errSpy, messageFragment) {
  expect(result).toBeNull();
  expect(errSpy).toHaveBeenCalledTimes(1);
  expect(errSpy.mock.calls[0][0]).toContain('falseLifeHandler');
  expect(errSpy.mock.calls[0][0]).toContain(messageFragment);
  expect(diceRoller.rollExpression).not.toHaveBeenCalled();
  expect(tempHpService.setTempHp).not.toHaveBeenCalled();
  expect(logService.addEntry).not.toHaveBeenCalled();
}

describe('falseLifeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue(successRoll(8, '2d4+4'));
  });

  describe('slot + expression selection', () => {
    it.each([
      ['spell.level selects the slot when spellSlotLevel is absent',
        { spell: { level: 3, heal_at_slot_level: { 3: '5d6+5' } } }, '5d6+5'],
      ['spellSlotLevel wins over spell.level',
        { spell: { level: 2, heal_at_slot_level: { 2: '3d6+3', 3: '5d6+5' } }, spellSlotLevel: 3 }, '5d6+5'],
      ['the ladder has no entry for the paid slot → automation.tempHpExpression rolls',
        { spell: { heal_at_slot_level: { 2: '4d6+4' } }, spellSlotLevel: 1, automation: { tempHpExpression: '2d8+3' } }, '2d8+3'],
      ['a null spell is tolerated — the automation face rolls',
        { spell: null, spellSlotLevel: 1 }, '2d4+4'],
    ])('%s', async (_label, overrides, expected) => {
      await handle(makeAction(overrides), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith(expected);
    });
  });

  // No-fallback law (Class A #1077 slot family, #1088-S4 expression face, #1099
  // edition lane): the retired `|| 1` slot tail and `|| '2d4+4'` expression tail
  // FABRICATED values onto corrupt cast rows — a fabricated 2024 value would even
  // roll on the 5e lane whose book-true base is 1d4 + 4. The handler validates
  // FIRST: loud console.error naming the defect + honest null refusal, zero
  // writes, no roll, no popup.
  describe('validate-first refusals', () => {
    it('refuses a slotless row (no spellSlotLevel, no spell.level)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction({ spell: {} }), makePlayerStats(), CAMPAIGN_NAME, null);

        expectLoudRefusal(result, errSpy, 'no slot level resolves');
      } finally {
        errSpy.mockRestore();
      }
    });

    const trimmedOfSlot = (row, slot) => {
      const ladder = { ...row.heal_at_slot_level };
      delete ladder[String(slot)];
      return { ...row, heal_at_slot_level: ladder };
    };

    it.each([
      ['5e disk ladder trimmed of the paid slot', trimmedOfSlot(falseLife5e, 3)],
      ['2024 disk ladder trimmed of the paid slot', trimmedOfSlot(falseLife2024, 3)],
      ['ladder-free row (the retired synthesis lane)', { level: 1 }],
    ])('refuses a row with no temp-HP expression (%s) — never a fabricated value', async (_label, spell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(serviceEnvelope(spell, 3), makePlayerStats(), CAMPAIGN_NAME, null);

        expectLoudRefusal(result, errSpy, 'no temp-HP expression resolves');
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('edition-lane pins (real disk rows)', () => {
    // A healthy cast rolls its EDITION ladder byte-for-byte (spaces and all) —
    // the retired service synthesis can no longer leak a wrong-edition value.
    it.each([
      ['5e', falseLife5e, '1d4 + 4'],
      ['2024', falseLife2024, '2d4 + 4'],
    ])('%s healthy cast: the disk ladder wins byte-for-byte', async (_label, row, expected) => {
      const result = await handle(serviceEnvelope(row, 1), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith(expected);
      expect(result.payload.description).toContain(`(rolled ${expected})`);
    });
  });

  describe('temp HP application, logging, and payload', () => {
    it('applies the rolled total as temp HP and logs the dedicated temp_hp row class', async () => {
      const ps = makePlayerStats({ name: 'Gandalf' });
      diceRoller.rollExpression.mockReturnValue(successRoll(12, '3d4+3'));

      await handle(makeAction({ automation: { tempHpExpression: '3d4+3' } }), ps, CAMPAIGN_NAME, null);

      expect(tempHpService.setTempHp).toHaveBeenCalledWith('Gandalf', 12, CAMPAIGN_NAME);
      // Owner ruling 2026-12-20 W-LOGFAMILY: the temp-HP grant rides the
      // dedicated temp_hp row class — NOT the heal hp_change family — with the
      // family's canonical stamps (targetName/amount/sourceName/description).
      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({
          type: 'temp_hp',
          targetName: 'Gandalf',
          amount: 12,
          sourceName: 'False Life',
          description: 'Gandalf gains 12 temporary hit points from False Life (rolled 3d4+3).',
        }),
      );
    });

    it('still succeeds (popup + temp HP) when the log write rejects', async () => {
      logService.addEntry.mockRejectedValue(new Error('disk write failed'));

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('Gained 8 temporary hit points');
      // No fabricated automationType when the row carries no automation.type.
      expect(result.payload.automationType).toBeUndefined();
      expect(tempHpService.setTempHp).toHaveBeenCalledWith('TestHero', 8, CAMPAIGN_NAME);
    });

    it('returns the success popup with the full payload structure', async () => {
      diceRoller.rollExpression.mockReturnValue(successRoll(11, '2d4+4'));
      const action = makeAction({ automation: { type: 'false_life', tempHpExpression: '2d4+4' } });
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.type).toBe('popup');
      expect(result.payload).toEqual({
        type: 'automation_info',
        name: 'False Life',
        automationType: 'false_life',
        description: 'False Life: Gained 11 temporary hit points (rolled 2d4+4).',
        automation: { type: 'false_life', tempHpExpression: '2d4+4' },
      });
    });
  });

  describe('roll failure', () => {
    it('returns an info popup, applies no temp HP, and logs nothing when the roll fails', async () => {
      diceRoller.rollExpression.mockReturnValue(null);
      const result = await handle(
        makeAction({ automation: { tempHpExpression: 'invalid' } }),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('False Life');
      expect(result.payload.description).toBe('False Life: Could not roll temp HP (invalid).');
      expect(result.payload.automation).toEqual({ tempHpExpression: 'invalid' });
      expect(tempHpService.setTempHp).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });
});