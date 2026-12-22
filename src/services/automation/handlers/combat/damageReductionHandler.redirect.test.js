// @maintained-by-ai 2026-12-19
// damageReductionHandler — REDIRECT lane of the damageReduction quint.
// Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates (requiresShield / requiresShieldOrWeapon) -> damageReductionHandler.test.js
//   - zero_on_success effect (Intervene Shield)                 -> damageReductionHandler.zero-on-success.test.js
//   - 'falling' trigger gate + reaction round latch (Slow Fall) -> damageReductionHandler.slow-fall.test.js
//   - flat/typed reduction, matchesTrigger, deflect heal logs  -> damageReductionHandler.normal.test.js
//   - redirectAttack dispatch (handleRedirect) + the missile-throw leg
//     (handleRedirectAttack / executeMissileThrow, 2014 ki→ranged attack)
//     -> damageReductionHandler.missile-throw.test.js
//   - THIS FILE: handleRedirect / executeRedirect (the redirect-save lane —
//     fixpass#615 replaced the fabricated 8+DEX+monkLevel+PB fallback with the
//     rules-authorized Monk's Focus DC, 8 + WIS + PB. Q11 (owner ruling
//     2026-12-19, D=Y) made the DC DATA-DRIVEN: the 2024 Deflect Attacks /
//     Deflect Energy rows author saveDc:'ability' + saveAbility:'WIS' (the
//     Quivering-Palm/CLA-277 contract shape), resolved by the REAL buildSaveDc
//     (partial-mock idiom — the CLA-277 sibling file), and the code-side
//     8+WIS+PB default is retired (no dual reader). #725/Q11 5e branch: the
//     5e Deflect Missiles row — the 2014 ki→ranged-attack mechanic has no
//     saving throw — carries NO save model; since B1-2 (2026-12-20) it
//     DECLARES the 2014 ki→ranged-attack leg (redirectAttack) and rides the
//     missile-throw modal (the pre-declaration decline face is gone — a row
//     authoring NEITHER model still declines, pinned in .missile-throw.test.js.)
//     fixpass#623: the redirect damage TYPE now threads from the triggering attack
//     (lastAttack.primaryDamageType) — the hardcoded ['Force'] is gone.
//     Q14 corrupt-face extension (owner ruling 2026-12-19): handleRedirect's
//     resource-cost gate is validate-first — the #708/PP143 {ok:false,
//     corrupt:true} idiom; a non-finite stored bucket FAILS CLOSED with a
//     defect-naming popup, zero writes, zero campaign rows.
//     W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 6 — the
//     #821 fleet pattern): the Focus/Ki spend moved handle()→confirm
//     (payRedirectCostOnConfirm re-gates the bucket fresh at confirm, riding
//     the landed resolveRedirectCost validate-first guard) — a cancelled pick
//     spends nothing; the confirm leg refuses honestly on dwell-drain /
//     corrupt bucket with zero spend.
//     #1031 (ledger #9 ruling (c), extending #954/ruling 6.6(1)): the
//     save-model leg folds the row's bracketed '[martial_arts_die]' token in
//     the LOG and the DISPLAY TOGETHER — the missile-throw leg's landed fold
//     (handleRedirectAttack) is the existing standard, reused not
//     re-implemented; the 2024 disk rows normalized from the bare
//     'martial_arts_die' name to the bracketed shape in the same change
//     (data + code together; the roll still evaluates the RAW expression —
//     only the human-facing copy folds).
// Full-string pins here own deflectRedirect modal + executeRedirect log composition.
// Turn-based only; no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
  resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  // BATCH-3 (:1110) additive: the redirectAttack missile-throw leg resolves
  // through these canonical d20/dice primitives — carried so the handler's
  // static imports bind (the leg itself is pinned in .missile-throw.test.js).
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

