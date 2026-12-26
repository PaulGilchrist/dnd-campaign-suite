// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Feature-decision lane: steps/features/epitomeEmpoweredStrikes.js (2024 monk
 * Elemental Epitome — Empowered Strikes die rides the unarmed Strike while the
 * epitome is attuned, once per round).
 *
 * Owns: the condition gate (elementalEpitomeActive byte + weaponType ===
 * 'unarmed', with a consulted-bytes census), the martial-arts die table read
 * from class_levels with the validate-first refusal (fixpass#935, owner
 * ruling 2026-12-21 THEME 1.3 — the ||4 default is DELETED: missing class /
 * empty list / level mismatch / absent field / 0-byte truthiness legs each
 * refuse pass-through with a loud console.error, zero writes), the
 * ' + 1dN [Empowered Strikes]' formula/total/rolls append bytes, the
 * sideEffects-deferred campaign-pinned latch write, the strict-=== once-per-
 * round latch (0-byte near-miss, round-advance re-arm, ctx.campaignName
 * pass-through on read AND write) + the fixpass#849 census F7 corrupt-latch
 * NaN gate (Batch A: fail closed — pass-through, zero writes, one loud
 * console.error), the roll-null guard that must not burn the
 * latch, exact log bytes (#app logging mandate), and the write-before-log
 * sideEffects ordering with its error legs.
 *
 * Family map: the elementalEpitomeActive byte is STAMPED by
 * elementalEpitomeHandler.test.js (writer lane) and consumed by the
 * destructiveStride/stepOfTheWind lanes — no duplication here. The
 * campaign-keyed round resolution this handler rides on (cache hit → the
 * campaign's round, key miss → 1, second-campaign decoy separation) is pinned
 * by combatData.test.js; this lane mocks the combatData seam and pins the call
 * shape — getCurrentCombatRound(ctx.campaignName), never the no-arg call
 * (#1050 defect class: the production read collapsed to constant 1) — plus the
 * per-campaign pass-through, so no vi.importActual live-cache capture lives
 * here (slow, contention-flakey, and redundant against those two pins).
 *
 * Store mock is faithful to useRuntimeState.js: reads consume
 * (characterKey, propertyName) only; writes carry the campaign byte. MATH
 * derived ONCE: prev total 8 + deterministic stub roll 1 = 9.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

// Deterministic dice stub (#1026): every formula rolls a 1 — one math fact.
// The doubled twin mirrors it: the die rolls 1, doubled total = 2×1 = 2
// (owner ruling 2026-12-20 [B2-1 fleet-rider-crit] crit face).
vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => ({ total: 1, rolls: [1], modifier: 0, formula })),
  rollExpressionDoubled: vi.fn((formula) => ({ total: 2, rolls: [1], doubledRolls: [1, 1], modifier: 0, formula })),
}));

// Faithful to useRuntimeState.js: reads consume (characterKey, propertyName)
// only (campaign byte is passed by callers but ignored in-process); writes
// record the full campaign-keyed tuple for byte pinning (#1021).
const runtimeStore = {};
const runtimeReads = [];
const runtimeWrites = [];
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((characterKey, propertyName, campaignName) => {
    runtimeReads.push([characterKey, propertyName, campaignName]);
    return runtimeStore[`${characterKey}:${propertyName}`] ?? null;
  }),
  setRuntimeValue: vi.fn((characterKey, propertyName, value, campaignName) => {
    runtimeWrites.push([characterKey, propertyName, value, campaignName]);
    runtimeStore[`${characterKey}:${propertyName}`] = value;
  }),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ──────────────────────────────────────────────────────

import { epitomeEmpoweredStrikes } from './epitomeEmpoweredStrikes.js';
import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ──────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const LATCH = 'epitomeEmpoweredUsedRound';
// One prevData math fact for every leg (#815): total 8 + stub roll 1 = 9.
const PREV = { formula: '1d4+3', total: 8, rolls: [4, 3] };

