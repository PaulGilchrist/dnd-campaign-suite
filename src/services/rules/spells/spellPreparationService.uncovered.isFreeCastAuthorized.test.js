// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// ---------------------------------------------------------------------------
// spellPreparationService.uncovered.isFreeCastAuthorized.test.js — LOOP-MECHANICS
// lane of isFreeCastAuthorized (the FREE_CAST_CHECKS scan, service :490-:553).
// The oracle sibling (isFreeCastAuthorized.test.js) owns the gate DECISIONS
// (#1-#14 truth table, default deny, crash twin). THIS lane owns the scan
// MACHINERY those decisions ride:
//   L1 pooled uses_expression mechanics — the :138 `uses_expression && usesMax`
//      conjunction; checkPooledUsesEntry :112-:121 (level arm :115-:117 exact
//      featureLevel===spellLevel; name arm :119 behind the CLA-312
//      !pastBaseLevel guard); parseFeatureSpellLevel reads spell[0] ONLY (:64);
//      the usesMax-absent FALSE arm leaves BOTH counter channels dark (the
//      recharge channel via the :103 uses_expression disjunct) so only the
//      shared array can grant; a declined LEVEL-declared entry hard-continues
//      (:143) — it never falls through to the per-spell/recharge/shared arms.
//   L2 halt-vs-continue — a spent perSpellTracking counter is a DECISIVE false
//      (:149-:152 -> :91-:97) that HALTS the scan; a missed pooled arm returns
//      undefined and the scan CONTINUES; perSpell runs BEFORE the recharge
//      branch (:154) so a tracker entry's feature counter is never consulted.
//   L3 entry-order law — the first non-undefined decision breaks the scan
//      (:165-:171); reversing [deny, allow] flips the verdict byte and ledger.
//   L4 interleave — gate #9 WGB (:531) fires before the #10 bonusActions scan
//      (:534); gate #11 Majesty (:536) before #12 specialActions (:539).
//   L5 shared-array last resort (:156-:158) — the `_<Name>_freeCast` store:
//      exact includes(), Array.isArray guard, falsy/null fall-through to deny.
//   L6 type-filter ADMIT face (:131 via :9-:13) — exactly the four
//      FREE_CAST_ENTRY_TYPES enter the scan (all disk-live, load census). The
//      SKIP face (case trails, planted-store zero-read census) is owned by
//      uncovered.typeFiltering.test.js — cited, never regrown.
//
// OWNERSHIP MAP (cited, never duplicated): gate decisions -> oracle sibling;
//   type-filter SKIP -> uncovered.typeFiltering; CLA-312 pastBaseLevel on the
//   perSpell/recharge/passive branches -> featFreeCastBaseLevel; Fey base-face
//   auth (fresh/spent/off-list) -> cla138 — this lane adds the pooled-branch
//   ESCALATION byte the family otherwise leaves open (:119 !pastBaseLevel);
//   restore-side censuses -> uncovered.incrementFreeCastResource; consume/
//   decrement -> uncovered.prepareSpellCast; campaign-tier arity is locked at
//   SOURCE level by arity-unify — rows below pin the DECIDING read tuple only
//   where read-before-verdict order is the law itself.
//
// FIXTURES (disk is law; fabrication ban): verbatim disk rows with load-time
//   drift-throw — Magic Initiate 'Level 1 Spell' (feats), Warlock 'Contact
//   Patron', Cleric WGB array row, Ranger 'Fey Reinforcements' (the ONLY disk
//   row carrying uses_expression AND usesMax), the 'Detect Thoughts' feat
//   (uses LIVE + uses_expression + usesMax absent — the :103 disjunct's
//   load-bearing shape), Bard 'Mantle of Majesty'. cla229-derived bytes ONLY
//   where named inline (rules.cla229-usesMax documents the freeze shape; the
//   CLA-229 reresolve pass — automationExpressions.js:196-210 — stamps
//   usesMax on runtime rows, cited not re-pinned). Every cast spell is a REAL
//   spells.json row at its disk level (load census).
//
// MOCKS — exact-of-6 boundary mocks of the service's 7 imports (useRuntimeState
//   mem-backed + __mem, claimOncePerRoundLatch present for export-surface
//   completeness, combatData, concentrationService, storage, logService);
//   metamagicRules + castingTimeUtils REAL (pure collaborators); the unit under
//   test is NEVER mocked. The oracle is READ-ONLY: every cast asserts a bare
//   boolean (never a Promise), zero writes, zero logs, input purity, and
//   returns the read ledger. NO timers: read/compare lane. Campaign lockdown:
//   'test-campaign' is the only campaign string in this file.
//
// KILL MATRIX (declared analytic — never git-checkout mutants):
//   :117 undefined->false ............ T2 (trailing-allow CONTINUE byte)
//   :143 drop hard-continue .......... T2 (planted shared grant flips the deny)
//   :115 flip featureLevel arm ....... T1 (level row misses name arm -> FALSE)
//   :138 drop '&& usesMax' ........... T10 (counter keys dark; shared-only)
//   :103 drop uses_expression disjunct  T10 (the live uses fallback would
//     otherwise grant the Detect Thoughts row)
//   :119 drop name arm / pastBaseLevel  T9 / T11 (fresh allow byte / lv5
//     escalation deny flips TRUE)
//   :151 decisive-false->continue ..... T4 (precedence ledger + deny byte)
//   :168/:550 truthy vs !==undefined ... T4/T5 (an explicit-false lane scan
//     keeps scanning -> trailing allow flips the deny byte)
//   :92 drop tracker name gate ........ T6 (counter read minted for off-list)
//   :158 drop Array.isArray ........... T12 (string .includes() would grant)
//   :131 drop type filter ............. uncovered.typeFiltering (planted-store
//     census — stronger home, cited)
// ---------------------------------------------------------------------------

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CAMPAIGN = 'test-campaign';
const CASTER = 'TestWizard';

