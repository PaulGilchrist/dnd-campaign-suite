// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ---------------------------------------------------------------------------
// uncovered.prepareSpellCast.test.js — the CONSUME side of
// spellPreparationService.prepareSpellCast: post-authorization decrement
// internals, cleanupBuffsByName, the named-feature flag consumes and the
// Warlock substitution ladder. Ownership ratified by the sibling ceded-lists:
// resource-flow.test.js:27-29 cedes 'warlock ladder, WGB, ...' to the named
// siblings (verified 2026-12-12); the base MASTER table this header once cited
// no longer exists in spellPreparationService.test.js.
//
// LANE BOUNDARIES — ceded to siblings, cited here, never re-grown:
//   AUTHORIZE scan (isFreeCastAuthorized gates: spent-counter deny, pooled
//     ?? usesMax fallback, type-filter skip face, Bewitching/TK
//     authorize gates) ... uncovered.isFreeCastAuthorized.test.js +
//     isFreeCastAuthorized.test.js
//   perSpellTracking consumes (FT-070) / Shadow Arts ... shadowTouched /
//     shadowArts.test.js
//   fix#341(a) refutation mechanism (flag REFUTED -> pays normally)
//     ... resource-flow.test.js (OFF-list falsifiability arm)
//   non-Warlock slot payment ladder (B-*/U-* rows) ... resource-flow.test.js
//   restore/increment ledgers (favored/NR/Bewitching/arcanum)
//     ... incrementFreeCastResource*.test.js
//   Signature stamp + once-per-rest pair ledger ... signatureUpcastPayment.test.js
//   Wild Companion paid-grant consume ... wildCompanion.test.js
//   family arity lock (campaignName on every store call) ... arity-unify.test.js
//   THE WARLOCK LADDER IS OWNED HERE — no sibling exercises it.
//
// FIXTURE LAW (disk is law, drift-throw at import): every spell byte is the
// REAL public/data/2024/spells.json row. Feature fixtures are disk-derived:
// Magic Initiate 'Level 1 Spell' automation verbatim from feats.json plus
// the two documented cla229 derived bytes (spell '' -> 'level 1' defensive
// parse shape; usesMax absent -> 2). The Ranger Favored Enemy entry is the
// production builder coercion (automationInfoBuilder/spell.js free_spell
// handler) of the disk row — uses_expression 'favored_enemy_min_1' resolved
// AT BUILD TIME against the disk Ranger lv1 favored_enemy column.
// 'Level 1 Spell [Instance 1]' is the documented runtime-frozen
// specialActions shape from test-campaign HexWarlock.json computedStats
// (volatile gitignored file — consumed here as an in-memory fixture).
//
// MOCKS (exact-of-5 vi.mock boundaries): useRuntimeState mem-backed (a
// missing byte is null — the REAL store face), combatData,
// concentrationService, storage, logService. metamagicRules and
// castingTimeUtils stay REAL (fixtures ship passives:[]). The unit under
// test is NEVER mocked. Campaign: 'test-campaign' is the only campaign
// string in this file (lockdown law).
// ---------------------------------------------------------------------------

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));

function diskRow(name) {
  const row = spells2024.find(s => s.name === name);
  if (!row) throw new Error(`uncovered.prepareSpellCast disk drift: '${name}' no longer exists in public/data/2024/spells.json`);
  return row;
}

const DISK = {
  spiritualWeapon: diskRow('Spiritual Weapon'),
  shieldOfFaith: diskRow('Shield of Faith'),
  huntersMark: diskRow("Hunter's Mark"),
  mistyStep: diskRow('Misty Step'),
  detectThoughts: diskRow('Detect Thoughts'),
  burningHands: diskRow('Burning Hands'),
  fireball: diskRow('Fireball'),
  telekinesis: diskRow('Telekinesis'),
  bless: diskRow('Bless'),
};

// [level, concentration] bytes this lane's behavior keys on (the warlock
// ladder casts ride Misty Step's concentration:false; the Signature gate
// needs Fireball's lv3). Drift-throw at import.
const DISK_BYTES = {
  'Spiritual Weapon': [2, true],
  'Shield of Faith': [1, true],
  "Hunter's Mark": [1, true],
  'Misty Step': [2, false],
  'Detect Thoughts': [2, true],
  'Burning Hands': [1, false],
  'Fireball': [3, false],
  'Telekinesis': [5, true],
  'Bless': [1, true],
};
for (const [name, [level, concentration]] of Object.entries(DISK_BYTES)) {
  const row = Object.values(DISK).find(s => s.name === name);
  if (row.level !== level || row.concentration !== concentration) {
    throw new Error(`uncovered.prepareSpellCast disk drift: '${name}' byte changed (${JSON.stringify({ level: row.level, concentration: row.concentration })} !== ${JSON.stringify([level, concentration])}) — re-read spells.json and update this lane`);
  }
}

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

