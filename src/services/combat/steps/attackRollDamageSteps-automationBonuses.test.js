// @maintained-by-ai 2026-11-28
// attackRollDamageSteps-automationBonuses lane: CANON for attackRollBonuses.js
// steps[10] automationBonuses + steps[11] weaponHitBonuses generic guards (no other
// file in the repo touches melee_weapon_hit, melee_heavy_weapon_hit, or
// first_hit_while_raging; the monk_weapon_or_unarmed_hit / _Elemental_Attunement_option
// lane retired with the fabricated non-book level-10 'Elemental Strike' row,
// fixpass#1126 S6 — the remaining monk-trigger disk rows are save_only Stunning Strike).
// Exact bytes hand-derived from the deterministic diceRoller stub (#829/#815: NdM →
// each die floor(M/2)+1); full-acc pins, never a loop-oracle (#1007/#710);
// campaign-keyed store bytes (#1021); near-miss co-located (#948); falsifiable
// per-clause guards (#842); honest titles (#910); no range-only pins (#973); zero
// wall-clock — round economy is seam-mocked (#app).
//
// PRESERVED cites (#936 fold arms — load-bearing, who cites them):
//   frenzy loud-decline + 5 guard arms .. attackRollBonuses.frenzy-cla147.test.js (#1026; flat-decline flip ledger silent-zero)
//   weaponHitBonuses modal ' or ' CANON . attackRollBonuses-spellDiscriminator.test.js (#1025, its :29 cites this file's ' or ' modal)
//   whb oncePerTurn-skip / uses-depleted / option-skip / upgraded-suppress / stamp /
//   both-triggers / condition ........... attackRollBonuses-lunarForm.test.js (never re-driven there, #1024/#1028)
//   brutalStrike inactive guard ......... attackRollBonuses-brutalStrike.test.js:18 ("guards folded … live in automationBonuses.test.js")
//   celestial bonusValue<=0 zero-guard .. attackRollBonuses-cla048-celestial-rider.test.js:12 (this file is its SOLE owner — see trim note)
//
// 2026-11-28 trim (carried rec from run2#2205, VERIFIED against both sibling bodies):
// the celestialRevelation guard suite here duplicated the natural20-celestial sibling
// leg-for-leg on identical source branches (attackRollBonuses.js celestial handler
// :503-538) — shed, owner cites in parens: riderless (n20-cel :508, stronger: exercises
// the rider filter with non-matching passives + pins buffs never read), buffless
// (n20-cel :518), rider-mismatch (n20-cel :525), latch-inert (n20-cel :535, stronger:
// round-2 variant), Inner Radiance dice-app (n20-cel :570) + oncePerTurn stamp-call
// bytes (n20-cel :556, shared code path, name-driven key). KEPT zero-guard '0': the
// ONLY falsifier of the `bonusValue <= 0` sub-condition (:529) — sibling :546 uses
// 'not_a_dice' (fails the typeof arm) and survives a drop-`<=0` mutation; cla048 :12
// cites this file for it. Also shed n20 missing-extraDamageType (source :466 branch):
// redundant with n20-cel :316, which additionally pins the rider name in the error.
// n20 Math.max default stays: sole STR<DEX fixture (sibling disk-row pin is STR 4 >
// DEX 3 and survives a STR-first-fallback mutation).
//
// Earlier applied recs (unchanged legs): #1022 brutal-strike dice/te folded to the bs
// lane (inactive guard stays, cited); #1023 Hamstring Blow clock leg HERE is the ONLY
// falsifier of the speed_reduction/addExpiration branch (:231-:252) app-wide — te
// full-object + exact payload + grant log; #1027 generic arms exact-acc + modal
// zero-stamp negative pins; #1035 celestial fixtures re-pointed past the targetName
// short-circuit (the :503 arm itself stays CANON in n20-cel :498); #1241 silent-zero
// legs (heavy proficiency-token eval-number, heavy NaN-string loud gate, melee Divine
// Smite QUIET exemption, df disk-canonical dice+flat, df missing-level + roll-null
// loud) — strict-grammar loud-vs-quiet CANON matrix lives in
// attackRollBonuses-silentZero-census.test.js (host fallback mock below fabricates rolls
// for junk and cannot falsify those arms — fix#241 lens law).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((f) => {
    if (!f || f === '0') return null;
    const base = f.replace(/\s*\[.*?\]\s*/g, '').trim();
    if (!base) return null;
    const m = base.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (m) {
      const c = parseInt(m[1], 10), s = parseInt(m[2], 10), mod = m[3] ? parseInt(m[3], 10) : 0;
      const rolls = Array(c).fill(Math.floor(s / 2) + 1);
      return { total: rolls.reduce((a, b) => a + b, 0) + mod, rolls, modifier: mod };
    }
    const n = base.match(/^(\d+)$/);
    if (n) return { total: parseInt(n[1], 10), rolls: [parseInt(n[1], 10)], modifier: 0 };
    return { total: 6, rolls: [6], modifier: 0 };
  }),
  rollExpressionDoubled: vi.fn(),
  rollExpressionMaximized: vi.fn(),
  parseConstant: vi.fn((s) => (/^\d+$/.test(String(s)) ? Number(s) : undefined)),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({ getCombatContext: vi.fn(), getTargetFromAttacker: vi.fn() }));
vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(() => Promise.resolve({ lastAttack: {} })),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  // fixpass#1247: writeTargetEffectsBucket's empty-bucket leg calls
  // deleteRuntimeKey — the mock lacked it, exposed by the refused-grant pin
  // (a zero-grant loop leaves the bucket empty). Honest completion, no
  // behavior change for the non-empty lanes.
  deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
  hasTwoWeaponFighting: vi.fn(() => false),
  collectWeaponMastery: vi.fn(),
  evaluateAutoExpression: vi.fn((expr, ps) => expr === 'proficiency_bonus' ? ps?.proficiency || 0 : null),
}));
vi.mock('../../rules/combat/applyDamage.js', () => ({ applyDamageToTarget: vi.fn() }));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getAttackRiderOptions: vi.fn(() => Promise.resolve([])),
  getAttackRiderOptionsByContext: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
  hasBardicInspirationOffense: vi.fn(() => false),
  getBardicInspirationDieSize: vi.fn(() => null),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({ getActiveBuffs: vi.fn(() => []) }));
vi.mock('../../ui/utils.js', () => ({ default: { guid: () => 'test-guid-123' } }));
vi.mock('./features/index.js', () => ({ featureModules: [] }));
vi.mock('../../automation/handlers/combat/weaponMasteryHandler.js', () => ({ applyMasteryEffect: vi.fn(() => Promise.resolve()) }));
vi.mock('../../rules/combat/rangeValidation.js', () => ({ getDistanceFeet: vi.fn(() => 3) }));
vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id', promise: Promise.resolve({ success: true }) })),
}));
vi.mock('../../rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { rollExpression } = await import('../../dice/diceRoller.js');
const { addEntry } = await import('../../ui/logService.js');
const { loadCombatSummary } = await import('../../encounters/combatData.js');
const { getActiveBuffs } = await import('../../automation/common/buffToggle.js');
const { addExpiration } = await import('../../rules/effects/expirations.js');

function makeCtx(overrides = {}) {
  return {
    attack: {},
    playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }], automation: { actions: [], passives: [] }, level: 5, proficiency: 3 },
    proceedWithDamage: vi.fn(),
    campaignName: 'test-campaign',
    ...overrides,
  };
}
function buffsMock(b) { vi.mocked(getActiveBuffs).mockReturnValue(b); }
function gvImpl(fn) { getRuntimeValue.mockImplementation(fn); }
// frenzy ctx: raging (advantage + rage damage buff) STR melee hit, +2 FLAT rider —
// the silent-zero ledger fixture: post-fix it declines LOUD (zero rolls/bytes/stamp).
function frenzyCtx(overrides = {}) {
  return makeCtx({
    isMeleeOrUnarmed: true,
    hit: true,
    attack: { abilityName: 'Strength' },
    playerStats: { name: 'TestChar', level: 5, class: { class_levels: [{ rage_damage: 2 }] }, automation: { actions: [{ type: 'damage_bonus', trigger: 'reckless_attack_hit_while_raging', damageExpression: '2', damageType: '' }] } },
    formula: '1d8+3', total: 11, rolls: [8, 3],
    ...overrides,
  });
}
const FRENZY_BUFFS = [{ effect: 'advantage_attacks_advantage_against' }, { damageBonusExpression: '1d6' }];

