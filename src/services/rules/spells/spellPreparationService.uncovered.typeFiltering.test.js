// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// spellPreparationService.uncovered.typeFiltering.test.js — the type-filter SKIP
// FACE of isFreeCastAuthorized's free-cast scan (:131 via :9-:13). Sibling
// uncovered.isFreeCastAuthorized.test.js owns the ADMIT face (exactly the four
// FREE_CAST_ENTRY_TYPES enter the scan) and its kill matrix delegates the SKIP
// face here. Laws pinned: a type outside the admit list is skipped PRE-decision
// — the scan CONTINUES (a skip is not a deny), trailing admitted rows still
// decide, and every skipped row's derived runtime keys stay dark even when its
// counters are PLANTED LIVE. The planted store is the discriminator: an
// admit-all or case-insensitive mutant reads the planted keys and flips a
// verdict or mints a key. The passive channels (gates #6/#7 exact-type find)
// get the same treatment. Owned elsewhere, cited never regrown: per-container
// scan wiring (oracle gate #8 = actions; uncovered L2/L3 = bonusActions;
// uncovered L1 = specialActions) and campaign-tier read arity (arity-unify,
// source-level). Fixtures are synthetic 'Struct *' names; the unit under test
// is NEVER mocked (boundary I/O mocks only). Campaign lockdown: 'test-campaign'
// is the only campaign string in this file.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const CAMPAIGN = 'test-campaign';
const CASTER = 'TestWizard';

// ── Boundary mocks of the service's I/O imports; metamagicRules +
// castingTimeUtils are pure collaborators and stay REAL. ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const setRuntimeValue = vi.fn((_name, key, value) => { mem.set(key, value); });
  const getRuntimeValue = vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined));
  // Real import of the service (:1); never reached by this read-only lane —
  // present so the mock mirrors the module's export surface.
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
import { addEntry } from '../../../services/ui/logService.js';

beforeEach(() => {
  vi.clearAllMocks(); // mock-clear only — the filter oracle itself is REAL and never mocked
  mem.clear();
});

// The oracle is READ-ONLY: every cast runs the zero-write / zero-log / purity
// census and returns the verdict byte + this cast's read ledger.
function cast(listName, entries, spellName, spellLevel, extraAutomation = {}) {
  const stats = {
    name: CASTER,
    class: { name: 'Wizard' },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [], [listName]: entries, ...extraAutomation },
  };
  const frozen = JSON.parse(JSON.stringify(stats));
  const readsBefore = getRuntimeValue.mock.calls.length;
  const verdict = isFreeCastAuthorized(CASTER, spellName, spellLevel, stats, CAMPAIGN);
  expect(setRuntimeValue).not.toHaveBeenCalled();
  expect(addEntry).not.toHaveBeenCalled();
  expect(stats).toEqual(frozen);
  const reads = getRuntimeValue.mock.calls.slice(readsBefore);
  return { verdict, reads, keys: reads.map(r => r[1]) };
}

describe('isFreeCastAuthorized — type-filter SKIP face: un-admitted types skip pre-loop, the scan CONTINUES, skipped keys stay dark', () => {
  it('mixed list: three near-miss rows (unknown type + two casings) with PLANTED live counters skip pre-loop — the scan continues to the trailing exact-case admit; ZERO Struct_Skip keys are read; the admit counter is the deciding LAST read', () => {
    const skipRows = [
      { type: 'other_type', name: 'Struct Skip Recharge', spell: 'Fireball', uses: 1, recharge: true }, // generic :104 recharge shape
      { type: 'Free_Spell', name: 'Struct Skip Tracker', spell: 'Fireball', perSpellTracking: true, usesMax: 1, uses: 1, recharge: true }, // :91 per-spell shape
      { type: 'fey_reinforcement', name: 'Struct Skip Shared', spell: ['Fireball'] }, // :156 shared-array shape
    ];
    // Plant every skipped row's derived keys LIVE — the deny path AND the
    // zero-read ledger together are the discriminator: an admit-all or
    // case-insensitive mutant at :12/:131 reads these keys and flips the
    // verdict or mints them; the real gate skips the rows pre-decision.
    mem.set('_Struct_Skip_Recharge_freeCastCount', 3); // :104 would grant off this
    mem.set('_Struct_Skip_Tracker_Fireball_freeCastCount', 1); // :95 would grant off this
    mem.set('_Struct_Skip_Shared_freeCast', ['Fireball']); // :158 .includes() would grant
    const trailing = { type: 'free_spell', name: 'Struct Admit', spell: 'Fireball', uses: 1, recharge: true };
    const { verdict, reads, keys } = cast('actions', [...skipRows, trailing], 'Fireball', 3);
    expect(verdict).toBe(true); // skip != deny: the scan reached the admit
    expect(keys.filter(k => k.includes('Struct_Skip'))).toEqual([]); // zero-read ledger: no derived key of any skipped row
    expect(reads[reads.length - 1]).toEqual([CASTER, '_Struct_Admit_freeCastCount', CAMPAIGN]); // the admit's counter decides
    expect(reads.slice(0, 2)).toEqual([ // gate #1 latch probes precede every entry scan
      [CASTER, 'naturalRecoveryFreeCast', CAMPAIGN],
      [CASTER, '_Bewitching_Magic_freeCast', CAMPAIGN],
    ]);
  });

  it("lone near-miss casing 'MISTY_WANDERER' with its counter PLANTED LIVE (5) defaults FALSE and the planted counter stays dark — the admit list is case-EXACT (contrast: the Aura of Vitality spell gate is case-INSENSITIVE, oracle-pinned)", () => {
    mem.set('_Struct_Wanderer_Near-Miss_freeCastCount', 5);
    const { verdict, keys } = cast('bonusActions', [{ type: 'MISTY_WANDERER', name: 'Struct Wanderer Near-Miss', spell: 'Fireball', uses: 1, recharge: true }], 'Fireball', 3);
    expect(verdict).toBe(false);
    expect(keys).not.toContain('_Struct_Wanderer_Near-Miss_freeCastCount'); // skipped before any counter read — planted 5 never consulted
  });

  it('passive-channel skip (gates #6/#7 exact-type find): near-miss-cased passives with a LIVE per-spell counter mint ZERO keys — the ledger is byte-identical to the bare-passives mirror and the action-lane admit still grants', () => {
    const nearMiss = { type: 'Shadow_Arts', name: 'Struct Passive Near-Miss', freeCastSpells: ['Darkness'], usesMax: 1 };
    const phNear = { type: 'PHANTASMAL_CREATURES', name: 'Struct Phantasmal Near-Miss', freeCastSpells: ['Darkness'], usesMax: 1 };
    const admit = { type: 'free_spell', name: 'Struct Admit', spell: 'Darkness', uses: 1, recharge: true };
    mem.set('_Shadow_Arts_Darkness_freeCastCount', 1); // a case-insensitive/matched find() mutant grants TRUE off this byte
    const mirror = cast('actions', [admit], 'Darkness', 2); // bare passives:[] baseline
    const { verdict, keys } = cast('actions', [admit], 'Darkness', 2, { passives: [nearMiss, phNear] });
    expect(verdict).toBe(true); // skipped passives fall through; the action-lane admit grants (skip != deny)
    expect(keys).toEqual(mirror.keys); // ZERO ledger trace of the near-miss passives
    expect(keys).not.toContain('_Shadow_Arts_Darkness_freeCastCount'); // :183 never minted (find returned undefined)
  });
});