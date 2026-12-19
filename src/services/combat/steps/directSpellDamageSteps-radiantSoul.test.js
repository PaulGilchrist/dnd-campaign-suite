// @maintained-by-ai 2026-12-11
// CLA-279 lane — directSpellDamageSteps.js, spell side of the radiant_soul split.
// Rule (Radiant Soul, Channel Divinity): once per turn, when the holder deals radiant or
// fire damage with a feature, add Charisma to the roll. execution/index.js computeRadiantSoul
// is the single owner of the direct-path adder — attack.damage/autoFormulaOverride may
// already carry " + N [Radiant Soul]"; spellContext (idx 1) never re-appends.
// spellRollDamage (idx 2) owns consumption: stamps "_radiantSoul_<name_with_underscores>
// _oncePerTurn" campaign-keyed, gated on passive + damage-type match AND the applied
// proof byte ('[Radiant Soul]' in the rolled ctx.formula — stamp-if-applied, #1028,
// mirroring fix#65 attackRollDamageCalc.js markRadiantSoulUsed shape). The adder sites
// gate on NONZERO chaMod — Q13 signed-fold law (owner ruling 2026-12-19, #751 twin):
// applyRadiantSoul here folds a negative CHA as ' - N'; execution/damageCalculation.js
// computeRadiantSoul :143 (pre-baked path, still zero-floored — Q13 follow-on) — so the
// proof byte is applied-nonzero either way.
//
// Family split (radiant_soul):
//   attackRollDamageCalc-radiantSoul.test.js   attack-pipeline rollBaseDamage adder+latch — owned there
//   directSpellDamageSteps-rolling.test.js     spellRollDamage roll dispatch/crit/maximize/null — owned there
//   directSpellDamageSteps-context.test.js     spellContext EE/Blessed Strikes/Elemental Affinity — owned there
//   directSpellDamageSteps-cla120-….test.js    CLA-120 pre-baked [Empowered Evocation] seam — owned there
//   turnStartEffects_additional.test.js        once-per-turn latch RESET seam — owned there
//
// 2026-12-11 audit pass:
//   'never re-appends' roll leg                  REMOVED — the "idempotent re-stamp" rode the same
//                                                markRadiantSoulUsed stamp-if-applied branch as the
//                                                honesty test's proof-byte leg (CHA-blind, lane-blind;
//                                                same '1d10+3' bytes and assertions) — duplicate path
//   non-holder store-read filter                 REMOVED — implementation detail (where the early return
//                                                sits); behavioral pins kept (formula unchanged, zero stamps)
//   ROLL_TABLE '3d6+3'                          REMOVED — dead entry (the override lane never rolls)
//   afterEach(vi.restoreAllMocks)               REMOVED — no-op (no spies; beforeEach clears call logs + store)
//   honesty test renamed; append gates (idx 1) then consumption gates (idx 2) leg order kept
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Deterministic roller seam: exact bytes in, exact totals out (hand-derived once, never a
// formula-re-parsing oracle). Unknown formulas roll null → step returns null.
const ROLL_TABLE = {
  '2d6+3': { total: 10, rolls: [2, 5], modifier: 3 }, // 2+5 = 7 dice + 3 CHA adder
  '2d6': { total: 7, rolls: [2, 5], modifier: 0 },
  '2d6-2': { total: 5, rolls: [2, 5], modifier: -2 }, // Q13 signed fold: 2+5 = 7 dice − 2 CHA
  '1d10+3': { total: 8, rolls: [5], modifier: 3 }, // pre-baked CHA, not re-appended
  '3d8': { total: 12, rolls: [3, 4, 5], modifier: 0 },
};

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => {
    const key = formula.replace(/\s*\[[^\]]*\]/g, '').replace(/\s+/g, '');
    return ROLL_TABLE[key] ?? null;
  }),
  rollExpressionDoubled: vi.fn(() => { throw new Error('crit roller must not run on a non-crit fixture'); }),
  rollExpressionMaximized: vi.fn(() => { throw new Error('maximized roller must not run without overchannel'); }),
}));

vi.mock('../../rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../services/automation/common/choiceStorage.js', () => ({
  getChosenRuntimeValue: vi.fn(() => undefined),
}));

// Key-symmetric runtime store: getRuntimeValue reads by key, setRuntimeValue writes by
// key — so a write-key/read-key mismatch (or a broken name→underscore derivation)
// silently breaks the latch and every leg fails loudly.
const runtimeRef = { store: {} };
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((_name, key) => runtimeRef.store[key] ?? null),
  setRuntimeValue: vi.fn((_name, key, value) => { runtimeRef.store[key] = value; }),
}));

vi.mock('./features/index.js', () => ({
  featureModules: [],
}));

