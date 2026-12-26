// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Nick mastery lane (weaponMasteryHandler.applyNickMastery): once-per-turn latch
// written to the player's '_Nick_UsedRound' runtime key as the canonical
// { round, activeCreature } record (W11(a) single-shape law; consumers
// attackCalc2024 / attackCalc / CharBonusActions read .round and compare it
// against getCurrentCombatRound()). Self-mode flag — no targetEffect is ever
// written. This file is the SOLE producer-side owner of the latch; the
// consumer-side reads seed it themselves (attackCalc2024.wm003-nick.test.js,
// CharSheet.wm003-nick-recompute.test.jsx) — no overlap.
// Lane boundaries:
// - Description-lane strings owned by weaponMasteryHandler.description.test.js;
//   accept popups pin delegation to buildMasteryDescription, this file only
//   pins the popup copy applyNickMastery composes itself (refusal / corrupt).
// - Non-Nick dispatch is owned by weaponMasteryHandler.test.js; the only pin
//   here is the negative gate (a non-Nick choice never touches the Nick latch).
// - The round read is stubbed argument-aware (main-file idiom): an unthreaded
//   getCurrentCombatRound() resolves the combatData constant 1, so an
//   unthreaded stamp resolves 1 and fails the exact latch-value pins below
//   (B5-11 family).
// 2026-12-24 pass:
// - CONSOLIDATED the three accept-leg tests (unset latch / stale latch /
//   no-target) into one it.each table; every seed now pins the FULL accept
//   contract (latch write, ability_use row, full popup envelope) — the stale
//   leg's weak `description || ''` + not.toMatch assertions are gone.
// - STRENGTHENED the refuse and corrupt-latch tests to full popup toEqual;
//   the corrupt test drops its tautological "seed object unmutated" assertion
//   (the zero-write pin already proves the face is never repaired) and keeps
//   one representative face per corrupt class (non-record / non-numeric .round
//   / non-finite .round — all five original faces hit the same single guard).
// - STRENGTHENED the dispatch-gate test: the Slow leg now pins that the
//   generic te write actually happened (the negative-only pin passed on a
//   no-op).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve({})),
  getTargetFromAttacker: vi.fn(() => null),
}));
vi.mock('../../../combat/automation/automationService.js', () => ({
  collectWeaponMastery: vi.fn(),
}));
vi.mock('../../../rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../../common/oncePerTurn.js', () => ({
  checkOncePerTurn: vi.fn(() => Promise.resolve(null)),
  markOncePerTurn: vi.fn(() => Promise.resolve({})),
}));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

