// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// spellPreparationService.modifications.test.js — the modifiedSpell TRANSFORM face:
// exactly what prepareSpellCast hands back to callers as "the spell to actually cast".
// Byte-fidelity lane: every row pins input-bytes -> output-bytes -> disk-authority.
//
// Transform table (spellPreparationService.js prepareSpellCast, real spans):
//   :1344-1346        envelope/upcast swap   {...spell} | {...spell, level, baseLevel}
//   :1293/:1298-1302  cantrip short-circuit  {...spell, baseLevel:0} + EARLY return
//   :1351-1356        CLA-138 drop           concentration:false, duration:'1 minute',
//                                            _noConcentrationChoice  -> owned by cla138 sibling, NOT here
//   :1215-1226        Psychic Spells stamp   +_psychicSpellsOverride:true — school-gated by
//                                            the disk row's automation.spellSchools
//                                            ['enchantment','illusion'] (#1514 FIXED; pre-fix
//                                            any damaging Warlock spell stamped)
//   :1228-1231        Spell Breaker swap     casting_time '1 action'/'Action' -> '1 bonus action'
//   :1137-1150        Phantasmal stamp       school:'Illusion', +_phantasmalCreatures,
//                                            +_phantasmalHalvesHp (!! coercion), list append;
//                                            membership gate :1234-1239
//   :593-612          per-spell counter      _Phantasmal_Creatures_<Spell>_freeCastCount (1->0)
//
// Sibling ownership (cited, NOT re-pinned here — 2026-12-12 trim):
//   cantrip dispatch + zero-payment darkness ............ spellPreparationService.test.js T1
//   payment ladder, SP-005 envelope, upcast pay, falsy-upcast pays base,
//     input-purity freeze ............................... resource-flow (B-*/U-*/X-* table)
//   REFUTED-LOUD noise exact-of-1 + payload .............. resource-flow off-list row
//   spent-counter gate truth (absent==null fresh byte) ... isFreeCastAuthorized gate #6
//   campaignName arity on EVERY store call ................ arity-unify (STATIC source scan —
//                                                         this lane carries no runtime arity pins)
//   cla138 stamps / fey no-Concentration quirk ........... cla138-fey-reinforcements
//
// Clone-vs-shared verdict (pinned live in T1): FRESH OUTER, SHARED INNER — the service
// builds a new object per cast ({ ...spell }) and never mutates the caller's input;
// nested values (damage{}) are carried by reference. Pass-through honesty: a no-modifier
// cast returns a COPY (not.toBe) with byte-identical keys (toStrictEqual), never the
// same object — #1479 freshness-vs-identity resolution.
//
// Internal flags this lane touches: _psychicSpellsOverride (add-only), _phantasmalCreatures,
// _phantasmalHalvesHp, baseLevel (level-swap provenance). Flags NOT produced here:
// _noConcentrationChoice (cla138 — its ABSENCE on the paid recast is pinned in T9),
// _ritualOnly (ritualOnly), _Faithful_Steed_freeCastCount (cla130), _deferChooserSlotPayment
// (chooser lanes).
//
// extraOptions (#1509 cross-check): grep 'extraOptions' spellPreparationService.js -> 0 hits.
// VERDICT: this producer lane never consumes or stamps extraOptions; validation ignores it.
//
// Mock census (exact-of-7 module boundaries of the unit-under-test, grep of its imports):
// useRuntimeState, combatData, concentrationService, storage, metamagicRules, logService,
// castingTimeUtils. 6 mocked; castingTimeUtils stays REAL (its normalize gate is live on
// the Spell Breaker row — disk stores 2024 casting_time as 'Action'). storage is mocked
// unasserted (the concentration-set path must never touch the DOM from this lane);
// logService is asserted ONLY in T8 (the per-spell free-cast log note byte — the one log
// row this lane owns). The unit-under-test (spellPreparationService.js) is NEVER mocked.
// No transitive over-mocks.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Disk rows: REAL bytes, drift-throw at load (#1509-#1513 streak form) ──
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const diskPsychic = classes2024.find(c => c.name === 'Warlock')
  ?.majors?.find(m => m.name === 'Great Old One Patron')?.features?.find(f => f.name === 'Psychic Spells');
