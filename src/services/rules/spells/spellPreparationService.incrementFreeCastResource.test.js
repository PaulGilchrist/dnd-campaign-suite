// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:54:55
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';

// ---------------------------------------------------------------------------
// incrementFreeCastResource — the cast-cancel RESTORE lane (rollback twin of
// decrementFreeCastResource). Production caller: rollbackSpellSlot
// (src/hooks/combat/useConfirmableFlow.js) for FREE_CAST_SPELLS names on a
// cancelled/skipped confirm. Purely event-driven (no clock).
//
// NULL-vs-NUMBER-vs-ABSENT CONTRACT: every read in this lane coalesces null
// and absent IDENTICALLY (`?? fallback` / `!= null`), so a rollback run
// against a latch the Long Rest batch (restRules-constants.js) already nulled
// is a no-op — it can never over-fill. Observable write bytes per lane:
//   counter latches  -> number only (count + 1, clamped < max)
//   NR               -> explicit null (+ used flag false)
//   Bewitching       -> explicit true re-arm (null/absent + feature owner only)
//   used-flag lanes  -> boolean false only, consumed latches only
//   favored enemy    -> SYMMETRIC CHANNEL: reads AND writes 'favoredEnemyUses',
//                       capped at the disk Ranger class_levels 'favored_enemy'
//                       column; at-cap/null/absent write NOTHING; a non-finite
//                       byte refuses LOUD (console.error, zero writes)
//
// CROSS-FILE DEDUP MAP (verified by grep of incrementFreeCastResource call
// sites — those pins are NOT duplicated here):
//   spellPreparationService.uncovered.incrementFreeCastResource.test.js ->
//     uses_expression shared branch: level-match +1, at-cap no-write,
//     featureLevel-mismatch continue, absent
//     coalesce-to-full, Paladin's Smite recharge-row first live rollback
//     — NOT the featureLevel-null spell-match +1: that positive face is
//     pinned HERE (the recharge-row table's fey 'Summon Fey' 0→1 twin; the
//     disk fey_reinforcements row carries no featureLevel); the uncovered
//     sibling's dedup header has always delegated it to this file
//   spellPreparationService.mysticArcanum.test.js -> arcanum rollback KEY
//     SELECT (lv7-vs-lv6, incl. the spent-0 -> 1 live-refund bytes) +
//     membership/case gate (zero writes AND zero reads)
//   spellPreparationService.shadowArts.test.js -> restorePerSpellFreeCastCounter
//     0->1 + fresh-null no-refund (phantasmal_creatures: same function/prefix)
//   spellPreparationService.shadowTouched.test.js -> FT-070 perSpellTracking
//     rollback (real disk row)
//   spellPreparationService.arity-unify.test.js -> STATIC lock: every
//     get/setRuntimeValue call site in the source file carries campaignName
//     (subsumes runtime read-arity pins here)
//
// MOCK CENSUS (exact-of-10 source imports; same mock shape as the uncovered
// sibling): MOCKED 5 (useRuntimeState, combatData, concentrationService,
// storage, logService) — useRuntimeState is the seam under test, the other 4
// are import-side-effect isolation only; REAL 5 collaborators (metamagicRules,
// castingTimeUtils, classFeatures, subraceSpellGrants, fiendishLegacyHandler —
// never mock the unit-under-test's collaborators; NONE is invoked on this
// lane's graph with these fixtures — the race-grant restore leg is the only
// one that could reach subraceSpellGrants/fiendishLegacyHandler, and every
// fixture here carries no race and empty specialActions). getRuntimeValue/
// setRuntimeValue are the only exports this lane reads/writes. Campaign
// lockdown: 'test-campaign'.
// ---------------------------------------------------------------------------

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn();
  return { setRuntimeValue, getRuntimeValue };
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

import { incrementFreeCastResource } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const PLAYER = 'TestWizard';
const CAMPAIGN = 'test-campaign';

// Runtime-state fake: `key in map` keeps explicit-null distinct from absent
// on the way IN (both reach the source's `??`/`!= null` arms as the same
// coalesce — the observable difference is only in the persisted write byte).
function seed(stored) {
  getRuntimeValue.mockImplementation((_player, key) => (key in stored ? stored[key] : undefined));
}

