// @maintained-by-ai 2026-12-11
// MA-0813/MA-1251 ink-cloud lane: the two RAW Ink Cloud reactions — Giant
// Octopus (reactions[0], 1/Day gated twin) and plain Octopus (reactions[0],
// RAW At-Will, honestly ungated) — ride the MA-0554 self-aura byte-shape
// (Darkmantle Darkness Aura twin): self-origin save-less zone dicts arm the
// registered te `ink_cloud` ON SELF via resolveSelfAuraRow. Cube shape
// (centered-radius modeling), swim-speed move, 1-minute/dispel clock and the
// underwater/end-turn triggers stay advisory (GM-enforced) on zone.advisory
// + the te description — no wall-clock seam (#app: seams never wall-clock).
//
// selfAura family split (cite-owner convention, per #1134 family map):
//   monsterSelfAura.test.js              MA-0554 base CANON — isSelfAuraRow
//     truth table, gated arm/spend/refusal machinery, double-spend guard,
//     inert non-zone rows, §70 fallback builders, darkmantle bytes. Never
//     re-proven here (detector legs on disk rows included).
//   monsterSelfAura.giant-squid-ink-cloud.test.js  MA-0830 CLOSED #1134 —
//     squid disk bytes + the gated 1/Day ink_cloud lifecycle end-to-end
//     (store-faithful refusal, zero-applied-must-not-burn). The gated
//     economy is squid-owned; this file's giant-octopus lifecycle twin was
//     a name/radius substitution of it and is retired (2026-12-11 pass).
//   monsterAbilityUses.test.js         CANON #1082 — gate truth table
//     fresh/partial/exhausted (:108-119) and unlimited-row→null (:121-128).
//   this file                          MA-0813/MA-1251 — ink_cloud te
//     description golden (census targetEffectDefinitions.test.js:56 pins
//     key/label/icon/cls/group/fields + descriptions non-empty only), giant
//     octopus + octopus disk bytes verbatim BY NAME (#1086/#1094/#993), and
//     the ungated zero-spend activation leg — owned nowhere else in the
//     family (resolver-level: gate→null ⇒ no spend write, no ability_use
//     log, remaining:null, popup says nothing about counters).
//
// 2026-12-11 drift pass (prose-hygiene commits 904314a00/c8e8ee73c stripped
// internal authoring vocabulary from rendered monster prose): both
// zone.advisory pins re-set to the current disk bytes. Sensible rendering —
// the strips removed §62/§70 modeling notes ("Cube NOT parsed … modeled at
// centered radius", "No vision model"), while the surviving strings keep the
// rules (cube size, heavily-obscured duration + strong-current dispel,
// swim-speed move, trigger preconditions, GM-enforced) and the centered-
// radius modeling lives in zone.radius_ft, which the full-row toEqual pins.
// Trimmed: isSelfAuraRow detector legs on the disk rows (base truth table
// owns the predicate; the octopus row is proven end-to-end by the ungated
// arm below, and the giant-octopus acceptance follows from the pinned
// bytes), reactions-length lines (no coverage, false-positive risk on
// future appended reactions), dead fixture fields (store.te/store.logs —
// tests read mock.calls), and the giant-octopus gated lifecycle (redundant
// with the squid lane per the family map above). Strengthened: the te
// description golden pins the full rules-clause set, not one regex.
//
// 2026-12-18 maintenance (fixpass #588 follow-on 2): the ink_cloud te
// description in the registry itself carried the SAME internal vocabulary
// the c8e8ee73c strips removed from rendered monster prose ("Cube not
// parsed, §62" + "no vision model in-engine") — and this description is
// PLAYER-FACING (badge tooltips, ConditionEffectBadges; EffectAdder
// descriptions). Rewritten in targetEffectDefinitions.js to the
// player-facing register (framing dropped, every operational clause kept);
// the description golden below gains the head #6 guard shape — byte-lock
// toBe + not.toMatch falsifier (monsterSelfAura.test.js
// SELF_AURA_LIGHT_ADVISORY). The rules-clause phrase pins stay: every
// operational phrase survives the rewrite verbatim.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveSelfAuraRow } from './monsterSelfAura.js';
import { getEffectDefinition } from '../combat/conditions/targetEffectDefinitions.js';
import monstersData from '../../../public/data/monsters.json';

