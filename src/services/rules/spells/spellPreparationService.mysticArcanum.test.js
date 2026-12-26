// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-231 lane — Mystic Arcanum PREPARATION-PHASE per-level counter key select:
// a lv7 arcanum cast reads/consumes/restores mysticArcanumLevel7, never a lower
// counter. Owned HERE: authorize key-select, prepareSpellCast consume census,
// rollback key-select under twin-spent counters.
// Owned ELSEWHERE (do not regrow): oracle tri-state decisive-FALSE vs continue ->
// spellPreparationService.isFreeCastAuthorized.test.js gate #4 (#1513); increment
// cap-1 / null-coalesce / lv 6..9 gate / membership clamp ->
// spellPreparationService.incrementFreeCastResource.test.js (#1512); sheet grant
// rows -> spellCalc2024-arcanum.test.js; payment mechanics -> spellCalc2024
// arcanum rows (gate #1513 map); long-rest re-arm 'long_rest' recharge bytes ->
// restRules siblings (seam-not-clock).
//
// Disk canon (readFileSync drift-throw below, #1509-1514 streak): 5e spells.json
// Eyebite lv6 / Etherealness lv7 / Power Word Stun lv8; 2024 spells.json carries
// the SAME LEVELS (row prose/schools differ by ruleset — the level byte is what
// this fixture pins, and the service is ruleset-agnostic). classes.json quirk
// pinned honestly: 2024 ladder names are exact 'Mystic Arcanum (level N spell)'
// rows L11/13/15/17, while 5e L13/L15 prose repeats '6th-level' — the service
// gate (spellLevel 6..9 in arcanumFreeCast and isMysticArcanumLevel) keys off
// the SPELL level byte, never the feature prose, so both rulesets flow identically.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';

// ---------------------------------------------------------------------------
// Static mocks — exact census of spellPreparationService.js imports: 9 total,
// the 6 stateful ones mocked here (useRuntimeState, combatData,
// concentrationService, storage, metamagicRules, logService); the 3 pure
// readers unmocked (classFeatures, subraceSpellGrants, castingTimeUtils —
// zero runtime-store deps, verified 2026-12-25).
// Direct paths only — no barrels (#1475/#1505); unit under test never mocked.
// The useRuntimeState mock mirrors the source import list exactly; the AoV
// latch (claimOncePerRoundLatch) is never reached by these rows (no Aura
// of Vitality cast — that lane is owned by the auraOfVitality sibling).
// ---------------------------------------------------------------------------

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => undefined);
  return { setRuntimeValue, getRuntimeValue, claimOncePerRoundLatch: vi.fn() };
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
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { isFreeCastAuthorized, incrementFreeCastResource, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

// ---------------------------------------------------------------------------
// Fixture integrity (#1509-1514): every numeric byte re-verified vs disk here.
// Fabrication-ban census-first: Eyebite / Etherealness / Power Word Stun are
// REAL disk rows; no 'Test Feature' names (#1512 purge canon). BOTH ruleset
// files must carry the pinned levels — the service gate is ruleset-agnostic.
// ---------------------------------------------------------------------------

const EYEBITE = 'Eyebite';
const ETHEREALNESS = 'Etherealness';
const PWS = 'Power Word Stun';
const ARCANUM_LEVELS = [[EYEBITE, 6], [ETHEREALNESS, 7], [PWS, 8]];
for (const path of ['public/data/spells.json', 'public/data/2024/spells.json']) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const diskRows = Array.isArray(data) ? data : data.spells;
  for (const [name, want] of ARCANUM_LEVELS) {
    const row = diskRows.find(s => s.name === name);
    if (!row) throw new Error(`fixture fabrication: '${name}' is not a real disk spell row (${path})`);
    if (row.level !== want) {
      throw new Error(`fixture drift: '${name}' is lv${row.level} on disk (${path}), fixture pins lv${want}`);
    }
  }
}

const PLAYER = 'HexWarlock';
const CAMPAIGN = 'test-campaign'; // lockdown — never an old 'camp' byte (#1514)

function makeWarlockStats() {
  return {
    name: PLAYER,
    class: { name: 'Warlock', arcanums: [EYEBITE, ETHEREALNESS, PWS] },
    abilities: [{ name: 'Charisma', bonus: 3 }],
    proficiency: 5,
    spellAbilities: {
      spellCastingAbility: 'CHA',
      toHit: 8,
      saveDc: 13,
      modifier: 3,
      spell_slots_level_5: 1,
    },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    hitPoints: 70,
  };
}

