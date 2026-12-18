// @maintained-by-ai 2026-10-15
// damageReductionHandler — REDIRECT lane of the damageReduction quint.
// Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates (requiresShield / requiresShieldOrWeapon) -> damageReductionHandler.test.js
//   - zero_on_success effect (Intervene Shield)                 -> damageReductionHandler.zero-on-success.test.js
//   - 'falling' trigger gate + reaction round latch (Slow Fall) -> damageReductionHandler.slow-fall.test.js
//   - flat/typed reduction, matchesTrigger, deflect heal logs  -> damageReductionHandler.normal.test.js
//   - THIS FILE: handleRedirect / executeRedirect / redirectSaveDc (the Focus-DC
//     lane — fixpass#615 replaced the fabricated 8+DEX+monkLevel+PB fallback with
//     the rules-authorized Monk's Focus DC, 8 + WIS + PB; getMonkLevel died with it).
//     fixpass#623: the redirect damage TYPE now threads from the triggering attack
//     (lastAttack.primaryDamageType) — the hardcoded ['Force'] is gone.
// Full-string pins here own deflectRedirect modal + executeRedirect log composition.
// Turn-based only; no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
  resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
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

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((damage, _success) => damage),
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

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

// Monk 5 (+1 Rogue), Dex +2, Wis +4, proficiency +3
// → redirectSaveDc Focus DC = 8 + 4 (WIS) + 3 (PB) = 15; martial arts die defaults to 4.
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
    inventory: { equipped: ['Shield'] },
    equipment: [{ name: 'Shield', armor_category: 'Shield' }],
    computedStats: { currentHp: 30, maxHp: 50 },
    ...overrides,
  };
}

// Redirect automations share a base shape; overrides MERGE, never replace.
function makeRedirectAction(overrides = {}) {
  return {
    name: 'Deflect Attacks',
    automation: {
      type: 'damage_reduction',
      reductionExpression: '2d10',
      redirect: true,
      redirectCost: { amount: 1, resource: 'focus_points' },
      ...overrides,
    },
  };
}

const goblinContext = () => ({
  creatures: [{ name: 'Goblin', type: 'enemy', currentHp: 7, maxHp: 7 }],
});

// Arm the save + damage stack executeRedirect delegates to.
function armRedirectExecution({ success = true, damageOnSave = 10 } = {}) {
  savePrompt.createSaveListener.mockReturnValue({
    promptId: 'test-prompt',
    promise: Promise.resolve({ success }),
  });
  applyDamage.computeDamageAfterSave.mockReturnValue(damageOnSave);
  applyDamage.applyDamageToTarget.mockResolvedValue({});
}

