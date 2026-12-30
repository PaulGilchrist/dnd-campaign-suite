// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:51:05
// Last-write note 2026-12-29 (LEVEL-face no-fallback fix — addCoreResources
// shortRestHitDice `|| 0` retired): added the corrupt-level refusal pin below;
// the @maintained-by-ai marker above is preserved untouched.
// Last-write note 2026-12-29 (MAX-HP-face no-fallback fix — addCoreResources
// hitPoints `|| 0` retired): flipped the 'hitPoints missing -> {0,0}' arm to
// the loud-refusal form, added the dedicated corrupt-max-HP refusal pin, and
// gave the Venn/focus/short-rest happy-path fixtures an explicit finite
// hitPoints (a hydrated character always carries the rules-engine stamp); the
// @maintained-by-ai marker above is preserved untouched.
// Canonical lane for src/services/rules/trackedResources.js — the seed-registry
// face of the resource system. Registry shape: key -> { current, max }, seeded
// once per character load (App.jsx -> applyServerOverride ->
// trackedResourcesToStoreEntries; compute invoked by rulesFactory.js). NO
// CLOCK here: no Date.now/setTimeout/setInterval/expiry arithmetic in the
// module — recovery is seam-declared in effects/restRules-constants.js
// (SHORT_REST_RESOURCES / LONG_REST_RESOURCES), tested by the restRules lanes.
//
// Lane ownership (sibling files — duplicates removed from here, cross-file
// trims reported only):
//   trackedResources.secondWind.test.js -> computeSecondWindMax + the
//     secondWindUses seed lane (5e canon 1, 2024 disk table verbatim, gate arms)
//   trackedResourcesAdditional.test.js  -> adrenalineRush, darkOnesLuck,
//     gloriousDefense, naturalRecovery, arcaneWard, mysticArcanum PRESENCE,
//     healinglight, favoredEnemy, moonlightStep, cosmicomen, featsOfChaos,
//     invocation contract, purity
//   trackedResourcesSubclass.test.js    -> _Star_Map, _Steps_of_the_Fey, tireless,
//     naturesVeil, stonecunning, stonesEndurance, stormsThunder, preserveLife,
//     applyServerOverride EXTRA arms (registry adds, null-for-new-key, unknown,
//     non-object, purity identity asserts)
//   trackedResourcesOwnership.test.js   -> non-owner bucket census,
//     handler-owned latch classification, tranceOfOrder
//   psionicStrikeHandler.thrustRestGate.test.js -> telekineticThrustUses seed
//   restRules-shortRest.superiorityFs010.test.js -> superiority short-rest byte;
//     its header delegates the max-count computation HERE
// This file keeps: registry golden + two-way Venn, core seeds, feature-driven
// tables, class/ruleset gate ladders, the override merge contract (null-preserve
// + falsy-0 arms), store projection, and the mysticArcanum ABSENCE half
// (absence-gate is unique here; presence lives in Additional).
//
// sorceryPoints cited anchors PRESERVED (incoming cite #1517:
// trackedResources.js:7/:120 — module lines, module untouched):
//   registry :7 'sorceryPoints'  -> pinned by 'ALL_TRACKED_RESOURCES' golden
//   seed    :120 maxSorceryPoints -> pinned by 'feature-driven seeds' table
//
// Kill-matrix (analytic declaration; every mutation below flips >=1 assertion):
//   drop/rename/re-add ANY registry key -> golden + Venn; swap ?? 0 ->
//   0-default rows in core seed table; flip actionSurge gates (17/2 ladder,
//   exact-level 5e row) and other level gates (15/7, 10/9, 6/5, 5*level) ->
//   ladder rows; falsy-check instead of != null in applyServerOverride ->
//   serverValue 0 row; >= vs > clamps / drop Math.max(1,..) -> warPriest,
//   lucky, superiority, bard (W1(a) floor) rows; drop class gates -> non-class rows; inline
//   classLevel row-lookup (exact-level match) -> actionSurge 5e miss row;
//   store projection reading max instead of current -> full-set toEqual.
//
// Mock census: trackedResources.js imports exactly 1 of 1 exports from
// ../character/classFeatures.js (getClassFeatures) — mocked completely, 1 of 1.
// Unit under test (trackedResources.js) is NEVER mocked. No dead module mocks.
//
// 2026-12-25 maintain pass (15 -> 15 its, names + trims only — every lane
//   re-verified against the source and the sibling charters):
//   RENAMED two stale names whose assertions already said ABSENT: the
//   feature-driven test ('absent features seed 0' -> owned-only ABSENT) and
//   the superiority test ('non-fighter 0' -> ABSENT).
//   TRIMMED the warlockPactMagic bare-warlock arm — subsumed by the Venn
//   test's not.toHaveProperty('warlockPactMagic') on its Warlock fixture
//   (both fixtures carry empty class_levels, so the row-read resurrection
//   arms are the only unique killers and they stay).
//   KEPT the superiority lane's disk-law pins (lv3/lv10 prose quotes, 2024
//   ladder census, S264 'd1Os' typo guard): they are the ONLY pins of those
//   data corrections repo-wide (sibling charter check 2026-12-25) — flagged
//   for a future data-census lane, not removed here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';
import classes5e from '../../../public/data/classes.json';

