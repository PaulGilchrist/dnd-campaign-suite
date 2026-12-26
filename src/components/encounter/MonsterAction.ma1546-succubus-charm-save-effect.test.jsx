// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1546: Succubus "Charm" (Dominate Person lv8) — a PURE-SAVE row: no
// attack_bonus, no damage fields, so half-leak is structurally impossible and
// no attack-chip lane exists (the exact single-chip list below proves the
// attack/damage lanes stay dark). The row was fixed to author save_effect
// carrying the canonical word "charmed" after save_type (dryad Fey Charm
// MA-0654 / succubus-incubus twin byte-shape), so extractConditionsFromSaveEffect
// yields ['charmed'] and applyDamagelessSaveConditions applies the condition on
// a failed save. The byte-exact pin below subsumes the canonical-word spray
// check (byte-exact ⇒ no other canonical word can ride in — verified: the
// string contains ONLY "charmed"). The dominated-control layer stays
// GM-advisory in the save_effect copy: the surviving "GM-enforced." directive
// is byte-locked, so a future meaning-losing strip fails here.
// DRIFT 2026-12-11: commit c8e8ee73c stripped the engine-vocabulary parenthetical
// "(charmed is the mechanical marker; no automatic-control subsystem)" from
// save_effect; the pin was re-set to the surviving GM-enforced directive (rules
// meaning intact — internal modeling vocabulary removed, owner prose hygiene).
// OWNED ELSEWHERE (direct calls pruned): saveChipPlan/buildSaveOptions/
// extractConditionsFromSaveEffect computation → MA-1000/MA-1867 save-plan owners
// + monsterLairActions extractConditions family (ma0927 precedent) — the
// component payload below byte-carries the riderOnly fork (formula null,
// MonsterAction.jsx) and the word-extracted ['charmed']; extractConditionDurationNote
// → monsterAbilityUses.test.js dedicated lane (+ ma1665 twin pins the same
// "until the spell ends" note shape); Draining Kiss bytes → MA-1547
// (MonsterCardHelpers.ma1547-draining-kiss.test.js byte-locks save_effect/dc/type);
// succubus-incubus twin row → MA-1551 sibling lane
// (monsterSelfBuff.succubus-incubus-etherealness.test.js). Absorption grep:
// HIT_CLAUSE_ROWS (handlePlainDamage.hitClause.test.js) carries NO succubus
// Charm tuple — the verbatim disk row is owned HERE.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { MonsterAction } from './MonsterAction.jsx';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const CHARM = monsters.find((m) => m.index === 'succubus').actions.find((a) => a.name === 'Charm');

describe('MA-1546 succubus Charm — disk fingerprint + live save-chip fork', () => {
  it('disk bytes verbatim: key set proves zero fabricated numerics; save_effect ends on the surviving GM-enforced directive', () => {
    expect(Object.keys(CHARM)).toEqual(['name', 'description', 'save_dc', 'save_type', 'save_effect']);
    expect(CHARM).toEqual({
      name: 'Charm',
      description: 'The succubus casts Dominate Person (level 8 version), requiring no spell components and using Charisma as the spellcasting ability (spell save DC 15).',
      save_dc: 15,
      save_type: 'Charisma',
      save_effect: 'The target is charmed until the spell ends. The charmed target regards the succubus as a trusted ally; domination and command-control are GM-enforced.',
    });
  });

  it('renders ONE clickable "DC 15 Charisma" chip and dispatches the exact onSaveRoll payload — row identity, riderOnly formula null, conditions ["charmed"]', () => {
    const onSaveRoll = vi.fn();
    const { container } = render(
      <MonsterAction
        action={CHARM}
        index={2}
        attackerCannotAct={false}
        onAttack={vi.fn()}
        onDamage={vi.fn()}
        onSaveRoll={onSaveRoll}
        onSpellCast={vi.fn()}
        reactionUsesUsed={{}}
        onGatedReaction={vi.fn()}
      />
    );
    // Exactly ONE dice chip total (proves no attack/damage chips) and it is the
    // save chip; clicking it dispatches the row, a null riderOnly formula, and
    // the word-extracted conditions.
    const chips = [...container.querySelectorAll('.mc-dice-link')].map((c) => c.textContent.trim());
    expect(chips).toEqual(['DC 15 Charisma']);
    const saveChips = container.querySelectorAll('.mc-dice-link-save-clickable');
    expect(saveChips).toHaveLength(1);
    fireEvent.click(saveChips[0]);
    expect(onSaveRoll).toHaveBeenCalledTimes(1);
    expect(onSaveRoll).toHaveBeenCalledWith(CHARM, null, ['charmed']);
  });
});
