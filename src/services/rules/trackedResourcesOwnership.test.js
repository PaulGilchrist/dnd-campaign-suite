// @maintained-by-ai 2026-12-13
// OWNERSHIP-CLASSIFICATION lane for src/services/rules/trackedResources.js
// (improve tracked-resource-ghost-keys, 2026-11-14 pass — completes the
// 03e419d35 Pool gate). Re-maintained 2026-12-13 (8 -> 4 its): the real-disk
// ownership CENSUS and the CLA-364 never-seed law are this file's unique
// charter; the faces a stronger sibling pin already subsumes were cut:
//   • (a) CENSUS — synthetic fixtures at pinned ladder levels (2024 L18
//     Battle Master Fighter, the 51-key live-ghost witness; 2024 L20 Oath of
//     Glory owner leg riding layOnHandsPool: 100) against the committed
//     classes.json disk. The closed-world membership loop strictly subsumes
//     the retired 42-key named-absence list (a named ghost re-appearing fails
//     the loop by key name); the three owned-value pins are the anti-vacuity
//     anchors. The paladin leg keeps its foreign-absence list — no sibling
//     computes a PALADIN bucket, so it is the only cross-lane leak census.
//   • Case-insensitive duplicate collapse — CUT: the registry golden
//     (trackedResources.test.js, exact 60-key byte match with the retired-
//     twins comment) is strictly stronger than the registry casing scan, and
//     the bucket-casing leg is subsumed by the (a) closed-world loop (the
//     martial lane is the only lane that ever carried the lowercase twins).
//   • (c) HANDLER-OWNED LATCH law — KEPT: the grant-present never-seed
//     fixture is the strongest pin (trackedResourcesAdditional.test.js
//     delegates its tranceOfOrder lane here). The HANDLER/GATED disjoint +
//     LONG_REST-registration coherence leg was CUT: restRules-longRest.test.js
//     iterates BOTH constants over one long-rest batch (GATED loop asserts
//     absence, HANDLER loop asserts the null re-arm) — any overlap or dropped
//     registration fails that behavioral test, which is strictly stronger.
// Real getClassFeatures (NOT mocked): these are full-disk census legs.
// No timers, no campaign writes — the committed rule disk (classes.json) is
// the read-only import; the census characters are synthetic in-memory.
import { describe, it, expect } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';

import {
  ALL_TRACKED_RESOURCES,
  GATED_TRACKED_KEYS,
  computeTrackedResources,
} from './trackedResources.js';

// The universal core lane — seeded for EVERY character by design
// (trackedResources.js classification block, class (1)).
const UNIVERSAL_KEYS = [
  'currentHitPoints', 'hitPoints', 'shortRestHitDice',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `spell_slots_level_${l}`),
];

// Synthetic census fixtures at the PINNED ladder levels — public/campaigns/
// test-campaign is GITIGNORED volatile sandbox state (roster size, levels and
// subclasses have all drifted under this lane: on 2026-12-07 EvasiveFighter
// was found re-leveled to L5 and ElderPaladin re-sworn to Oath of Glory).
// The census legs need only shape+level+subclass fidelity — the subclass
// names below mirror the live witnesses but are NOT gates (gloriousDefense
// gates on class Paladin alone). Sheet-load shape mirrored: class carries the
// committed 2024 disk ladder (real getClassFeatures, NOT mocked).
const fighterDisk = classes2024.find((c) => c.name === 'Fighter');
const paladinDisk = classes2024.find((c) => c.name === 'Paladin');
const fighterStats = {
  name: 'FixtureFighter',
  level: 18,
  rules: '2024',
  class: { name: 'Fighter', subclass: { name: 'Battle Master' }, class_levels: fighterDisk.class_levels },
};
const fighterBucket = computeTrackedResources(fighterStats);
const paladinStats = {
  name: 'FixturePaladin',
  level: 20,
  rules: '2024',
  class: { name: 'Paladin', subclass: { name: 'Oath of Glory' }, class_levels: paladinDisk.class_levels },
};
const paladinBucket = computeTrackedResources(paladinStats);

