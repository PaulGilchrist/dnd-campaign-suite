// @maintained-by-ai 2026-12-12
// ---------------------------------------------------------------------------
// isFreeCastAuthorized — GENERIC ORACLE lane of the free-cast family: the gate
// DECISIONS of the FREE_CAST_CHECKS scan (spellPreparationService.js). REAL
// returns a BARE BOOLEAN (true ALLOW / false DENY — no {authorized, reason}
// object; DENY reasons are distinguishable only via the runtime READ ledger).
// The oracle is READ-ONLY: zero writes, zero logs, no timers; inputs immutable.
//
// OWNERSHIP MAP (do-not-duplicate; siblings own these faces, cited not regrown):
//   #1  NR list + Bewitching latch decisions ....................... HERE
//   #2  _telekineticMasterFreeCast stamp authorize face ............ HERE
//       (_ritualOnly face -> ritualOnly sibling; stamp producer ->
//        spellCalc2024-telekinetic-master sibling; consume half ->
//        uncovered.prepareSpellCast TK1)
//   #3  Mastery + Signature faces -> spellMasteryPayment CLA-323 /
//       signatureUpcastPayment CLA-312 (the Divination Savant selection face
//       was removed un-backed — owner ruling 2026-12-14: both classes.json
//       Savant rows grant spellbook COPY only, never a free cast)
//   #4  arcanum DECISIVE tri-state (decide-and-halt vs fall-through)  HERE
//       (per-level key select -> mysticArcanum sibling; counter cap/rollback
//        -> incrementFreeCastResource sibling)
//   #5  Ritual Adept -> ritualAdept sibling
//   #6  Phantasmal Creatures per-spell counters .................... HERE
//   #7  Shadow Arts per-spell counters -> shadowArts sibling
//   #8  actions-lane scan HALT via the Shadow Touched disk row +
//       gate-precedence law ........................................ HERE
//       (uses_expression/bonus/special LOOP mechanics ->
//        uncovered.isFreeCastAuthorized sibling L1-L6; FT-070 latch
//        consume/rollback -> shadowTouched sibling; Find Steed -> cla130;
//        Fey face -> cla138)
//   #9  WGB latch decision (both spell names; disk entry alone inert)  HERE
//       (interleave order vs #10/#12 -> uncovered sibling L4)
//   #11 Mantle of Majesty buff decision ........................... HERE
//       (activation handler -> spellCastHandler.majesty sibling)
//   #13 Aura of Vitality: campaign-tier bucket law + case-INSENSITIVE
//       spell-name gate (the table's SECOND after the #9 WGB fold —
//       fixpass#61-census triage) ................................. HERE
//       (once-per-turn latch + claim seam ->
//        auraOfVitalityFreeRecastLatch sibling)
//   #14 concentration recast table face ........................... HERE
//       (prepareSpellCast concentration management ->
//        spellPreparationService.test.js)
//   default deny / bare-boolean contract / anonymous-entry crash twin  HERE
//
// Store-read TIER ARITY (every read carries campaignName) is locked at SOURCE
// level by spellPreparationService.arity-unify.test.js — not re-pinned per row
// here, EXCEPT where the tier IS the behavior: gate #13 reads targetEffects at
// the literal 'campaign' tier (CAMPAIGN_KEYS[0]; #1528 owner verdict — the
// producer registerTargetEffect writes there, the owner connects via te.target;
// a playerName-tier read would hit a store no producer writes).
//
// FIXTURES: disk-derived, drift-throw at load (no fabricated names):
//   2024 classes.json — Wizard 'Phantasmal Creatures', Bard 'Mantle of
//   Majesty', Cleric "War God's Blessing"; 2024 feats.json — 'Shadow Touched'
//   perSpellTracking Invisibility row. Spell census (both rulesets) below.
// MOCKS: exact boundary mocks of the service's 7 imports (castingTimeUtils is
//   pure and runs REAL); the unit under test is NEVER mocked. Store boundary
//   faithful: absent -> undefined, stored null -> null.
// Campaign lockdown: 'test-campaign' only.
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

