// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: huntersMarkDamage (attack-step): Hunter's Mark's extra damage on a hit.
// Hunter's-mark map:
//   - spellCastService owns the CAST leg (concentration stamping via
//     concentrationService.addConcentration, shape { id, spell, dc, target }).
//   - superiorHuntersPrey.js owns the level-20 spread rider (its own lane).
//   - primalCompanionHandler.js owns the companion Beast's Strike mark bonus.
//   - This lane owns the HIT-time decision bytes: caster concentrating on
//     "Hunter's Mark" (exact ===, per addConcentration shape) AND attack target
//     === the marked target → +1d6 [force] appended (1d10 for level-20 Foe Slayer).
//   - No per-turn latch here: concentration itself is the gate; zero-applied must
//     not burn anything — every guard refusal before the roll never calls
//     rollExpression/rollExpressionDoubled; only rollExpression's own null return
//     passes prevData through.
// Q13 2026-12-19 rules fidelity: RAW (2014 + 2024 PHB) puts the extra die only on
// the MARKED target — the targetless-mark allowance is removed; a concentration
// with no target (null/missing/empty) REFUSES every attack. This file is the unit
// lane for the rider (none existed before the Q13 pin flip).
// Ruling [8] 2026-12-19 (strict 2014 RAW): the 2014 text says "weapon attack",
// the 2024 text says "attack roll" — the 5e leg gates the attack type (spell
// attacks REFUSE, SP-112 discriminator tokens); the 2024 leg keeps ANY-attack-roll.
// The gate sits AFTER the target guard and BEFORE the roll — zero burn on refusal.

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

import { huntersMarkDamage } from './huntersMarkDamage.js';

import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// ── Helpers ───────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const ATK = 'Ranger1';
const MARKED = 'Orc1';

function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: { name: ATK },
    targetName: MARKED,
    ...overrides,
  };
}

// Fresh prevData per run (distinguishable bytes: 8+3 = 11, no 4s — the mark roll is visible).
function makePrev() {
  return { formula: '1d8+3', total: 11, rolls: [8, 3] };
}

// Arm the caster with a live Hunter's Mark concentration (concentrationService.addConcentration shape).
// NO_CONC omits the key entirely (explicit `undefined` would hit the default param).
const NO_CONC = Symbol('no concentration');
function armMark(concentration = { spell: "Hunter's Mark", target: MARKED }) {
  const creature = { name: ATK };
  if (concentration !== NO_CONC) creature.concentration = concentration;
  getCombatContext.mockResolvedValue({ creatures: [creature] });
}

// A refusal must return prevData byte-identical and burn NOTHING — neither roller
// (crit or plain) may be touched by any guard refusal.
async function expectRefusal(ctx) {
  const prevData = makePrev();
  const result = await huntersMarkDamage.handler(ctx, prevData);

  expect(result).toEqual({ data: prevData });
  expect(rollExpression).not.toHaveBeenCalled();
  expect(rollExpressionDoubled).not.toHaveBeenCalled();
}

// ── Tests ────────────────────────────────────────────────────────

