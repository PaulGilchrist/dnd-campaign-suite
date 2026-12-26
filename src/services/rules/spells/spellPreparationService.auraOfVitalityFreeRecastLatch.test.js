// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ---------------------------------------------------------------------------
// Aura of Vitality free-recast ONCE-PER-TURN LATCH (bug-aura-of-vitality-free-
// recast-unlimited-per-turn). The picker copy promises "While concentrating on
// this spell, you can free cast it again once per turn to heal another creature"
// but the free lane used to latch on nothing — every recast while the caster's
// aura_of_vitality targetEffect row existed committed slotless, unlimited per
// turn (live-proved 2026-12-06: paid activation + TWO free 2d6 heals in one
// turn, slots frozen).
//
// Owned bytes (spellPreparationService.js):
//   GATE    auraOfVitalityFreeCast — aura row authorizes, then the caster-side
//           round latch blocks: `!(currentRound > storedRound)` (the
//           fortifiedHealthLatchBlocks idiom, automationPassives.js; stamp
//           shape { round, activeCreature } from oncePerTurn.js markOncePerTurn).
//           Blocked verdict = bare FALSE -> scan continues -> paid lane
//           (banner drops, slot consumed).
//   STAMP   prepareSpellCast claim seam — a cast the AoV free lane authorizes
//           must WIN the awaited server-side claim of `_auraOfVitalityFree_usedRound`
//           = { round: live combatSummary.round, activeCreature: caster } on the
//           caster's own store (claimOncePerRoundLatch → the PATCH lane's
//           same-round latch guard; the consumeFreeCast fire-and-forget stamp
//           was TOCTOU-raceable across tabs — bug-aov-free-recast-latch-toctou-
//           double-free-heal). A lost claim DEMOTES the cast to the paid lane.
//           A cast the AoV lane does NOT authorize never claims.
//
// Ceded to siblings (not re-grown here): the gate #13 name/case/target/tier
//   face (isFreeCastAuthorized.test.js), the claimOncePerRoundLatch
//   first-write-wins mechanics (useRuntimeState.core.test.js), the generic
//   fix#341(a) REFUTED law + zero-slot payment ladder (resource-flow.test.js),
//   the eviction lists riding this key (navigationHandlers PLAYER_ROUND_LATCH_KEYS
//   / useInitiativeEffects ONCE_PER_TURN_TRACKER_KEYS / restRules-constants
//   LONG_REST_RESOURCES — pinned by useInitiativeEffects.activeStateClearing).
//
// NEVER-A-CLOCK: the block compares ROUND NUMBERS from combatSummary only — no
// Date.now() anywhere on the latch lanes (no-timers law). The gate reads
// combat data ONLY when a stamp exists (short-circuit pinned below: the
// fresh-latch leg never consults getCombatSummary).
// Disk ground truth (drift-throw census): Aura of Vitality is a 2024-only lv3
// concentration abjuration, automation.type 'aura_of_vitality', healExpression
// '2d6' (public/data/2024/spells.json); absent from 5e spells.json — single
// lane, no dual-ruleset twin.
// ---------------------------------------------------------------------------
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CAMPAIGN = 'test-campaign';
const CASTER = 'ElderPaladinQA';
const SPELL_NAME = 'Aura of Vitality';
const LATCH = '_auraOfVitalityFree_usedRound';

// ── Disk rows: REAL bytes, drift-throw at load (#1509-family canonical form) ──
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));
const diskAoV = spells2024.find(s => s.name === SPELL_NAME);
if (!diskAoV || diskAoV.level !== 3 || diskAoV.concentration !== true
  || diskAoV.automation?.type !== 'aura_of_vitality' || diskAoV.automation?.healExpression !== '2d6') {
  throw new Error('aov-latch disk drift: 2024 spells.json Aura of Vitality row changed — re-read it and update this lane');
}
if (spells5e.some(s => s.name === SPELL_NAME)) {
  throw new Error('aov-latch census drift: Aura of Vitality appeared in 5e spells.json — re-verify the dual-ruleset split');
}
// The other-lane free-cast fixture (gate #14 concentration recast) rides the
// REAL Spiritual Weapon row — it must exist and stay a non-cantrip concentration spell.
const diskSpiritualWeapon = spells2024.find(s => s.name === 'Spiritual Weapon');
if (!diskSpiritualWeapon || diskSpiritualWeapon.level === 0) {
  throw new Error('aov-latch fixture drift: 2024 spells.json Spiritual Weapon row changed — re-read it and update this lane');
}

