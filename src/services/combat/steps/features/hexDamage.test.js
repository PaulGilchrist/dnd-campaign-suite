// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane #1054 — hexDamage (attack-step): Hex's Curse damage bonus on a weapon hit.
// Hex-family map:
//   - #1051 eldritchStrikes pins the Hex Strike latch-key derivation; Hex STRIKE
//     consumption is NOT this lane. spellCastService.hexEffects covers Hex-on-CAST
//     application (targetEffects disadvantage stamps) — NOT this attack-damage step.
//   - This lane owns the HIT-time decision bytes: caster channelling concentration
//     { spell: 'Hex' } (exact ===, per concentrationService.addConcentration shape
//     { id, spell, dc, target }) AND cursed-target match → +1d6 necrotic appended.
//   - No per-turn latch here: concentration itself is the gate; zero-applied must not
//     burn anything (#1026) — every guard refusal before the roll never calls
//     rollExpression; only rollExpression's own null return passes prevData through.
// Q13 2026-12-19: RAW (2014 + 2024 PHB) puts the extra die only on the MARKED
// target, so a targetless mark (null/missing/empty) REFUSES every attack.
// Trim 2026-12-24: same-branch refusal rows consolidated (missing-creatures ≡
// attacker-not-found; null/missing concentration ≡ no concentration); the target
// guard's two blocks merged into one table (same source branch, hexDamage.js:18).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { hexDamage } from './hexDamage.js';

import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// ── Helpers ───────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const ATK = 'Ranger1';
const CURSED = 'Goblin1';

function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: { name: ATK },
    targetName: CURSED,
    ...overrides,
  };
}

// Fresh prevData per run (distinguishable bytes: 8+3 = 11, no 4s — hex roll is visible).
function makePrev() {
  return { formula: '1d8+3', total: 11, rolls: [8, 3] };
}

// Arm the caster with a live Hex concentration (concentrationService.addConcentration shape).
const NO_CONC = Symbol('no concentration');
function armHex(concentration = { spell: 'Hex', target: CURSED }) {
  const creature = { name: ATK };
  if (concentration !== NO_CONC) creature.concentration = concentration;
  getCombatContext.mockResolvedValue({ creatures: [creature] });
}

// A refusal must return prevData byte-identical and never touch the dice.
async function expectRefusal(ctx) {
  const prevData = makePrev();
  const result = await hexDamage.handler(ctx, prevData);

  expect(result).toEqual({ data: prevData });
  expect(rollExpression).not.toHaveBeenCalled();
}

// ── Tests ────────────────────────────────────────────────────────

describe('hexDamage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('step contract: name "hexDamage", condition always true', () => {
    expect(hexDamage.name).toBe('hexDamage');
    expect(hexDamage.condition(makeCtx())).toBe(true);
  });

  describe('refusals — no dice rolled, prevData untouched', () => {
    it.each([
      ['no combat summary', null],
      ['attacker not in combat', { creatures: [{ name: 'Orc1' }] }],
    ])('refuses when %s', async (_label, cs) => {
      getCombatContext.mockResolvedValue(cs);
      await expectRefusal(makeCtx());
    });

    // Strict === 'Hex' byte contract (#1051 family): exact-match keys in this
    // family are never case-folded or substring/loose matched.
    it.each([
      ['no concentration', NO_CONC],
      ['channelling another spell', { spell: 'Bane', target: CURSED }],
      ['lowercase spell byte', { spell: 'hex', target: CURSED }],
    ])('refuses when %s', async (_label, concentration) => {
      armHex(concentration);
      await expectRefusal(makeCtx());
    });

    // The target guard (one source branch): the extra die lands ONLY on the
    // cursed target. A wrong target never takes the bonus, and a targetless
    // mark never applies to ANY attack target — reachable states, not
    // hypotheticals: addConcentration defaults target to null and the cast
    // service has an honest-null-target path.
    it.each([
      ['a different target is cursed', { spell: 'Hex', target: 'Orc1' }],
      ['target is null (addConcentration default)', { spell: 'Hex', target: null }],
      ['target key is missing', { spell: 'Hex' }],
      ['target is an empty string', { spell: 'Hex', target: '' }],
    ])('refuses when %s', async (_label, concentration) => {
      armHex(concentration);
      await expectRefusal(makeCtx());
    });

    it('refuses when rollExpression returns null (dice rolled but zero burned)', async () => {
      armHex();
      rollExpression.mockReturnValue(null);

      const prevData = makePrev();
      const result = await hexDamage.handler(makeCtx(), prevData);

      expect(result).toEqual({ data: prevData });
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('1d6');
    });
  });

  describe('application — +1d6 necrotic appended', () => {
    it('cursed target hit: appends 1d6 [necrotic] with exact full-result shape', async () => {
      armHex();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const prevData = makePrev();
      const result = await hexDamage.handler(makeCtx(), prevData);

      expect(result).toEqual({
        data: { formula: '1d8+3 + 1d6 [necrotic]', total: 15, rolls: [8, 3, 4] },
      });
      expect(rollExpression).toHaveBeenCalledWith('1d6');
      expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
      expect(prevData).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    });

    // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the hex die joins the crit
    // doubling — the #833 template shape (rollExpressionDoubled on the crit face +
    // `*2` marker + single-set rolls; dice-only doubling).
    it('crit doubles the hex die — rollExpressionDoubled + 1d6*2 marker, single-set rolls', async () => {
      armHex();
      // #833 hand-derived stub: 1d6 → 4; doubled total = 2×4 = 8, rolls single-set [4].
      rollExpressionDoubled.mockReturnValue({ total: 8, rolls: [4], doubledRolls: [4, 4], modifier: 0, formula: '1d6' });

      const result = await hexDamage.handler(makeCtx({ isCrit: true }), makePrev());

      expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6');
      expect(rollExpression).not.toHaveBeenCalled(); // the dispatcher gate is ctx.isCrit
      expect(result).toEqual({
        data: { formula: '1d8+3 + 1d6*2 [necrotic]', total: 19, rolls: [8, 3, 4] },
      });
    });

    it('defaults missing prevData.rolls to [] before appending hex dice', async () => {
      armHex();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const result = await hexDamage.handler(makeCtx(), { formula: 'flat', total: 5 });

      expect(result).toEqual({
        data: { formula: 'flat + 1d6 [necrotic]', total: 9, rolls: [4] },
      });
    });
  });
});