// Magic Initiate (feats.json): verbatim disk automation {type:'free_spell',
// spell:'', uses:1, uses_expression:'1', recharge:'long_rest', action:'action'}.
const magicInitiateDisk = diskFeature(feats2024,
  (o, autos) => o.name === 'Level 1 Spell' && autos.some(a => a.type === 'free_spell' && a.spell === '' && a.uses === 1 && a.uses_expression === '1' && a.recharge === 'long_rest'),
  "Magic Initiate 'Level 1 Spell' uses_expression disk row");

// Documented runtime-frozen specialActions shape: test-campaign HexWarlock.json
// computedStats carried 'Level 1 Spell [Instance 1]' as this exact row. The
// campaign folder is GITIGNORED volatile sandbox state, so the lane consumes
// the documented freeze in-memory instead of riding the file.
const instanceRow = {
  type: 'free_spell',
  name: 'Level 1 Spell [Instance 1]',
  spell: 'Burning Hands',
  uses: 1,
  recharge: 'long_rest',
};

// ---------------------------------------------------------------------------
// Mocks — exact-of-5 (see header). Unit under test NEVER mocked.
// mem missing byte = null (the REAL useRuntimeState store face).
// ---------------------------------------------------------------------------
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  // INTENTIONAL OMISSION: claimOncePerRoundLatch is deliberately NOT provided —
  // the LIST-backed free-cast lane must never claim, so the claim-skip is pinned
  // implicitly (a stray claim TypeErrors against this mock). If this mock is
  // ever "completed", add an explicit
  // expect(claimOncePerRoundLatch).not.toHaveBeenCalled() to the free-cast tests.
  const mem = new Map();
  return {
    getRuntimeValue: vi.fn((name, key) => (mem.has(`${name}|${key}`) ? mem.get(`${name}|${key}`) : null)),
    setRuntimeValue: vi.fn((name, key, value) => { mem.set(`${name}|${key}`, value); }),
    __mem: mem,
  };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({ default: { set: vi.fn() } }));

vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));

import { prepareSpellCast, isFreeCastAuthorized } from './spellPreparationService.js';
import * as storageService from '../../../services/ui/storage.js';
import { getRuntimeValue, setRuntimeValue, __mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const TW = 'TestWizard';
const WARLOCK = 'TestWarlock';

function wizardStats(overrides = {}) {
  return {
    name: TW,
    class: { name: 'Wizard' },
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    hitPoints: 100,
    ...overrides,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5, ...(overrides.spellAbilities || {}) },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [], ...(overrides.automation || {}) },
  };
}

// spell_slots_level_N max bytes ride spellAbilities (the builder shape
// consumeBaseSlot/getWarlockSlotLevel read as the fallback face).
function warlockStats(slots = {}) {
  return {
    name: WARLOCK,
    class: { name: 'Warlock' },
    abilities: [{ name: 'Charisma', bonus: 4 }],
    proficiency: 2,
    spellAbilities: { spellCastingAbility: 'Charisma', toHit: 6, saveDc: 14, modifier: 4, ...slots },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    hitPoints: 78,
  };
}

const seed = (obj, who = TW) => { for (const [k, v] of Object.entries(obj)) __mem.set(`${who}|${k}`, v); };
const readsOf = (key) => getRuntimeValue.mock.calls.filter(c => c[1] === key);
const slotReads = () => getRuntimeValue.mock.calls.filter(c => /^spell_slots_level_\d+$/.test(String(c[1]))).map(c => c[1]);
function freshStore(obj, who = TW) {
  vi.clearAllMocks();
  __mem.clear();
  seed(obj, who);
  getCombatSummary.mockReturnValue(null);
}

// Purity guard on BOTH inputs, every cast (the service spreads copies).
async function cast(spell, playerStats, options = {}) {
  const spellBefore = JSON.stringify(spell);
  const statsBefore = JSON.stringify(playerStats);
  const result = await prepareSpellCast(spell, {}, { playerName: playerStats.name, playerStats, campaignName: CAMPAIGN, ...options });
  expect(JSON.stringify(spell), 'input spell purity').toBe(spellBefore);
  expect(JSON.stringify(playerStats), 'playerStats purity').toBe(statsBefore);
  return result;
}

// ---------------------------------------------------------------------------
// WGB Spiritual Weapon cleanup — cleanupBuffsByName residence (home lane).
// ---------------------------------------------------------------------------