// ── Disk rows: REAL bytes, drift-throw at load ──
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const classes5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/classes.json'), 'utf8'));
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));

function diskFeature(list, pred, label) {
  let found = null;
  const walk = (o) => {
    if (found || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const autos = Array.isArray(o.automation) ? o.automation : [o.automation].filter(Boolean);
    if (pred(o, autos)) { found = o; return; }
    Object.values(o).forEach(walk);
  };
  list.forEach(walk);
  if (!found) throw new Error(`disk drift: ${label} absent — re-read disk before editing this lane`);
  return found;
}

// Magic Initiate (feats.json): the cla229 baked-row source. Verbatim disk bytes
// {type:'free_spell', spell:'', uses:1, uses_expression:'1', recharge:'long_rest'}.
const magicInitiate = diskFeature(feats2024,
  (o, autos) => o.name === 'Level 1 Spell' && autos.some(a => a.type === 'free_spell' && a.spell === '' && a.uses === 1 && a.uses_expression === '1' && a.recharge === 'long_rest'),
  "Magic Initiate 'Level 1 Spell' uses_expression disk row");

// Warlock lv9 'Contact Patron' (2024): uses_expression WITHOUT usesMax and
// WITHOUT uses — the :138 conjunction's FALSE arm fixture (the recharge channel
// is blocked by the `uses == null` guard alone on this row).
const contactPatron = diskFeature(classes2024,
  (o, autos) => o.name === 'Contact Patron' && autos.some(a => a.type === 'free_spell' && a.spell === 'Contact Other Plane' && a.uses_expression === '1' && a.usesMax === undefined && a.uses === undefined),
  'Warlock Contact Patron uses_expression-no-usesMax disk row');

// 'Detect Thoughts' feat (2024): uses LIVE (1) + uses_expression + usesMax
// ABSENT — the shape where the :103 uses_expression disjunct is load-bearing
// (without it the recharge branch would grant off the uses fallback).
const detectThoughtsFeat = diskFeature(feats2024,
  (o, autos) => o.name === 'Detect Thoughts' && autos.some(a => a.type === 'free_spell' && a.spell === 'Detect Thoughts' && a.uses === 1 && a.uses_expression === '1' && a.usesMax === undefined),
  "'Detect Thoughts' feat uses_expression-with-live-uses disk row");

// Ranger 'Fey Reinforcements' (2024): the ONLY disk row carrying BOTH
// uses_expression AND usesMax — the pooled-branch live face (name arm).
const feyReinforcements = diskFeature(classes2024,
  (o, autos) => o.name === 'Fey Reinforcements' && autos.some(a => a.type === 'fey_reinforcements' && a.spell === 'Summon Fey' && a.uses_expression === '1' && a.usesMax === 1),
  'Ranger Fey Reinforcements uses_expression+usesMax disk row');

// Cleric War God's Blessing (2024): REAL free_spell row, ARRAY spells, NO uses
// — the shared-array lane's disk fixture (the oracle owns the #9 latch
// decision; the entry alone is inert).
const wgb = diskFeature(classes2024,
  (o, autos) => autos.some(a => a.type === 'free_spell' && JSON.stringify(a.spell) === '["Shield of Faith","Spiritual Weapon"]'),
  'War Gods Blessing array-spell free_spell disk row');

// Bard 'Mantle of Majesty': the real buff-name byte for the gate #11 interleave.
const mantle = diskFeature(classes2024,
  (o) => o.name === 'Mantle of Majesty',
  'Mantle of Majesty disk feature');

// Spell-existence census (both rulesets; fabrication ban): every cast spell is
// a REAL disk row at the pinned level.
const summonFey2024 = spells2024.find(s => s.name === 'Summon Fey');
const SPELL_CENSUS = [
  ['Magic Missile', 1, 'both'], ['Fireball', 3, 'both'], ['Spiritual Weapon', 2, 'both'],
  ['Command', 1, 'both'], ['Contact Other Plane', 5, 'both'], ['Detect Thoughts', 2, 'both'],
];
for (const [name, level, rules] of SPELL_CENSUS) {
  const in5e = spells5e.find(s => s.name === name)?.level;
  const in2024 = spells2024.find(s => s.name === name)?.level;
  const ok = rules === 'both' ? (in5e === level && in2024 === level) : (rules === '2024' ? in2024 === level : in5e === level);
  if (!ok) throw new Error(`disk drift: spell census '${name}' lv${level} (${rules}) changed — re-read spells.json rows`);
}
if (summonFey2024?.level !== 4) throw new Error("disk drift: 'Summon Fey' lv4 (2024) changed — the CLA-312 escalation fixture rides its base level");

// Type-filter census (code->disk): every FREE_CAST_ENTRY_TYPES literal has a
// live disk row, so the :131 predicate admits live types only. (The
// disk->code direction and the SKIP face are uncovered.typeFiltering's census.)
const FREE_CAST_ENTRY_TYPES = ['free_spell', 'fey_reinforcements', 'misty_wanderer', 'dragon_companion'];
const diskTypes = new Set();
for (const list of [classes2024, classes5e, feats2024]) {
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const autos = Array.isArray(o.automation) ? o.automation : [o.automation].filter(Boolean);
    for (const a of autos) if (typeof a.type === 'string') diskTypes.add(a.type);
    Object.values(o).forEach(walk);
  };
  walk(list);
}
for (const t of FREE_CAST_ENTRY_TYPES) {
  if (!diskTypes.has(t)) throw new Error(`disk drift: FREE_CAST_ENTRY_TYPES '${t}' has no disk row — type-predicate census stale`);
}

