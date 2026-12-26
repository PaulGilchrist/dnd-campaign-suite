// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// bardicInspirationState lane — unit home for the granted-inspiration runtime
// readers. Production consumers (grep-verified 2026-12-24): hitResolution.js
// gates defense through hasBardicInspirationDefense; handlePlainDamage.js and
// useLoggedDiceRollAttack.js gate the popup-inline offense button through
// hasBardicInspirationOffense + the die-size readers. CharSheet/DiceRoll hook
// tests mock this module in their own lanes. The <name>-biPrompt modal/key
// lane was DELETED 2026-11-18 (bug-bi-offense-modal-rider-gate-arg-shape,
// owner decision: the popup-inline button is the single offense lane) — no
// rider/prompt producer may be reintroduced.
// Constitution pins:
// - No wall-clock in this module: offers wait indefinitely; state moves only
//   at explicit seams (grant → runtime keys, consume → the popup commit
//   handler). The purity test proves readers never write the store.
// - The store fake is scope-faithful: values resolve ONLY under the holder
//   name + the test campaign, mirroring the production name-keyed store — a
//   gate reading the wrong name, campaign, or key misses and its boolean
//   flips, so scope errors fail behaviorally with no call-shape censuses.
// - Die-size ladder verified against disk, not fabricated: 5e Bard stores the
//   die in class_specific.bardic_inspiration_die, 2024 Bard in bardic_die —
//   one dataset exercises each branch (d6 → d8@5 → d10@10 → d12@15).
// - Uses envelope is dual-shape: plain number or { current }; _trackedResources
//   is the last-resort fallback when the runtime uses key is null — pinned
//   once per function (defense and offense carry their own copy of that
//   branch).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import {
  hasBardicInspirationDefense,
  hasBardicInspirationOffense,
  getBardicInspirationDieSize,
  getBardicInspirationDieSizeFromClass,
} from './bardicInspirationState.js';

import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

import classes5e from '../../../../public/data/classes.json';
import classes2024 from '../../../../public/data/2024/classes.json';
import { computeTrackedResources } from '../../rules/trackedResources.js';

// Runtime store stand-in: { [holderName]: { [key]: value } }, readable ONLY
// under CAMPAIGN — a read scoped anywhere else misses like the real store.
const CAMPAIGN = 'Campaign';
let runtime;
let warnSpy;