describe('prepareSpellCast — WGB Spiritual Weapon cleanupBuffsByName (home lane)', () => {
  it('W1: WGB Spiritual Weapon clears Shield of Faith by NAME across creatures — matched creatures get exact-of-2 filtered writes (arity-4), the length-guard keeps the unmatched creature write-dark, no slot paid, concentration services dark under the WGB guard', async () => {
    freshStore({ _War_Gods_Blessing_active: true });
    seed({ activeBuffs: [{ name: DISK.shieldOfFaith.name }, { name: DISK.bless.name }] });
    seed({ activeBuffs: [{ name: DISK.shieldOfFaith.name }] }, 'Rival');
    seed({ activeBuffs: [{ name: DISK.bless.name }] }, 'Bystander');
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: TW, concentration: null },
        { name: 'Rival', concentration: null },
        { name: 'Bystander', concentration: null },
      ],
    });

    const result = await cast(DISK.spiritualWeapon, wizardStats());

    expect(result.slotConsumed).toBe(false);
    expect(result.freeCastUsed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, 'activeBuffs', [{ name: DISK.bless.name }], CAMPAIGN],
      ['Rival', 'activeBuffs', [], CAMPAIGN],
    ]);
    // buff reads are the arity-3 tier the service writes (campaign passed):
    expect(readsOf('activeBuffs')).toEqual([
      [TW, 'activeBuffs', CAMPAIGN],
      ['Rival', 'activeBuffs', CAMPAIGN],
      ['Bystander', 'activeBuffs', CAMPAIGN],
    ]);
    expect(slotReads()).toEqual([]);
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(result.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: false, freeCastUsed: false }); // SP-005 carry
  });

  it('W2: WGB-armed Shield of Faith cast runs the cleanup name-arm FALSE half — zero activeBuffs reads/writes anywhere (the buff it pays for is NOT erased), pays its lv1 base slot exact-of-1', async () => {
    freshStore({ _War_Gods_Blessing_active: true, spell_slots_level_1: 1 });
    seed({ activeBuffs: [{ name: DISK.shieldOfFaith.name }] });

    const result = await cast(DISK.shieldOfFaith, wizardStats());

    expect(result.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[TW, 'spell_slots_level_1', 0, CAMPAIGN]]);
    expect(readsOf('activeBuffs')).toEqual([]);
    expect(addConcentration).not.toHaveBeenCalled(); // WGB concentration-guard cede cited in W1
    expect(addEntry).not.toHaveBeenCalled();
  });

  // fixpass#61-census triage (adjacent case-strict list, ⚠ item): #1385 family
  // idiom — case-drift admission is real at the gate layer and rows/pending
  // preserve the RAW casing, so the WGB rule faces (isWarGodsBlessingSpell
  // :1644 include + the :1548 cleanup branch + the :782 authorization check)
  // must not be casing-dependent. Empirical red pre-fix: the drifted trigger
  // missed ALL THREE — no Shield of Faith cleanup (WGB trade-off rule unenforced),
  // casing-dependent free-cast verdict. Constants stay disk-canonical PascalCase;
  // the comparisons fold BOTH sides (massHealSpellFactory.js:32-38 precedent).
  // Shapes: (A) the PRODUCTION bare row — remapSpellRow/finalizeSpellList match
  // disk STRICTLY, so a drifted name never enriches and the row rides bare;
  // (B) the #1385-family enriched+drifted test shape. The flag is wired through
  // the REAL isFreeCastAuthorized (the useSpellMetamagicGates.js:494 production
  // wiring) AND its verdict is asserted below: the WGB cleanup arm intercepts
  // BEFORE the free-cast lane, so without the verdict assertion a case-exact
  // gate mutant (verdict false) would sail past every cleanup assertion. The
  // exhaustive casing-invariance verdict matrix lives in
  // isFreeCastAuthorized.test.js:334 — cited, never regrown.
  it.each([
    { label: 'A bare production row (drifted name — the enrichment-miss shape)', row: { name: 'spiritual weapon' }, slots: {} },
    { label: 'B enriched+drifted row (the #1385 family shape)', row: { ...DISK.spiritualWeapon, name: 'SPIRITUAL WEAPON' }, slots: { spell_slots_level_2: 1 } },
  ])('W3: WGB-armed case-drifted Spiritual Weapon ($label) runs the IDENTICAL W1 cleanup byte-sequence — SoF cleared across creatures, zero consumption, concentration services dark', async ({ row, slots }) => {
    freshStore({ _War_Gods_Blessing_active: true, ...slots });
    seed({ activeBuffs: [{ name: DISK.shieldOfFaith.name }, { name: DISK.bless.name }] });
    seed({ activeBuffs: [{ name: DISK.shieldOfFaith.name }] }, 'Rival');
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: TW, concentration: null },
        { name: 'Rival', concentration: null },
      ],
    });

    const stats = wizardStats({ spellAbilities: { spell_slots_level_2: slots.spell_slots_level_2 } });
    const freeCastAuthorized = isFreeCastAuthorized(TW, row.name, DISK.spiritualWeapon.level, stats, CAMPAIGN);
    // The :782 WGB authorization face ADMITS the drifted name — asserted so this
    // test actually pins the third WGB face its comment claims (see above).
    expect(freeCastAuthorized, 'WGB authorization admits the case-drifted name').toBe(true);
    const result = await cast(row, stats, { freeCastAuthorized });

    // The W1 cleanup census — byte-identical, triggered by the DRIFTED name.
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, 'activeBuffs', [{ name: DISK.bless.name }], CAMPAIGN],
      ['Rival', 'activeBuffs', [], CAMPAIGN],
    ]);
    // The :1548 cleanup branch is the FIRST consumeSpellResource arm — it
    // consumes nothing (W1 parity): no slot ever read or written, no free-cast
    // stamp, and the WGB concentration-skip keeps every concentration service dark.
    expect(slotReads()).toEqual([]);
    expect(result.slotConsumed).toBe(false);
    expect(result.freeCastUsed).toBe(false);
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storageService.default.set).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(result.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: false, freeCastUsed: false });
  });
});