// ── Mock census: exact-of-6 boundary mocks of the 7 imports (metamagicRules +
// castingTimeUtils REAL — pure collaborators; the unit under test NEVER mocked) ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const setRuntimeValue = vi.fn((_name, key, value) => { mem.set(key, value); });
  const getRuntimeValue = vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined));
  // Real import of the service (:1); never reached by the read-only lane —
  // present so the mock mirrors the module's real export surface.
  const claimOncePerRoundLatch = vi.fn(() => Promise.resolve(true));
  return { setRuntimeValue, getRuntimeValue, claimOncePerRoundLatch, __mem: mem };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

import { isFreeCastAuthorized } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, __mem as mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addEntry } from '../../../services/ui/logService.js';

// Sheet-flattener contract: automation cloned from disk with its REAL parent
// name stamped. cla229-derived bytes are applied ONLY via `derive` where the
// test names them — never invented.
function diskEntry(feature, derive = {}) {
  const autos = Array.isArray(feature.automation) ? feature.automation : [feature.automation];
  const auto = autos.find(a => a.type === 'free_spell') || autos[0];
  return { ...JSON.parse(JSON.stringify(auto)), name: feature.name, ...derive };
}

function statsWith(listName, entries, extraStats = {}) {
  return {
    name: CASTER,
    class: { name: 'Wizard' },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [], [listName]: entries },
    ...extraStats,
  };
}

