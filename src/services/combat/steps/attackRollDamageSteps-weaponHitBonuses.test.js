// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Positive-option legs lane: the TWO positive-option legs of weaponHitChoiceSkips
// (attackRollBonuses.js:303-308) — the repo's only falsifiers of "chosen option contains
// 'strike' → weapon-hit rider applies". Driven by DIRECT buildWeaponHitBonusesStep()
// import (lunarForm/spellDiscriminator style): the step's steps[11] position +
// subscribe/emit wiring bytes are CANON of attackRollDamageSteps.test.js' composition
// contract, and every other face of this step — both-trigger acceptance, option-SKIP
// negative ('poison'), upgraded-suppress, oncePerTurn skip/stamp, uses-depleted/
// consume, ' or ' modal, round plumbing — is CANON of the fold
// attackRollDamageSteps-automationBonuses.test.js (steps[11] block, see its header's
// old->new map) and the lunarForm/spellDiscriminator lanes. Never re-driven here.
//
// The two survivors pin the option-key derivation `bonus.upgrades || bonus.name`
// (:304) in both directions, one rider per test (discriminatable dice/types #1022):
//   t1 (upgrades side) — the repo's ONLY exercise of upgrades-keyed option reads
//   (real 2024 Improved Blessed Strikes → base 'Blessed Strikes' choice). The old
//   loose fake returned null for any other key, so breaking the derivation to
//   bonus.name silently skipped the rider; under the strict keyed store the mutant
//   reads the unpoliced '_Improved_Blessed_Strikes_option' and DETONATES.
//   t2 (name side) — base rider (no upgrades) key-derives from bonus.name.
// Option shapes mirror real 2024 Divine Strike / Blessed Strikes authoring
// (options: ['Divine Strike', 'Potent Spellcasting'], public/data/2024/classes.json).
//
// Strict fakes mirror family canon (#2205, lunarForm/spellDiscriminator):
// getRuntimeValue/setRuntimeValue/getCurrentCombatRound/rollExpression are
// argument-keyed STATEFUL fakes that THROW on unknown owner/key/campaign/expression —
// a stray usedRound stamp, off-lane roll, or wrong-campaign write detonates the
// handler itself. Arity quirk: real getRuntimeValue is (owner,key)
// (useRuntimeState.js:63) so the step's 3rd campaignName arg (:305) is ignored by
// production — reads police owner/key; call bytes pin all three observed args as
// documentation. setRuntimeValue is (owner,key,value,campaign) (:78) — writes are
// campaign-policed. Riders here carry no oncePerTurn/uses, so the option key is the
// ONLY store key in scope and the full-object result pins + empty-store + zero-log
// pins make the zero-side-effect claim exact (#1007/#829). Never-called collaborators
// (evaluateAutoExpression, getActiveBuffs, resolveDiceExpression) are throw-on-call.
// No wall-clock timers (#app).
//
// old->new map: old condition×2, no-match, weapon_attack_hit, beast_form, upgraded,
// oncePerTurn-skip, oncePerTurn-stamp, uses<=0-skip, uses-2→1, ' or ' modal,
// option-skip('') → fold attackRollDamageSteps-automationBonuses.test.js steps[11];
// option-apply('strike') → t1 (upgrades-key) + t2 (name-key).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildWeaponHitBonusesStep } from './attackRollBonuses.js';

vi.mock('../../dice/diceRoller.js', () => ({ rollExpression: vi.fn() }));
vi.mock('../../encounters/combatData.js', () => ({ getCurrentCombatRound: vi.fn() }));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => {
    throw new Error('positive-option lane must not evaluate auto-expressions — dice-only riders');
  }),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({
  getActiveBuffs: vi.fn(() => {
    throw new Error('positive-option lane must not read buffs — buff riders are sibling-owned');
  }),
}));
vi.mock('../automation/automationExpressions.js', () => ({
  resolveDiceExpression: vi.fn(() => {
    throw new Error('positive-option lane passes raw damageExpression to rollExpression — no token resolution');
  }),
}));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));

import { rollExpression } from '../../dice/diceRoller.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const OWNER = 'Weapon_Hit_Cleric';
const CAMPAIGN = 'test-campaign';

// Hand-derived dice stubs (one value per expression): 1d8→[5], 1d6→[4]. A rider
// reaching the dice with any other expression detonates — off-lane selection mutants
// cannot silently roll.
const ROLLABLE = {
  '1d8': { total: 5, rolls: [5], modifier: 0 },
  '1d6': { total: 4, rolls: [4], modifier: 0 },
};

function makeCtx(actions) {
  return {
    attack: { name: 'Mace', weaponType: 'weapon', damageType: 'Bludgeoning' },
    playerStats: { name: OWNER, automation: { actions, passives: [] } },
    campaignName: CAMPAIGN,
    formula: '1d8+3',
    total: 11,
    rolls: [8, 3],
  };
}