function makePlayerStats(overrides = {}) {
  return {
    name: PLAYER,
    class: { name: 'Wizard' },
    spellAbilities: {},
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    ...overrides,
  };
}

// Real-disk fixture loader: returns the FEATURE owning a matching automation
// row; the runtime entry idiom is { name: feature.name, ...automation }.
// Disk drift throws rather than fabricating bytes.
function diskFeature(file, autoPred) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let found = null;
  const walk = (o) => {
    if (found || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o.automation && autoPred(o.automation)) { found = o; return; }
    Object.values(o).forEach(walk);
  };
  walk(data);
  if (!found) throw new Error(`disk drift: no matching automation row in ${file}`);
  return { name: found.name, ...JSON.parse(JSON.stringify(found.automation)) };
}

const CLS2024 = 'public/data/2024/classes.json';
const FEATS2024 = 'public/data/2024/feats.json';
// Long Rest uses:1 row — recharge arm LIVE (uses numeric, no uses_expression)
const steedEntry = diskFeature(CLS2024,
  a => a.type === 'free_spell' && a.spell === 'Find Steed' && a.uses === 1 && a.recharge === 'long_rest');
// uses_expression:"1" + usesMax:1 — shared arm LIVE; cla138 LATCH rollback twin
const feyEntry = diskFeature(CLS2024,
  a => a.type === 'fey_reinforcements' && a.spell === 'Summon Fey' && a.usesMax === 1);
// uses:1 AND uses_expression:"1" — BOTH counter arms mutually blocked (dead twin)
const detectThoughtsEntry = diskFeature(FEATS2024,
  a => a.type === 'free_spell' && a.spell === 'Detect Thoughts' && a.uses === 1 && a.uses_expression === '1');
// short_or_long_rest row with uses ABSENT — every counter arm skipped
const warGodsEntry = diskFeature(CLS2024,
  a => a.type === 'free_spell' && a.recharge === 'short_or_long_rest'
    && Array.isArray(a.spell) && a.spell.includes('Shield of Faith'));

function statsWith(...entries) {
  return makePlayerStats({ automation: { actions: entries, bonusActions: [], specialActions: [], passives: [] } });
}

// Bewitching Magic runtime passive form (passiveCollector output): the 2024 disk
// feature's automation is an ARRAY [{type:'bewitching_magic', ...}] — the SAME
// store key '_Bewitching_Magic_freeCast' the consume/rollback ledgers gate on.
// Disk drift throws rather than fabricating bytes.
function bewitchingPassive() {
  const data = JSON.parse(readFileSync(CLS2024, 'utf8'));
  let automation = null;
  const walk = (o) => {
    if (automation || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o.name === 'Bewitching Magic') {
      automation = [].concat(o.automation || []).find(a => a && a.type === 'bewitching_magic') || null;
      return;
    }
    Object.values(o).forEach(walk);
  };
  walk(data);
  if (!automation) throw new Error('disk drift: 2024 Bewitching Magic automation row missing — #1512 rollback feature-gate depends on it');
  return { name: 'Bewitching Magic', ...JSON.parse(JSON.stringify(automation)) };
}

beforeEach(() => {
  vi.clearAllMocks();
  seed({});
});

