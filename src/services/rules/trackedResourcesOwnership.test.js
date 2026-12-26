// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// OWNERSHIP-CLASSIFICATION lane for src/services/rules/trackedResources.js
// (improve tracked-resource-ghost-keys — completes the 03e419d35 Pool gate).
// Re-maintained 2026-12-25 (4 -> 3 its):
//   • The fighter/paladin census legs CONSOLIDATED into one parameterized
//     closed-world test. The paladin leg's hand-picked 10-key foreign-absence
//     list is replaced by the SAME closed-world membership loop as the
//     fighter leg (any future ghost fails by key name) — strictly stronger.
//     Value anchors slimmed to the anti-vacuity minimum: the value formulas
//     are pinned stronger in the siblings (trackedResources.secondWind.test.js
//     L18=4; trackedResources.test.js actionSurge 17+->2, superiority dice
//     ladder, layOnHands 5x level), so only the census-fixture values remain.
//   • The HANDLER_OWNED_LATCH never-seed leg now iterates the FULL
//     HANDLER_OWNED_LATCH_KEYS constant (self-maintaining for new latch keys)
//     instead of 4 hand-picked members. The registry-absence assertion was
//     cut as circular for unregistered keys and covered by the registry
//     golden for the rest (trackedResources.test.js exact 59-key list).
//   • The classification-coherence leg is KEPT unchanged: restRules-longRest
//     .test.js covers the long-rest re-arm BEHAVIOR, not the GATED->catalog
//     invariant or the pool-trio gating that the long-rest guard reads.
// Real getClassFeatures (NOT mocked): these are full-disk census legs.
// No timers, no campaign writes — the committed rule disk (classes.json) is
// the read-only import; the census characters are synthetic in-memory.
import { describe, it, expect } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';

import {
  ALL_TRACKED_RESOURCES,
  GATED_TRACKED_KEYS,
  HANDLER_OWNED_LATCH_KEYS,
  computeTrackedResources,
} from './trackedResources.js';

// The universal core lane — seeded for EVERY character by design
// (trackedResources.js classification block, class (1)).
const UNIVERSAL_KEYS = [
  'currentHitPoints', 'hitPoints', 'shortRestHitDice',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `spell_slots_level_${l}`),
];

// Synthetic census fixtures at the PINNED ladder levels, mirroring the live
// HZ witnesses (EvasiveFighter — the 51-key live-ghost witness; ElderPaladin
// riding layOnHandsPool at 5 x L20). public/campaigns/test-campaign is
// GITIGNORED volatile sandbox state (roster levels/subclasses have all drifted
// under this lane: on 2026-12-07 EvasiveFighter was re-leveled to L5 and
// ElderPaladin re-sworn), so the census inputs are synthetic in-memory with
// sheet-load shape only — class carries the committed 2024 disk ladder.
const fighterDisk = classes2024.find((c) => c.name === 'Fighter');
const paladinDisk = classes2024.find((c) => c.name === 'Paladin');
const fighterStats = {
  name: 'FixtureFighter',
  level: 18,
  rules: '2024',
  class: { name: 'Fighter', subclass: { name: 'Battle Master' }, class_levels: fighterDisk.class_levels },
};
const fighterBucket = computeTrackedResources(fighterStats);
const paladinBucket = computeTrackedResources({
  name: 'FixturePaladin',
  level: 20,
  rules: '2024',
  class: { name: 'Paladin', subclass: { name: 'Oath of Glory' }, class_levels: paladinDisk.class_levels },
});

describe('ownership census on the real 2024 disk: closed-world — gated keys ride owners only', () => {
  // The closed-world loop IS the census: the live HZ ghost witness (a plain
  // Fighter carrying 51 keys — sorceryPoints: 0, ragePoints: 0, kiPoints and
  // ~45 *Uses: 0 ghosts across the sorcerer/focus/ki/divine/warlock/primal
  // lanes) fails this loop by key name, as would any future ghost or casing
  // twin. The paladin leg is the only cross-lane leak census in the suite (no
  // sibling computes a PALADIN bucket), so a class gate widened to admit a
  // second class would escape every single-class gate row elsewhere.
  it('every key a Fighter L18 / Paladin L20 bucket carries is universal or owner-legitimate, at book values', () => {
    const lanes = [
      {
        label: 'FixtureFighter (Fighter/Battle Master L18)',
        bucket: fighterBucket,
        // 2024 disk ladder at L18: second_wind 4, action surges 2 (resolver
        // 17+ rule), superiority_dice 6 (disk column lv15-20).
        owned: { secondWindUses: 4, actionSurgeUses: 2, superiorityDice: 6 },
      },
      {
        label: 'FixturePaladin (Paladin/Oath of Glory L20)',
        bucket: paladinBucket,
        // channel divinity 3 (disk L20 column), layOnHands 5 x L20 = 100,
        // gloriousDefense floor 1 (no CHA datum -> minimum of once).
        owned: { channelDivinityCharges: 3, layOnHandsPool: 100, gloriousDefenseUses: 1 },
      },
    ];
    for (const { label, bucket, owned } of lanes) {
      for (const key of Object.keys(bucket)) {
        expect(
          UNIVERSAL_KEYS.includes(key) || key in owned,
          `${label}: unexpected non-owner ghost key ${key}`,
        ).toBe(true);
      }
      // Anti-vacuity anchors: the owned keys genuinely ride the bucket at the
      // book value — without these the closed-world loop would pass on an
      // empty bucket.
      for (const [key, value] of Object.entries(owned)) {
        expect(
          bucket[key],
          `${label}: owned ${key} must ride at its book value`,
        ).toEqual({ current: value, max: value });
      }
    }
  });
});

describe('handler-owned latches + classification coherence', () => {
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
    // pattern (the free once-per-Long-Rest use died behind a stuck 0). The
    // full constant is iterated so a newly added latch key is covered the
    // day it joins the class; the grant-bearing trio above makes the law
    // non-trivial for the keys it names.
    for (const key of HANDLER_OWNED_LATCH_KEYS) {
      expect(withGrants, `${key} must never be seeded`).not.toHaveProperty(key);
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
    // restRules-longRest.test.js; layOnHandsPool gating is pinned ONLY here.)
    for (const key of ['layOnHandsPool', 'preserveLifePool', 'healinglightPool']) {
      expect(GATED_TRACKED_KEYS).toContain(key);
    }
  });
});