// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// #1241-family silent-zero census (fix#241): the STRICT-GRAMMAR matrix arms of the
// attackRollBonuses.js rider lanes. The fold-host lane
// (attackRollDamageSteps-automationBonuses.test.js, CANON 2026-11-28) owns the
// happy-path/quiet pins; its diceRoller mock fabricates {total:6} for ANY junk
// (mock :63), so flat tokens / bare constants / unresolved strings silently
// "apply" THERE and it structurally cannot falsify the loud zero-contribution
// arms pinned here (fix#241 ledger law: 'lane mock leniency cannot mask it').
//
// 2026-12-24 trim — legs that duplicated CANON siblings were shed (the sibling
// keeps the strongest version): melee Radiant Strikes apply + Divine Smite QUIET
// + heavy proficiency/NaN-gate + df stamp/missing-level/roll-null/modal + whb
// apply/stamp (automationBonuses), n20 Overwhelming Strike disk row
// (natural20-celestial :394 + automationBonuses Math.max default). What stays is
// ONLY what no sibling can falsify:
//   site 1 melee shape-gate LOUD ............... lenient host fabricates a roll for every junk face
//   site 3 heavy eval→dice-STRING reroll + honest-zero ... no sibling eval mock returns a dice string or 0
//   site 4 df deterministic single-die bytes (rolls) ...... sibling :391 delegates ('values live in the census lane')
//   site 5 weapon-hit shape-gate + roll-null LOUD ......... zero sibling coverage (lunarForm/spellDiscriminator/whb checked)
//   site 6 n20 missing-expression / neither-leg LOUD + numeric-string
//     flat coercion ............................ n20-cel covers dice / number-flat / type-gates only
// (site 2 monk lane RETIRED fixpass#1126 S6 — the fabricated non-book 'Elemental
//  Strike' row and its dead attunement-key lane deleted with it.)
//
// Strict diceRoller stub (#829 deterministic; junk → NULL, never a fabricated
// roll): rollOne mirrors the REAL parseExpression grammar (anchored NdM[/±const]).
//
// Disk census bytes pinned here (READ-ONLY quotes):
//   2024/classes.json Divine Fury first_hit_while_raging '1d6 + barbarian_level / 2'
//       feature text: "extra damage equal to 1d6 plus half your Barbarian level
//       (round down)" → Math.floor halving MATCHES RAW (flat stays flat, dice stay dice).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../dice/diceRoller.js', () => {
  const rollOne = (part) => {
    const cleaned = String(part).trim().replace(/\s+/g, '');
    const m = cleaned.match(/^(\d*)d([1-9]\d*)((?:[+-]\d+)*)$/i);
    if (!m) return null;
    const c = parseInt(m[1] || '1', 10), s = parseInt(m[2], 10);
    const mod = (m[3].match(/[+-]\d+/g) || []).reduce((a, b) => a + parseInt(b, 10), 0);
    const rolls = Array(c).fill(Math.floor(s / 2) + 1);
    return { total: rolls.reduce((a, b) => a + b, 0) + mod, rolls, modifier: mod };
  };
  return {
    // junk/flat STRICT-null: mirrors the REAL parseExpression grammar — the fold-host
    // mock's {total:6} fallback is exactly what this file must NOT have.
    rollExpression: vi.fn((f) => {
      if (!f) return null;
      const base = String(f).replace(/\s*\[.*?\]\s*/g, '').trim();
      if (!base) return null;
      return rollOne(base);
    }),
    rollExpressionDoubled: vi.fn(),
    rollExpressionMaximized: vi.fn(),
    parseConstant: vi.fn((f) => {
      const n = String(f || '').replace(/\s*\[.*?\]\s*/g, '').trim().match(/^[+-]?\d+$/);
      return n ? parseInt(n[1], 10) : null;
    }),
  };
});

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
// Controlled token evaluator mirroring automationExpressions.js return contract:
// STRINGS for dice formulas (:249) and unresolved tokens (:259), numbers for
// arithmetic tokens — the exact shapes the heavy-lane NaN gate must survive.
vi.mock('../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => {
    if (expr === 'rage_damage_d6') return '4d6';       // dice STRING leg (:249 shape)
    if (expr === 'true_zero') return 0;                 // honest-zero leg
    return expr;                                         // unresolved → string passthrough (:259)
  }),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({ getActiveBuffs: vi.fn(() => []) }));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../brutalStrikeSelection.js', () => ({ selectBrutalStrikeRiders: vi.fn(() => []) }));

