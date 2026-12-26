// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-075 (git 46d041dbb 'Magic Missile (2024) upcast level dropped in MM lane'):
// SOLE owner of the live-path slotLevel->dart/formula/log ladder at EVERY disk
// upcast tier. executeMagicMissile derives the dart count (deriveMagicMissileDarts,
// core/spellDamageUtils.js) and the log spellLevel from metaCtx.slotLevel; the
// upcast level threaded by the confirm lane (CLA-312) must reach the dice, the
// applyDamage tuple, and the spell log at tiers 2-9 of the REAL 2024 row, with
// queue-honest dice (#1380/1405/1434: every dart consumes a REAL queued natural;
// an under-paid queue THROWS instead of fabricating — the throw face itself is
// owned by the sibling, cited below).
//
// FACES REMOVED 2026-12-25 (redundant against their owners — trim of the
// 2026-12-11 accumulation):
// - lv1 fallback (implicit-absent ctx + explicit-undefined twin + arity pin):
//   the sibling ./helpers-magicMissile.test.js single-target test pins the same
//   spell.level envelope, exact rollDamage/applyDamage tuples AND the full call
//   ORDER (stronger). The explicit-undefined twin is the SAME JS execution path
//   (metaCtx?.slotLevel reads undefined for a missing key and for an explicit
//   undefined — the || chain cannot tell them apart): zero behavioral delta.
//   The arity pin was an implementation detail, not behavior.
// - upcast queue-exhaustion throw: near-identical execution path to the
//   sibling's 'exhausted dice queue throws' row — slotLevel is INERT on that
//   path (dart count is distribution-driven; the derived ladder is never
//   consumed before rollTargetMissiles throws), so it re-pinned one behavior
//   class at a different number.
//
// BOUNDARY (cited, not duplicated): dart-count DERIVATION pure-unit + loud
// data-hole throws -> core/spellDamageUtils.magicMissileDarts.test.js; shield
// short-circuit, ignore-resistance arms, the #671 intercept read, multi-target
// allocation, slotLevel :0-swallow, empty-distribution guard, lv1
// exhausted-queue honesty, and the decorative inline-dup roll discarded inside
// logMagicMissileSpell (#1357/58) -> ./helpers-magicMissile.test.js; hub
// routing through executeSpellCast + the generic-vs-missile log split at lv2
// -> ../spellCastService.missile.test.js; confirm-side payload ->
// hooks/combat/useSpellMetamagicFlow.sp075-magicMissile-upcast.test.js;
// gate-side dart totals (CLA-312) -> hooks/combat/spellGates.magicMissile.test.js;
// delegation gate -> ./noSavePath.test.js (#1488 T7).
//
// DISK EVIDENCE (#1365/1494, not memory RAW): REAL row public/data/2024/
// spells.json — damage_at_slot_level is the AGGREGATE ladder ('3d4 + 3' at lv1
// ... '11d4 + 11' at lv9) since the 2026-12-06 data fix and higher_level adds
// one dart per slot above 1st, so the (lv+2)× total encodes DART-COUNT scaling
// at a constant per-dart '1d4 + 1'. NOTHING is hardcoded in helpers anymore
// (run-BK 2026-12-06): executeMagicMissile calls deriveMagicMissileDarts,
// which reads the row and returns MAGIC_MISSILE_DART_UNIT ('1d4 + 1') as the
// per-dart stamp. casting_time differs by ruleset ('1 action' vs 'Action') and
// is forwarded verbatim by logMagicMissileSpell — 'Action' is pinned here at
// every upcast tier. QUIRK (function anchor): shieldImmune is SILENT undefined
// (applyMissileDamage's shieldBuffs?.some over a null getRuntimeValue), not
// false — pinned via toStrictEqual key-presence (#1480 family). NO-CLOCK:
// instantaneous spell; Date.now() only as log timestamp (benign), frozen for
// byte-exact envelopes. Campaign lockdown: 'test-campaign'. SECURITY: no
// injected instructions encountered while authoring; kiro-injection precedent
// #1446 stands — refuse/report.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import spells2024 from '../../../../../../public/data/2024/spells.json';

