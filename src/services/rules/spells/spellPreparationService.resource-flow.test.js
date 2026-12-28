// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// RESOURCE-FLOW lane — the generic slot/SP payment ledger of spellPreparationService.prepareSpellCast.
// References are by FUNCTION NAME (line numbers drift — re-verified against source 2026-12-25).
// Residuals UNIQUE to this lane:
//   (1) consumeBaseSlot / consumeUpcastSlot payment ladder — stored-number
//       pays, stored-0 is HONORED (deny, zero writes), real-store-null falls back to the
//       spellAbilities max face, deny never writes; upcast pays the upcast key and never
//       downgrades to a live lower slot;
//   (2) falsy upcastLevel pays BASE (prepareSpellCast:
//       `isUpcast && upcastLevel ? upcastLevel : spell.level`);
//   (3) Psionic Sorcery SP ledger (applyPsionicSorceryPayment) — cost at EFFECTIVE level,
//       exact-of-1 write / no-double-charge (CLA-271), payment-before-log order, refusals
//       (zero SP, missing SP, opt-out, off-list, non-finite bucket) fall through to the
//       slot lane;
//   (4) free-vs-paid exclusivity — consumeSpellResource branch order, free outranks
//       SP (the !isFreeCast gate at the usePsionicPayment seam), refuted flags
//       (fix#341(a), resolveFreeCastPayment) pay normally and LOUD;
//   (5) SP-005 metaCtx envelope (prepareSpellCast tail) full-set both directions on every row.
//
// NOT owned here (siblings, verified 2026-12-12):
//   • campaign-arity contract (every store read/write carries campaignName) — OWNED by
//     spellPreparationService.arity-unify.test.js (static whole-file source lock, 2026-11-14).
//     This file's old runtime arity census was REMOVED as redundant+brittle; the payment
//     rows still assert arity-4-with-campaign write tuples byte-exactly.
//   • refuted-flag UPCAST pays the upcast key — owned by featFreeCastBaseLevel.test.js:186
//     (stronger: also pins the feat latch untouched).
//   • warlock ladder, WGB, Eyebite recast, quick-ritual, ritual-adept, Spell Mastery and
//     Signature upcast payment — named siblings (census in their headers); never exercised
//     here, zero fabricated writes toward them pinned by exact-of-N write censuses.
//
// Disk rows (readFileSync + drift-throw at load — fabrication-ban): the fixture spells ARE
// the real rows. 5e AND 2024 Fireball lv3 (the payment lane has NO ruleset branch — the
// file's only rules check, isWizardRitualAdeptSpell, is ritual-gated and dark for
// Fireball in both rulesets, so one twin row suffices for payment); 2024 Arms of Hadar lv1
// (2024-only — census-asserted ABSENT from 5e spells.json — and ON the Psionic list);
// 2024 Sorcerer majors[0] 'Aberrant Sorcery' feature 'Psionic Sorcery' lv6 automation
// {type:'psionic_sorcery', psionic_spells:[11 spells incl. Arms of Hadar, excl. Fireball
// discriminative]}; 2024 Sorcerer class_levels L1 row — the fixture caster face carries the
// REAL disk ladder row (level 1, authored sorcery_points 0) because the classRules2024
// getters' loud no-fabrication gate resolves the level-matching class_levels row, and a bare
// { name: 'Sorcerer' } class trips it (batch#473 regression). metamagicRules stays REAL —
// psionic verdicts are computed by the real isPsionicSpell/hasPsionicSorcery over the
// disk-derived list, never canned.
//
// Mock census (exact-of-5 mocked boundaries of the unit under test): useRuntimeState
// (mem-backed, real missing-byte NULL contract per getRuntimeValue in useRuntimeState.js), combatData,
// concentrationService, storage, logService(addEntry->Promise). The unit under test is
// NEVER mocked; all vi.mock targets are direct import paths. Campaign locked 'test-campaign'
// on every tuple. NO-CLOCK: zero timers; the only Date.now() is the opaque log timestamp.
// Purity: input spell + playerStats JSON-snapshot equality on every row.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Disk rows: REAL bytes, drift-throw at load ──
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));