if (!diskPsychic || diskPsychic.automation?.type !== 'psychic_spells' || diskPsychic.automation?.damageType !== 'Psychic') {
  throw new Error('modifications-lane disk drift: 2024 classes.json Warlock/Great Old One Psychic Spells row changed — re-read /majors/2/features/automation and update this lane');
}
const diskSpellBreaker = classes2024.find(c => c.name === 'Wizard')
  ?.majors?.find(m => m.name === 'Abjurer')?.features?.find(f => f.name === 'Spell Breaker');
if (!diskSpellBreaker || diskSpellBreaker.automation?.type !== 'passive_rule'
  || diskSpellBreaker.automation?.effect !== 'spell_breaker'
  || !diskSpellBreaker.automation?.bonusActionSpells?.includes('Dispel Magic')) {
  throw new Error('modifications-lane disk drift: 2024 classes.json Wizard/Abjurer Spell Breaker row changed — the runtime passive below mirrors automationCollector.js:51-59, re-verify both');
}
const diskPhantasmal = classes2024.find(c => c.name === 'Wizard')
  ?.majors?.find(m => m.name === 'Illusionist')?.features?.find(f => f.name === 'Phantasmal Creatures');
if (!diskPhantasmal || diskPhantasmal.automation?.type !== 'phantasmal_creatures'
  || JSON.stringify(diskPhantasmal.automation?.freeCastSpells) !== JSON.stringify(['Summon Beast', 'Summon Fey'])
  || diskPhantasmal.automation?.usesMax !== 1 || diskPhantasmal.automation?.recharge !== 'long_rest'
  || diskPhantasmal.automation?.halvesHp !== true) {
  throw new Error('modifications-lane disk drift: 2024 classes.json Wizard/Illusionist Phantasmal Creatures row changed — re-read the automation row and update this lane');
}
// 5e census: all three triggers are 2024-only feature rows (#1512 existence-census-first).
if (/psychic_spells|phantasmal_creatures|spell_breaker/.test(readFileSync(resolve(process.cwd(), 'public/data/classes.json'), 'utf8'))) {
  throw new Error('modifications-lane census drift: psychic_spells/phantasmal_creatures/spell_breaker appeared in 5e classes.json (2024-only triggers) — re-verify this lane');
}
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));
function diskSpell(list, name, pins) {
  const row = list.find(s => s.name === name);
  for (const [k, v] of Object.entries(pins)) {
    if (JSON.stringify(row?.[k]) !== JSON.stringify(v)) {
      throw new Error(`modifications-lane disk drift: spells.json '${name}'.${k} changed (${JSON.stringify(row?.[k])} !== ${JSON.stringify(v)}) — re-read the row and update this lane`);
    }
  }
  return row;
}
const diskFireball = diskSpell(spells5e, 'Fireball', { level: 3, casting_time: '1 action', school: 'Evocation', concentration: false });
const diskFireball2024 = diskSpell(spells2024, 'Fireball', { level: 3, casting_time: 'Action', school: 'Evocation' }); // damaging but OFF disk spellSchools — #1514 deny carrier
const diskPhantasmalKiller = diskSpell(spells2024, 'Phantasmal Killer', { level: 4, casting_time: 'Action', school: 'Illusion' }); // SECOND listed school of the row — iterate-the-array allow
const diskCharmPerson2024 = diskSpell(spells2024, 'Charm Person', { level: 1, casting_time: 'Action', school: 'Enchantment', damage: null }); // in-school, no damage
const diskMindSliver = diskSpell(spells2024, 'Mind Sliver', { level: 0, casting_time: 'Action', school: 'Enchantment' }); // REAL lv0 cantrip, IN-school AND damaging — the early-return-precedes-stamp carrier
if (diskMindSliver.damage?.damage_type !== 'Psychic') {
  throw new Error('modifications-lane disk drift: Mind Sliver lost its Psychic damage byte — T2 needs !!spell.damage true for the in-school cantrip row');
}
const diskWhispers = diskSpell(spells2024, 'Dissonant Whispers', { level: 1, casting_time: 'Action', school: 'Enchantment', concentration: false });
const diskDispel = diskSpell(spells2024, 'Dispel Magic', { level: 3, casting_time: 'Action', school: 'Abjuration', concentration: false }); // lone-case trail: 2024 stores 'Action'
const diskBeast = diskSpell(spells2024, 'Summon Beast', { level: 2, casting_time: 'Action', school: 'Conjuration', concentration: true, duration: 'Concentration, up to 1 hour' });
const diskFey = diskSpell(spells2024, 'Summon Fey', { level: 4, casting_time: 'Action', school: 'Conjuration', concentration: true, duration: 'Concentration, up to 1 hour' });
const diskSpiritualWeapon = diskSpell(spells2024, 'Spiritual Weapon', { level: 2, casting_time: 'Bonus Action', school: 'Evocation', concentration: true });

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const ck = (name, key) => `${name}::${key}`; // player-scoped: faithful store shape (no cross-caster leaks)
  const setRuntimeValue = vi.fn((name, key, value) => { mem.set(ck(name, key), value); });
  const getRuntimeValue = vi.fn((name, key) => (mem.has(ck(name, key)) ? mem.get(ck(name, key)) : undefined));
  return { setRuntimeValue, getRuntimeValue, __mem: mem };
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

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { prepareSpellCast } from './spellPreparationService.js';
import { setRuntimeValue, __mem as mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign'; // lockdown canon: never a production campaign name
const WIZARD = 'TestWizard';
const WARLOCK = 'TestWarlock';
// REAL stamp bytes, never retyped by hand (grep of the producer):
const PHANTASMAL_LIST = '_phantasmalCreatures_list';
const PHANTASMAL_BEAST_COUNTER = '_Phantasmal_Creatures_Summon_Beast_freeCastCount';

// Disk-derived fixtures: JSON-clone per call so each cast sees fresh bytes (purity-checkable).
const freshSpell = disk => JSON.parse(JSON.stringify(disk));
// Player-scoped seeding helper mirroring the mock's store key shape `${name}::${key}`.
const seed = (who, key, val) => mem.set(`${who}::${key}`, val);
const psychPassive = () => JSON.parse(JSON.stringify(diskPsychic.automation));
const phantasmalPassive = () => JSON.parse(JSON.stringify(diskPhantasmal.automation));
// Spell Breaker runtime form = automationCollector.js:51-59 conversion of the disk row,
// mirrored exactly (disk 'passive_rule'+'effect' becomes the collector's typed passive).
const spellBreakerPassive = () => ({
  type: 'spell_breaker',
  name: diskSpellBreaker.name,
  spellLevel: diskSpellBreaker.automation.spellLevel || 1,
  alwaysPreparedSpells: diskSpellBreaker.automation.alwaysPreparedSpells || [],
  bonusActionSpells: diskSpellBreaker.automation.bonusActionSpells || [],
  dispelAbilityCheckBonus: diskSpellBreaker.automation.dispelAbilityCheckBonus || '',
  slotRetentionSpells: diskSpellBreaker.automation.slotRetentionSpells || [],
});
function makePlayerStats({ name = WIZARD, className = 'Wizard', passives = [] } = {}) {
  return {
    name,
    class: { name: className },
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { actions: [], bonusActions: [], specialActions: [], passives },
    hitPoints: 100,
  };
}

// Kill matrix (ANALYTIC declaration — mutants enumerated, killed by live assertion rows;
// no git-checkout mutation runs were performed):
//  drop cantrip early return — stamp leaks onto an IN-SCHOOL damaging cantrip -> T2
//  remove baseLevel stamp (cantrip + upcast)                                -> T2, T3
//  widen psychic gate (drop class / opt-in / damage / disk spellSchools)     -> T4 rows
//  retype _psychicSpellsOverride key                                        -> T4 on-row full-object toStrictEqual
//  drop normalizeCastingTime on Spell Breaker ('Action' miss)               -> T5
//  widen Spell Breaker to any spell                                         -> T5 off-spell row
//  mutate caller's spell in place instead of copy                           -> T1, T5, T6 purity rows
//  invert Bestial/Fey ternary                                               -> T6 (Bestial), T7 (Fey)
//  drop copy-before-mutating on the list append                             -> T7
//  drop the phantasmal includes-gate (off-list spell stamped)               -> T7 membership row
//  mis-write counter byte / falsify the log note / drop the plural arm      -> T8
//  same-name concentration recast wrongly breaks/sets or fails to pay       -> T9
//  _noConcentrationChoice leaks onto a paid recast                          -> T9 absence pin

describe('prepareSpellCast — modifiedSpell transform face (byte diffs, stamps, purity)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mem.clear();
    getCombatSummary.mockReturnValue(null);
    // Refuted-flag console.error silencer — the LOUDNESS itself (exact-of-1 + payload)
    // is owned by resource-flow's off-list row, not re-pinned here.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('T1: no modifier applies — fresh outer copy with shared inner bytes, input untouched (#1479 verdict); golden bare-stats cast refuses honestly, no crash', async () => {
    const spell = freshSpell(diskFireball);
    const snapshot = JSON.parse(JSON.stringify(spell));
    seed(WIZARD, 'spell_slots_level_3', 3);

    const result = await prepareSpellCast(spell, { slotLevel: 3 }, { playerName: WIZARD, playerStats: makePlayerStats(), campaignName: CAMPAIGN });

    expect(result.modifiedSpell).toStrictEqual(snapshot);           // byte-faithful, zero fabricated stamp keys
    expect(result.modifiedSpell).not.toBe(spell);                   // fresh outer
    expect(result.modifiedSpell.damage).toBe(spell.damage);         // shared inner (clone-vs-mutate verdict)
    expect(spell).toStrictEqual(snapshot);                          // input purity

    // golden unguarded-deref row (#1360 form): playerStats WITHOUT the spellAbilities
    // face at all (resource-flow B-never carries the face) — plain copy, slotless
    // refusal, no crash
    const bare = freshSpell(diskFireball);
    const r2 = await prepareSpellCast(bare, {}, { playerName: 'BareWizard', playerStats: { name: 'BareWizard', class: { name: 'Wizard' } }, campaignName: CAMPAIGN });
    expect(r2.modifiedSpell).toStrictEqual(bare);
    expect(r2.slotConsumed).toBe(false); // no spellAbilities, no store slots -> 0 available, honest false (no :0 swallow of the stamp: build still ships)
  });

  it('T2: cantrip short-circuit — {...spell, baseLevel:0} EARLY return precedes the stamp lane; an in-school damaging cantrip gets NO psychic override', async () => {
    const spell = freshSpell(diskMindSliver); // REAL disk lv0 Enchantment cantrip WITH Psychic damage — inside the passive's spellSchools
    const playerStats = makePlayerStats({ name: WARLOCK, className: 'Warlock', passives: [psychPassive()] });

    const result = await prepareSpellCast(spell, { slotLevel: 0 }, {
      playerName: WARLOCK, playerStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });

    // exact key-set: +baseLevel ONLY. A dropped early return WOULD stamp this row
    // (Warlock + passive + !!damage + Enchantment in spellSchools + opted-in) — the
    // old Eldritch Blast carrier could not: Evocation is off-school, so the school
    // gate denied the stamp even without the early return.
    expect(result.modifiedSpell).toStrictEqual({ ...spell, baseLevel: 0 });
    expect(result.metaCtx).toStrictEqual({ slotLevel: 0 }); // early-return envelope: no management keys ever written
  });

  it('T3: upcast level swap — level:5 + baseLevel:3 two-key byte diff; isUpcast WITHOUT upcastLevel ships byte-identical input', async () => {
    const spell = freshSpell(diskFireball);
    seed(WIZARD, 'spell_slots_level_5', 2);

    const up = await prepareSpellCast(spell, { slotLevel: 5 }, {
      playerName: WIZARD, playerStats: makePlayerStats(), campaignName: CAMPAIGN, isUpcast: true, upcastLevel: 5,
    });
    expect(up.modifiedSpell).toStrictEqual({ ...spell, level: 5, baseLevel: 3 }); // two-key diff, nothing else

    // falsy guard (`isUpcast && upcastLevel`, :1304): isUpcast:true yet no upcastLevel
    // -> effective level stays base, no swap keys (the payment face of this guard is
    // resource-flow's U-falsy-* rows; the upcast PAY census is its U-pay row)
    const noLevel = await prepareSpellCast(spell, { slotLevel: 3 }, {
      playerName: WIZARD, playerStats: makePlayerStats(), campaignName: CAMPAIGN, isUpcast: true,
    });
    expect(noLevel.modifiedSpell).toStrictEqual(spell);
  });

  it('T4: Psychic Spells stamp adds _psychicSpellsOverride ONLY on disk spellSchools; opt-out, non-Warlock, off-school, no-damage and missing-spellSchools deny (#1514)', async () => {
    const spell = freshSpell(diskWhispers); // lv1 Enchantment, Psychic damage on disk — inside the passive's spellSchools
    const warlockStats = makePlayerStats({ name: WARLOCK, className: 'Warlock', passives: [psychPassive()] });
    seed(WARLOCK, 'spell_slots_level_1', 2);

    const on = await prepareSpellCast(spell, { slotLevel: 1 }, {
      playerName: WARLOCK, playerStats: warlockStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(on.modifiedSpell).toStrictEqual({ ...spell, _psychicSpellsOverride: true }); // full byte-pin of the override set

    const off = await prepareSpellCast(spell, { slotLevel: 1 }, {
      playerName: WARLOCK, playerStats: warlockStats, campaignName: CAMPAIGN,
    });
    expect(off.modifiedSpell).toStrictEqual(spell); // opt-in gate: absent flag never stamps

    // class gate — synthetic combo (disk puts the passive on Warlock only) to isolate the Warlock check
    const wizardStats = makePlayerStats({ passives: [psychPassive()] });
    seed(WIZARD, 'spell_slots_level_1', 2);
    const wrongClass = await prepareSpellCast(spell, { slotLevel: 1 }, {
      playerName: WIZARD, playerStats: wizardStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(wrongClass.modifiedSpell).toStrictEqual(spell);
    // #1514 FIXED: producer-side school gate — iterate the disk row's automation.spellSchools
    // (REAL bytes ['enchantment','illusion'], lowercase) case-insensitively vs spell.school
    // (2024 spells.json stores capitalized schools; applyPsychicComponents precedent at
    // spellCastService/execution/index.js:193-195 lowercases both sides — house idiom reused).

    // DENY: Evocation Fireball damages but is OFF the disk spellSchools list.
    // Pre-fix capture: this row stamped _psychicSpellsOverride anyway (any-damage quirk).
    const fb = freshSpell(diskFireball2024);
    seed(WARLOCK, 'spell_slots_level_3', 1);
    const evocation = await prepareSpellCast(fb, { slotLevel: 3 }, {
      playerName: WARLOCK, playerStats: warlockStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(evocation.modifiedSpell).toStrictEqual(fb); // school gate: stamped key ABSENT, byte-identical

    // ALLOW: Illusion Phantasmal Killer (damaging, second school of the disk array) —
    // proves the gate ITERATES the row's spellSchools instead of hardcoding 'Enchantment'.
    const pk = freshSpell(diskPhantasmalKiller);
    seed(WARLOCK, 'spell_slots_level_4', 1);
    const illusion = await prepareSpellCast(pk, { slotLevel: 4 }, {
      playerName: WARLOCK, playerStats: warlockStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(illusion.modifiedSpell).toStrictEqual({ ...pk, _psychicSpellsOverride: true });

    // in-school WITHOUT damage denies (hasDamage arm still live beside the school arm):
    const cp = freshSpell(diskCharmPerson2024);
    seed(WARLOCK, 'spell_slots_level_1', 1);
    const noDamage = await prepareSpellCast(cp, { slotLevel: 1 }, {
      playerName: WARLOCK, playerStats: warlockStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(noDamage.modifiedSpell).toStrictEqual(cp);

    // passive stripped of spellSchools (builder default [] per automationInfoBuilder
    // psionic.js:11) -> empty iteration -> deny, never a free pass:
    const noSchools = psychPassive(); delete noSchools.spellSchools;
    const noSchoolsStats = makePlayerStats({ name: WARLOCK, className: 'Warlock', passives: [noSchools] });
    seed(WARLOCK, 'spell_slots_level_1', 1);
    const bare = await prepareSpellCast(freshSpell(diskWhispers), { slotLevel: 1 }, {
      playerName: WARLOCK, playerStats: noSchoolsStats, campaignName: CAMPAIGN, usePsychicDamage: true,
    });
    expect(bare.modifiedSpell).toStrictEqual(diskWhispers);
  });

  it('T5: Spell Breaker swaps Action Dispel Magic to 1 bonus action (case-normalized disk byte); off-spell deny; input never mutated', async () => {
    const passives = [spellBreakerPassive()];
    const dispel = freshSpell(diskDispel);

    const first = await prepareSpellCast(dispel, { slotLevel: 3 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives }), campaignName: CAMPAIGN,
    });
    expect(first.modifiedSpell).toStrictEqual({ ...dispel, casting_time: '1 bonus action' }); // single-key diff; disk 'Action' normalized through REAL castingTimeUtils

    const fb = freshSpell(diskFireball);
    const fireball = await prepareSpellCast(fb, { slotLevel: 3 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives }), campaignName: CAMPAIGN,
    });
    expect(fireball.modifiedSpell).toStrictEqual(fb); // name gate: nothing else swaps

    expect(dispel).toStrictEqual(freshSpell(diskDispel)); // the swap mutates the COPY, never the caller's row
  });

  it('T6: Phantasmal free cast stamps school + flags with pure bytes; halvesHp is !!-coerced, never omitted', async () => {
    const spell = freshSpell(diskBeast);
    const snapshot = JSON.parse(JSON.stringify(spell));
    seed(WIZARD, PHANTASMAL_BEAST_COUNTER, 1); // ARMED byte — the payment is proven by the
    // list (perSpellFreeCastAvailable FREE_CAST_CHECKS), not just asserted by the param;
    // consume therefore LANDS (1->0), which a pre-spent-0 silence would conceal.

    const result = await prepareSpellCast(spell, { slotLevel: 2 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives: [phantasmalPassive()] }), campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(result.modifiedSpell).toStrictEqual({ ...snapshot, school: 'Illusion', _phantasmalCreatures: true, _phantasmalHalvesHp: true }); // 3-key diff: Conjuration -> Illusion + 2 stamps
    expect(result.modifiedSpell.duration).toBe('Concentration, up to 1 hour'); // duration text is carried, never arithmetic-on-text (no game timers)
    expect(spell).toStrictEqual(snapshot); // input purity: the stamp mutates the copy only
    expect(result.freeCastUsed).toBe(true); // list-backed: the intersection sails
    expect(setRuntimeValue.mock.calls).toEqual([
      [WIZARD, PHANTASMAL_BEAST_COUNTER, 0, CAMPAIGN], // consume decrement lands (armed 1 -> spent 0); the free lane pays NO slot
      [WIZARD, PHANTASMAL_LIST, ['Bestial Spirit'], CAMPAIGN], // Bestial ternary arm + summoned-creature ledger stamp
    ]);

    // halvesHp falsy arm: !!coerces to FALSE (key present) — never undefined
    const lenient = JSON.parse(JSON.stringify(diskPhantasmal.automation));
    lenient.halvesHp = false;
    seed(WIZARD, PHANTASMAL_BEAST_COUNTER, 1); // re-arm for the second byte row
    const r2 = await prepareSpellCast(spell, { slotLevel: 2 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives: [lenient] }), campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(r2.modifiedSpell._phantasmalHalvesHp).toBe(false);
    expect(r2.modifiedSpell._phantasmalCreatures).toBe(true);
    expect(r2.freeCastUsed).toBe(true);
  });

  it('T7: summoned-creature ledger — Fey ternary arm appends onto a COPY, dedup arm never re-writes, off-list spell is never stamped', async () => {
    // seeded store: Summon Fey appends onto a COPY — written array is a new ref, list grows to both spirits
    const seeded = ['Bestial Spirit'];
    seed(WIZARD, PHANTASMAL_LIST, seeded);
    seed(WIZARD, '_Phantasmal_Creatures_Summon_Fey_freeCastCount', 1); // armed — consume lands 1->0
    await prepareSpellCast(freshSpell(diskFey), { slotLevel: 4 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives: [phantasmalPassive()] }), campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(setRuntimeValue.mock.calls).toEqual([
      [WIZARD, '_Phantasmal_Creatures_Summon_Fey_freeCastCount', 0, CAMPAIGN],
      [WIZARD, PHANTASMAL_LIST, ['Bestial Spirit', 'Fey Spirit'], CAMPAIGN], // Fey ternary arm; full-array byte, not arrayContaining
    ]);
    expect(setRuntimeValue.mock.calls[1][2]).not.toBe(seeded); // copy-before-mutating (store short-circuits identical refs)

    // dedup guard: already-listed creature writes NOTHING to the list (counter still pays)
    vi.clearAllMocks();
    seed(WIZARD, PHANTASMAL_LIST, ['Bestial Spirit']);
    seed(WIZARD, PHANTASMAL_BEAST_COUNTER, 1);
    await prepareSpellCast(freshSpell(diskBeast), { slotLevel: 2 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives: [phantasmalPassive()] }), campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(setRuntimeValue.mock.calls).toEqual([[WIZARD, PHANTASMAL_BEAST_COUNTER, 0, CAMPAIGN]]); // list-dark: dedup arm never re-writes

    // membership gate (:1236 includes-check): Fireball is NOT a phantasmal freeCastSpell —
    // passive present + flag set, the stamp lane still denies (school stays Evocation, no
    // phantasmal keys) and the cast pays normally. The REFUTED-LOUD console.error itself is
    // owned by resource-flow's off-list row (exact-of-1 + payload) — not re-pinned here.
    vi.clearAllMocks();
    seed(WIZARD, 'spell_slots_level_3', 2);
    const plain = freshSpell(diskFireball);
    const paid = await prepareSpellCast(plain, { slotLevel: 3 }, {
      playerName: WIZARD, playerStats: makePlayerStats({ passives: [phantasmalPassive()] }), campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(paid.modifiedSpell).toStrictEqual(plain); // no phantasmal keys — kills a dropped includes-gate
    expect(paid.slotConsumed).toBe(true);
    expect(paid.freeCastUsed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([[WIZARD, 'spell_slots_level_3', 1, CAMPAIGN]]); // the slot PAYS; no counter/list writes
  });

  it('T8: per-spell free-cast counter — absent counter ARMS from usesMax, consume writes 0, and the log note carries the exact plural-at-zero byte', async () => {
    const stats = makePlayerStats({ passives: [phantasmalPassive()] });
    seed(WIZARD, PHANTASMAL_LIST, ['Bestial Spirit']); // keep list ledger silent (dedup arm)
    // counter ABSENT (beforeEach cleared the store): stored undefined -> validator ARMS
    // from usesMax(1) (fix#341(a): the list, not the param, makes this cast free) ->
    // consume writes 0. Null coalesces through the SAME `stored != null` branch (:597)
    // and the gate-level absent==null byte is oracle-pinned (isFreeCastAuthorized gate #6).
    const result = await prepareSpellCast(freshSpell(diskBeast), { slotLevel: 2 }, {
      playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN, freeCastAuthorized: true,
    });
    expect(result.freeCastUsed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[WIZARD, PHANTASMAL_BEAST_COUNTER, 0, CAMPAIGN]]); // full census: counter only, no slot write
    const [logCampaign, entry] = addEntry.mock.calls[0];
    expect(logCampaign).toBe(CAMPAIGN);
    const { timestamp, ...rest } = entry;
    expect(Number.isInteger(timestamp) && timestamp > 0).toBe(true);
    expect(rest).toStrictEqual({
      type: 'ability_use',
      characterName: WIZARD,
      abilityName: 'Phantasmal Creatures', // disk passive has no .name -> PER_SPELL_CAST_GRANTS fallback byte (identical to the feature name)
      spellName: 'Summon Beast',
      note: 'Phantasmal Creatures free cast of Summon Beast — spectral, half HP, no spell slot consumed. 0 free casts of Summon Beast remaining until your next Long Rest.', // plural at 0: remaining === 1 ? '' : 's'
    });
  });

  it('T9: same-name concentration recast is inert — no break, no set, recast still pays, byte-pure spell, no cla138 stamp leak onto the paid cast', async () => {
    const cs = { creatures: [{ name: WIZARD, concentration: { spell: 'Spiritual Weapon', dc: 10 } }] };
    getCombatSummary.mockReturnValue(cs);
    seed(WIZARD, 'spell_slots_level_2', 1);
    const spell = freshSpell(diskSpiritualWeapon);

    const result = await prepareSpellCast(spell, { slotLevel: 2 }, {
      playerName: WIZARD, playerStats: makePlayerStats(), campaignName: CAMPAIGN,
    });

    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(result.metaCtx.shouldSetConcentration).toBe(false); // recast fall-through arm: neither replace nor fresh
    expect(result.metaCtx.oldConcentrationSpell).toBeNull();
    expect(result.slotConsumed).toBe(true);                    // inert recast still pays its slot
    expect(result.modifiedSpell).toStrictEqual(spell);         // recast pays: concentration/duration bytes untouched
    expect(result.modifiedSpell).not.toBe(spell);              // and still ships a fresh copy
    expect('_noConcentrationChoice' in result.modifiedSpell).toBe(false); // cla138 quirk cannot leak onto a paid cast
  });
});