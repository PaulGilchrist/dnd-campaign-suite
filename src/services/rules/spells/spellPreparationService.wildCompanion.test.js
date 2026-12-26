// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ---------------------------------------------------------------------------
// spellPreparationService.wildCompanion.test.js — CLA-388 lane: the WILD
// COMPANION paid-grant shared-key auth + consume face of spellPreparationService
// (2024 Druid lv2 feature, disk automation.resourceCost 'wild_companion').
//
// Lane ownership (do NOT regrow elsewhere): stamp side lives in
// WildCompanionModal.test.jsx; Long-Rest re-arm in restRules-longRest
// .wildCompanion.test.js; handler routing in spellCastHandler.wildCompanion
// .test.js; the GENERIC `_freeCast` array mechanics are pinned with Struct-Lane
// synthetics in spellPreparationService.uncovered.isFreeCastAuthorized.test.js.
// THIS file owns the REAL disk-row membership and the consume ledger only.
//
// Topology (disk is law, drift-throw at load): the latch is a spell-name ARRAY
// under the shared key `_Wild_Companion_freeCast` (entry.name + '_freeCast') —
// NOT a counter (no uses/usesMax/decrement bytes on the row). Fresh-paid =
// array armed; spent = the REAL null written by consume (never undefined).
// The family sharing this latch is EXACTLY {Find Familiar} — Speak with
// Animals/Plants are disk-absent from the entry, so both the auth includes()
// and the consume some()/includes() gates refuse them (sibling-isolation arm).
//
// Auth gate: shared-array branch authorizes on `stored && Array.isArray(stored)
// && stored.includes(spellName)` — exact-case, campaign-tier arity-3 read. The
// GENERIC store-shape deny matrix (absent/REAL-null/string/non-array/off-name)
// is pinned on the same lane-independent branch by the Struct-Lane synthetics
// (uncovered.isFreeCastAuthorized L5) — NOT re-pinned here; this file keeps the
// REAL-row membership + both-directions case-flip arms only.
// Consume: the wildcard resourceCost fingerprint — auth NEVER reads
// resourceCost, but consume only fires for entries with resourceCost
// 'wild_companion', so a renamed cost authorizes-but-never-consumes (the
// unpaid-unlimited fingerprint). A force-trusted freeCastAuthorized:true flag
// that NO list authorizes is REFUTED loudly and consumed normally (fail-safe
// toward the slot bank, never toward free-casting) — the REFUTED law itself is
// owned by resource-flow.test.js (fix#341(a)); the store-faithful spent-null
// sequel lives HERE as the consume ledger's natural second act.
//
// Mock census — boundary mocks of the service's I/O imports: useRuntimeState
// (mem-backed + __mem handle), combatData (null), concentrationService,
// storage, logService (addEntry -> resolved Promise). REAL: metamagicRules +
// castingTimeUtils. The unit-under-test is NEVER mocked. Zero timers (NO-CLOCK:
// re-arm is a Long-Rest batch concern, owned by the sibling file).
// Campaign lockdown: 'test-campaign' is the ONLY campaign string in this file.
// ---------------------------------------------------------------------------
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CAMPAIGN = 'test-campaign';
const CASTER = 'WildCompanionDruid';

// ── Disk rows: REAL bytes, drift-throw at load (these guards ARE the data
// canaries — any drift kills the suite with a named message before a test runs) ──
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const classes5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/classes.json'), 'utf8'));
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));
const feats5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/feats.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));

const druid2024 = classes2024.find(c => c.name === 'Druid');
const wcFeature = (druid2024?.class_levels?.find(l => l.level === 2)?.features || [])
  .find(f => f.name === 'Wild Companion');
