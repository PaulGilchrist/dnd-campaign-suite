// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:10:46
// Deterministic: every external dependency (combat context, dice, damage, log,
// runtime store) is mocked, so this suite pins the handler's contract —
// validate-first die refusal, early-return popups, hit/miss/N-A resolution,
// attribute fallbacks, and the log/popup formats — without touching moving
// app parts. Sibling suites (bardicInspirationHandler, reactionBonusHandler)
// mock this module and cover only the dispatch/chain lanes, so every branch
// below is pinned here and nowhere else.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import { handle } from './agileStrikeHandler.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as logService from '../../../ui/logService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'TestCampaign';

const defaultPlayerStats = {
  name: 'Bard',
  proficiency: 2,
  abilities: [
    { name: 'Dexterity', bonus: 3 },
  ],
};

const defaultAction = {
  name: 'Agile Strikes',
  automation: {
    type: 'agile_strike',
    bardicDie: 8,
  },
};

function makePlayerStats(overrides = {}) {
  return { ...defaultPlayerStats, ...overrides };
}

function makeAction(overrides = {}) {
  return { ...defaultAction, ...overrides };
}

function makeTarget(overrides = {}) {
  return { name: 'Goblin', ac: 15, currentHp: 7, maxHp: 7, ...overrides };
}

// Wire the happy-path mocks: combat context, target resolution, both rolls,
// and an empty runtime character list. Returns the target for assertions.
function mockAttack({ target = makeTarget(), d20 = 10, damageRoll = { total: 5, rolls: [5] } } = {}) {
  damageUtils.getCombatContext.mockResolvedValue({ creatures: [target] });
  damageUtils.getTargetFromAttacker.mockReturnValue(target);
  diceRoller.rollD20.mockReturnValue(d20);
  diceRoller.rollExpression.mockReturnValue(damageRoll);
  runtimeState.getRuntimeValue.mockReturnValue([]);
  return target;
}

// ── Tests ──────────────────────────────────────────────────────

