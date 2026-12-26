// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// FT-070 Shadow Touched FEAT lane — the REAL perSpellTracking span of
// spellPreparationService: the selection-time spell set, the live
// `_Shadow_Magic_<Spell>_freeCastCount` latch keys, and the consume/rollback
// ledgers. (CLA-308 naming convention; the `_Shadow_Arts_` passive twins are
// owned by the shadowArts sibling.)
//
// LATCH PREFIX — derived from entry.name, the 2024 SUB-FEATURE name
// 'Shadow Magic' (feats.json benefits[].automation.name; Tasha's 2014 'Magic'
// was renamed in 2024), NOT the feat name 'Shadow Touched'. The `_Shadow_
// Touched_` disk-name variant + the spent-counter scan HALT are pinned in
// isFreeCastAuthorized.test.js gate #8; the builder output of
// rules.js addShadowTouchedFreeCasts is byte-pinned by
// rules.getPlayerStats.test.js — fixtures here mirror it, disk-derived with
// drift-throw at load (no fabricated bytes).
//
// FT-070 BUG IDENTITY (git 4e77ce64d 'Shadow Touched: Invisibility free-cast
// inert'): the pre-fix entry shared one feature counter, so either spell stole
// the other's free cast. RAW: 'Once you cast either spell in this way, you
// can't cast that spell in this way again until you finish a Long Rest' —
// per-spell, once each. Cannot-regress bytes pinned HERE: (a) Invisibility —
// the DISK-pinned half — is authorized/consumed on its OWN latch; (b) spending
// one spell never spends the other (authorization reads only its own key);
// (c) rollback refunds ONLY the rolled-back spell — fresh-null (long-rest
// re-arm) and at-max stay write-silent. Ledger law: fresh = null/absent
// coalescing to `usesMax ?? uses ?? 1`; authorization is a READ-ONLY channel;
// consume writes count-1 (fresh-null -> 0); the refund arm is
// `stored != null && stored < usesMax`. Absent store keys answer REAL null
// (store-faithful #1517), never undefined.
//
// OWNERSHIP FOLD (do-not-duplicate map — these cells live in siblings, NOT
// here): spent-counter deny + scan halt -> isFreeCastAuthorized.test.js gate
// #8; spent counter denied at base level + flagged-free REFUTATION pays the
// slot + fresh authorize both halves -> featFreeCastBaseLevel.test.js;
// builder selection bytes -> rules.getPlayerStats.test.js; long-rest re-arm to
// null -> restRules-longRest.test.js; generic slot-pay ladder + arity census +
// intersection refute -> resource-flow.test.js; generic perSpellTracking
// mechanics (synthetic 'Struct Lane Tracker' rows) -> uncovered.* siblings;
// `_Shadow_Arts_` twins -> shadowArts sibling.
// incrementFreeCastResource.test.js DELEGATES the FT-070 perSpellTracking
// rollback rows (real disk row) to THIS file; uncovered.prepareSpellCast
// delegates the logPerSpell row to THIS file.
//
// Campaign lockdown: 'test-campaign' only. Weak matchers: 2 (the two log
// timestamps — Date.now is the single unavoidable non-deterministic field).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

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

import { isFreeCastAuthorized, incrementFreeCastResource, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

// ── Disk rows: REAL bytes, drift-throw at load ──
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));

const stFeat = feats2024.find(f => f.name === 'Shadow Touched');
if (!stFeat) throw new Error('disk drift: Shadow Touched row absent from 2024 feats.json');
const stBenefit = stFeat.benefits.find(b => b.automation?.perSpellTracking === true);
if (!stBenefit || stBenefit.name !== 'Shadow Magic') throw new Error("disk drift: Shadow Touched perSpellTracking benefit is no longer named 'Shadow Magic' (latch prefix source)");
const ST_AUTO = stBenefit.automation;
if (ST_AUTO.type !== 'free_spell' || JSON.stringify(ST_AUTO.spell) !== '["Invisibility"]' || ST_AUTO.recharge !== 'long_rest') {
  throw new Error('disk drift: Shadow Touched automation no longer {free_spell, ["Invisibility"], long_rest}');
}
const diskSpell = (name) => {
  const s = spells2024.find(x => x.name === name);
  if (!s) throw new Error(`disk drift: ${name} absent from 2024 spells.json`);
  return s;
};
const DISK_INVIS = diskSpell('Invisibility');
const DISK_FALSE_LIFE = diskSpell('False Life');