const diskFB5e = spells5e.find(s => s.name === 'Fireball');
const diskFB24 = spells2024.find(s => s.name === 'Fireball');
const diskAoH24 = spells2024.find(s => s.name === 'Arms of Hadar');
if (!diskFB5e || !diskFB24 || !diskAoH24 || spells5e.some(s => s.name === 'Arms of Hadar')) {
  throw new Error('resource-flow-lane disk drift: Fireball missing from a ruleset, or Arms of Hadar appeared in 5e spells.json (2024-only here) — re-verify the fixture');
}
for (const [row, label, expectBytes] of [
  [diskFB5e, '5e Fireball', { level: 3, concentration: false, ritual: false, casting_time: '1 action', components: ['V', 'S', 'M'], school: 'Evocation' }],
  [diskFB24, '2024 Fireball', { level: 3, concentration: false, ritual: false, casting_time: 'Action', components: ['V', 'S', 'M'], school: 'Evocation' }],
  [diskAoH24, '2024 Arms of Hadar', { level: 1, concentration: false, ritual: false, casting_time: 'Action', components: ['V', 'S'], duration: 'Instantaneous', school: 'Conjuration' }],
]) {
  for (const [k, v] of Object.entries(expectBytes)) {
    if (JSON.stringify(row[k]) !== JSON.stringify(v)) {
      throw new Error(`resource-flow-lane disk drift: ${label}.${k} changed (${JSON.stringify(row[k])} !== ${JSON.stringify(v)}) — re-read the row and update this lane`);
    }
  }
}
const psionicFeature = classes2024.find(c => c.name === 'Sorcerer')
  ?.majors?.find(m => m.name === 'Aberrant Sorcery')
  ?.features?.find(f => f.name === 'Psionic Sorcery');
const PSIONIC_LIST = ['Arms of Hadar', 'Calm Emotions', 'Detect Thoughts', 'Dissonant Whispers', 'Mind Sliver',
  'Hunger of Hadar', 'Sending', "Evard's Black Tentacles", 'Summon Aberration', "Rary's Telepathic Bond", 'Telekinesis'];
if (!psionicFeature || psionicFeature.level !== 6
  || psionicFeature.automation?.type !== 'psionic_sorcery'
  || JSON.stringify(psionicFeature.automation.psionic_spells) !== JSON.stringify(PSIONIC_LIST)) {
  throw new Error('resource-flow-lane disk drift: 2024 Sorcerer Aberrant "Psionic Sorcery" lv6 automation row changed — re-read classes.json and update the passive + discriminance census');
}
// The fixture caster face is a 2024 Sorcerer, and the classRules2024 getters resolve the
// level-matching class_levels row and REFUSE to fabricate when it authors no value
// (getSorcererFeatures -> sorcery_points, no-fallback law B5-13) — a bare { name } class
// trips the loud gate and the errSpy(0) payment ledgers. L1 is the fixture's character
// level because PS-absent's deny (absent bucket -> Number(null ?? maxSP) must stay < 1 ->
// the slot pays) depends on the disk's authored L1 sorcery_points: 0; every level 2+
// authors 2+ and would resurrect the absent bucket into a payment.
const sorcererL1Row = classes2024.find(c => c.name === 'Sorcerer')
  ?.class_levels?.find(cl => cl.level === 1);