const { applyMasteryEffect, buildMasteryDescription } = await import('./weaponMasteryHandler.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { getCurrentCombatRound } = await import('../../../../services/encounters/combatData.js');
const { addEntry } = await import('../../../ui/logService.js');

const playerStats = { name: 'Fighter' };

// Argument-aware round stub (main-file idiom): a threaded campaignName reads
// `round`; an unthreaded read falls back to the combatData constant 1, so an
// unthreaded stamp resolves 1 and fails the exact latch-value pins.
function stubRound(round) {
  getCurrentCombatRound.mockImplementation((cn) => (cn ? round : 1));
}

// Seeds the player's _Nick_UsedRound store slot; every other key reads null.
function seedLatch(latch) {
  getRuntimeValue.mockImplementation((name, key) => (key === '_Nick_UsedRound' ? latch : null));
}

describe('applyMasteryEffect — Nick', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubRound(4);
    seedLatch(null);
  });

  // Accept leg: unset latch (the null-leg 0 default is provably finite and
  // getCurrentCombatRound never returns 0), a stale record from an earlier
  // round, and no target — all latch the current round, log the ability_use
  // row, and return the mastery_rider popup. The popup description delegates
  // to buildMasteryDescription (its text is owned by description.test.js).
  it.each([
    [
      'unset latch',
      {
        latch: null,
        round: 4,
        target: 'Rug',
        logDescription: 'Fighter used Nick on Rug — Light weapon extra attack is now part of the Attack action.',
        logTargetName: 'Rug',
      },
    ],
    [
      'stale latch from an earlier round',
      {
        latch: { round: 4, activeCreature: 'Fighter' },
        round: 5,
        target: 'Rug',
        logDescription: 'Fighter used Nick on Rug — Light weapon extra attack is now part of the Attack action.',
        logTargetName: 'Rug',
      },
    ],
    [
      'no target named',
      {
        latch: null,
        round: 4,
        target: undefined,
        logDescription: 'Fighter used Nick — Light weapon extra attack is now part of the Attack action.',
        logTargetName: null,
      },
    ],
  ])('accepts (%s): latches the current round, logs ability_use, returns the mastery_rider popup', async (_label, { latch, round, target, logDescription, logTargetName }) => {
    stubRound(round);
    seedLatch(latch);

    const result = await applyMasteryEffect('Nick', playerStats, 'test-campaign', target);

    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', '_Nick_UsedRound', { round, activeCreature: 'Fighter' }, 'test-campaign');
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'ability_use',
      characterName: 'Fighter',
      abilityName: 'Nick',
      description: logDescription,
      targetName: logTargetName,
    }));
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Nick',
        description: buildMasteryDescription('Nick', target),
        automation: { type: 'mastery_rider', masteries: ['Nick'] },
      },
    });
  });

  // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
  // fleet row shape — machine `reason` + abilityName + 'Nothing spent.'; the
  // refusal sits BEFORE the latch stamp, so nothing is spent (zero writes).
  it('blocks a second use in the same round: zero writes, logs the nick_refused fleet row, returns the refused popup', async () => {
    seedLatch({ round: 4, activeCreature: 'Fighter' });

    const result = await applyMasteryEffect('Nick', playerStats, 'test-campaign', 'Rug');

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: 'nick_refused',
      reason: 'already_used_this_round',
      characterName: 'Fighter',
      abilityName: 'Nick',
      description: 'Nick refused: already used this round — Nick can only be used once per turn. Nothing spent.',
    }));
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Nick',
        refused: true,
        description: 'Fighter can use Nick only once per turn.',
      },
    });
  });

  // fixpass#849 census F2 — ROUND-LATCH FAMILY FIX WAVE BATCH B: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (refused popup, zero writes, zero rows) instead of
  // answering "not used" and letting the extra Light attack re-fire as part
  // of the Attack action. The corrupt face is never repaired or overwritten.
  it('round-latch NaN gate: a corrupt latch fails closed — refused popup, no latch write, no log row, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // One representative face per corrupt class: non-record (no .round),
      // non-numeric .round, non-finite numeric .round (the last one is what
      // separates the Number.isFinite guard from a mere is-NaN check).
      for (const face of ['Nick', { round: 'abc' }, { round: Infinity }]) {
        seedLatch(face);
        errSpy.mockClear();

        const result = await applyMasteryEffect('Nick', playerStats, 'test-campaign', 'Rug');

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Nick',
            refused: true,
            description: 'Nick could not be used — its stored round latch is invalid. Nothing was spent.',
          },
        });
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no latch stamp (no repair)
        expect(addEntry).not.toHaveBeenCalled(); // no nick_refused row, no ability_use row
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  // Dispatch gate: a non-Nick choice runs the generic te lane and never
  // touches the Nick latch. The positive leg proves the generic lane actually
  // ran, so the negative cannot pass on a no-op.
  it('routes a non-Nick mastery through the generic lane: writes the te row and never touches the Nick latch', async () => {
    await applyMasteryEffect('Slow', playerStats, 'test-campaign', 'Rug');

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects',
      [expect.objectContaining({ effect: 'speed_reduction', source: 'Slow' })], 'test-campaign');
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Fighter', '_Nick_UsedRound', expect.anything(), 'test-campaign');
  });
});
