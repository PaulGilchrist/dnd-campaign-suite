// @maintained-by-ai 2026-12-20
// damageReductionHandler — MISSILE-THROW lane of the damageReduction quint
// (BATCH-3 :1110, owner ruling 2026-12-19 — fixpass#872): the 2014 Deflect
// Missiles ki→ranged-attack redirect leg. The row declares the leg via the new
// damage-vocabulary field `redirectAttack: { range, damage }` — ONE canonical
// shape (the save-model leg's redirectSave + redirectDamage is the other face;
// the decline gate routes a row with neither).
//
// BOOK VERDICT (PHB 2014 p.78 / SRD 5.1 — web-verified 2026-12-20): the ki-
// throw is GATED on the damage-to-zero — "If you reduce the damage to 0, you
// can catch the missile... If you catch a missile in this way, you can spend 1
// ki point to make a ranged attack with the weapon or piece of ammunition you
// just caught" — the caller's `damageAfterReduction === 0 && auto.redirect`
// gate enforces exactly that; the leg never fires independently.
//
// DATA-AUTHORITY SPLIT (#870 precedent) — CLOSED by B1-2 (2026-12-20): the
// DISK-ROW declaration (redirectAttack on the 5e Deflect Missiles row in
// public/data/classes.json) landed under the owner's data ruling. This file
// keeps pinning the CODE lane on SYNTHETIC rows (the lane's proof,
// ruleset-independent); the disk row's post-declaration face (it rides this
// leg — no longer the honest decline) is pinned in .redirect.test.js.
//
// Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates / zero_on_success / falling latch / flat reduction
//     -> the quint's sibling files
//   - handleRedirect save-model leg (redirectSave + redirectDamage)
//     -> damageReductionHandler.redirect.test.js
//   - THIS FILE: handleRedirectAttack / executeMissileThrow (the redirectAttack
//     leg) — ki spend via the landed #864 payRedirectCostOnConfirm, the d20 via
//     the canonical rollD20/rollDisadvantage primitives, the range via the
//     fleet's rangePairToFeet + isWithinRange vocabulary, damage via
//     applyDamageToTarget — NO re-implementation, NO new latch.
// Turn-based only; no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
  resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollD20: vi.fn(),
  rollDisadvantage: vi.fn(),
  rollExpressionDoubled: vi.fn(),
  canRollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

// The save-prompt lane is the SAVE-model leg's (not this leg's) — partial mock
// keeps buildSaveDc real per the family idiom; the missile-throw leg never
// consults it (the pins below assert createSaveListener stays untouched).
vi.mock('../../common/savePrompt.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((damage, _success) => damage),
}));

// The fleet range check — mocked for band control (the handler's long-range +
// normal-band consults). rangeValidation (rangePairToFeet) stays REAL — the
// book's 20/60 range semantics ride the fleet's actual dual-notation parser.
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
  isDistanceInRange: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './damageReductionHandler.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

// Monk 5, Dex +2, proficiency +3 — the family fixture (redirect.test.js twin).
// The attack bonus resolves through the lane's expression vocabulary:
// 'DEX modifier + proficiency_bonus' → 5 (+2 DEX, +3 PB — the book-fixed
// "with proficiency" + monk-weapon counting).
function makeMonkPlayerStats(overrides = {}) {
  return {
    name: 'MonkHero',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Wisdom', bonus: 4 }],
    class: {
      class_levels: [
        { class: 'Monk', name: 'Monk', level: 5 },
        { class: 'Rogue', name: 'Rogue', level: 1 },
      ],
    },
    inventory: { equipped: [] },
    equipment: [],
    computedStats: { currentHp: 30, maxHp: 50 },
    ...overrides,
  };
}

// SYNTHETIC row — the 5e Deflect Missiles shape + the new redirectAttack leg
// (the disk-row declaration is the owner's data ruling; see the header).
function makeMissileAction(overrides = {}) {
  return {
    name: 'Deflect Missiles',
    automation: {
      type: 'damage_reduction',
      reductionExpression: '2d10',
      trigger: 'ranged_weapon_attack_hit',
      redirect: true,
      redirectCost: { resource: 'ki_points', amount: 1 },
      redirectAttack: { range: '20/60 ft.', damage: '1d6 + DEX modifier' },
      casting_time: '1 reaction',
      ...overrides,
    },
  };
}