if (!sorcererL1Row || sorcererL1Row.sorcery_points !== 0) {
  throw new Error('resource-flow-lane disk drift: 2024 Sorcerer class_levels L1 row missing, or it no longer authors sorcery_points: 0 (PS-absent\'s deny depends on the absent-bucket fallback maxSP 0) — re-read classes.json and update the fixture');
}

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  // Campaign-agnostic per-character Maps — the REAL store shape (getRuntimeValue in
  // useRuntimeState.js): declared arity-2 and its missing byte is NULL, not undefined.
  // INTENTIONAL OMISSION: claimOncePerRoundLatch is deliberately NOT provided —
  // the LIST-backed free-cast lane must never claim, so the claim-skip is pinned
  // implicitly (a stray claim TypeErrors against this mock). If this mock is
  // ever "completed", add an explicit
  // expect(claimOncePerRoundLatch).not.toHaveBeenCalled() to the free-cast tests.
  const stores = new Map();
  const storeFor = (characterKey) => {
    if (!stores.has(characterKey)) stores.set(characterKey, new Map());
    return stores.get(characterKey);
  };
  const setRuntimeValue = vi.fn((characterKey, propertyName, value) => { storeFor(characterKey).set(propertyName, value); });
  const getRuntimeValue = vi.fn((characterKey, propertyName) => {
    const store = stores.get(characterKey);
    return store && store.has(propertyName) ? store.get(propertyName) : null;
  });
  const clearRuntimeState = vi.fn(() => stores.clear());
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState, __stores: stores };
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

import { prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, __stores as stores } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const WIZARD = 'Bryn';     // 5e wizard — generic slot payment face
const SORCERER = 'Elowen'; // 2024 Aberrant Mind — SP payment face

const seed = (name, pairs) => Object.entries(pairs).forEach(([k, v]) => {
  if (!stores.has(name)) stores.set(name, new Map());
  stores.get(name).set(k, v);
});

// spellAbilities carries ONLY the max face consumeBaseSlot / consumeUpcastSlot read.
// level/classLevels are OPTIONAL: the 2024 face passes the disk-faithful ladder (the
// classRules2024 getters gate on a level-matching class_levels row); the 5e Wizard face
// omits both, staying byte-identical (its lane never reaches getClassFeatures).
function casterStats(name, { rules, cls, ability, passives = [], max = {}, level, classLevels }) {
  return {
    name,
    rules,
    ...(level !== undefined && { level }),
    class: { name: cls, ...(classLevels && { class_levels: classLevels }) },
    abilities: [{ name: ability, bonus: 3 }],
    proficiency: 2,
    spellAbilities: { spellCastingAbility: ability, ...max },
    automation: { actions: [], bonusActions: [], specialActions: [], passives },
  };
}
const wizardMax = { spell_slots_level_3: 4 };
// Passive = the 'psionic_sorcery' builder in automationInfoBuilder/psionic.js coerces the disk feature above.
const psionicSorceryPassive = {
  type: 'psionic_sorcery',
  name: psionicFeature.name,
  psionicSpells: psionicFeature.automation.psionic_spells,
  hasAutomation: true,
};

function cast(spell, stats, options = {}) {
  return prepareSpellCast(spell, {}, {
    playerName: stats.name,
    playerStats: stats,
    campaignName: CAMPAIGN,
    isUpcast: false,
    freeCastAuthorized: false,
    ...options,
  });
}