const { buildDirectSpellDamageSteps } = await import('./directSpellDamageSteps.js');
const runtime = await import('../../../hooks/runtime/useRuntimeState.js');
const { rollExpression } = await import('../../dice/diceRoller.js');

// Space in the name pins the .replace(/\s+/g, '_') key derivation on read AND write —
// the same bytes the turnStartEffects reset lane clears.
const HOLDER = 'Hexed Warlock';
const LATCH_KEY = '_radiantSoul_Hexed_Warlock_oncePerTurn';

function makeHolderStats(charisma = 3) {
  return {
    name: HOLDER,
    abilities: [{ name: 'Charisma', bonus: charisma }],
    automation: {
      passives: [{ type: 'radiant_soul', hasAutomation: true, damageTypes: ['Radiant', 'Fire'] }],
      actions: [],
    },
  };
}

function makeCtx(overrides = {}) {
  return { attack: {}, playerStats: makeHolderStats(), campaignName: 'test-campaign', ...overrides };
}

describe('directSpellDamageSteps — CLA-279 Radiant Soul single-source adder (spell lane)', () => {
  let steps;

  beforeEach(() => {
    vi.clearAllMocks();
    runtimeRef.store = {};
    steps = buildDirectSpellDamageSteps();
  });

  it('spellContext appends the CHA adder exactly once, spellRollDamage burns the latch under the derived campaign-keyed bytes, and the next spell is silent', async () => {
    // Append leg: unmarked eligible formula, latch disarmed.
    const ctx = makeCtx({ attack: { damage: '2d6', damageType: 'Fire' } });
    const appended = await steps[1].handler(ctx);
    expect(appended.data.formula).toBe('2d6 + 3 [Radiant Soul]');
    expect(appended.data.formula.match(/\[Radiant Soul\]/g)).toHaveLength(1);
    // Read-side key bytes + campaign pinned (the reset lane must find this key).
    expect(runtime.getRuntimeValue).toHaveBeenCalledWith(HOLDER, LATCH_KEY, 'test-campaign');

    // Stamp leg: roll the appended formula the context step actually produced — exact
    // call bytes, exact consumption stamp, campaign-keyed, store mirrored.
    const rolled = await steps[2].handler({ ...ctx, formula: appended.data.formula });
    expect(rollExpression).toHaveBeenCalledWith('2d6 + 3 [Radiant Soul]');
    expect(rolled.data).toEqual({ formula: '2d6 + 3 [Radiant Soul]', total: 10, rolls: [2, 5], modifier: 3 });
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith(HOLDER, LATCH_KEY, true, 'test-campaign');
    expect(runtimeRef.store[LATCH_KEY]).toBe(true);

    // Live-latch falsifier: same holder, fresh eligible unmarked spell — the adder is
    // GONE (once per turn), not merely deduped.
    const second = await steps[1].handler(makeCtx({ attack: { damage: '2d6', damageType: 'Radiant' } }));
    expect(second.data.formula).toBe('2d6');
    expect(second.data.formula.match(/\[Radiant Soul\]/g)).toBeNull();
  });

  it('never re-appends a pre-baked [Radiant Soul] term — execution/index.js owns the direct-path adder', async () => {
    // Lane 1: computeRadiantSoul baked "+ 3 [Radiant Soul]" into attack.damage.
    const baked = await steps[1].handler(makeCtx({
      attack: { damage: '1d10 + 3 [Radiant Soul]', damageType: 'Fire' },
    }));
    expect(baked.data.formula).toBe('1d10 + 3 [Radiant Soul]');
    expect(baked.data.formula.match(/\[Radiant Soul\]/g)).toHaveLength(1);

    // Lane 2: pre-baked term arrives via autoFormulaOverride instead.
    const override = await steps[1].handler(makeCtx({
      autoFormulaOverride: '3d6 + 3 [Radiant Soul]',
      attack: { damageType: 'Radiant' },
    }));
    expect(override.data.formula).toBe('3d6 + 3 [Radiant Soul]');
    expect(override.data.formula.match(/\[Radiant Soul\]/g)).toHaveLength(1);
  });

  it('gates on the passive damageTypes list: Cold appends nothing and stamps nothing; case variants still append', async () => {
    // Near-miss: same holder, same CHA, unarmed latch — only the type differs.
    const cold = await steps[1].handler(makeCtx({ attack: { damage: '3d8', damageType: 'Cold' } }));
    expect(cold.data.formula).toBe('3d8');
    // Zero-stamp leg: type gate fails on the roll step too, so no latch burn.
    const coldRoll = await steps[2].handler({ ...makeCtx({ attack: { damage: '3d8', damageType: 'Cold' } }), formula: '3d8' });
    expect(coldRoll.data.total).toBe(12); // 3+4+5 dice, no adder
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(runtimeRef.store[LATCH_KEY]).toBeUndefined();

    // Case-insensitive falsifier: uppercase 'FIRE' vs lowercased passive list.
    const hot = await steps[1].handler(makeCtx({ attack: { damage: '2d6', damageType: 'FIRE' } }));
    expect(hot.data.formula).toBe('2d6 + 3 [Radiant Soul]');
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled(); // spellContext never stamps
    const hotRoll = await steps[2].handler({ ...makeCtx({ attack: { damage: '2d6', damageType: 'FIRE' } }), formula: hot.data.formula });
    expect(hotRoll.data.total).toBe(10); // 2+5 dice + 3 CHA, derived once
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith(HOLDER, LATCH_KEY, true, 'test-campaign');
  });

  it('adder honesty: nothing is appended without a holder at positive CHA, and nothing is consumed unless the roll actually carried the applied proof byte', async () => {
    // Append gate 1 — non-holder: no passive, nothing appended, nothing stamped.
    const outsider = await steps[1].handler(makeCtx({
      attack: { damage: '2d6', damageType: 'Fire' },
      playerStats: { name: 'Frost Wizard', abilities: [{ name: 'Charisma', bonus: 3 }], automation: { passives: [], actions: [] } },
    }));
    expect(outsider.data.formula).toBe('2d6');
    expect(outsider.data.formula.match(/\[Radiant Soul\]/g)).toBeNull();
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();

    // Append gate 2 — zero-CHA holder: without the NONZERO gate (Q13 signed fold —
    // `chaMod !== 0`, never `> 0`) the formula would carry "+ 0 [Radiant Soul]".
    const zeroCtx = makeCtx({ attack: { damage: '2d6', damageType: 'Fire' }, playerStats: makeHolderStats(0) });
    const zeroCtxResult = await steps[1].handler(zeroCtx);
    expect(zeroCtxResult.data.formula).toBe('2d6');

    // Consumption gate 1 — null roll: roller returns null (formula off-table) → step
    // returns null BEFORE the consumption block; a failed roll must not burn the latch.
    const nullRoll = await steps[2].handler({ ...zeroCtx, formula: '9d100' });
    expect(nullRoll).toBeNull();
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();

    // Consumption gate 2 — stamp-if-applied: a qualifying roll whose formula carries NO
    // '[Radiant Soul]' proof byte (zero-CHA ⇒ nothing appended) burns nothing; the latch
    // stays armed for the next qualifying spell.
    const zeroRoll = await steps[2].handler({ ...zeroCtx, formula: '2d6' });
    expect(zeroRoll.data.total).toBe(7); // 2+5 dice, no adder
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(runtimeRef.store[LATCH_KEY]).toBeUndefined();

    // Proof-byte pass-through: the gate reads the byte, never re-derives chaMod — a
    // genuinely applied (pre-baked) adder still consumes the armed latch.
    const appliedRoll = await steps[2].handler({ ...zeroCtx, formula: '1d10 + 3 [Radiant Soul]' });
    expect(appliedRoll.data.total).toBe(8); // d10 roll of 5 + 3 pre-baked CHA, derived once
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith(HOLDER, LATCH_KEY, true, 'test-campaign');
  });

  it('Q13 signed fold: a negative-CHA holder appends " - N" and the applied proof byte consumes the latch', async () => {
    // RAW (2024 PHB Celestial Patron lv6, public/data/2024/classes.json:12306): "add
    // Charisma modifier to that spell's damage" — the modifier is SIGNED (owner ruling
    // 2026-12-19); a negative CHA SUBTRACTS. ' - N' rendering is load-bearing:
    // diceRoller.js:87 parses [+-]\d+ segments only ('+-2' never rolls).
    const ctx = makeCtx({ attack: { damage: '2d6', damageType: 'Fire' }, playerStats: makeHolderStats(-2) });
    const appended = await steps[1].handler(ctx);
    expect(appended.data.formula).toBe('2d6 - 2 [Radiant Soul]');
    expect(appended.data.formula.match(/\[Radiant Soul\]/g)).toHaveLength(1);

    // The adder LANDED, so the once-per-turn latch burns (#1028 stamp-if-applied holds
    // for negative folds — the feature fired, the modifier it added is negative).
    const rolled = await steps[2].handler({ ...ctx, formula: appended.data.formula });
    expect(rollExpression).toHaveBeenCalledWith('2d6 - 2 [Radiant Soul]');
    expect(rolled.data.total).toBe(5); // 2+5 dice − 2 CHA, derived once
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith(HOLDER, LATCH_KEY, true, 'test-campaign');
    expect(runtimeRef.store[LATCH_KEY]).toBe(true);
  });
});