const CAMPAIGN = 'test-campaign';
const PLAYER = 'HexWarlock';

// Live latch bytes — the FT-070 channel. Literal-pinned (case trails exact);
// every ledger below asserts these exact keys, so a builder rename of the
// 'Shadow Magic' entry name dies here in all three describes.
const LATCH_INVIS = '_Shadow_Magic_Invisibility_freeCastCount';
const LATCH_CHOSEN = '_Shadow_Magic_False_Life_freeCastCount';

// Live automation shape produced by rules.js addShadowTouchedFreeCasts:
// disk-pinned half + runtime-selected half, name = 2024 sub-feature name from disk.
function liveShadowMagicEntry(chosen) {
  return {
    type: ST_AUTO.type,
    spell: [...new Set([chosen, ...ST_AUTO.spell])],
    name: stBenefit.name,
    uses: 1,
    recharge: ST_AUTO.recharge,
    perSpellTracking: true,
  };
}

function makeStats({ holder = true, chosen = 'False Life' } = {}) {
  const entry = liveShadowMagicEntry(chosen);
  return {
    name: PLAYER,
    class: { name: 'Sorcerer' },
    abilities: [{ name: 'Charisma', bonus: 3 }],
    proficiency: 5,
    spellAbilities: {
      spellCastingAbility: 'Charisma',
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
    },
    automation: { actions: [], bonusActions: [], specialActions: holder ? [entry] : [], passives: [] },
  };
}

// Read-backed live store: mock writes become readable (real-store fidelity — the
// consume/rollback seam READS what it last WROTE; a static map would lie after
// cast 1). Absent keys answer REAL null (store-faithful #1517), never undefined.
function liveRuntime(seed = {}) {
  const store = new Map(Object.entries(seed));
  getRuntimeValue.mockImplementation((_name, key) => (store.has(key) ? store.get(key) : null));
  setRuntimeValue.mockImplementation((_name, key, value) => store.set(key, value));
  return store;
}

const shadowReads = () => getRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('_Shadow_'));
const R = (key) => [PLAYER, key, CAMPAIGN];
const W = (key, value) => [PLAYER, key, value, CAMPAIGN];

beforeEach(() => vi.clearAllMocks());