describe('buildAttackRollDamageSteps - automationBonuses', () => {
  let steps;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(loadCombatSummary).mockImplementation(() => Promise.resolve({ lastAttack: { hit: true } }));
    steps = buildAttackRollDamageSteps();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  // ── automationBonuses (steps[10]) ──
  describe('automationBonuses step', () => {
    describe('condition', () => {
      const cond = (o) => steps[10].condition(makeCtx(o));
      it('true when automation exists', () => expect(cond({ playerStats: { automation: { actions: [] } } })).toBe(true));
      it('false when automation missing', () => expect(cond({ playerStats: { automation: {} } })).toBe(false));
    });
    describe('handler', () => {
      it('returns data unchanged when no matching actions', async () => {
        const r = await steps[10].handler(makeCtx({ isMeleeOrUnarmed: true, formula: '1d8+3', total: 11, rolls: [8, 3] }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      });

      // CLA-280 melee/unarmed gate (:20): one true-flag gain, one false-flag skip —
      // distinguishable rider bytes; unarmed shares the same isMeleeOrUnarmed flag.
      it('CLA-280: melee hit gains +1d8 [radiant] (exact acc)', async () => {
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { weaponType: 'melee', properties: ['Versatile'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_weapon_hit', damageExpression: '1d8', damageType: 'Radiant' }] } },
          formula: '1d8+5', total: 10, rolls: [5, 5],
        }));
        expect(r.data).toEqual({ formula: '1d8+5 + 1d8 [radiant]', total: 15, rolls: [5, 5, 5] });
      });
      it('CLA-280: ranged attack gains NO melee_weapon_hit bonus (exact bytes)', async () => {
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: false,
          attack: { weaponType: 'ranged', properties: ['Ammunition', 'Heavy', 'Range'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_weapon_hit', damageExpression: '1d8', damageType: 'Radiant' }] } },
          formula: '1d8+3', total: 8, rolls: [5, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 8, rolls: [5, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // Class A corrupt-face refusal pin (#1098 attack-lane family — the :57
      // chain): a type-missing rider AND a typeless attack row is a
      // corrupt-only face (disk census: every melee_weapon_hit row that
      // reaches this lane authors damageType — Radiant Strikes 'Radiant';
      // attack rows derive damage_type from equipment.json) — decline LOUD
      // with zero contribution. The retired `|| 'Slashing'` tail laundered a
      // fabricated label into the formula for this face.
      it('melee hit with a type-missing rider + typeless attack declines loud with zero contribution', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { weaponType: 'melee' },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_weapon_hit', damageExpression: '1d8' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('zero contribution');
      });

      // fixpass#1126 S6: the monk_weapon_or_unarmed_hit pins retired with the lane —
      // the fabricated non-book level-10 'Elemental Strike' row is deleted from
      // 2024/classes.json and its '_Elemental_Attunement_option' read (fabricated
      // `|| 'fire'` default; zero writers in all git history) is gone from
      // attackRollBonuses.js.

      // Heavy weapon (:115 chain): explicit type appends; the no-type rider
      // declines LOUD with zero contribution — Class A flip (#1098 attack-lane
      // family): the retired `|| 'Slashing'` fallback tail fabricated a label
      // for the corrupt rider; the authored chain (rider type, else the
      // attack row's) is unchanged. Distinguishable by dice (1d6 vs 1d8).
      it('heavy hit appends explicit [slashing]; a type-missing rider declines loud with zero contribution', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Heavy'] },
          playerStats: { name: 'TestChar', automation: { actions: [
            { type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d6', damageType: 'slashing' },
            { type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d8' },
          ] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d6 [slashing]', total: 15, rolls: [8, 3, 4] });
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('zero contribution');
      });

      // Class A corrupt-face refusal pin (the same_as_weapon LABEL leg — the
      // #1102 face-9 determination corrected by fixpass#1123 S54): a
      // same_as_weapon row with NO name declines ONLY when the attack row ALSO
      // carries no damageType — NEITHER authored leg exists (attack rows derive
      // damage_type from equipment.json, zero typeless) = corrupt-only: decline
      // LOUD with zero contribution; the fabricated '[slashing]' tail never
      // launders a label again. The healthy nameless face (typed attack row →
      // borrowed weapon type) is pinned directly below.
      it('heavy same_as_weapon rider with no name AND a typeless attack row declines loud with zero contribution', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Heavy'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d8', damageType: 'same_as_weapon' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
      });

      // fixpass#1123 S54 healthy-face pin (the resolver-level falsifier of the
      // face-9 mis-determination): same_as_weapon DECLARES the weapon's type —
      // a nameless rider on a TYPED attack row is HEALTHY: the label leg
      // borrows the attack row's OWN authored damageType (the
      // frenzyDamageLabel/natural20DamageLabel house resolution), never a
      // fabricated label and never a zero contribution. End-to-end twin:
      // useAttackDamageResolution.automationDamage.test.js (Greataxe 'Slashing'
      // → '+ 1d4 [slashing]'); disk-canonical NAMED-row byte-identity twin:
      // the proficiency_bonus pin below + attackRollBonuses-silentZero-census.
      it('heavy same_as_weapon rider with no name on a typed attack borrows the weapon type', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Heavy'], damageType: 'Slashing' },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d8', damageType: 'same_as_weapon' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d8 [slashing]', total: 16, rolls: [8, 3, 5] });
        expect(errSpy).not.toHaveBeenCalled();
      });

      // ── #1241-family silent-zero sweep legs (fold-host mock specialization; the
      //    canonical loud-vs-quiet matrix lives in attackRollBonuses-silentZero-
      //    census.test.js — these three pin what ONLY this host's mocks can):
      // disk-canonical Heavy Weapon Mastery token ('proficiency_bonus', 2024/
      // feats.json): the eval→number leg pinned as numeric-string-safe.
      it('heavy disk token proficiency_bonus → + 3 [Heavy Weapon Mastery] flat, total stays NUMBER', async () => {
        rollExpression.mockReturnValueOnce(null); // defeat host lenient fallback mock fabricating a roll for the token
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Heavy'] },
          playerStats: { name: 'TestChar', proficiency: 3, automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', name: 'Heavy Weapon Mastery', damageExpression: 'proficiency_bonus', damageType: 'same_as_weapon' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 3 [Heavy Weapon Mastery]', total: 14, rolls: [8, 3] });
        expect(typeof r.data.total).toBe('number');
      });
      // NaN-on-string gate: evaluateAutoExpression's documented STRING returns
      // (automationExpressions :249/:259) must never reach acc.total — pre-fix the
      // `if (!bonusValue) return` guard passed 'frost_bite' through to '+=' (NaN).
      it('heavy unresolved eval string → console.error, zero bytes, total unpoisoned (NaN gate)', async () => {
        const { evaluateAutoExpression } = await import('../../combat/automation/automationService.js');
        rollExpression.mockReturnValue(null); // raw + eval-string legs BOTH null (lenient fallback mock would fabricate)
        vi.mocked(evaluateAutoExpression).mockReturnValueOnce('frost_bite');
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Heavy'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', name: 'Frost Bite', damageExpression: 'frost_bite' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('did not resolve to a finite number'));
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('zero contribution'));
      });
      // Divine Smite opt-in exemption (disk classes.json verbatim bytes): the ONLY
      // melee_weapon_hit passenger that can never roll — spell_slot_level keeps it
      // inert QUIET; a blanket loud would scream every paladin melee hit.
      it('melee Divine Smite spell_slot_level row → inert QUIET: no roll, no bytes, no console.error', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { weaponType: 'melee', properties: ['Versatile'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_weapon_hit', name: 'Divine Smite', damageExpression: '2d8 + (spell_slot_level - 1)d8', damageType: 'Radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(errSpy).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('skips melee_heavy when weapon is not Heavy (exact bytes)', async () => {
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          attack: { properties: ['Finesse'] },
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d6', damageType: 'slashing' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      });

      // Frenzy fold (#936, cited #1026): one loud-decline + five clause-guards
      // each byte-pinned with zero latch write.
      // Ledger silent-zero flip (was 'applies frenzy +2 …'): the flat '2' fixture
      // was mock-leniency fake-green — the mock fabricates rolls for constants and
      // non-dice text (host mock fallback branch), while the REAL diceRoller parseExpression
      // (:46) is dice-only and RAW Frenzy is 'rage_damage_d6' dice (disk canon;
      // canonical dice application is cla147 lane CANON). Now flat non-dice
      // expressions decline LOUD: zero contribution, zero rolls, zero stamp.
      it('frenzy: flat non-dice expression declines LOUD — formula intact, no roll, no stamp', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        gvImpl((_, p) => p === 'activeBuffs' ? FRENZY_BUFFS : null);
        const r = await steps[10].handler(frenzyCtx());
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unrecognized frenzy expression'));
      });
      it('frenzy: miss gains no bonus and never stamps the latch', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? FRENZY_BUFFS : null);
        const r = await steps[10].handler(frenzyCtx({ hit: false }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('frenzy: no reckless advantage buff → no bonus, no stamp', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        const r = await steps[10].handler(frenzyCtx());
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('frenzy: no rage damage buff → no bonus, no stamp', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? [{ effect: 'advantage_attacks_advantage_against' }] : null);
        const r = await steps[10].handler(frenzyCtx());
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('frenzy: Dexterity attack → no bonus, no stamp', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? FRENZY_BUFFS : null);
        const r = await steps[10].handler(frenzyCtx({ attack: { abilityName: 'Dexterity' } }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('frenzy: latch already used this round → no bonus', async () => {
        gvImpl((_, p) => p === '_frenzyUsedRound' ? { round: 1, activeCreature: 'TestChar' } : p === 'activeBuffs' ? FRENZY_BUFFS : null);
        const r = await steps[10].handler(frenzyCtx());
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // Divine fury: level-halved expression resolves, appends, stamps; modal pauses
      // before any write. #1241-family re-point to DISK-CANONICAL bytes
      // ('1d6 + barbarian_level / 2', 2024/classes.json Divine Fury): dice stay dice,
      // the halving folds to a flat round-down constant — RAW "half your Barbarian
      // level (round down)" MATCHES the Math.floor recipe (census-honest, unchanged).
      // Pre-fix this arm baked flat 'barbarian_level / 2' → mock-lenient '+ 2' green;
      // canonical shape is pinned here, strict-grammar loud arms live in the census lane.
      it('divine fury while raging: disk-canonical 1d6 + barbarian_level / 2 → dice+flat [radiant], stamps once', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', name: 'Divine Fury', damageExpression: '1d6 + barbarian_level / 2', damageType: 'radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        // host lenient fallback mock fabricates {total:6} for the space-modifier bytes —
        // exact-append + stamp pinned; deterministic single-die values live in the census lane.
        expect(r.data.formula).toBe('1d8+3 + 1d6 + 2 [radiant]');
        expect(r.data.total).toBe(17);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_divineFuryUsedRound', { round: 1, activeCreature: 'TestChar' }, 'test-campaign');
      });
      // #1241-family: no finite level → the halving recipe would bake 'NaN' into the
      // expression; declined LOUD pre-roll, latch untouched.
      it('divine fury missing level → console.error pre-roll, zero bytes, latch untouched', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        gvImpl((_, p) => p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', name: 'Divine Fury', damageExpression: '1d6 + barbarian_level / 2', damageType: 'radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('no finite character level'));
      });
      it('divine fury: latch already used this round → no bonus, no stamp', async () => {
        gvImpl((_, p) => p === '_divineFuryUsedRound' ? { round: 1, activeCreature: 'TestChar' } : p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', damageExpression: '2', damageType: 'radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      // fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the
      // corrupt-latch NaN gate on _divineFuryUsedRound. Non-record faces and
      // corrupt-.round records are BOTH corrupt under the canonical
      // { round, activeCreature } shape — the guard must fail closed (no bonus,
      // zero writes) instead of answering "not spent" and re-firing divine fury
      // in the same round. The disk-canonical '1d6 + barbarian_level / 2'
      // fixture makes the falsifier strong: pre-fix the rider APPLIES (the
      // :329 arm pins those exact bytes). The corrupt face is never repaired or
      // overwritten; the unset baseline is already CANON at the :329 arm.
      it.each([
        ['a non-record string', 'Divine Fury'],
        ['a raw number', 4],
        ['a record with a non-numeric round', { round: 'abc' }],
        ['a record with a NaN round', { round: NaN }],
        ['a record with an Infinity round', { round: Infinity }],
      ])('round-latch NaN gate: corrupt _divineFuryUsedRound (%s) fails closed — no bonus, no stamp, one loud console.error', async (_label, face) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const latchSeed = { _divineFuryUsedRound: face };
        gvImpl((_, p) => (p === '_divineFuryUsedRound' ? latchSeed._divineFuryUsedRound : p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null));
        try {
          const r = await steps[10].handler(makeCtx({
            isMeleeOrUnarmed: true,
            playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', name: 'Divine Fury', damageExpression: '1d6 + barbarian_level / 2', damageType: 'radiant' }] } },
            formula: '1d8+3', total: 11, rolls: [8, 3],
          }));
          expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
          expect(setRuntimeValue).not.toHaveBeenCalled(); // no stamp (no repair)
          expect(addEntry).not.toHaveBeenCalled(); // no refusal row
          expect(latchSeed._divineFuryUsedRound).toBe(face); // never repaired or overwritten
          expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
          expect(errSpy).toHaveBeenCalledWith('[attackRollBonuses] Refusing divine fury bonus — stored round latch is not a finite number:', 'TestChar', '_divineFuryUsedRound');
        } finally {
          errSpy.mockRestore();
        }
      });
      it('divine fury: not raging → no bonus, no stamp', async () => {
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', damageExpression: '2', damageType: 'radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      // #1026-fix same-shape arm: roll null (empty acc) ⇒ latch NOT burned. Pre-fix
      // fingerprint was the burned-round pair: byte-identical formula + stamp fired.
      // #1241-family sharpen: the null leg is now LOUD (was silent-zero).
      it('divine fury: roll null → zero rider bytes AND zero stamp (write-only-if-applied), LOUD', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        gvImpl((_, p) => p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        vi.mocked(rollExpression).mockReturnValueOnce(null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', damageExpression: '0', damageType: 'radiant' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(rollExpression).toHaveBeenCalledWith('0');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('failed to roll expression "0"'));
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('zero contribution, latch untouched'));
      });
      it('divine fury: "radiant or necrotic" opens divineFury modal, pending data, zero writes', async () => {
        gvImpl((_, p) => p === 'activeBuffs' ? [{ damageBonusExpression: '1d6' }] : null);
        const setDF = vi.fn();
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          setDivineFuryChoice: setDF,
          playerStats: { name: 'TestChar', level: 5, automation: { actions: [{ type: 'damage_bonus', trigger: 'first_hit_while_raging', damageExpression: '2', damageType: 'radiant or necrotic' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.modal).toEqual({ type: 'divineFury', props: { damageType: 'radiant or necrotic' } });
        expect(r.data).toEqual({ _divineFuryPending: true, bonusExpr: '2', bonusTotal: 2, bonusRolls: [2] });
        expect(setDF).toHaveBeenCalledWith('radiant or necrotic');
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // Brutal strike fold (#1022): inactive guard here (cited by bs lane :18); dice/
      // selection/te application CANON is the bs lane's exact-byte t1/t2 (#986 order).
      it('brutalStrike inactive: sticky null → formula byte-identical, zero te writes', async () => {
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          targetName: 'Orc',
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'attack_rider', trigger: 'strength_attack_hit_after_reckless', damageExpression: '1d6', damageType: 'slashing' }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
      });
      // #1023: ONLY falsifier of the speed_reduction clock branch (:231-:252)
      // app-wide — Hamstring Blow te full-object + addExpiration exact payload + grant log.
      // fixpass#1247 (B5-13 S207 batch 1): the fixture rides the LIVE data shape
      // (2024/classes.json:413-414 — value "15_ft_until_start_of_next_turn");
      // the old valueless fixture relied on brutalStrikeFeet's RETIRED
      // `return fallback` launder (the no-legacy policy migrates the fixture
      // with the removal — the valueless shape is now refused, pinned below).
      it('Hamstring Blow: speed_reduction te granted, addExpiration clock armed, grant logged', async () => {
        gvImpl((_, p) => p === '_brutalStrikeActive' ? true : p === '_brutalStrikeEffects' ? ['Hamstring Blow'] : p === 'targetEffects' ? [] : null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          targetName: 'Goblin',
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'attack_rider', name: 'Brutal Strike', featureLevel: 9, trigger: 'strength_attack_hit_after_reckless', damageExpression: '1d6', damageType: 'slashing', options: [{ name: 'Hamstring Blow', effect: 'speed_reduction', value: '15_ft_until_start_of_next_turn' }] }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d6 [slashing]', total: 15, rolls: [8, 3, 4] });
        expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')).toEqual([
          ['campaign', 'targetEffects', [{
            target: 'Goblin', source: 'TestChar', option: 'Hamstring Blow',
            effect: 'speed_reduction', value: 15, duration: 'until_start_of_next_turn',
          }], 'test-campaign'],
        ]);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
          attackerName: 'TestChar', targetName: 'Goblin',
          effects: [{ type: 'remove_target_effect', effectKey: 'speed_reduction', source: 'TestChar', option: 'Hamstring Blow', target: 'Goblin' }],
          campaignName: 'test-campaign', rounds: undefined, expireOnCreatureName: 'TestChar',
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
          type: 'ability_use', characterName: 'TestChar', abilityName: 'Hamstring Blow',
          description: "Hamstring Blow: Goblin speed reduced 15 ft until start of TestChar's next turn", targetName: 'Goblin',
        });
      });

      // fixpass#1247 (B5-13 S207 batch 1): the retired `return fallback` launder
      // FABRICATED a 15-ft grant value for an option that authors no parsable
      // token. Producer census: every live option embeds the feet in a token
      // (2024/classes.json:409/414), so an unparsable option is corrupt-only →
      // the grant refuses LOUDLY with zero writes (the lane's `!grant` skip —
      // no te grant, no clock, no grant log; the rider dice leg is unaffected).
      it('a valueless Hamstring Blow option refuses loudly — no fabricated 15-ft grant (B5-13, fixpass#1247)', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        gvImpl((_, p) => p === '_brutalStrikeActive' ? true : p === '_brutalStrikeEffects' ? ['Hamstring Blow'] : p === 'targetEffects' ? [] : null);
        const r = await steps[10].handler(makeCtx({
          isMeleeOrUnarmed: true,
          targetName: 'Goblin',
          playerStats: { name: 'TestChar', automation: { actions: [{ type: 'attack_rider', name: 'Brutal Strike', featureLevel: 9, trigger: 'strength_attack_hit_after_reckless', damageExpression: '1d6', damageType: 'slashing', options: [{ name: 'Hamstring Blow', effect: 'speed_reduction' }] }] } },
          formula: '1d8+3', total: 11, rolls: [8, 3],
        }));
        // The rider dice leg still applies (the refusal is grant-only)...
        expect(r.data).toEqual({ formula: '1d8+3 + 1d6 [slashing]', total: 15, rolls: [8, 3, 4] });
        // ...but zero fabricated grant bytes: no Hamstring te, no clock, no log.
        expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')
          .some(c => (c[2] || []).some(te => te?.option === 'Hamstring Blow'))).toBe(false);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry.mock.calls.map(c => c[1]).some(e => e?.abilityName === 'Hamstring Blow')).toBe(false);
        expect(consoleError).toHaveBeenCalledWith(
          '[brutalStrike] option "Hamstring Blow" authors no parsable feet token (value/effect) — refusing to fabricate a grant value (B5-13):',
          undefined,
          'speed_reduction',
        );
        consoleError.mockRestore();
      });
    });
  });

  // ── weaponHitBonuses (steps[11]) — CANON for generic guards, cited by lunarForm
  //    (#1024/#1028: never re-driven there) and spellDiscriminator (#1025, ' or ' modal) ──
  describe('weaponHitBonuses step', () => {
    describe('condition', () => {
      const cond = (o) => steps[11].condition(makeCtx(o));
      it('true when automation.actions exists', () => expect(cond({ playerStats: { automation: { actions: [] } } })).toBe(true));
      it('false when automation missing', () => expect(cond({ playerStats: { automation: {} } })).toBe(false));
    });
    describe('handler', () => {
      const rider = (extra = {}) => ({ type: 'damage_bonus', trigger: 'weapon_attack_hit', damageExpression: '1d4', damageType: 'cold', name: 'TB', ...extra });
      const ctxWith = (actions, o = {}) => makeCtx({ playerStats: { name: 'TestChar', automation: { actions, passives: [] } }, formula: '1d8+3', total: 11, rolls: [8, 3], ...o });
      it('returns data unchanged when no matching actions', async () => {
        const r = await steps[11].handler(ctxWith([]));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      });
      // both-triggers acceptance arms (cited): 'weapon_attack_hit' then beast_form.
      it('weapon_attack_hit rider appends +1d4 [cold] (exact acc)', async () => {
        const r = await steps[11].handler(ctxWith([rider()]));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [cold]', total: 14, rolls: [8, 3, 3] });
      });
      it('weapon_or_beast_form_attack_hit rider appends +1d4 [piercing] (exact acc)', async () => {
        const r = await steps[11].handler(ctxWith([rider({ trigger: 'weapon_or_beast_form_attack_hit', damageType: 'piercing' })]));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [piercing]', total: 14, rolls: [8, 3, 3] });
      });
      it('upgraded-suppress: superseded rider skipped (exact bytes)', async () => {
        const r = await steps[11].handler(ctxWith([rider()], { playerStats: { name: 'TestChar', automation: { actions: [rider()], passives: [{ name: 'TB', upgrades: 'TB' }] } } }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      });
      it('option-skip: chosen "poison" (no "strike") skips the rider (exact bytes)', async () => {
        gvImpl((_, p) => p === '_TB_option' ? 'poison' : null);
        const r = await steps[11].handler(ctxWith([rider({ options: ['poison', 'cold strike'] })]));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      });
      it('oncePerTurn skip: usedRound === round skips and re-stamps nothing (exact bytes)', async () => {
        gvImpl((_, p) => p === '_TB_usedRound' ? { round: 1, activeCreature: 'TestChar' } : null);
        const r = await steps[11].handler(ctxWith([rider({ oncePerTurn: true })]));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      // fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the
      // corrupt-latch NaN gate on the DYNAMIC _<bonus>_usedRound key. Non-record
      // faces and corrupt-.round records are BOTH corrupt under the canonical
      // { round, activeCreature } shape — the guard must fail closed (the spent
      // skip face: bonus skipped, zero writes) instead of answering "not spent"
      // and re-applying the weapon-hit bonus in the same round. Pre-fix the
      // '1d4' rider APPLIES on every corrupt face (the :472 arm pins those
      // exact bytes). The corrupt face is never repaired or overwritten; the
      // unset baseline is already CANON at the 'oncePerTurn stamps' arm below.
      it.each([
        ['a non-record string', 'TB'],
        ['a raw number', 4],
        ['a record with a non-numeric round', { round: 'abc' }],
        ['a record with a NaN round', { round: NaN }],
        ['a record with an Infinity round', { round: Infinity }],
      ])('round-latch NaN gate: corrupt _TB_usedRound (%s) fails closed — bonus skipped, zero writes, one loud console.error', async (_label, face) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const latchSeed = { _TB_usedRound: face };
        gvImpl((_, p) => (p === '_TB_usedRound' ? latchSeed._TB_usedRound : null));
        try {
          const r = await steps[11].handler(ctxWith([rider({ oncePerTurn: true })]));
          expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
          expect(setRuntimeValue).not.toHaveBeenCalled(); // no stamp (no repair), no uses spend
          expect(addEntry).not.toHaveBeenCalled(); // no refusal row
          expect(latchSeed._TB_usedRound).toBe(face); // never repaired or overwritten
          expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
          expect(errSpy).toHaveBeenCalledWith('[attackRollBonuses] Refusing weapon-hit bonus "TB" — stored round latch is not a finite number:', 'TestChar', '_TB_usedRound');
        } finally {
          errSpy.mockRestore();
        }
      });
      it('uses-depleted skip: stored uses "0" skips the rider (exact bytes)', async () => {
        gvImpl((_, p) => p === '_TB_uses' ? '0' : null);
        const r = await steps[11].handler(ctxWith([rider({ uses_expression: '1d4', recharge: true, usesMax: 3 })]));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      // :382 modal-fire CANON cited by spellDiscriminator #1025 — strengthened to full data.
      it('"radiant or necrotic" opens damageTypeChoice modal with pending data, zero writes', async () => {
        const r = await steps[11].handler(ctxWith([rider({ damageType: 'radiant or necrotic' })]));
        expect(r.modal).toEqual({ type: 'damageTypeChoice', props: { title: 'TB — Damage Type', types: ['radiant', 'necrotic'] } });
        expect(r.data).toEqual({ _weaponHitPending: true, bonusExpr: '1d4', bonusTotal: 3, bonusRolls: [3], _weaponHitOnceKey: '_TB_usedRound' });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });
      it('recharge consumes uses 2→1 with the bonus applied', async () => {
        gvImpl((_, p) => p === '_TB_uses' ? '2' : null);
        const r = await steps[11].handler(ctxWith([rider({ uses_expression: '1d4', recharge: true, usesMax: 3 })]));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [cold]', total: 14, rolls: [8, 3, 3] });
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_TB_uses', 1, 'test-campaign');
      });

      // NaN-GATE family PART 2(5) (fixpass⚠#371 census — attackRollBonuses.js:325
      // coercion feeds the spend): `NaN > 0` is FALSE so NaN faces already fail
      // closed, but +Infinity is the fail-OPEN face (Infinity > 0 is true) —
      // pre-fix the write would stamp Infinity − 1 = Infinity. The landed
      // validate-first guard refuses ALL non-finite present faces: the bonus
      // still applies, the spend leg skips, ZERO writes, loud console.error.
      // Finiteness, not typeof.
      it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
      ])('corrupt stored uses (%s) refuses the spend — bonus applies, zero writes', async (_label, corrupt) => {
        gvImpl((_, p) => p === '_TB_uses' ? corrupt : null);
        const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const r = await steps[11].handler(ctxWith([rider({ uses_expression: '1d4', recharge: true, usesMax: 3 })]));
          expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [cold]', total: 14, rolls: [8, 3, 3] });
          expect(setRuntimeValue).not.toHaveBeenCalled();
          expect(guard).toHaveBeenCalledWith(
            '[attackRollBonuses] Refusing weapon-hit uses spend — stored uses bucket is not a finite number:',
            'TestChar', '_TB_uses', corrupt,
          );
        } finally {
          guard.mockRestore();
        }
      });
      it('oncePerTurn stamps _OB_usedRound at the seam with the bonus applied', async () => {
        const r = await steps[11].handler(ctxWith([rider({ name: 'OB', oncePerTurn: true })]));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [cold]', total: 14, rolls: [8, 3, 3] });
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_OB_usedRound', { round: 1, activeCreature: 'TestChar' }, 'test-campaign');
      });
    });
  });

  // ── natural20Bonuses (steps[12]) — condition arms + dice/flat/zero/type-gate handler
  //    arms are CANON in attackRollDamageSteps-natural20-celestial.test.js (drives this
  //    same step; the missing-extraDamageType zero-gate there (:316) supersedes the leg
  //    previously duplicated here) — only the Math.max(STR,DEX) default branch is unique:
  //    this STR 3 < DEX 5 fixture is the sole falsifier of a STR-first fallback mutation
  //    (the sibling's disk-row pin is STR 4 > DEX 3 and survives it). #1035 fix:
  //    extraDamageType is the append gate; the authored type ('fire', lane-distinct byte)
  //    keeps Math.max observable. ──
  describe('natural20Bonuses step', () => {
    it('increased_ability_score with no abilityIncreased appends max(STR,DEX) = +5 [fire]', async () => {
      const r = await steps[12].handler(makeCtx({
        isNatural20: true,
        playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 5 }], automation: { actions: [{ type: 'damage_bonus', trigger: 'natural_20_attack_roll', extraDamageExpression: 'increased_ability_score', extraDamageType: 'fire', name: 'AB' }] } },
        formula: '1d8+3', total: 11, rolls: [8, 3],
      }));
      expect(r.data).toEqual({ formula: '1d8+3 + 5 [fire]', total: 16, rolls: [8, 3, 5] });
    });
  });

  // ── celestialRevelation (steps[13]) — the full guard suite (targetless :503,
  //    riders-filter :507, registry :512, rider-mismatch :515, latch-inert :519), the
  //    dice-app bytes and the oncePerTurn stamp-call are CANON in the
  //    natural20-celestial sibling (:498/:508/:518/:525/:535/:556/:570 — every branch
  //    there is equal-or-stronger, so the 2026-11-28 fold here shed them; see header).
  //    What stays is the one leg the sibling cannot falsify: the resolved-but-numeric
  //    reject `bonusValue <= 0` ('0' parses to finite 0 — sibling 'not_a_dice' fails on
  //    typeof, never reaching <=0). Loud console + zero writes pinned. ──
  describe('celestialRevelation step', () => {
    it('zero-guard: unrollable "0" resolves to finite 0 → rejected (<=0 arm, no fabricated bonus, console loud)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      buffsMock([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(makeCtx({
        targetName: 'Goblin',
        playerStats: { name: 'TestChar', automation: { actions: [], passives: [{ type: 'attack_rider', name: 'Heavenly Wings', damageExpression: '0', trigger: 'hit' }] } },
        formula: '1d8+3', total: 11, rolls: [8, 3],
      }));
      expect(r.data).toEqual({});
      expect(rollExpression).toHaveBeenCalledWith('0');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledTimes(1);
    });
  });
});