beforeEach(() => {
  vi.resetAllMocks();
  runtime = {};
  getRuntimeValue.mockImplementation((name, key, campaign) =>
    campaign === CAMPAIGN ? runtime[name]?.[key] : undefined
  );
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

const bard = (extra = {}) => ({
  name: 'BardPlayer',
  class: { name: 'Bard' },
  level: 1,
  ...extra,
});

describe('hasBardicInspirationDefense', () => {
  it.each([
    [JSON.stringify(['defense_add_to_ac']), true],
    [JSON.stringify(['offense_add_to_damage']), false],
    [JSON.stringify([]), false],
  ])('granted die with options %s gates defense solely on defense_add_to_ac', (options, expected) => {
    runtime.BardPlayer = {
      bardicInspirationDie: 'd6',
      bardicInspirationCombatOptions: options,
    };
    // null stats proves the granted arm adjudicates from runtime keys alone.
    expect(hasBardicInspirationDefense('BardPlayer', CAMPAIGN, null)).toBe(expected);
  });

  it('unparseable combatOptions fail closed (no defense) with a warning, never a throw', () => {
    runtime.BardPlayer = {
      bardicInspirationDie: 'd6',
      bardicInspirationCombatOptions: 'not valid json',
    };
    expect(hasBardicInspirationDefense('BardPlayer', CAMPAIGN, null)).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });

  it.each([
    { label: 'number uses above zero', rawUses: 3, stats: bard(), expected: true },
    { label: 'number uses at zero', rawUses: 0, stats: bard(), expected: false },
    { label: '{ current } uses above zero', rawUses: { current: 2 }, stats: bard(), expected: true },
    { label: '{ current } uses at zero', rawUses: { current: 0 }, stats: bard(), expected: false },
    {
      label: 'null key falls back to _trackedResources current 1',
      rawUses: null,
      stats: bard({ _trackedResources: { bardicInspirationUses: { current: 1 } } }),
      expected: true,
    },
    {
      label: 'null key falls back to _trackedResources current 0',
      rawUses: null,
      stats: bard({ _trackedResources: { bardicInspirationUses: { current: 0 } } }),
      expected: false,
    },
    {
      label: 'non-Bard class never qualifies even with uses on the key',
      rawUses: 5,
      stats: { name: 'Fighter', class: { name: 'Fighter' } },
      expected: false,
    },
    {
      label: 'missing stats deny (no throw on the null guard)',
      rawUses: 5,
      stats: null,
      expected: false,
    },
  ])('without a granted die: $label → $expected', ({ rawUses, stats, expected }) => {
    const name = stats?.name ?? 'BardPlayer';
    runtime[name] = { bardicInspirationUses: rawUses };
    expect(hasBardicInspirationDefense(name, CAMPAIGN, stats)).toBe(expected);
  });
});

describe('hasBardicInspirationOffense', () => {
  it.each([
    {
      label: 'granted die + offense option arms even at zero uses',
      die: 'd6',
      options: ['offense_add_to_damage'],
      rawUses: 0,
      stats: bard(),
      expected: true,
    },
    {
      label: 'granted die without the offense option still qualifies on number uses',
      die: 'd6',
      options: [],
      rawUses: 3,
      stats: bard(),
      expected: true,
    },
    { label: '{ current } uses envelope above zero qualifies', rawUses: { current: 2 }, stats: bard(), expected: true },
    { label: '{ current } uses envelope at zero denies', rawUses: { current: 0 }, stats: bard(), expected: false },
    {
      label: 'null key falls back to _trackedResources current 1',
      rawUses: null,
      stats: bard({ _trackedResources: { bardicInspirationUses: { current: 1 } } }),
      expected: true,
    },
    {
      label: 'null key falls back to _trackedResources current 0',
      rawUses: null,
      stats: bard({ _trackedResources: { bardicInspirationUses: { current: 0 } } }),
      expected: false,
    },
    {
      label: 'non-Bard class never qualifies even with uses (class gate, not just the count)',
      rawUses: 5,
      stats: bard({ class: { name: 'Fighter' } }),
      expected: false,
    },
  ])('runtime reads: $label → $expected', ({ die, options = [], rawUses, stats, expected }) => {
    runtime[stats.name] = {
      bardicInspirationDie: die,
      bardicInspirationCombatOptions: JSON.stringify(options),
      bardicInspirationUses: rawUses,
    };
    expect(hasBardicInspirationOffense(stats, CAMPAIGN)).toBe(expected);
  });

  it('unparseable combatOptions fail closed when there are no Bard uses', () => {
    runtime.BardPlayer = {
      bardicInspirationDie: 'd6',
      bardicInspirationCombatOptions: 'invalid json',
      bardicInspirationUses: 0,
    };
    expect(hasBardicInspirationOffense(bard(), CAMPAIGN)).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });

  it('ARG-SHAPE falsifier: a bare NAME STRING never arms — only the full playerStats object does', () => {
    // The deleted modal rider called this gate as
    // hasBardicInspirationOffense(ctx.playerStats.name, campaignName) — a
    // string whose .name is undefined — so every runtime lookup missed and the
    // offer died silently in every real lane while mocked-gate tests stayed
    // green. The gate signature is (playerStats, campaignName); callers on the
    // surviving popup-inline lane MUST pass the object. The scope-faithful
    // store fake reproduces the real name-keyed miss: a string arg resolves
    // nothing, so the gate returns false — never a true.
    runtime.BardPlayer = {
      bardicInspirationDie: 8,
      bardicInspirationCombatOptions: JSON.stringify(['offense_add_to_damage']),
      bardicInspirationUses: { current: 1, max: 1 },
    };
    const stats = bard();
    expect(hasBardicInspirationOffense(stats, CAMPAIGN)).toBe(true);
    expect(hasBardicInspirationOffense(stats.name, CAMPAIGN)).toBe(false);
  });
});

// W1(a) minimum-1 floor wiring (owner ruling SESSION 20): the seed floor in
// trackedResources.js addChannelAndInspiration seeds a fresh CHA≤10 bard
// {1,1} instead of the raw {0,0}/{-1,-1}. The seed shape itself is pinned in
// trackedResources.test.js — this test pins the SEAM: the real seed output
// feeds the gates' _trackedResources fallback (fresh bard, no runtime keys
// yet). Pre-floor the {0,0} seed made a fresh CHA≤10 bard read 0 available
// here (never offered BI); a gate-side floor must NOT exist — it would mask a
// genuinely-spent pool of 0, so the spent face stays 0 in the matrices above.
describe('W1(a) floored seed wiring — fresh CHA≤10 bard', () => {
  it('computeTrackedResources output seeds BI 1 → both availability gates read 1 with no runtime keys', () => {
    const stats = {
      name: 'BardPlayer',
      class: { name: 'Bard' },
      level: 3,
      abilities: [{ name: 'Charisma', bonus: -2 }],
    };
    stats._trackedResources = computeTrackedResources(stats);

    // Fresh bard: no runtime keys at all — both gates take the
    // _trackedResources fallback onto the floored seed.
    expect(hasBardicInspirationDefense('BardPlayer', CAMPAIGN, stats)).toBe(true);
    expect(hasBardicInspirationOffense(stats, CAMPAIGN)).toBe(true);
  });
});

describe('getBardicInspirationDieSize', () => {
  it('parses dX/number-string/plain-number dice to their numeric size; everything else is null', () => {
    const cases = [
      ['d4', 4], ['d6', 6], ['d8', 8], ['d10', 10], ['d12', 12], ['d20', 20],
      ['1d6', 6], [8, 8],
      [null, null], [undefined, null], ['', null], [0, null], [-4, null], ['invalid', null],
    ];
    for (const [die, expected] of cases) {
      runtime.BardPlayer = { bardicInspirationDie: die };
      expect(getBardicInspirationDieSize('BardPlayer', CAMPAIGN)).toBe(expected);
    }
  });
});

describe('getBardicInspirationDieSizeFromClass', () => {
  const bard5e = classes5e.find((c) => c.name === 'Bard');
  const bard2024 = classes2024.find((c) => c.name === 'Bard');

  it('walks the disk Bard ladder d6 → d8@5 → d10@10 → d12@15 on both rulesets', () => {
    // 5e disk stores the die in class_specific.bardic_inspiration_die...
    expect(bard5e.class_levels.find((cl) => cl.level === 1).bardic_die).toBeUndefined();
    // ...2024 disk stores it in bardic_die — one dataset per source branch.
    expect(bard2024.class_levels.find((cl) => cl.level === 1).bardic_die).toBeDefined();

    for (const [level, die] of [[1, 6], [4, 6], [5, 8], [9, 8], [10, 10], [14, 10], [15, 12], [20, 12]]) {
      expect(getBardicInspirationDieSizeFromClass({ class: bard5e, level })).toBe(die);
      expect(getBardicInspirationDieSizeFromClass({ class: bard2024, level })).toBe(die);
    }
  });

  it('returns null for missing stats, missing class data, or no class_level matching the level', () => {
    for (const stats of [null, undefined, {}, { class: {} }, { class: { class_levels: [{ level: 2, bardic_die: 6 }] }, level: 5 }]) {
      expect(getBardicInspirationDieSizeFromClass(stats)).toBe(null);
    }
  });

  it('prefers bardic_die over class_specific, and treats a zero die on either key as none', () => {
    expect(getBardicInspirationDieSizeFromClass({
      class: { class_levels: [{ level: 1, bardic_die: 4, class_specific: { bardic_inspiration_die: 6 } }] },
      level: 1,
    })).toBe(4);
    // bardic_die 0 falls through to class_specific...
    expect(getBardicInspirationDieSizeFromClass({
      class: { class_levels: [{ level: 1, bardic_die: 0, class_specific: { bardic_inspiration_die: 6 } }] },
      level: 1,
    })).toBe(6);
    // ...and if both are zero/absent, there is no die.
    expect(getBardicInspirationDieSizeFromClass({
      class: { class_levels: [{ level: 1, bardic_die: 0, class_specific: { bardic_inspiration_die: 0 } }] },
      level: 1,
    })).toBe(null);
  });
});

describe('purity of inspiration queries', () => {
  it('status readers never write to the runtime store — offers wait indefinitely, consumption is the popup commit handler\'s explicit clear', () => {
    runtime.BardPlayer = {
      bardicInspirationDie: 'd8',
      bardicInspirationCombatOptions: JSON.stringify([]),
      bardicInspirationUses: 2,
    };
    hasBardicInspirationDefense('BardPlayer', CAMPAIGN, bard());
    hasBardicInspirationDefense('BardPlayer', CAMPAIGN, null);
    hasBardicInspirationOffense(bard(), CAMPAIGN);
    getBardicInspirationDieSize('BardPlayer', CAMPAIGN);
    getBardicInspirationDieSizeFromClass(bard());
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
