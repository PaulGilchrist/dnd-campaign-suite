// S288 (fixpass — Flurry of Blows EA per-strike extension) — the Flurry lane's
// per-strike Elemental Attunement ELEMENTAL STRIKES face. Book: "Whenever you
// hit with your Unarmed Strike, you can cause it to deal your choice of Acid,
// Cold, Fire, Lightning, or Thunder damage rather than its normal damage type.
// When you deal one of these types with it, you can also force the target to
// make a Strength saving throw. On a failed save, you can move the target up to
// 10 feet toward or away from you" (public/data/2024/classes.json:6713-6726 —
// byte-identical to the book). Every Flurry strike IS an Unarmed Strike (both
// rulesets author attackType:'unarmed_strike'), so the per-hit grant covers
// EACH strike — the pins below are the PER-STRIKE proof: a 2-attack Flurry
// pauses TWICE (the rejected per-Flurry-use single-choice mutant would pause
// ONCE), each typed strike's damage lands at the chosen book type, and each
// typed strike forces the shared save-or-move leg off the row's OWN contract.
// The chooser itself is the HOST's (useModalHandlers.requestElementalChoice —
// pinned in useModalHandlers-flurry.test.js); this slice drives it as the
// injected callback contract. All module boundaries are mocked; pins are
// deterministic handler contracts.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
  rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  buildSaveDc: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

// The shared EA module: the OFFER GATE stays REAL (resolveElementalStrikesOffer
// is this lane's gate — row + flag + contract + DC), the save-or-move leg is
// stubbed (its own contract is pinned in elementalStrikesHandler.test.js; the
// stub lets these pins assert the leg's arming per typed strike).
vi.mock('./elementalStrikesHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    applyElementalStrikesSave: vi.fn(() => Promise.resolve()),
  };
});

// ── Imports ────────────────────────────────────────────────────

import { applyFlurryOfBlows } from './bonusAttacksHandler.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyHealingDirectly } from '../../common/healingRoll.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { applyElementalStrikesSave } from './elementalStrikesHandler.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';

const BOOK_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

// Raw 2024/classes.json Warrior of the Elements lv3 shape (byte-identical row).
const EA_ROW = {
  name: 'Elemental Attunement',
  automation: { type: 'elemental_attunement', saveType: 'STR', saveDc: 'ability', saveAbility: 'WIS' },
};

// Raw 2024/classes.json Flurry rows (both author attackType:'unarmed_strike').
const flurryAction = {
  name: 'Flurry of Blows',
  automation: { type: 'bonus_attacks', attacks: 2, attackType: 'unarmed_strike' },
};

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Wisdom', bonus: 7 }],
    class: {
      name: 'Monk',
      major: { features: [EA_ROW] },
      class_levels: [{ level: 20, martial_arts_die: 12 }],
    },
    inventory: { equipped: [] },
    attacks: [{ name: 'Unarmed Strike', type: 'Action', weaponType: 'unarmed', hitBonus: 6, damage: '1d6+3', damageType: 'Bludgeoning' }],
    ...overrides,
  };
}

function makeCombatSummary() {
  return {
    creatures: [
      { name: 'TestMonk', currentHp: 20, maxHp: 20 },
      { name: 'Goblin', currentHp: 10, maxHp: 10, ac: 12 },
      { name: 'Orc', currentHp: 15, maxHp: 15, ac: 13 },
    ],
  };
}

// The EA-active runtime face: the active flag reads true; the characters bucket
// reads the empty list (applyFlurryAttackDamage's own `|| []` normalization);
// the HoH uses counter reads 0 unless a test overrides.
function eaRuntimeFace() {
  getRuntimeValue.mockImplementation((key, field) => {
    if (key === 'TestMonk' && field === 'elementalAttunementActive') return true;
    return null;
  });
}

function defaultRolls() {
  rollD20.mockReturnValue(15); // 15 + 6 hitBonus = 21 ≥ every fixture AC
  rollExpression.mockReturnValue({ total: 5, rolls: [3, 2], modifier: 0 });
  applyDamageToTarget.mockResolvedValue({ finalDamage: 5, newHp: 5 });
  buildSaveDc.mockReturnValue(15);
}

function dispatch(overrides = {}) {
  return applyFlurryOfBlows({
    action: flurryAction,
    playerStats: makePlayerStats(),
    campaignName,
    _mapName: mapName,
    distribution: { Goblin: 2 },
    numAttacks: 2,
    ...overrides,
  });
}

// The roll/damage log rows stamped for the strike lane (damage rows carry the
// ledger's effective damageType).
function damageRows() {
  return addEntry.mock.calls.map((c) => c[1]).filter((e) => e.type === 'roll' && e.rollType === 'damage');
}

