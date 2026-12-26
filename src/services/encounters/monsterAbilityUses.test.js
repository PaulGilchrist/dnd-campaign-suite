// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0020 framework lane (Aboleth "Dominate Mind (2/Day)", #976 exemplar):
// owns ALL generic ability-save N/Day machinery — the rest of the family
// cites here and holds only its ticket rows. Describe titles are cited
// verbatim by sibling lanes (MonsterCardModal.ability-save-uses, roar,
// self-buff/aura/summon ticket lanes) — keep them stable.
//
// Strongest-version pins owned HERE:
//  - use-key strip ladder BRANCHES: (N/Day Each) + recharge-parenthetical
//    survival. The real-row base strip ('(1/Day)' carried in the NAME →
//    stripped store key) is owned by the banshee lane; verbatim no-suffix
//    keys by dretch;
//  - maxUses parse census (#959: ?? precedence, authored-0 preserved, absent
//    action, honest non-numeric → null — the parse half of the vrock MA-1674
//    NaN incident class);
//  - gate ladder truth-table incl reach-branch clamp (#903/#936/#1035) and
//    honest unlimited/NaN/≤0 → null with same-key stored data unable to
//    resurrect;
//  - refusal log + popup canonical shape pinned ONCE exact (#829);
//  - spend cycle → double-spend guard as ONE lifecycle test: exact
//    campaign-keyed store tuple (#932/#1019), targetName log interpolation,
//    gate-reads-what-spend-wrote (#1080), guard loud + zero burn
//    (#949/#1026/#1028); store FAITHFUL keyed per monster AND per ability
//    (#1019);
//  - NaN-GATE writer-side finiteness guard (corrupt ±Infinity faces refuse
//    loud with zero writes and no log row; ||0-squash and numeric-string
//    faces ride through to a finite rewrite, guard silent);
//  - duration-note extractor semantics (CLA-325 advisory), incl the null legs.
// At-will sentinel (AT_WILL_USES_SENTINEL/isAtWillUsesLimit) lives in
// monsterAbilityUses.at-will-sentinel.test.js, not here. No wall-clock:
// resets are dawn/seam-adjacent text only; Date.now() lives in log
// timestamps, never asserted.
//
// old→new (2026-12-25 trim): strip-ladder aboleth base-strip row REMOVED —
// identical regex path to the banshee lane's real-row pin, which owns the
// base leg (only the Each/recharge branches unique here remain); maxUses
// census's standalone non-numeric `it` FOLDED into the census table;
// double-spend-guard test FOLDED into the 2/Day cycle test as its final
// phase at natural exhaustion (every assertion kept: null, zero writes,
// unchanged store, loud guard, exact #829 refusal via the guard, ability_use
// count); NaN-GATE's standalone numeric-string test FOLDED into the
// ride-through table as a fourth row, now ALSO asserting the guard stays
// silent for a finite numeric-string face; redundant try/finally
// mockRestore dropped (afterEach vi.restoreAllMocks already covers spies).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  MONSTER_SPELL_USES_KEY,
  abilitySaveUseKey,
  abilitySaveMaxUses,
  monsterAbilitySaveUsesGate,
  buildAbilitySaveRefusalLog,
  buildAbilitySaveRefusalPopup,
  spendMonsterAbilityUse,
  extractConditionDurationNote,
} from './monsterAbilityUses.js';

// Real on-disk aboleth row — no transcription (#977); MA-0020 ground truth (#993).
const monsters = JSON.parse(readFileSync(resolve(__dirname, '../../../public/data/monsters.json'), 'utf8'));
const dominate = monsters.find(m => m.name === 'Aboleth').actions.find(a => a.name === 'Dominate Mind (2/Day)');

const REFUSAL_DESC = 'Aboleth 1 has already used Dominate Mind today (2/Day) — Dominate Mind refused. Uses reset at dawn; GM-enforced for monsters.';

function makeDeps(store) {
  const reads = [];
  const writes = [];
  const logs = [];
  const deps = {
    getRuntimeValue: (name, key) => { reads.push([name, key]); return store[`${name}.${key}`] ?? null; },
    setRuntimeValue: (name, key, value, campaignName) => { writes.push([name, key, value, campaignName]); store[`${name}.${key}`] = value; return Promise.resolve(); },
    addEntry: (campaignName, entry) => { logs.push([campaignName, entry]); return Promise.resolve(); },
  };
  return { deps, reads, writes, logs };
}

afterEach(() => vi.restoreAllMocks());

