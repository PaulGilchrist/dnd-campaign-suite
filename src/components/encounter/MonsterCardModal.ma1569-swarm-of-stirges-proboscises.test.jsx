// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1569: Swarm of Stirges "Swarm of Proboscises" — three prose riders made live on
// monsters.json actions[0]: (1) Bloodied 8 (1d10 + 3) Piercing variant rides the
// MA-0007/MA-1363 GM-adjudication seam via conditional_damage with a separate numeric
// modifier key (MA-0485/MA-1555 shape — never "+" embedded in dice); (2) Medium-or-smaller
// hit → Grappled (escape DC 13) rides the MA-0909/MA-0930 hit_conditions+escape_dc lane;
// (3) hit_target_effect:"attached" rides the MA-1531 stirge sibling lane. The seam is
// ADDITIVE (MA-1552/MA-1555): base Done still pays 2d10 + 3. This is the family's ONLY
// row carrying all three lanes in one ctx (swarm twins ship subsets).
// Trim pass (2026-12-24), two seams:
//   1. Disk-row bytes: FULL-row toEqual (byte-exact — locks every rider + RAW prose;
//      decoy-key absence locked by exhaustiveness) + lone-stirge inert guard narrowed to
//      conditional_damage absence ONLY: the stirge row's hit_conditions/escape_dc/te bytes
//      are pinned by the hitClause catalogue (handlePlainDamage.hitClause.test.js:252) and
//      the 'attached' registry entry by targetEffectDefinitions.test.js:185, so cd absence
//      is the only leak path those owners do not check.
//   2. ONE click→rollAttack ctx press: full 7-key offer identity ("Bloodied: +1d10+3
//      Piercing?") AND full triple-lane hitClause toEqual (grappled + escapeDc 13 +
//      attached in ONE payload).
// Cut this pass: JSON key-order placement (structural, zero behavioral confidence);
// te registry lane-link (redundant — row value byte-pinned by the toEqual, registry entry
// owned by targetEffectDefinitions.test.js); stirge hit_conditions/escape_dc/te guards
// (redundant with the hitClause catalogue row). Prior-pass cuts stand: grant/crit/decline
// mechanics owned by charge-bonus.test.jsx; popup chrome by AttackResultPopup.ma1363;
// victim-side grapple/te landing by handlePlainDamage.hitClause.test.js.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _rollAttack = vi.fn();
  const _rollDamage = vi.fn().mockResolvedValue();
  const _setPopupHtml = vi.fn((val) => { _popupHtml = typeof val === 'function' ? val(_popupHtml) : val; });
  return {
    default: vi.fn(() => ({
      get popupHtml() { return _popupHtml; },
      setPopupHtml: _setPopupHtml,
      rollAttack: _rollAttack,
      rollDamage: _rollDamage,
    })),
    _rollAttack,
    _setPopupHtml,
  };
});

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ attackAdvantageCount: 0, attackDisadvantageCount: 0 })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => {
  let _findCreatureReturn = null;
  return {
    extractDamageTypes: vi.fn(() => []),
    formatDamageTypes: vi.fn((types) => (types || []).join(', ') || ''),
    getTargetFromAttacker: vi.fn(() => null),
    getResistanceNotice: vi.fn(() => null),
    findCreatureByName: vi.fn(() => _findCreatureReturn),
    getCombatContext: vi.fn().mockResolvedValue(null),
    __setFindCreatureReturn(val) { _findCreatureReturn = val; },
  };
});

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn((range) => (typeof range === 'number' ? range : 5)),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn().mockResolvedValue(),
}));

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import * as damageUtils from '../../services/rules/combat/damageUtils.js';

const { _rollAttack: rollAttack, _setPopupHtml } = useLoggedDiceRoll;

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const SWARM = monsters.find((m) => m.index === 'swarm-of-stirges');
const PROBOSCISES = SWARM.actions.find((a) => a.name === 'Swarm of Proboscises');
const STIRGE_PROBOSCIS = monsters.find((m) => m.index === 'stirge').actions.find((a) => a.name === 'Proboscis');