let errSpy;
beforeEach(() => {
  vi.clearAllMocks();
  stores.clear();
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('prepareSpellCast — slot payment ledger (consumeBaseSlot/consumeUpcastSlot ladder)', () => {
  // pays = the exact [key, afterValue] the ledger must write once; null = zero writes (deny).
  it.each([
    { label: 'B-pay: stored 3 of max 4 pays 2 (exact arity-4 write, campaign-locked)', spell: diskFB5e, bank: { spell_slots_level_3: 3 }, opts: {}, pays: ['spell_slots_level_3', 2] },
    { label: 'B-zero: stored 0 is HONORED, not fallback-triggered (max 4 present -> deny, zero writes)', spell: diskFB5e, bank: { spell_slots_level_3: 0 }, opts: {}, pays: null },
    { label: 'B-null: real-store missing byte is null -> fallback to max face 4 pays 3', spell: diskFB5e, bank: {}, opts: {}, pays: ['spell_slots_level_3', 3] },
    { label: 'U-pay: upcast lv5 pays spell_slots_level_5 2->1, lv3 dark', spell: diskFB5e, bank: { spell_slots_level_5: 2 }, opts: { isUpcast: true, upcastLevel: 5 }, pays: ['spell_slots_level_5', 1] },
    { label: 'U-zero: lv5 stored 0 -> DENY, never downgrades to the live lv3 slot', spell: diskFB5e, bank: { spell_slots_level_5: 0, spell_slots_level_3: 3 }, opts: { isUpcast: true, upcastLevel: 5 }, pays: null },
    { label: 'U-null: lv5 absent -> fallback max lv5 2 pays 1', spell: diskFB5e, max: { spell_slots_level_5: 2 }, bank: {}, opts: { isUpcast: true, upcastLevel: 5 }, pays: ['spell_slots_level_5', 1] },
    { label: 'U-falsy: isUpcast WITHOUT upcastLevel (undefined) pays BASE lv3 — a falsy upcastLevel never reaches the slot key', spell: diskFB5e, bank: { spell_slots_level_3: 3, spell_slots_level_5: 2 }, opts: { isUpcast: true, upcastLevel: undefined }, pays: ['spell_slots_level_3', 2] },
  ])('$label', async ({ spell, bank, max = wizardMax, opts, pays }) => {
    const stats = casterStats(WIZARD, { rules: '5e', cls: 'Wizard', ability: 'Intelligence', max });
    seed(WIZARD, bank);
    const spellFrozen = JSON.stringify(spell);
    const statsFrozen = JSON.stringify(stats);

    const result = await cast(spell, stats, opts);

    expect(result.slotConsumed).toBe(pays !== null);
    expect(result.freeCastUsed).toBe(false);
    // SP-005 envelope (prepareSpellCast tail), full-set both directions, no fabricated keys.
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      slotConsumed: pays !== null,
      freeCastUsed: false,
    });
    // Write ledger: exact-of-N over ALL runtime writes, campaign-locked, arity-4.
    expect(setRuntimeValue.mock.calls).toEqual(pays === null ? [] : [[WIZARD, pays[0], pays[1], CAMPAIGN]]);
    // Purity: neither input spell nor stats ever mutated.
    expect(JSON.stringify(spell)).toBe(spellFrozen);
    expect(JSON.stringify(stats)).toBe(statsFrozen);
    // Fireball is concentration:false + non-warlock on disk: concentration/warlock faces dark.
    expect(getCombatSummary).toHaveBeenCalledTimes(0);
    expect(breakConcentration).toHaveBeenCalledTimes(0);
    expect(addConcentration).toHaveBeenCalledTimes(0);
    expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(0);
    expect(addEntry).toHaveBeenCalledTimes(0);
    expect(errSpy).toHaveBeenCalledTimes(0); // legitimate casts never emit refutation noise
  });
});