// ── Mock census: exact-of-6 boundary mocks of the service's 7 imports (castingTimeUtils REAL),
//    byte-identical family to spellPreparationService.quickRitual.test.js ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  const setRuntimeValue = vi.fn((_name, key, value) => { mem.set(key, value); });
  const getRuntimeValue = vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined));
  const clearRuntimeState = vi.fn(() => mem.clear());
  // The awaited first-write-wins claim (useRuntimeState.js): the PATCH lane's
  // server-side latch guard answers it; tests dial win/loss per leg.
  const claimOncePerRoundLatch = vi.fn(() => Promise.resolve(true));
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState, claimOncePerRoundLatch, __mem: mem };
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

import { isFreeCastAuthorized, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, claimOncePerRoundLatch, __mem as mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addEntry } from '../../../services/ui/logService.js';

// Producer-shaped aura rows (targetEffectDefinitions registerTargetEffect writes
// {target, effect, source, duration:'concentration'}; the activation stamps BOTH
// the healed creature and the caster — only the caster row feeds the free lane).
function auraRows(caster = CASTER) {
  return [
    { target: 'Someone Else', effect: 'aura_of_vitality', source: caster, duration: 'concentration' },
    { target: caster, effect: 'aura_of_vitality', source: caster, duration: 'concentration' },
  ];
}

