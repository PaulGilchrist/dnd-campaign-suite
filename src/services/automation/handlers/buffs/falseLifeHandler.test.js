// @maintained-by-ai 2026-10-15
// Deterministic contract tests for the pure falseLifeHandler: all side-effecting
// dependencies (dice roller, log service, temp-HP service) are mocked, so this
// suite pins expression-selection, temp HP application, logging, and popup
// payloads without touching app moving parts.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Class A #1099 edition-lane pins lock the composed lane against the REAL disk
// rows (imported, not hand-copied — zero drift): both editions ship complete
// heal_at_slot_level ladders (verified read-only 2026-12-22).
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

function makePlayerStats(overrides = {}) {
  return { name: 'TestHero', ...overrides };
}

function makeAction(overrides = {}) {
  return {
    name: 'False Life',
    automation: { tempHpExpression: '2d4+4', ...overrides.automation },
    // Class A #1077: the default fixture authors False Life's disk-true level 1
    // (public/data/spells.json + 2024/spells.json index "false-life") — the
    // handler's slot guard refuses a slotless row (no fabrication tail anymore),
    // so the neutral fixture must be honest. Slotless refusal is pinned
    // separately. Tests that pin the spellSlotLevel-vs-spell.level chain
    // override `spell` wholesale (the spread replaces the whole key).
    spell: { level: 1 },
    ...overrides,
  };
}

function successRoll(total, formula) {
  return { total, rolls: [], modifier: 0, formula };
}