describe('(a) ownership census on the real 2024 disk: gated keys ride owners only', () => {
  // The live HZ census: EvasiveFighter (Fighter — not sorcerer/barbarian/
  // monk/paladin/warlock/druid/ranger) carried 51 keys including
  // `sorceryPoints: 0`, `ragePoints: 0`, `kiPoints` and ~45 `*Uses: 0`
  // ghosts (sorcery/focus/ki/layOnHands/preserveLife/healinglight/
  // gloriousDefense/warPriest/divineIntervention/channelDivinity/bardic/
  // wildShape/naturalRecovery/moonlightStep/cosmicOmen/_Star_Map/
  // _Steps_of_the_Fey/warlockPactMagic/darkOnesLuck/lucky/wholeness/
  // featsOfChaos/arcaneWard/psionic/telekineticThrust/adrenalineRush/
  // naturesVeil/tireless/favoredEnemy/stonecunning/stonesEndurance/
  // stormsThunder/uncannyMetabolism/sorcerousRestoration/mysticArcanum6-9).
  // The closed-world loop below IS the census: any of those (or any future
  // ghost, any casing twin) re-appearing on the bucket fails by key name.
  it('EvasiveFighter: every key the bucket DOES carry is universal or fighter-owned', () => {
    const FIGHTER_OWNED = ['secondWindUses', 'actionSurgeUses', 'superiorityDice'];
    for (const key of Object.keys(fighterBucket)) {
      expect(
        UNIVERSAL_KEYS.includes(key) || FIGHTER_OWNED.includes(key),
        `unexpected non-owner ghost key ${key}`,
      ).toBe(true);
    }
    // Anti-vacuity anchors: the genuinely-owned fighter keys ride the 2024
    // disk ladder at the fixture's pinned level (18 — the ladder these
    // constants were derived from; the campaign-disk original drifted to L5
    // on 2026-12-07 and is no longer the input): second_wind 4 (2024 ladder
    // 17+), action surges 2 (resolver rule 17+ → 2), superiority_dice 6.
    expect(fighterBucket.secondWindUses).toEqual({ current: 4, max: 4 });
    expect(fighterBucket.actionSurgeUses).toEqual({ current: 2, max: 2 });
    expect(fighterBucket.superiorityDice).toEqual({ current: 6, max: 6 });
  });

  it('ElderPaladin owner leg: layOnHandsPool rides at 5 × L20; foreign-class keys are ABSENT', () => {
    // Owner lane stays byte-identical (criteria 5): 5 × L20 = 100 pool. The
    // value pin is also this leg's anti-vacuity anchor — without it the
    // absence loop below would pass on an empty bucket. (gloriousDefenseUses
    // presence is pinned stronger by trackedResourcesAdditional.test.js:
    // max(CHA,1) value rows + non-paladin ABSENT.)
    expect(paladinBucket.layOnHandsPool).toEqual({ current: 100, max: 100 });
    // Cross-lane leak census: no sibling file computes a PALADIN bucket, so
    // this is the only pin that a divine-lane character carries zero
    // sorcerer/martial/primal/warlock keys — a class gate widened to admit a
    // second class would escape every single-class gate row in the siblings.
    // (S267: 'warlockPactMagic' was removed from this live-key list with the
    // key's retirement — its absence is now pinned GLOBALLY stronger: golden
    // registry 59-key + seed-face not.toHaveProperty pins in
    // trackedResources.test.js cover owner and non-owner alike.)
    for (const key of [
      'sorceryPoints', 'ragePoints', 'kiPoints', 'focusPoints',
      'healinglightPool', 'preserveLifePool',
      'secondWindUses', 'actionSurgeUses', 'superiorityDice',
      'wildShapeUses', 'luckyPoints',
    ]) {
      expect(paladinBucket, `${key} must not exist on the non-owner paladin`).not.toHaveProperty(key);
    }
  });
});

describe('(c) handler-owned latches + classification coherence', () => {
  it('HANDLER_OWNED_LATCH_KEYS members are NEVER seeded (even with their grants present) — the null-as-available CLA-364 law', () => {
    const withGrants = computeTrackedResources({
      ...fighterStats,
      automation: {
        bonusActions: [{ type: 'trance_of_order' }],
        passives: [{ type: 'warrior_of_the_gods' }],
        reactions: [{ type: 'warping_implosion' }],
      },
    });
    // tranceOfOrderUses / warpingImplosionUses / warriorofthegodsPool etc.
    // must stay out of `_trackedResources` for EVERY character — owners
    // included — a grant-time 0-seed there is the CLA-364 BUG-A poisoning
    // pattern (the free once-per-Long-Rest use died behind a stuck 0).
    for (const key of ['tranceOfOrderUses', 'warpingImplosionUses', 'restoreBalanceUses', 'warriorofthegodsPool']) {
      expect(withGrants, `${key} must never be seeded`).not.toHaveProperty(key);
      expect(ALL_TRACKED_RESOURCES, `${key} must stay out of the seed registry`).not.toContain(key);
    }
  });

  it('classification coherence: every GATED key is catalog-registered (except the two documented computed-not-registered keys), and the pool trio stays gated', () => {
    // GATED -> catalog: applyServerOverride re-adds a server-only value ONLY
    // for a key ALL_TRACKED_RESOURCES knows, so a GATED key missing from the
    // catalog could never be re-added once absent. The two documented
    // exceptions are computed-not-registered keys (darkOnesLuckUses is pinned
    // by the base lane's two-way Venn; _Star_Map_freeCastCount by the
    // subclass lane's override arm).
    const KNOWN_REGISTRY_GAPS = ['darkOnesLuckUses', '_Star_Map_freeCastCount'];
    for (const key of GATED_TRACKED_KEYS) {
      expect(
        ALL_TRACKED_RESOURCES.includes(key) || KNOWN_REGISTRY_GAPS.includes(key),
        `${key} classified GATED but missing from ALL_TRACKED_RESOURCES`,
      ).toBe(true);
    }
    // 03e419d35 parity: the shipped pool trio is gated-owned-only. The
    // long-rest re-arm guard reads GATED_TRACKED_KEYS — an un-gated pool
    // null-fans a ghost row into EVERY non-owner bucket at long rest.
    // (preserveLife/healinglight membership is also pinned behaviorally by
    // restRules-longRest.test.js; layOnHandsPool is pinned ONLY here.)
    for (const key of ['layOnHandsPool', 'preserveLifePool', 'healinglightPool']) {
      expect(GATED_TRACKED_KEYS).toContain(key);
    }
  });
});