// ---------------------------------------------------------------------------
// Warlock substitution ladder — consumeBaseSlot + getWarlockSlotLevel, ceded
// to uncovered.* by resource-flow (whose B-*/U-* rows are all non-Warlock).
// ---------------------------------------------------------------------------

describe('prepareSpellCast — Warlock substitution ladder (resource-flow-ceded arms)', () => {
  // lv2 cast rides disk-honest Misty Step (2024 lv2, concentration:false —
  // census throw at import; free of concentration side-channels on this ladder).
  it('VA1: matching-level slot available pays BASE — the substitution ladder never enters (consumeBaseSlot false arm), exact-of-1 spell_slots read', async () => {
    freshStore({ spell_slots_level_2: 1 }, WARLOCK);
    const result = await cast(DISK.mistyStep, warlockStats({ spell_slots_level_2: 2, spell_slots_level_3: 2 }));
    expect(result.slotConsumed).toBe(true);
    expect(result.freeCastUsed).toBe(false);
    expect(slotReads()).toEqual(['spell_slots_level_2']);
    expect(setRuntimeValue.mock.calls).toEqual([[WARLOCK, 'spell_slots_level_2', 0, CAMPAIGN]]);
  });

  it('VA2: base spent 0, getWarlockSlotLevel ladder scans lv2->lv3 and pays lv3 — exact read order [lv2,lv2,lv3,lv3], exact-of-1 write lv3 1->0, lv2 never written', async () => {
    freshStore({ spell_slots_level_2: 0, spell_slots_level_3: 1 }, WARLOCK);
    const result = await cast(DISK.mistyStep, warlockStats({ spell_slots_level_2: 2, spell_slots_level_3: 2 }));
    expect(result.slotConsumed).toBe(true);
    expect(slotReads()).toEqual(['spell_slots_level_2', 'spell_slots_level_2', 'spell_slots_level_3', 'spell_slots_level_3']);
    expect(setRuntimeValue.mock.calls).toEqual([[WARLOCK, 'spell_slots_level_3', 0, CAMPAIGN]]);
  });

  it('VA3: every rung stored-0 or absent (REAL-null -> max-fallback 0) — ladder exhausts lv2..lv9, DENIES with zero writes (no phantom payment)', async () => {
    freshStore({ spell_slots_level_2: 0, spell_slots_level_3: 0 }, WARLOCK);
    const result = await cast(DISK.mistyStep, warlockStats({ spell_slots_level_2: 2, spell_slots_level_3: 2 }));
    expect(result.slotConsumed).toBe(false);
    expect(slotReads()).toEqual(['spell_slots_level_2', 'spell_slots_level_2', 'spell_slots_level_3', 'spell_slots_level_4', 'spell_slots_level_5', 'spell_slots_level_6', 'spell_slots_level_7', 'spell_slots_level_8', 'spell_slots_level_9']);
    expect(setRuntimeValue.mock.calls).toEqual([]);
    expect(result.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: false, freeCastUsed: false });
  });
});

// ---------------------------------------------------------------------------
// Post-authorization consumption loop — adjustActionFreeCastCounters
// (shared counter / recharge / type-filter / break-order arms). The AUTHORIZE
// scan is uncovered.isFreeCastAuthorized's lane.
// ---------------------------------------------------------------------------