// fixpass#935 (THEME 1.3): the default ctx carries a VALID level-1 d4 — the
// `|| 4` fabrication is deleted, so a die-free default ctx would refuse (the
// refusal faces are pinned by their own case below).
function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: { name: 'Monk1', level: 1, class: { class_levels: [{ level: 1, martial_arts_die: 4 }] } },
    attack: { weaponType: 'unarmed' },
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('epitomeEmpoweredStrikes', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // keeps factory impls; clears call logs
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    runtimeReads.length = 0;
    runtimeWrites.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('condition opens only on an armed epitome byte for an unarmed Strike, consulting exactly one campaign-carrying key', () => {
    runtimeStore['Monk1:elementalEpitomeActive'] = true;
    expect(epitomeEmpoweredStrikes.condition(makeCtx())).toBe(true);
    // Consulted-bytes census (#967): one read, exact tuple.
    expect(runtimeReads).toEqual([['Monk1', 'elementalEpitomeActive', CAMPAIGN]]);

    // Refusal sweep: false byte, absent byte, and every wrong weapon byte —
    // including the no-attack/no-weaponType optional-chain legs.
    runtimeStore['Monk1:elementalEpitomeActive'] = false;
    expect(epitomeEmpoweredStrikes.condition(makeCtx())).toBe(false);
    delete runtimeStore['Monk1:elementalEpitomeActive'];
    expect(epitomeEmpoweredStrikes.condition(makeCtx())).toBe(false);
    runtimeStore['Monk1:elementalEpitomeActive'] = true;
    // One non-unarmed string suffices (all just `!== 'unarmed'`); {} and
    // undefined pin the optional-chain legs.
    for (const attack of [{ weaponType: 'shortsword' }, {}, undefined]) {
      expect(epitomeEmpoweredStrikes.condition(makeCtx({ attack }))).toBe(false);
    }

    // Planted wrong-character falsifier: another monk's armed epitome never
    // leases this character's gate.
    delete runtimeStore['Monk1:elementalEpitomeActive'];
    runtimeStore['OtherMonk:elementalEpitomeActive'] = true;
    expect(epitomeEmpoweredStrikes.condition(makeCtx())).toBe(false);
  });

  it('once per round adds the level-scaled martial-arts die with exact append bytes, and stamps nothing before sideEffects', async () => {
    getCurrentCombatRound.mockReturnValue(2);

    const CASES = [
      // martial_arts_die progression bytes from class_levels lookup by level —
      // both ends of the monk die table; the level-MATCH leg itself is pinned
      // by the mismatch refusal below, so two rows cover the identical path.
      { level: 5, class: { class_levels: [{ level: 5, martial_arts_die: 6 }] }, die: '1d6' },
      { level: 20, class: { class_levels: [{ level: 20, martial_arts_die: 12 }] }, die: '1d12' },
    ];

    for (const { level, class: cls, die } of CASES) {
      const result = await epitomeEmpoweredStrikes.handler(
        makeCtx({ playerStats: { name: 'Monk1', level, class: cls } }),
        PREV,
      );
      expect(result.data).toEqual({
        formula: `1d4+3 + ${die} [Empowered Strikes]`,
        total: 9, // 8 + stub 1, derived once
        rolls: [4, 3, 1],
      });
    }
    expect(rollExpression.mock.calls.map((c) => c[0])).toEqual(
      CASES.map((c) => c.die),
    );
    // sideEffects deferral: two open hands, zero writes, zero logs.
    expect(runtimeWrites).toEqual([]);
    expect(addEntry).not.toHaveBeenCalled();
  });

  // fixpass#935 (owner ruling 2026-12-21 THEME 1.3 — FLIPPED): the `|| 4`
  // fabrication is DELETED — each former default leg (missing class / empty
  // list / level mismatch / absent field / 0-byte truthiness / corrupt string)
  // now refuses: pass-through { data: prevData }, NO roll, zero writes, one
  // loud console.error per refused read (the F7 corrupt-latch gate shape).
  it('validate-first refusal: an absent/corrupt martial-arts die passes through with no roll, zero writes, and a loud console.error (the d4 default is DELETED)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCurrentCombatRound.mockReturnValue(2);

    const CASES = [
      { level: 1, class: undefined },
      { level: 2, class: { class_levels: [] } },
      { level: 3, class: { class_levels: [{ level: 2, martial_arts_die: 6 }] } }, // level mismatch
      { level: 4, class: { class_levels: [{ level: 4 }] } }, // absent field
      { level: 6, class: { class_levels: [{ level: 6, martial_arts_die: 0 }] } }, // 0-byte
      { level: 7, class: { class_levels: [{ level: 7, martial_arts_die: 'abc' }] } }, // corrupt string
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before).
      { level: 8, class: { class_levels: [{ level: 8, martial_arts_die: 1.5 }] } }, // fractional
    ];

    for (const { level, class: cls } of CASES) {
      errSpy.mockClear();
      const result = await epitomeEmpoweredStrikes.handler(
        makeCtx({ playerStats: { name: 'Monk1', level, class: cls } }),
        PREV,
      );
      expect(result).toEqual({ data: PREV });
      expect(result.sideEffects).toBeUndefined();
      expect(errSpy).toHaveBeenCalledTimes(1);
    }
    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionDoubled).not.toHaveBeenCalled();
    // sideEffects deferral: seven refusals, zero writes, zero logs.
    expect(runtimeWrites).toEqual([]);
    expect(addEntry).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the Empowered Strikes die
  // joins the crit doubling — the #833 template shape (rollExpressionDoubled on
  // the crit face + `*2` marker + single-set rolls; dice-only doubling). The
  // die-table + latch-cycle tests above pin the non-crit face.
  it('crit doubles the Empowered Strikes die — rollExpressionDoubled + 1d4*2 marker, single-set rolls', async () => {
    getCurrentCombatRound.mockReturnValue(1);

    const result = await epitomeEmpoweredStrikes.handler(makeCtx({ isCrit: true }), PREV);

    // The factory stub rolls the die 1 → doubled total = 2×1 = 2 (#1026 one math fact).
    expect(rollExpressionDoubled).toHaveBeenCalledWith('1d4');
    expect(rollExpression).not.toHaveBeenCalled(); // the dispatcher gate is ctx.isCrit
    expect(result.data).toEqual({
      formula: '1d4+3 + 1d4*2 [Empowered Strikes]',
      total: 10, // 8 + 2×1
      rolls: [4, 3, 1], // single set
    });
  });

  it('latch cycle: fires fresh at round 4, defers the campaign-pinned stamp to sideEffects, refuses the same round, re-arms at a new round, and rides ctx.campaignName through read and write', async () => {
    getCurrentCombatRound.mockReturnValue(4);

    const first = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    // The round read carries ctx.campaignName — never the no-arg call
    // (#1050 defect class: production read collapsed to constant 1).
    expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);
    expect(first.data).toEqual({ formula: '1d4+3 + 1d4 [Empowered Strikes]', total: 9, rolls: [4, 3, 1] });
    expect(runtimeWrites).toEqual([]); // nothing burns before sideEffects
    expect(addEntry).not.toHaveBeenCalled();

    await first.sideEffects();
    expect(runtimeWrites).toEqual([['Monk1', LATCH, { round: 4, activeCreature: 'Monk1' }, CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(1);

    // Same-round follow-up: exact prevData pass-through, no sideEffects, no reroll.
    const second = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    expect(second).toEqual({ data: PREV });
    expect(second.sideEffects).toBeUndefined();
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(runtimeWrites).toHaveLength(1);

    // Round-5 re-arm: the strict-=== latch stays round-sensitive.
    getCurrentCombatRound.mockReturnValue(5);
    const third = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    expect(third.data).toEqual({ formula: '1d4+3 + 1d4 [Empowered Strikes]', total: 9, rolls: [4, 3, 1] });
    await third.sideEffects();
    expect(runtimeWrites[1]).toEqual(['Monk1', LATCH, { round: 5, activeCreature: 'Monk1' }, CAMPAIGN]);

    // Campaign pass-through: ctx.campaignName rides the round read AND the
    // latch write — a second campaign reads its own round and pins its own
    // write tuple, never a hardcoded campaign byte.
    getCurrentCombatRound.mockReturnValue(6);
    const other = await epitomeEmpoweredStrikes.handler(makeCtx({ campaignName: 'other-campaign' }), PREV);
    expect(getCurrentCombatRound).toHaveBeenLastCalledWith('other-campaign');
    await other.sideEffects();
    expect(runtimeWrites[2]).toEqual(['Monk1', LATCH, { round: 6, activeCreature: 'Monk1' }, 'other-campaign']);
  });

  it('latch compares strictly: a round-0 record latch refuses its own round but never blocks a later round', async () => {
    getCurrentCombatRound.mockReturnValue(0);
    runtimeStore[`Monk1:${LATCH}`] = { round: 0, activeCreature: 'Monk1' };
    expect(await epitomeEmpoweredStrikes.handler(makeCtx(), PREV)).toEqual({ data: PREV });
    expect(rollExpression).not.toHaveBeenCalled();
    expect(runtimeWrites).toEqual([]);

    // Stale round-0 record vs round 1: strict === arms; an "any stamp blocks" or
    // >= gate would refuse here.
    getCurrentCombatRound.mockReturnValue(1);
    const result = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    expect(result.data).toEqual({ formula: '1d4+3 + 1d4 [Empowered Strikes]', total: 9, rolls: [4, 3, 1] });
  });

  // fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (refuse, zero writes) instead of answering
  // "not used" and re-applying the die in the same round.
  it('round-latch NaN gate: a corrupt latch fails closed — pass-through, no roll, zero writes, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCurrentCombatRound.mockReturnValue(4);

    for (const face of ['empowered', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
      runtimeStore[`Monk1:${LATCH}`] = face;
      errSpy.mockClear();

      expect(await epitomeEmpoweredStrikes.handler(makeCtx(), PREV)).toEqual({ data: PREV });
      expect(rollExpression).not.toHaveBeenCalled();
      expect(runtimeWrites).toEqual([]); // no latch stamp
      expect(addEntry).not.toHaveBeenCalled();
      expect(runtimeStore[`Monk1:${LATCH}`]).toBe(face); // never repaired or overwritten
      expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
    }
  });

  it('a refused roll grants nothing and never burns the latch — the next attack still rolls its die', async () => {
    getCurrentCombatRound.mockReturnValue(1);
    rollExpression.mockReturnValueOnce(null);

    const refused = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    expect(refused).toEqual({ data: PREV });
    expect(runtimeWrites).toEqual([]); // latch stamp is gated on a successful roll (#1026)
    expect(addEntry).not.toHaveBeenCalled();

    const retry = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    expect(retry.data).toEqual({ formula: '1d4+3 + 1d4 [Empowered Strikes]', total: 9, rolls: [4, 3, 1] });
    expect(rollExpression).toHaveBeenCalledTimes(2);
  });

  it('logs exact ability_use bytes naming the target, defaulting to "target", only via sideEffects', async () => {
    getCurrentCombatRound.mockReturnValue(1);

    const armed = await epitomeEmpoweredStrikes.handler(makeCtx({ targetName: 'Goblin1' }), PREV);
    expect(addEntry).not.toHaveBeenCalled(); // deferral (#1026)
    await armed.sideEffects();
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: 'Monk1',
      abilityName: 'Elemental Epitome - Empowered Strikes',
      description: "Monk1's Unarmed Strike deals +1d4 damage (Empowered Strikes) against Goblin1.",
      targetName: 'Goblin1',
      timestamp: expect.any(Number),
    });

    // Default-target leg at a new round, exact bytes.
    getCurrentCombatRound.mockReturnValue(2);
    const second = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    await second.sideEffects();
    expect(addEntry).toHaveBeenLastCalledWith(CAMPAIGN, expect.objectContaining({
      description: "Monk1's Unarmed Strike deals +1d4 damage (Empowered Strikes) against target.",
      targetName: undefined,
    }));
    expect(addEntry).toHaveBeenCalledTimes(2);
  });

  it('sideEffects writes before logging: a rejected log is swallowed with its tag, a rejected store write propagates and skips the log', async () => {
    getCurrentCombatRound.mockReturnValue(1);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Log rejection: latch already stamped, sideEffects resolves, tag logged.
    addEntry.mockRejectedValueOnce(new Error('network failure'));
    const ok = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    await expect(ok.sideEffects()).resolves.toBeUndefined();
    expect(runtimeWrites).toEqual([['Monk1', LATCH, { round: 1, activeCreature: 'Monk1' }, CAMPAIGN]]);
    expect(errSpy).toHaveBeenCalledWith('[epitomeEmpoweredStrikes:log-error]', expect.any(Error));

    // Store rejection (no .catch on the setRuntimeValue call): propagates and
    // the log never fires — pins the write-before-log ordering.
    getCurrentCombatRound.mockReturnValue(2);
    setRuntimeValue.mockRejectedValueOnce(new Error('store failure'));
    const failing = await epitomeEmpoweredStrikes.handler(makeCtx(), PREV);
    await expect(failing.sideEffects()).rejects.toThrow('store failure');
    expect(addEntry).toHaveBeenCalledTimes(1); // only the first call's log ever fired
  });
});