describe('incrementFreeCastResource — restore lane (rollback twin of the deplete side)', () => {

  it('Mystic Arcanum ledger: caps at 1, coalesces explicit-null/absent LR batch to full, gates level 6..9', () => {
    const stats = makePlayerStats({ class: { name: 'Warlock', arcanums: ['Finger of Death', 'Power Word Kill'] } });
    // write face: the level-9 INCLUSIVE boundary — a spent latch restores to
    // exactly 1 (the spent-0 -> 1 live-refund bytes + membership/case gate are
    // pinned in mysticArcanum.test.js rollback key-select, zero-write+zero-read)
    vi.clearAllMocks(); seed({ mysticArcanumLevel9: 0 });
    incrementFreeCastResource(PLAYER, 'Power Word Kill', 9, stats, CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'mysticArcanumLevel9', 1, CAMPAIGN]]);
    // no-write rows: at-cap clamp, explicit null, absent, level gate both ends
    const inert = [
      ['Finger of Death', 7, { mysticArcanumLevel7: 1 }, 'at cap 1'],
      ['Finger of Death', 7, { mysticArcanumLevel7: null }, 'LR-batch explicit null -> ?? 1 -> full'],
      ['Finger of Death', 7, {}, 'absent -> ?? 1 -> full'],
      ['Finger of Death', 5, { mysticArcanumLevel5: 0 }, 'level below arcanum gate'],
      ['Finger of Death', 10, { mysticArcanumLevel10: 0 }, 'level above arcanum gate'],
    ];
    for (const [spell, lv, store] of inert) {
      vi.clearAllMocks(); seed(store);
      incrementFreeCastResource(PLAYER, spell, lv, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
  });

  // fix#341(b) FLIP: the restore lane reads AND writes the SAME 'favoredEnemyUses'
  // key (symmetric channel), capped at the disk grant — Ranger lv1 'Favored Enemy'
  // "cast it twice without expending a spell slot" + class_levels 'favored_enemy'
  // column loaded live (drift-throw). Pre-fix it read the LATCH and wrote a
  // DIFFERENT key UNCAPPED, minting uses the disk never granted.
  it('Favored Enemy restore fix#341(b): symmetric favoredEnemyUses channel capped at the disk column; latch untouched; null/absent skip; NaN refuses loud', () => {
    const ranger = JSON.parse(readFileSync(CLS2024, 'utf8')).find(c => c.name === 'Ranger');
    const lv1 = ranger.class_levels.find(cl => cl.level === 1);
    if (lv1.favored_enemy !== 2) throw new Error(`disk drift: 2024 Ranger lv1 favored_enemy changed (${lv1.favored_enemy}) — re-read classes.json`);
    const stats = makePlayerStats({ class: { name: 'Ranger', class_levels: ranger.class_levels }, level: 1 });
    // below-cap refunds +1, exact bytes; cap source is the disk column, not uses
    const writes = [
      [0, 1, 'spent-0 (consume stamp) refunds to exactly 1'],
      [1, 2, 'one below the disk cap refunds to exactly the cap'],
    ];
    for (const [stored, next] of writes) {
      vi.clearAllMocks(); seed({ favoredEnemyUses: stored });
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, stats, CAMPAIGN);
      expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'favoredEnemyUses', next, CAMPAIGN]]); // SAME key it read
      expect(getRuntimeValue.mock.calls.filter(c => c[1] === '_Favored_Enemy_freeCastCount')).toEqual([]); // latch dark: the adjust twin owns it
    }
    // at-cap and past-cap: zero writes — cancels can no longer mint uses the disk never granted
    for (const stored of [2, 5]) {
      vi.clearAllMocks(); seed({ favoredEnemyUses: stored });
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
    // null/absent (LR re-arm byte / never-consumed): restore-merge face — nothing to refund
    for (const skipped of [null, undefined]) {
      vi.clearAllMocks(); seed({ favoredEnemyUses: skipped });
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
    // corrupt byte: LOUD refusal, zero writes (no-fallbacks law)
    vi.clearAllMocks(); seed({ favoredEnemyUses: 'two' });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      const refused = errSpy.mock.calls.filter(c => String(c[0]).includes('Favored Enemy restore refused'));
      expect(refused.length).toBe(1); // exact-of-1, never silent
    } finally {
      errSpy.mockRestore();
    }
  });

  // gated.md item 8 twin (favored_enemy schema-aware gate): the restore cap read
  // was ruleset-BLIND (`?.favored_enemy || 0`). 2024 absence = corrupt row → loud
  // refusal + ZERO writes (the write-lane twin of the token engine's null refusal
  // + this lane's own NaN-ledger loud arm); 5e absence = rule-true → silent min-1
  // floor (KEEP-WITH-EVIDENCE — do NOT convert this face loud).
  it('Favored Enemy restore schema-aware gate: 2024 absent refuses loud + zero writes; 5e absent rides the silent min-1 floor', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // 2024 Ranger, favored_enemy ABSENT = CORRUPT row (the disk authors 2-6 on
      // EVERY row): loud refusal + ZERO writes — a refund against an unknown grant
      // fabricates uses the disk never granted.
      const corrupt2024 = makePlayerStats({ rules: '2024', class: { name: 'Ranger', class_levels: [{ level: 1 }] }, level: 1 });
      vi.clearAllMocks(); seed({ favoredEnemyUses: 0 });
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, corrupt2024, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      const refused = errSpy.mock.calls.filter(c => String(c[0]).includes('Favored Enemy restore refused'));
      expect(refused.length).toBe(1); // exact-of-1, never silent

      // 5e Ranger, favored_enemy ABSENT = RULE-TRUE (the 2014 feature grants no
      // use-count): the honest min-1 floor rides SILENTLY — spent-0 refunds to
      // exactly 1, zero console.error.
      const fivee = makePlayerStats({ rules: '5e', class: { name: 'Ranger', class_levels: [{ level: 1 }] }, level: 1 });
      vi.clearAllMocks(); seed({ favoredEnemyUses: 0 });
      incrementFreeCastResource(PLAYER, 'Hunter\'s Mark', 1, fivee, CAMPAIGN);
      expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'favoredEnemyUses', 1, CAMPAIGN]]);
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('Natural Recovery re-arm: exact two-write tuple (explicit null + boolean false); miss/null/empty store inert', () => {
    const stats = makePlayerStats();
    seed({ naturalRecoveryFreeCast: ['Fireball'] });
    incrementFreeCastResource(PLAYER, 'Fireball', 3, stats, CAMPAIGN);
    // consume writes [null, TRUE] — rollback is byte-distinguishable ONLY by `false`:
    expect(setRuntimeValue.mock.calls).toEqual([
      [PLAYER, 'naturalRecoveryFreeCast', null, CAMPAIGN],
      [PLAYER, 'naturalRecoveryFreeCastUsed', false, CAMPAIGN],
    ]);
    for (const store of [
      { naturalRecoveryFreeCast: ['Shield'] }, // spell miss
      { naturalRecoveryFreeCast: null },       // already spent/consumed-null
      { naturalRecoveryFreeCast: [] },         // empty selection
      {},                                      // absent
    ]) {
      vi.clearAllMocks(); seed(store);
      incrementFreeCastResource(PLAYER, 'Fireball', 3, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
  });

  it('Bewitching rollback #1512: cancelled free-cast RESTORES the armed latch — consumed-null/absent re-arms TRUE; intact arm never nulled; false/wrong-spell/featureless inert', () => {
    const bewitchStats = makePlayerStats({ automation: { actions: [], bonusActions: [], specialActions: [], passives: [bewitchingPassive()] } });
    // consumed-null (consume side already nulled) + cancel -> re-arm TRUE:
    seed({ '_Bewitching_Magic_freeCast': null });
    incrementFreeCastResource(PLAYER, 'Misty Step', 2, bewitchStats, CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, '_Bewitching_Magic_freeCast', true, CAMPAIGN]]);
    // absent-store parity (the REAL store answers null for missing keys; this
    // fake answers undefined — the loose `== null` gate must take both):
    vi.clearAllMocks(); seed({});
    incrementFreeCastResource(PLAYER, 'Misty Step', 2, bewitchStats, CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, '_Bewitching_Magic_freeCast', true, CAMPAIGN]]);
    // cancel-before-consume: the arm is still TRUE — rollback leaves it byte-intact
    // (pre-fix this row wrote explicit null, erasing the feature state entirely):
    vi.clearAllMocks(); seed({ '_Bewitching_Magic_freeCast': true });
    incrementFreeCastResource(PLAYER, 'Misty Step', 2, bewitchStats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // explicit false (sheet-disarmed byte, != null strict) stays disarmed — rollback never revives:
    vi.clearAllMocks(); seed({ '_Bewitching_Magic_freeCast': false });
    incrementFreeCastResource(PLAYER, 'Misty Step', 2, bewitchStats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // wrong-spell gate:
    vi.clearAllMocks(); seed({ '_Bewitching_Magic_freeCast': null });
    incrementFreeCastResource(PLAYER, 'Thunderous Smite', 2, bewitchStats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // featureless caster: rollback never fabricates an arm it cannot verify:
    vi.clearAllMocks(); seed({ '_Bewitching_Magic_freeCast': null });
    incrementFreeCastResource(PLAYER, 'Misty Step', 2, makePlayerStats(), CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('used-flag rollbacks: Signature Spells restore is LEVEL-FREE #1512 (pre-fix hardcoded spellLevel===3 left lv5/7/9 cancels spent) — restore-merge refunds CONSUMED latches only', () => {
    const stats = makePlayerStats();
    // consumed latch (consume side stamped true) at the paid lv3 — restored to false:
    seed({ 'SignatureSpells_selection': ['Teleportation Circle'], 'SignatureSpells_Teleportation_Circle_used': true });
    incrementFreeCastResource(PLAYER, 'Teleportation Circle', 3, stats, CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'SignatureSpells_Teleportation_Circle_used', false, CAMPAIGN]]);
    // lv5/7/9 cancels of a CONSUMED signature latch now restore (pre-fix bytes: zero writes):
    for (const lv of [5, 7, 9]) {
      vi.clearAllMocks();
      seed({ 'SignatureSpells_selection': ['Teleportation Circle'], 'SignatureSpells_Teleportation_Circle_used': true });
      incrementFreeCastResource(PLAYER, 'Teleportation Circle', lv, stats, CAMPAIGN);
      expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'SignatureSpells_Teleportation_Circle_used', false, CAMPAIGN]]);
    }
    // fresh latches (null = LR-batch re-arm byte / false / absent): zero writes —
    // the restore-merge guard refunds only what consume actually stamped:
    for (const fresh of [null, false, undefined]) {
      vi.clearAllMocks();
      seed({ 'SignatureSpells_selection': ['Teleportation Circle'], 'SignatureSpells_Teleportation_Circle_used': fresh });
      incrementFreeCastResource(PLAYER, 'Teleportation Circle', 3, stats, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
    // off-list spell never touches a consumed foreign latch:
    vi.clearAllMocks();
    seed({ 'SignatureSpells_selection': ['Teleportation Circle'], 'SignatureSpells_Counterspell_used': true });
    incrementFreeCastResource(PLAYER, 'Counterspell', 3, stats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('recharge-kind rollback table (REAL disk rows, drift-throw): live arms restore number+1 clamped, blocked/inert arm shapes write nothing', () => {
    // Faithful Steed (long_rest, uses:1): recharge arm LIVE — spent 0 restores
    // to exactly 1 (clamped at usesMax=entry.uses)...
    seed({ '_Faithful_Steed_freeCastCount': 0 });
    incrementFreeCastResource(PLAYER, 'Find Steed', 5, statsWith(steedEntry), CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, '_Faithful_Steed_freeCastCount', 1, CAMPAIGN]]);
    // ...and idempotent against the LR batch explicit null (?? uses=1 -> clamped):
    vi.clearAllMocks(); seed({ '_Faithful_Steed_freeCastCount': null });
    incrementFreeCastResource(PLAYER, 'Find Steed', 5, statsWith(steedEntry), CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // Fey Reinforcements (cla138, uses_expression:"1"+usesMax:1): shared arm LIVE —
    // the rollback twin of the cla138 consume side:
    vi.clearAllMocks(); seed({ '_Fey_Reinforcements_freeCastCount': 0 });
    incrementFreeCastResource(PLAYER, 'Summon Fey', 6, statsWith(feyEntry), CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, '_Fey_Reinforcements_freeCastCount', 1, CAMPAIGN]]);
    // Detect Thoughts feat: uses:1 AND uses_expression truthy AND no usesMax —
    // shared arm needs usesMax, recharge arm needs !uses_expression: BOTH blocked.
    // The LR batch latch is the sole re-arm authority; rollback cannot revive a
    // spent numeric latch here (dead-twin quantified):
    vi.clearAllMocks(); seed({ '_Detect_Thoughts_freeCastCount': 0 });
    incrementFreeCastResource(PLAYER, 'Detect Thoughts', 2, statsWith(detectThoughtsEntry), CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // War God's Blessing (short_or_long_rest, uses ABSENT): recharge string is
    // never value-matched; with uses absent every counter arm skips (buff-flag lane):
    vi.clearAllMocks(); seed({ "_War_Gods_Blessing_freeCastCount": 0 });
    incrementFreeCastResource(PLAYER, 'Shield of Faith', 1, statsWith(warGodsEntry), CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});