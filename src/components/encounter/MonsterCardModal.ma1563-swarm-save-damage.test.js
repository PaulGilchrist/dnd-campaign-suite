// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1563: Swarm of Poisonous Snakes "Bites" save transport — the DC-chip
// press routes ActionSaveRoll → saveChipPlan.formula → executeBlockSaveRoll →
// buildAbilitySaveRollContext → saveProcessing.applySaveDamage, which rolls
// context.autoDamageFormula/autoDamageDamageType verbatim. Pre-fix the chip
// carried damage_dice_primary ("2d6" piercing) and the save leg rolled/logged
// it for both faces. Fix: authored save_damage_dice/save_damage_type override
// the save-leg formula/type (byte-inert for rows without the keys).
//
// Cite-skips (covered elsewhere, never re-anchored here):
// • swarm Bites disk row byte-lock + file-wide 4d6 uniqueness:
//   MonsterCardModal.ma1578-tarrasque-swallow.test.jsx 'MA-1578 disk data
//   locks' describe
// • parseSaveDamageFields structured-key helper + byte-inert null for the
//   legacy swarm row: MonsterCardHelpers.ma1563-swarm-save-damage.test.js
// • byte-inert legacy faces downstream (pruned here 2026-12-24 — every leg
//   pinned by a stronger/more general test): chip fallthrough to
//   damage_dice_primary = extractDamageDiceFromDescription existingDamageDice
//   short-circuit (MonsterCardModal.jsx :1002), pinned by
//   MonsterCardModal.ma1329-poisonous-snake-bite.test.js; ctx legacy
//   passthrough (saveDamageFormula + primaryDamageType verbatim) pinned by
//   MonsterCardModal.secondary-save-transport.test.js 'threads secondary onto
//   the block-save context' (brazen gorgon, non-null formula + type)
// • predicate truth tables + generic dc/type/secondary transport:
//   MonsterCardModal.secondary-save-transport.test.js :111-128
// • full-on-fail/zero-on-success half math: applyDamage.save-full.test.js (MA-0218)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildAutoDamageOptions,
  buildAbilitySaveRollContext,
  saveChipPlan,
} from './MonsterCardModal.jsx';

const getDamageTypesForAction = (action) => [action?.damage_type_primary || 'Piercing'];

const swarmRow = JSON.parse(readFileSync(resolve(__dirname, '../../../public/data/monsters.json'), 'utf8'))
  .find((m) => m.index === 'swarm-of-poisonous-snakes').actions[0];

describe('MA-1563 swarm Bites save damage transport', () => {
  it('authored save_damage_dice owns the chip formula — exact plan shape, 4d6 pool rollable', () => {
    // clickable:false is byte-correct here: it only gates the UNROLLABLE fallback
    // chip; the rollable:true branch renders the dice + "DC 10 Constitution"
    // spans unconditionally clickable (ActionSaveRoll), so the press works.
    // (The pure-save SWALLOW clickable:true face + attackerCannotAct gate are
    // pinned by ma1578-tarrasque-swallow.test.jsx; this is the attack_bonus
    // row's face.)
    expect(saveChipPlan(swarmRow, false)).toEqual({
      riderOnly: false,
      formula: '4d6',
      rollable: true,
      clickable: false,
    });
  });

  it('save context overrides with authored 4d6 Poison — discriminating legacy "2d6" formula input never rolls/logs the attack pool', () => {
    const ctx = buildAbilitySaveRollContext({
      monsterName: 'Swarm of Poisonous Snakes 1',
      target: { name: 'Bandit 1', type: 'monster' },
      spellName: null,
      action: swarmRow,
      saveType: 'CON',
      dcSuccess: 'half',
      // Discriminator: a refactored-away MA-1563 branch falls through to this
      // param and rolls 2d6 piercing — the exact ticket bug — so this input,
      // not plan.formula, keeps the ctx-level override itself under test.
      saveDamageFormula: '2d6',
      saveConditions: [],
      usesGate: null,
      prerequisite: null,
      getDamageTypesForAction,
    });
    expect(ctx.autoDamageFormula).toBe('4d6');
    expect(ctx.autoDamageDamageType).toBe('Poison');
    // no fabricated second leg — the save pool rides the primary save leg alone
    expect(ctx.autoDamageSecondaryFormula).toBeNull();
    expect(ctx.autoDamageSecondaryDamageType).toBeNull();
  });

  it('attack chip stays 2d6 Piercing — save_damage keys never bleed to the attack side', () => {
    const opts = buildAutoDamageOptions(swarmRow, 'Bites');
    expect(opts.autoDamageFormula).toBe('2d6');
    expect(opts.autoDamageName).toBe('Bites');
  });
});
