// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Feature-decision lane: steps/features/assassinate.js (CLA-016 fix).
 * Owns the assassinate decision bytes: the first-round sneak window
 * (effectiveSneakDice > 0, round 1, attacker !hasActed, unlisted token
 * still armed), the campaign-keyed once-per-round latch + the fixpass#849
 * census F7 corrupt-latch NaN gate (Batch A: fail closed — null refusal,
 * zero writes, one loud console.error), rogue_level
 * token → flat bonus, bonus > 0 guard sequencing BEFORE the latch stamp,
 * damageType default, and exact log bytes (app logging mandate).
 *
 * Family map (steps/features/): no sibling test touches assassinate.
 * Save-seam split: the first_round_sneak_attack_hit authored entries in
 * public/data/classes.json are damage_bonus only — no save DC, no
 * targetEffect stamps in this feature, so none are tested here.
 * Pipeline dispatch view ('2d6' label/rolls + latch through
 * resolveAttackDamage) lives in useAttackDamageResolution.classFeatures.test.js
 * and is NOT duplicated here; this lane pins the step handler internals with
 * the production 'rogue_level' constant expression (deterministic — rolls
 * zero dice, real rollExpression/automationExpressions act, no dice RNG).
 *
 * Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the bonus joins the crit
 * doubling — dice-ONLY (#833 template). Two crit-face pins added below: the
 * flat production face stays flat (rollExpressionDoubled → null on constants →
 * the numeric fallback; byte-identical to non-crit) and a dice-shaped face
 * doubles, pinned STRUCTURALLY (doubled total = 2× single-set roll sum + `*2`
 * marker) so the no-dice-RNG design holds — no RNG value is ever pinned.
 *
 * Old→new: condition ×2→1; sneak-0 ×2→1; log + campaignName folded into
 * the lv20 exact-bytes test; lv9 removed (same token path as lv20);
 * added unlisted-token/default-type and zero-bonus latch-order tests;
 * dead automationService mock purged (source never imports it).
 *
 * 2026-12-24 re-maintain pass: re-verified all 13 tests against the handler's
 * decision legs and the real diceRoller/automationExpressions sources — every
 * leg is unique and every assertion falsifiable; cross-checked the seam file
 * (delegates gates + bytes here) and the initiative latch-clear test (no
 * overlap), so no consolidation candidates. Strengthened: the exact-bytes
 * test now pins getCombatContext's campaign argument (the context mock
 * resolves regardless of it, so nothing else caught a wrong campaign there).
 * Count unchanged at 13 — one test per decision leg is the floor.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

// Faithful campaign-keyed store: latch reads/writes must carry campaignName.
const runtimeStore = {};
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (name, key, campaign) => runtimeStore[`${campaign}:${name}:${key}`],
  setRuntimeValue: (name, key, value, campaign) => { runtimeStore[`${campaign}:${name}:${key}`] = value; },
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ──────────────────────────────────────────────────────

import { assassinate } from './assassinate.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ───────────────────────────────────────────────────────

// Verbatim from public/data/classes.json Assassin automation (CLA-016).
const ACTION = {
  type: 'damage_bonus',
  trigger: 'first_round_sneak_attack_hit',
  damageExpression: 'rogue_level',
  damageType: 'Sneak Attack',
  oncePerTurn: false,
  casting_time: 'passive',
};

const LATCH = '_assassinate_usedRound';
function makeCtx(overrides = {}) {
  return {
    campaignName: 'test-campaign',
    playerStats: { name: 'AasimarTest', level: 20, abilities: [], automation: { actions: [ACTION] } },
    targetName: 'Bandit 1',
    effectiveSneakDice: 10,
    ...overrides,
  };
}

function makePrevData() {
  return { formula: '1d6+2 [piercing] + 10d6 [Sneak Attack]', total: 45, rolls: [4, 3, 6] };
}

function armed() {
  getCombatContext.mockResolvedValue({ creatures: [{ name: 'AasimarTest', hasActed: false }] });
  getCurrentCombatRound.mockReturnValue(1);
}