vi.mock('../character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

import { getClassFeatures } from '../character/classFeatures.js';
import {
  ALL_TRACKED_RESOURCES,
  GATED_TRACKED_KEYS,
  computeTrackedResources,
  applyServerOverride,
  trackedResourcesToStoreEntries,
} from './trackedResources.js';

function basePlayerStats(extra = {}) {
  return {
    level: 5,
    rules: '5e',
    class: { name: 'Wizard', class_levels: [], major: {}, subclass: {} },
    abilities: [],
    feats: [],
    ...extra,
  };
}

const wizardClass = (extra = {}) => ({ name: 'Wizard', class_levels: [], major: {}, subclass: {}, ...extra });

// Table row runner: keying the assertion by row name so a failure names the row.
function expectPool(stats, key, expected, label) {
  const result = computeTrackedResources(stats);
  expect({ [label]: result[key] }).toEqual({ [label]: expected });
  return result;
}

// ── public surface ──────────────────────────────────────────────

describe('ALL_TRACKED_RESOURCES (registry golden)', () => {
  it('is the exact 59-key registry, byte-for-byte, in declaration order', () => {
    expect(ALL_TRACKED_RESOURCES).toEqual([
      'currentHitPoints',
      'hitPoints',
      'sorceryPoints', // :7 — cited anchor (#1517)
      'innateSorceryUses',
      'focusPoints',
      'kiPoints',
      'channelDivinityCharges',
      'bardicInspirationUses',
      'wildShapeUses',
      // improve ghost-keys (case-dup pass): the legacy lower-case twins
      // 'secondWindUses'/'actionSurgeUses' are RETIRED (were intentional
      // under the old seed; camelCase is the single canonical casing —
      // see trackedResources.js catalog note).
      'secondWindUses',
      'actionSurgeUses',
      'actionSurgeUsedThisRound',
      'ragePoints',
      'layOnHandsPool',
      'preserveLifePool',
      'gloriousDefenseUses',
      'superiorityDice',
      'psionicEnergy',
      'telekineticThrustUses',
      'arcaneRecoveryLevels',
      'naturalRecoverySlots',
      'arcaneWardHp',
      'arcaneWardMax',
      // S267 (Class E): 'warlockPactMagic' is RETIRED from the registry — a
      // phantom counter with zero spend-side consumers post-S257; the canonical
      // Pact Magic pool is the universal spell_slots_level_N lane below.
      'sorcerousRestorationUses',
      'uncannyMetabolismUses',
      'rageOfTheGodsUses',
      'warPriestUses',
      'luckyPoints',
      'divineInterventionUses',
      'wholenessOfBodyUses',
      'adrenalineRushUses',
      'naturesVeilUses',
      'favoredEnemyUses',
      'stonecunningUses',
      'stonesEnduranceUses',
      'stormsThunderUses',
      'tirelessUses',
      'moonlightStepUses',
      'dreadAmbushUses',
      'cosmicOmenUses',
      // CLA-364 BUG-A: tranceOfOrderUses is NOT here (handler-owned
      // null-as-available latch; a 0-seed killed the free first use).
      'shortRestHitDice',
      'spell_slots_level_1',
      'spell_slots_level_2',
      'spell_slots_level_3',
      'spell_slots_level_4',
      'spell_slots_level_5',
      'spell_slots_level_6',
      'spell_slots_level_7',
      'spell_slots_level_8',
      'spell_slots_level_9',
      'tamedSurgeUses',
      'featsOfChaosUses',
      'mysticArcanumLevel6',
      'mysticArcanumLevel7',
      'mysticArcanumLevel8',
      'mysticArcanumLevel9',
      'isDead',
      '_Steps_of_the_Fey_freeCastCount',
      'healinglightPool',
    ]);
  });
});

// ── computeTrackedResources ─────────────────────────────────────

describe('computeTrackedResources', () => {
  beforeEach(() => vi.clearAllMocks());

  it('seeds nothing for null playerStats; core pools mirror hitPoints, spell slots (??: missing defaults 0), level', () => {
    expect(computeTrackedResources(null)).toEqual({});

    const result = computeTrackedResources(basePlayerStats({
      level: 8,
      hitPoints: 35,
      spellAbilities: { spell_slots_level_1: 4, spell_slots_level_4: 1 },
    }));
    expect(result.hitPoints).toEqual({ current: 35, max: 35 });
    expect(result.currentHitPoints).toEqual({ current: 35, max: 35 });
    expect(result.shortRestHitDice).toEqual({ current: 8, max: 8 });
    expect({
      l1: result.spell_slots_level_1,
      l4: result.spell_slots_level_4,
      l9: result.spell_slots_level_9,
    }).toEqual({
      l1: { current: 4, max: 4 },
      l4: { current: 1, max: 1 },
      l9: { current: 0, max: 0 }, // ?? 0 for absent spellAbilities entries
    });

    // Class A (no-fallback law) — the MAX-HP face flip: a missing max HP is
    // CORRUPT (the rules engine stamps playerStats.hitPoints on every hydrated
    // load — rules.js getPlayerStats runs before this compute), and the
    // retired `|| 0` tail FOLDED the NaN into a fabricated {0,0} bucket. The
    // honest face: loud refusal + BOTH HP keys ABSENT (pinned in full by the
    // dedicated corrupt-max-HP test below).
    const hpSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const corruptHp = computeTrackedResources(basePlayerStats({ level: 1 }));
      const loud = hpSpy.mock.calls.filter(c => String(c[0]).includes('[trackedResources] addCoreResources: refusing to seed hitPoints'));
      expect(loud).toHaveLength(1);
      expect(corruptHp).not.toHaveProperty('hitPoints');
      expect(corruptHp).not.toHaveProperty('currentHitPoints');
    } finally {
      hpSpy.mockRestore();
    }
  });

  // Class A (no-fallback law) — the LEVEL face of the shortRestHitDice seed
  // (the addCoreResources `|| 0` tail retired here; the landed LEVEL-face
  // idiom is summonSpiritHandler.js:650 / attackRollBonuses.js:333). The
  // UPLOAD lane persists characters with no level validation, so a corrupt
  // level is reachable at this seed seam: the old `|| 0` FABRICATED a 0
  // hit-dice pool; the honest face is a loud refusal + the key ABSENT (never
  // a fabricated 0), while the sibling faces in the same call seed normally.
  it('shortRestHitDice: corrupt level (undefined/"3"/NaN) refuses loudly and seeds NOTHING for the key; finite level rides unchanged', () => {
    getClassFeatures.mockReturnValue(undefined);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const [label, level] of [['undefined', undefined], ['non-numeric "3"', '3'], ['NaN', NaN]]) {
        errSpy.mockClear();
        const result = computeTrackedResources(basePlayerStats({ level, hitPoints: 35 }));
        // Loud refusal naming the face + the corrupt raw value.
        const loud = errSpy.mock.calls.filter(c => String(c[0]).includes('[trackedResources] addCoreResources: refusing to seed shortRestHitDice'));
        expect(loud, label).toHaveLength(1);
        // Honest refusal: the key is ABSENT — never a fabricated {0,0}.
        expect(result, label).not.toHaveProperty('shortRestHitDice');
        // The OTHER faces in the same call still seed normally.
        expect(result.hitPoints, label).toEqual({ current: 35, max: 35 });
        expect(result.currentHitPoints, label).toEqual({ current: 35, max: 35 });
        expect(result.spell_slots_level_1, label).toEqual({ current: 0, max: 0 });
      }

      // Happy path unchanged: a finite level seeds the pool verbatim, silently
      // (finite hitPoints — a hydrated character always carries the
      // rules-engine stamp; the corrupt face is pinned by the tests below).
      errSpy.mockClear();
      const ok = computeTrackedResources(basePlayerStats({ level: 8, hitPoints: 35 }));
      expect(errSpy).not.toHaveBeenCalled();
      expect(ok.shortRestHitDice).toEqual({ current: 8, max: 8 });
    } finally {
      errSpy.mockRestore();
    }
  });

  // Class A (no-fallback law) — the MAX-HP face of the same corrupt-row family
  // (the siblings landed today: the shortRestHitDice LEVEL guard above and
  // resolveArcaneWardMax's guards in Additional; the idiom is
  // summonSpiritHandler.js:650 / attackRollBonuses.js:333). The rules engine
  // stamps playerStats.hitPoints = getHitPoints(...) (rules.js getPlayerStats,
  // before this compute via rulesFactory.js:145) and a corrupt level — the
  // UPLOAD lane persists characters with no level validation — makes it NaN;
  // the retired `|| 0` tail (NaN is falsy) then FOLDED it into a fabricated
  // {0,0} hitPoints/currentHitPoints bucket, which made the character
  // unhealable and combat-entry-dead, persisted by the first full-store POST.
  // Validate-first: non-finite → loud console.error + honest refusal — seed
  // NEITHER key (the keys stay ABSENT, never a fabricated 0), while the
  // sibling faces in the same call (spell slots, shortRestHitDice) seed
  // normally. Raw Number.isFinite — a numeric-string max HP is the corrupt
  // face the family refuses.
  it('hitPoints/currentHitPoints: corrupt max HP (undefined/NaN/"40") refuses loudly and seeds NOTHING for either key; finite max HP rides unchanged', () => {
    getClassFeatures.mockReturnValue(undefined);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const [label, hitPoints] of [['undefined', undefined], ['NaN', NaN], ['non-numeric "40"', '40']]) {
        errSpy.mockClear();
        const result = computeTrackedResources(basePlayerStats({ level: 5, hitPoints }));
        // Loud refusal naming the face + the corrupt raw value.
        const loud = errSpy.mock.calls.filter(c => String(c[0]).includes('[trackedResources] addCoreResources: refusing to seed hitPoints'));
        expect(loud, label).toHaveLength(1);
        // Honest refusal: BOTH HP keys ABSENT — never a fabricated {0,0}.
        expect(result, label).not.toHaveProperty('hitPoints');
        expect(result, label).not.toHaveProperty('currentHitPoints');
        // The sibling faces in the same call still seed normally.
        expect(result.spell_slots_level_1, label).toEqual({ current: 0, max: 0 });
        expect(result.shortRestHitDice, label).toEqual({ current: 5, max: 5 });
      }

      // Happy path unchanged: a finite max HP seeds {current,max} verbatim, silently.
      errSpy.mockClear();
      const ok = computeTrackedResources(basePlayerStats({ level: 5, hitPoints: 35 }));
      expect(errSpy).not.toHaveBeenCalled();
      expect(ok.hitPoints).toEqual({ current: 35, max: 35 });
      expect(ok.currentHitPoints).toEqual({ current: 35, max: 35 });
    } finally {
      errSpy.mockRestore();
    }
  });

  it('registry Venn both directions: owned-only seeds; declared exceptions are the documented latch sets', () => {
    // Kitchen-sink fixture exercises the Warlock adders. improve
    // ghost-keys (ownership pass): class-agnostic adders NO LONGER seed
    // 0-ghosts — every STATICALLY_OWNABLE key appears only for its owner
    // (GATED_TRACKED_KEYS), so this Fiend-patron Warlock compute yields the
    // universal core lane + its owned Warlock/Fiend keys and nothing else.
    getClassFeatures.mockReturnValue({ arcanumLevels: { level6: 1, level7: 1, level8: 1, level9: 1 } });
    // hitPoints: a hydrated character always carries the rules-engine stamp
    // (rules.js getPlayerStats runs before this compute) — the fixture mirrors
    // it so the universal core lane seeds truthfully (the corrupt face is
    // pinned by the dedicated test above; without it the guard would refuse
    // the pair and this test's "12 universal core keys" set would shift).
    const result = computeTrackedResources(basePlayerStats({
      class: wizardClass({ name: 'Warlock', major: { name: 'Fiend' } }),
      automation: {},
      proficiency: 2,
      hitPoints: 35,
    }));

    const computedKeys = Object.keys(result);
    const computedOnly = computedKeys.filter((k) => !ALL_TRACKED_RESOURCES.includes(k)).sort();
    const registryOnly = ALL_TRACKED_RESOURCES.filter((k) => !(k in result)).sort();

    // Computed but absent from registry (reported quirk: harmless today because
    // applyServerOverride only consults the registry for server-only keys).
    // _Star_Map_freeCastCount is no longer computed here — Stars-owned only now:
    expect(computedOnly).toEqual(['darkOnesLuckUses']);

    // Registry keys absent from this compute = every GATED key the fixture
    // does NOT own, plus the handler/exec-owned latches that are NEVER
    // seeded (restored by restRules seams). Exact seeded set for this
    // fixture: the 12 universal core keys + the four Mystic Arcanum levels
    // (the retired warlockPactMagic phantom — S267 — is seeded for NOBODY,
    // owner included; see the not.toHaveProperty pin below).
    const UNSEEDED_LATCHES = [
      'actionSurgeUsedThisRound',
      'dreadAmbushUses',
      'isDead',
      'rageOfTheGodsUses',
      'tamedSurgeUses',
    ];
    const expectRegistryOnly = ALL_TRACKED_RESOURCES.filter(
      (k) => (GATED_TRACKED_KEYS.includes(k) && !k.startsWith('mysticArcanum'))
        || UNSEEDED_LATCHES.includes(k),
    ).sort();
    expect(registryOnly).toEqual(expectRegistryOnly);
    // Every gated key listed above is genuinely unowned by this fixture
    // (no accidental gate-open), the universal core lane is fully seeded,
    // and the RETIRED warlockPactMagic phantom (S267) is never seeded —
    // not even for its own class owner:
    expect(result).not.toHaveProperty('warlockPactMagic');
    expect(result.darkOnesLuckUses).toEqual({ current: 1, max: 1 });
  });

  it('feature-driven seeds (incl. sorceryPoints :120 anchor) map 1:1 from getClassFeatures; absent features seed ABSENT keys (owned-only)', () => {
    getClassFeatures.mockReturnValue({
      maxSorceryPoints: 5,
      maxInnateSorcery: 3,
      maxChannelDivinity: 2,
      maxWildShapeUses: 2,
      arcaneRecoveryLevels: 3,
      uncannyMetabolismUses: 2,
    });
    const result = computeTrackedResources(basePlayerStats());
    expect({
      sorceryPoints: result.sorceryPoints, // :120
      innateSorceryUses: result.innateSorceryUses,
      channelDivinityCharges: result.channelDivinityCharges,
      wildShapeUses: result.wildShapeUses,
      arcaneRecoveryLevels: result.arcaneRecoveryLevels,
      uncannyMetabolismUses: result.uncannyMetabolismUses,
    }).toEqual({
      sorceryPoints: { current: 5, max: 5 },
      innateSorceryUses: { current: 3, max: 3 },
      channelDivinityCharges: { current: 2, max: 2 },
      wildShapeUses: { current: 2, max: 2 },
      arcaneRecoveryLevels: { current: 3, max: 3 },
      uncannyMetabolismUses: { current: 2, max: 2 },
    });

    // features undefined (getClassFeatures returns undefined) -> the
    // feature-owned keys are ABSENT (owned-only pass, GATED_TRACKED_KEYS).
    getClassFeatures.mockReturnValue(undefined);
    const zeroed = computeTrackedResources(basePlayerStats());
    expect(zeroed).not.toHaveProperty('sorceryPoints');
    expect(zeroed).not.toHaveProperty('innateSorceryUses');
  });

  it('focusPoints and kiPoints mirror each other; class_levels row wins over features fallback', () => {
    getClassFeatures.mockReturnValue({ maxFocusPoints: 4 });
    let result = computeTrackedResources(basePlayerStats({
      class: wizardClass({ class_levels: [{ level: 5, focus_points: 2 }] }),
    }));
    expect(result.focusPoints).toEqual({ current: 2, max: 2 });
    expect(result.kiPoints).toEqual({ current: 2, max: 2 });

    result = computeTrackedResources(basePlayerStats({
      class: wizardClass({ class_levels: [{ level: 5 }] }),
    }));
    expect(result.focusPoints).toEqual({ current: 4, max: 4 });
    expect(result.kiPoints).toEqual({ current: 4, max: 4 });
  });

  // fixpass#480 twin family (CLASS C — the healingHandler
  // gateMonkHealCommit spend-chokepoint finiteness idiom mirrored at this
  // lane's seed write seam; the in-file resolvePsionicEnergyMax seed-gate
  // twin shape): a corrupt-TRUTHY focus_points face must not launder into
  // the pools — the `maxFP > 0` seed gate COERCES '5'/true/[5] TRUE (a raw
  // corrupt value would seed) and skips 'abc' SILENTLY. Validate-first:
  // non-finite authored face → loud console.error + seeds NOTHING from
  // itself; the independently-guarded features rung speaks as it does for
  // an ABSENT face. Absence stays SILENT (class-agnostic lane — a non-Monk
  // row authors no focus_points by rule).
  it('corrupt focus_points face refuses loudly and seeds nothing from itself; absent face stays silent', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // hitPoints: finite — a hydrated character always carries the rules-engine
    // stamp, so the hitPoints face stays silent and this test's console
    // assertions pin ONLY the focus_points face.
    const rowWithFP = (focus_points) => basePlayerStats({
      class: wizardClass({ class_levels: [{ level: 5, focus_points }] }),
      hitPoints: 35,
    });

    // Corrupt face + funded features rung: loud refusal naming the defect;
    // the corrupt face seeds nothing — the features rung funds (never the
    // raw corrupt value).
    getClassFeatures.mockReturnValue({ maxFocusPoints: 4 });
    const corrupt = computeTrackedResources(rowWithFP('abc'));
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('authors a non-finite focus_points'),
      'Wizard', 'level:', 5, 'raw:', 'abc', ')'
    );
    expect(corrupt.focusPoints).toEqual({ current: 4, max: 4 });
    expect(corrupt.kiPoints).toEqual({ current: 4, max: 4 });

    // Corrupt face + unfunded features rung: ABSENT (never a 0-ghost, never
    // the raw corrupt value).
    getClassFeatures.mockReturnValue({ maxFocusPoints: 0 });
    const corruptUnfunded = computeTrackedResources(rowWithFP('abc'));
    expect(corruptUnfunded).not.toHaveProperty('focusPoints');
    expect(corruptUnfunded).not.toHaveProperty('kiPoints');

    // Absent face stays SILENT; the features rung funds.
    errorSpy.mockClear();
    getClassFeatures.mockReturnValue({ maxFocusPoints: 4 });
    const absent = computeTrackedResources(basePlayerStats({
      class: wizardClass({ class_levels: [{ level: 5 }] }),
      hitPoints: 35,
    }));
    expect(errorSpy).not.toHaveBeenCalled();
    expect(absent.focusPoints).toEqual({ current: 4, max: 4 });

    // Legal numeric face honored silently (the ladder is byte-identical).
    errorSpy.mockClear();
    const legal = computeTrackedResources(rowWithFP(2));
    expect(errorSpy).not.toHaveBeenCalled();
    expect(legal.focusPoints).toEqual({ current: 2, max: 2 });
    expect(legal.kiPoints).toEqual({ current: 2, max: 2 });

    errorSpy.mockRestore();
  });

  // Second Wind is NOT re-pinned here: trackedResources.secondWind.test.js
  // owns the resolver + seed lane (5e canon 1 ignoring stray 2024 columns,
  // 2024 disk table verbatim). The retired lower-case twins are pinned by
  // this file's registry golden (the case-dup census was CUT from
  // trackedResourcesOwnership.test.js).
  it('actionSurgeUses: 5e reads the EXACT-level class_specific row (miss -> ABSENT); 2024 ladder 17->2, 2->1, <2 ABSENT; non-fighter ABSENT', () => {
    const f = (rules, level, classLevels = [], name = 'Fighter') => basePlayerStats({
      rules, level, class: wizardClass({ name, class_levels: classLevels }),
    });
    // 5e: the resolver reads class_specific.action_surges from the EXACT-level
    // row only — a stray 2024-shaped column is irrelevant here.
    expect(computeTrackedResources(f('5e', 7, [{ level: 7, class_specific: { action_surges: 2 } }])).actionSurgeUses)
      .toEqual({ current: 2, max: 2 });
    // A level-3 row must NOT satisfy a level-7 query -> ABSENT, not a 0-ghost.
    expect(computeTrackedResources(f('5e', 7, [{ level: 3, class_specific: { action_surges: 2 } }])))
      .not.toHaveProperty('actionSurgeUses');
    // 2024: level ladder, no row read.
    expect(computeTrackedResources(f('2024', 17)).actionSurgeUses).toEqual({ current: 2, max: 2 });
    expect(computeTrackedResources(f('2024', 2)).actionSurgeUses).toEqual({ current: 1, max: 1 });
    expect(computeTrackedResources(f('2024', 1))).not.toHaveProperty('actionSurgeUses');
    // Class gate under both rulesets.
    expect(computeTrackedResources(f('2024', 17, [], 'Wizard'))).not.toHaveProperty('actionSurgeUses');
  });

  it('ragePoints: 5e class_specific.rage_count, 2024 rages; missing data row / non-barbarian ABSENT (owned-only)', () => {
    let result = computeTrackedResources(basePlayerStats({
      rules: '5e', class: wizardClass({ name: 'Barbarian', class_levels: [{ level: 5, class_specific: { rage_count: 2 } }] }),
    }));
    expect(result.ragePoints).toEqual({ current: 2, max: 2 });
    result = computeTrackedResources(basePlayerStats({
      rules: '2024', class: wizardClass({ name: 'Barbarian', class_levels: [{ level: 5, rages: 3 }] }),
    }));
    expect(result.ragePoints).toEqual({ current: 3, max: 3 });
    result = computeTrackedResources(basePlayerStats({
      rules: '2024', class: wizardClass({ name: 'Barbarian', class_levels: [{ level: 5 }] }),
    }));
    expect(result).not.toHaveProperty('ragePoints'); // owned-only: 0-rage data rows seed no ghost
    result = computeTrackedResources(basePlayerStats({ class: wizardClass({ name: 'Cleric' }) }));
    expect(result).not.toHaveProperty('ragePoints'); // non-Barbarian ABSENT
  });

  it('superiorityDice: FS-010 single source — Battle Master 5e ladder / 2024 dice field / Superior Technique style 1 / non-Battle-Master ABSENT', () => {
    const bm = (rules, level, cl = {}) => basePlayerStats({
      rules, level, class: wizardClass({ name: 'Fighter', major: { name: 'Battle Master' }, class_levels: [{ level, ...cl }] }),
    });
    expect(computeTrackedResources(bm('5e', 7)).superiorityDice).toEqual({ current: 5, max: 5 });
    expect(computeTrackedResources(bm('5e', 6)).superiorityDice).toEqual({ current: 4, max: 4 });
    // fix#346 (#1318) tier-boundary arms, both sides of each DISK step
    // (5e/classes.json Battle Master lv3 'Combat Superiority': "You gain
    // another superiority die at 7th level and one more at 15th level."):
    // lv6->4 / lv7->5 and lv14->5 / lv15->6 exact. The rec's 'PHB
    // 11->5/17->6' ladder is REFUTED at disk: lv10 sits at 5 (under the
    // phantom 11/17 law it would seed 4) and lv16 sits at 6 (phantom: 5).
    expect(computeTrackedResources(bm('5e', 14)).superiorityDice).toEqual({ current: 5, max: 5 });
    expect(computeTrackedResources(bm('5e', 15)).superiorityDice).toEqual({ current: 6, max: 6 });
    expect(computeTrackedResources(bm('5e', 10)).superiorityDice).toEqual({ current: 5, max: 5 });
    expect(computeTrackedResources(bm('5e', 16)).superiorityDice).toEqual({ current: 6, max: 6 });
    expect(computeTrackedResources(bm('2024', 5, { superiority_dice: 5 })).superiorityDice).toEqual({ current: 5, max: 5 });
    expect(computeTrackedResources(bm('2024', 5, { superiority_dice: 0 }))).not.toHaveProperty('superiorityDice');
    // 2024 disk ladder BY-level census agrees with the 5e fallback shape:
    // superiority_dice column is 4 (lv3-6), 5 (lv7-14), 6 (lv15-20).
    const f2024 = classes2024.find((c) => c.name === 'Fighter');
    const sd = (lv) => f2024.class_levels.find((cl) => cl.level === lv).superiority_dice;
    expect([sd(3), sd(6), sd(7), sd(14), sd(15), sd(20)]).toEqual([4, 4, 5, 5, 6, 6]);
    // 5e disk carries NO superiority_dice field (fallback :79-81 is the law,
    // and it matches the lv3 prose quote above — fix#346 DISCHARGED-STALE).
    const f5e = classes5e.find((c) => c.name === 'Fighter');
    expect(f5e.class_levels.every((cl) => !('superiority_dice' in cl))).toBe(true);
    const bm5e = f5e.subclasses.find((s) => s.name === 'Battle Master')
      .class_levels.find((cl) => cl.level === 3).features.find((f) => f.name === 'Combat Superiority');
    expect(bm5e.description).toContain('You have four superiority dice, which are d8s');
    expect(bm5e.description).toContain('You gain another superiority die at 7th level and one more at 15th level.');
    expect(bm5e.description).not.toMatch(/at 11th level and one more at 17th level/);
    // S264 FACE 2 (2026-12-23 — UNCONDITIONAL Class B typo, #1311-reported): the
    // lv10 Improved Combat Superiority row carried 'd1Os' — a capital-O text
    // corruption of the book's 'd10s' (2014 PHB p.74: "At 10th level, your
    // superiority dice turn into d10s."; mirrors: dnd5e.wikidot.com/fighter:battle-master,
    // dnd5ecompendium.wikidot.com/battle-master, pocketdm.com.br Battle Master 2014).
    // The die-size semantics always matched the book (the ladder above) — only the
    // TEXT was corrupt; fixed markers-only. Pinned beside the lv3 dice-prose
    // citations — the same disk dice-progression lane #1311 book-verified.
    const bmIcs5e = f5e.subclasses.find((s) => s.name === 'Battle Master')
      .class_levels.find((cl) => cl.level === 10).features.find((f) => f.name === 'Improved Combat Superiority');
    expect(bmIcs5e.description).toBe('Your superiority dice turn into d10s.');
    expect(bmIcs5e.description).not.toMatch(/d1Os/);
    // 2024 BM with no class_levels row -> classLevel undefined -> ABSENT (no crash)
    expect(computeTrackedResources(basePlayerStats({
      rules: '2024', class: wizardClass({ name: 'Fighter', major: { name: 'Battle Master' } }),
    }))).not.toHaveProperty('superiorityDice');
    // non-Battle-Master fighter WITH the Superior Technique style -> exactly 1
    expect(computeTrackedResources(basePlayerStats({
      class: wizardClass({ name: 'Fighter', major: { name: 'Champion' }, fightingStyles: ['Superior Technique'] }),
    })).superiorityDice).toEqual({ current: 1, max: 1 });
    expect(computeTrackedResources(basePlayerStats({
      class: wizardClass({ name: 'Wizard', major: { name: 'Champion' } }),
    }))).not.toHaveProperty('superiorityDice');
  });

  it('warlockPactMagic is RETIRED (S267): never seeded even WITH the old 5e pact_slots / 2024 pact_slot_levels inputs — the spell-slot ladder is the canonical Pact Magic pool', () => {
    // The phantom counter's former seed inputs are present and WOULD have
    // seeded {2,2} / {3,3} pre-retirement — the key must now be absent for
    // EVERY warlock. (The bare-warlock arm is subsumed by the Venn test's
    // not.toHaveProperty('warlockPactMagic') on its Warlock fixture.) The
    // registry/override faces are pinned by the golden + the two-way Venn
    // (this file); this pins the SEED face at the exact inputs the retired
    // seed read.
    expect(computeTrackedResources(basePlayerStats({
      rules: '5e', class: wizardClass({ name: 'Warlock', class_levels: [{ level: 5, class_specific: { pact_slots: 2 } }] }),
    }))).not.toHaveProperty('warlockPactMagic');
    expect(computeTrackedResources(basePlayerStats({
      rules: '2024', class: wizardClass({ name: 'Warlock', class_levels: [{ level: 5, pact_slot_levels: 3 }] }),
    }))).not.toHaveProperty('warlockPactMagic');
  });

  it('mysticArcanum keys appear ONLY when BOTH warlock AND features.arcanumLevels (absence half; presence owned by Additional)', () => {
    // Warlock but features null -> no keys.
    getClassFeatures.mockReturnValue(null);
    let result = computeTrackedResources(basePlayerStats({ class: wizardClass({ name: 'Warlock' }) }));
    expect(['mysticArcanumLevel6', 'mysticArcanumLevel7', 'mysticArcanumLevel8', 'mysticArcanumLevel9'].filter((k) => k in result)).toEqual([]);

    // arcanumLevels present but non-warlock -> no keys.
    getClassFeatures.mockReturnValue({ arcanumLevels: { level6: 1 } });
    result = computeTrackedResources(basePlayerStats());
    expect(['mysticArcanumLevel6', 'mysticArcanumLevel7', 'mysticArcanumLevel8', 'mysticArcanumLevel9'].filter((k) => k in result)).toEqual([]);
  });

  it('class/ability-gated pools: bardic (CHA), layOnHands (5x level), divineIntervention (cleric >=10), wholeness (monk >=6), warPriest (default-1 quirk)', () => {
    const rows = [
      ['bard CHA 3', basePlayerStats({ class: wizardClass({ name: 'Bard' }), abilities: [{ name: 'Charisma', bonus: 3 }] }), 'bardicInspirationUses', { current: 3, max: 3 }],
      // W1(a) minimum-1 floor (owner ruling SESSION 20; the sibling maxGD/maxWP
      // floors below — same Math.max(bonus || 0, 1) shape): BI's max is
      // "Charisma modifier (minimum of once)" — a CHA≤10 bard seeds the
      // floored 1, never the raw 0/-1 (pre-floor these rows pinned {0,0}).
      ['bard CHA 10 (bonus 0) -> 1', basePlayerStats({ class: wizardClass({ name: 'Bard' }), abilities: [{ name: 'Charisma', bonus: 0 }] }), 'bardicInspirationUses', { current: 1, max: 1 }],
      ['bard CHA 8 (bonus -2) -> 1', basePlayerStats({ class: wizardClass({ name: 'Bard' }), abilities: [{ name: 'Charisma', bonus: -2 }] }), 'bardicInspirationUses', { current: 1, max: 1 }],
      ['bard no CHA entry -> 1 (W1(a) floor)', basePlayerStats({ class: wizardClass({ name: 'Bard' }) }), 'bardicInspirationUses', { current: 1, max: 1 }],
      // GATED (owned-only pass): the key itself is Bard-owned — non-bards get
      // no row at all (was a `: 0` ghost).
      ['bard gate: non-bard with CHA -> ABSENT', basePlayerStats({ abilities: [{ name: 'Charisma', bonus: 3 }] }), 'bardicInspirationUses', undefined],
      ['paladin lvl 5 = 25', basePlayerStats({ class: wizardClass({ name: 'Paladin' }), level: 5 }), 'layOnHandsPool', { current: 25, max: 25 }],
      ['paladin level undefined = 0', basePlayerStats({ class: wizardClass({ name: 'Paladin' }), level: undefined }), 'layOnHandsPool', { current: 0, max: 0 }],
      // Gated (improve tracked-resource-ghost-keys, CLA-364 idiom): the key is
      // ABSENT for non-paladins — no `layOnHandsPool: 0` ghost row.
      ['paladin gate: non-paladin lvl 5 -> key ABSENT', basePlayerStats({ class: wizardClass({ name: 'Sorcerer' }) }), 'layOnHandsPool', undefined],
      ['cleric lvl 10 boundary = 1', basePlayerStats({ class: wizardClass({ name: 'Cleric' }), level: 10 }), 'divineInterventionUses', { current: 1, max: 1 }],
      ['cleric lvl 9 -> ABSENT (feature grant is lv10)', basePlayerStats({ class: wizardClass({ name: 'Cleric' }), level: 9 }), 'divineInterventionUses', undefined],
      ['cleric gate: wizard lvl 15 -> ABSENT', basePlayerStats({ level: 15 }), 'divineInterventionUses', undefined],
      ['monk lvl 6 boundary = 1', basePlayerStats({ class: wizardClass({ name: 'Monk' }), level: 6 }), 'wholenessOfBodyUses', { current: 1, max: 1 }],
      ['monk lvl 5 -> ABSENT (feature grant is lv6)', basePlayerStats({ class: wizardClass({ name: 'Monk' }), level: 5 }), 'wholenessOfBodyUses', undefined],
      ['warPriest WIS 3', basePlayerStats({ class: wizardClass({ name: 'Cleric' }), abilities: [{ name: 'Wisdom', bonus: 3 }] }), 'warPriestUses', { current: 3, max: 3 }],
      ['warPriest WIS -2 clamps to 1', basePlayerStats({ class: wizardClass({ name: 'Cleric' }), abilities: [{ name: 'Wisdom', bonus: -2 }] }), 'warPriestUses', { current: 1, max: 1 }],
      ['warPriest cleric no WIS entry -> 1', basePlayerStats({ class: wizardClass({ name: 'Cleric' }) }), 'warPriestUses', { current: 1, max: 1 }],
      // Malformed ability shape (bug trackedResources.js:556, run2#2945): a
      // Wisdom entry present but WITHOUT a bonus used to yield
      // Math.max(undefined, 1) -> {current: NaN, max: NaN}. The WIS read now
      // mirrors the wisGatedPool guard (:606) — floor of once, finite.
      ['warPriest WIS entry without bonus -> 1 (finite, wisGatedPool guard)', basePlayerStats({ class: wizardClass({ name: 'Cleric' }), abilities: [{ name: 'Wisdom' }] }), 'warPriestUses', { current: 1, max: 1 }],
      // GATED (fix#336S value gate widened to a KEY gate by the owned-only
      // pass): warPriestUses is a cleric pool — non-clerics carry no row.
      ['warPriest gate: wizard, no WIS -> ABSENT', basePlayerStats(), 'warPriestUses', undefined],
    ];
    for (const [label, stats, key, expected] of rows) expectPool(stats, key, expected, label);
  });

  it('luckyPoints: proficiency-gated, case-insensitive feat match, null-safe inputs', () => {
    const rows = [
      ['Lucky feat prof 3', { feats: ['Lucky'], proficiency: 3 }, { current: 3, max: 3 }],
      ['lowercase lucky prof 4', { feats: ['lucky'], proficiency: 4 }, { current: 4, max: 4 }],
      ['other feat -> ABSENT (owned-only)', { feats: ['Alert'] }, undefined],
      ['Lucky, proficiency undefined', { feats: ['Lucky'], proficiency: undefined }, { current: 0, max: 0 }],
      ['feats null -> ABSENT', { feats: null }, undefined],
      ['feats undefined -> ABSENT', { feats: undefined }, undefined],
      ['null/undefined entries inside feats -> ABSENT', { feats: [null, 'Alert', undefined] }, undefined],
    ];
    for (const [label, extra, expected] of rows) expectPool(basePlayerStats(extra), 'luckyPoints', expected, label);
  });

  it('automation/energy gates: sorcerousRestoration passive, psionicEnergy required_major match/mismatch/missing', () => {
    const psiClass = (major, subclass, classLevels) => wizardClass({ name: 'Fighter', major: major || {}, subclass: subclass || {}, class_levels: classLevels || [] });
    const rows = [
      ['resource_restoration passive', basePlayerStats({ automation: { passives: [{ type: 'resource_restoration' }] } }), 'sorcerousRestorationUses', { current: 1, max: 1 }],
      ['other passive -> ABSENT', basePlayerStats({ automation: { passives: [{ type: 'other_type' }] } }), 'sorcerousRestorationUses', undefined],
      ['no automation object -> ABSENT', basePlayerStats(), 'sorcerousRestorationUses', undefined],
    ];
    for (const [label, stats, key, expected] of rows) expectPool(stats, key, expected, label);

    const energyRow = (major, subclass, energy) => basePlayerStats({
      class: psiClass(major, subclass, [{ level: 5, energy }]),
    });
    const psi = (stats) => computeTrackedResources(stats).psionicEnergy;
    expect(psi(energyRow({ name: 'Psi Warrior' }, {}, { required_major: 'Psi Warrior', energy_die_num: 3 }))).toEqual({ current: 3, max: 3 });
    expect(psi(energyRow({}, { name: 'Psi Warrior' }, { required_major: 'Psi Warrior', energy_die_num: 2 }))).toEqual({ current: 2, max: 2 });
    // Class A loud-gate flip (gated #13 / charter no-fallback law): the 2024
    // disk authors energy_die_num on all 36 energy rows, so a MAJOR-MATCHED
    // energy row WITHOUT it is corruption — the old `|| 0` folded it into a
    // silent fabricated fold. The honest face is unchanged (0 -> no seed ->
    // ABSENT), but the silence is removed: exactly one loud refusal. The
    // rule-defined-absent faces (major mismatch, no energy block) and an
    // explicit authored 0 (the `== null` gate boundary) all stay SILENT.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fabrications = () => errSpy.mock.calls.filter(c => String(c[0]).includes('refusing to fabricate'));
    expect(psi(energyRow({ name: 'Champion' }, {}, { required_major: 'Psi Warrior', energy_die_num: 3 }))).toBeUndefined();
    expect(psi(basePlayerStats({ class: psiClass({ name: 'Psi Warrior' }) }))).toBeUndefined();
    expect(psi(energyRow({ name: 'Psi Warrior' }, {}, { required_major: 'Psi Warrior', energy_die_num: 0 }))).toBeUndefined();
    expect(fabrications()).toHaveLength(0);
    expect(psi(energyRow({ name: 'Psi Warrior' }, {}, { required_major: 'Psi Warrior' }))).toBeUndefined();
    expect(fabrications()).toHaveLength(1);
    errSpy.mockRestore();
  });
});