describe('MA-0020 use-key strip ladder', () => {
  // The real-row base strip ('Deathly Wail (1/Day)' → 'Deathly Wail') is
  // owned by the banshee lane; these are the regex branches no sibling row
  // reaches.
  it.each([
    ['Charm (1/Day Each)', 'Charm', 'the (N/Day Each) regex branch the ladder supports (synthetic — no disk row authors it)'],
    ['Web (Recharge 5–6)', 'Web (Recharge 5–6)', 'ladder is /Day-anchored only — recharge parentheticals survive'],
  ])('abilitySaveUseKey(%s) → %s — %s', (name, expected) => {
    expect(abilitySaveUseKey({ name })).toBe(expected);
  });
});

describe('MA-0020 abilitySaveMaxUses parse census (no-legacy sweep 2026-11-16)', () => {
  it.each([
    ['maxUses wins over uses', { maxUses: 2, uses: 1 }, 2],
    ['?? falls back to uses when maxUses absent', { uses: 2 }, 2],
    ['?? preserves authored 0 (|| would wrongly fall through to uses)', { maxUses: 0, uses: 2 }, 0],
    ['absent action → null', undefined, null],
    ['non-numeric uses-string → null — no Number() coercion, no NaN (vrock MA-1674 incident class; string-uses disk rows migrated numeric)', { uses: '1/Day' }, null],
    ['non-numeric maxUses → null', { maxUses: '2' }, null],
    ['NaN maxUses → null', { maxUses: NaN }, null],
  ])('%s', (_title, action, expected) => {
    expect(abilitySaveMaxUses(action)).toBe(expected);
  });
});

describe('MA-0020 gate ladder truth-table', () => {
  it.each([
    ['fresh — nothing stored', dominate, {}, { useKey: 'Dominate Mind', maxUses: 2, used: 0, remaining: 2, exhausted: false }],
    ['part-spent', dominate, { 'Dominate Mind': 1 }, { useKey: 'Dominate Mind', maxUses: 2, used: 1, remaining: 1, exhausted: false }],
    ['exhausted at max', dominate, { 'Dominate Mind': 2 }, { useKey: 'Dominate Mind', maxUses: 2, used: 2, remaining: 0, exhausted: true }],
    ['over-spent clamps remaining to 0, stays exhausted (Math.max reach-branch #1035)', dominate, { 'Dominate Mind': 3 }, { useKey: 'Dominate Mind', maxUses: 2, used: 3, remaining: 0, exhausted: true }],
    ['numeric-string store value coerced', dominate, { 'Dominate Mind': '1' }, { useKey: 'Dominate Mind', maxUses: 2, used: 1, remaining: 1, exhausted: false }],
    ['garbage store value counts as 0 — fresh fires', dominate, { 'Dominate Mind': 'garbage' }, { useKey: 'Dominate Mind', maxUses: 2, used: 0, remaining: 2, exhausted: false }],
    ['unrelated store keys ignored', dominate, { 'Other': 5 }, { useKey: 'Dominate Mind', maxUses: 2, used: 0, remaining: 2, exhausted: false }],
  ])('%s', (_title, action, stored, expected) => {
    expect(monsterAbilitySaveUsesGate(action, stored)).toEqual(expected);
  });

  it.each([
    ['unlimited row (no authored uses) → null — honest unlimited', { name: 'Tentacle', save_dc: 14 }, 'Tentacle'],
    ['legacy NaN uses-string → null (vrock MA-1674 incident class)', { name: 'Stunning Scream', uses: '1/Day' }, 'Stunning Scream'],
    ['maxUses ≤ 0 → null — no 0/Day rows authored; ≤0 is unmanaged like unlimited', { name: 'Fake', maxUses: 0 }, 'Fake'],
  ])('%s', (_title, action, useKey) => {
    expect(monsterAbilitySaveUsesGate(action, {})).toBeNull();
    // Same-key stored counts cannot resurrect a null gate — the null is a
    // property of the ROW, not of whatever happens to be stored.
    expect(monsterAbilitySaveUsesGate(action, { [useKey]: 9 })).toBeNull();
  });
});

