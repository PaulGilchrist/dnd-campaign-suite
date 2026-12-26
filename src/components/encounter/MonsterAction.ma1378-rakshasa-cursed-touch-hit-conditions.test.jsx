// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1378: Rakshasa "Cursed Touch" — prose carries "If the target is a
// creature, it is cursed." but the row shipped WITHOUT hit_conditions, so the
// rider was structurally inert-unauthored (buildHitConditionClause reads
// hit_conditions/hit_target_effect/hit_condition_roll rider keys only, NEVER
// description; live consumer handlePlainDamage.applyHitClauseConditions
// grants verbatim into activeConditions — and 'cursed' is a canonical word
// in the helper CONDITIONS list, MonsterCardHelpers.js:57). One-field DATA
// fix: hit_conditions:["cursed"] after damage_type_secondary (MA-0621/
// MA-1368 byte-shape). THIS file is the sole byte-owner (delegated from the
// djinni file's trimmed clobber-guard): exact-row toEqual + key order reject
// any smuggled escape_dc/hit_target_effect/hit_condition_roll/hit_choice
// rider key and byte-pin every damage/attack leg + the "it is cursed" prose.
// The clause arm is the bug's own symptom — pre-fix this row returned null,
// post-fix { conditions:['cursed'], escapeDc:null, attackName:'Cursed Touch',
// targetEffect:null }; the generic conditions-only clause shape + end-to-end
// DC-less-conditions grant live in handlePlainDamage.hitClause.test.js
// (catalogue rows assassin/lich + otyugh lane; NO rakshasa tuple there —
// grep-verified, so the row-level clause link stays HERE). Multiattack
// actions[0] guard stays HERE (no other test pins rakshasa rider-absence).
// CHIP LEG TRIMMED 2026-12-24 (redundant — stronger versions own every leg):
// armed-bonus single '+N' chip + click payload + damage-chip suppression →
// ma0286 boundary (drow-mage Staff: identity payload + call-count +
// onDamage-negative); this row's DC0 decoy (save_dc:0/save_type:''/
// save_effect:'') renders NO save chip, press routes onAttack ONLY → ma1071
// render gate; hit_conditions-row chip press → giant-boar + hit-conditions
// family (MonsterAction.jsx reads NO hit_conditions key — render-inert).
// The ma0286 whole-db census never evaluates this row (attack_bonus != null
// and save_dc:0 != null → continue), so no census coverage is lost. Rest-
// block clause ("no benefit from Short/Long Rest") stays an advisory
// residual: prose-only, GM-adjudicated; 'cursed' rides activeConditions as
// an indefinite class-5 condition (manual-GM removal) with source meta.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildHitConditionClause } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const RAKSHASA = monsters.find((m) => m.index === 'rakshasa');
const TOUCH = RAKSHASA.actions[1];
const MULTI = RAKSHASA.actions[0];

describe('MA-1378 rakshasa Cursed Touch hit_conditions fix', () => {
  it('sole-owner disk fingerprint: hit_conditions:["cursed"] byte-locked after damage_type_secondary; Cursed clause arms; Multiattack stays rider-clean', () => {
    expect(TOUCH).toEqual({
      name: 'Cursed Touch',
      description: 'Melee Attack Roll: +10, reach 5 ft. Hit: 12 (2d6 + 5) Slashing damage plus 19 (3d12) Necrotic damage. If the target is a creature, it is cursed. While cursed, the target gains no benefit from finishing a Short or Long Rest.',
      attack_bonus: 10,
      save_dc: 0,
      save_type: '',
      save_effect: '',
      range: '',
      reach: '5 ft.',
      recharge: '',
      damage_dice_primary: '2d6 + 5',
      damage_type_primary: 'Slashing',
      damage_dice_secondary: '3d12',
      damage_type_secondary: 'Necrotic',
      hit_conditions: ['cursed'],
    });
    // exact key order: hit_conditions lands last, right after damage_type_secondary
    // (MA-0621/MA-1368 byte-shape) — rejects smuggled rider keys by byte-diff
    expect(Object.keys(TOUCH)).toEqual([
      'name',
      'description',
      'attack_bonus',
      'save_dc',
      'save_type',
      'save_effect',
      'range',
      'reach',
      'recharge',
      'damage_dice_primary',
      'damage_type_primary',
      'damage_dice_secondary',
      'damage_type_secondary',
      'hit_conditions',
    ]);
    // the bug's own symptom: pre-fix (no hit_conditions) this returned null —
    // structurally inert; post-fix the cursed clause arms off the disk row
    expect(buildHitConditionClause(TOUCH)).toEqual({
      conditions: ['cursed'],
      escapeDc: null,
      attackName: 'Cursed Touch',
      targetEffect: null,
    });
    // multiattack row untouched: the fix landed on Cursed Touch, not actions[0]
    expect(MULTI.name).toBe('Multiattack');
    expect(MULTI.hit_conditions).toBeUndefined();
  });
});