// ── applyServerOverride ─────────────────────────────────────────

describe('applyServerOverride', () => {
  // The computed-key-not-in-registry override arm (_Star_Map), the extra
  // registry-add arms, unknown-key ignore and the shallow-copy purity
  // identity asserts are pinned by trackedResourcesSubclass.test.js; this
  // file keeps the two arms unique here: null PRESERVES an existing computed
  // value, and falsy-but-valid 0 APPLIES (pool-0 vs absent).
  it('merge contract: server value overrides current only; null preserves computed, falsy 0 applies; registry-key adds; unknown ignored; input never mutated', () => {
    const computed = {
      hitPoints: { current: 20, max: 20 },
      sorceryPoints: { current: 5, max: 5 },
      arcaneWardHp: { current: 8, max: 8 },
    };
    const snapshot = JSON.parse(JSON.stringify(computed));
    const result = applyServerOverride(computed, {
      hitPoints: 12,        // override current, keep max
      sorceryPoints: 0,     // falsy-but-valid 0 applies (pool-0 vs absent)
      arcaneWardHp: null,   // null = server has no value -> computed preserved
      kiPoints: 3,          // registry key absent from computed -> added {3,3}
      unknownKey: 99,       // not in ALL_TRACKED_RESOURCES -> ignored
    });

    // Full-set equality proves unknownKey was ignored and kiPoints added.
    expect(result).toEqual({
      hitPoints: { current: 12, max: 20 },
      sorceryPoints: { current: 0, max: 5 },
      arcaneWardHp: { current: 8, max: 8 },
      kiPoints: { current: 3, max: 3 },
    });
    expect(computed).toEqual(snapshot);
  });
});

// ── trackedResourcesToStoreEntries ─────────────────────────────

describe('trackedResourcesToStoreEntries', () => {
  it('projects every current value (0 observable, max never leaks) into flat store entries', () => {
    const tracked = {
      hitPoints: { current: 20, max: 35 },
      sorceryPoints: { current: 0, max: 5 },
      kiPoints: { current: 3, max: 3 },
    };
    expect(trackedResourcesToStoreEntries(tracked)).toEqual({ hitPoints: 20, sorceryPoints: 0, kiPoints: 3 });
  });
});