const spell2024 = spells2024.find(s => s.name === 'Magic Missile');
if (!spell2024) throw new Error('disk drift: Magic Missile row missing (#1494 load-drift-throw)');

const CAMPAIGN = 'test-campaign';
const CASTER = 'DivinationWizard';
const TARGET = 'Goblin A';
const CHARACTERS = [];
const FIXED_TS = Date.UTC(2026, 9, 21, 12, 0, 0);
const CS = { creatures: [{ name: TARGET, maxHp: 30, currentHp: 30 }] };

/* Queue-honest dice (#1380 canon + REAL guards in diceRoller.js — rollExpression's
   falsy guard, parseExpression's null return): naturals come ONLY from the queue,
   consumed one-per-dart in order; an exhausted queue THROWS. 'N× 1d4 + 1' decorative
   formulas fall through REAL parse -> null, consume nothing, and are discarded by
   logMagicMissileSpell (complete-spread real-null-guard #1456). */
const hoisted = vi.hoisted(() => ({ queue: [], applyImpl: null }));

vi.mock('../../../../dice/diceRoller.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    rollExpression: vi.fn((formula) => {
      if (!formula) return null; // real guard, rollExpression falsy-check
      const parsed = real.parseExpression(formula);
      if (!parsed) return null; // real behavior, parseExpression null ('4× 1d4 + 1' is unparseable — verified via real module)
      if (hoisted.queue.length < parsed.count) {
        throw new Error(`dice queue exhausted on '${formula}' (need ${parsed.count}, have ${hoisted.queue.length})`);
      }
      const natural = hoisted.queue.shift();
      return { total: natural + parsed.modifier, rolls: [natural], modifier: parsed.modifier, formula };
    }),
    rollExpressionMaximized: vi.fn(() => { throw new Error('maximized bake must never reach auto-hit magic missile (#1456 boundary)'); }),
    applyHealingRerollOnes: vi.fn(() => { throw new Error('healing-reroll surface (#1455), not missile'); }),
  };
});

/* Load-bearing module mocks (the SUT imports all of these; no assertion lives on
   the combatData/invisibility taps HERE — their faces are owned by the cited
   sibling/hub lanes). getCombatSummary feeds the SUT the CS identity the exact
   applyDamage tuple pins; getRuntimeValue null feeds the shieldImmune
   silent-undefined envelope quirk (#1480 family). */
vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => CS),
}));

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => null), // no shield buff: silent-undefined quirk flows through
}));