function diskFeature(classes, className, featureName) {
  const cls = classes.find(c => c.name === className);
  if (!cls) throw new Error(`disk drift: class ${className} absent from disk`);
  const lanes = [...(cls.majors || []).flatMap(m => (m.features || [])), ...(cls.class_levels || []).flatMap(cl => cl.features || [])];
  const feat = lanes.find(f => f.name === featureName);
  if (!feat) throw new Error(`disk drift: feature ${featureName} absent under ${className}`);
  return feat;
}

const phantasmalFeature = diskFeature(classes2024, 'Wizard', 'Phantasmal Creatures');
const mantleFeature = diskFeature(classes2024, 'Bard', 'Mantle of Majesty');
const wgbFeature = diskFeature(classes2024, 'Cleric', "War God's Blessing");
if (phantasmalFeature.automation?.type !== 'phantasmal_creatures'
  || JSON.stringify(phantasmalFeature.automation.freeCastSpells) !== '["Summon Beast","Summon Fey"]'
  || phantasmalFeature.automation.usesMax !== 1 || phantasmalFeature.automation.recharge !== 'long_rest') {
  throw new Error('disk drift: Wizard>Illusionist Phantasmal Creatures automation changed — re-read the row and update this lane');
}
if (mantleFeature.automation?.type !== 'free_spell' || mantleFeature.automation.spell !== 'Command'
  || mantleFeature.automation.freeCasts !== 'at_will_while_active') {
  throw new Error('disk drift: Mantle of Majesty automation changed — majesty handler cites this lane');
}
if (JSON.stringify(wgbFeature.automation?.spell) !== '["Shield of Faith","Spiritual Weapon"]'
  || wgbFeature.automation?.recharge !== 'short_or_long_rest') {
  throw new Error("disk drift: War God's Blessing automation changed — re-read the Cleric War Domain major row");
}
const shadowTouchedFeat = feats2024.find(f => f.name === 'Shadow Touched'
  && (f.benefits || []).some(b => JSON.stringify(b.automation?.spell) === '["Invisibility"]' && b.automation?.perSpellTracking === true));
if (!shadowTouchedFeat) throw new Error('disk drift: Shadow Touched perSpellTracking Invisibility row absent from 2024 feats.json');

// Spell existence census (both rulesets; fabrication ban): every spell cast
// below is a REAL disk row at the pinned level.
const SPELL_CENSUS = {
  Fireball: { rules: 'both', level: 3 },
  Shield: { rules: 'both', level: 1 },
  Command: { rules: 'both', level: 1 },
  'Shield of Faith': { rules: 'both', level: 1 },
  'Misty Step': { rules: 'both', level: 2 },
  'Warding Bond': { rules: 'both', level: 2 },
  'Detect Thoughts': { rules: 'both', level: 2 },
  Invisibility: { rules: 'both', level: 2 },
  'Spiritual Weapon': { rules: 'both', level: 2 },
  Eyebite: { rules: 'both', level: 6 },
  Shapechange: { rules: 'both', level: 9 },
  Telekinesis: { rules: 'both', level: 5 },
  'Aura of Vitality': { rules: '2024', level: 3 },
  'Summon Beast': { rules: '2024', level: 2 },
  'Summon Fey': { rules: '2024', level: 4 },
};
for (const [name, spec] of Object.entries(SPELL_CENSUS)) {
  const in5e = spells5e.find(s => s.name === name);
  const in2024 = spells2024.find(s => s.name === name);
  const ok = (spec.rules === 'both') ? (in5e?.level === spec.level && in2024?.level === spec.level)
    : (spec.rules === '2024' ? in2024?.level === spec.level : in5e?.level === spec.level);
  if (!ok) throw new Error(`disk drift: spell census '${name}' (${spec.rules} lv${spec.level}) changed — re-read spells.json rows`);
}
// FREE_CAST_ENTRY_TYPES parent-name census (crash-twin guard source): every disk
// automation row dispatched by the oracle scan must arrive with a feature name
// byte, so the anonymous-entry TypeError below can never fire in production.
const FREE_CAST_ENTRY_TYPES = ['free_spell', 'fey_reinforcements', 'misty_wanderer', 'dragon_companion'];
let diskEntryCount = 0;
for (const [classes, tag] of [[classes2024, '2024'], [classes5e, '5e']]) {
  for (const c of classes) {
    const features = [...(c.majors || []).flatMap(m => m.features || []), ...(c.class_levels || []).flatMap(cl => cl.features || [])];
    for (const f of features) {
      for (const auto of (Array.isArray(f.automation) ? f.automation : [f.automation].filter(Boolean))) {
        if (FREE_CAST_ENTRY_TYPES.includes(auto.type)) { diskEntryCount++; if (typeof f.name !== 'string' || !f.name) throw new Error(`disk drift: unnamed ${auto.type} parent under ${c.name} (${tag})`); }
      }
    }
  }
}
if (diskEntryCount === 0) throw new Error('disk drift: FREE_CAST_ENTRY_TYPES census found no automation rows');