// The oracle is READ-ONLY: every verdict row runs the zero-write / zero-log /
// purity census and returns the verdict byte + this cast's read ledger slice.
function cast(listName, entries, spellName, spellLevel, extraStats = {}) {
  const stats = statsWith(listName, entries, extraStats);
  const frozen = JSON.parse(JSON.stringify(stats));
  const readsBefore = getRuntimeValue.mock.calls.length;
  const verdict = isFreeCastAuthorized(CASTER, spellName, spellLevel, stats, CAMPAIGN);
  expect(verdict instanceof Promise).toBe(false); // bare boolean, never a Promise
  expect(setRuntimeValue).not.toHaveBeenCalled();
  expect(addEntry).not.toHaveBeenCalled();
  expect(stats).toEqual(frozen);
  const reads = getRuntimeValue.mock.calls.slice(readsBefore);
  return { verdict, reads, keys: reads.map(r => r[1]) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mem.clear();
  getCombatSummary.mockReturnValue(null);
  addEntry.mockReturnValue(Promise.resolve({}));
});

describe('L1 pooled LEVEL arm — exact featureLevel===spellLevel allows at a fresh/null counter; a miss is undefined (CONTINUE), never a decisive false', () => {
  // cla229-form derived row (documented bytes ONLY — Magic Initiate verbatim +
  // spell:''->'level 1' defensive parse shape + usesMax absent->2 freeze shape;
  // rules.cla229-usesMax.test.js:34 'exactly the shape buildAttackInfo froze').
  // No disk row carries a /level \d+/ spell, so the level arm is pinned
  // structurally — no feature outcome is re-pinned.
  const miLevelRow = () => diskEntry(magicInitiate, { spell: 'level 1', usesMax: 2 });
  const tailRecharge = () => ({ type: 'free_spell', name: 'Struct Tail Recharge', spell: ['Magic Missile', 'Fireball'], uses: 1, recharge: true });

  it('level-match at a fresh/null counter allows and the counter is the deciding LAST read; absent and REAL-null coalesce identically via ?? usesMax', () => {
    const { verdict, reads } = cast('bonusActions', [miLevelRow()], 'Magic Missile', 1);
    expect(verdict).toBe(true);
    expect(reads[reads.length - 1]).toEqual([CASTER, '_Level_1_Spell_freeCastCount', CAMPAIGN]); // read-before-verdict: the counter IS the deciding read
    mem.set('_Level_1_Spell_freeCastCount', null);
    expect(cast('bonusActions', [miLevelRow()], 'Magic Missile', 1).verdict).toBe(true); // null ?? 2 -> fresh ALLOW, same arm as absent
  });

  it('spent 0, corrupt NaN and level-mismatch all return undefined: trailing entries still decide; alone they deny — and a declined LEVEL entry never falls through to the shared lane (:143 hard continue)', () => {
    mem.set('_Level_1_Spell_freeCastCount', 0);
    const { verdict, reads } = cast('bonusActions', [miLevelRow(), tailRecharge()], 'Magic Missile', 1);
    expect(verdict).toBe(true); // a decisive false here would deny a live trailing grant
    expect(reads[reads.length - 1]).toEqual([CASTER, '_Struct_Tail_Recharge_freeCastCount', CAMPAIGN]); // the trailing recharge is the deciding LAST read
    mem.set('_Level_1_Spell_freeCastCount', 'two');
    expect(cast('bonusActions', [miLevelRow(), tailRecharge()], 'Magic Missile', 1).verdict).toBe(true); // Number('two')=NaN, NaN>0 false -> CONTINUE
    mem.set('_Level_1_Spell_freeCastCount', 2);
    expect(cast('bonusActions', [miLevelRow(), tailRecharge()], 'Fireball', 3).verdict).toBe(true); // parsed 1 !== 3 -> continue; the trailing array-spell grants
    mem.set('_Level_1_Spell_freeCast', ['Fireball']); // a LIVE shared grant under the same feature name
    expect(cast('bonusActions', [miLevelRow()], 'Fireball', 3).verdict).toBe(false); // :143 hard continue: the declined level entry is inert — shared lane never consulted
  });

  it('parseFeatureSpellLevel reads spell[0] ONLY: an array-form level row decides at lv1 and is inert at lv3', () => {
    const arrayRow = diskEntry(magicInitiate, { spell: ['level 1'], usesMax: 2 });
    expect(cast('specialActions', [arrayRow], 'Magic Missile', 1).verdict).toBe(true);
    expect(cast('specialActions', [arrayRow], 'Fireball', 3).verdict).toBe(false);
  });
});

