// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:47:18
/* ------------------------------------------------------------------ */
/*  S287 — hiddenStateService: the per-observer hidden tracking that   */
/*  the 2014 Magical Ambush resolver keys on (owner ruling 2026-12-23,  */
/*  Decision 2 "model it"). Faces:                                     */
/*   - getHiddenState: not-hidden null; GM EffectAdder convention       */
/*     (observers absent/empty = hidden from ALL); per-observer lists;  */
/*     multi-row UNION; corrupt-bucket Class A loud throw; null/absent   */
/*     bucket = legitimate empty (SP-002 idiom).                        */
/*   - isHiddenFromState: the pure per-observer predicate.              */
/*   - ambushDisadvantagesCreature: the AREA-lane signal fold           */
/*     (Decision 1ii additive stamp) — null signal, 2024 invisible      */
/*     armed/not, 2014 hidden per-creature coverage, corrupt-mode +      */
/*     missing-array loud refusals.                                     */
/*                                                                     */
/*  Book anchors (cited in the module header): 2014 PHB "hidden from a  */
/*  creature" vs 2024 PHB "Invisible condition"; Crawford 2017 area-save */
/*  confirmation. NO clocks — class 5 manual removal, no timers.        */
/*                                                                     */
/*  KILL MATRIX: K1 observers-empty→all convention inverted -> the GM-  */
/*  door arms fail; K2 union leg dropped -> multi-row arm fails;        */
/*  K3 corrupt-bucket guard made silent -> throw arm fails; K4 area-fold */
/*  mode branch inverted -> 2024/2014 arms fail; K5 loud refusals       */
/*  deleted -> console.error arms fail; K6 store lane drifted to        */
/*  another bucket/key -> the GM-convention arm's call-arg pin fails.   */
/*                                                                     */
/*  Campaign lockdown: test-campaign.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getHiddenState, isHiddenFromState, ambushDisadvantagesCreature } from './hiddenStateService.js';

const CAMPAIGN = 'test-campaign';
const ROGUE = 'HalfElfRogue';

function seedTargetEffects(rows) {
  getRuntimeValue.mockReturnValue(rows);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getHiddenState — the per-observer store', () => {
  it('null when the creature carries no hidden row (absent / empty / other-creature / other-effect rows)', () => {
    seedTargetEffects(null);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toBeNull();
    seedTargetEffects([]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toBeNull();
    seedTargetEffects([
      { target: 'Goblin', effect: 'hidden' },
      { target: ROGUE, effect: 'disadvantage_on_next_save' },
    ]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toBeNull();
  });

  it('GM EffectAdder convention: observers ABSENT or EMPTY = hidden from ALL observers', () => {
    seedTargetEffects([{ target: ROGUE, effect: 'hidden', source: 'GM' }]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: true, hiddenFrom: [] });
    seedTargetEffects([{ target: ROGUE, effect: 'hidden', observers: [] }]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: true, hiddenFrom: [] });
    // A non-array observers field is the same honest "no list" shape.
    seedTargetEffects([{ target: ROGUE, effect: 'hidden', observers: 'Goblin' }]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: true, hiddenFrom: [] });
    // The store-lane pin (the seed mock is argument-blind, so a drifted key
    // would still pass every fold above): the read must target the campaign
    // targetEffects bucket with the 3-arg resolver idiom.
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
  });

  it('non-empty observers list = hidden from exactly the listed observers', () => {
    seedTargetEffects([{ target: ROGUE, effect: 'hidden', observers: ['Goblin', 'Wizard'] }]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: false, hiddenFrom: ['Goblin', 'Wizard'] });
  });

  it('multi-row UNION: any listless row flips hiddenFromAll; listed rows union (deduped)', () => {
    seedTargetEffects([
      { target: ROGUE, effect: 'hidden', source: 'A', observers: ['Goblin'] },
      { target: ROGUE, effect: 'hidden', source: 'B', observers: ['Wizard', 'Goblin'] },
    ]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: false, hiddenFrom: ['Goblin', 'Wizard'] });
    seedTargetEffects([
      { target: ROGUE, effect: 'hidden', source: 'A', observers: ['Goblin'] },
      { target: ROGUE, effect: 'hidden', source: 'B' },
    ]);
    expect(getHiddenState(ROGUE, CAMPAIGN)).toEqual({ hiddenFromAll: true, hiddenFrom: ['Goblin'] });
  });

  it('Class A: a corrupt (non-array) bucket throws LOUD; null/absent stays the legitimate empty state', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      seedTargetEffects('not-an-array');
      expect(() => getHiddenState(ROGUE, CAMPAIGN)).toThrow('targetEffects must be an array for hidden-state reads');
      expect(spy).toHaveBeenCalledWith('[hiddenState] targetEffects is not an array — hidden-state read refused');
      spy.mockClear();
      seedTargetEffects(null);
      expect(() => getHiddenState(ROGUE, CAMPAIGN)).not.toThrow();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('isHiddenFromState — the pure per-observer predicate', () => {
  it('covers listed observers and everyone when hiddenFromAll; never on null state', () => {
    expect(isHiddenFromState(null, 'Goblin')).toBe(false);
    const listed = { hiddenFromAll: false, hiddenFrom: ['Goblin'] };
    expect(isHiddenFromState(listed, 'Goblin')).toBe(true);
    expect(isHiddenFromState(listed, 'Wizard')).toBe(false);
    const all = { hiddenFromAll: true, hiddenFrom: [] };
    expect(isHiddenFromState(all, 'Wizard')).toBe(true);
  });
});

describe('ambushDisadvantagesCreature — the area-lane signal fold (Decision 1ii)', () => {
  it('null/undefined signal (passive absent) never disadvantages', () => {
    expect(ambushDisadvantagesCreature(null, 'Goblin')).toBe(false);
    expect(ambushDisadvantagesCreature(undefined, 'Goblin')).toBe(false);
  });

  it('2024 invisible mode: armed disadvantages EVERY creature; not-armed none', () => {
    const armed = { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] };
    const notArmed = { mode: 'invisible', armed: false, hiddenFromAll: false, hiddenFrom: [] };
    expect(ambushDisadvantagesCreature(armed, 'Goblin')).toBe(true);
    expect(ambushDisadvantagesCreature(armed, 'Wizard')).toBe(true);
    expect(ambushDisadvantagesCreature(notArmed, 'Goblin')).toBe(false);
  });

  it('2014 hidden mode: per-creature coverage — list hits, list misses, hiddenFromAll', () => {
    const listed = { mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Goblin'] };
    expect(ambushDisadvantagesCreature(listed, 'Goblin')).toBe(true);
    expect(ambushDisadvantagesCreature(listed, 'Wizard')).toBe(false);
    const all = { mode: 'hidden', armed: true, hiddenFromAll: true, hiddenFrom: [] };
    expect(ambushDisadvantagesCreature(all, 'Wizard')).toBe(true);
  });

  it('Class A refusals: unknown mode + hidden mode without a hiddenFrom array — loud console.error, honest false', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(ambushDisadvantagesCreature({ mode: 'bogus', armed: true }, 'Goblin')).toBe(false);
      expect(spy).toHaveBeenCalledWith(
        '[hiddenState] magicalAmbush signal carries an unknown mode — ambush disadvantage refused:',
        { mode: 'bogus', armed: true }
      );
      spy.mockClear();
      expect(ambushDisadvantagesCreature({ mode: 'hidden', hiddenFromAll: true }, 'Goblin')).toBe(false);
      expect(spy).toHaveBeenCalledWith(
        '[hiddenState] magicalAmbush hidden-mode signal without a hiddenFrom array — ambush disadvantage refused:',
        { mode: 'hidden', hiddenFromAll: true }
      );
      // The fold is PURE on the signal: even a refusal must not fall through
      // to a store read — zero store reads on any arm.
      expect(getRuntimeValue).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});