// ── Mock census: exact-of-6 boundary mocks of the 7 imports (castingTimeUtils REAL) ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const setRuntimeValue = vi.fn((_name, key, value) => { mem.set(key, value); });
  const getRuntimeValue = vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined));
  // Real import of the service (:1); never reached by the oracle lanes (no
  // prepareSpellCast, no AoV spell cast) — present so the mock mirrors the
  // module's real export surface.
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

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { isFreeCastAuthorized } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, __mem as mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addEntry } from '../../../services/ui/logService.js';

// Faithful fixtures: disk automation deep-cloned with its REAL parent feature
// name stamped by the sheet flattener contract (collectAutomationActions
// consumers key on entry.name).
function diskPassive() {
  return { ...JSON.parse(JSON.stringify(phantasmalFeature.automation)), name: phantasmalFeature.name };
}
function shadowTouchedEntry() {
  const auto = JSON.parse(JSON.stringify(shadowTouchedFeat.benefits.find(b => b.automation?.perSpellTracking).automation));
  return { ...auto, name: shadowTouchedFeat.name };
}
function makePlayerStats(overrides = {}) {
  return {
    name: CASTER,
    class: { name: 'Wizard' },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    ...overrides,
  };
}
const perSpellKey = (prefix, spell) => `_${prefix}_${spell.replace(/\s+/g, '_')}_freeCastCount`;

beforeEach(() => {
  vi.clearAllMocks();
  mem.clear();
  getCombatSummary.mockReturnValue(null);
  addEntry.mockReturnValue(Promise.resolve({}));
});

describe('isFreeCastAuthorized — default deny: bare boolean, sync, zero writes, no combat-data consult off-table', () => {
  it('empty wizard across all gates returns exactly false and mutates nothing', () => {
    const stats = makePlayerStats();
    const frozen = JSON.parse(JSON.stringify(stats));

    const verdict = isFreeCastAuthorized(CASTER, 'Fireball', 3, stats, CAMPAIGN);

    expect(verdict).toBe(false);                      // bare ALLOW/DENY byte: never undefined/null/object
    expect(verdict instanceof Promise).toBe(false);  // the oracle is synchronous
    expect(isFreeCastAuthorized.length).toBe(5);
    expect(setRuntimeValue).not.toHaveBeenCalled();   // oracle never writes
    expect(addEntry).not.toHaveBeenCalled();          // oracle never logs
    expect(stats).toEqual(frozen);                    // purity: inputs immutable
    expect(getCombatSummary).not.toHaveBeenCalled(); // gate #14 consults combat data only for its 3 recast-table spells
  });
});

describe('isFreeCastAuthorized — gate #1 runtime selections: Natural Recovery list and Bewitching latch', () => {
  it('authorizes listed spells only, case-exact', () => {
    mem.set('naturalRecoveryFreeCast', ['Fireball', 'Detect Thoughts']);
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false); // exact-name gate
    expect(isFreeCastAuthorized(CASTER, 'Lightning Bolt', 3, makePlayerStats(), CAMPAIGN)).toBe(false);
  });

  it('Bewitching Magic latches Misty Step only while flag is true; false/null/absent coalesce to identical DENY', () => {
    mem.set('_Bewitching_Magic_freeCast', true);
    expect(isFreeCastAuthorized(CASTER, 'Misty Step', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false); // name gate even with flag armed
    for (const falsy of [false, null]) {
      mem.set('_Bewitching_Magic_freeCast', falsy);
      expect(isFreeCastAuthorized(CASTER, 'Misty Step', 2, makePlayerStats(), CAMPAIGN)).toBe(false);
    }
    mem.delete('_Bewitching_Magic_freeCast');
    expect(isFreeCastAuthorized(CASTER, 'Misty Step', 2, makePlayerStats(), CAMPAIGN)).toBe(false);
  });
});