describe('prepareSpellCast — consume loop arms (post-auth shared/recharge counters)', () => {
  // Magic Initiate disk row + the TWO documented derived bytes (cla229):
  // spell '' -> 'level 1' (the defensive parse shape parseFeatureSpellLevel
  // reads — no disk row carries /level \d+/), usesMax absent -> 2. The
  // builder merges the feature name onto the automation entry — the
  // latch-key source.
  const miEntry = { name: magicInitiateDisk.name, ...magicInitiateDisk.automation };
  const miLevel1 = { ...miEntry, spell: 'level 1', usesMax: 2 };
  const MI_LATCH = '_Level_1_Spell_freeCastCount';
  const INST_LATCH = '_Level_1_Spell_[Instance_1]_freeCastCount';

  it('D1: shared level-match consumes 2->1, the break law holds (trailing verbatim HexWarlock instance latch read-dark), second cast reads the STORED byte 1->0 (store-faithful sequel, exact-of-2 ledger)', async () => {
    const stats = wizardStats({
      automation: { actions: [miLevel1, { ...instanceRow }], bonusActions: [], specialActions: [], passives: [] },
    });
    freshStore({ [MI_LATCH]: 2, [INST_LATCH]: 5 });

    const r1 = await cast(DISK.burningHands, stats, { freeCastAuthorized: true });
    const r2 = await cast(DISK.burningHands, stats, { freeCastAuthorized: true });

    expect([r1.freeCastUsed, r1.slotConsumed, r2.freeCastUsed, r2.slotConsumed]).toEqual([true, false, true, false]);
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, MI_LATCH, 1, CAMPAIGN],
      [TW, MI_LATCH, 0, CAMPAIGN],
    ]);
    expect(readsOf(INST_LATCH)).toEqual([]); // never reached — the matched entry BREAKS the loop
    expect(addEntry).not.toHaveBeenCalled(); // per-spell log channel is shadowTouched's lane
    expect(r1.metaCtx.freeCastUsed).toBe(true); // metaCtx stamp
    expect(r2.metaCtx.slotConsumed).toBe(false);
  });

  it('D2: list-backed free cast with a SPENT shared counter — the Natural Recovery grant pays (exact-of-2 writes) while the spent MI latch is consulted and stays WRITE-silent (no negative byte ever); zero console noise on the lane; the NR grant logs its own ability_use row', async () => {
    const stats = wizardStats({ automation: { actions: [miLevel1], bonusActions: [], specialActions: [], passives: [] } });
    freshStore({ [MI_LATCH]: 0, naturalRecoveryFreeCast: [DISK.burningHands.name] });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await cast(DISK.burningHands, stats, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true); // granted by the runtime-selection LIST (runtimeSelectionFreeCast), not by the flag
    expect(readsOf(MI_LATCH)).toEqual([[TW, MI_LATCH, CAMPAIGN]]); // the consume adjust READ-happens on the spent latch
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, 'naturalRecoveryFreeCast', null, CAMPAIGN], // the granting channel pays (NR consume arm)
      [TW, 'naturalRecoveryFreeCastUsed', true, CAMPAIGN],
    ]); // MI latch WRITE-silent at spent-0 (shared op returns null — no negative ledger)
    expect(errSpy).toHaveBeenCalledTimes(0); // list-backed: no refutation noise, no stray refusals
    errSpy.mockRestore();
    // every-automation-must-log: the NR grant nulls log their own row even while a
    // shared-pool latch sits spent beside them — the SHARED lane itself stays
    // log-silent (D1 pins that, owner-ruling class); this row is the granting
    // channel's own (disk name 'Natural Recovery', 2024 Druid major lv6, note
    // bytes verbatim). The stamp writes PRECEDE the log (#73 ledger-order idiom).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Natural Recovery',
      spellName: DISK.burningHands.name,
      note: 'Natural Recovery free cast of Burning Hands — no spell slot consumed. You can cast one level 1+ prepared spell from Circle Spells without expending a spell slot, once per Long Rest.',
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
  });

  it('D3: featureLevel-mismatch CONTINUES past a planted case-trail type that the case-EXACT type filter admits NOTHING — the verbatim HexWarlock recharge row alone consumes 1->0', async () => {
    const mismatch = { ...miEntry, spell: 'level 2', usesMax: 2 };
    const plantedCase = { type: 'Free_Spell', name: 'Planted Case-Trail Bait', spell: DISK.burningHands.name, uses: 1, recharge: 'long_rest' };
    const stats = wizardStats({ automation: { actions: [mismatch, plantedCase, { ...instanceRow }], bonusActions: [], specialActions: [], passives: [] } });
    freshStore({ [MI_LATCH]: 5, _Planted_Case_Trail_Bait_freeCastCount: 7 });

    const result = await cast(DISK.burningHands, stats, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[TW, INST_LATCH, 0, CAMPAIGN]]); // exact-of-1
    expect(readsOf(MI_LATCH)).toEqual([]); // mismatch CONTINUES — the parsed level never touches the latch
    expect(readsOf('_Planted_Case_Trail_Bait_freeCastCount')).toEqual([]); // case-exact filter, pre-loop skip
    expect(readsOf(INST_LATCH)).toEqual([[TW, INST_LATCH, CAMPAIGN], [TW, INST_LATCH, CAMPAIGN]]); // validator recharge probe + consume adjust read — ?? uses=1 fallback drains to 0
  });
});

// ---------------------------------------------------------------------------
// consumeSpecialFreeCastFlags — named-feature flag consumes: the Favored
// Enemy decrement ledger (the old :491-496 vacuous self-copy quirk is FIXED
// — the decrement LANDS), NR/Signature/Bewitching arms, and the
// Bewitching consume-side name gate.
// ---------------------------------------------------------------------------