describe('L2/L3 perSpellTracking HALT vs CONTINUE, branch precedence and the entry-order law (bonus/special lanes)', () => {
  // perSpellTrackingDecision runs BEFORE the generic uses/recharge branch
  // (:149-:152 vs :154, 'so a multi-spell entry can never share one
  // feature-keyed counter') — observable only because the live feature counter
  // is never read for a tracker entry.
  const tracker = (spellList) => ({ type: 'free_spell', name: 'Struct Lane Tracker', spell: spellList, perSpellTracking: true, uses: 2, recharge: 'long_rest' });
  const sharedAllow = () => ({ type: 'free_spell', name: 'Struct Lane Shared', spell: ['Fireball'] });

  it('a spent tracker is a DECISIVE false that HALTS the whole scan at gate #10/#12: the feature counter stays dark (:149 precedes :154), the trailing entry and gates #11-#14 are never consulted', () => {
    mem.set('_Struct_Lane_Tracker_Fireball_freeCastCount', 0);
    const { verdict, reads, keys } = cast('bonusActions', [tracker(['Fireball']), sharedAllow()], 'Fireball', 3);
    expect(verdict).toBe(false); // DECISIVE false from checkFreeCastEntry halts the scan (:550)
    expect(reads[reads.length - 1]).toEqual([CASTER, '_Struct_Lane_Tracker_Fireball_freeCastCount', CAMPAIGN]); // the per-spell counter IS the deciding read
    expect(keys).not.toContain('_Struct_Lane_Tracker_freeCastCount'); // recharge arm never consulted despite live uses:2
    expect(keys).not.toContain('_Struct_Lane_Shared_freeCast'); // the loop broke BEFORE the trailing entry
    expect(getCombatSummary).not.toHaveBeenCalled(); // gates #13/#14 dark below a #10 halt
    const specialMirror = cast('specialActions', [tracker(['Fireball']), sharedAllow()], 'Fireball', 3);
    expect(specialMirror.verdict).toBe(false); // gate #12 mirror — same halt law
    expect(getCombatSummary).not.toHaveBeenCalled();
  });

  it('entry-order law: the SAME two entries reversed flip the verdict byte — the first decision breaks the loop and orphans the other entry', () => {
    mem.set('_Struct_Lane_Shared_freeCast', ['Fireball']);
    mem.set('_Struct_Lane_Tracker_Fireball_freeCastCount', 0);
    const allowFirst = cast('specialActions', [sharedAllow(), tracker(['Fireball'])], 'Fireball', 3);
    expect(allowFirst.verdict).toBe(true);
    expect(allowFirst.keys).not.toContain('_Struct_Lane_Tracker_Fireball_freeCastCount'); // spent tracker never reached after the allow-halt
    const denyFirst = cast('specialActions', [tracker(['Fireball']), sharedAllow()], 'Fireball', 3);
    expect(denyFirst.verdict).toBe(false);
    expect(denyFirst.keys).not.toContain('_Struct_Lane_Shared_freeCast'); // live shared grant orphaned by the earlier halt
  });

  it('a tracker off-list spell falls through the :92 name gate BEFORE any counter read; the scan moves on and the next entry still grants', () => {
    const tail = () => ({ type: 'free_spell', name: 'Struct Tail Recharge', spell: ['Magic Missile'], uses: 1, recharge: true });
    const { verdict, keys } = cast('bonusActions', [tracker(['Fireball']), tail()], 'Magic Missile', 1);
    expect(verdict).toBe(true); // the name gate returns undefined -> the scan continues -> the tail grants
    expect(keys).not.toContain('_Struct_Lane_Tracker_Magic_Missile_freeCastCount'); // :92 precedes the :93-:95 counter mint
    expect(keys).toContain('_Struct_Tail_Recharge_freeCastCount');
  });
});