function paladinStats() {
  return {
    name: CASTER,
    rules: '2024',
    class: { name: 'Paladin' },
    level: 20,
    spellAbilities: { spellCastingAbility: 'Charisma', spell_slots_level_3: 2 },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

function aovSpell(patches = {}) {
  return { ...diskAoV, ...patches };
}

function cast(spell, options = {}) {
  return prepareSpellCast(spell, {}, {
    playerName: CASTER,
    playerStats: paladinStats(),
    campaignName: CAMPAIGN,
    isUpcast: false,
    freeCastAuthorized: false,
    ...options,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mem.clear();
  getCombatSummary.mockReturnValue({ round: 1, creatures: [] });
});

describe('Aura of Vitality free recast — isFreeCastAuthorized gate #13 once-per-turn latch', () => {
  it('first recast while the caster carries the aura row is FREE: caster-keyed latch read, fresh stamp short-circuits before any combat-data read, oracle never writes', () => {
    mem.set('targetEffects', auraRows());
    expect(isFreeCastAuthorized(CASTER, SPELL_NAME, 3, paladinStats(), CAMPAIGN)).toBe(true);
    expect(getRuntimeValue).toHaveBeenCalledWith(CASTER, LATCH, CAMPAIGN); // caster-keyed latch read, campaign tier
    expect(getCombatSummary).not.toHaveBeenCalled();                       // fresh latch never touches combat data
    expect(setRuntimeValue).not.toHaveBeenCalled();                        // a read-time stamp would self-refute the free lane
  });

  it('SECOND recast in the same round is NOT free — the latch blocks toward the paid lane', () => {
    mem.set('targetEffects', auraRows());
    mem.set(LATCH, { round: 5, activeCreature: CASTER });
    getCombatSummary.mockReturnValue({ round: 5, creatures: [] });
    expect(isFreeCastAuthorized(CASTER, SPELL_NAME, 3, paladinStats(), CAMPAIGN)).toBe(false);
  });

  it('round wrap re-arms (currentRound > storedRound); equal and stale-low stamps stay blocked', () => {
    mem.set('targetEffects', auraRows());
    mem.set(LATCH, { round: 5, activeCreature: CASTER });
    getCombatSummary.mockReturnValue({ round: 6, creatures: [] });
    expect(isFreeCastAuthorized(CASTER, SPELL_NAME, 3, paladinStats(), CAMPAIGN)).toBe(true);   // next round re-arms
    getCombatSummary.mockReturnValue({ round: 5, creatures: [] });
    expect(isFreeCastAuthorized(CASTER, SPELL_NAME, 3, paladinStats(), CAMPAIGN)).toBe(false); // equal stays spent
    getCombatSummary.mockReturnValue({ round: 4, creatures: [] });
    expect(isFreeCastAuthorized(CASTER, SPELL_NAME, 3, paladinStats(), CAMPAIGN)).toBe(false); // stale-low (post-Clear alias guard) stays blocked
  });
});

describe('Aura of Vitality free recast — prepareSpellCast claim seam (cross-client latch)', () => {
  it('free recast commit WINS the awaited latch claim with the live round: exact {round, activeCreature} stamp on the caster store, no slot, the fire-and-forget stamp lane stays dead, commit is silent', async () => {
    mem.set('targetEffects', auraRows());
    getCombatSummary.mockReturnValue({ round: 5, creatures: [] });

    const result = await cast(aovSpell(), { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(result.metaCtx.freeCastUsed).toBe(true);   // SP-005 carriers see the free truth
    expect(result.metaCtx.slotConsumed).toBe(false);
    // Exact-of-1 claim: the {round, activeCreature} stamp on the CASTER's own
    // store (markOncePerTurn shape — never the cs.activeCreatureName mirror,
    // FT-082), awaited BEFORE the cast may commit free.
    expect(claimOncePerRoundLatch.mock.calls).toEqual([[CASTER, LATCH, { round: 5, activeCreature: CASTER }, CAMPAIGN]]);
    expect(setRuntimeValue).not.toHaveBeenCalled(); // the fire-and-forget stamp lane is DEAD (the TOCTOU bug)
    expect(addEntry).not.toHaveBeenCalled();        // the heal lane logs its own rows; the claim itself is silent
  });

  it.each([
    { label: 'slots banked -> pays down to 1', bank: 2, slotConsumed: true, writes: [[CASTER, 'spell_slots_level_3', 1, CAMPAIGN]] },
    { label: 'zero slots -> spends nothing (SP-005 unpaid-refusal face)', bank: 0, slotConsumed: false, writes: [] },
  ])('LOST claim ($label) — another tab won the same round; the double-free-heal race closes toward the paid lane', async ({ bank, slotConsumed, writes }) => {
    mem.set('targetEffects', auraRows());
    mem.set('spell_slots_level_3', bank);
    getCombatSummary.mockReturnValue({ round: 5, creatures: [] });
    claimOncePerRoundLatch.mockResolvedValueOnce(false); // server 409 / unconfirmed write

    const result = await cast(aovSpell(), { freeCastAuthorized: true });

    expect(claimOncePerRoundLatch).toHaveBeenCalledTimes(1);
    expect(result.freeCastUsed).toBe(false);        // never a second free cast in one round
    expect(result.slotConsumed).toBe(slotConsumed);
    expect(result.metaCtx.freeCastUsed).toBe(false);
    expect(result.metaCtx.slotConsumed).toBe(slotConsumed); // SP-005 carriers see the paid truth
    // Exact-of-N writes: slot only — the losing tab never stamps over the winner.
    expect(setRuntimeValue.mock.calls).toEqual(writes);
  });

  it('a free cast authorized by a DIFFERENT lane (gate #14 concentration recast — Spiritual Weapon) commits free and NEVER claims the AoV latch', async () => {
    getCombatSummary.mockReturnValue({ round: 3, creatures: [{ name: CASTER, concentration: { spell: 'Spiritual Weapon' } }] });

    const result = await cast(diskSpiritualWeapon, { freeCastAuthorized: true });

    expect(result.freeCastUsed).toBe(true);              // the other lane's free cast is untouched by the AoV latch
    expect(result.slotConsumed).toBe(false);
    expect(claimOncePerRoundLatch).not.toHaveBeenCalled(); // claimFreeCastLatchIfNeeded skips non-AoV lanes — a stray stamp would block this round's AoV recast
    expect(setRuntimeValue).not.toHaveBeenCalled();        // no slot paid, no AoV stamp
  });

  it('stale free flag with the latch already spent is REFUTED LOUD and pays — never a second free cast (fix#341(a) intersection law on the latch lane)', async () => {
    mem.set('targetEffects', auraRows());
    mem.set(LATCH, { round: 5, activeCreature: CASTER });
    getCombatSummary.mockReturnValue({ round: 5, creatures: [] });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await cast(aovSpell(), { freeCastAuthorized: true });
      expect(result.freeCastUsed).toBe(false);   // list re-query refutes the stale flag
      expect(result.slotConsumed).toBe(true);    // fail-safe toward consumption
      expect(claimOncePerRoundLatch).not.toHaveBeenCalled(); // the refuted flag never reaches the claim
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('REFUTED'), expect.objectContaining({ spellName: SPELL_NAME }));
      expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'spell_slots_level_3', 1, CAMPAIGN]]); // slot only, latch untouched
    } finally {
      errSpy.mockRestore();
    }
  });
});