describe('prepareSpellCast — free-path slot integrity (fix#341(a) intersection)', () => {
  // ON-LIST + flagged-free -> free legitimately. The Mantle of Majesty buff lane
  // (FREE_CAST_CHECKS activeBuffFreeCast) grants Command slotless and this lane's consume
  // side has NO write against it (no counter exists — the buff itself is the resource) —
  // so the backed free cast is write-silent, with the authorization PROVEN by the list
  // instead of asserted by the param.
  it('LIST-backed free cast (Mantle of Majesty -> Command): zero writes, zero slot reads, no log — the free branch is reached by the intersection, not the param', async () => {
    const diskCommand = spells5e.find(s => s.name === 'Command');
    if (!diskCommand) throw new Error('resource-flow-lane disk drift: Command missing from 5e spells.json');
    const stats = casterStats(WIZARD, { rules: '5e', cls: 'Wizard', ability: 'Intelligence', max: wizardMax });
    seed(WIZARD, { spell_slots_level_1: 2, activeBuffs: [{ name: 'Mantle of Majesty' }] });
    const spellFrozen = JSON.stringify(diskCommand);

    const result = await cast(diskCommand, stats, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      slotConsumed: false,
      freeCastUsed: true,
    });
    // consumeFreeCast found no counter row (empty actions, favored ENEMY LEDGER absent
    // -> fix#341(b) read) -> the whole lane is write-silent.
    expect(setRuntimeValue.mock.calls).toEqual([]);
    // The base-slot read NEVER happens — consumeBaseSlot is unreachable behind the free branch.
    expect(getRuntimeValue.mock.calls.filter(c => /^spell_slots_level_/.test(String(c[1])))).toEqual([]);
    expect(addEntry).toHaveBeenCalledTimes(0);
    expect(JSON.stringify(diskCommand)).toBe(spellFrozen);
    expect(errSpy).toHaveBeenCalledTimes(0); // list-backed: NO refutation noise
  });

  // OFF-LIST + flagged-free -> LOUD + consumes normally (fail-safe toward payment).
  it('OFF-list flagged-free is REFUTED LOUD and pays its slot (fix#341(a) falsifiability arm — pre-fix this sailed freeCastUsed:true consuming nothing)', async () => {
    const stats = casterStats(WIZARD, { rules: '5e', cls: 'Wizard', ability: 'Intelligence', max: wizardMax });
    seed(WIZARD, { spell_slots_level_3: 3 });

    const result = await cast(diskFB5e, stats, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      slotConsumed: true,
      freeCastUsed: false,
    });
    // Normal consumption LANDS: lv3 3->2 — nothing sails free.
    expect(setRuntimeValue.mock.calls).toEqual([[WIZARD, 'spell_slots_level_3', 2, CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(0);
    const refuted = errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'));
    expect(refuted.length).toBe(1); // exact-of-1, never silent
    expect(refuted[0][1]).toEqual({ playerName: WIZARD, spellName: 'Fireball', spellLevel: 3 });
  });
});

describe('prepareSpellCast — Psionic Sorcery SP payment (REAL metamagicRules verdicts, CLA-271)', () => {
  it.each([
    { label: 'PS-pay: lv1 pays 1 SP of 5, exact-of-1 write, slot banked but untouched', sp: 5, opts: { usePsionicPayment: true }, level: 1, after: 4 },
    { label: 'PS-upcast: lv1 cast at lv3 costs 3 (effective level, not spell.level)', sp: 5, opts: { usePsionicPayment: true, isUpcast: true, upcastLevel: 3 }, level: 3, after: 2 },
  ])('$label', async ({ sp, opts, level, after }) => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2, spell_slots_level_3: 4 } });
    seed(SORCERER, { sorceryPoints: sp, spell_slots_level_1: 2, spell_slots_level_3: 4 });
    const spellFrozen = JSON.stringify(diskAoH24);

    const result = await cast(diskAoH24, stats, opts);

    expect(result.slotConsumed).toBe(false);
    expect(result.freeCastUsed).toBe(false);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      psionicSorcery: 'sorceryPoints',
      psionicCost: level,
      _psionicUsed: true,
      slotConsumed: false,
      freeCastUsed: false,
    });
    // CLA-271 (git c4b9e8a17): exactly ONE write — the SP. The slot branch (the
    // !result.metaCtx._psionicUsed gate in consumeSpellResource) must stay shut.
    expect(setRuntimeValue.mock.calls).toEqual([[SORCERER, 'sorceryPoints', after, CAMPAIGN]]);
    // Payment-before-log ledger (applyPsionicSorceryPayment): a failed log can never hide a spent SP.
    expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
    // Log: full entry, byte-exact note, timestamp opaque (never a pinned clock value).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'psionic_sorcery',
      characterName: SORCERER,
      spellName: 'Arms of Hadar',
      spellLevel: level,
      sorceryPointsSpent: level,
      componentsWaived: ['V', 'S'],
      note: 'Cast without Verbal or Somatic components. No Material components unless consumed or have cost.',
      timestamp: expect.any(Number),
    });
    expect(JSON.stringify(diskAoH24)).toBe(spellFrozen);
    expect(errSpy).toHaveBeenCalledTimes(0);
  });

  it('PS-exact-cost: SP == cost is SUFFICIENT (strict <), pays to byte 0; the sequel cast reads the 0 and pays its slot', async () => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2 } });
    seed(SORCERER, { sorceryPoints: 1, spell_slots_level_1: 2 });

    const paid = await cast(diskAoH24, stats, { usePsionicPayment: true });
    expect(paid.slotConsumed).toBe(false);
    // Zero is a real stored byte, written verbatim (applyPsionicSorceryPayment).
    expect(setRuntimeValue.mock.calls).toEqual([[SORCERER, 'sorceryPoints', 0, CAMPAIGN]]);

    // Seam: the sequel reads the store-written 0 (no fallback resurrection) -> SP refuses, slot pays.
    const sequel = await cast(diskAoH24, stats, { usePsionicPayment: true });
    expect(sequel.slotConsumed).toBe(true);
    expect(sequel.metaCtx._psionicUsed).toBeUndefined();
    expect(setRuntimeValue.mock.calls).toEqual([
      [SORCERER, 'sorceryPoints', 0, CAMPAIGN],
      [SORCERER, 'spell_slots_level_1', 1, CAMPAIGN],
    ]);
    expect(errSpy).toHaveBeenCalledTimes(0);
  });
});