let step;
let store; // key → value; ONLY optKey is in scope for the whole lane

function seam(optKey, chosen) {
  vi.clearAllMocks();
  store = Object.create(null);
  store[optKey] = chosen;

  rollExpression.mockImplementation((expr) => {
    if (!(expr in ROLLABLE)) {
      throw new Error(`positive-option lane may roll only '1d8'/'1d6', got "${expr}" — other dice are sibling-owned`);
    }
    return ROLLABLE[expr];
  });
  // Real arity is (owner, key) — the step's 3rd campaignName arg is ignored by
  // production, so reads police owner/key only (quirk documented in call bytes).
  getRuntimeValue.mockImplementation((owner, key) => {
    if (owner !== OWNER) throw new Error(`positive-option lane read unknown owner "${owner}"`);
    if (key !== optKey) throw new Error(`positive-option lane read unknown key "${key}" — only '${optKey}' exists here (no oncePerTurn/uses riders)`);
    return store[key];
  });
  // Real arity is (owner, key, value, campaign) — writes are campaign-policed; any
  // write detonates (these riders stamp nothing).
  setRuntimeValue.mockImplementation((owner, key, value, campaign) => {
    if (owner !== OWNER) throw new Error(`positive-option lane stamped unknown owner "${owner}"`);
    if (key !== optKey) throw new Error(`positive-option lane stamped unknown key "${key}" — zero-write lane`);
    if (campaign !== CAMPAIGN) throw new Error(`positive-option lane stamped campaign "${campaign}" — expected "${CAMPAIGN}"`);
    store[key] = value;
  });
  getCurrentCombatRound.mockImplementation((campaign) => {
    if (campaign !== CAMPAIGN) throw new Error(`positive-option lane read round for campaign "${campaign}"`);
    return 1;
  });
}

describe('buildWeaponHitBonusesStep - positive-option legs (weaponHitChoiceSkips)', () => {
  beforeEach(() => {
    step = buildWeaponHitBonusesStep();
  });

  // :304 upgrades-side option key (ONLY repo falsifier): the upgraded rider reads the
  // BASE feature's stored choice '_Blessed_Strikes_option'; 'Divine Strike' contains
  // 'strike' (:307) → rider fires. 1d8 → [5].
  it('upgrades-keyed rider fires on chosen "Divine Strike": exact appended bytes, single option read, zero writes, zero log', async () => {
    seam('_Blessed_Strikes_option', 'Divine Strike');
    const rider = { name: 'Improved Blessed Strikes', upgrades: 'Blessed Strikes', type: 'damage_bonus', trigger: 'weapon_attack_hit', damageExpression: '1d8', damageType: 'radiant', options: ['Divine Strike', 'Potent Spellcasting'] };

    const result = await step.handler(makeCtx([rider]));

    // Full-object pin (#1007): no modal key ('radiant' is single-type), exact acc.
    expect(result).toEqual({ data: { formula: '1d8+3 + 1d8 [radiant]', total: 16, rolls: [8, 3, 5] } });
    // Exactly ONE gate read, on the BASE feature's key — the upgrades side of :304.
    // A name-side-derivation mutant reads '_Improved_Blessed_Strikes_option' and
    // detonates in the strict store before any of this can pass.
    expect(getRuntimeValue).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).toHaveBeenCalledWith(OWNER, '_Blessed_Strikes_option', CAMPAIGN);
    // Rolls once, on its own raw expression (#786); no token resolution.
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('1d8');
    // Zero side effects: no usedRound/uses stamp, no log.
    expect(store).toEqual({ '_Blessed_Strikes_option': 'Divine Strike' });
    expect(addEntry).not.toHaveBeenCalled();
  });

  // :304 name-side option key, positive direction: a base rider (no upgrades) with the
  // same real-data options fires on a 'strike'-containing choice. Distinguishable by
  // die+type from t1 (#1022). The fold's 'poison' arm stays the negative here.
  it('name-keyed base rider fires on chosen "Divine Strike": exact appended bytes, single option read, zero writes, zero log', async () => {
    seam('_Divine_Strike_option', 'Divine Strike');
    const rider = { name: 'Divine Strike', type: 'damage_bonus', trigger: 'weapon_attack_hit', damageExpression: '1d6', damageType: 'necrotic', options: ['Divine Strike', 'Potent Spellcasting'] };

    const result = await step.handler(makeCtx([rider]));

    expect(result).toEqual({ data: { formula: '1d8+3 + 1d6 [necrotic]', total: 15, rolls: [8, 3, 4] } });
    // An upgrades-only-derivation mutant produces '_undefined_option' and detonates.
    expect(getRuntimeValue).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).toHaveBeenCalledWith(OWNER, '_Divine_Strike_option', CAMPAIGN);
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('1d6');
    expect(store).toEqual({ '_Divine_Strike_option': 'Divine Strike' });
    expect(addEntry).not.toHaveBeenCalled();
  });
});