describe('MA-0020 refusal notice canonical shape — pinned ONCE (#829)', () => {
  it('refusal log: automation type dominate_mind_refused (space→underscore slug) with zero-spend wording, exact bytes', () => {
    const entry = buildAbilitySaveRefusalLog({ monsterName: 'Aboleth 1', useKey: 'Dominate Mind', maxUses: 2 });
    expect(entry.type).toBe('automation');
    expect(entry.automationType).toBe('dominate_mind_refused');
    expect(entry.characterName).toBe('Aboleth 1');
    expect(entry.abilityName).toBe('Dominate Mind');
    expect(entry.description).toBe(REFUSAL_DESC);
  });

  it('refusal popup: mc-prerequisite-refusal block promising no save rolled and nothing spent, exact bytes', () => {
    expect(buildAbilitySaveRefusalPopup({ monsterName: 'Aboleth 1', useKey: 'Dominate Mind', maxUses: 2 })).toBe(
      '<div class="mc-prerequisite-refusal"><h3>Uses Exhausted</h3><p>Aboleth 1 has already used Dominate Mind today (2/Day). No save rolled, nothing spent. Uses reset at dawn (GM-enforced for monsters).</p></div>'
    );
  });
});

describe('MA-0020 spend at prompt-confirm — gate-reads-what-spend-wrote cycle (#1080)', () => {
  it('2/Day lifecycle: use derived from the gate; spends write the exact campaign-keyed store tuple (#932/#1019) and log ability_use; gate re-read sees exhaustion; then the double-spend guard at max refuses loud with zero burn (#949/#1026/#1028)', async () => {
    const store = {};
    const { deps, reads, writes, logs } = makeDeps(store);
    const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fresh = monsterAbilitySaveUsesGate(dominate, store[`Aboleth 1.${MONSTER_SPELL_USES_KEY}`]);
    const use = { useKey: fresh.useKey, maxUses: fresh.maxUses, actionName: dominate.name };

    const remaining1 = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use, targetName: 'AberrantSorcerer', campaignName: 'test-campaign', deps });
    expect(remaining1).toBe(1);
    expect(reads).toContainEqual(['Aboleth 1', MONSTER_SPELL_USES_KEY]); // spend reads the same key the gate reads
    expect(writes[0]).toEqual(['Aboleth 1', MONSTER_SPELL_USES_KEY, { 'Dominate Mind': 1 }, 'test-campaign']);
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': 1 });
    expect(logs).toHaveLength(1);
    expect(logs[0][0]).toBe('test-campaign');
    expect(logs[0][1].type).toBe('ability_use');
    expect(logs[0][1].abilityName).toBe('Dominate Mind (2/Day)');
    expect(logs[0][1].description).toBe('Aboleth 1 uses Dominate Mind on AberrantSorcerer — 1 use spent, 1 left today (resets at dawn, GM-enforced for monsters).');

    const remaining2 = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use, targetName: 'Other', campaignName: 'test-campaign', deps });
    expect(remaining2).toBe(0);
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': 2 });

    const spent = monsterAbilitySaveUsesGate(dominate, store['Aboleth 1.monsterSpellUses']); // gate reads what spend wrote
    expect(spent).toMatchObject({ useKey: 'Dominate Mind', remaining: 0, exhausted: true });

    // Double-spend guard at natural exhaustion: loud, null refusal, zero burn.
    const writesBeforeGuard = writes.length;
    const dup = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use, targetName: 'AberrantSorcerer', campaignName: 'test-campaign', deps });
    expect(dup).toBeNull();
    expect(guard).toHaveBeenCalledTimes(1); // guard stays loud
    expect(writes).toHaveLength(writesBeforeGuard); // zero burn (#1026)
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': 2 }); // byte-for-byte unchanged
    const refusal = logs.find(([, e]) => e.automationType === 'dominate_mind_refused');
    expect(refusal[1].description).toBe(REFUSAL_DESC); // refusal produced by the guard, never hand-built
    expect(logs.filter(([, e]) => e.type === 'ability_use')).toHaveLength(2); // the guard adds no spend row
  });

  it('store FAITHFUL keyed (#1019): counters independent per monster AND per ability', async () => {
    const store = {};
    const { deps } = makeDeps(store);
    const useDominate = { useKey: 'Dominate Mind', maxUses: 2, actionName: 'Dominate Mind (2/Day)' };

    const b1 = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use: useDominate, campaignName: 'test-campaign', deps });
    const b2 = await spendMonsterAbilityUse({ monsterName: 'Aboleth 2', use: useDominate, campaignName: 'test-campaign', deps });
    expect(b1).toBe(1);
    expect(b2).toBe(1);
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': 1 });
    expect(store['Aboleth 2.monsterSpellUses']).toEqual({ 'Dominate Mind': 1 }); // per-monster: no bleed

    // Per-ability: a second ability's spend (real aboleth action name; the
    // store keys whatever the use carries) ADDS its own key — a clobbering
    // rewrite that dropped the spread would wipe the first counter here.
    await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use: { useKey: 'Consume Memories', maxUses: 1, actionName: 'Consume Memories' }, campaignName: 'test-campaign', deps });
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': 1, 'Consume Memories': 1 });
    expect(monsterAbilitySaveUsesGate(dominate, store['Aboleth 1.monsterSpellUses'])).toMatchObject({ used: 1, exhausted: false });
  });
});