describe('S288 — Flurry of Blows per-strike Elemental Strikes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCombatSummary());
    eaRuntimeFace();
    defaultRolls();
  });

  describe('PER-STRIKE chooser (the anti-one-per-use proof)', () => {
    it('pauses on EVERY hit strike — a 2-attack Flurry asks TWICE, each with its own strike number + the book type set', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ skipped: true });

      await dispatch({ requestElementalChoice });

      expect(requestElementalChoice).toHaveBeenCalledTimes(2);
      expect(requestElementalChoice).toHaveBeenNthCalledWith(1, {
        targetName: 'Goblin', attackNumber: 1, numAttacks: 2, types: BOOK_TYPES,
      });
      expect(requestElementalChoice).toHaveBeenNthCalledWith(2, {
        targetName: 'Goblin', attackNumber: 2, numAttacks: 2, types: BOOK_TYPES,
      });
    });

    it('asks THREE times for a Heightened Flurry (3 attacks) — the lv10 row face', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ skipped: true });

      await applyFlurryOfBlows({
        action: { name: 'Heightened Flurry of Blows', automation: { type: 'bonus_attacks', attacks: 3, attackType: 'unarmed_strike' } },
        playerStats: makePlayerStats(),
        campaignName,
        _mapName: mapName,
        distribution: { Goblin: 3 },
        numAttacks: 3,
        requestElementalChoice,
      });

      expect(requestElementalChoice).toHaveBeenCalledTimes(3);
      expect(requestElementalChoice.mock.calls.map((c) => c[0].attackNumber)).toEqual([1, 2, 3]);
    });

    it('each multi-target strike\'s chooser names ITS OWN target (Goblin then Orc)', async () => {
      const requestElementalChoice = vi.fn()
        .mockResolvedValueOnce({ chosenType: 'Fire' })
        .mockResolvedValueOnce({ chosenType: 'Cold' });

      await dispatch({ distribution: { Goblin: 1, Orc: 1 }, numAttacks: 2, requestElementalChoice });

      expect(requestElementalChoice).toHaveBeenNthCalledWith(1, expect.objectContaining({ targetName: 'Goblin', attackNumber: 1 }));
      expect(requestElementalChoice).toHaveBeenNthCalledWith(2, expect.objectContaining({ targetName: 'Orc', attackNumber: 2 }));
      // The typed damage lands per strike at its OWN chosen type.
      const goblinCall = applyDamageToTarget.mock.calls.find((c) => c[1] === 'Goblin');
      const orcCall = applyDamageToTarget.mock.calls.find((c) => c[1] === 'Orc');
      expect(goblinCall[3]).toEqual(['Fire']);
      expect(orcCall[3]).toEqual(['Cold']);
    });

    it('a MISS offers nothing — "whenever you hit" gates the face (natural 1 auto-miss)', async () => {
      rollD20.mockReturnValue(1);
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      await dispatch({ requestElementalChoice });

      expect(requestElementalChoice).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(applyElementalStrikesSave).not.toHaveBeenCalled();
    });
  });

  describe('typed damage + the shared save-or-move leg', () => {
    it('a chosen type lands on THAT strike\'s damage + the ledger, and forces the save leg off the row\'s OWN contract', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      await dispatch({ requestElementalChoice });

      // The damage engine receives the CHOSEN book type (not the weapon's).
      expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
      expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Fire']);
      expect(applyDamageToTarget.mock.calls[1][3]).toEqual(['Fire']);
      // The ledger states what the strike ACTUALLY dealt.
      const rows = damageRows();
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.damageType === 'Fire')).toBe(true);
      // The save leg fires per typed strike with the row's contract (STR / DC
      // 15 off buildSaveDc) — the shared canonical commit shape.
      expect(applyElementalStrikesSave).toHaveBeenCalledTimes(2);
      expect(applyElementalStrikesSave).toHaveBeenNthCalledWith(1, {
        targetName: 'Goblin', saveType: 'STR', saveDc: 15,
        playerName: 'TestMonk', featureName: 'Elemental Attunement', campaignName,
      });
      expect(buildSaveDc).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'elemental_attunement', saveType: 'STR', saveDc: 'ability', saveAbility: 'WIS' }),
        expect.objectContaining({ name: 'TestMonk' }),
      );
    });

    it('the result popup describes the strike at the chosen type', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Lightning' });

      const result = await dispatch({ requestElementalChoice });

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Lightning damage');
    });

    it('a SKIP lands the weapon\'s normal type and forces NO save (the book\'s "you can cause it to" decline)', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ skipped: true });

      await dispatch({ requestElementalChoice });

      expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
      expect(damageRows().every((r) => r.damageType === 'Bludgeoning')).toBe(true);
      expect(applyElementalStrikesSave).not.toHaveBeenCalled();
    });
  });

  describe('gate faces (zero behavior change for non-EA / refused faces)', () => {
    it('EA INACTIVE: no chooser, normal type, no save leg — the byte-identical pre-S288 lane', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (key === 'TestMonk' && field === 'elementalAttunementActive') return false;
        return null;
      });
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      await dispatch({ requestElementalChoice });

      expect(requestElementalChoice).not.toHaveBeenCalled();
      expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
      expect(applyElementalStrikesSave).not.toHaveBeenCalled();
    });

    it('NO EA ROW: the row-first gate short-circuits BEFORE the flag read — no chooser, flag never read', async () => {
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      await dispatch({
        playerStats: makePlayerStats({ class: { name: 'Monk', class_levels: [{ level: 20, martial_arts_die: 12 }] } }),
        requestElementalChoice,
      });

      expect(requestElementalChoice).not.toHaveBeenCalled();
      expect(getRuntimeValue.mock.calls.some((c) => c[1] === 'elementalAttunementActive')).toBe(false);
      expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
    });

    it('CORRUPT save contract: refuses LOUDLY, the strike lands at its normal type, no chooser, nothing fabricated', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });
      try {
        await dispatch({
          playerStats: makePlayerStats({
            class: { name: 'Monk', major: { features: [{ name: 'Elemental Attunement', automation: { type: 'elemental_attunement' } }] }, class_levels: [{ level: 20, martial_arts_die: 12 }] },
          }),
          requestElementalChoice,
        });
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('save contract'), 'TestMonk');
        expect(requestElementalChoice).not.toHaveBeenCalled();
        expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
        expect(applyElementalStrikesSave).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('HOST DEFECT — no chooser callback threaded: refuses the EA face LOUDLY, the real strike still lands at its normal type', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        // No requestElementalChoice at all (the host forgot the thread).
        await dispatch();
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('threaded no elemental-choice chooser'));
        expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
        expect(applyElementalStrikesSave).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('an INVALID chooser answer (neither a book type nor an explicit skip): refuses LOUDLY, normal type, no save leg', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Force' });
      try {
        await dispatch({ requestElementalChoice });
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('neither a book elemental type'), { chosenType: 'Force' });
        expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Bludgeoning']);
        expect(applyElementalStrikesSave).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('leg boundaries', () => {
    // Hand of Healing strike = a HEAL, not a typed strike — the EA face must
    // not offer on it (the book grants elemental DAMAGE typing, and a heal
    // deals no damage type).
    const handOfHealingAuto = { type: 'healing', healExpression: 'martial_arts_die + WIS modifier' };
    const handOfHarmAuto = { type: 'reaction_damage', damageExpression: '1d6', damageType: 'Necrotic', saveType: 'CON', saveDc: 'ability' };

    it('the Hand of Healing leg offers NO EA chooser (a heal is not a typed strike)', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (key === 'TestMonk' && field === 'elementalAttunementActive') return true;
        if (key === 'TestMonk' && field === 'flurryHealingHarmUses') return 1;
        return null;
      });
      applyHealingDirectly.mockReturnValue({ newHp: 20, actualHeal: 5 });
      rollExpression.mockImplementation(() => ({ total: 5, rolls: [3, 2], modifier: 0 }));
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      await applyFlurryOfBlows({
        action: flurryAction,
        playerStats: makePlayerStats({
          specialActions: [{ name: 'Flurry of Healing and Harm' }],
          bonusActions: [{ name: 'Hand of Healing', automation: handOfHealingAuto }],
          reactions: [{ name: 'Hand of Harm', automation: handOfHarmAuto }],
        }),
        campaignName,
        _mapName: mapName,
        distribution: { Goblin: 1 },
        numAttacks: 1,
        healingTarget: 'Goblin',
        requestElementalChoice,
      });

      // The heal leg ran (the use consumed), and the heal offered NO EA
      // chooser — a single-strike flurry keeps the pin unambiguous (a second
      // strike would be a DAMAGE leg, which legitimately offers).
      expect(applyHealingDirectly).toHaveBeenCalled();
      expect(requestElementalChoice).not.toHaveBeenCalled();
      expect(applyElementalStrikesSave).not.toHaveBeenCalled();
    });

    it('a damage-leg refusal stops the flurry BEFORE the save leg — a strike that never landed forces no save', async () => {
      // The chooser answered with a type, but the damage roll is corrupt
      // (the #1047 A13 null contract) — applyFlurryAttackDamage refuses.
      rollExpression.mockReturnValue(null);
      const requestElementalChoice = vi.fn().mockResolvedValue({ chosenType: 'Fire' });

      const result = await dispatch({ requestElementalChoice });

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Flurry stopped');
      expect(applyElementalStrikesSave).not.toHaveBeenCalled();
      // The chooser WAS asked (the face precedes the roll) — the answer simply
      // never landed: no typed write, no save, no ledger claim.
      expect(requestElementalChoice).toHaveBeenCalledTimes(1);
    });
  });
});