describe('L4 FREE_CAST_CHECKS interleave — gate #9 WGB runs BEFORE the #10 bonusActions scan; gate #11 Majesty BEFORE #12 specialActions', () => {
  const spentTracker = (spell) => ({ type: 'free_spell', name: 'Struct Lane Tracker', spell: [spell], perSpellTracking: true, uses: 1, recharge: 'long_rest' });

  it('an armed WGB (#9) allows Spiritual Weapon above a SPENT #10 tracker; disarmed, that tracker HALTS the scan FALSE with gates #11-#14 dark', () => {
    mem.set('_Struct_Lane_Tracker_Spiritual_Weapon_freeCastCount', 0);
    mem.set('_War_Gods_Blessing_active', true);
    const armed = cast('bonusActions', [spentTracker('Spiritual Weapon')], 'Spiritual Weapon', 2);
    expect(armed.verdict).toBe(true); // interleave ORDER law only — the #9 latch decision is oracle-owned, cited
    expect(armed.reads[armed.reads.length - 1]).toEqual([CASTER, '_War_Gods_Blessing_active', CAMPAIGN]); // #9's latch probe is the deciding LAST read
    expect(armed.keys).not.toContain('_Struct_Lane_Tracker_Spiritual_Weapon_freeCastCount'); // #10 never ran

    mem.delete('_War_Gods_Blessing_active');
    const disarmed = cast('bonusActions', [spentTracker('Spiritual Weapon')], 'Spiritual Weapon', 2);
    expect(disarmed.verdict).toBe(false);
    expect(disarmed.reads[disarmed.reads.length - 1]).toEqual([CASTER, '_Struct_Lane_Tracker_Spiritual_Weapon_freeCastCount', CAMPAIGN]);
    expect(getCombatSummary).not.toHaveBeenCalled(); // #11-#14 dark below a #10 halt
  });

  it('Mantle of Majesty (#11) allows Command before the spent specialActions tracker (#12) can deny', () => {
    mem.set('activeBuffs', [{ name: mantle.name }]); // disk byte, case-exact
    mem.set('_Struct_Lane_Tracker_Command_freeCastCount', 0);
    const { verdict, keys } = cast('specialActions', [spentTracker('Command')], 'Command', 1);
    expect(verdict).toBe(true); // #11 fires BEFORE #12 — the buff decision is oracle-owned, the order is pinned here
    expect(keys).not.toContain('_Struct_Lane_Tracker_Command_freeCastCount');
  });
});

