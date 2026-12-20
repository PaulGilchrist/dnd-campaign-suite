// @maintained-by-ai 2026-10-15
// CLA-315: Slow Fall — 'falling' matcher arm (matchesTrigger), gateFallingReaction,
// and the _Slow_Fall_usedRound reaction latch lane of the damageReduction quint.
// Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates (requiresShield / requiresShieldOrWeapon)  -> damageReductionHandler.test.js
//   - zero_on_success effect (Intervene Shield)                  -> damageReductionHandler.zero-on-success.test.js
//   - non-falling matchesTrigger table, deflect heal/log/popup  -> damageReductionHandler.normal.test.js
//   - damage-reduced-to-0 redirect modal (redirect / executeRedirect / redirectSaveDc) -> damageReductionHandler.redirect.test.js
//   - redirectAttack missile-throw leg (2014 ki→ranged attack) -> damageReductionHandler.missile-throw.test.js
//   - THIS FILE: triggerRefusal falling-vs-generic wording, falling trigger gate,
//     reaction round latch (stamp / same-round refusal / re-arm), latch never stamped
//     for non-falling triggers. Latch is cleared at round-wrap by initiative.jsx /
//     navigationHandlers.js (covered there). Live producer: combat/fallDamage.js
//     stamps trigger:'falling' on both the lastAttack header and attackEvent.
// Turn-based only; no game timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

// ── Imports ────────────────────────────────────────────────────

import { handle } from './damageReductionHandler.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const LATCH_KEY = '_Slow_Fall_usedRound';

function makePlayerStats() {
  return { name: 'TestHero' };
}

function makeSlowFallAction() {
  return {
    name: 'Slow Fall',
    automation: {
      type: 'damage_reduction',
      reductionExpression: '5 * monk level',
      trigger: 'falling',
      reaction: true,
      casting_time: '1 reaction',
    },
  };
}

// Mirrors the live fallDamage.js producer: trigger:'falling' stamped on both
// the lastAttack chain header and the attackEvent.
function makeFallingLastAttack() {
  return {
    attackEvent: { weaponType: 'melee', timestamp: 1000, trigger: 'falling' },
    targetName: 'TestHero',
    attackerName: 'Pit 1',
    totalDamage: 7,
    primaryDamage: 7,
    secondaryDamage: 0,
    damageTypes: ['bludgeoning'],
    trigger: 'falling',
  };
}

function makeMaceLastAttack() {
  return {
    attackEvent: { weaponType: 'melee', timestamp: 2000 },
    targetName: 'TestHero',
    attackerName: 'Thug 1',
    totalDamage: 7,
    primaryDamage: 7,
    secondaryDamage: 0,
    damageTypes: ['bludgeoning'],
  };
}