// The triggering attack: a ranged weapon attack (the row's trigger) dealing
// Piercing — the caught missile's type threads as the redirect damage type
// (the #623 idiom, lastAttack.primaryDamageType).
const RANGED_ATTACK_STAMP = {
  attackEvent: { targetName: 'MonkHero', weaponType: 'ranged' },
  targetName: 'MonkHero',
  totalDamage: 10,
  damageTypes: ['Piercing'],
  primaryDamageType: 'Piercing',
};

const goblinContext = () => ({
  creatures: [{ name: 'Goblin', type: 'enemy', currentHp: 7, maxHp: 7, ac: 15 }],
});

// Arm the range check at a measured distance: isWithinRange(src, tgt, ft) is
// true iff distance <= ft — the fleet's gridless-lenient contract rendered
// deterministic. 10 ft → both bands true (normal); 30 ft → within long, beyond
// normal (disadvantage); 70 ft → beyond long (refusal).
function armRange(distanceFt) {
  rangeCheck.isWithinRange.mockImplementation((_src, _tgt, ft) => distanceFt <= ft);
}

function setupBaseMocks() {
  // The reduction ('2d10' → 20 ≥ 10 damage → reduced to 0 → the redirect
  // dispatch), the attack bonus ('DEX modifier + proficiency_bonus' → 5), and
  // the damage expression ('1d6 + DEX modifier' → the token-resolved rollable
  // string '1d6 + 2').
  automationService.evaluateAutoExpression.mockImplementation((expr) => {
    if (expr === '2d10') return 20;
    if (expr === 'DEX modifier + proficiency_bonus') return 5;
    return '1d6 + 2';
  });
  diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [5, 2], modifier: 2 });
  diceRoller.rollD20.mockReturnValue(12);
  diceRoller.rollDisadvantage.mockReturnValue({ total: 12, rolls: [17, 12], label: 'disadvantage' });
  diceRoller.rollExpressionDoubled.mockReturnValue({ total: 13, rolls: [6, 4], doubledRolls: [6, 4, 6, 4], modifier: 2 });
  diceRoller.canRollExpression.mockReturnValue(true);
  logService.addEntry.mockResolvedValue({});
  damageRollback.findLastAttack.mockResolvedValue(RANGED_ATTACK_STAMP);
  damageUtils.getCombatContext.mockResolvedValue(goblinContext());
  applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 10 });
  runtimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'characters' ? [] : 3));
  runtimeState.setRuntimeValue.mockResolvedValue(undefined);
  applyDamage.applyDamageToTarget.mockResolvedValue({});
  armRange(10);
}

