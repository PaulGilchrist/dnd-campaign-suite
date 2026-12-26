// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0322 OWNER truth-table for extractFlatHitDamage (MonsterCardHelpers.js,
// MA-0322 block): flat prose "Hit: N <Type> damage." with NO damage_dice_primary
// → constant numeric string; every dice-bearing row stays byte-inert.
// Disk fixtures BY NAME parsed from monsters.json (#387 — no hand transcriptions;
// a renamed/removed row throws loudly instead of passing vacuously).
// 9 cases, distinct-branch inputs only (trimmed from 23): badger/Bite (MA-0332)
// and bat/Bite (MA-0364) are byte-shape twins of awakened-shrub/Rake (identical
// branch + output '1').
// Consumer cite-skips: flying-snake/Bite flat '1' + its threaded '2d4'
// secondary → MonsterCardModal.ma0747-composite-damage.test.jsx (the
// composition-seam lane); dice-primary inert row + flat crit-invariance
// (dice-less constants; crit ×2 is a distinct downstream multiplier) →
// MonsterCardModal.auto-damage-roll.test.jsx "attack chip → rollAttack
// auto-damage transport" + enlarged-damage.test.jsx; goat/Ram flat '1'
// (trailing "or 2 (1d4)" rider) + giant-goat/Ram null →
// MonsterCardModal.ma0885-goat-ram-charge.test.jsx 'MA-0885 monsters.json
// data lock' describe.
// Fiction fixtures (#498 justification): the synthetic rows below — disk has
// ZERO "Failure:/Success: N (XdY)" rows and ZERO "Hit: N (<non-dice>)" rows,
// but both lock the extractor's null paths: keyword+dice adjacency blocks
// (guard alternation beyond Hit:), non-dice paren cannot be spanned (match regex).
import { describe, it, expect } from 'vitest';
import { extractFlatHitDamage } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const diskRow = (index, name) => monstersData.find(m => m.index === index).actions.find(a => a.name === name);

describe('extractFlatHitDamage owner truth-table (MA-0322 flat prose / MA-0747 guard scope)', () => {
  // exact disk row BY NAME → output; every case is a distinct branch of the extractor.
  it.each([
    ['awakened-shrub', 'Rake', '1'],                  // HTML-tagged <strong>Hit:</strong> — strip-tags branch (unstripped text cannot match)
    ['crawling-claw', 'Slam', '2'],                   // constant ≠ '1' — amount is parsed from prose, not hardcoded
    ['gas-spore', 'Touch', '1'],                      // trailing ", and the creature must…" rider + lowercase type — unanchored /i match
    ['scorpion', 'Sting', '1'],                       // MA-0747: dice only in secondary rider "plus 3 (1d6)" does NOT block flat primary
    ['aarakocra', 'Talon', null],                     // MA-0747 guard: dice adjacent to Hit: → byte-inert (extractDamageDiceFromDescription owns those)
    ['aberrant-spirit-beholderkin', 'Eye Ray', null], // bare dice "Hit: 1d8+3+spell level…" — digits must not leak a false flat "1"
    ['aarakocra-aeromancer', 'Multiattack', null],    // no Hit: clause at all — baseline inertness
  ])('%s/%s disk row → %s', (index, name, expected) => {
    expect(extractFlatHitDamage(diskRow(index, name))).toBe(expected);
  });

  it('synthetic null shapes — Failure:-clause guard + non-dice paren (Fiction: #498, zero disk matches)', () => {
    // Dice adjacent to a Failure: clause → null (guard keyword alternation beyond Hit:;
    // without it the flat "Hit: 1 Piercing damage" would extract '1').
    expect(extractFlatHitDamage({ description: 'Hit: 1 Piercing damage. Failure: 3 (1d6) Poison damage.' })).toBe(null);
    // Non-dice paren after the amount → match regex cannot span "(" → null (guard stays silent: not dice).
    expect(extractFlatHitDamage({ description: 'Hit: 7 (advantage) slashing damage.' })).toBe(null);
  });

  it('missing or empty action → null (falsy-description guard)', () => {
    expect(extractFlatHitDamage(undefined)).toBe(null);
    expect(extractFlatHitDamage({})).toBe(null);
    expect(extractFlatHitDamage({ description: '' })).toBe(null);
  });
});