const octopus = monstersData.find(m => m.name === 'Giant Octopus');
const REACTION_ROW = octopus.reactions[0];
const smallOctopus = monstersData.find(m => m.name === 'Octopus');
const SMALL_OCTOPUS_ROW = smallOctopus.reactions[0];

function makeDeps() {
  const store = {};
  return {
    store,
    registerTargetEffect: vi.fn(),
    getRuntimeValue: vi.fn(() => store.uses || {}),
    setRuntimeValue: vi.fn((c, k, v) => { store.uses = v; return Promise.resolve(); }),
    addEntry: vi.fn(() => Promise.resolve()),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-0813 ink_cloud te description golden', () => {
  // Census (targetEffectDefinitions.test.js:56) pins key/label/icon/cls/
  // group/fields and description non-empty only; the ticket's rules copy is
  // golden here (census comment: full-byte copy ownership stays with the
  // consumer lanes that render it).
  it('description carries the full rules-clause set: obscured cube, vision block, 1-minute/dispel clock, swim move, underwater trigger', () => {
    const def = getEffectDefinition('ink_cloud');
    expect(def).toBeTruthy();
    for (const phrase of [
      'Heavily Obscured ink cloud',
      'vision through the ink is blocked',
      '1 minute or until a strong current',
      'Swim Speed',
      'Underwater trigger is GM-enforced',
    ]) {
      expect(def.description, phrase).toContain(phrase);
    }
  });

  // #588 follow-on 2 (2026-12-18): the head #6 guard shape — byte-lock +
  // falsifier (monsterSelfAura.test.js SELF_AURA_LIGHT_ADVISORY).
  // Mutant-discriminating: reverting the registry copy to the old
  // internal-vocabulary bytes fails BOTH legs here.
  it('ink_cloud description is player-facing — byte-locked copy, zero internal engine vocabulary (head #6: c8e8ee73c stripped the same vocabulary from rendered monster prose)', () => {
    const def = getEffectDefinition('ink_cloud');
    expect(def.description).toBe('Heavily Obscured ink cloud (10-foot Cube centered on the octopus): vision through the ink is blocked — GM-enforced. Lasts 1 minute or until a strong current or similar effect disperses the ink (GM-enforced clock). The octopus moves up to its Swim Speed as it releases the ink (GM-enforced). Underwater trigger is GM-enforced.');
    expect(def.description).not.toMatch(/§|in-engine|not parsed|vision model/i);
  });
});

describe('MA-0813 giant octopus disk data shape', () => {
  it('Ink Cloud reaction carries verbatim self-zone bytes: radius 5 cube, 1/Day numeric, save-less (advisory = current disk bytes)', () => {
    expect(REACTION_ROW.name).toBe('Ink Cloud');
    expect(REACTION_ROW.trigger).toBe('The octopus takes damage while underwater.');
    expect(REACTION_ROW.description).toBe('The octopus releases ink that fills a 10-foot <strong>Cube</strong> centered on itself, and the octopus moves up to its Swim Speed. The Cube is <strong>Heavily Obscured</strong> for 1 minute or until a strong current or similar effect disperses the ink.');
    expect(REACTION_ROW.uses).toBe(1);
    expect(REACTION_ROW.usage).toBe('1/Day');
    expect(REACTION_ROW.maxUses).toBe(1);
    expect(REACTION_ROW.range).toBe('10-foot Cube');
    expect(REACTION_ROW.duration).toBe('1 minute (advisory)');
    expect(REACTION_ROW.zone).toEqual({
      self: true,
      radius_ft: 5,
      no_save: true,
      effect_key: 'ink_cloud',
      noun: 'ink',
      advisory: '10-foot Cube, heavily obscured for 1 minute or until a strong current disperses the ink; octopus moves up to its Swim Speed; underwater trigger precondition — all GM-enforced.',
    });
    // Save-less + no attack roll: the self-aura predicate accepts this row
    // and the save/attack seams never claim it (predicate truth table is
    // base-owned: monsterSelfAura.test.js — never re-proved here).
    expect(REACTION_ROW.save_dc).toBeUndefined();
    expect(REACTION_ROW.attack_bonus).toBeUndefined();
  });
});

