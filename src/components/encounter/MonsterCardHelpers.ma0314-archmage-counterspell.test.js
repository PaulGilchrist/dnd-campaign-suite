// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0314: Archmage "Protective Magic (3/Day)" reaction was prose-only inert
// (bare name+description row → getGatedMonsterReaction null → zero affordance).
// DATA fix mirrors the verified MA-0013 Aberrant Cultist / MA-0300 Arcanaloth
// templates: usage "3/Day" + numeric uses/maxUses + automation
// {type:'reaction', trigger:'enemy_spell_cast', effect:'counterspell'}.
// RAW residual: the row prose offers a Counterspell-OR-Shield choice; the
// gated seam resolves Counterspell only (accepted per MA-0300 pattern).
// Trim pass: this lane is now the BY-NAME verbatim disk lock ONLY (family
// pattern: ma1120-mage, ma0305-arch-hag, gated-reaction aberrant-cultist).
// Cut legs + owners (cross-file cites are describe-block references):
//   - generic counterspell mechanics — auto-counter spend/stamp/log and
//     zero-spend refusals incl. uses-exhausted at ANY cap — →
//     gated-reaction.test.js describes 'MA-0013 resolveMonsterGatedReaction
//     — Counterspell' (auto/check outcomes; 2/Day exhaustion refusal) +
//     'MA-0006 gated monster reaction registry' (uses arithmetic). The
//     removed press-ladder twins (last-admissible spend to 0; 3/3 refusal)
//     restated no branch the 1/Day feather-fall, 2/Day cultist and 999
//     At-Will arcanaloth ladders don't — the cap value is data, not code,
//     and the '3/Day · 0 left today' message byte is owned by usage.test.js
//     describe 'buildCounterspellMessage — At-Will sentinel label'
//     (limit:3/remaining:0 row);
//   - resolveCounterspellCheck d20+ability vs DC arithmetic → gated-reaction
//     describe 'MA-0013 Counterspell registry + pure check' (the old d20+INT
//     leg here was self-ref — the test injected its own spellAbilityMod);
//     the archmage's INT +5 is instead pinned BY NAME on disk below;
//   - formatActionUsage "3/Day" string passthrough → usage.test.js describe
//     'MA-0049 formatActionUsage — owner truth table'.
// Unique residue owned here: the archmage row's honest 3/Day economy
// fingerprint (distinct cap — cultist 2/Day, arcanaloth/mage/arch-hag 999
// At-Will sentinels) as a verbatim disk lock + registry arm + INT +5 pin.
import { describe, it, expect } from 'vitest';
import { getGatedMonsterReaction } from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const ARCHMAGE = monsters.find(m => m.name === 'Archmage');

describe('MA-0314 archmage Protective Magic data-lock', () => {
  it('monsters.json archmage reactions[0] BY-name verbatim disk lock; automation arms the counterspell gate; INT +5 pinned', () => {
    expect(ARCHMAGE.index).toBe('archmage');
    expect(ARCHMAGE.reactions[0]).toEqual({
      name: 'Protective Magic (3/Day)',
      description: "The archmage casts <em>Counterspell</em> or <em>Shield</em> in response to the spell's trigger, using the same spellcasting ability as Spellcasting.",
      usage: '3/Day',
      uses: 3,
      maxUses: 3,
      automation: { type: 'reaction', trigger: 'enemy_spell_cast', effect: 'counterspell' },
    });
    // the registry arm IS the bug fix: prose-only row → null → zero
    // affordance; the automation metadata arms the counterspell gate.
    expect(getGatedMonsterReaction(ARCHMAGE.reactions[0])?.effect).toBe('counterspell');
    // prose "same spellcasting ability as Spellcasting" = Intelligence, disk byte.
    expect(ARCHMAGE.ability_scores.int).toBe(20);
    expect(ARCHMAGE.ability_score_modifiers.int).toBe(5);
  });
});