if (!wcFeature?.automation) throw new Error('disk drift: 2024 Druid lv2 Wild Companion row moved in classes.json — re-read the disk');
const WC_AUTO = wcFeature.automation;
if (JSON.stringify(WC_AUTO) !== JSON.stringify({ type: 'free_spell', spell: 'Find Familiar', action: 'action', casting_time: '1 action', resourceCost: 'wild_companion' })) {
  throw new Error('disk drift: Wild Companion automation bytes changed — re-census the lane before editing');
}
// Latch topology proof: NO counter bytes on the row, so the shared-array auth
// branch is the only live channel (per-spell tracking is disk-absent).
if (['uses', 'usesMax', 'recharge', 'perSpellTracking', 'uses_expression', 'freeCastSpells'].some(k => k in WC_AUTO)) {
  throw new Error('disk drift: Wild Companion automation gained counter/per-spell bytes — latch topology changed, re-route this lane');
}
// Latch prefix derives from entry.name; must equal the modal-stamp byte.
const GRANT = `_${wcFeature.name.replace(/\s+/g, '_')}_freeCast`;
if (GRANT !== '_Wild_Companion_freeCast') throw new Error(`disk drift: latch key re-derived to '${GRANT}' — modal stamps the old byte`);

const ff2024 = spells2024.find(s => s.name === 'Find Familiar');
const ff5e = spells5e.find(s => s.name === 'Find Familiar');
const swa2024 = spells2024.find(s => s.name === 'Speak with Animals');
if (!ff2024 || ff2024.level !== 1 || ff2024.concentration !== false || ff2024.ritual !== true) throw new Error('disk drift: 2024 Find Familiar row changed — concentration:false is the zero-touch-concentration pin');
if (!ff5e || ff5e.casting_time !== '1 hour' || ff2024.casting_time !== '1 hour or Ritual') throw new Error('disk drift: Find Familiar ruleset casting_time bytes moved (the 2024-only Ritual tag is the census)');
if (!swa2024 || swa2024.level !== 1) throw new Error('disk drift: Speak with Animals sibling row moved — sibling-isolation canary spell');

// Census: CLA-388 is a 2024 CLASS FEATURE — no feats.json row in either
// ruleset, and the 5e druid ships no Wild Companion level.
if (feats2024.some(f => f.name === 'Wild Companion') || feats5e.some(f => f.name === 'Wild Companion')) throw new Error('disk drift: Wild Companion became a FEAT — latch topology re-route required');
const druid5e = classes5e.find(c => c.name === 'Druid');
if (druid5e?.class_levels?.some(l => (l.features || []).some(f => f.name === 'Wild Companion'))) throw new Error('disk drift: 5e druid now ships Wild Companion — ruleset census stale');