describe('prepareSpellCast — Psionic payment refusals fall through to the slot lane', () => {
  it.each([
    { label: 'PS-insufficient-zero: stored 0 SP < cost 1 -> no SP write, slot pays 2->1', spSeed: { sorceryPoints: 0 }, opts: { usePsionicPayment: true }, readNever: false, pay: ['spell_slots_level_1', 2, 1] },
    { label: 'PS-absent: real-store null ?? 0 -> deny, slot pays (no resurrection of missing SP)', spSeed: {}, opts: { usePsionicPayment: true }, readNever: false, pay: ['spell_slots_level_1', 2, 1] },
    { label: 'PS-optout: fresh 5 SP but no usePsionicPayment flag -> sorceryPoints never READ (the prepareSpellCast usePsionicPayment && gate)', spSeed: { sorceryPoints: 5 }, opts: {}, readNever: true, pay: ['spell_slots_level_1', 2, 1] },
    { label: 'PS-offlist: Fireball is NOT on the disk psionic list — REAL predicate denies, SP never READ', spell: diskFB24, spSeed: { sorceryPoints: 5 }, opts: { usePsionicPayment: true }, readNever: true, pay: ['spell_slots_level_3', 4, 3] },
  ])('$label', async ({ spell = diskAoH24, spSeed, opts, readNever, pay }) => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2, spell_slots_level_3: 4 } });
    seed(SORCERER, { ...spSeed, [pay[0]]: pay[1] });

    const result = await cast(spell, stats, opts);

    expect(result.slotConsumed).toBe(true);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      slotConsumed: true,
      freeCastUsed: false,
    });
    // Full write ledger: the slot only — SP never written; no psionic_sorcery log.
    expect(setRuntimeValue.mock.calls).toEqual([[SORCERER, pay[0], pay[2], CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(0);
    if (readNever) {
      expect(getRuntimeValue.mock.calls.filter(c => c[1] === 'sorceryPoints')).toEqual([]);
    }
    expect(errSpy).toHaveBeenCalledTimes(0);
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): a corrupt sorceryPoints bucket
  // coerces through Number(), and `NaN < effectiveSpellLevel` is FALSE —
  // pre-fix a corrupt bucket sailed the payment gate and the spend wrote
  // NaN−level into sorceryPoints. The guard is FINITENESS, not typeof/isNaN
  // (both would wave Infinity through). It refuses the payment loudly (the
  // caster pays the slot instead — this lane's own fall-through shape): loud
  // console.error, ZERO SP writes, no psionic_sorcery log. Two rows = the
  // guard's full behavioral partition: NaN-class corruption ('abc' ->
  // Number() -> NaN, identical to a stored NaN or object) and the
  // non-finite-number class (Infinity — the falsifier for isNaN/typeof-only guards).
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('refuses the PS payment with zero SP writes when sorceryPoints is %s — a corrupt bucket would sail past `< cost` into the spend', async (_label, sp) => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2 } });
    seed(SORCERER, { sorceryPoints: sp, spell_slots_level_1: 2 });

    const result = await cast(diskAoH24, stats, { usePsionicPayment: true });

    // The payment refusal falls through to the slot lane — the ONLY write.
    expect(result.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[SORCERER, 'spell_slots_level_1', 1, CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(0);
    expect(errSpy).toHaveBeenCalledWith(
      '[spellPreparationService] Refusing Psionic Sorcery payment — stored sorceryPoints is not a finite number:',
      SORCERER,
    );
  });

  it('PS + LIST-backed free (NR selection): free outranks SP — sorceryPoints never READ, slot never READ; the NR consume writes land (null + used true) and the grant logs its own row', async () => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2 } });
    seed(SORCERER, { sorceryPoints: 5, spell_slots_level_1: 2, naturalRecoveryFreeCast: ['Arms of Hadar'] });

    const result = await cast(diskAoH24, stats, { usePsionicPayment: true, freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    // FREE_CAST_CHECKS runtimeSelectionFreeCast grants via the NR list —
    // the intersection is TRUE, no refutation noise, and the !isFreeCast gate at
    // the usePsionicPayment seam keeps SP wholly dark.
    expect(setRuntimeValue.mock.calls).toEqual([
      [SORCERER, 'naturalRecoveryFreeCast', null, CAMPAIGN],
      [SORCERER, 'naturalRecoveryFreeCastUsed', true, CAMPAIGN],
    ]);
    expect(getRuntimeValue.mock.calls.filter(c => c[1] === 'sorceryPoints')).toEqual([]);
    expect(getRuntimeValue.mock.calls.filter(c => /^spell_slots_level_/.test(String(c[1])))).toEqual([]);
    // every-automation-must-log: the NR grant nulls log their own ability_use row
    // (disk name 'Natural Recovery', 2024 Druid major lv6 — note bytes verbatim);
    // the stamp writes PRECEDE the log (#73 ledger-order idiom).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: SORCERER,
      abilityName: 'Natural Recovery',
      spellName: diskAoH24.name,
      note: `Natural Recovery free cast of ${diskAoH24.name} — no spell slot consumed. You can cast one level 1+ prepared spell from Circle Spells without expending a spell slot, once per Long Rest.`,
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
    expect(errSpy).toHaveBeenCalledTimes(0);
  });

  it('PS + OFF-list flagged-free: flag REFUTED LOUD — SP payment then takes its normal precedence (fix#341(a): the param alone no longer outranks anything)', async () => {
    const stats = casterStats(SORCERER, { rules: '2024', cls: 'Sorcerer', ability: 'Charisma', passives: [psionicSorceryPassive], level: sorcererL1Row.level, classLevels: [sorcererL1Row], max: { spell_slots_level_1: 2 } });
    seed(SORCERER, { sorceryPoints: 5, spell_slots_level_1: 2 });

    const result = await cast(diskAoH24, stats, { usePsionicPayment: true, freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(false); // SP paid it — no slot consumed
    // The unbacked flag is refuted at the intersection seam, then the psionic lane
    // runs with its RAW cost (lv1 = 1 SP, 5->4). Slot stays untouched.
    expect(setRuntimeValue.mock.calls).toEqual([[SORCERER, 'sorceryPoints', 4, CAMPAIGN]]);
    expect(result.metaCtx._psionicUsed).toBe(true);
    const refuted = errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'));
    expect(refuted.length).toBe(1);
    expect(addEntry).toHaveBeenCalledTimes(1); // the psionic payment log — its own row, not a free-cast one
  });
});
