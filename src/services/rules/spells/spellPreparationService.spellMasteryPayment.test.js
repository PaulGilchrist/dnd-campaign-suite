// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// SPELL MASTERY PAYMENT lane — CLA-323 (2024 Wizard lv18 'Spell Mastery'): which EFFECTIVE cast
// levels ride free (chosen name+level EXACT, UNLIMITED, no stamp) and which PAY (every higher
// level, cast-level slot key).
//
// OTHER LANES, owned elsewhere (not re-grown here): authorization-oracle internals + case trails
// on sibling branches (isFreeCastAuthorized.test.js gate #3 — Savant; the Mastery twins are OURS),
// generic upcast/base slot ladder + banked-0 deny + entitlement survival
// (resource-flow.test.js, signatureUpcastPayment.test.js — its lv5 banked-0 row pins the :1040
// `<=0` deny and the zero-write census for the identical consumeUpcastSlot path), Signature lv3
// latch (signatureUpcastPayment.test.js), campaign arity contract (arity-unify.test.js static
// source lock — the runtime arity census was removed here as redundant+brittle, resource-flow
// precedent).
//
// DISK LAW (read at load, drift-throw): public/data/2024/classes.json Wizard .class_levels[level
// 18] 'Spell Mastery' (automation.type 'spell_mastery'): "Choose a level 1 and a level 2 spell in
// your spellbook that have a casting time of an action. You always have those spells prepared,
// and you can cast them at their lowest level without expending a spell slot. To cast either
// spell at a higher level, you must expend a spell slot." FREE set = chosen name + lowest level,
// UNLIMITED (law carries NO once-per-day latch — the signature contrast — and NO cantrip clause);
// PAID set = every effective level above base. Selection store SpellMastery_level1/2 holds chosen
// spell-NAME strings (producer spellMasteryHandler.js:124-125 writes, :101-102 clears to REAL
// null; the store answers REAL absent->null). Fixtures: REAL 2024 spells.json rows meeting the
// law's action clause (Thunderwave lv1 'Action', Shatter lv2 'Action'); lv18 slot bank 4/3/3/… is
// disk spellcasting bytes.
//
// LIVE SEAMS (spellPreparationService.js, verified on disk 2026-12-12):
//   gate — masteryOrSavantFreeCast :327-331 (name === selection && level EXACT, both arms; NO
//     latch read/write — unlimited by construction); consumed via FREE_CAST_CHECKS :505.
//   pay — consumeUpcastSlot :1035-1043 (cast-level key :1036, banked-0 deny :1040) reached from
//     consumeSpellResource :1159 (isUpcast && !isFreeCast && effectiveSpellLevel !== spell.level);
//     caller-flag intersection resolveFreeCastPayment :571-577 (a lying flag pays normally — the
//     mechanism itself is resource-flow's, ceded).
//   stamps — modifiedSpell ternary :1344-1346 (level/baseLevel); metaCtx payment truth :1363-1364
//     (SP-005 carries the refusal truth).
//
// PAYMENT LEDGER MATRIX (live mem store — consume reads what it wrote; campaign 'test-campaign'):
//   gate: lv1 name@1 / lv2 name@2 allow | upcasts (lv1@2, lv1@3, lv2@3), cross (lv2@1),
//     non-chosen (Missile@1), case-folded, REAL-null selection all deny
//   free base casts  | ZERO setRuntimeValue writes TOTAL — no stamp, no counter (UNLIMITED; the
//     signature lane stamps SignatureSpells_<Spell>_used once-per-rest — we must NOT) | ladder
//     NEVER read | zero log rows
//   lv1 spell upcast->2 | writes exactly [spell_slots_level_2, bank-1] (level_1 bank untouched)
//   lv2 spell upcast->3 | writes exactly [spell_slots_level_3, bank-1]; selection never burned
//
// KILL MATRIX (mutant -> killing row; line refs current 2026-12-12):
//   :330 drop name check       | 'Magic Missile'@1 allow-arm flips true -> gate row fails
//   :330 drop `=== 1`          | 'Thunderwave'@2 gate flips -> gate + pay ledger fail
//   :331 drop name check       | 'Thunderwave'@2 rides :331 true -> gate + pay census fail
//   :331 drop `=== 2`          | 'Shatter'@1 flips -> gate row fails
//   :330/:331 case-fold        | 'thunderwave'@1 deny flips -> gate row fails
//   stamp added on free cast   | free row's exact-of-0 write ledger fails
//   :1159 drop `!isFreeCast`   | free base casts pay the bank -> zero-read census fails
//   :1036 key spell.level      | pay rows' exact-of-2 tuples fail
//   :1344 ternary drop         | modifiedSpell level/baseLevel bytes fail both pay rows
//   :1363-1364 envelope drop   | metaCtx toStrictEqual fails on the free + pay rows
//
// MOCK CENSUS: 5 mocked module boundaries — useRuntimeState (LIVE mem store: consume reads what
// it wrote; missing key answers null, REAL useRuntimeState getRuntimeValue), combatData(null),
// concentrationService(trio), storage, logService (resolved-Promise addEntry so the zero-log
// contract is observable). REAL: metamagicRules (isPsionicSpell/hasPsionicSorcery compute over
// the disk-derived fixture, passives [] honored) and castingTimeUtils (never reached on these
// rows). Unit-under-test never mocked. NO-CLOCK: zero timers; the disk row carries zero
// 'recharge' bytes (asserted at load — unlimited needs no re-arm).
//
// Campaign locked 'test-campaign' lockdown.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cloneDeep } from 'lodash';