describe('MA-1251 octopus disk data shape', () => {
  // Gate→null on rows without authored uses is CANON-owned (#1082:
  // monsterAbilityUses.test.js:121-128) — this pins only THIS row's bytes:
  // self-zone twin at centered radius 3 and honest ungated absence.
  it('octopus Ink Cloud reaction: self-zone dict byte-twin at radius 3, honestly ungated (no uses/maxUses authored)', () => {
    expect(SMALL_OCTOPUS_ROW.name).toBe('Ink Cloud');
    expect(SMALL_OCTOPUS_ROW.trigger).toBe('A creature ends its turn within 5 feet of the octopus while underwater');
    expect(SMALL_OCTOPUS_ROW.description).toBe('The octopus releases ink that fills a 5-foot <strong>Cube</strong> centered on itself, and the octopus moves up to its Swim Speed. The Cube is <strong>Heavily Obscured</strong> for 1 minute or until a strong current or similar effect disperses the ink.');
    expect(SMALL_OCTOPUS_ROW.uses).toBeUndefined();
    expect(SMALL_OCTOPUS_ROW.maxUses).toBeUndefined();
    expect(SMALL_OCTOPUS_ROW.zone).toEqual({
      self: true,
      radius_ft: 3,
      no_save: true,
      effect_key: 'ink_cloud',
      noun: 'ink',
      advisory: '5-foot Cube, heavily obscured 1 minute or until strong current disperses — GM-enforced; octopus moves up to its Swim Speed; end-turn-within-5ft + underwater trigger preconditions GM-enforced.',
    });
    expect(SMALL_OCTOPUS_ROW.save_dc).toBeUndefined();
    expect(SMALL_OCTOPUS_ROW.attack_bonus).toBeUndefined();
  });
});

describe('MA-1251 octopus ungated activation', () => {
  it('press arms ink_cloud te on self radius 3 with ZERO spend — no counter, no decrement, no clock', async () => {
    const deps = makeDeps();
    const setPopupHtml = vi.fn();
    const result = await resolveSelfAuraRow({
      action: SMALL_OCTOPUS_ROW,
      monsterName: 'Octopus 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps,
    });
    expect(result).toEqual({ resolved: true, effectKey: 'ink_cloud', radiusFt: 3, remaining: null });
    expect(deps.registerTargetEffect).toHaveBeenCalledWith(
      'test-campaign',
      'Octopus 1',
      'ink_cloud',
      'Octopus 1',
      { radiusFt: 3, noun: 'ink', duration: 'concentration' },
    );
    // Zero-applied-must-not-burn census (#1026): economy store never touched.
    expect(deps.setRuntimeValue).not.toHaveBeenCalled();
    expect(deps.store.uses).toBeUndefined();
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.some(l => l.type === 'ability_use')).toBe(false);
    const arm = logs.find(l => l.automationType === 'self_aura_armed');
    expect(arm.characterName).toBe('Octopus 1');
    expect(arm.description).toMatch(/^Octopus 1 Ink Cloud: ink_cloud self aura armed on Octopus 1 \(radius 3 ft, no save\)\./);
    expect(arm.description).toContain(SMALL_OCTOPUS_ROW.zone.advisory);
    // Duration advisory honesty (#1134 shape): no authored duration ⇒ no clock.
    expect(arm.description).not.toMatch(/expiry clock armed/);
    // One click ⇒ exactly one popup, and an ungated row says nothing about
    // counters (no uses-note — builder omission leg cited to base §70 rows).
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml.mock.calls[0][0]).toMatch(/Ink Cloud — 3-ft Aura/);
    expect(setPopupHtml.mock.calls[0][0]).not.toMatch(/use\(s\) left/);
  });
});