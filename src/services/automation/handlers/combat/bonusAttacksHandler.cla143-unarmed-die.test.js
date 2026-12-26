// CLA-143: Flurry of Blows unarmed_strike rows must roll the Unarmed Strike
// die, not attacks[0] (staff-first sheets rolled 1d6 instead of lv20 1d12).
// Lane: resolveFlurryWeaponStats die selection at BOTH call sites (handle
// modal + applyFlurryOfBlows recompute) — the weaponType/name entry faces and
// the attacks[0] degradation faces — plus the CLA-143 rolled-total honesty in
// buildFlurryAbilityDesc. Healing/Harm lanes live in the cla144 sibling;
// generic handle/apply mechanics (and the ruling-4.6 RAW gate) in the main
// bonusAttacksHandler.test.js.
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
  rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  buildSaveDc: vi.fn(),
}));

import { handle, applyFlurryOfBlows } from './bonusAttacksHandler.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';
const mapName = 'test-map';

const flurryAction = {
  name: 'Heightened Flurry of Blows',
  automation: {
    type: 'bonus_attacks',
    attacks: 3,
    attackType: 'unarmed_strike',
    cost: { resource: 'focus_points', amount: 1 },
    trigger: 'after_attack_action',
  },
};

// A bonus_attacks row that authors NO attackType — the generic contract face
// (fixpass#1039 ledger #15: the 2014 Patient Defense row left the
// bonus_attacks lane for the dedicated patient_defense type, pinned on disk
// in patientDefenseHandler.test.js, but resolveFlurryWeaponStats still keeps
// attacks[0] for any attackType-less bonus_attacks row).
const noTypeAction = { name: 'Some Flurry', automation: { type: 'bonus_attacks', attacks: 2 } };

// lv20 2024 monk sheet with Quarterstaff equipped first (attacks[0] = staff 1d6+5)
function makeStaffFirstMonk() {
  return {
    name: 'Disciplined_Monk',
    level: 20,
    // Ruling 4.6 (#883 residual): the ability_use row fires ONLY when the RAW
    // gate (canUseMartialArts) holds — this fixture is the RAW-true MONK-WEAPON
    // face: a Monk wielding a Quarterstaff, which carries the disk 'Monk'
    // property (public/data/equipment.json: Weapon, ['Versatile', 'Monk'] —
    // read-only census 2026-12-21), no armor/shield equipped.
    class: { name: 'Monk' },
    inventory: { equipped: ['Quarterstaff'] },
    equipment: [{ name: 'Quarterstaff', equipment_category: 'Weapon', properties: ['Versatile', 'Monk'] }],
    attacks: [
      { name: 'Quarterstaff', type: 'Action', weaponType: 'melee', hitBonus: 11, damage: '1d6+5', damageType: 'Bludgeoning' },
      { name: 'Unarmed Strike', type: 'Action', weaponType: 'unarmed', hitBonus: 11, damage: '1d12+5', damageType: 'Bludgeoning' },
      { name: 'Unarmed Strike', type: 'Bonus Action', weaponType: 'unarmed', hitBonus: 11, damage: '1d12+5', damageType: 'Bludgeoning' },
    ],
    specialActions: [],
    automation: { actions: [] },
  };
}

// A sheet whose only attack row is the staff — an unarmed_strike row on it has
// no unarmed entry to find (the `|| attacks[0]` tail face).
function makeStaffOnlyMonk() {
  const monk = makeStaffFirstMonk();
  return { ...monk, attacks: [monk.attacks[0]] };
}

function makeCombatSummary() {
  return { creatures: [{ name: 'Bandit 1', currentHp: 11, maxHp: 11, ac: 12 }] };
}

describe('CLA-143 resolveFlurryWeaponStats — unarmed_strike die', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCombatSummary());
    getTargetFromAttacker.mockReturnValue({ name: 'Bandit 1' });
    getRuntimeValue.mockReturnValue(null);
    rollD20.mockReturnValue(18);
    rollExpression.mockReturnValue({ total: 11, rolls: [6, 5], modifier: 5 });
    applyDamageToTarget.mockReturnValue({ finalDamage: 11, newHp: 0 });
  });

  // The core CLA-143 face: the unarmed entry's die wins over attacks[0] (the
  // staff). The entry is found by weaponType:'unarmed' first, then by the
  // 'Unarmed Strike' name fallback for rows that lost weaponType.
  it.each([
    { face: 'weaponType', stripWeaponType: false },
    { face: 'name match', stripWeaponType: true },
  ])('handle modal picks the Unarmed Strike die via the $face when the staff is attacks[0]', async ({ stripWeaponType }) => {
    const monk = makeStaffFirstMonk();
    if (stripWeaponType) {
      monk.attacks = monk.attacks.map(a => (a.name === 'Unarmed Strike' ? { ...a, weaponType: undefined } : a));
    }
    const result = await handle(flurryAction, monk, campaignName, mapName);
    expect(result.type).toBe('modal');
    expect(result.payload.damageFormula).toBe('1d12+5');
    expect(result.payload.attackBonus).toBe(11);
    expect(result.payload.damageType).toBe('Bludgeoning');
  });

  // The second call site: applyFlurryOfBlows recomputes the same resolver and
  // must ROLL and LOG the unarmed die end-to-end, not the staff die.
  it('applyFlurryOfBlows rolls and logs the Unarmed Strike die (1d12+5), not the staff die', async () => {
    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeStaffFirstMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });
    expect(rollExpression).toHaveBeenCalledWith('1d12+5');
    const damageLogs = addEntry.mock.calls.filter(c => c[1].rollType === 'damage');
    expect(damageLogs.length).toBe(1);
    expect(damageLogs[0][1].formula).toBe('1d12+5');
  });

  // The attacks[0] degradation faces — both keep the FIRST attack row's die:
  // a row that authors no attackType at all, and an unarmed_strike row whose
  // sheet has no unarmed entry to find.
  it.each([
    ['a row with no attackType', noTypeAction, makeStaffFirstMonk()],
    ['an unarmed_strike row with no unarmed entry', flurryAction, makeStaffOnlyMonk()],
  ])('degrades to attacks[0] for %s', async (_label, action, monk) => {
    const result = await handle(action, monk, campaignName, mapName);
    expect(result.type).toBe('modal');
    expect(result.payload.damageFormula).toBe('1d6+5');
  });

  // CLA-143 ledger honesty: applied totals death-clamp to 0 on corpses, so
  // "Total damage dealt: 0" alone was dishonest — the rolled total must ride
  // along when it diverges.
  it('ability_use ledger reports the rolled total when applied clamps to 0', async () => {
    applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 0 });
    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeStaffFirstMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });
    const abilityEntry = addEntry.mock.calls.find(c => c[1].type === 'ability_use');
    // The fixture is RAW-true (ruling 4.6) — a missing row is a gate failure,
    // not a silent pass.
    expect(abilityEntry).toBeDefined();
    expect(abilityEntry[1].description).toContain('Total damage dealt: 0 (rolled 11, clamped by resistances or death)');
  });
});