// The ability_use rows only (the refusal census — the family idiom; the
// reduction's hp_change heal row is a separate entry type).
function refusalRows() {
  return logService.addEntry.mock.calls
    .map(([, entry]) => entry)
    .filter(e => e.type === 'automation');
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageReductionHandler - missile-throw lane (redirectAttack)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setupBaseMocks();
  });

  describe('the new field routes the ranged-attack leg', () => {
    it('returns the Throw Missile modal on the deflectRedirect transport with the leg copy', async () => {
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      // The host transport is the lane's existing redirect picker (CharReactions
      // renders modalName 'deflectRedirect' — no host edit; the copy follows
      // the lane's existing redirect faces).
      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('deflectRedirect');
      expect(result.payload.title).toBe('Deflect Missiles — Throw Missile');
      expect(result.payload.confirmLabel).toBe('Throw Missile');
      expect(result.payload.confirmIcon).toBe('fa-bullseye');
      // The book's range semantics ride the row's authored dual range through
      // the fleet's real parser (rangePairToFeet — not mocked).
      expect(result.payload.featureDescription).toBe(
        'Ranged attack with the caught missile — normal range 20 ft, long range 60 ft — dealing 1d6 + DEX modifier Piercing damage on a hit.',
      );
      expect(result.payload.description).toBe(
        'You reduced the damage to 0 and caught the missile. You expend 1 ki points to make a ranged attack with it.',
      );
      // W10(a): opening the picker spends NOTHING (the landed spend-on-confirm law).
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('confirm spends ki EXACTLY ONCE and fires the attack with the book proficiency semantics (DEX + PB) vs AC', async () => {
      const ps = makeMonkPlayerStats();
      const result = await handle(makeMissileAction(), ps, campaignName, null);

      // d20(12) + 5 (DEX modifier + proficiency_bonus) = 17 vs AC 15 → HIT;
      // damage 1d6 + 2 = 7 Piercing (the caught missile's type — #623 idiom).
      const outcome = await result.payload.onTargetSelected('Goblin');

      // The attack bonus IS the book-fixed counting through the lane's
      // expression vocabulary — proficiency included ("with proficiency,
      // regardless of your weapon proficiencies").
      expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('DEX modifier + proficiency_bonus', ps);
      expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);

      // ki spent EXACTLY ONCE (the landed #864 pay leg): bucket 3 − 1 = 2.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('MonkHero', 'ki_points', 2, campaignName);

      // The damage lands on the target with the missile's type.
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'Goblin',
        7,
        ['Piercing'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'MonkHero' },
      );

      // The full audit row (every automation logs the event details).
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'MonkHero',
        abilityName: 'Deflect Missiles',
        targetName: 'Goblin',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(12) + 5 = 17 vs AC 15 — HIT; Goblin took 7 Piercing damage (1d6 + DEX modifier = 7).',
      }));

      // The outcome popup rides the host's landed confirm-leg transport.
      expect(outcome.type).toBe('popup');
      expect(outcome.payload.description).toBe('Deflect Missiles: The caught missile hits Goblin for 7 Piercing damage.');

      // No save model on this leg — the save lane is never consulted.
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    });

    it('the campaign log row folds the raw bracketed token — ruling 6.6(1): the resolved copy, never the show-your-work token', async () => {
      // The disk row's AUTHORED face (public/data/classes.json —
      // '1d[martial_arts_die] + DEX modifier'): logs are read by humans, so
      // the LOG row rides the SAME folded copy as the #51 display fold —
      // resolved values ('1d6 + DEX modifier'); the raw token never surfaces
      // in a campaign log row.
      automationService.resolveDiceExpression.mockReturnValue('6');
      const action = makeMissileAction({
        redirectAttack: { range: '20/60 ft.', damage: '1d[martial_arts_die] + DEX modifier' },
      });
      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(outcome.type).toBe('popup');
      // The strongest form: the exact resolved log row.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'MonkHero',
        abilityName: 'Deflect Missiles',
        targetName: 'Goblin',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(12) + 5 = 17 vs AC 15 — HIT; Goblin took 7 Piercing damage (1d6 + DEX modifier = 7).',
      }));
      // The token-absence assertion — the #51 display-fold idiom's twin on the
      // log row (redirect.test.js Q11 shape).
      const throwRow = logService.addEntry.mock.calls
        .map(([, entry]) => entry)
        .find(e => e.type === 'ability_use' && e.description?.includes('threw the caught missile'));
      expect(throwRow.description).not.toContain('[martial_arts_die]');
    });

    it('consults the book range bands: the long-range gate (60) and the normal band (20)', async () => {
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('MonkHero', 'Goblin', 60);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('MonkHero', 'Goblin', 20);
    });
  });

  describe('the damage-to-zero gate (the book verdict)', () => {
    // "If you reduce the damage to 0, you can catch the missile... If you catch
    // a missile in this way, you can spend 1 ki point to make a ranged attack"
    // — the ki-throw is gated on the reduction zeroing the damage; it never
    // fires independently.
    it('a reduction that does NOT zero the damage fires no throw leg — no modal, no ki spend, no rolls', async () => {
      // The reduction resolves to 5 against 10 damage → 5 remains.
      automationService.evaluateAutoExpression.mockImplementation((expr) => {
        if (expr === '2d10') return 5;
        if (expr === 'DEX modifier + proficiency_bonus') return 5;
        return '1d6 + 2';
      });

      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.modalName).toBeUndefined();
      expect(result.payload.description).toContain('Reduce damage by');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    });
  });

  describe('ki-exhaustion refusal (zero spend, honest face)', () => {
    it('an empty ki bucket refuses at open with the W13=A row + popup — zero spend, zero rolls', async () => {
      runtimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'ki_points' ? 0 : key === 'characters' ? [] : 3));

      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Deflect Missiles');
      expect(result.payload.description).toBe(
        'Deflect Missiles: You need 1 ki points to redirect force. You only have 0.',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      const rows = refusalRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual(expect.objectContaining({
        type: 'automation',
        automationType: 'deflect_missiles_refused',
        reason: 'resource_cost_unavailable',
        characterName: 'MonkHero',
        description: 'Deflect Missiles refused: you need 1 ki points to redirect force. You only have 0. Nothing spent.',
      }));
    });
  });

  describe('the corrupt-ki-bucket face (the landed guard idiom)', () => {
    it('a non-finite stored ki bucket FAILS CLOSED — defect-naming popup, console-only, zero rows, zero spend', async () => {
      runtimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'ki_points' ? 'not-a-number' : key === 'characters' ? [] : 3));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          'Deflect Missiles could not be used — its stored ki points counter is invalid. Nothing was spent.',
        );
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[damageReductionHandler] Refusing redirect spend — stored ki_points is not a finite number:',
          'MonkHero', 'not-a-number',
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
        // PP143 family law: the corrupt face is console-only — ZERO rows.
        expect(refusalRows()).toHaveLength(0);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('the no-field row keeps the honest decline (the #790 face)', () => {
    it('a redirect row with NO redirectAttack and NO save model declines — use logged, nothing spent', async () => {
      const action = makeMissileAction({ redirectAttack: undefined });
      delete action.automation.redirectAttack;

      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Damage reduced to 0');
      expect(result.modalName).toBeUndefined();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Deflect Missiles',
        description: 'MonkHero used Deflect Missiles to reduce damage to 0.',
      }));
    });
  });

  describe('range-band faces', () => {
    it('beyond the long range (70 ft > 60): refusal + out_of_range row, ZERO spend, zero rolls', async () => {
      armRange(70);
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      expect(result.type).toBe('modal');

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(outcome.type).toBe('popup');
      expect(outcome.payload.description).toBe(
        "Deflect Missiles: Goblin is beyond the missile's 60-foot long range. Nothing spent.",
      );
      const rows = refusalRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual(expect.objectContaining({
        reason: 'out_of_range',
        automationType: 'deflect_missiles_refused',
      }));
      // The refusal precedes the spend — the ki bucket is untouched.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('beyond normal but within long (30 ft): the throw rolls with DISADVANCE (two dice, lower) — rollD20 never fires', async () => {
      armRange(30);
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      const outcome = await result.payload.onTargetSelected('Goblin');

      // The band leg rolls TWO dice and keeps the lower (rollDisadvantage —
      // the existing primitive): 17/12 → 12 + 5 = 17 vs AC 15 → HIT.
      expect(diceRoller.rollDisadvantage).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(), 'Goblin', 7, ['Piercing'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'MonkHero' },
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(17, 12) + 5 = 17 vs AC 15 — HIT; Goblin took 7 Piercing damage (1d6 + DEX modifier = 7).',
      }));
      expect(outcome.payload.description).toBe('Deflect Missiles: The caught missile hits Goblin for 7 Piercing damage.');
    });

    it('a lone 20 among the disadvantage pair is NOT a critical — the USED die is the lower one', async () => {
      // Mutant-discriminating for the crit check: keying on ANY die in the pair
      // (rolls.some(die => die === 20)) would crit here; the used die is the
      // LOWER of the two (12), so the throw is a plain HIT.
      armRange(30);
      diceRoller.rollDisadvantage.mockReturnValue({ total: 12, rolls: [20, 12], label: 'disadvantage' });
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(diceRoller.rollExpressionDoubled).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6 + 2');
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(), 'Goblin', 7, ['Piercing'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'MonkHero' },
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(20, 12) + 5 = 17 vs AC 15 — HIT; Goblin took 7 Piercing damage (1d6 + DEX modifier = 7).',
      }));
      expect(outcome.payload.description).toBe('Deflect Missiles: The caught missile hits Goblin for 7 Piercing damage.');
    });

    it('a target with no known AC refuses honestly — target_ac_unknown row, ZERO spend (no fabricated verdict)', async () => {
      // Player combatSummary rows carry no ac (placeholder rows) — the service
      // lane cannot adjudicate a hit against an unknown AC (the fixpass#25
      // null-AC-coerces-to-miss class); it declines loudly instead.
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [{ name: 'AllyPC', type: 'player', currentHp: 30, maxHp: 50 }],
      });
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      expect(result.type).toBe('modal');

      const outcome = await result.payload.onTargetSelected('AllyPC');

      expect(outcome.type).toBe('popup');
      expect(outcome.payload.description).toBe(
        "Deflect Missiles: AllyPC's Armor Class is unknown — the missile cannot be resolved against it. Nothing spent.",
      );
      const rows = refusalRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual(expect.objectContaining({ reason: 'target_ac_unknown' }));
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });
  });

  describe('attack-outcome faces', () => {
    it('a natural 20 is a critical hit — the damage dice double (rollExpressionDoubled), flat roll never fires', async () => {
      diceRoller.rollD20.mockReturnValue(20);
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(diceRoller.rollExpressionDoubled).toHaveBeenCalledWith('1d6 + 2');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(), 'Goblin', 13, ['Piercing'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'MonkHero' },
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(20) + 5 = 25 vs AC 15 — CRITICAL HIT; Goblin took 13 Piercing damage (1d6 + DEX modifier = 13 (doubled)).',
      }));
      expect(outcome.payload.description).toBe('Deflect Missiles: The caught missile critically hits Goblin for 13 Piercing damage.');
    });

    it('a miss applies no damage — the honest MISS row + popup', async () => {
      diceRoller.rollD20.mockReturnValue(3); // 3 + 5 = 8 < AC 15
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'MonkHero threw the caught missile at Goblin. Attack d20(3) + 5 = 8 vs AC 15 — MISS; no damage.',
      }));
      expect(outcome.payload.description).toBe('Deflect Missiles: The caught missile misses Goblin.');
    });

    it('flat (non-dice) damage never doubles on a critical — no dice to double (RAW crit math)', async () => {
      const action = makeMissileAction({ redirectAttack: { range: '20/60 ft.', damage: '4 + 2' } });
      automationService.evaluateAutoExpression.mockImplementation((expr) => {
        if (expr === '2d10') return 20;
        if (expr === 'DEX modifier + proficiency_bonus') return 5;
        return 6; // '4 + 2' resolves flat — no dice
      });
      diceRoller.rollD20.mockReturnValue(20);
      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      await result.payload.onTargetSelected('Goblin');

      expect(diceRoller.rollExpressionDoubled).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(), 'Goblin', 6, ['Piercing'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'MonkHero' },
      );
    });
  });

  describe('confirm-leg guards + audit faces', () => {
    it('a null-target confirm never touches the bucket (FT-046 guard precedes the pay leg)', async () => {
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      const confirmResult = await result.payload.onTargetSelected(null);

      expect(confirmResult).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });

    it('picker-dwell drain: confirm re-gates the bucket fresh and refuses with the W13=A row — zero spend, zero rolls', async () => {
      // 3 at the handle-time gate, 0 by confirm (the landed #864 re-gate).
      let kiReads = 0;
      runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'ki_points') {
          kiReads += 1;
          return kiReads === 1 ? 3 : 0;
        }
        return key === 'characters' ? [] : 3;
      });
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      expect(result.type).toBe('modal');

      const outcome = await result.payload.onTargetSelected('Goblin');

      expect(outcome.type).toBe('popup');
      expect(outcome.payload.description).toBe(
        'Deflect Missiles: You need 1 ki points to redirect force. You only have 0.',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
      const rows = refusalRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual(expect.objectContaining({ reason: 'resource_cost_unavailable' }));
    });

    it('a cancelled pick (onSkip) logs the audit row and spends nothing', async () => {
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onSkip();

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Deflect Missiles',
        description: 'MonkHero used Deflect Missiles to reduce damage to 0 but chose not to throw the caught missile.',
      }));
    });
  });

  describe('open-time data-hole refusals (loud, zero spend)', () => {
    it('an unparseable range refuses with the automation_unresolvable row — the real parser, never a fabricated band', async () => {
      const action = makeMissileAction({ redirectAttack: { range: 'abc', damage: '1d6 + DEX modifier' } });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          "Deflect Missiles: The missile's range could not be resolved — no missile throw is possible. Nothing spent.",
        );
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({ reason: 'automation_unresolvable' }));
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('an unresolvable damage expression refuses with the automation_unresolvable row — zero spend', async () => {
      const action = makeMissileAction({ redirectAttack: { range: '20/60 ft.', damage: 'zzz garbage' } });
      automationService.evaluateAutoExpression.mockImplementation((expr) => {
        if (expr === '2d10') return 20;
        if (expr === 'DEX modifier + proficiency_bonus') return 5;
        return 'zzz garbage'; // not arithmetic, not dice
      });
      diceRoller.canRollExpression.mockReturnValue(false);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          "Deflect Missiles: The missile's damage could not be resolved — no missile throw is possible. Nothing spent.",
        );
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({ reason: 'automation_unresolvable' }));
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('no creatures on the board: the picker never opens — honest popup, zero spend', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
      const result = await handle(makeMissileAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Deflect Missiles: No creatures available to throw the caught missile at.',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });
});