const { buildAutomationBonusesStep, buildWeaponHitBonusesStep, buildNatural20BonusesStep } = await import('./attackRollBonuses.js');
const { rollExpression } = await import('../../dice/diceRoller.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');

function ctx(overrides = {}) {
  return {
    playerStats: { name: 'TestChar', level: 5, proficiency: 3, abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 2 }], automation: { actions: [], passives: [] } },
    campaignName: 'test-campaign',
    attack: { name: 'Longsword', damageType: 'Slashing', abilityName: 'Strength', properties: ['Heavy'] },
    isMeleeOrUnarmed: true,
    hit: true,
    formula: '1d8+3', total: 11, rolls: [8, 3],
    ...overrides,
  };
}
const rider = (extra) => ({ type: 'damage_bonus', name: 'Broken Rider', damageType: 'radiant', ...extra });
const withActions = (actions, o = {}) => ctx({ playerStats: { name: 'TestChar', level: 5, proficiency: 3, abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 2 }], automation: { actions, passives: [] } }, ...o });
const ragingImpl = (_name, key) => (key === 'activeBuffs' ? [{ damageBonusExpression: 'rage_damage' }] : null);

describe('#1241-family silent-zero census — strict-grammar matrix arms the lenient fold-host cannot falsify', () => {
  let errSpy;
  beforeEach(() => { errSpy = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); getRuntimeValue.mockReturnValue(null); });

  // ── site 1: applyMeleeWeaponHitBonuses — shape-gate LOUD ─────────────────────
  // The lenient fold-host fabricates {total:6} for all three faces below, so only
  // this strict stub can observe the pre-roll shape-gate decline.
  it.each([
    { label: 'flat token', expr: 'radiance_bonus' },
    { label: 'bare constant', expr: '4' },
    { label: 'empty string', expr: '' },
  ])('melee lane $label "$expr" → console.error, zero bytes, no roll', async ({ expr }) => {
    const r = await buildAutomationBonusesStep().handler(withActions([rider({ trigger: 'melee_weapon_hit', damageExpression: expr })]));
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unrecognized melee weapon-hit rider "Broken Rider"'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('zero contribution'));
  });

  // ── site 3: applyHeavyWeaponHitBonusEntry — eval→dice-STRING reroll + honest-zero ──
  // No sibling eval mock returns a dice string or 0 (automationBonuses': proficiency
  // or null only) — these two resolveHeavyBonus legs live here.
  it('heavy dice-string from eval re-rolls honestly: + 4d6 [name] with rolls carried', async () => {
    // eval returns the STRING '4d6' (:249 dice-formula shape) — the old code fed the
    // string to acc.total → NaN poison; now it re-rolls the resolved bytes.
    const r = await buildAutomationBonusesStep().handler(withActions([rider({ trigger: 'melee_heavy_weapon_hit', name: 'Hammer Rage', damageExpression: 'rage_damage_d6', damageType: 'same_as_weapon' })]));
    expect(r.data).toEqual({ formula: '1d8+3 + 4d6 [Hammer Rage]', total: 27, rolls: [8, 3, 4, 4, 4, 4] });
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('heavy honest-zero (eval→0) stays quiet and adds no bytes', async () => {
    const r = await buildAutomationBonusesStep().handler(withActions([rider({ trigger: 'melee_heavy_weapon_hit', damageExpression: 'true_zero' })]));
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(errSpy).not.toHaveBeenCalled();
  });

  // ── site 4: applyDivineFuryBonuses — deterministic single-die bytes ────────────
  // The fold-host :391 pins formula/stamp with its lenient total and delegates the
  // deterministic dice values ("live in the census lane") — this is the df lane's
  // only full-acc pin including the rolls array.
  it('divine fury RAW-canonical disk bytes roll + append + stamp (halving flat, dice intact)', async () => {
    getRuntimeValue.mockImplementation(ragingImpl);
    const r = await buildAutomationBonusesStep().handler(withActions([rider({ trigger: 'first_hit_while_raging', name: 'Divine Fury', damageExpression: '1d6 + barbarian_level / 2', damageType: 'radiant' })]));
    // lv5 → floor(5/2)=2 → '1d6 + 2' → die 4 + 2. Math.floor matches RAW "round down".
    expect(r.data).toEqual({ formula: '1d8+3 + 1d6 + 2 [radiant]', total: 17, rolls: [8, 3, 4] });
    expect(errSpy).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_divineFuryUsedRound', { round: 1, activeCreature: 'TestChar' }, 'test-campaign');
  });

  // ── site 5: applyWeaponHitBonus — shape-gate + roll-null LOUD ─────────────────
  // Zero sibling coverage (lunarForm / spellDiscriminator / weaponHitBonuses legs
  // checked): the lenient fold-host fabricates a roll for 'blessed_touch' too.
  it('weapon-hit lane unrecognized token → LOUD, zero bytes, uses untouched', async () => {
    const r = await buildWeaponHitBonusesStep().handler(withActions([rider({ trigger: 'weapon_attack_hit', name: 'Blessed Touch', damageExpression: 'blessed_touch' })]));
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unrecognized weapon-hit rider "Blessed Touch"'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('uses untouched'));
  });

  it('weapon-hit lane roll-null → LOUD, no consume/stamp (frenzy :105 vocabulary)', async () => {
    const c = withActions([rider({ trigger: 'weapon_attack_hit', name: 'Dreadful Strikes', damageExpression: '1d4', oncePerTurn: true })]);
    rollExpression.mockReturnValueOnce(null);
    const r = await buildWeaponHitBonusesStep().handler(c);
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('failed to roll dice expression "1d4"'));
  });

  // ── site 6: buildNatural20BonusesStep — missing-expression + neither-leg loud ──
  // n20-cel owns dice-app / number-flat / type-gates; these loud arms and the
  // string-input flat coercion are unposed there.
  it('natural20 missing extraDamageExpression → LOUD, ctx bytes intact', async () => {
    const c = ctx({ isNatural20: true, playerStats: withActions([rider({ trigger: 'natural_20_attack_roll', extraDamageType: 'radiant' })], {}).playerStats });
    const r = await buildNatural20BonusesStep().handler(c);
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(rollExpression).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('"Broken Rider" missing extraDamageExpression — zero extra'));
  });

  it('natural20 unknown token extra expression → LOUD neither-roll-nor-flat, zero extra', async () => {
    const c = ctx({ isNatural20: true, playerStats: withActions([rider({ trigger: 'natural_20_attack_roll', extraDamageExpression: 'doom_blade', extraDamageType: 'radiant' })], {}).playerStats });
    const r = await buildNatural20BonusesStep().handler(c);
    expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('neither rolls nor resolves to a finite flat'));
  });

  it('natural20 numeric-string expression coerces flat honestly (+6, no noise)', async () => {
    // The ONLY string-input falsifier of the Number(expr) coercion: n20-cel's flat
    // pins pass resolved NUMBERS (5 / 0), which survive a dropped Number() leg.
    const c = ctx({ isNatural20: true, playerStats: withActions([rider({ trigger: 'natural_20_attack_roll', extraDamageExpression: '6', extraDamageType: 'force' })], {}).playerStats });
    const r = await buildNatural20BonusesStep().handler(c);
    expect(r.data).toEqual({ formula: '1d8+3 + 6 [force]', total: 17, rolls: [8, 3] });
    expect(errSpy).not.toHaveBeenCalled();
  });
});