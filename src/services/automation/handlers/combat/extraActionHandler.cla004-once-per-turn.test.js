// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-004 regression lane: the once-per-turn latch round threading in
// extraActionHandler's gateOncePerTurn seam. The pre-fix round read resolved
// the cs cache lookup without campaignName to undefined -> null and pinned
// round to 1, so the stamp and the comparison were both 1 forever — every
// turn after the first surge in a combat was refused and the lv17 banked
// 2nd charge was stranded.
//
// Lane map: this file owns ONLY the oncePerTurn latch seam of the extra_action
// handler — the gateOncePerTurn stamp/compare contract on the canonical
// { round, activeCreature } record (W11(a) single-shape read/write): stamped
// with the FRESH round from a campaignName-threaded combat-summary read,
// compared by round inequality, corrupt faces fail closed — plus the
// refusal/spend log rows those turn-gate outcomes emit. Generic gate coverage
// (oncePerCombat, firstRoundOnly, uses limit, custom recharge/resourceKey,
// missing-resourceKey refusal, popup payload shape) lives in
// extraActionHandler.test.js; the round-wrap latch CLEAR
// (PLAYER_ROUND_LATCH_KEYS -> null) is pinned by its consumers
// (navigationHandlers/Initiative + restRules); oncePerTurn.js (the shared
// common module) is a different module and its internals are NOT delegated to
// here.
// Deterministic: every dependency is mocked, all round values are seeded.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle } from './extraActionHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';
// Post-#17-W-RESKEY production shape: the extra_action disk row DECLARES its
// resourceKey (the handler's 'actionSurgeUses' fallback is retired — a missing
// key is a loud refusal, owned by extraActionHandler.test.js).
const action = {
  name: 'Action Surge',
  description: 'You can push yourself beyond your normal limits for a moment.',
  automation: { type: 'extra_action', uses: 2, resourceKey: 'actionSurgeUses', recharge: 'short_rest', oncePerTurn: true },
};
const playerStats = { name: 'EvasiveFighter', level: 18 };

// Mirrors live state: runtime store keys for the surge bank + latch.
function seedStore({ uses, latch }) {
  getRuntimeValue.mockImplementation((_name, key) => {
    if (key === 'actionSurgeUses') return uses;
    if (key === 'actionSurgeUsedThisRound') return latch;
    return undefined;
  });
}

function refusals() {
  return addEntry.mock.calls
    .map(([, e]) => e)
    .filter(e => e.automationType === 'action_surge_refused');
}

function spends() {
  return addEntry.mock.calls.map(([, e]) => e).filter(e => e.type === 'ability_use');
}

// setRuntimeValue takes exactly four parameters (characterKey, propertyName,
// value, campaignName); the handler's uses-spend call currently rides a
// trailing `true` the callee silently discards (a dead argument — cleaning it
// is out of this lane's scope), so match the behavioral first four args.
function expectUsesSpentTo(value) {
  expect(
    setRuntimeValue.mock.calls.some(
      ([characterKey, key, stamped, campaign]) =>
        characterKey === playerStats.name && key === 'actionSurgeUses' &&
        stamped === value && campaign === campaignName,
    ),
  ).toBe(true);
}

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReset();
  setRuntimeValue.mockReset().mockResolvedValue(undefined);
  loadCombatSummary.mockReset().mockResolvedValue({ round: 1, creatures: [] });
  addEntry.mockReset().mockResolvedValue(undefined);
});