describe('NaN-GATE corrupt stored uses face at spend (PART 2(5) — fixpass⚠#371 census ||0-idiom accumulation leg)', () => {
  const use = { useKey: 'Dominate Mind', maxUses: 2, actionName: 'Dominate Mind (2/Day)' };

  // Pre-fix the `Number(stored[useKey]) || 0` fold let truthy NON-FINITE stored
  // faces through: −Infinity sailed the double-spend gate (−Infinity >= maxUses
  // is FALSE) and the write stamped −Infinity into the store — permanently
  // (−Infinity + 1 = −Infinity, the gate never refuses again). +Infinity reached
  // the exhaustion guard instead — an exhaustion vocabulary + W13=A row for a
  // CORRUPT face (PP143 lesson). The landed finiteness guard refuses both first:
  // loud console.error, the leg's own null refusal, ZERO writes, no log row.
  it.each([
    ['negative Infinity', -Infinity],
    ['positive Infinity', Infinity],
  ])('%s stored face refuses the spend — zero writes, corrupt face stays, no log row', async (_label, corrupt) => {
    const store = { 'Aboleth 1.monsterSpellUses': { 'Dominate Mind': corrupt } };
    const { deps, writes, logs } = makeDeps(store);
    const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use, targetName: 'AberrantSorcerer', campaignName: 'test-campaign', deps });
    expect(result).toBeNull();
    expect(guard).toHaveBeenCalledWith(
      '[monsterAbilityUses] Refusing spend — stored uses face is not a finite number:',
      'Aboleth 1', 'Dominate Mind', corrupt,
    );
    expect(writes).toHaveLength(0);
    expect(store['Aboleth 1.monsterSpellUses']).toEqual({ 'Dominate Mind': corrupt }); // corrupt face STAYS — no overwrite-repair
    expect(logs).toHaveLength(0); // no W13=A row on a corrupt face
  });

  // The ||0 squash corner (PP142 obs 6 / PP146 — owner-ruling territory, NOT
  // fix territory): 'abc'/{} /NaN coerce to 0 through the fold — finite, ride
  // through, the spend rewrites finite (per the #375 read). The numeric-string
  // row is the contrast: the guard is finiteness, not typeof. All four faces
  // ride with the guard silent — pinned honestly.
  it.each([
    ['a non-numeric string', 'abc', 1, { 'Dominate Mind': 1 }],
    ['an object', {}, 1, { 'Dominate Mind': 1 }],
    ['a literal NaN', NaN, 1, { 'Dominate Mind': 1 }],
    ['a numeric string', '1', 0, { 'Dominate Mind': 2 }],
  ])('%s stored face rides through — finite rewrite, guard silent', async (_label, corrupt, remaining, expectedStore) => {
    const store = { 'Aboleth 1.monsterSpellUses': { 'Dominate Mind': corrupt } };
    const { deps, writes } = makeDeps(store);
    const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await spendMonsterAbilityUse({ monsterName: 'Aboleth 1', use, targetName: 'AberrantSorcerer', campaignName: 'test-campaign', deps });
    expect(result).toBe(remaining);
    expect(writes).toHaveLength(1);
    expect(store['Aboleth 1.monsterSpellUses']).toEqual(expectedStore);
    expect(guard).not.toHaveBeenCalled();
  });
});

describe('MA-0020 duration note (CLA-325 advisory)', () => {
  it.each([
    ['aboleth until-clause extracted, GM-enforced tagged', dominate.save_effect, 'until the aboleth dies or is on a different plane of existence from the target (GM-enforced)'],
    ['clause terminates at the period (dretch on-disk text)', 'Failure: be poisoned until the start of its next turn.', 'until the start of its next turn (GM-enforced)'],
    ['no until-clause → null', 'Failure: 10 (3d6) Psychic damage. Success: Half damage.', null],
    ['absent effect → null', null, null],
  ])('%s', (_title, saveEffect, expected) => {
    expect(extractConditionDurationNote(saveEffect)).toBe(expected);
  });
});