describe('L1 pooled NAME arm — decides at a fresh counter, CLA-312 escalation denies; the usesMax-absent FALSE arm leaves only the shared array live', () => {
  it('the name arm allows fresh, a spent counter CONTINUES into the shared-array lane, and an off-list name short-circuits the counter read', () => {
    const derived = diskEntry(contactPatron, { usesMax: 1 }); // documented byte: cla229 re-resolve of expression '1'
    const fresh = cast('specialActions', [derived], 'Contact Other Plane', 5);
    expect(fresh.verdict).toBe(true); // featureLevel null -> name arm :119, absent ?? 1 ALLOW
    expect(fresh.reads[fresh.reads.length - 1]).toEqual([CASTER, '_Contact_Patron_freeCastCount', CAMPAIGN]);

    mem.set('_Contact_Patron_freeCastCount', 0);
    const spent = cast('specialActions', [derived], 'Contact Other Plane', 5);
    expect(spent.verdict).toBe(false); // spent name arm -> :143 no (level null) -> :154 blocked at :103 (uses null) -> :156 absent -> default deny
    expect(spent.keys).toContain('_Contact_Patron_freeCastCount'); // the name match DID consult the counter (:119)

    mem.set('_Contact_Patron_freeCast', ['Contact Other Plane']);
    expect(cast('specialActions', [derived], 'Contact Other Plane', 5).verdict).toBe(true); // the spent counter CONTINUES into the shared-array lane (L5)
    const offList = cast('specialActions', [derived], 'Fireball', 3);
    expect(offList.verdict).toBe(false);
    expect(offList.keys).not.toContain('_Contact_Patron_freeCastCount'); // && short-circuit: a name miss never reads the counter
  });

  it('CLA-312 reaches the POOLED name arm: the verbatim Fey Reinforcements row authorizes Summon Fey at its lv4 base (counter read) and DENIES an escalated lv5 upcast with the counter NEVER read (:119 !pastBaseLevel)', () => {
    const fey = diskEntry(feyReinforcements); // verbatim: uses_expression '1' + usesMax 1 — the only disk row of this shape
    const list = { spellAbilities: { spells: [summonFey2024] } }; // base level resolvable from the caster's list (disk lv4)
    const base = cast('specialActions', [fey], 'Summon Fey', 4, list);
    expect(base.verdict).toBe(true); // control: the entry CAN authorize at base — the lv5 deny below is escalation, not a dead entry
    expect(base.reads[base.reads.length - 1]).toEqual([CASTER, '_Fey_Reinforcements_freeCastCount', CAMPAIGN]);
    const esc = cast('specialActions', [fey], 'Summon Fey', 5, list);
    expect(esc.verdict).toBe(false); // pastBaseLevel skips the name arm BEFORE the counter; recharge blocked by :103; shared absent -> deny
    expect(esc.keys).not.toContain('_Fey_Reinforcements_freeCastCount'); // the pooled branch is dark past the grant level
  });

  it('disk-verbatim usesMax-absent rows: the :138 conjunction runs its FALSE arm — the feature counter is NEVER read on any cast, and the recharge channel stays dark too; only the shared array can grant', () => {
    // Contact Patron: uses ABSENT — here the `uses == null` guard alone blocks recharge.
    const verbatim = diskEntry(contactPatron);
    const deny = cast('specialActions', [verbatim], 'Contact Other Plane', 5);
    expect(deny.verdict).toBe(false);
    expect(deny.keys).not.toContain('_Contact_Patron_freeCastCount'); // :138 conjunction false -> :119 counter dark
    expect(deny.keys).toContain('_Contact_Patron_freeCast'); // fell through to the :156 shared probe (absent -> undefined)
    mem.set('_Contact_Patron_freeCast', ['Contact Other Plane']);
    expect(cast('specialActions', [verbatim], 'Contact Other Plane', 5).verdict).toBe(true); // the shared array is the ONLY live channel for this shape

    // Detect Thoughts feat: uses LIVE (1) — the :103 uses_expression DISJUNCT is
    // load-bearing here (without it the recharge branch would grant off the uses
    // fallback). Runtime rows get usesMax stamped by the CLA-229 reresolve pass
    // (cited in the header) — this pins the disk-verbatim defensive shape.
    const dt = diskEntry(detectThoughtsFeat);
    const dtDeny = cast('specialActions', [dt], 'Detect Thoughts', 2);
    expect(dtDeny.verdict).toBe(false);
    expect(dtDeny.keys).not.toContain('_Detect_Thoughts_freeCastCount'); // :103 blocks the recharge channel before any counter read
    mem.set('_Detect_Thoughts_freeCast', ['Detect Thoughts']);
    expect(cast('specialActions', [dt], 'Detect Thoughts', 2).verdict).toBe(true); // shared array still the only live channel
  });
});