// Exact disk row, byte-for-byte — full-row toEqual locks every rider at once:
// base legs, the modifier-bearing MA-0485/MA-1555 cd shape (separate numeric modifier
// key, dice never carries '+'), the MA-0909/MA-0930 grapple pair, the MA-1531 attached
// te, and the RAW prose (all three fixed sentences, incl. the 2d6 bleed tick kept as
// §87/§70 GM-advisory — no turn-end consumer invented). Absence of hit_choice /
// save_effect / save_dc decoys (§410) is locked by the toEqual exhaustiveness.
const FULL_ROW = {
  name: 'Swarm of Proboscises',
  description: "Melee Attack Roll: +5, reach 5 ft. Hit: 14 (2d10 + 3) Piercing damage, or 8 (1d10 + 3) Piercing damage if the swarm is Bloodied. If the target is a Medium or smaller creature in the swarm's space, the target has the Grappled condition (escape DC 13). Until the grapple ends, the target takes 7 (2d6) Necrotic damage at the end of each of its turns.",
  attack_bonus: 5,
  reach: '5 ft.',
  damage_dice_primary: '2d10 + 3',
  damage_type_primary: 'Piercing',
  conditional_damage: { dice: '1d10', modifier: 3, damage_type: 'Piercing', condition: 'Bloodied' },
  hit_conditions: ['grappled'],
  escape_dc: 13,
  hit_target_effect: 'attached',
};

// Exact buildChargeBonusOffer(PROBOSCISES, 'Swarm of Proboscises') output FROM the disk
// row — full 7-key identity, modifier-bearing formula ('1d10 + 3') and condition-text
// label chrome ("Bloodied: +1d10+3 Piercing?", MA-1363 generalization + modifier token).
const PROBOSCISES_OFFER = {
  dice: '1d10',
  modifier: 3,
  damageType: 'Piercing',
  condition: 'Bloodied',
  formula: '1d10 + 3',
  label: 'Bloodied: +1d10+3 Piercing?',
  attackName: 'Swarm of Proboscises',
};

// Exact buildHitConditionClause(PROBOSCISES) output — the family's ONLY triple-lane
// clause: grappled auto-grant + escapeDc 13 + attached te coexist in ONE payload
// (maybeApplyHitClause runs conditions THEN targetEffect, so both land). Landing on the
// victim owned by handlePlainDamage.hitClause.test.js (attached stamp lane).
const PROBOSCISES_CLAUSE = {
  conditions: ['grappled'],
  escapeDc: 13,
  attackName: 'Swarm of Proboscises',
  targetEffect: 'attached',
};

const CREATURES = [
  { name: 'Swarm of Stirges 1', targetName: 'Bandit 1' },
  { name: 'Bandit 1', type: 'player', size: 'Medium' },
];

function renderStirges() {
  _setPopupHtml(null);
  const m = makeMonster({ name: 'Swarm of Stirges', size: 'Medium', type: 'swarm', actions: SWARM.actions });
  damageUtils.__setFindCreatureReturn({ name: 'Swarm of Stirges 1', targetName: 'Bandit 1', conditions: [] });
  return render(<MonsterCardModal {...makeProps(m, { creatures: CREATURES, creatureName: 'Swarm of Stirges 1' })} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  _setPopupHtml(null);
});

describe('MA-1569 monsters.json data lock: Swarm of Proboscises triple-rider fix', () => {
  it('authors the full byte-exact row: Bloodied cd + grappled/escape_dc 13 + attached te with RAW prose', () => {
    expect(SWARM.actions.map((a) => a.name)).toEqual(['Swarm of Proboscises']);
    expect(PROBOSCISES).toEqual(FULL_ROW);
    // Lone-stirge inert guard: the swarm's triple riders must never leak onto the MA-1531
    // stirge row. Its hit_conditions/escape_dc/te bytes are pinned by the hitClause
    // catalogue (handlePlainDamage.hitClause.test.js:252); conditional_damage absence is
    // the only leak path that catalogue does not check.
    expect(STIRGE_PROBOSCIS.conditional_damage).toBeUndefined();
  });
});

describe('MA-1569 Swarm of Proboscises click→ctx forward', () => {
  it('clicking the +5 chip forwards the full disk offer AND the family\'s only triple-lane hitClause (grappled + escapeDc 13 + attached)', () => {
    renderStirges();
    const row = Array.from(document.querySelectorAll('.mc-action')).find((a) => /^Swarm of Proboscises/.test(a.textContent.trim()));
    const chip = Array.from(row.querySelectorAll('.mc-dice-link')).find((el) => el.textContent.trim() === '+5');
    expect(chip, 'Expected Swarm of Proboscises +5 dice link').toBeTruthy();
    fireEvent.click(chip);
    expect(rollAttack).toHaveBeenCalled();
    const ctx = rollAttack.mock.calls[0][2];
    expect(ctx.chargeBonusOffer).toEqual(PROBOSCISES_OFFER);
    expect(ctx.hitClause).toEqual(PROBOSCISES_CLAUSE);
  });
});