describe('isFreeCastAuthorized — gate #2 Telekinetic Master stamp (producer owned by spellCalc2024-telekinetic-master; consume half by uncovered.prepareSpellCast TK1)', () => {
  it('stamped Telekinesis casts free with no counter to exhaust; unstamped row falls through to default deny', () => {
    const stamped = makePlayerStats({ spellAbilities: { spells: [{ name: 'Telekinesis', level: 5, _telekineticMasterFreeCast: true }] } });
    expect(isFreeCastAuthorized(CASTER, 'Telekinesis', 5, stamped, CAMPAIGN)).toBe(true);
    const unstamped = makePlayerStats({ spellAbilities: { spells: [{ name: 'Telekinesis', level: 5 }] } });
    expect(isFreeCastAuthorized(CASTER, 'Telekinesis', 5, unstamped, CAMPAIGN)).toBe(false);
  });
});

describe('isFreeCastAuthorized — gate #4 Mystic Arcanum DECISIVE tri-state (key select owned by mysticArcanum sibling)', () => {
  it('known arcanum decides and HALTS the scan: fresh allows, spent-0 denies even against gate #14 that would allow (control proves #14 live), out-of-range level denies, unknown spell falls through', () => {
    const stats = makePlayerStats({ class: { name: 'Wizard', arcanums: ['Shapechange'] } });
    expect(isFreeCastAuthorized(CASTER, 'Shapechange', 9, stats, CAMPAIGN)).toBe(true); // absent counter ?? 1 fresh
    // DECISIVE spent-0 suppresses gate #14 recast that WOULD allow (control proves #14 live)
    mem.set('mysticArcanumLevel9', 0);
    getCombatSummary.mockReturnValue({ creatures: [{ name: CASTER, concentration: { spell: 'Shapechange' } }] });
    expect(isFreeCastAuthorized(CASTER, 'Shapechange', 9, stats, CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'Shapechange', 9, makePlayerStats(), CAMPAIGN)).toBe(true); // control: no arcanum -> gate #14 allows
    getCombatSummary.mockReturnValue(null);
    // out-of-range slot on a known arcanum: decisive false below lv6
    expect(isFreeCastAuthorized(CASTER, 'Shapechange', 5, stats, CAMPAIGN)).toBe(false);
    // non-arcanum spell: #4 falls through, scan continues to gate #6 (phantasmal allows)
    const phant = makePlayerStats({ automation: { actions: [], bonusActions: [], specialActions: [], passives: [diskPassive()] } });
    expect(isFreeCastAuthorized(CASTER, 'Summon Beast', 2, phant, CAMPAIGN)).toBe(true);
  });
});