// Chokepoint extraction: the summons description prose is READ from the service
// bytes and instantiated with {playerName, spellName} — zero retyped prose.
const SERVICE_SRC = readFileSync(resolve(process.cwd(), 'src/services/rules/spells/spellPreparationService.js'), 'utf8');
const descMatch = SERVICE_SRC.match(/description: `(\$\{playerName\} casts \$\{spellName\} via Wild Companion[^`]*)`/);
if (!descMatch) throw new Error('drift: CLA-388 summons description template moved — re-derive before editing');
const expectedDescription = (spellName) => descMatch[1]
  .replace('${playerName}', CASTER)
  .replace('${spellName}', spellName);

// ── Boundary mocks (REAL: metamagicRules + castingTimeUtils) ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const setRuntimeValue = vi.fn((_name, key, value) => { mem.set(key, value); });
  const getRuntimeValue = vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined));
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

import { isFreeCastAuthorized, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, __mem as mem } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';

// RAW disk-row shape: feature name + automation verbatim (drift-throw-pinned
// above). NOT the live builder's collected entry — spell.js's free_spell tail
// emits a wider object (uses/uses_expression/usesMax/recharge:''/duration etc.
// — #1186) — but the diff is gate-invisible for this row (#1186 §5), so these
// pins stay behaviorally authoritative on the RAW shape.
const wcEntry = () => ({ name: wcFeature.name, ...WC_AUTO });

function druidStats(overrides = {}) {
  return {
    name: CASTER,
    rules: '2024',
    level: 2,
    class: { name: 'Druid' },
    abilities: [{ name: 'Wisdom', bonus: 5 }],
    spellAbilities: {
      spellCastingAbility: 'Wisdom',
      modifier: 5,
      saveDc: 19,
      spell_slots_level_1: 4,
      spells: [ff2024],
    },
    automation: { actions: [wcEntry()], bonusActions: [], specialActions: [], passives: [] },
    ...overrides,
  };
}

// READ-ONLY oracle census: bare boolean verdict, delta-based purity (no writes,
// no logs DURING the call), stats untouched, campaign-tier arity on every read.
function auth(spellName, spellLevel, stats) {
  const frozen = JSON.parse(JSON.stringify(stats));
  const readsBefore = getRuntimeValue.mock.calls.length;
  const writesBefore = setRuntimeValue.mock.calls.length;
  const logsBefore = addEntry.mock.calls.length;
  const verdict = isFreeCastAuthorized(CASTER, spellName, spellLevel, stats, CAMPAIGN);
  expect(verdict instanceof Promise).toBe(false);
  expect(setRuntimeValue.mock.calls).toHaveLength(writesBefore);
  expect(addEntry.mock.calls).toHaveLength(logsBefore);
  expect(stats).toEqual(frozen);
  const reads = getRuntimeValue.mock.calls.slice(readsBefore);
  expect(reads.every(r => r[2] === CAMPAIGN)).toBe(true); // EVERY read carries the explicit campaign tier
  return { verdict, reads, keys: reads.map(r => r[1]) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mem.clear();
  addEntry.mockReturnValue(Promise.resolve({}));
});

describe('CLA-388 Wild Companion — paid-grant shared-key auth + consume in spellPreparationService (2024 Druid lv2)', () => {
  it('auth gate on the REAL row: an armed shared array grants Find Familiar via the campaign-tier probe; case-flipped names deny in BOTH directions', () => {
    mem.set(GRANT, ['Find Familiar']);
    const allow = auth('Find Familiar', 1, druidStats());
    expect(allow.verdict).toBe(true);
    expect(allow.reads[allow.reads.length - 1]).toEqual([CASTER, GRANT, CAMPAIGN]); // the shared-array probe decides and HALTS the scan

    // Exact-case name matching both directions: lowercase in an armed store denies,
    // and a lowercase CAST against the armed proper-name store denies too.
    // (Generic falsy/off-list store denies: Struct-Lane synthetics L5 — not re-pinned.)
    mem.clear();
    mem.set(GRANT, ['find familiar']);
    expect(auth('Find Familiar', 1, druidStats()).verdict).toBe(false);
    mem.clear();
    mem.set(GRANT, ['Find Familiar']);
    expect(auth('find familiar', 1, druidStats()).verdict).toBe(false);
  });

  it('consumes the paid grant exactly once: full-clear to null (read before write), byte-exact FEY summons row, zero slot ledger, concentration untouched — then the store-faithful spent-null sequel REFUTES a forced re-cast and pays the slot', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mem.set(GRANT, ['Find Familiar']);
    mem.set('spell_slots_level_1', 4);
    const result = await prepareSpellCast(ff2024, {}, {
      playerName: CASTER, playerStats: druidStats(), campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: true,
    });

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    // Exact-of-1 write-set: the single grant clear to the REAL production null byte, campaign carried.
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, GRANT, null, CAMPAIGN]]);
    expect(mem.get(GRANT)).toBe(null); // the spent byte a later auth re-read denies on
    // Consume reads the grant BEFORE clearing it (same campaign-tier arity-3 form as the auth probe).
    const grantReadIdx = getRuntimeValue.mock.calls.findIndex(r => r.length === 3 && r[1] === GRANT);
    expect(grantReadIdx).toBeGreaterThanOrEqual(0);
    expect(getRuntimeValue.mock.invocationCallOrder[grantReadIdx]).toBeLessThan(setRuntimeValue.mock.invocationCallOrder[0]);
    // Exact summons row, exact key-set; the ONE permitted weak matcher is the Date.now stamp.
    expect(addEntry.mock.calls).toEqual([[CAMPAIGN, {
      type: 'summons',
      characterName: CASTER,
      summonName: 'Familiar', // hardcoded byte, distinct from spell.name 'Find Familiar'
      description: expectedDescription('Find Familiar'),
      summonedCreatures: ['Familiar'],
      timestamp: expect.any(Number),
    }]]);
    // No spell_slots writes on the whole ledger (write-set is exact-of-1 above).
    expect(mem.get('spell_slots_level_1')).toBe(4);
    // Disk byte concentration:false -> the concentration channel never opens.
    expect(getCombatSummary).not.toHaveBeenCalled();

    // Store-faithful sequel on the REAL spent byte: even a force-trusted re-cast
    // REFUTES loudly (fix#341(a) law — owned by resource-flow) and pays the lv1
    // bank; the grant is NEVER re-armed and nothing extra is logged.
    const spent = await prepareSpellCast(ff2024, {}, {
      playerName: CASTER, playerStats: druidStats(), campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: true,
    });
    expect(spent.freeCastUsed).toBe(false);
    expect(spent.slotConsumed).toBe(true); // fails SAFE toward consumption
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, GRANT, null, CAMPAIGN], // act one: the grant clear
      [CASTER, 'spell_slots_level_1', 3, CAMPAIGN], // act two: the slot pays 4->3
    ]);
    expect(mem.get(GRANT)).toBe(null); // nothing re-arms the spent byte
    expect(addEntry).toHaveBeenCalledTimes(1); // the refuted cast logs NO summons row
    expect(errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'))).toHaveLength(1);
    errSpy.mockRestore();
  });

  it('off-name siblings are disk-absent from the entry and cannot steal: a force-paid sibling cast REFUTES and pays the slot while the armed latch survives for Find Familiar', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Both siblings deny at auth on the REAL row: the family sharing this latch is
    // EXACTLY {Find Familiar} — Speak with Animals/Plants are disk-absent. A
    // force-paid sibling cast REFUTES the same loud way (resource-flow law) while
    // the shared grant is left untouched — isolation is the rule, the paid cast
    // steals nothing. (The spent-null refutation sequel lives in the consume test.)
    mem.set(GRANT, ['Find Familiar']);
    expect(auth('Speak with Animals', 1, druidStats()).verdict).toBe(false);
    expect(auth('Speak with Plants', 3, druidStats()).verdict).toBe(false);
    const sibling = await prepareSpellCast(swa2024, {}, {
      playerName: CASTER, playerStats: druidStats(), campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: true,
    });
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'spell_slots_level_1', 3, CAMPAIGN]]); // only the slot pays; the grant is never written
    expect(addEntry).not.toHaveBeenCalled();
    expect(sibling.freeCastUsed).toBe(false);
    expect(mem.get(GRANT)).toEqual(['Find Familiar']); // latch survived the refusal
    expect(errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'))).toHaveLength(1); // never silent
    // The latch is still spendable for Find Familiar after the refusal.
    expect(auth('Find Familiar', 1, druidStats()).verdict).toBe(true);
    errSpy.mockRestore();
  });

  it('resourceCost fingerprint: a renamed cost still AUTHORIZEs via the shared array but never CONSUMES — the armed grant stays untouched', async () => {
    // STRUCT probe (mutation of the stats bytes, NOT a disk row): auth never reads
    // resourceCost; consume only fires for 'wild_companion' — the asymmetry is the
    // unpaid-unlimited fingerprint.
    const renamed = { ...druidStats(), automation: { actions: [{ ...wcEntry(), resourceCost: 'wild_shape' }], bonusActions: [], specialActions: [], passives: [] } };
    mem.set(GRANT, ['Find Familiar']);
    expect(auth('Find Familiar', 1, renamed).verdict).toBe(true);
    const result = await prepareSpellCast(ff2024, {}, {
      playerName: CASTER, playerStats: renamed, campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: true,
    });
    expect(result.freeCastUsed).toBe(true); // the armed array paid...
    expect(setRuntimeValue).not.toHaveBeenCalled(); // ...but nothing was written...
    expect(addEntry).not.toHaveBeenCalled(); // ...and nothing was logged...
    expect(mem.get(GRANT)).toEqual(['Find Familiar']); // ...so the grant stays armed and unconsumable-by-the-renamed-row
  });
});