describe('falseLifeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue(successRoll(8, '2d4+4'));
  });

  describe('temp HP expression selection', () => {
    // Class A #1088-S4 (B5-13 no-fallback law — expression face): the retired
    // `|| '2d4+4'` tail FABRICATED a temp-HP value onto a corrupt row — one
    // whose automation block carried no tempHpExpression AND whose spell carried
    // no heal_at_slot_level row for the paid slot. handle() now validates FIRST:
    // such a row is CORRUPT → loud console.error + null refusal (console-only per
    // the B3-1/A5 family shape), zero writes, no popup, no roll. The honest paid
    // slot rides alongside (the service lane always stamps spellSlotLevel) — the
    // defect under test is the missing expression, not a fabricated slot.
    it.each([undefined, null, {}])(
      'refuses a corrupt row with no temp-HP expression when automation is %s: null, loud, no roll, no temp HP, no log',
      async (automation) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const result = await handle({ name: 'False Life', automation, spellSlotLevel: 1 }, makePlayerStats(), CAMPAIGN_NAME, null);

          expect(result).toBeNull();
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('falseLifeHandler');
          expect(errSpy.mock.calls[0][0]).toContain('no temp-HP expression resolves');
          expect(diceRoller.rollExpression).not.toHaveBeenCalled();
          expect(tempHpService.setTempHp).not.toHaveBeenCalled();
          expect(logService.addEntry).not.toHaveBeenCalled();
        } finally {
          errSpy.mockRestore();
        }
      }
    );

    it('uses automation.tempHpExpression when provided', async () => {
      await handle(
        makeAction({ automation: { tempHpExpression: '3d6+2' } }),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
      );

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('3d6+2');
    });

    it('uses spell.level when spellSlotLevel is absent', async () => {
      const action = makeAction({
        spell: { level: 3, heal_at_slot_level: { 3: '5d6+5' } },
      });

      await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('5d6+5');
    });

    it('prefers spellSlotLevel over spell.level', async () => {
      const action = makeAction({
        spell: { level: 2, heal_at_slot_level: { 2: '3d6+3', 3: '5d6+5' } },
        spellSlotLevel: 3,
      });

      await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('5d6+5');
    });

    it('falls back to automation.tempHpExpression when spellSlotLevel does not match any heal_at_slot_level key', async () => {
      const action = makeAction({
        spell: { heal_at_slot_level: { 2: '4d6+4' } },
        spellSlotLevel: 1,
        automation: { tempHpExpression: '2d8+3' },
      });

      await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d8+3');
    });

    it('uses default when spell is null', async () => {
      // Class A #1077: the honest paid slot rides alongside the null spell —
      // the slot guard needs a slot source; the expression fallback under
      // test is the automation face.
      await handle(makeAction({ spell: null, spellSlotLevel: 1 }), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d4+4');
    });
  });

  // Class A #1099 (B5-13 no-fallback law — orchestrator adjudication 2026-12-22):
  // falseLifeService's hardcoded automation.tempHpExpression synthesis ('2d4+4' —
  // the 2024 value fabricated for BOTH editions) is REMOVED; the service forwards
  // the disk row only (the automation block carries just the routing type). These
  // pins lock the COMPOSED lane against the REAL disk rows: both editions ship
  // complete heal_at_slot_level ladders (5e '1d4 + 4' base +5/slot; 2024 '2d4 + 4'
  // base +5/slot — book-true), so a healthy cast rolls its EDITION ladder
  // byte-for-byte (the ladder leg wins — outputs identical before and after the
  // removal), and a ladder-gap row refuses here (loud, zero writes) instead of
  // rolling the wrong-edition fabricated value the retired synthesis guaranteed.
  describe('Class A #1099 edition-lane pins (service synthesis removed)', () => {
    const falseLife5e = spells5e.find((s) => s.name === 'False Life');
    const falseLife2024 = spells2024.find((s) => s.name === 'False Life');

    // The exact envelope falseLifeService now stamps — no tempHpExpression face.
    const serviceEnvelope = (spell, spellSlotLevel) => ({
      name: 'False Life',
      automation: { type: 'false_life' },
      spell,
      spellSlotLevel,
    });

    it('5e healthy cast: the disk ladder wins byte-for-byte — rolls "1d4 + 4", never the retired 2024 synthesis', async () => {
      const result = await handle(serviceEnvelope(falseLife5e, 1), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d4 + 4');
      expect(result.payload.description).toContain('(rolled 1d4 + 4)');
    });

    it('2024 healthy cast: the disk ladder wins byte-for-byte — rolls "2d4 + 4" (the disk byte string, spaces and all)', async () => {
      const result = await handle(serviceEnvelope(falseLife2024, 1), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d4 + 4');
      expect(result.payload.description).toContain('(rolled 2d4 + 4)');
    });

    it.each([
      ['5e ladder trimmed of the paid slot', falseLife5e],
      ['2024 ladder trimmed of the paid slot', falseLife2024],
    ])('ladder-gap row (%s): refuses loudly — null, no roll (no wrong-edition fabrication), no temp HP, no log', async (_label, editionRow) => {
      const slotLevel = 3;
      const ladder = { ...editionRow.heal_at_slot_level };
      delete ladder[String(slotLevel)];
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(serviceEnvelope({ ...editionRow, heal_at_slot_level: ladder }, slotLevel), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toBeNull();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('falseLifeHandler');
        expect(errSpy.mock.calls[0][0]).toContain('no temp-HP expression resolves');
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(tempHpService.setTempHp).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('ladder-free row (the retired synthesis lane): refuses loudly instead of rolling the fabricated 2024 value', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(serviceEnvelope({ level: 1 }, 1), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toBeNull();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('falseLifeHandler');
        expect(errSpy.mock.calls[0][0]).toContain('no temp-HP expression resolves');
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(tempHpService.setTempHp).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  // No-fallback law (charter Class A — fixpass#1077, #1072-fu2 handler-side
  // slot family): the retired `|| 1` tail FABRICATED False Life's base slot
  // onto a corrupt cast row (no paid slot, no disk level) — the fabricated
  // value selected the heal_at_slot_level expression that drove the temp-HP
  // roll. handle() now validates FIRST: loud console.error + null refusal
  // (console-only per the B3-1/A5 family shape), ZERO writes, no popup.
  describe('Class A #1077 slot guard', () => {
    it('refuses a slotless row: null, loud, no roll, no temp HP, no log', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(
          { name: 'False Life', automation: { tempHpExpression: '2d4+4' }, spell: {} },
          makePlayerStats(),
          CAMPAIGN_NAME,
          null,
        );

        expect(result).toBeNull();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('falseLifeHandler');
        expect(errSpy.mock.calls[0][0]).toContain('no slot level resolves');
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(tempHpService.setTempHp).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('temp HP application and logging', () => {
    it('calls setTempHp with the rolled total and logs a temp_hp entry (#7 family conversion)', async () => {
      const ps = makePlayerStats({ name: 'Gandalf' });
      diceRoller.rollExpression.mockReturnValue(successRoll(12, '3d4+3'));

      await handle(makeAction({ automation: { tempHpExpression: '3d4+3' } }), ps, CAMPAIGN_NAME, null);

      expect(tempHpService.setTempHp).toHaveBeenCalledWith('Gandalf', 12, CAMPAIGN_NAME);
      // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the temp-HP grant rides the
      // dedicated temp_hp row class — NOT the heal hp_change family (the old
      // shape: type hp_change + isTempHp + delta + note). Canonical stamps:
      // targetName/amount/sourceName/description.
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

    it('succeeds even when addEntry rejects', async () => {
      logService.addEntry.mockRejectedValue(new Error('disk write failed'));

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('Gained 8 temporary hit points');
      expect(tempHpService.setTempHp).toHaveBeenCalled();
    });
  });

  describe('return payload structure', () => {
    it('returns success popup with correct structure', async () => {
      diceRoller.rollExpression.mockReturnValue(successRoll(11, '2d4+4'));
      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('False Life');
      expect(result.payload.description).toBe(
        'False Life: Gained 11 temporary hit points (rolled 2d4+4).',
      );
      expect(result.payload.automation).toEqual({ tempHpExpression: '2d4+4' });
    });

    it('includes automationType when auto.type is set', async () => {
      // makeAction's automation override REPLACES the whole default block (the
      // trailing ...overrides spread clobbers `automation`), so the fixture must
      // carry the expression alongside the type — the handler no longer
      // fabricates a '2d4+4' tail when the face is missing (Class A #1088-S4).
      const action = makeAction({ automation: { type: 'false_life', tempHpExpression: '2d4+4' } });
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.automationType).toBe('false_life');
    });

    it('has undefined automationType when auto.type is absent', async () => {
      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.automationType).toBeUndefined();
    });
  });

  describe('roll failure', () => {
    it('returns info popup, applies no temp HP, and logs nothing when roll fails', async () => {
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
      expect(result.payload.description).toBe(
        'False Life: Could not roll temp HP (invalid).',
      );
      expect(result.payload.automation).toEqual({ tempHpExpression: 'invalid' });
      expect(tempHpService.setTempHp).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });
});