describe('isFreeCastAuthorized — gate #6 Phantasmal Creatures per-spell counters (disk row)', () => {
  const withPassive = () => makePlayerStats({ automation: { actions: [], bonusActions: [], specialActions: [], passives: [diskPassive()] } });

  it('listed spells allow fresh (absent and null are the SAME fresh byte); spent-0 denies its own spell only; off-list and passive-absent deny', () => {
    expect(isFreeCastAuthorized(CASTER, 'Summon Beast', 2, withPassive(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Summon Fey', 4, withPassive(), CAMPAIGN)).toBe(true);
    mem.set(perSpellKey('Phantasmal_Creatures', 'Summon Beast'), null);
    expect(isFreeCastAuthorized(CASTER, 'Summon Beast', 2, withPassive(), CAMPAIGN)).toBe(true); // null = fresh (LR re-arm byte)
    mem.set(perSpellKey('Phantasmal_Creatures', 'Summon Beast'), 0);
    mem.set(perSpellKey('Phantasmal_Creatures', 'Summon Fey'), 1);
    expect(isFreeCastAuthorized(CASTER, 'Summon Beast', 2, withPassive(), CAMPAIGN)).toBe(false); // spent strict >0
    expect(isFreeCastAuthorized(CASTER, 'Summon Fey', 4, withPassive(), CAMPAIGN)).toBe(true);    // per-spell independence
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, withPassive(), CAMPAIGN)).toBe(false);     // off-list
    expect(isFreeCastAuthorized(CASTER, 'Summon Beast', 2, makePlayerStats(), CAMPAIGN)).toBe(false); // no passive
  });
});

describe('isFreeCastAuthorized — gate #8 actions-lane scan HALT via the Shadow Touched disk row (loop mechanics owned by uncovered sibling; FT-070 latch ledgers by shadowTouched sibling)', () => {
  it('gate #1 NR allow outranks a spent gate #8 entry (counter never consulted); alone, the spent per-spell counter HALTS the whole scan at its own read — gates #9-#14 stay dark', () => {
    const stats = makePlayerStats({ automation: { actions: [shadowTouchedEntry()], bonusActions: [], specialActions: [], passives: [] } });
    mem.set(perSpellKey('Shadow_Touched', 'Invisibility'), 0);

    // Precedence law: an earlier gate's allow wins without consulting the spent counter.
    mem.set('naturalRecoveryFreeCast', ['Invisibility']);
    expect(isFreeCastAuthorized(CASTER, 'Invisibility', 2, stats, CAMPAIGN)).toBe(true);
    expect(getRuntimeValue).not.toHaveBeenCalledWith(CASTER, perSpellKey('Shadow_Touched', 'Invisibility'), CAMPAIGN);

    // Halt law: with no earlier grant, the spent counter is the deciding read and its
    // explicit-false halts the whole scan (read-before-verdict: last read IS the counter).
    mem.delete('naturalRecoveryFreeCast');
    vi.clearAllMocks();
    expect(isFreeCastAuthorized(CASTER, 'Invisibility', 2, stats, CAMPAIGN)).toBe(false);
    const reads = getRuntimeValue.mock.calls;
    expect(reads[reads.length - 1]).toEqual([CASTER, perSpellKey('Shadow_Touched', 'Invisibility'), CAMPAIGN]);
    expect(getCombatSummary).not.toHaveBeenCalled(); // scan stopped before gate #14
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('isFreeCastAuthorized — gate #9 War God\'s Blessing latch decision (interleave order owned by uncovered sibling L4)', () => {
  it('flag authorizes exactly Shield of Faith and Spiritual Weapon; the disk free_spell entry alone grants nothing (uses-less entry is inert — the buff latch is the grant)', () => {
    mem.set('_War_Gods_Blessing_active', true);
    expect(isFreeCastAuthorized(CASTER, 'Shield of Faith', 1, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Spiritual Weapon', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false); // spell gate even armed

    mem.delete('_War_Gods_Blessing_active');
    const wgbEntry = { ...JSON.parse(JSON.stringify(wgbFeature.automation)), name: wgbFeature.name };
    const stats = makePlayerStats({ automation: { actions: [wgbEntry], bonusActions: [], specialActions: [], passives: [] } });
    expect(isFreeCastAuthorized(CASTER, 'Spiritual Weapon', 2, stats, CAMPAIGN)).toBe(false); // entry lacks uses -> recharge gate inert; the buff flag is the grant
  });

  // fixpass#61-census triage (adjacent case-strict list, ⚠ item): #1385 family
  // idiom — the gate layer admits case-drifted spell names (tryGateSpell
  // lowercases for the gate-map lookup; pending/rows preserve the RAW casing),
  // so the WGB authorization verdict must NOT be casing-dependent. Constants
  // stay disk-canonical PascalCase; the comparison folds BOTH sides
  // (massHealSpellFactory.js:32-38 precedent). Empirical red pre-fix: every
  // drifted casing below DENIED while the canonical control was admitted.
  it('case-drift casings of BOTH WGB spell names are admitted identically — the verdict is casing-invariant; off-list names stay denied at any casing', () => {
    mem.set('_War_Gods_Blessing_active', true);
    // Spiritual Weapon (disk lv2): canonical control + drifted lowercase + drifted UPPER
    expect(isFreeCastAuthorized(CASTER, 'Spiritual Weapon', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'spiritual weapon', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'SPIRITUAL WEAPON', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    // Shield of Faith (disk lv1): canonical control + drifted lowercase + drifted UPPER
    expect(isFreeCastAuthorized(CASTER, 'Shield of Faith', 1, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'shield of faith', 1, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'SHIELD OF FAITH', 1, makePlayerStats(), CAMPAIGN)).toBe(true);
    // the spell gate stays decisive: an off-list name is denied at ANY casing
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false);
  });
});

describe('isFreeCastAuthorized — gate #11 Mantle of Majesty buff decision (activation handler owned by spellCastHandler.majesty)', () => {
  it('grants Command only: active buff allow, absent deny, case-exact buff-name match, off-spell deny', () => {
    mem.set('activeBuffs', [{ name: mantleFeature.name }]);
    expect(isFreeCastAuthorized(CASTER, 'Command', 1, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, makePlayerStats(), CAMPAIGN)).toBe(false);
    mem.set('activeBuffs', [{ name: 'mantle of majesty' }]);
    expect(isFreeCastAuthorized(CASTER, 'Command', 1, makePlayerStats(), CAMPAIGN)).toBe(false); // case-exact name gate
    mem.delete('activeBuffs');
    expect(isFreeCastAuthorized(CASTER, 'Command', 1, makePlayerStats(), CAMPAIGN)).toBe(false);
  });
});

describe('isFreeCastAuthorized — recharge-channel honesty: uses-present + UNDECLARED-recharge entries stay counter-dark (fixpass#1186 — the Wild Companion / Mantle of Majesty phantom-pool face)', () => {
  it('the post-#1186 builder shape (uses:1, uses_expression:"", recharge:"") authorizes NOTHING through the counter channel; the SAME entry with a DECLARED recharge grants — declared pools ride, fabricated pools are dead', () => {
    // Census (fixpass#1186 S115): the retired builder tail (spell.js
    // free_spell) fabricated recharge 'long_rest' on counter-less disk rows,
    // minting a phantom free-cast pool at the :103 gate. Wild Companion's
    // book text pays a slot/Wild Shape use; Mantle of Majesty's free Command
    // is activation + at-will-while-active (gate #11 above) — neither ships
    // a pool. The honest-absence builder shape keeps the channel dark; a
    // DECLARED recharge still grants off the fresh counter.
    const statsWith = (recharge) => makePlayerStats({
      automation: {
        actions: [{ type: 'free_spell', name: 'Counter-less Feature', spell: 'Fireball', uses: 1, uses_expression: '', usesMax: 1, recharge }],
        bonusActions: [], specialActions: [], passives: [],
      },
    });
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, statsWith(''), CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, statsWith('long_rest'), CAMPAIGN)).toBe(true);
    expect(setRuntimeValue).not.toHaveBeenCalled(); // oracle never writes
    expect(addEntry).not.toHaveBeenCalled();        // oracle never logs
  });
});

describe('isFreeCastAuthorized — gate #13 Aura of Vitality: campaign-tier bucket law + case-INSENSITIVE spell gate (latch + claim seam owned by auraOfVitalityFreeRecastLatch sibling)', () => {
  it('caster-owned aura row allows (case-insensitive name — the table\'s second after the #9 WGB fold); wrong target and empty bucket deny; the bucket is read at the literal "campaign" tier, never the playerName tier, and never written', () => {
    mem.set('targetEffects', [{ effect: 'aura_of_vitality', target: CASTER }]);
    expect(isFreeCastAuthorized(CASTER, 'Aura of Vitality', 3, makePlayerStats(), CAMPAIGN)).toBe(true);
    // Tier law: EXACTLY-ONE read of the bucket per cast, at the store's declared
    // campaign tier (CAMPAIGN_KEYS[0]; producer registerTargetEffect writes
    // there) — a playerName-tier read would hit a store no producer writes.
    expect(getRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')).toEqual([['campaign', 'targetEffects', CAMPAIGN]]);
    expect(isFreeCastAuthorized(CASTER, 'Aura Of Vitality', 3, makePlayerStats(), CAMPAIGN)).toBe(true); // toLowerCase quirk byte
    mem.set('targetEffects', [{ effect: 'aura_of_vitality', target: 'Someone Else' }]);
    expect(isFreeCastAuthorized(CASTER, 'Aura of Vitality', 3, makePlayerStats(), CAMPAIGN)).toBe(false); // te.target must equal the caster
    mem.delete('targetEffects');
    expect(isFreeCastAuthorized(CASTER, 'Aura of Vitality', 3, makePlayerStats(), CAMPAIGN)).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled(); // oracle never writes te
  });
});

describe('isFreeCastAuthorized — gate #14 concentration recast table (management owned by spellPreparationService.test.js)', () => {
  const cs = conc => ({ creatures: [{ name: CASTER, concentration: conc }] });

  it('all three table spells recast free while concentrating on themselves; other concentration, non-table self-concentration, null concentration, lowercase name and null summary deny', () => {
    getCombatSummary.mockReturnValue(cs({ spell: 'Eyebite' }));
    expect(isFreeCastAuthorized(CASTER, 'Eyebite', 6, makePlayerStats(), CAMPAIGN)).toBe(true);
    expect(getCombatSummary).toHaveBeenCalledWith(CAMPAIGN); // campaign plumbed into the recast read
    getCombatSummary.mockReturnValue(cs({ spell: 'Spiritual Weapon' }));
    expect(isFreeCastAuthorized(CASTER, 'Spiritual Weapon', 2, makePlayerStats(), CAMPAIGN)).toBe(true);
    getCombatSummary.mockReturnValue(cs({ spell: 'Shapechange' }));
    expect(isFreeCastAuthorized(CASTER, 'Shapechange', 9, makePlayerStats(), CAMPAIGN)).toBe(true);
    getCombatSummary.mockReturnValue(cs({ spell: 'Warding Bond' }));
    expect(isFreeCastAuthorized(CASTER, 'Eyebite', 6, makePlayerStats(), CAMPAIGN)).toBe(false); // concentrating on other
    expect(isFreeCastAuthorized(CASTER, 'Warding Bond', 2, makePlayerStats(), CAMPAIGN)).toBe(false); // a NON-TABLE spell concentrating on ITSELF is not free — the table gate is decisive
    getCombatSummary.mockReturnValue(cs(null));
    expect(isFreeCastAuthorized(CASTER, 'Eyebite', 6, makePlayerStats(), CAMPAIGN)).toBe(false);
    getCombatSummary.mockReturnValue(cs({ spell: 'Eyebite' }));
    expect(isFreeCastAuthorized(CASTER, 'eyebite', 6, makePlayerStats(), CAMPAIGN)).toBe(false); // case-exact table
    getCombatSummary.mockReturnValue(null);
    expect(isFreeCastAuthorized(CASTER, 'Eyebite', 6, makePlayerStats(), CAMPAIGN)).toBe(false); // null-summary guard
  });
});

describe('isFreeCastAuthorized — golden crash-twin: anonymous free_spell entry (contract census guards production)', () => {
  it('nameless entry throws TypeError verbatim with console untouched — every disk FREE_CAST_ENTRY_TYPES parent is named (census at load), so producers must carry the name byte', () => {
    const anonymous = { type: 'free_spell', spell: 'Fireball' }; // sheet-flattener contract violation
    const stats = makePlayerStats({ automation: { actions: [anonymous], bonusActions: [], specialActions: [], passives: [] } });
    expect(() => isFreeCastAuthorized(CASTER, 'Fireball', 3, stats, CAMPAIGN)).toThrow(TypeError); // shared-key builder derefs entry.name
    expect(addEntry).not.toHaveBeenCalled(); // crash escapes untouched — no silent swallow
  });
});