function setupBaseMocks() {
  automationService.evaluateAutoExpression.mockReturnValue(20);
  diceRoller.rollExpression.mockReturnValue({ total: 20, rolls: [20] });
  logService.addEntry.mockResolvedValue({});
  damageRollback.findLastAttack.mockResolvedValue({
    attackEvent: { targetName: 'MonkHero' },
    targetName: 'MonkHero',
    totalDamage: 10,
    damageTypes: ['Slashing'],
    // findLastAttack's canonical shape always synthesizes primaryDamageType
    // (damageRollback.js:38) — the redirect lane reads it (fixpass#623).
    primaryDamageType: 'Slashing',
  });
  damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
  applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 10 });
  runtimeState.getRuntimeValue.mockReturnValue(3);
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageReductionHandler - redirect flow', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setupBaseMocks();
  });

  describe('redirect when damage reduced to 0 (handleRedirect modal)', () => {
    it('returns deflectRedirect modal with full payload composition', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('deflectRedirect');
      expect(result.payload.title).toBe('Deflect Attacks — Redirect Force');
      expect(result.payload.confirmLabel).toBe('Redirect Force');
      expect(result.payload.confirmIcon).toBe('fa-bolt');
      expect(result.payload.description).toBe(
        'You reduced the damage to 0. You expend 1 focus points to redirect the force to a creature.',
      );
    });

    const exprCases = [
      { label: 'default', redirectDamage: undefined, expectedExpr: '2 * 4 + DEX modifier' },
      { label: 'authored redirectDamage', redirectDamage: '2d6 + DEX modifier', expectedExpr: '2d6 + DEX modifier' },
    ];
    for (const ec of exprCases) {
      it(`evaluates ${ec.label} redirect damage expression in executeRedirect`, async () => {
        runtimeState.getRuntimeValue.mockReturnValue(1);
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());
        armRedirectExecution();

        const ps = makeMonkPlayerStats();
        const action = makeRedirectAction({ redirectDamage: ec.redirectDamage });

        const result = await handle(action, ps, campaignName, null);
        await result.payload.onTargetSelected('Goblin');

        expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith(ec.expectedExpr, ps);
      });
    }

    // fixpass SESSION-23-artifact-632 EASY head #1 (the #414 class): the modal
    // copy IS the evaluated expression, verbatim — the authored row's expression
    // rides into featureDescription exactly as executeRedirect rolls it.
    // Mutant-discriminating: reverting featureDescription to the hand-composed
    // "2 × MA-die + Dexterity modifier" copy goes RED here (the authored
    // expression vanishes from the copy while the roll still uses it).
    it('modal copy carries the AUTHORED redirectDamage expression verbatim, never the default 2×MA-die copy', async () => {
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction({ redirectDamage: '3d6 + DEX modifier' }), makeMonkPlayerStats(), campaignName, null);

      expect(result.payload.featureDescription).toBe(
        'Target makes a DEX saving throw (DC 15) or takes 3d6 + DEX modifier Slashing damage.',
      );
    });

    it('uses custom saveDc when provided', async () => {
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      const ps = makeMonkPlayerStats();

      const result = await handle(makeRedirectAction({ saveDc: 17 }), ps, campaignName, null);

      expect(result.payload.featureDescription).toContain('DC 17');
    });

    // fixpass#615 mutant guard: the Focus DC is Wisdom-based (Monk's Focus law),
    // NOT the target-save DEX and NOT level-scaled. Both operands varied against
    // the base fixture (Dex 6 / Wis 1) so every wrong formula prints a distinct
    // number: DEX-driven 8+6+3=17, old fabricated 8+6+5+3=22 — only 8+1+3=12 is
    // the rules-authorized Focus DC.
    it('derives the Focus DC from Wisdom, not the DEX save ability (Monk Focus law)', async () => {
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      const ps = makeMonkPlayerStats({ abilities: [{ name: 'Dexterity', bonus: 6 }, { name: 'Wisdom', bonus: 1 }] });

      const result = await handle(makeRedirectAction(), ps, campaignName, null);

      expect(result.payload.featureDescription).toContain('DC 12');
    });

    it('maps combat creatures to modal targets (enemy HP from context, player HP from runtime)', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(3);
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'enemy', currentHp: 7, maxHp: 7 },
          { name: 'MonkHero', type: 'player', currentHp: 30, maxHp: 50 },
        ],
      });

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.payload.targets.map(t => t.name)).toEqual(['Goblin', 'MonkHero']);
      expect(result.payload.targets[0].currentHp).toBe(7);
      expect(result.payload.targets[0].maxHp).toBe(7);
      // Player rows take runtime HP, overriding the stale context values.
      expect(result.payload.targets[1].currentHp).toBe(3);
      expect(result.payload.targets[1].maxHp).toBe(3);
    });
  });

  describe('redirect - insufficient focus points', () => {
    it('returns popup and deducts nothing when player lacks required focus points', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(0);

      const action = makeRedirectAction({ redirectCost: { amount: 2, resource: 'focus_points' } });
      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Deflect Attacks');
      expect(result.payload.automation).toBe(action.automation);
      expect(result.payload.description).toBe(
        'Deflect Attacks: You need 2 focus points to redirect force. You only have 0.',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=A (unlogged-refusal family, tail-D): the pre-spend denial now carries
      // its fleet refusal row before the unchanged popup (token REUSED —
      // resource_cost_unavailable, W13=G12c; resource-agnostic because the
      // redirectCost resource is data-driven). The reduction's hp_change heal row
      // is a separate entry type and stays out of this census. Unfrozen clock ⇒
      // filtered count + objectContaining (the main lane's PP35 idiom).
      const refusalRows = logService.addEntry.mock.calls
        .map(([, entry]) => entry)
        .filter(e => e.type === 'automation');
      expect(refusalRows).toHaveLength(1);
      expect(refusalRows[0]).toEqual(expect.objectContaining({
        type: 'automation',
        automationType: 'deflect_attacks_refused',
        reason: 'resource_cost_unavailable',
        characterName: 'MonkHero',
        description: 'Deflect Attacks refused: you need 2 focus points to redirect force. You only have 0. Nothing spent.',
      }));
    });
  });

  describe('redirect - no creatures available', () => {
    it('returns popup when combat context has no creatures', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Deflect Attacks: No creatures available to redirect force to.',
      );
    });
  });

  describe('executeRedirect (onTargetSelected)', () => {
    for (const { success, damageOnSave } of [
      { success: false, damageOnSave: 10 },
      { success: true, damageOnSave: 5 },
    ]) {
      it(`computes and applies ${damageOnSave} Slashing damage (the fixture attack's type) when DEX save ${success ? 'succeeds' : 'fails'}`, async () => {
        runtimeState.getRuntimeValue.mockReturnValue(1);
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());
        armRedirectExecution({ success, damageOnSave });

        const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
        await result.payload.onTargetSelected('Goblin');

        // redirectDamage = 20 (numeric evaluation), delegated to computeDamageAfterSave.
        expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledWith(20, success, null);
        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
          expect.anything(),
          'Goblin',
          damageOnSave,
          ['Slashing'],
          { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
        );
      });
    }

    it('does not apply damage when damageOnSave is 0', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: true, damageOnSave: 0 });

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledWith(20, true, null);
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('handles null targetName gracefully', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected(null);

      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('deducts the focus point cost when the modal opens', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(3);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      // Cost is spent when the redirect offer is presented, before target choice.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'MonkHero',
        'focus_points',
        2,
        campaignName,
      );
    });

    it('creates save listener with the rules-authorized Focus DC (8 + WIS + PB)', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution();

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 15,
        actionName: 'Deflect Attacks',
      });
    });

    it('logs ability_use with exact redirect result description', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'MonkHero',
          abilityName: 'Deflect Attacks',
          targetName: 'Goblin',
          description: 'MonkHero redirected force to Goblin. Goblin failed DEX save (DC 15) and took 10 Slashing damage (2 * 4 + DEX modifier = 20).',
        }),
      );
    });
  });

  // fixpass#623 (artifact head #5): the redirect damage type threads from the
  // triggering attack (2024 PHB p.103: "The damage is the same type dealt by
  // the attack"). Mutant-discriminating: reverting executeRedirect to the
  // hardcoded ['Force'], passing the whole damageTypes array, or reading
  // damageTypes[0] instead of primaryDamageType each goes RED here.
  describe('redirect damage type follows the triggering attack (fixpass#623)', () => {
    function armAttackTypeStamp(overrides = {}) {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'MonkHero' },
        targetName: 'MonkHero',
        totalDamage: 10,
        damageTypes: ['Fire'],
        primaryDamageType: 'Fire',
        ...overrides,
      });
    }

    it('Deflect Energy lane: a Fire attack redirects as Fire end-to-end (modal copy + applied type + log), never Force', async () => {
      armAttackTypeStamp();
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });

      const result = await handle(makeRedirectAction({ trigger: 'any_damage' }), makeMonkPlayerStats(), campaignName, null);

      expect(result.payload.featureDescription).toContain('Fire damage');
      await result.payload.onTargetSelected('Goblin');

      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'Goblin',
        10,
        ['Fire'],
        { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
      );
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          abilityName: 'Deflect Attacks',
          description: 'MonkHero redirected force to Goblin. Goblin failed DEX save (DC 15) and took 10 Fire damage (2 * 4 + DEX modifier = 20).',
        }),
      );
    });

    it('multi-type attack: the redirect takes the primary damage type, not the whole array (pick-at-dispatch judgment)', async () => {
      // The stamp law (applyDamage.js buildLastAttackUpdate) keeps
      // primaryDamageType = damageTypes[0] on the primary hit; the redirect is
      // ONE new instance and deals the primary type only — secondary types are
      // not duplicated onto it.
      armAttackTypeStamp({ totalDamage: 14, damageTypes: ['Piercing', 'Fire'], primaryDamageType: 'Piercing' });
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });

      const result = await handle(makeRedirectAction({ trigger: 'bludgeoning_piercing_slashing_damage' }), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'Goblin',
        10,
        ['Piercing'],
        { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
      );
    });

    it('spell-save stamp (no damageTypes array): the redirect takes the stamp damageType via primaryDamageType', async () => {
      // findLastAttack surfaces a spell-save stamp's damageType as
      // primaryDamageType with damageTypes [] — the reachable shape that rules
      // out reading damageTypes[0] (a save-based fire spell would otherwise
      // redirect as untyped).
      armAttackTypeStamp({ damageTypes: [] });
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });

      const result = await handle(makeRedirectAction({ trigger: 'any_damage' }), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'Goblin',
        10,
        ['Fire'],
        { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
      );
    });
  });

  describe('redirect - damage calculation (evaluate → roll → apply)', () => {
    const damageCalcTests = [
      { name: 'numeric result', redirectDamage: '12', evaluateResult: 12, rollResult: undefined, expectedDamage: 12 },
      { name: 'dice expression', redirectDamage: '2d6', evaluateResult: '2d6', rollResult: { total: 8, rolls: [3, 5] }, expectedDamage: 8 },
      { name: 'failed dice roll', redirectDamage: '2d6', evaluateResult: '2d6', rollResult: null, expectedDamage: 0 },
    ];

    for (const dct of damageCalcTests) {
      it(`uses ${dct.name} for redirect damage`, async () => {
        runtimeState.getRuntimeValue.mockReturnValue(1);
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());
        // First evaluation is the reduction expression (20 ≥ 10 damage → full reduce → redirect).
        automationService.evaluateAutoExpression
          .mockReturnValueOnce(20)
          .mockReturnValue(dct.evaluateResult);
        diceRoller.rollExpression.mockReturnValue(dct.rollResult ?? null);
        savePrompt.createSaveListener.mockReturnValue({
          promptId: 'test-prompt',
          promise: Promise.resolve({ success: true }),
        });
        // Pass-through so the real redirect total flows to applyDamageToTarget.
        applyDamage.computeDamageAfterSave.mockImplementation((damage) => damage);
        applyDamage.applyDamageToTarget.mockResolvedValue({});

        const result = await handle(makeRedirectAction({ redirectDamage: dct.redirectDamage }), makeMonkPlayerStats(), campaignName, null);
        await result.payload.onTargetSelected('Goblin');

        if (dct.expectedDamage > 0) {
          expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
            expect.anything(),
            'Goblin',
            dct.expectedDamage,
            ['Slashing'],
            { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
          );
        } else {
          expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        }

        if (typeof dct.evaluateResult === 'number') {
          expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        } else {
          expect(diceRoller.rollExpression).toHaveBeenCalledWith(dct.evaluateResult);
        }
      });
    }
  });

  describe('redirect - onSkip callback', () => {
    it('logs when player skips redirect', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onSkip();

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'MonkHero',
          abilityName: 'Deflect Attacks',
          description: 'MonkHero used Deflect Attacks to reduce damage to 0 but chose not to redirect force.',
        }),
      );
    });
  });

  describe('redirect - Focus DC carries no Monk-level term (fixpass#615)', () => {
    it('handles playerStats with no class_levels (DC stays 8 + WIS + PB, not NaN)', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: true, damageOnSave: 10 });

      // The Focus DC (8 + WIS + PB) has no level term — a missing class_levels
      // cannot perturb it (the retired fallback's getMonkLevel leg is gone).
      const ps = makeMonkPlayerStats({ class: {} });
      const result = await handle(makeRedirectAction(), ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.featureDescription).toContain('DC 15');
      await result.payload.onTargetSelected('Goblin');
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(),
        'Goblin',
        10,
        ['Slashing'],
        { campaignName, characters: expect.anything(), ignoreResistance: false, attackerName: 'MonkHero' },
      );
    });
  });
});