function armHappyPath(currentRound = 2) {
  automationService.evaluateAutoExpression.mockReturnValue(85);
  damageUtils.getCombatContext.mockResolvedValue({ round: currentRound, creatures: [] });
  applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 7 });
  runtimeState.getRuntimeValue.mockReturnValue(undefined);
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageReductionHandler — CLA-315 Slow Fall', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    addEntry.mockResolvedValue(undefined);
  });

  describe('falling trigger gate', () => {
    it('refuses a non-falling bludgeoning weapon attack with a "not falling" popup', async () => {
      armHappyPath();
      damageRollback.findLastAttack.mockResolvedValue(makeMaceLastAttack());

      const result = await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('You are not falling');
      expect(result.payload.description).not.toContain('does not match the trigger condition');
      expect(result.payload.description).not.toContain('Reduce damage by');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
    });

    it('uses the generic mismatch wording — never the falling wording — for non-falling triggers', async () => {
      armHappyPath();
      damageRollback.findLastAttack.mockResolvedValue(makeMaceLastAttack());
      const action = {
        name: 'Deflect Missiles',
        automation: { type: 'damage_reduction', reductionExpression: '1d10 + DEX modifier + monk level', trigger: 'ranged_weapon_attack_hit' },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('does not match the trigger condition');
      expect(result.payload.description).not.toContain('You are not falling');
    });

    it('logs the refusal to the campaign log without an ability_use application', async () => {
      armHappyPath();
      damageRollback.findLastAttack.mockResolvedValue(makeMaceLastAttack());

      await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
      // fleet row shape — abilityName (was name:), machine `reason` token; the
      // automationType is PRESERVED for this row (featureSlug('Slow Fall') =
      // slow_fall → slow_fall_refused).
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        characterName: 'TestHero',
        automationType: 'slow_fall_refused',
        reason: 'not_falling',
        abilityName: 'Slow Fall',
      }));
      const loggedTypes = addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).not.toContain('ability_use');
      expect(loggedTypes).not.toContain('hp_change');
    });

    it('passes a synthesized falling lastAttack and applies the reduction', async () => {
      armHappyPath();
      damageRollback.findLastAttack.mockResolvedValue(makeFallingLastAttack());

      const result = await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('Reduce damage by');
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'TestHero', 7, campaignName);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Slow Fall',
      }));
    });
  });

  describe('reaction round latch', () => {
    it('stamps _Slow_Fall_usedRound with the current round on a successful use', async () => {
      armHappyPath(2);
      damageRollback.findLastAttack.mockResolvedValue(makeFallingLastAttack());

      await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestHero', LATCH_KEY, { round: 2, activeCreature: 'TestHero' }, campaignName);
    });

    it('refuses a second use in the same round and does not heal', async () => {
      armHappyPath(2);
      damageRollback.findLastAttack.mockResolvedValue(makeFallingLastAttack());
      runtimeState.getRuntimeValue.mockImplementation((name, key) => (key === LATCH_KEY ? { round: 2, activeCreature: 'TestHero' } : undefined));

      const result = await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('already used Slow Fall this round');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
      // the latch row is now the fleet shape — machine `reason` token + 'Nothing
      // spent.' framing (popup unchanged, pinned above).
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'slow_fall_refused',
        reason: 'already_used_this_round',
        characterName: 'TestHero',
        abilityName: 'Slow Fall',
        description: 'Slow Fall refused: You have already used Slow Fall this round — your Reaction is spent until your next turn. Nothing spent.',
      }));
      const loggedTypes = addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).not.toContain('ability_use');
      expect(loggedTypes).not.toContain('hp_change');
    });

    it('re-arms on a later round', async () => {
      armHappyPath(3);
      damageRollback.findLastAttack.mockResolvedValue(makeFallingLastAttack());
      runtimeState.getRuntimeValue.mockImplementation((name, key) => (key === LATCH_KEY ? { round: 2, activeCreature: 'TestHero' } : undefined));

      const result = await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('Reduce damage by');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestHero', LATCH_KEY, { round: 3, activeCreature: 'TestHero' }, campaignName);
    });

    // Corrupt latch (validate-first, NaN-GATE family — fixpass⚠#361 corrupt-store
    // FAIL-OPEN LATCH precedent, dispatch 2026-12-16; the reactionDamageHandler
    // holder-hit / adjacent-damage / Mage-Slayer twins and the executeActionManeuvers
    // Commander's Strike / Riposte / Parry guards are the fleet shape): a corrupt
    // stored latch resolves to a non-finite round (a non-record face has no .round;
    // a record's .round can be NaN/'abc'), and the inverted `usedRound !==
    // currentRound` gate FAILS OPEN — pre-fix a corrupt latch read as "unused" and
    // ADMITTED same-round re-use (a DECISION leak, not a NaN write). Post-fix:
    // FAILS CLOSED — loud console.error, defect-naming popup, ZERO writes, no
    // slow_fall_refused row (a corrupt store is NOT an already-used row). The
    // finite spent-face / re-arm pins above stay byte-identical.
    it.each([
        ['a non-record face', 'abc'],
        ['an empty record (no round)', {}],
        ['a record with a NaN round', { round: NaN }],
        ['a record with a non-numeric round', { round: 'abc' }],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        armHappyPath(2);
        damageRollback.findLastAttack.mockResolvedValue(makeFallingLastAttack());
        runtimeState.getRuntimeValue.mockImplementation((name, key) => (key === LATCH_KEY ? stored : undefined));
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeSlowFallAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Slow Fall could not be used — its stored round latch is invalid. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[damageReductionHandler] Refusing falling reaction — stored round latch is not a finite number:',
                'TestHero', LATCH_KEY,
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            // The guard sits before the reduction roll — no roll work.
            expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
            // A corrupt store is NOT an already-used row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('never stamps the latch for a non-falling trigger, even when its reduction succeeds', async () => {
      armHappyPath(2);
      damageRollback.findLastAttack.mockResolvedValue(makeMaceLastAttack());
      const action = {
        name: 'Deflect Attacks',
        automation: { type: 'damage_reduction', reductionExpression: '1d10 + DEX modifier + monk level', trigger: 'bludgeoning_piercing_slashing_damage' },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // Success path ran (gateFallingReaction early-returns for non-falling triggers)…
      expect(result.payload.description).toContain('Reduce damage by');
      // …but the Slow Fall reaction latch stays untouched.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('TestHero', LATCH_KEY, expect.anything(), campaignName);
    });
  });
});