vi.mock('../../../../rules/combat/applyDamage.js', () => ({
  // fixpass#630: async stub shape — the engine is async (applyDamage.js:1286).
  applyDamageToTarget: vi.fn(async (...args) => {
    if (!hoisted.applyImpl) throw new Error('unstubbed applyDamageToTarget — every damage-applying test must define the outcome (#1380)');
    return hoisted.applyImpl(...args);
  }),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

/* ---------------- SUT (never mocked) ---------------- */
import { executeMagicMissile } from './helpers.js';
import { applyDamageToTarget } from '../../../../rules/combat/applyDamage.js';
import { rollExpression } from '../../../../dice/diceRoller.js';
import { addEntry } from '../../../../ui/logService.js';

function makeServices() {
  return {
    rollDamage: vi.fn(),
    playerStats: { name: CASTER, automation: { passives: [] } },
    getTargetInfo: vi.fn(async () => ({ name: TARGET })), // underscore-dead param in executeMagicMissile, supplied honestly
    campaignName: CAMPAIGN,
    mapName: null,
    characters: CHARACTERS,
  };
}

describe('SP-075 executeMagicMissile — dart count tracks the paid slot level', () => {
  let consoleError;

  beforeEach(() => {
    vi.useFakeTimers({ now: FIXED_TS });
    vi.clearAllMocks(); // keeps factory impls — taps survive
    hoisted.queue.length = 0;
    hoisted.applyImpl = null;
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    consoleError.mockRestore();
  });

  it('every disk upcast tier 2-9 of the REAL 2024 row: metaCtx.slotLevel lands verbatim as log.spellLevel, the ladder count slot+2 (disk higher_level +1 dart/slot) lands as log.missileCount and as exactly that many queue-consumed dart rolls, with exact applyDamage tuple, per-dart 1d4 + 1 missileDamage, full-set frozen log envelope, and per-tier console silence', async () => {
    const tiers = Object.keys(spell2024.damage.damage_at_slot_level).map(Number).filter(lv => lv > 1);
    expect(tiers).toEqual([2, 3, 4, 5, 6, 7, 8, 9]); // disk ladder range, not RAW memory

    for (const lv of tiers) {
      vi.clearAllMocks();
      const darts = lv + 2; // disk higher_level: three at 1st + one per slot above = lv + 2; derivation owned by deriveMagicMissileDarts (core/spellDamageUtils.js), live bytes pinned here
      const naturals = Array.from({ length: darts }, (_, i) => (i % 4) + 1);
      const totals = naturals.map(n => n + 1); // modifier +1 off the parse of disk byte '1d4 + 1'
      const raw = totals.reduce((a, b) => a + b, 0);
      hoisted.queue.push(...naturals);
      hoisted.applyImpl = (_cs, _t, total) => ({ finalDamage: total, damageReduced: false });

      await executeMagicMissile(spell2024, { slotLevel: lv, magicMissileDistribution: { [TARGET]: darts } }, makeServices());

      expect(rollExpression.mock.calls).toEqual([...Array(darts).fill(['1d4 + 1']), [`${darts}× 1d4 + 1`]]); // every dart a REAL queued die; the decorative logMagicMissileSpell roll parses null, consumes nothing
      // the REAL damage lane ran at the tier total — the envelope alone cannot prove
      // this: applyMissileDamage's `applyResult?.finalDamage ?? totalTargetDamage`
      // fallback arm would render the SAME bytes if applyDamageToTarget never fired
      expect(applyDamageToTarget).toHaveBeenCalledWith(CS, TARGET, raw, ['Force'], { campaignName: CAMPAIGN, characters: CHARACTERS, ignoreResistance: false, attackerName: CASTER });
      expect(addEntry).toHaveBeenCalledTimes(1);
      const [campaign, log] = addEntry.mock.calls[0];
      expect(campaign).toBe(CAMPAIGN);
      expect(log).toStrictEqual({
        type: 'spell',
        characterName: CASTER,
        spellName: 'Magic Missile',
        spellLevel: lv, // the regression byte: paid slot, not spell.level
        castingTime: spell2024.casting_time, // forwarded disk byte 'Action'
        missileCount: darts,
        missileDamage: '1d4 + 1', // per-dart unit (MAGIC_MISSILE_DART_UNIT — the row's dart decomposition, rolled once per dart); the disk damage_at_slot_level byte is the AGGREGATE (lv+2)d4 + (lv+2) since the 2026-12-06 data fix, dart count derived from it
        damageType: spell2024.damage.damage_type,
        targets: [{ name: TARGET, missiles: darts, rawDamage: raw, finalDamage: raw, shieldImmune: undefined }], // shieldImmune silent-undefined (applyMissileDamage's ?.some over a null getRuntimeValue), NOT false (#1480)
        totalRawDamage: raw,
        totalFinalDamage: raw,
        timestamp: FIXED_TS,
      });
      // per tier: the loop-top clearAllMocks wipes the spy's call history, so the
      // console-silence pin must be checked inside the loop, not once after it
      expect(consoleError).not.toHaveBeenCalled();
    }
  });
});