describe('CLA-004 once-per-turn latch round threading', () => {
  // Gate table: (latch vs fresh threaded round) -> refuse | stamp+allow.

  // Success discriminator: automationInfoPopup passes the action's own
  // description through; refusals use the `${name}: ${reason}` template.
  it.each([
    [2, 'an explicit full bank'],
    [null, 'a post-short-rest null bank recomputed from usesMax'],
  ])('stamps the fresh threaded round (not pinned 1), spends a charge, and logs the spend — %s', async (uses) => {
    loadCombatSummary.mockResolvedValue({ round: 2, creatures: [] });
    seedStore({ uses, latch: null });

    const result = await handle(action, playerStats, campaignName);

    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe(action.description);
    expect(loadCombatSummary).toHaveBeenCalledWith(campaignName); // fresh-round threading
    // CLA-004 core: the stamp carries the FRESH threaded round, not pinned 1.
    expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'actionSurgeUsedThisRound', { round: 2, activeCreature: 'EvasiveFighter' }, campaignName);
    expectUsesSpentTo(1);
    // fixpass#961 (hygiene batch 6): the spend log shows human recharge copy,
    // never the raw disk token 'short_rest'.
    const spend = spends();
    expect(spend).toHaveLength(1);
    expect(spend[0].characterName).toBe('EvasiveFighter');
    expect(spend[0].abilityName).toBe('Action Surge');
    expect(spend[0].description).toBe(
      'EvasiveFighter uses Action Surge to take one additional action this turn. 1 use(s) remain until your next Short Rest.',
    );
  });

  it('refuses a second surge on the same round: zero writes, zero spend, one logged refusal row', async () => {
    loadCombatSummary.mockResolvedValue({ round: 2, creatures: [] });
    seedStore({ uses: 1, latch: { round: 2, activeCreature: 'EvasiveFighter' } });

    const result = await handle(action, playerStats, campaignName);

    expect(result.payload.description).toBe('Action Surge can only be used once per turn.');
    expect(setRuntimeValue).not.toHaveBeenCalled(); // no latch stamp, no uses spend
    expect(spends()).toHaveLength(0);
    const refusalsLogged = refusals();
    expect(refusalsLogged).toHaveLength(1);
    expect(refusalsLogged[0].characterName).toBe('EvasiveFighter');
    expect(refusalsLogged[0].description).toContain('once per turn');
  });

  it('re-arms by round inequality even when the latch was not cleared at wrap, spending the banked 2nd charge', async () => {
    // Belt & braces: stale latch stamp 2 must not block in round 3+.
    loadCombatSummary.mockResolvedValue({ round: 3, creatures: [] });
    seedStore({ uses: 1, latch: { round: 2, activeCreature: 'EvasiveFighter' } });

    const result = await handle(action, playerStats, campaignName);

    expect(result.payload.description).toBe(action.description); // allowed, not refused
    expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'actionSurgeUsedThisRound', { round: 3, activeCreature: 'EvasiveFighter' }, campaignName);
    expectUsesSpentTo(0);
  });

  it('refuses at 0 uses before the turn gate: no latch stamp, no spend', async () => {
    // Ordering pin for the oncePerTurn lane: a refusal upstream of
    // gateOncePerTurn must never touch the latch (message + zero-write
    // semantics owned by extraActionHandler.test.js uses-limit lane — that
    // lane's seeds carry NO oncePerTurn flag, so this ordering proof is
    // unique to this file).
    loadCombatSummary.mockResolvedValue({ round: 3, creatures: [] });
    seedStore({ uses: 0, latch: null });

    await handle(action, playerStats, campaignName);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(spends()).toHaveLength(0);
  });

  // fixpass#849 census F2 — ROUND-LATCH FAMILY FIX WAVE BATCH B: the
  // corrupt-latch NaN gate. The former gate `usedThisRound != null &&
  // usedThisRound?.round === currentRound` was a PARTIAL guard — a corrupt
  // RECORD face (its .round non-finite but the !=null leg holding) PASSED and
  // Action Surge re-fired, with the write-through silently repairing the
  // corrupt face AFTER the leak press. Non-record faces and corrupt-.round
  // records are BOTH corrupt under the canonical { round, activeCreature }
  // shape — fail closed: popup refusal, zero writes, zero rows. The corrupt
  // face is never repaired or overwritten.
  it('round-latch NaN gate: a corrupt latch fails closed — no spend, no stamp, no refusal row, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      loadCombatSummary.mockResolvedValue({ round: 2, creatures: [] });
      for (const face of ['Action Surge', 2, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        seedStore({ uses: 2, latch: face });
        errSpy.mockClear();

        const result = await handle(action, playerStats, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Action Surge could not be used — its stored round latch is invalid. Nothing was spent.');
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no latch stamp (no repair), no uses spend
        expect(addEntry).not.toHaveBeenCalled(); // no refusal row, no spend row
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    } finally {
      errSpy.mockRestore();
    }
  });
});