describe('L5 shared-array last resort + L6 type-filter ADMIT face + degenerate-sheet guards', () => {
  const wgbKey = `_${wgb.name.replace(/\s+/g, '_')}_freeCast`; // real-name key builder (:156 pattern)

  it('the shared array grants on exact spell bytes; REAL-null, non-array and off-name stores all fall through to default deny', () => {
    mem.set(wgbKey, ['Spiritual Weapon']);
    const allow = cast('bonusActions', [diskEntry(wgb)], 'Spiritual Weapon', 2);
    expect(allow.verdict).toBe(true);
    expect(allow.reads[allow.reads.length - 1]).toEqual([CASTER, wgbKey, CAMPAIGN]); // the :156-:158 probe is the deciding read
    mem.set(wgbKey, null); // REAL production null — LR re-arm byte
    expect(cast('bonusActions', [diskEntry(wgb)], 'Spiritual Weapon', 2).verdict).toBe(false); // `stored &&` falsy-guard arm
    mem.set(wgbKey, 'Spiritual Weapon'); // non-array truthy
    expect(cast('bonusActions', [diskEntry(wgb)], 'Spiritual Weapon', 2).verdict).toBe(false); // Array.isArray guard :158
    mem.set(wgbKey, ['Shield of Faith']); // array, off-name — includes() is exact-name
    expect(cast('bonusActions', [diskEntry(wgb)], 'Command', 1).verdict).toBe(false);
  });

  it('the type predicate ADMITS exactly the four FREE_CAST_ENTRY_TYPES (all disk-live per load census): each reaches the generic recharge grant with its counter as the deciding read (SKIP face: uncovered.typeFiltering, cited)', () => {
    for (const t of FREE_CAST_ENTRY_TYPES) {
      const { verdict, reads } = cast('specialActions', [{ type: t, name: `Struct ${t} Lane`, spell: 'Magic Missile', uses: 1, recharge: 'long_rest' }], 'Magic Missile', 1);
      expect(verdict, t).toBe(true); // TYPE-predicate admission pinned via the generic :154 grant — feature faces live in cla130/cla138/wildCompanion
      expect(reads[reads.length - 1]).toEqual([CASTER, `_Struct_${t}_Lane_freeCastCount`, CAMPAIGN]);
    }
  });

  it('a degenerate sheet with NO automation key denies without throwing — the scan gates\' ?. chain + || [] guards hold (empty-list deny: oracle; automation:{} shape: ritualOnly golden row — both cited)', () => {
    expect(() => isFreeCastAuthorized(CASTER, 'Fireball', 3, { name: CASTER }, CAMPAIGN)).not.toThrow();
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, { name: CASTER }, CAMPAIGN)).toBe(false);
  });
});