describe('prepareSpellCast — consumeSpecialFreeCastFlags named-feature ledgers', () => {
  // Production builder shape (automationInfoBuilder/spell.js free_spell
  // handler): the disk Favored Enemy row's uses_expression 'favored_enemy_min_1'
  // resolves to uses/usesMax AT BUILD TIME against the Ranger class_levels
  // favored_enemy column (drift-throw below). Payment is LIST-derived; the
  // adjust twin drains the latch and the special-flag arm stamps the ledger —
  // both consume arms run exactly as production.
  const favoredFeature = diskFeature(classes2024,
    (o, autos) => o.name === 'Favored Enemy' && autos.some(a => a.spell === "Hunter's Mark"),
    'Favored Enemy automation for consume residence');
  const favoredAuto = (Array.isArray(favoredFeature.automation) ? favoredFeature.automation : [favoredFeature.automation])
    .find(a => a.type === 'free_spell' && a.spell === "Hunter's Mark");
  if (!favoredAuto || favoredAuto.uses_expression !== 'favored_enemy_min_1' || favoredAuto.usesMax !== undefined || favoredAuto.uses !== undefined) {
    throw new Error('disk drift: Ranger Favored Enemy uses_expression-no-usesMax disk row changed — re-read classes.json');
  }
  const rangerDisk = classes2024.find(c => c.name === 'Ranger');
  const favoredLv1 = rangerDisk.class_levels.find(cl => cl.level === 1)?.favored_enemy;
  if (favoredLv1 !== 2) throw new Error(`disk drift: Ranger lv1 favored_enemy column changed (${favoredLv1}) — re-read classes.json`);
  const favoredEntry = {
    // builder coercion of the disk row; uses/usesMax = the lv1 column byte 2:
    type: 'free_spell', name: favoredFeature.name, description: favoredFeature.description || '',
    spell: favoredAuto.spell, uses: favoredLv1, uses_expression: favoredAuto.uses_expression, usesMax: favoredLv1,
    recharge: favoredAuto.recharge || 'long_rest', action: favoredAuto.action || 'action', duration: '',
    casting_time: favoredAuto.casting_time || '', concentration: !!favoredAuto.concentration,
    noConcentration: !!favoredAuto.noConcentration, resourceCost: favoredAuto.resourceCost || '',
    freeCasts: favoredAuto.freeCasts || '', perSpellTracking: !!favoredAuto.perSpellTracking, hasAutomation: true,
  };
  const favoredStats = () => wizardStats({
    class: { name: 'Ranger' },
    automation: { actions: [favoredEntry], bonusActions: [], specialActions: [], passives: [] },
  });

  it('Q: Favored Enemy decrement ledger (builder-shaped entry, LIST-derived payment) — decrement table: latch 3 -> latch 2 + ledger 1; latch 1 -> latch 0 and the ledger arm REFUSES LOUD (zero writes, negative impossible); absent latch falls back to builder usesMax 2 (REAL-null face) and drains 2 -> 1 + ledger 0. Then the store-faithful sequel on latch 2: two casts drain 2 -> 1 -> 0, the lawful ledger 0 survives the refused stamp, three latch reads per cast, reads precede writes. Each LANDED stamp logs its own ability_use row; the refused stamp logs NONE', async () => {
    const stats = favoredStats();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // --- decrement table: one cast per fresh store ---
    for (const [latch, expectedWrites, expectedRefusals, expectedNote] of [
      // adjust LANDS 3->2; ledger stamp byte = post-adjust latch - 1
      [3, [[TW, '_Favored_Enemy_freeCastCount', 2, CAMPAIGN], [TW, 'favoredEnemyUses', 1, CAMPAIGN]], 0,
        "Favored Enemy free cast of Hunter's Mark — no spell slot consumed. 2 free casts remaining until your next Long Rest."],
      // adjust LANDS 1->0; the ledger arm refuses LOUD on the spent read — no silent no-op stamp, NO log row
      [1, [[TW, '_Favored_Enemy_freeCastCount', 0, CAMPAIGN]], 1, null],
      // absent latch -> ?? usesMax fallback 2: the first free cast drains from the cap
      [null, [[TW, '_Favored_Enemy_freeCastCount', 1, CAMPAIGN], [TW, 'favoredEnemyUses', 0, CAMPAIGN]], 0,
        "Favored Enemy free cast of Hunter's Mark — no spell slot consumed. 1 free cast remaining until your next Long Rest."],
    ]) {
      freshStore(latch === null ? {} : { _Favored_Enemy_freeCastCount: latch });
      const errBefore = errSpy.mock.calls.length;
      const result = await cast(DISK.huntersMark, stats, { freeCastAuthorized: true });
      expect(result.freeCastUsed).toBe(true); // LIST-backed at the probe — not caller-asserted
      expect(setRuntimeValue.mock.calls).toEqual(expectedWrites); // byte = post-adjust latch - 1
      const refused = errSpy.mock.calls.slice(errBefore).filter(c => String(c[0]).includes('Favored Enemy free-cast consume refused'));
      expect(refused.length).toBe(expectedRefusals); // LOUD exactly on the spent-after-adjust read, never silent
      // every-automation-must-log: the ledger stamp logs its own ability_use row when
      // the decrement LANDS (disk name 'Favored Enemy', 2024 Ranger lv1; the
      // remaining-count + Long-Rest cadence condense the disk law "you regain all
      // expended uses when you finish a Long Rest"). The loud refusal face logs
      // NOTHING — rows never ride a refused stamp (#73 guard-census discipline).
      if (expectedNote === null) {
        expect(addEntry).not.toHaveBeenCalled();
      } else {
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
          type: 'ability_use',
          characterName: TW,
          abilityName: 'Favored Enemy',
          spellName: DISK.huntersMark.name,
          note: expectedNote,
          timestamp: expect.any(Number),
        });
        expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]); // ledger stamp -> row
      }
    }

    // --- store-faithful two-cast sequel: cast2 reads the byte cast1 wrote ---
    freshStore({ _Favored_Enemy_freeCastCount: 2 });
    const r1 = await cast(DISK.huntersMark, stats, { freeCastAuthorized: true });
    expect(r1.freeCastUsed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, '_Favored_Enemy_freeCastCount', 1, CAMPAIGN], // adjust decrement LANDS on the latch (production drain channel)
      [TW, 'favoredEnemyUses', 0, CAMPAIGN], // special-flag ledger stamp, byte = post-adjust latch - 1
    ]);
    // every-automation-must-log: cast1's landed stamp logs its own row (1 free
    // cast remaining after the decrement); the stamp write PRECEDES the log.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Favored Enemy',
      spellName: DISK.huntersMark.name,
      note: "Favored Enemy free cast of Hunter's Mark — no spell slot consumed. 1 free cast remaining until your next Long Rest.",
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);

    // cast2 on the drained latch byte 1: adjust 1->0 LANDS; the ledger arm READS 0
    // and REFUSES LOUD — the lawful ledger byte 0 is NOT double-decremented.
    const r2 = await cast(DISK.huntersMark, stats, { freeCastAuthorized: true });
    expect(r2.freeCastUsed).toBe(true); // latch was still armed (1 > 0) at the LIST probe
    expect(setRuntimeValue.mock.calls.length).toBe(3); // cumulative: latch 1, ledger 0, latch 0
    expect(setRuntimeValue.mock.calls[2]).toEqual([TW, '_Favored_Enemy_freeCastCount', 0, CAMPAIGN]);
    expect(__mem.get(`${TW}|favoredEnemyUses`)).toBe(0); // lawful ledger byte UNTOUCHED by the refused stamp
    expect(addEntry).toHaveBeenCalledTimes(1); // the refused stamp logs NOTHING — the row count is unchanged
    expect(readsOf('_Favored_Enemy_freeCastCount')).toEqual([
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast1 validator probe
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast1 adjust read
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast1 consumeSpecial read
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast2 validator probe
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast2 adjust read
      [TW, '_Favored_Enemy_freeCastCount', CAMPAIGN], // cast2 consumeSpecial read (loud-refuse input)
    ]); // campaign-tier literal reads, three per cast
    expect(readsOf('favoredEnemyUses')).toEqual([]); // the uses key is WRITE-only here (#1512 restore lane owns its READ)
    expect(getRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(setRuntimeValue.mock.invocationCallOrder[0]); // read-ledger -> consume-write order
    errSpy.mockRestore();
  });

  it('X1: Natural Recovery grant pays AND the Signature used-flag stamps in the same consume pass — an NR-granted free cast of a Signature lv3 spell writes the exact-of-3 ledger (NR null + used true + SignatureSpells_<Spell>_used true), no slot, one NR row + one Signature row (each stamp write PRECEDES its log)', async () => {
    const stats = wizardStats();
    freshStore({ naturalRecoveryFreeCast: [DISK.fireball.name], SignatureSpells_selection: [DISK.fireball.name] });

    const r1 = await cast(DISK.fireball, stats, { freeCastAuthorized: true });

    expect(r1.freeCastUsed).toBe(true); // NR selection LIST-grants it — backed, not asserted
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, 'naturalRecoveryFreeCast', null, CAMPAIGN],
      [TW, 'naturalRecoveryFreeCastUsed', true, CAMPAIGN],
      [TW, 'SignatureSpells_Fireball_used', true, CAMPAIGN], // the once-per-rest stamp rides ANY granting list
    ]);
    // every-automation-must-log: BOTH stamps log their own ability_use row (Quick
    // Ritual / Shadow Arts idiom) — exact-of-2, campaign-locked, note bytes
    // verbatim, and each stamp write PRECEDES its log (a log failure can never
    // re-free the cast — the quickRitual.test.js ledger-order pin, same shape).
    // Row order follows the consume-lane order: the NR grant nulls log BEFORE the
    // Signature stamp (consumeSpecialFreeCastFlags lane order).
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Natural Recovery',
      spellName: DISK.fireball.name,
      note: 'Natural Recovery free cast of Fireball — no spell slot consumed. You can cast one level 1+ prepared spell from Circle Spells without expending a spell slot, once per Long Rest.',
      timestamp: expect.any(Number),
    });
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Signature Spells',
      spellName: DISK.fireball.name,
      note: 'Signature Spells free cast of Fireball at level 3 — no spell slot consumed. You can\'t cast Fireball in this way again until you finish a Short or Long Rest.',
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]); // NR stamp writes -> NR row
    expect(setRuntimeValue.mock.invocationCallOrder[2]).toBeLessThan(addEntry.mock.invocationCallOrder[1]); // Signature stamp -> Signature row
    // The spent-selection sequel (flag REFUTED, zero writes, no re-stamp) is
    // resource-flow.test.js's refutation mechanism + signatureUpcastPayment's
    // pair ledger — ceded there, not re-grown.
  });

  it('X2: named-flag consumes — the Bewitching latch nulls ONLY on the case-exact Misty Step; a Natural-Recovery-granted cast of a foreign spell leaves the armed Bewitching latch untouched (the consume-side name gate); each firing consume logs its own row', async () => {
    const stats = wizardStats();

    freshStore({ _Bewitching_Magic_freeCast: true });
    const r1 = await cast(DISK.mistyStep, stats, { freeCastAuthorized: true });
    expect(r1.freeCastUsed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[TW, '_Bewitching_Magic_freeCast', null, CAMPAIGN]]);
    // every-automation-must-log: the Bewitching latch null logs its own row — disk
    // name 'Bewitching Magic' (2024 Warlock Archfey Patron lv14), note bytes
    // verbatim, stamp write PRECEDES the log (#73 ledger-order idiom).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Bewitching Magic',
      spellName: DISK.mistyStep.name,
      note: 'Bewitching Magic free cast of Misty Step — no spell slot consumed. Immediately after casting an Enchantment or Illusion spell using an action and a spell slot, cast Misty Step as part of the same action without expending a spell slot.',
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);

    // The armed Bewitching latch SURVIVES a foreign spell's free cast: only the
    // case-exact Misty Step name consumes it. (The authorize-side name gate —
    // armed latch + Fireball denies — is isFreeCastAuthorized.test.js gate #1.)
    freshStore({ naturalRecoveryFreeCast: [DISK.fireball.name], _Bewitching_Magic_freeCast: true });
    const r3 = await cast(DISK.fireball, stats, { freeCastAuthorized: true });
    expect(r3.freeCastUsed).toBe(true); // NR list grants Fireball
    expect(setRuntimeValue.mock.calls).toEqual([
      [TW, 'naturalRecoveryFreeCast', null, CAMPAIGN],
      [TW, 'naturalRecoveryFreeCastUsed', true, CAMPAIGN],
    ]); // exact-of-2 — a foreign name steals nothing
    expect(__mem.get(`${TW}|_Bewitching_Magic_freeCast`)).toBe(true); // the armed latch survives
    // every-automation-must-log: the NR grant nulls log their own row; the SURVIVING
    // Bewitching latch's lane stays silent (its name gate refused — no row).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: TW,
      abilityName: 'Natural Recovery',
      spellName: DISK.fireball.name,
      note: 'Natural Recovery free cast of Fireball — no spell slot consumed. You can cast one level 1+ prepared spell from Circle Spells without expending a spell slot, once per Long Rest.',
      timestamp: expect.any(Number),
    });
    expect(setRuntimeValue.mock.invocationCallOrder[1]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
  });
});