describe('FT-070 Shadow Touched — isFreeCastAuthorized per-spell latch decision table', () => {
  it('fresh store authorizes BOTH halves read-only; a spent chosen latch never spends Invisibility (own-key reads only); off-list and non-holder never touch a latch', () => {
    const stats = makeStats();

    // Fresh (null-absent) store: each half authorizes on its OWN latch; the
    // authorization channel is READ-ONLY — it never writes.
    vi.clearAllMocks();
    liveRuntime();
    expect(isFreeCastAuthorized(PLAYER, 'False Life', DISK_FALSE_LIFE.level, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(PLAYER, 'Invisibility', DISK_INVIS.level, stats, CAMPAIGN)).toBe(true);
    expect(shadowReads()).toEqual([R(LATCH_CHOSEN), R(LATCH_INVIS)]); // arity-3 campaign-tier reads, exact-of-2
    expect(setRuntimeValue.mock.calls).toEqual([]); // authorization NEVER latches

    // Per-spell independence (FT-070 bug byte b): the chosen spell's spent latch
    // never spends Invisibility — the query reads ONLY its own key.
    vi.clearAllMocks();
    liveRuntime({ [LATCH_CHOSEN]: 0 });
    expect(isFreeCastAuthorized(PLAYER, 'Invisibility', DISK_INVIS.level, stats, CAMPAIGN)).toBe(true);
    expect(shadowReads()).toEqual([R(LATCH_INVIS)]);

    // Off-list spell + non-holder: the scan exits without reading/minting a latch byte.
    vi.clearAllMocks();
    liveRuntime();
    expect(isFreeCastAuthorized(PLAYER, 'Shield', 1, stats, CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(PLAYER, 'Invisibility', DISK_INVIS.level, makeStats({ holder: false }), CAMPAIGN)).toBe(false);
    expect(shadowReads()).toEqual([]);
    expect(setRuntimeValue.mock.calls).toEqual([]);
  });
});

describe('FT-070 Shadow Touched — prepareSpellCast free-cast consumption', () => {
  it('free-casts BOTH halves in cast order: each spends its OWN latch exactly once (fresh-null -> 0), zero slot writes, exact log rows', async () => {
    const stats = makeStats();
    liveRuntime();
    const r1 = await prepareSpellCast(DISK_INVIS, {}, {
      playerName: PLAYER, playerStats: stats, campaignName: CAMPAIGN,
      freeCastAuthorized: isFreeCastAuthorized(PLAYER, 'Invisibility', DISK_INVIS.level, stats, CAMPAIGN),
    });
    const r2 = await prepareSpellCast(DISK_FALSE_LIFE, {}, {
      playerName: PLAYER, playerStats: stats, campaignName: CAMPAIGN,
      freeCastAuthorized: isFreeCastAuthorized(PLAYER, 'False Life', DISK_FALSE_LIFE.level, stats, CAMPAIGN),
    });
    expect([r1.freeCastUsed, r1.slotConsumed, r2.freeCastUsed, r2.slotConsumed]).toEqual([true, false, true, false]);
    // Full write ledger, in-cast-order (arity-4): each spell's OWN latch spent
    // exactly once — no slot key, no sibling-latch steal, no off-lane
    // (_Shadow_Arts_/_Shadow_Touched_) byte, ever (exact-of-2 subsumes any purity filter).
    expect(setRuntimeValue.mock.calls).toEqual([W(LATCH_INVIS, 0), W(LATCH_CHOSEN, 0)]);
    expect(addEntry.mock.calls).toEqual([
      [CAMPAIGN, { type: 'ability_use', characterName: PLAYER, abilityName: 'Shadow Magic', spellName: 'Invisibility', note: 'Shadow Magic free cast of Invisibility — no spell slot consumed. Invisibility is spent this way until your next Long Rest.', timestamp: expect.any(Number) }],
      [CAMPAIGN, { type: 'ability_use', characterName: PLAYER, abilityName: 'Shadow Magic', spellName: 'False Life', note: 'Shadow Magic free cast of False Life — no spell slot consumed. False Life is spent this way until your next Long Rest.', timestamp: expect.any(Number) }],
    ]);
  });
});

describe('FT-070 Shadow Touched — incrementFreeCastResource rollback (delegated here from incrementFreeCastResource.test.js)', () => {
  it.each([
    { label: 'refund: spent 0 -> 1 for the rolled-back spell only — fresh sibling stays untouched', seed: { [LATCH_INVIS]: 0, [LATCH_CHOSEN]: null }, writes: [W(LATCH_INVIS, 1)] },
    { label: 'no-refund: fresh-null (long-rest re-arm byte) stays write-silent', seed: { [LATCH_INVIS]: null }, writes: [] },
    { label: 'no-refund: at-max stays write-silent — the < usesMax clamp never bumps past the grant', seed: { [LATCH_INVIS]: 1 }, writes: [] },
  ])('$label', ({ seed: seedMap, writes }) => {
    liveRuntime(seedMap);
    incrementFreeCastResource(PLAYER, 'Invisibility', DISK_INVIS.level, makeStats(), CAMPAIGN);
    expect(shadowReads()).toEqual([R(LATCH_INVIS)]); // the arm evaluates the rolled-back spell's own latch (a recharge-fallthrough mutant would read the shared key too)
    expect(setRuntimeValue.mock.calls).toEqual(writes); // exact full ledger: no sibling-latch write, no slot write
  });
});