// The arcanum lane consumes exactly name+level (arcanumFreeCast,
// decrementFreeCastResource, incrementFreeCastResource). school/
// casting_time are inert in this fixture (no psychic_spells/spell_breaker
// passives — the school-gated stamp lane is owned by the spellCalc2024
// shadow-arts sibling); the former hardcoded 'Necromancy' was disk-wrong for
// Etherealness (Transmutation) and Power Word Stun (Enchantment), so the inert
// bytes are dropped rather than pinned wrong.
function makeSpell(name, level) {
  return { name, level };
}

function seed(store) {
  getRuntimeValue.mockImplementation((_player, key) => store[key]);
}

function arcanumReads() {
  return getRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('mysticArcanum'));
}

describe('CLA-231 — Mystic Arcanum per-level counter key select (authorize / consume / rollback)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seed({});
  });

  // Failure-path hygiene: a row that throws mid-assertion must not leave its
  // console.error spy installed for the rows that follow.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('isFreeCastAuthorized — key select', () => {
    it('lv7-spent + lv6-armed: lv7 cast DENIES reading only mysticArcanumLevel7, lv6 cast still allows on its own key (pre-fix drained lv6 first)', () => {
      seed({ mysticArcanumLevel6: 1, mysticArcanumLevel7: 0 });
      const stats = makeWarlockStats();
      // sync boolean — no await needed, no Promise leak
      expect(isFreeCastAuthorized(PLAYER, ETHEREALNESS, 7, stats, CAMPAIGN)).toBe(false);
      // the lv7 query consulted ONLY the level-7 key, at the explicit 3-arg
      // campaign tier (toEqual on the exact arg list pins the arity)
      const [last] = arcanumReads().slice(-1);
      expect(last).toEqual([PLAYER, 'mysticArcanumLevel7', CAMPAIGN]);
      expect(arcanumReads().some(c => c[1] === 'mysticArcanumLevel6')).toBe(false);
      // lv6 arcanum is independent and still armed
      expect(isFreeCastAuthorized(PLAYER, EYEBITE, 6, stats, CAMPAIGN)).toBe(true);
      expect(arcanumReads().some(c => c[1] === 'mysticArcanumLevel6')).toBe(true);
    });

    it('non-member and case-mismatch names never reach the arcanum counter read and deny (#1457 exact-case membership)', () => {
      seed({ mysticArcanumLevel6: 1 });
      const stats = makeWarlockStats();
      expect(isFreeCastAuthorized(PLAYER, 'Circle of Death', 6, stats, CAMPAIGN)).toBe(false);
      expect(isFreeCastAuthorized(PLAYER, 'eyebite', 6, stats, CAMPAIGN)).toBe(false);
      expect(arcanumReads()).toEqual([]); // membership gate (arcanumFreeCast includes-check) short-circuits before any key read
    });
  });

  describe('prepareSpellCast — consume census (exactly one arcanum write, or none; one log row on the drain, none on refuse/pay)', () => {
    // fix#341(a) (#337S row): payment authority is the INTERSECTION — caller
    // flag AND live list (arcanumFreeCast, a FREE_CAST_CHECKS member).
    // List-backed rows sail (freeCastUsed true) but now read their own-level key
    // EXACTLY TWICE inside prepareSpellCast: the in-lane validator re-query plus the
    // consume decrement. Flag-only rows the list DENIES flip HONEST (#1348): LOUD
    // console.error + normal consumption (slot paid, or unpaid when the bank is dry) —
    // pre-fix they sailed freeCastUsed:true consuming NOTHING (the defect).
    // [spell, level, stored counters, expected freeCastUsed, expected slotConsumed,
    //  expected FULL setRuntimeValue census, expected arcanum reads, expected refuses]
    const rows = [
      // CLA-231 core: own-level drain, full census — no lv7/slot write on a lv6 cast
      [EYEBITE, 6, { mysticArcanumLevel6: 1, mysticArcanumLevel7: 1 }, true, false, [[PLAYER, 'mysticArcanumLevel6', 0, CAMPAIGN]], [[PLAYER, 'mysticArcanumLevel6', CAMPAIGN], [PLAYER, 'mysticArcanumLevel6', CAMPAIGN]], 0],
      // CLA-231 core: pre-fix [6,7,8,9] loop drained lv6 first — assert lv7 write, zero lv6 writes
      [ETHEREALNESS, 7, { mysticArcanumLevel6: 1, mysticArcanumLevel7: 1 }, true, false, [[PLAYER, 'mysticArcanumLevel7', 0, CAMPAIGN]], [[PLAYER, 'mysticArcanumLevel7', CAMPAIGN], [PLAYER, 'mysticArcanumLevel7', CAMPAIGN]], 0],
      // absent-counter quirk (arcanumFreeCast + decrement `?? 1`): auto-arms to 1 then consumes to 0 — validator + consume read the same ?? 1
      [PWS, 8, {}, true, false, [[PLAYER, 'mysticArcanumLevel8', 0, CAMPAIGN]], [[PLAYER, 'mysticArcanumLevel8', CAMPAIGN], [PLAYER, 'mysticArcanumLevel8', CAMPAIGN]], 0],
      // spent-0 is now a DECISIVE LIST DENIAL (arcanumFreeCast count>0 false): flag true refuted — LOUD,
      // zero arcanum writes (decrementFreeCastResource never runs); a lv7 spell has no slot at lv7+ (pact max lv5) -> nothing paid (#337S off-list-flags-free flip)
      [ETHEREALNESS, 7, { mysticArcanumLevel7: 0 }, false, false, [], [[PLAYER, 'mysticArcanumLevel7', CAMPAIGN]], 1],
      // level gate: lv5 name-in-list — arcanumFreeCast DENIES decisively BEFORE any key read
      // -> flag refuted LOUD, pays its lv5 warlock slot (available 1 -> 0), zero arcanum reads
      [EYEBITE, 5, { mysticArcanumLevel6: 1 }, false, true, [[PLAYER, 'spell_slots_level_5', 0, CAMPAIGN]], [], 1],
      // membership gate + case trail: lowercase non-member hits no list -> flag refuted LOUD;
      // a lv6 spell has no slot at lv6+ -> pays nothing and the ARMED level6 counter is never read or written
      ['eyebite', 6, { mysticArcanumLevel6: 1 }, false, false, [], [], 1],
    ];
    it.each(rows)('%s lv%i @ %j', async (spellName, level, store, expectedFree, expectedSlot, expectedWrites, expectedReads, expectedRefused) => {
      seed(store);
      const stats = makeWarlockStats();
      const spell = makeSpell(spellName, level);
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const res = await prepareSpellCast(spell, {}, {
        playerName: PLAYER,
        playerStats: stats,
        campaignName: CAMPAIGN,
        freeCastAuthorized: true,
      });

      expect(res.freeCastUsed).toBe(expectedFree);
      expect(res.slotConsumed).toBe(expectedSlot);
      expect(res.metaCtx.freeCastUsed).toBe(expectedFree);
      expect(res.metaCtx.slotConsumed).toBe(expectedSlot);
      // FULL write census — exactly the listed keys, nothing else
      expect(setRuntimeValue.mock.calls).toEqual(expectedWrites);
      // read ledger: own-level key, explicit campaign tier (family unify — owner unify call)
      expect(arcanumReads()).toEqual(expectedReads);
      const refuted = errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'));
      expect(refuted.length).toBe(expectedRefused); // exact-of-refused, never silent (spy restored by afterEach)
      // every-automation-must-log (#73 idiom): the arcanum decrement logs exactly
      // ONE ability_use row when the counter drains (disk name 'Mystic Arcanum',
      // note carries the 2024 disk law verbatim); the refused/paid faces log
      // NOTHING. The stamp write PRECEDES the log (ledger-order idiom).
      if (expectedFree) {
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
          type: 'ability_use',
          characterName: PLAYER,
          abilityName: 'Mystic Arcanum',
          spellName,
          note: `Mystic Arcanum free cast of ${spellName} at level ${level} — no spell slot consumed. You must finish a Long Rest before you can cast it in this way again.`,
          timestamp: expect.any(Number),
        });
        expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
      } else {
        expect(addEntry).not.toHaveBeenCalled();
      }
      // purity / input immutability (#1511/T4): inputs byte-identical after the cast
      expect(spell).toEqual(makeSpell(spellName, level));
      expect(stats).toEqual(makeWarlockStats());
    });
  });

  describe('incrementFreeCastResource — rollback key select (cap/clamp owned by #1512 sibling)', () => {
    it.each([
      // BOTH counters spent: pre-fix loop hit lv6 first (0 < 1) and restored the WRONG counter
      [ETHEREALNESS, 7, { mysticArcanumLevel6: 0, mysticArcanumLevel7: 0 }, [[PLAYER, 'mysticArcanumLevel7', 1, CAMPAIGN]], [[PLAYER, 'mysticArcanumLevel7', CAMPAIGN]]],
      // membership + case gate on the rollback face (incrementFreeCastResource): lowercase non-member never touches a key
      ['eyebite', 6, { mysticArcanumLevel6: 0 }, [], []],
    ])('rollback %s lv%i @ %j', (spellName, level, store, expectedWrites, expectedReads) => {
      seed(store);
      incrementFreeCastResource(PLAYER, spellName, level, makeWarlockStats(), CAMPAIGN);
      expect(setRuntimeValue.mock.calls).toEqual(expectedWrites);
      expect(arcanumReads()).toEqual(expectedReads);
    });
  });
});