// ── Disk rows: REAL bytes, drift-throw at load ──
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));

const wizard24 = classes2024.find(c => c.name === 'Wizard');
const masteryLv18 = wizard24.class_levels.find(l => l.level === 18);
const masteryFeature = masteryLv18.features.find(f => f.name === 'Spell Mastery');
if (!masteryFeature || masteryFeature.automation?.type !== 'spell_mastery') {
  throw new Error('disk drift: 2024 Wizard lv18 Spell Mastery row missing');
}
if (wizard24.class_levels.filter(l => (l.features || []).some(f => f.name === 'Spell Mastery')).length !== 1) {
  throw new Error('disk drift: more than one 2024 Wizard Spell Mastery row — re-scan dead twins');
}
if (JSON.stringify(masteryFeature).includes('recharge')) {
  throw new Error('disk drift: recharge byte appeared on Spell Mastery — UNLIMITED law changed');
}
for (const clause of [
  'Choose a level 1 and a level 2 spell in your spellbook that have a casting time of an action',
  'cast them at their lowest level without expending a spell slot',
  'To cast either spell at a higher level, you must expend a spell slot',
]) {
  if (!masteryFeature.description.includes(clause)) {
    throw new Error(`CLA-323 disk law drifted: missing '${clause}'`);
  }
}
const lv18Bank = cloneDeep(
  Object.fromEntries(Object.entries(masteryLv18.spellcasting).filter(([k]) => /^spell_slots_level_\d+$/.test(k))));
if (lv18Bank.spell_slots_level_1 !== 4 || lv18Bank.spell_slots_level_2 !== 3 || lv18Bank.spell_slots_level_3 !== 3) {
  throw new Error('disk drift: lv18 spellcasting bank changed');
}
const diskThunderwave = spells2024.find(s => s.name === 'Thunderwave');
const diskShatter = spells2024.find(s => s.name === 'Shatter');
if (!diskThunderwave || diskThunderwave.level !== 1 || diskThunderwave.casting_time !== 'Action') {
  throw new Error('disk drift: Thunderwave lv1 action bytes changed');
}
if (!diskShatter || diskShatter.level !== 2 || diskShatter.casting_time !== 'Action') {
  throw new Error('disk drift: Shatter lv2 action bytes changed');
}

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => null);
  const clearRuntimeState = vi.fn();
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState };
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

import { prepareSpellCast, isFreeCastAuthorized } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const CASTER = 'DivinationWizard';
const CAMPAIGN = 'test-campaign';
const LADDER = /^spell_slots_level_\d+$/;

