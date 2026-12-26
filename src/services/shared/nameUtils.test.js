// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// LANE: src/services/shared/nameUtils.js — pure name-normalization helpers (zero deps, zero mocks, no timers).
// CALLERS: featFinder.findFeat stripped-name fallback (featFinder.js:17) and
//   featValidation.normalizeBackgroundFeatName (featValidation.js:200). Sibling
//   featFinder.test.js explicitly delegates the regex law and the dict-form TypeError
//   contract to THIS file — no other test owns stripParenthetical unit behavior.
// LAW: stripParenthetical = name.replace(/\s*\([^)]*\)\s*$/, '').trim() — trailing-only
//   paren block, \s-class flanks, whole result trimmed; case-preserving (never lowercases);
//   NO guard: non-strings THROW (nullish -> TypeError; others -> 'name.replace is not a
//   function' — the dict-form PUT pitfall of docs/test-setup-playbook.md §16, which
//   findFeat delegates the crash to this layer).
// KILL MATRIX (each assertion arm below kills a plausible regex mutation):
//   k1 drop $ anchor              -> 'Grimjaw (Orc) the Destroyer' pass-through row
//   k2 \s* -> \s+ before \(       -> 'Grimjaw(Orc)' no-space row
//   k3 [^)]* -> .* greedy         -> multi-paren + nested-paren rows
//   k4 drop .trim()               -> '  Grimjaw (Orc)  ' and '\n'-flank rows
//   k5 \)->\( mismatch            -> every paren row
// DISK CORPUS (structural walk, nested choice names included; census 2026-12-12):
//   feats.json 5e (42) + 2024/feats.json (281 names) = 323; exactly ONE paren name:
//   '1d8 Damage (No Weapons)' (nested, 2024/feats.json) -> '1d8 Damage'; zero non-ASCII
//   names. All other rows are byte-exact pass-through — case-preservation and apostrophe
//   pass-through are pinned by the corpus rows themselves, so no synthetic twins here.
//   If the disk census changes, update the tripwire honestly (existence-census-first).
import { describe, it, expect } from 'vitest';
import { stripParenthetical } from './nameUtils.js';
import feats5e from '../../../public/data/feats.json';
import feats2024 from '../../../public/data/2024/feats.json';

// Disk corpus extraction (structural walk, no regex oracle): every `name` string in both feat rulebooks.
function allNames(node, out = []) {
  if (Array.isArray(node)) node.forEach(n => allNames(n, out));
  else if (node && typeof node === 'object') {
    if (typeof node.name === 'string') out.push(node.name);
    Object.values(node).forEach(v => allNames(v, out));
  }
  return out;
}
const diskNames = allNames(feats5e).concat(allNames(feats2024));

describe('stripParenthetical — trailing paren-block removal (featFinder/featValidation lookup key)', () => {
  it('regex law: strip trailing \\s*\\([^)]*\\)\\s*$ then trim; everything else passes through byte-exact', () => {
    // trailing strip, space and NO space (k2):
    expect(stripParenthetical('Grimjaw (Orc)')).toBe('Grimjaw');
    expect(stripParenthetical('Grimjaw(Orc)')).toBe('Grimjaw');
    expect(stripParenthetical('Longfellow the Brave (Halfling)')).toBe('Longfellow the Brave');
    // empty parenthetical, total strip, empty input:
    expect(stripParenthetical('Grimjaw ()')).toBe('Grimjaw');
    expect(stripParenthetical('(Orc)')).toBe('');
    expect(stripParenthetical('')).toBe('');
    // $ anchor: non-trailing parens survive (k1):
    expect(stripParenthetical('Grimjaw (Orc) the Destroyer')).toBe('Grimjaw (Orc) the Destroyer');
    // [^)]* non-greedy-class: multi-paren strips ONLY the last; nested never matches (k3):
    expect(stripParenthetical('Grimjaw (Orc) (Subtype)')).toBe('Grimjaw (Orc)');
    expect(stripParenthetical('Grimjaw (Orc (Subtype))')).toBe('Grimjaw (Orc (Subtype))');
    // \s-class flanks include tab/newline; result trimmed both ends, interior double-space preserved (k4):
    expect(stripParenthetical('Grimjaw\t(Orc)')).toBe('Grimjaw');
    expect(stripParenthetical('Grimjaw (Orc)\n')).toBe('Grimjaw');
    expect(stripParenthetical('  Grimjaw (Orc)  ')).toBe('Grimjaw');
    expect(stripParenthetical('Grimjaw  the  (x)')).toBe('Grimjaw  the');
  });

  it('disk feat corpus (both rulesets, structural walk incl. nested choice names): exactly one paren name stripped byte-exact, all others pass through, idempotent across the corpus', () => {
    const parenNames = diskNames.filter(n => /\(/.test(n));
    // Drift tripwire: if disk gains/loses paren feat names, update this census honestly.
    expect(parenNames).toEqual(['1d8 Damage (No Weapons)']);
    const stripped = diskNames.map(stripParenthetical);
    expect(stripped).toEqual(
      diskNames.map(n => (n === '1d8 Damage (No Weapons)' ? '1d8 Damage' : n)),
    );
    // idempotence law: f(f(x)) === f(x) across the whole real corpus:
    expect(stripped.map(stripParenthetical)).toEqual(stripped);
  });

  it('unguarded deref: non-strings throw — nullish as TypeError, dict form byte-exact message (playbook §16 PUT-pitfall shape; the only two crash paths)', () => {
    expect(() => stripParenthetical(null)).toThrow(TypeError);
    expect(() => stripParenthetical({ name: 'Alert' })).toThrow('name.replace is not a function');
  });
});