// ---------------------------------------------------------------------------
// CLA-356 Telekinetic Master — the decrementFreeCastResource skip guard
// (authorize half is isFreeCastAuthorized.test.js gate #2, cited).
// ---------------------------------------------------------------------------

describe('prepareSpellCast — CLA-356 Telekinetic Master skip guard', () => {
  it('TK1: a _telekineticMasterFreeCast-stamped Telekinesis cast skips the ENTIRE decrement phase — armed instance latch, favored latch and NR grant ALL survive an authorized free cast, exact-of-0 write ledger', async () => {
    const stats = wizardStats({
      spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5, spells: [{ name: 'Telekinesis', level: 5, _telekineticMasterFreeCast: true }] },
      automation: { actions: [{ ...instanceRow }], bonusActions: [], specialActions: [], passives: [] },
    });
    freshStore({ '_Level_1_Spell_[Instance_1]_freeCastCount': 1, _Favored_Enemy_freeCastCount: 3, naturalRecoveryFreeCast: [DISK.telekinesis.name] });

    const result = await cast(DISK.telekinesis, stats, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([]); // the guard returns BEFORE phantasmal/shadow/arcanum/loop/flags
    expect(readsOf('_Level_1_Spell_[Instance_1]_freeCastCount')).toEqual([]); // the actions scan is never reached — the stamp short-circuits at the grant
    expect(readsOf('_Favored_Enemy_freeCastCount')).toEqual([]); // latch survives AND is never even probed
    expect(readsOf('naturalRecoveryFreeCast')).toEqual([[TW, 'naturalRecoveryFreeCast', CAMPAIGN]]); // the validator's check[0] probe READ-happens before the grant decides — consume stays dark (guard), grant survives
    expect(__mem.get(`${TW}|_Favored_Enemy_freeCastCount`)).toBe(3);
    expect(addEntry).not.toHaveBeenCalled();
    // concentration face: cs-null golden guard (disk lv5 concentration:true)
    expect(getCombatSummary).toHaveBeenCalledTimes(1);
    expect(addConcentration).not.toHaveBeenCalled();
  });
});