// Q11 partial mock (the CLA-277 quiveringPalmHandler.saveDc.test.js idiom):
// createSaveListener is stubbed (interactive lane), buildSaveDc stays REAL so
// the redirect DC under test comes from the actual resolver + the row's
// authored contract — never a re-implemented mock arithmetic.
vi.mock('../../common/savePrompt.js', async (importOriginal) => ({
  ...(await importOriginal()),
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
// → Q11: the redirect DC is DATA-DRIVEN — the row's authored Monk's Focus
//   contract (saveDc:'ability' + saveAbility:'WIS') resolves through the REAL
//   buildSaveDc to 8 + 4 (WIS) + 3 (PB) = 15.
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
// Q11: the base carries the 2024 row's AUTHORED save model (redirectSave +
// redirectDamage + the Monk's Focus DC contract) — the handler's save-model
// gate requires redirectSave + redirectDamage, and the DC resolves through
// the real buildSaveDc off the row's contract (never a code default).
// #1031 (ledger #9 ruling (c)): the base mirrors the NORMALIZED 2024 disk
// rows — the bracketed '[martial_arts_die]' token shape (the missile-throw
// leg's vocabulary), which the save-model leg now folds for log + display.
function makeRedirectAction(overrides = {}) {
  return {
    name: 'Deflect Attacks',
    automation: {
      type: 'damage_reduction',
      reductionExpression: '2d10',
      redirect: true,
      redirectCost: { amount: 1, resource: 'focus_points' },
      redirectSave: 'DEX',
      redirectDamage: '2 * [martial_arts_die] + DEX modifier',
      saveDc: 'ability',
      saveAbility: 'WIS',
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

    // Q11: the code-side redirectDamage default ('2 * MA-die + DEX modifier')
    // is RETIRED — the save-model gate requires the row to author it, so only
    // the authored-expression face remains (the no-save-model face is pinned
    // against the REAL 5e disk row in the Q11 describes below).
    const exprCases = [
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
    // copy IS the evaluated expression — the authored row's expression rides
    // into featureDescription exactly as executeRedirect rolls it (#1031: the
    // copy rides the FOLDED expression — a no-op byte-identical replace for a
    // token-free expression like this one; the token face is pinned below).
    // Mutant-discriminating: a hand-composed "2 × MA-die + Dexterity modifier"
    // copy goes RED here (the authored expression vanishes from the copy while
    // the roll still uses it). Q11: the save type likewise rides the row's
    // authored redirectSave ('DEX' on this fixture — the CON discriminator pin
    // below goes RED on a hardcoded 'DEX').
    it('modal copy carries the AUTHORED redirectDamage expression verbatim', async () => {
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction({ redirectDamage: '3d6 + DEX modifier' }), makeMonkPlayerStats(), campaignName, null);

      expect(result.payload.featureDescription).toBe(
        'Target makes a DEX saving throw (DC 15) or takes 3d6 + DEX modifier Slashing damage.',
      );
    });

    // #1031 (ledger #9 ruling (c), extending #954/ruling 6.6(1)): the DISPLAY
    // copy folds the raw bracketed token too — log + display fold TOGETHER
    // (the missile-throw leg's landed fold is the existing standard). The disk
    // rows author '2 * [martial_arts_die] + DEX modifier' (public/data/2024/
    // classes.json — normalized in the same change); the fixture Monk 5
    // resolves to d6 (the resolver's own behavior is pinned in
    // automationExpressions.test.js — here the handler's display fold is the
    // unit under test, the missile-throw.test.js log-fold twin).
    it('the modal display copy folds the raw bracketed token — log + display fold TOGETHER (ruling 6.6(1))', async () => {
      automationService.resolveDiceExpression.mockReturnValue('6');
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      // The strongest form: the exact resolved modal copy.
      expect(result.payload.featureDescription).toBe(
        'Target makes a DEX saving throw (DC 15) or takes 2 * 6 + DEX modifier Slashing damage.',
      );
      // The token-absence assertion — the raw token never surfaces in
      // player-facing copy (missile-throw.test.js idiom).
      expect(result.payload.featureDescription).not.toContain('[martial_arts_die]');
    });

    it('uses custom saveDc when provided', async () => {
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      const ps = makeMonkPlayerStats();

      const result = await handle(makeRedirectAction({ saveDc: 17 }), ps, campaignName, null);

      expect(result.payload.featureDescription).toContain('DC 17');
    });

    // fixpass#615 mutant guard (Q11: now through the row's AUTHORED ability
    // contract — saveAbility:'WIS' — resolved by the REAL buildSaveDc): the
    // Focus DC is Wisdom-based (Monk's Focus law), NOT the target-save DEX and
    // NOT level-scaled. Both operands varied against the base fixture (Dex 6 /
    // Wis 1) so every wrong formula prints a distinct number: DEX-driven
    // 8+6+3=17, old fabricated 8+6+5+3=22 — only 8+1+3=12 is the
    // rules-authorized Focus DC.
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

  // Q14 corrupt-face extension (owner ruling 2026-12-19): the resource-cost
  // gate's validate-first NaN guard — the #708/PP143 {ok:false, corrupt:true}
  // idiom. Pre-fix the inline `currentResource < cost` gate FAILED OPEN on a
  // corrupt bucket: NaN < cost is false, the comparison passed, and the spend
  // wrote NaN−cost into the runtime store. Post-fix: FAILS CLOSED — loud
  // console.error, defect-naming popup, zero writes, zero campaign rows (a
  // corrupt store is NOT an exhaustion face: no resource_cost_unavailable row,
  // never a fabricated "You only have NaN" row).
  describe('redirect - corrupt resource bucket (validate-first, fails closed)', () => {
    it.each([
      ['focus_points', 'focus points'],
      ['ki_points', 'ki points'],
    ])('a non-finite stored %s bucket refuses with the defect named for that resource', async (resource, humanized) => {
      // Only the resource bucket is corrupt; every other runtime read (the
      // heal-log HP truth) stays finite so the flow reaches the cost gate.
      runtimeState.getRuntimeValue.mockImplementation((name, key) => (key === resource ? 'not-a-number' : 3));
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeRedirectAction({ redirectCost: { amount: 1, resource } });
        const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Deflect Attacks');
        expect(result.payload.automation).toBe(action.automation);
        expect(result.payload.description).toBe(
          `Deflect Attacks could not be used — its stored ${humanized} counter is invalid. Nothing was spent.`,
        );
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          `[damageReductionHandler] Refusing redirect spend — stored ${resource} is not a finite number:`,
          'MonkHero', 'not-a-number',
        );
        // Face-D: zero writes — the NaN−cost spend never runs.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // Zero refusal rows: the corrupt face is console-only (PP143 family
        // law). The reduction's own hp_change heal row (applyDeflectHeal ran
        // before the redirect gate) is a separate entry type and stays out of
        // this census.
        const refusalRows = logService.addEntry.mock.calls
          .map(([, entry]) => entry)
          .filter(e => e.type === 'automation');
        expect(refusalRows).toHaveLength(0);
      } finally {
        consoleErrorSpy.mockRestore();
      }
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

    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 6 — the
    // #821 fleet pattern): the old spend-at-open pin ('deducts the focus
    // point cost when the modal opens') FLIPPED here — the cancelled-pick
    // face. Opening the picker spends NOTHING, and a cancelled pick (onSkip)
    // still spends NOTHING (the pre-picker waste class this fix removes).
    // Mutant-discriminating: restoring the pre-fix handle-time decrement goes
    // RED at the open leg.
    it('spends nothing when the picker opens and nothing when the pick is cancelled (W10(a))', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(3);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);

      // The picker opening spends nothing — the ONE spend lives at confirm.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

      // A cancelled pick commits only the audit row — still zero spend.
      await result.payload.onSkip();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          abilityName: 'Deflect Attacks',
          description: 'MonkHero used Deflect Attacks to reduce damage to 0 but chose not to redirect force.',
        }),
      );
    });

    // The confirm face: open (zero spend) → confirm → the bucket is re-read
    // fresh and decremented EXACTLY ONCE. Mutant-discriminating: a confirm
    // leg that never spends goes RED on the toHaveBeenCalledTimes(1) leg;
    // a handle-time spend left behind goes RED on the open-leg zero-spend
    // assertion.
    it('spends exactly once at confirm, re-reading the bucket fresh (W10(a))', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(3);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution();

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

      await result.payload.onTargetSelected('Goblin');

      // ONE decrement at confirm: bucket 3 − cost 1 = 2, keyed by the row's
      // data-driven resource, scoped to the campaign.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'MonkHero',
        'focus_points',
        2,
        campaignName,
      );
    });

    // W10(a) confirm re-gate (BATCH 5 item 6): the picker-dwell faces — the
    // bucket passes the handle-time gate, then changes before confirm. The
    // confirm leg re-reads fresh through resolveRedirectCost (the landed
    // #810 validate-first guard rides the re-read) and refuses honestly with
    // ZERO spend — the spent-before-pick waste class cannot recur.
    describe('redirect - W10(a) confirm re-gate (picker-dwell faces)', () => {
      // focus_points reads are counted: the handle-time gate reads once, the
      // confirm re-gate reads once more (the only focus_points getRuntimeValue
      // readers in the flow — resolveRedirectCost).
      function stubBucketAcrossDwell(handleValue, confirmValue) {
        let focusReads = 0;
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
          if (key === 'focus_points') {
            focusReads += 1;
            return focusReads === 1 ? handleValue : confirmValue;
          }
          return 3;
        });
      }

      it('picker-dwell drain: confirm refuses with the W13=A row + popup, zero spend', async () => {
        stubBucketAcrossDwell(1, 0);
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());

        const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
        expect(result.type).toBe('modal');

        const confirmResult = await result.payload.onTargetSelected('Goblin');

        expect(confirmResult.type).toBe('popup');
        expect(confirmResult.payload.description).toBe(
          'Deflect Attacks: You need 1 focus points to redirect force. You only have 0.',
        );
        // Zero spend — the confirm refusal sits before the decrement.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // W13=A honest row (token REUSED — resource_cost_unavailable).
        const refusalRows = logService.addEntry.mock.calls
          .map(([, entry]) => entry)
          .filter(e => e.type === 'automation');
        expect(refusalRows).toHaveLength(1);
        expect(refusalRows[0]).toEqual(expect.objectContaining({
          type: 'automation',
          automationType: 'deflect_attacks_refused',
          reason: 'resource_cost_unavailable',
          characterName: 'MonkHero',
          description: 'Deflect Attacks refused: you need 1 focus points to redirect force. You only have 0. Nothing spent.',
        }));
        // The refusal is terminal — no redirect executed.
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      });

      it('picker-dwell corruption: confirm refuses console-only — zero rows, zero spend', async () => {
        // Finite at the handle-time gate, corrupt by confirm — the
        // validate-first NaN guard must fail the confirm leg CLOSED (the
        // #810 semantics ride the re-read; NaN < cost is false = fail-open).
        stubBucketAcrossDwell(3, 'not-a-number');
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());

        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
          expect(result.type).toBe('modal');

          const confirmResult = await result.payload.onTargetSelected('Goblin');

          expect(confirmResult.type).toBe('popup');
          expect(confirmResult.payload.description).toBe(
            'Deflect Attacks could not be used — its stored focus points counter is invalid. Nothing was spent.',
          );
          expect(consoleErrorSpy).toHaveBeenCalledWith(
            '[damageReductionHandler] Refusing redirect spend — stored focus_points is not a finite number:',
            'MonkHero', 'not-a-number',
          );
          // PP143 family law: ZERO campaign rows on the corrupt face.
          const refusalRows = logService.addEntry.mock.calls
            .map(([, entry]) => entry)
            .filter(e => e.type === 'automation');
          expect(refusalRows).toHaveLength(0);
          // Zero writes, zero redirect.
          expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
          expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        } finally {
          consoleErrorSpy.mockRestore();
        }
      });

      // FT-046 slice-then-gate (the radianceOfDawnHandler #821 shape): a
      // null-target confirm never touches the bucket — the guard precedes the
      // pay leg (the energyRedirection twin's onTargetSelected null guard,
      // reactionDamageHandler.js:1578).
      it('null-target confirm spends nothing (FT-046 guard precedes the pay leg)', async () => {
        runtimeState.getRuntimeValue.mockReturnValue(3);
        damageUtils.getCombatContext.mockResolvedValue(goblinContext());

        const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
        const confirmResult = await result.payload.onTargetSelected(null);

        expect(confirmResult).toBeNull();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      });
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

    // #1031 (ledger #9 ruling (c), extending #954/ruling 6.6(1)): the LOG row
    // carries the FOLDED expression — the bracketed '[martial_arts_die]' token
    // resolved to the fixture Monk's die (d6 at L5, the same resolution the
    // missile-throw lane pins), never the raw token. The OLD pin asserted the
    // raw-token echo '(2 * martial_arts_die + DEX modifier = 20)' — FLIPPED
    // here (the honest post-fold behavior; never deleted-to-pass).
    it('logs ability_use with exact redirect result description (token folded — ruling 6.6(1))', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });
      automationService.resolveDiceExpression.mockReturnValue('6');

      const result = await handle(makeRedirectAction(), makeMonkPlayerStats(), campaignName, null);
      await result.payload.onTargetSelected('Goblin');

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'MonkHero',
          abilityName: 'Deflect Attacks',
          targetName: 'Goblin',
          description: 'MonkHero redirected force to Goblin. Goblin failed DEX save (DC 15) and took 10 Slashing damage (2 * 6 + DEX modifier = 20).',
        }),
      );
      // The token-absence assertion — the #51 display-fold idiom's twin on
      // the log row (missile-throw.test.js shape).
      const redirectRow = logService.addEntry.mock.calls
        .map(([, entry]) => entry)
        .find(e => e.type === 'ability_use' && e.description?.includes('redirected force'));
      expect(redirectRow.description).not.toContain('[martial_arts_die]');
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
      // #1031: the log row folds the bracketed token (ruling 6.6(1) extension
      // — the missile-throw leg's landed fold is the standard).
      automationService.resolveDiceExpression.mockReturnValue('6');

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
          description: 'MonkHero redirected force to Goblin. Goblin failed DEX save (DC 15) and took 10 Fire damage (2 * 6 + DEX modifier = 20).',
        }),
      );
      // The token-absence guard on the log row (the #51 display-fold twin).
      const fireRow = logService.addEntry.mock.calls
        .map(([, entry]) => entry)
        .find(e => e.type === 'ability_use' && e.description?.includes('redirected force'));
      expect(fireRow.description).not.toContain('[martial_arts_die]');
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

      // The Focus DC has no level term — Q11: it comes from the row's authored
      // ability contract (8 + WIS + PB via the real buildSaveDc), so a missing
      // class_levels cannot perturb it (the retired fallback's getMonkLevel leg
      // is gone; the code-side derivation died with Q11).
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

  // ── Q11 (owner ruling 2026-12-19, D=Y): the data-driven DC face + the 5e
  // branch face — disk-anchored (the CLA-277 quiveringPalmHandler.saveDc.test.js
  // idiom): the real rows ride through the real buildSaveDc end-to-end. ──

  describe('Q11 data-driven DC — the real 2024 disk rows', () => {
    const classes2024 = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../../public/data/2024/classes.json'), 'utf8')
    );
    const monk2024 = classes2024.find(c => c.name === 'Monk');
    const deflectAttacks2024 = monk2024.class_levels.flatMap(l => l.features).find(f => f.name === 'Deflect Attacks');
    const deflectEnergy2024 = monk2024.class_levels.flatMap(l => l.features).find(f => f.name === 'Deflect Energy');

    it('both Deflect rows author the ability DC contract (saveDc ability + saveAbility WIS)', () => {
      expect(deflectAttacks2024.automation.saveDc).toBe('ability');
      expect(deflectAttacks2024.automation.saveAbility).toBe('WIS');
      expect(deflectEnergy2024.automation.saveDc).toBe('ability');
      expect(deflectEnergy2024.automation.saveAbility).toBe('WIS');
    });

    // #1031 (ledger #9 ruling (c)): the 2024 disk rows author the BRACKETED
    // token shape — the missile-throw leg's vocabulary ('1d[martial_arts_die]
    // + DEX modifier' on the 5e Deflect Missiles row) — normalized from the
    // bare 'martial_arts_die' name in the same change. The save-model leg's
    // log + display fold of the token is pinned above (ruling 6.6(1)).
    it('both Deflect rows author the bracketed [martial_arts_die] token shape', () => {
      expect(deflectAttacks2024.automation.redirectDamage).toBe('2 * [martial_arts_die] + DEX modifier');
      expect(deflectEnergy2024.automation.redirectDamage).toBe('2 * [martial_arts_die] + DEX modifier');
    });

    it('the real buildSaveDc resolves the disk contract to 8 + WIS + PB (15)', () => {
      const ps = makeMonkPlayerStats();
      expect(savePrompt.buildSaveDc(deflectAttacks2024.automation, ps)).toBe(15);
      expect(savePrompt.buildSaveDc(deflectEnergy2024.automation, ps)).toBe(15);
    });

    it('end-to-end: the disk Deflect Attacks row rides the modal at DC 15 into the save listener', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution();

      const action = { name: 'Deflect Attacks', automation: deflectAttacks2024.automation };
      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.featureDescription).toContain('DC 15');
      await result.payload.onTargetSelected('Goblin');
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 15,
      }));
    });
  });

  describe('Q11 5e branch — the disk row declares the 2014 ki→ranged-attack model (redirectAttack)', () => {
    const classes5e = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../../public/data/classes.json'), 'utf8')
    );
    const deflectMissiles5e = classes5e.find(c => c.name === 'Monk').class_levels
      .flatMap(l => l.features).find(f => f.name === 'Deflect Missiles');

    it('the disk 5e row carries the 2014 ki-to-ranged-attack shape — NO redirect save model, WITH the redirectAttack declaration', () => {
      expect(deflectMissiles5e.automation.redirect).toBe(true);
      expect(deflectMissiles5e.automation.redirectCost).toEqual({ resource: 'ki_points', amount: 1 });
      expect(deflectMissiles5e.automation.redirectSave).toBeUndefined();
      expect(deflectMissiles5e.automation.redirectDamage).toBeUndefined();
      expect(deflectMissiles5e.automation.saveDc).toBeUndefined();
      // B1-2 (2026-12-20) data declaration — the byte-shape the missile-throw
      // leg consumes (rangePairToFeet dual notation + the token damage face).
      expect(deflectMissiles5e.automation.redirectAttack).toEqual({
        range: '20/60 ft.',
        damage: '1d[martial_arts_die] + DEX modifier',
      });
    });

    it('reduced to 0: the row rides the missile-throw leg — the Throw Missile modal opens, nothing spent at open', async () => {
      // The 5e trigger is ranged_weapon_attack_hit — the stamp must carry
      // weaponType 'ranged' (matchesTrigger).
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'MonkHero', weaponType: 'ranged' },
        targetName: 'MonkHero',
        totalDamage: 10,
        damageTypes: ['Piercing'],
        primaryDamageType: 'Piercing',
      });
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      // #51 (wave 77): the display copy folds the row's raw bracketed
      // martial-arts-die token to the character's resolved die. The fixture
      // Monk 5 resolves to d6 (the 5e ladder L5-10); the resolver's own
      // behavior is pinned in automationExpressions.test.js — here the
      // handler's display fold is the unit under test.
      automationService.resolveDiceExpression.mockReturnValue('6');

      const action = { name: 'Deflect Missiles', automation: deflectMissiles5e.automation };
      const result = await handle(action, makeMonkPlayerStats(), campaignName, null);

      // B1-2: the redirectAttack declaration routes the row to the attack leg —
      // the pre-declaration plain reduced-to-0 popup/decline is gone.
      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('deflectRedirect');
      expect(result.payload.title).toBe('Deflect Missiles — Throw Missile');
      // #51 (wave 77): the RESOLVED copy — the raw '[martial_arts_die]' token
      // is folded to the character's die (1d6), never surfaced raw in
      // player-facing copy.
      expect(result.payload.featureDescription).toBe(
        'Ranged attack with the caught missile — normal range 20 ft, long range 60 ft — dealing 1d6 + DEX modifier Piercing damage on a hit.',
      );
      expect(result.payload.featureDescription).not.toContain('[martial_arts_die]');
      // W10(a) spend-on-confirm: the OPEN face spends nothing, and the decline
      // use-row no longer fires (the leg defers its ability_use row to the
      // modal's resolution — the missile-throw lane pins it there).
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
        description: 'MonkHero used Deflect Missiles to reduce damage to 0.',
      }));
    });
  });

  describe('Q11 save-type data-driven face — the row redirectSave, never a hardcoded DEX', () => {
    it('a CON-save row composes CON into the modal copy, the save listener, and the log', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      damageUtils.getCombatContext.mockResolvedValue(goblinContext());
      armRedirectExecution({ success: false, damageOnSave: 10 });

      const result = await handle(makeRedirectAction({ redirectSave: 'CON' }), makeMonkPlayerStats(), campaignName, null);

      expect(result.payload.featureDescription).toContain('CON saving throw');
      await result.payload.onTargetSelected('Goblin');
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveType: 'CON' }));
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        description: expect.stringContaining('failed CON save (DC 15)'),
      }));
    });
  });
});