// ── Tests ────────────────────────────────────────────────────────

describe('assassinate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('condition is true only when automation.actions exists', () => {
    expect(assassinate.condition(makeCtx())).toBe(true);
    expect(assassinate.condition({ playerStats: {} })).toBe(false);
  });

  describe('gates (all other bytes armed, one leg off)', () => {
    it('returns null when no damage_bonus first_round_sneak_attack_hit entry exists', async () => {
      const ctx = makeCtx({ playerStats: { name: 'AasimarTest', level: 20, abilities: [], automation: { actions: [] } } });
      expect(await assassinate.handler(ctx, makePrevData())).toBeNull();
      expect(getCombatContext).not.toHaveBeenCalled(); // short-circuits before any state read
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns null when sneak attack applied no dice this attack (CLA-016 window)', async () => {
      armed();
      const ctx = makeCtx({ effectiveSneakDice: 0 });
      expect(await assassinate.handler(ctx, { formula: '1d6+2 [piercing]', total: 5, rolls: [4] })).toBeNull();
      expect(runtimeStore).toEqual({}); // latch never stamped on a rejected hit
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns null in round 2', async () => {
      getCombatContext.mockResolvedValue({ creatures: [{ name: 'AasimarTest', hasActed: false }] });
      getCurrentCombatRound.mockReturnValue(2);
      expect(await assassinate.handler(makeCtx(), makePrevData())).toBeNull();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns null once the attacker has acted', async () => {
      getCombatContext.mockResolvedValue({ creatures: [{ name: 'AasimarTest', hasActed: true }] });
      getCurrentCombatRound.mockReturnValue(1);
      expect(await assassinate.handler(makeCtx(), makePrevData())).toBeNull();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns null when combat context is missing', async () => {
      getCombatContext.mockResolvedValue(null);
      getCurrentCombatRound.mockReturnValue(1);
      expect(await assassinate.handler(makeCtx(), makePrevData())).toBeNull();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('bonus application', () => {
    it('applies +rogue_level once with exact formula, log, and campaign-keyed latch bytes', async () => {
      armed();
      const result = await assassinate.handler(makeCtx(), makePrevData());
      // 'rogue_level' token-resolves to '20' (CLA-016); constant rolls no dice.
      expect(result.data.formula).toBe('1d6+2 [piercing] + 10d6 [Sneak Attack] + 20 [Sneak Attack]');
      expect(result.data.total).toBe(65);
      expect(result.data.rolls).toEqual([4, 3, 6]); // flat bonus contributes no dice
      // The context mock resolves regardless of its argument — the latch/round
      // assertions below cannot catch a wrong campaign here, so pin it.
      expect(getCombatContext).toHaveBeenCalledWith('test-campaign');
      expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
      expect(runtimeStore[`test-campaign:AasimarTest:${LATCH}`]).toEqual({ round: 1, activeCreature: 'AasimarTest' });
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'ability_use',
        characterName: 'AasimarTest',
        abilityName: 'Assassinate',
        description: 'Assassinate: +20 [Sneak Attack] extra damage to Bandit 1 (first-round sneak attack hit)',
        targetName: 'Bandit 1',
      });
    });

    // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the Assassinate bonus joins
    // the crit doubling — dice-ONLY (#833 template). The production 'rogue_level'
    // expression resolves to a FLAT number: rollExpressionDoubled returns null for
    // constants, so the resolveNumericExpression fallback keeps it flat —
    // byte-identical to the non-crit face (flat modifiers never double). This pins
    // the dice-only law on the production face.
    it('crit keeps the flat rogue_level bonus flat — dice-only doubling (no doubling, no *2 marker)', async () => {
      armed();
      const result = await assassinate.handler(makeCtx({ isCrit: true }), makePrevData());
      // Byte-identical to the non-crit application test above: +20 flat, once.
      expect(result.data.formula).toBe('1d6+2 [piercing] + 10d6 [Sneak Attack] + 20 [Sneak Attack]');
      expect(result.data.total).toBe(65); // 45 + 20 — flat never doubled
      expect(result.data.rolls).toEqual([4, 3, 6]); // flat bonus contributes no dice
    });

    // The dice-shaped face (custom data — the disk rows author 'rogue_level'):
    // the crit face DOUBLES the dice. Pinned structurally (RNG-independent): the
    // real rollExpressionDoubled guarantees total = 2×(dice sum) + modifier and
    // single-set rolls, so these assertions falsify a plain-roll regression
    // (which would append the raw sum, not twice it) without pinning RNG values.
    it('crit doubles a dice-shaped bonus — doubled total + 2d6*2 marker + single-set rolls', async () => {
      armed();
      const action = { ...ACTION, damageExpression: '2d6' };
      const ctx = makeCtx({
        isCrit: true,
        playerStats: { name: 'AasimarTest', level: 20, abilities: [], automation: { actions: [action] } },
      });
      const prevData = makePrevData();
      const result = await assassinate.handler(ctx, prevData);

      expect(result.data.formula).toBe('1d6+2 [piercing] + 10d6 [Sneak Attack] + 2d6*2 [Sneak Attack]');
      const riderRolls = result.data.rolls.slice(-2); // the doubled die's single set
      expect(result.data.rolls).toHaveLength(prevData.rolls.length + 2);
      expect(result.data.total).toBe(prevData.total + 2 * (riderRolls[0] + riderRolls[1]));
      expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('latches once per round: second qualifying sneak hit same round gets no bonus', async () => {
      armed();
      expect((await assassinate.handler(makeCtx(), makePrevData())).data.total).toBe(65);
      expect(await assassinate.handler(makeCtx(), makePrevData())).toBeNull();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(runtimeStore[`test-campaign:AasimarTest:${LATCH}`]).toEqual({ round: 1, activeCreature: 'AasimarTest' });
    });

    // fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the
    // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
    // BOTH corrupt under the canonical { round, activeCreature } shape — the
    // guard must fail closed (refuse, zero writes) instead of answering
    // "not used" and re-applying the round-1 bonus.
    it('round-latch NaN gate: a corrupt latch fails closed — null refusal, zero writes, no log, one loud console.error', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armed();

      for (const face of ['assassinate', 1, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        runtimeStore[`test-campaign:AasimarTest:${LATCH}`] = face;
        errSpy.mockClear();

        expect(await assassinate.handler(makeCtx(), makePrevData())).toBeNull();
        expect(runtimeStore[`test-campaign:AasimarTest:${LATCH}`]).toBe(face); // never stamped or overwritten
        expect(addEntry).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    });

    it('still applies when the attacker token is not on the combat tracker, defaulting the damage type', async () => {
      getCombatContext.mockResolvedValue({ creatures: [] }); // newly-added token: hasActed unknown → not yet acted
      getCurrentCombatRound.mockReturnValue(1);
      const action = { ...ACTION, damageType: undefined };
      const ctx = makeCtx({ playerStats: { name: 'Rogue Two', level: 6, abilities: [], automation: { actions: [action] } }, effectiveSneakDice: 3 });
      const result = await assassinate.handler(ctx, { formula: '1d8+1 [slashing] + 3d6 [Sneak Attack]', total: 21, rolls: [6] });
      expect(result.data.formula).toBe('1d8+1 [slashing] + 3d6 [Sneak Attack] + 6 [Sneak Attack]');
      expect(result.data.total).toBe(27);
      expect(runtimeStore[`test-campaign:Rogue Two:${LATCH}`]).toEqual({ round: 1, activeCreature: 'Rogue Two' });
    });

    it('a resolved-zero bonus grants nothing and never stamps the latch', async () => {
      armed();
      const action = { ...ACTION, damageExpression: '0' };
      const ctx = makeCtx({ playerStats: { name: 'AasimarTest', level: 20, abilities: [], automation: { actions: [action] } } });
      expect(await assassinate.handler(ctx, makePrevData())).toBeNull();
      expect(runtimeStore).toEqual({}); // guard runs BEFORE setRuntimeValue — later hits stay eligible
      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