describe('agileStrikeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('error handling', () => {
    it('returns popup when combat context is null', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Agile Strikes');
      expect(result.payload.description).toContain('No combat context available');
      expect(damageUtils.getTargetFromAttacker).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['no target resolved', null],
      ['target has no name property', { ac: 12 }],
    ])('returns popup when %s', async (_label, target) => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
      damageUtils.getTargetFromAttacker.mockReturnValue(target);

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No target selected');
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('returns the strike popup anyway when the log write fails, and logs the failure loudly', async () => {
      // The handler fire-and-forgets the log row with a .catch — a rejected
      // addEntry must not swallow the strike result, and the failure must be
      // loud (console.error), never silent.
      mockAttack({ target: makeTarget({ ac: 14 }), d20: 10, damageRoll: { total: 5, rolls: [5] } });
      logService.addEntry.mockRejectedValue(new Error('Log service error'));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('HIT');
        expect(consoleErrorSpy).toHaveBeenCalledWith('[agileStrikeHandler:log-error]', expect.any(Error));
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('attack resolution', () => {
    it('hits on an exact-AC boundary: one d20, DEX+die bludgeoning damage, full-detail popup, and an ability_use log row', async () => {
      // DEX(3) + PROF(2) = 5 hit bonus; d20(9) + 5 = 14 >= AC 14 = HIT (exact boundary)
      const action = makeAction();
      mockAttack({ target: makeTarget({ name: 'Ogre', ac: 14 }), d20: 9, damageRoll: { total: 3, rolls: [3] } });

      const result = await handle(action, makePlayerStats(), campaignName);

      expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
      // damage = die(3) + DEX(3) = 6
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.any(Object),
        'Ogre',
        6,
        ['Bludgeoning'],
        { campaignName, characters: expect.any(Array), ignoreResistance: false, attackerName: 'Bard' },
      );
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Agile Strikes');
      expect(result.payload.automation).toEqual(action.automation);
      expect(result.payload.description).toContain('Ogre');
      expect(result.payload.description).toContain('Unarmed Strike');
      expect(result.payload.description).toContain('d20(9) + 5 = 14 vs AC 14');
      expect(result.payload.description).toContain('1d8');
      expect(result.payload.description).toContain('HIT');
      // The campaign log gets the ability_use row for the same strike
      // (consolidated from the retired standalone logging test — identical path).
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'Bard',
          abilityName: 'Agile Strikes',
          timestamp: expect.any(Number),
        }),
      );
      const logEntry = logService.addEntry.mock.calls[0][1];
      expect(logEntry.description).toContain('used Agile Strikes on Ogre');
      expect(logEntry.description).toContain('Bludgeoning damage');
    });

    it('misses and skips damage when total is below AC', async () => {
      // DEX(3) + PROF(2) = 5; d20(8) + 5 = 13 < AC 18 = MISS
      mockAttack({ target: makeTarget({ ac: 18 }), d20: 8 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.payload.description).toContain('d20(8) + 5 = 13 vs AC 18');
      expect(result.payload.description).toContain('MISS');
      expect(result.payload.description).toContain('missed');
      expect(result.payload.description).toContain('no damage');
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      // A miss is still logged to the campaign log
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
    });

    // fixpass⚠#310 (PP39 tri-state + PP48 legal-0): the retired
    // `target.ac || 15` variant default FABRICATED an AC of 15 — not a rules
    // default for any creature. A target with no ac on the combat summary (a
    // player row — the character record is the player-AC source) renders the
    // honest null faces: no verdict, no damage. A legal ac: 0 keeps computing.
    it('resolves no verdict against a target with no AC — no damage, N/A face', async () => {
      // d20(12) + 5 = 17 vs AC unknown → verdict null; BI die still rolls + displays.
      mockAttack({ target: makeTarget({ ac: undefined }), d20: 12, damageRoll: { total: 7, rolls: [7] } });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('vs AC —');
      expect(result.payload.description).toContain('N/A');
      expect(result.payload.description).toContain('no damage');
      const logEntry = logService.addEntry.mock.calls[0][1];
      expect(logEntry.description).toContain('vs AC —');
      expect(logEntry.description).toContain('N/A');
    });

    it('computes against a legal AC-0 target instead of falling it through to 15', async () => {
      // d20(5) + 5 = 10 lands BELOW the fabricated 15: under the retired
      // `|| 15` this read as a MISS; the legal AC-0 verdict is 10 >= 0 → HIT.
      mockAttack({ target: makeTarget({ ac: 0 }), d20: 5, damageRoll: { total: 7, rolls: [7] } });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.payload.description).toContain('vs AC 0');
      expect(result.payload.description).toContain('HIT');
      // damage = die(7) + DEX(3) = 10
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.any(Object),
        'Goblin',
        10,
        ['Bludgeoning'],
        expect.any(Object),
      );
    });
  });

  describe('bardic die size', () => {
    // Owner ruling 1.5 (2026-12-21): the valid-metadata arm — the die rides the
    // action metadata and interpolates into the roll expression + log text.
    // Single case: the `1d${bardicDie}` interpolation is value-independent, and
    // the non-default die is also proven through the automation-absent lane in
    // 'action shape flexibility' below. The absent/corrupt arm is pinned in the
    // refusal block.
    it('interpolates a non-default bardicDie into the roll expression and log', async () => {
      const automation = { type: 'agile_strike', bardicDie: 12 };
      const action = makeAction({ automation });
      mockAttack({ target: makeTarget({ ac: 10 }) });

      await handle(action, makePlayerStats(), campaignName);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d12');
      const logEntry = logService.addEntry.mock.calls[0][1];
      expect(logEntry.description).toContain('1d12');
    });
  });

  // Owner ruling 1.5 (2026-12-21, Theme-1 die family — FLIPPED): the `|| 6`
  // default is DELETED. An absent or corrupt bardicDie (action metadata) is a
  // data defect: validate-first refusal — loud console.error + defect-naming
  // popup, ZERO writes (no attack, no damage, no log row — a missing/corrupt
  // die is NOT a feature row), no rolls. (Was: "rolls 1d6 when bardicDie is
  // undefined" — the bare behavioral pin of the deleted fallback, migrated
  // per the no-legacy policy.)
  //
  // The cases pin the guard's DISTINCT rejection sub-conditions: NaN via an
  // absent field, non-positive (0), and the fractional die fixpass#1006 added
  // (1.5 → '1d1.5' junk; isInteger subsumes isFinite — the finite-and-positive
  // contract admitted it before). Any other NaN-producing input (e.g. the
  // string 'abc') takes the same path as the absent field — not re-pinned.
  describe('bardic die refusal', () => {
    it.each([
      ['missing', undefined],
      ['a corrupt 0', 0],
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3).
      ['a FRACTIONAL die (1.5)', 1.5],
    ])('refuses loudly with zero writes when bardicDie is %s', async (_label, bardicDie) => {
      const automation = { type: 'agile_strike' };
      if (bardicDie !== undefined) automation.bardicDie = bardicDie;
      const action = makeAction({ automation });
      mockAttack({ target: makeTarget({ ac: 10 }) });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, makePlayerStats(), campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Agile Strikes',
            description: 'Agile Strikes: the Bardic Inspiration die is missing or corrupt — the strike could not be made. Nothing changed.',
            automation: expect.objectContaining({ type: 'agile_strike' }),
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[agileStrikeHandler] Refusing Agile Strikes — action metadata carries no valid bardicDie:',
          'Bard', bardicDie,
        );
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('attribute fallbacks', () => {
    it('uses 0 DEX modifier when Dexterity ability is missing', async () => {
      // hit bonus = 0 + PROF(2) = 2; d20(10) + 2 = 12 >= AC 10 = HIT
      // damage = die(4) + DEX(0) = 4
      mockAttack({ target: makeTarget({ ac: 10 }), damageRoll: { total: 4, rolls: [4] } });

      await handle(makeAction(), makePlayerStats({ abilities: [] }), campaignName);

      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.any(Object),
        'Goblin',
        4,
        ['Bludgeoning'],
        expect.any(Object),
      );
    });

    // Class A — no-fallback law (B5-13, the PB-tail family): the retired
    // `proficiency || 0` tail FABRICATED a hit bonus from a missing PB —
    // d20(12) + DEX(3) + 0 = 15 vs AC 15 landed a HIT + a damage write on a
    // corrupt character row. The face is now a validate-first refusal
    // (resolveAgileStrikeHitBonus): loud console.error + defect-naming popup,
    // ZERO writes (no roll, no damage, no log). Mutant-discriminating — revert
    // the handler to `|| 0` and this census goes RED.
    it('refuses a missing proficiency bonus — zero writes, no fabricated hit bonus', async () => {
      mockAttack({ target: makeTarget({ ac: 15 }), d20: 12 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), makePlayerStats({ proficiency: undefined }), campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Agile Strikes',
            description: 'Agile Strikes: your Dexterity modifier or proficiency bonus is missing or invalid — the strike could not be made. Nothing changed.',
            automation: expect.objectContaining({ type: 'agile_strike' }),
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[agileStrikeHandler] Refusing Agile Strikes — Dexterity modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate the hit bonus):',
          'Bard',
          { dexterityBonus: 3, proficiency: undefined },
        );
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The corrupt-input family: every face the resolveAgileStrikeHitBonus
    // guard refuses (PB derives from level — never 0, absent, fractional, or
    // non-numeric; a DEX modifier is FINITE — negative and 0 are legal, but a
    // corrupt bonus rides through resolveAbilityBonus VERBATIM). Healthy rows
    // stay byte-identical (the hit/miss pins above).
    it.each([
      ['a non-numeric proficiency', { proficiency: 'abc' }],
      ['a zero proficiency', { proficiency: 0 }],
      ['a fractional proficiency', { proficiency: 3.5 }],
      ['a null proficiency', { proficiency: null }],
      ['a corrupt DEX modifier', { abilities: [{ name: 'Dexterity', bonus: 'abc' }] }],
    ])('refuses %s — zero writes, no fabricated hit bonus', async (_label, overrides) => {
      mockAttack({ target: makeTarget({ ac: 15 }), d20: 12 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), makePlayerStats(overrides), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('the strike could not be made. Nothing changed.');
        expect(consoleErrorSpy).toHaveBeenCalled();
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('treats a null damage roll as 0 when adding DEX modifier', async () => {
      mockAttack({ target: makeTarget({ ac: 10 }), damageRoll: null });

      await handle(makeAction(), makePlayerStats(), campaignName);

      // rollExpression returns null, so damageTotal = 0 + DEX(3) = 3
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.any(Object),
        'Goblin',
        3,
        ['Bludgeoning'],
        expect.any(Object),
      );
    });
  });

  describe('action shape flexibility', () => {
    it('uses action object directly when automation field is missing', async () => {
      // Owner ruling 1.5 migration (2026-12-21): the fixture previously relied
      // on the DELETED `|| 6` default. The pinned leg is the `auto = action`
      // fallback (action.automation absent → the action itself carries the
      // automation fields) — the fixture now carries a valid die on the action
      // so the flexibility pin stays pinned on its own terms. The absent/corrupt
      // die face is pinned in the 'bardic die refusal' block above.
      const action = { name: 'Agile Strikes', bardicDie: 10 };
      mockAttack({ target: makeTarget({ ac: 12 }) });

      const result = await handle(action, makePlayerStats(), campaignName);

      // action.automation is undefined, so auto = action → the action's own die
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
      expect(result.payload.name).toBe('Agile Strikes');
    });
  });
});