function makeStats() {
  return {
    name: CASTER,
    level: 18,
    rules: '2024',
    class: { name: wizard24.name },
    spellAbilities: { spellCastingAbility: 'Intelligence', ...cloneDeep(lv18Bank) },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

// Live mem store (store-faithful): consume reads exactly what it wrote; a missing key answers
// REAL null. Selection seed mirrors the producer bytes spellMasteryHandler.js:124-125 (chosen
// spell-NAME strings); the handler clear byte (:101-102) is REAL null.
function liveRuntime(initial = {}) {
  const store = {
    SpellMastery_level1: diskThunderwave.name,
    SpellMastery_level2: diskShatter.name,
    ...cloneDeep(lv18Bank),
    ...initial,
  };
  getRuntimeValue.mockImplementation((_name, key) => (key in store ? store[key] : null));
  setRuntimeValue.mockImplementation((_name, key, value) => { store[key] = value; });
  return store;
}

// Caller-faithful effective-level gate (gateLevel = cast level, useCustomHandlers.js:19-20).
const gate = (spellName, effectiveLevel) =>
  isFreeCastAuthorized(CASTER, spellName, effectiveLevel, makeStats(), CAMPAIGN);

const payReads = () => getRuntimeValue.mock.calls.filter(c => LADDER.test(String(c[1])));

describe('CLA-323 — Spell Mastery (Wizard lv18) payment: free at lowest level UNLIMITED, paid above', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
  });

  it('gate twins name+level exact: allows chosen lv1@1 and lv2@2; does NOT authorize upcasts (lv1->lv2, lv2->lv3); cross-name, non-chosen, case-folded and REAL-null selections deny', () => {
    liveRuntime();
    expect(gate('Thunderwave', 1)).toBe(true);   // :330 exact name+level allow arm
    expect(gate('Shatter', 2)).toBe(true);       // :331 exact name+level allow arm
    expect(gate('Thunderwave', 2)).toBe(false);  // CLA-323 verbatim: does NOT authorize the lv1 mastery spell upcast to lv2
    expect(gate('Thunderwave', 3)).toBe(false);  // higher still denies (level arm is exact)
    expect(gate('Shatter', 3)).toBe(false);      // lv2 mastery spell upcast to lv3 denies
    expect(gate('Shatter', 1)).toBe(false);      // cross arm: lv2 name at lv1 kills the name-drop AND level-drop twins
    expect(gate('Magic Missile', 1)).toBe(false); // non-chosen spell at a mastery level: the name gate is decisive
    expect(gate('thunderwave', 1)).toBe(false);  // case-exact: the mastery arm does not case-fold
    liveRuntime({ SpellMastery_level1: null, SpellMastery_level2: null }); // handler clear byte :101-102
    expect(gate('Thunderwave', 1)).toBe(false);  // REAL-null selection denies — both arms
    expect(gate('Shatter', 2)).toBe(false);
  });

  it('base casts are FREE and UNLIMITED on one live store: three casts write NOTHING total — no stamp, no counter, ladder never consulted', async () => {
    const stats = makeStats();
    liveRuntime();
    const spell = { ...diskThunderwave };
    const spellSh = { ...diskShatter };
    const metaCtxIn = {};

    const opts = (spellName, effectiveLevel) => ({
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: gate(spellName, effectiveLevel), // LIVE gate re-reads the store each cast
    });

    const r1 = await prepareSpellCast(spell, metaCtxIn, opts('Thunderwave', 1));
    const r2 = await prepareSpellCast(spell, {}, opts('Thunderwave', 1)); // same spell again — still free
    const r3 = await prepareSpellCast(spellSh, {}, opts('Shatter', 2));

    for (const r of [r1, r2, r3]) {
      expect(r.freeCastUsed).toBe(true);
      expect(r.slotConsumed).toBe(false);
    }
    // UNLIMITED ledger: free casts write NOTHING — no stamp, no counter (the signature lane's
    // once-per-rest latch contrast). Exact-of-0 across all three casts, no mid-test mock clear;
    // the store is untouched by construction (the mock write is the only store mutator).
    expect(setRuntimeValue).toHaveBeenCalledTimes(0);
    // stronger form: the payment ladder is NEVER READ on a free cast — "without expending a
    // spell slot" means the bank is never even consulted.
    expect(payReads()).toEqual([]);
    expect(addEntry).toHaveBeenCalledTimes(0); // no log row, no clock
    // purity + fresh copy + envelope every direction
    expect(r1.modifiedSpell).not.toBe(spell);
    expect('baseLevel' in r1.modifiedSpell).toBe(false); // base cast: no level-change stamp
    expect(spell.level).toBe(1);
    expect(spellSh.level).toBe(2);
    expect(metaCtxIn).toStrictEqual({});
    expect(r3.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: false, freeCastUsed: true });
  });

  it('upcast-pays pair (CLA-323 verbatim): lv1 mastery spell upcast to lv2 expends spell_slots_level_2 only, lv2 mastery spell upcast to lv3 expends spell_slots_level_3 only', async () => {
    const stats = makeStats();
    const store = liveRuntime();
    const bankLv2 = lv18Bank.spell_slots_level_2;
    const bankLv3 = lv18Bank.spell_slots_level_3;

    const auth1 = gate('Thunderwave', 2);
    expect(auth1).toBe(false); // gate byte: the upcast is NOT free — it pays
    const r1 = await prepareSpellCast({ ...diskThunderwave }, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: true, upcastLevel: 2, freeCastAuthorized: auth1,
    });

    const auth2 = gate('Shatter', 3);
    expect(auth2).toBe(false);
    const r2 = await prepareSpellCast({ ...diskShatter }, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: true, upcastLevel: 3, freeCastAuthorized: auth2,
    });

    // full write ledger exact-of-2: each upcast pays its CAST-level key once, in sequence;
    // spell_slots_level_1 (the free lane's bank) is never in the ledger — the "only".
    expect(setRuntimeValue.mock.calls).toStrictEqual([
      [CASTER, 'spell_slots_level_2', bankLv2 - 1, CAMPAIGN],
      [CASTER, 'spell_slots_level_3', bankLv3 - 1, CAMPAIGN],
    ]);
    expect(store.spell_slots_level_2).toBe(bankLv2 - 1); // consume reads what it wrote
    expect(store.spell_slots_level_3).toBe(bankLv3 - 1);
    expect(store.SpellMastery_level1).toBe('Thunderwave'); // payment never burns the selection
    expect(r1.slotConsumed).toBe(true);
    expect(r1.freeCastUsed).toBe(false);
    expect(r1.modifiedSpell.level).toBe(2);
    expect(r1.modifiedSpell.baseLevel).toBe(1);
    expect(r2.slotConsumed).toBe(true);
    expect(r2.freeCastUsed).toBe(false);
    expect(r2.modifiedSpell.level).toBe(3);
    expect(r2.modifiedSpell.baseLevel).toBe(2);
    expect(r1.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: true, freeCastUsed: false });
  });
});
