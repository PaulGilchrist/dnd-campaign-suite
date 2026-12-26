// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-29
/**
 * Feature-decision lane: steps/features/piercer.js (2024 Piercer feat —
 * Enhanced Critical: a piercing crit rolls one extra weapon die and rides
 * "plus 1dX [Enhanced Critical]" onto the damage envelope).
 * Closes the pass #2026 coverage gap ("piercer.js has no step test" — the
 * hook lane useAttackDamageResolution.feats.test.js keeps its consumer-
 * integration leg and could only pin the formula TOKEN because the bonus
 * die is Math.random(); here the RNG is seeded so every value is EXACT).
 *
 * Owns: the piercing+crit+damage+passives condition (all four legs, plus
 * the empty-passives-array truthiness quirk the handler's find then
 * refuses), the damage_bonus + critical_hit_piercing find bytes, the
 * weapon-die size read off ctx.attack.damage via the FIRST /(\d+)d(\d+)/
 * match (never the passive's diceType token), the seeded die value and
 * [1..ds] bounds, exact formula/total/rolls/critLabels output bytes,
 * prevData immutability, and every no-write leg returning { data:
 * prevData } BY REFERENCE with zero Math.random calls (non-crit,
 * non-piercing, missing damage/passives, off-lane passive, damage string
 * without a dice token).
 *
 * Zero module mocks: piercer.js imports NOTHING — the whole mock surface
 * is the seeded Math.random spy (tavernBrawler.test.js dice-table idiom).
 *
 * Disk anchor: public/data/2024/feats.json → "Piercer" (index "piercer"),
 * benefits[2] "Enhanced Critical" — the fixture passive's type/trigger
 * bytes are read live from that row (disk-anchor test quotes the rest).
 * 5e feats.json has NO Piercer row — 2024-only feat. The sibling Puncture
 * benefit (piercer_puncture reroll) is a DIFFERENT consumer lane
 * (automationInfoBuilder/damage.js + the popup router); this step never
 * sees it. pc.name is gate-only here — the step never reads it.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { piercer } from './piercer.js';

// ── Disk anchor + helpers ──────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PREV = { formula: '1d8+5', total: 9, rolls: [4, 5] };

// public/data/2024/feats.json → Piercer.benefits[2].automation (index "piercer").
const PIERCER_ROW = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'),
).find((f) => f.name === 'Piercer');
const PIERCER_CC_ROW = PIERCER_ROW.benefits.find(
  (b) => b.automation?.trigger === 'critical_hit_piercing',
);

function ccPassive(overrides = {}) {
  return {
    type: PIERCER_CC_ROW.automation.type,      // 'damage_bonus'
    trigger: PIERCER_CC_ROW.automation.trigger, // 'critical_hit_piercing'
    name: 'Piercer Enhanced Critical',
    ...overrides,
  };
}

function makeStats(passives) {
  return { name: 'Rogue1', automation: { passives } };
}

function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: makeStats([ccPassive()]),
    attack: { name: 'Rapier', damageType: 'piercing', damage: '1d8+5' },
    isCrit: true,
    ...overrides,
  };
}

// ── Tests ──────────────────────────────────────────────────────────

describe('piercer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('step identity: name byte and condition/handler shapes', () => {
    expect(piercer.name).toBe('piercer');
    expect(typeof piercer.condition).toBe('function');
    expect(typeof piercer.handler).toBe('function');
  });

  it('disk anchor: the 2024 feats.json Piercer Enhanced Critical row still authors the bytes the step gates on', () => {
    // If this row drifts, the find bytes below are stale — this lane fails.
    expect(PIERCER_ROW.index).toBe('piercer');
    expect(PIERCER_CC_ROW.name).toBe('Enhanced Critical');
    expect(PIERCER_CC_ROW.type).toBe('damage');
    expect(PIERCER_CC_ROW.automation).toEqual({
      type: 'damage_bonus',
      trigger: 'critical_hit_piercing',
      effect: 'extra_damage_die',
      extraDice: 1,
      diceType: 'weapon_die',
      casting_time: 'passive',
    });
  });

  it('condition opens only on piercing crit with damage and passives (all four legs)', () => {
    expect(piercer.condition(makeCtx())).toBe(true);
    expect(piercer.condition(makeCtx({ attack: { name: 'Rapier', damageType: 'Piercing', damage: '1d8' } }))).toBe(true); // case-folded byte
    expect(piercer.condition(makeCtx({ isCrit: false }))).toBe(false);
    expect(piercer.condition(makeCtx({ attack: { damageType: 'slashing', damage: '1d8' } }))).toBe(false);
    expect(piercer.condition(makeCtx({ attack: undefined }))).toBe(false);
    // && -chain short circuits expose the failing leg's byte: missing damage
    // surfaces undefined; the whole passives leg folds to !!automation?.passives.
    expect(piercer.condition(makeCtx({ attack: { damageType: 'piercing' } }))).toBeUndefined();
    expect(piercer.condition(makeCtx({ playerStats: makeStats(undefined) }))).toBe(false);
    // Pinned-as-observed: EMPTY passives array is truthy — condition opens,
    // the handler's find refuses (see no-write leg table).
    expect(piercer.condition(makeCtx({ playerStats: makeStats([]) }))).toBe(true);
  });

  it('piercing crit: seeded die rides exact formula/total/rolls/critLabels bytes; prevData never mutated', async () => {
    // Deterministic dice table (tavernBrawler.test.js idiom): d8, roll 0.99
    // → ev = floor(0.99 * 8) + 1 = 8 → total 9 + 8 = 17.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const ctx = makeCtx();
    const prev = { ...PREV, rolls: [...PREV.rolls] };

    const result = await piercer.handler(ctx, prev);

    expect(random).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      data: {
        formula: '1d8+5 plus 1d8 [Enhanced Critical]',
        total: 17,
        rolls: [4, 5, 8],
        critLabels: ['Enhanced Critical'],
      },
    });
    // Exact envelope shape: four keys, nothing else rides through.
    expect(Object.keys(result)).toEqual(['data']);
    expect(Object.keys(result.data).sort()).toEqual(['critLabels', 'formula', 'rolls', 'total']);
    // prevData immutability: the rolls copy is a new array.
    expect(prev).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
    expect(result.data.rolls).not.toBe(prev.rolls);
  });

  it('die size comes from the damage formula (first XdY match), not the passive token; bounds [1..ds]', async () => {
    // diceType token is decoration the step never reads — a mismatched
    // fixture still rolls the WEAPON die parsed from ctx.attack.damage.
    const passive = ccPassive({ diceType: 'weapon_die' });
    const stats = { name: 'Rogue1', automation: { passives: [passive] } };

    // d6 weapon: 0.5 → floor(0.5 * 6) + 1 = 4.
    let random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    let result = await piercer.handler(
      makeCtx({ playerStats: stats, attack: { damageType: 'piercing', damage: '2d6+3' } }),
      { formula: '2d6+3', total: 10, rolls: [5, 2, 3] },
    );
    expect(result.data.formula).toBe('2d6+3 plus 1d6 [Enhanced Critical]');
    expect(result.data.total).toBe(14);
    expect(result.data.rolls).toEqual([5, 2, 3, 4]);
    random.mockRestore();

    // Multi-die formula: the regex FIRST match wins (pinned quirk) — 1d10.
    random = vi.spyOn(Math, 'random').mockReturnValue(0); // low bound → ev 1
    result = await piercer.handler(
      makeCtx({ playerStats: stats, attack: { damageType: 'piercing', damage: '1d10+1d8' } }),
      PREV,
    );
    expect(result.data.formula).toBe('1d8+5 plus 1d10 [Enhanced Critical]');
    expect(result.data.total).toBe(10);
    expect(result.data.rolls).toEqual([4, 5, 1]);
    random.mockRestore();

    // High bound: (ds-1)/ds → ds. d8 at 0.875 → floor(7)+1 = 8.
    random = vi.spyOn(Math, 'random').mockReturnValue(7 / 8);
    result = await piercer.handler(makeCtx(), PREV);
    expect(result.data.total).toBe(17);
    expect(result.data.rolls).toEqual([4, 5, 8]);
    random.mockRestore();
  });

  it('critLabels append preserves pre-existing labels', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const result = await piercer.handler(makeCtx(), {
      formula: '1d8+5', total: 9, rolls: [4, 5], critLabels: ['Improved Critical'],
    });
    expect(result.data.critLabels).toEqual(['Improved Critical', 'Enhanced Critical']);
  });

  it('no-write legs return { data: prevData } BY REFERENCE with zero RNG: crit/type/trigger/damage gates', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const cases = [
      ['non-crit', makeCtx({ isCrit: false }), PREV],
      ['non-piercing', makeCtx({ attack: { damageType: 'slashing', damage: '1d8' } }), PREV],
      ['missing damage string', makeCtx({ attack: { damageType: 'piercing' } }), PREV],
      ['no passives at all', makeCtx({ playerStats: makeStats(undefined) }), PREV],
      ['empty passives array (truthy condition, find refuses)', makeCtx({ playerStats: makeStats([]) }), PREV],
      ['off-lane passive: wrong type', makeCtx({ playerStats: makeStats([{ type: 'conditional_advantage', trigger: 'critical_hit_piercing' }]) }), PREV],
      ['off-lane passive: wrong trigger (Slasher lane)', makeCtx({ playerStats: makeStats([ccPassive({ trigger: 'critical_hit_slashing' })]) }), PREV],
      ['damage without a dice token', makeCtx({ attack: { damageType: 'piercing', damage: '5' } }), PREV],
    ];

    for (const [label, ctx, prev] of cases) {
      const result = await piercer.handler(ctx, prev);
      expect(result, label).toEqual({ data: prev });
      expect(result.data, label).toBe(prev);
    }
    expect(random).not.toHaveBeenCalled(); // every refusal gates BEFORE the roll
  });
});