describe('huntersMarkDamage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('step contract: name "huntersMarkDamage", condition always true', () => {
    expect(huntersMarkDamage.name).toBe('huntersMarkDamage');
    expect(huntersMarkDamage.condition(makeCtx())).toBe(true);
    expect(huntersMarkDamage.condition({})).toBe(true);
  });

  describe('refusals — no dice rolled, prevData untouched', () => {
    it.each([
      ['no combat summary', null],
      ['attacker not in combat', { creatures: [{ name: 'Goblin1' }] }],
      ['creatures list missing', {}],
    ])('refuses when %s', async (_label, cs) => {
      getCombatContext.mockResolvedValue(cs);
      await expectRefusal(makeCtx());
    });

    // Strict === "Hunter's Mark" byte contract — each mismatch class in isolation:
    // a different spell (truthy-only check falsifier), wrong case (case-insensitive
    // "fix" falsifier), near-miss substring (startsWith/includes falsifier).
    it.each([
      ['no concentration', NO_CONC],
      ['channelling another spell', { spell: 'Hex', target: MARKED }],
      ['lowercase spell byte', { spell: "hunter's mark", target: MARKED }],
      ['near-miss spell byte', { spell: "Hunter's Marking", target: MARKED }],
    ])('refuses when %s', async (_label, concentration) => {
      armMark(concentration);
      await expectRefusal(makeCtx());
    });

    // Co-located falsifier: the exact same armed state ACROSS below — only the
    // target byte flips the outcome. Unmarked targets never take the bonus.
    it('refuses when the attack target is not the marked target', async () => {
      armMark({ spell: "Hunter's Mark", target: 'Goblin1' });
      await expectRefusal(makeCtx({ targetName: MARKED }));
    });

    // Q13 rules fidelity (2026-12-19): RAW — the extra die lands only on the marked
    // target. A targetless mark never applies, to ANY attack target. The pinned state
    // is the REACHABLE one, not a hypothetical: concentrationService.addConcentration
    // defaults target to null (missing/empty bytes take the same falsy branch).
    it('refuses when the mark has no target (addConcentration null default)', async () => {
      armMark({ spell: "Hunter's Mark", target: null });
      await expectRefusal(makeCtx());
    });

    it('refuses when rollExpression returns null (dice rolled but zero burned)', async () => {
      armMark();
      rollExpression.mockReturnValue(null);

      const prevData = makePrev();
      const result = await huntersMarkDamage.handler(makeCtx(), prevData);

      expect(result).toEqual({ data: prevData });
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('1d6');
    });
  });

  // Ruling [8] 2026-12-19 (strict 2014 RAW): the 2014 text says "weapon attack",
  // the 2024 says "attack roll". The 5e leg refuses spell attacks — the SP-112
  // discriminator token set (attackRollBonuses.js isSpellAttackContext mirror;
  // this file is the ONLY coverage of the local copy's five branches).
  // Refusal is exact: prevData byte-identical, dice never touched.
  describe('5e attack-type gate — weapon attacks only', () => {
    it.each([
      ['ctx.autoDamageSchool (spell-damage school)', { autoDamageSchool: 'evocation' }],
      ['attack.weaponType "spell"', { attack: { weaponType: 'spell' } }],
      ['attack.attackType "spell"', { attack: { attackType: 'spell' } }],
      ['attack.school set', { attack: { school: 'evocation' } }],
      ['attack.isWeaponAttack === false', { attack: { isWeaponAttack: false } }],
    ])('refuses a 5e spell attack (%s) vs the marked target', async (_label, ctxOverrides) => {
      armMark();
      await expectRefusal(makeCtx({ playerStats: { name: ATK, rules: '5e' }, ...ctxOverrides }));
    });

    it('treats a missing rules field as the 5e default — the gate applies', async () => {
      armMark();
      await expectRefusal(makeCtx({ attack: { attackType: 'spell' } }));
    });

    it.each([
      ['melee weaponType', { attack: { weaponType: 'melee' } }],
      // Unarmed stays eligible — no spell token (the source comment's pinned
      // boundary; SP-112 pins the same for the weapon_or_beast_form riders).
      ['unarmed strike', { attack: { weaponType: 'unarmed' } }],
      ['normalized auto-damage weapon (weaponType fallback, empty school)', { attack: { weaponType: 'weapon' }, autoDamageSchool: '' }],
    ])('5e %s vs the marked target still lands the die', async (_label, ctxOverrides) => {
      armMark();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const result = await huntersMarkDamage.handler(makeCtx({ playerStats: { name: ATK, rules: '5e' }, ...ctxOverrides }), makePrev());

      expect(result).toEqual({ data: { formula: '1d8+3 + 1d6 [force]', total: 15, rolls: [8, 3, 4] } });
      expect(rollExpression).toHaveBeenCalledWith('1d6');
    });
  });

  // 2024 leg: "attack roll" — ANY attack qualifies. The gate is
  // `rules !== '2024' && isSpellAttackContext(ctx)`: for a 2024 caster the first
  // operand short-circuits FALSE, so NO token shape is ever evaluated — one
  // spell-token shape pinned here proves the exemption for all of them.
  describe('2024 any-attack-roll leg preserved', () => {
    it('2024 caster + spell attack vs the marked target lands the die', async () => {
      armMark();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const result = await huntersMarkDamage.handler(makeCtx({ playerStats: { name: ATK, rules: '2024' }, attack: { attackType: 'spell' } }), makePrev());

      expect(result).toEqual({ data: { formula: '1d8+3 + 1d6 [force]', total: 15, rolls: [8, 3, 4] } });
      expect(rollExpression).toHaveBeenCalledWith('1d6');
    });
  });

  describe('application — mark die appended', () => {
    it('marked target hit: appends 1d6 [force] with exact full-result shape', async () => {
      armMark();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const prevData = makePrev();
      const result = await huntersMarkDamage.handler(makeCtx(), prevData);

      expect(result).toEqual({
        data: { formula: '1d8+3 + 1d6 [force]', total: 15, rolls: [8, 3, 4] },
      });
      expect(rollExpression).toHaveBeenCalledWith('1d6');
      expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
      expect(prevData).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    });

    // Foe Slayer (level-20 Ranger): the mark die is a d10 — boundary pinned both sides.
    it.each([
      ['level-20 Ranger (Foe Slayer)', { class: { name: 'Ranger' }, level: 20 }, '1d10'],
      ['level-19 Ranger (not yet)', { class: { name: 'Ranger' }, level: 19 }, '1d6'],
      ['level-20 non-Ranger (not Foe Slayer)', { class: { name: 'Paladin' }, level: 20 }, '1d6'],
    ])('%s rolls %s', async (_label, playerStats, die) => {
      armMark();
      rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0, formula: die });

      const result = await huntersMarkDamage.handler(makeCtx({ playerStats: { name: ATK, ...playerStats } }), makePrev());

      expect(rollExpression).toHaveBeenCalledWith(die);
      expect(result).toEqual({
        data: { formula: `1d8+3 + ${die} [force]`, total: 17, rolls: [8, 3, 6] },
      });
    });

    // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the mark die joins the crit
    // doubling — the #833 template shape (rollExpressionDoubled on the crit face +
    // `*2` marker + single-set rolls; dice-only doubling). The application tests
    // above pin the non-crit face.
    it('crit doubles the mark die — rollExpressionDoubled + 1d6*2 marker, single-set rolls', async () => {
      armMark();
      // #833 hand-derived stub: 1d6 → 4; doubled total = 2×4 = 8, rolls single-set [4].
      rollExpressionDoubled.mockReturnValue({ total: 8, rolls: [4], doubledRolls: [4, 4], modifier: 0, formula: '1d6' });

      const result = await huntersMarkDamage.handler(makeCtx({ isCrit: true }), makePrev());

      expect(rollExpressionDoubled).toHaveBeenCalledTimes(1);
      expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6');
      expect(rollExpression).not.toHaveBeenCalled(); // the dispatcher gate is ctx.isCrit
      expect(result).toEqual({
        data: { formula: '1d8+3 + 1d6*2 [force]', total: 19, rolls: [8, 3, 4] },
      });
    });

    it('defaults missing prevData.rolls to [] before appending the mark die', async () => {
      armMark();
      rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0, formula: '1d6' });

      const result = await huntersMarkDamage.handler(makeCtx(), { formula: 'flat', total: 5 });

      expect(result).toEqual({
        data: { formula: 'flat + 1d6 [force]', total: 9, rolls: [4] },
      });
    });
  });
});