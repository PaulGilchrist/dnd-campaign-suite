// @maintained-by-ai 2026-10-16
// reactionBonusHandler.js UNBREAKABLE MAJESTY lane — canonical home of the
// handle() `miss_on_failed_save` dispatch and handleUnbreakableMajesty: strict
// `=== true` toggle gating, activation popup full-string composition, CHA save-DC
// math (8 + CHA + prof with ||0 defaults), addExpiration composition under the
// OWNER DURATION LAW (AUTHORED duration → finite count at 1 round = 6 seconds;
// ≥1-minute combat durations ALSO carry the until:'combat' sweep marker — the
// retired parseDurationRounds(...) || 10 laundering recipe is gone, replaced by
// the majestyDurationToExpiry clause parser with a loud pre-write guard), and
// campaign-log entries.
// Sibling lanes: Bend Fate / applyD20Modifier / AC bonus / Leap Aside / Veer are
// canonical in reactionBonusHandler.test.js (main lane); Inspiring Movement lives in
// reactionBonusHandler.inspiringMovement.test.js. The attack-side hit-rider consumption
// of unbreakableMajestyActive is owned by useLoggedDiceRollAttack.target-effects-majesty*
// and services/combat/auras/unbreakableMajesty.test.js. Fully mocked, deterministic, no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './reactionBonusHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import { campaignName, makePlayerStats, makeAction } from './reactionBonusHandler.helpers.js';

// ── Mocks (hoisted) ────────────────────────────────────────────

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
  rangeToFeet: vi.fn(),
}));

// Read by the real-queue seam regression below (the real addExpiration
// anchors appliedRound at the current round).
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// ── Helpers ────────────────────────────────────────────────────

function resetMocks() {
  vi.clearAllMocks();
  useRuntimeState.getRuntimeValue.mockReturnValue(false);
  useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
  expirations.addExpiration.mockResolvedValue(undefined);
  logService.addEntry.mockResolvedValue({});
}

function majestyExpiration(rounds, until) {
  return {
    attackerName: 'Paladin',
    targetName: 'Paladin',
    effects: [{ type: 'unbreakable_majesty' }],
    campaignName,
    rounds,
    until,
  };
}

// ── Deactivation ───────────────────────────────────────────────

describe('handleUnbreakableMajesty — deactivation', () => {
  beforeEach(() => resetMocks());

  it('nulls the flag, logs, and returns the ended popup when already active', async () => {
    const ps = makePlayerStats({ name: 'Paladin' });
    const action = makeAction({ effect: 'miss_on_failed_save' });
    action.name = 'Unbreakable Majesty';

    useRuntimeState.getRuntimeValue.mockReturnValue(true);

    const result = await handle(action, ps, campaignName, 'DungeonMap');

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Unbreakable Majesty',
        description: 'Unbreakable Majesty ended.',
        automation: action.automation,
      },
    });
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Paladin', 'unbreakableMajestyActive', null, campaignName
    );
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: 'Paladin',
        abilityName: 'Unbreakable Majesty',
        description: 'Paladin ended Unbreakable Majesty.',
      })
    );
    // Deactivation must not re-arm expiration or rewrite the DC.
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Paladin', 'unbreakableMajestySaveDc', expect.anything(), campaignName
    );
  });
});

// ── Activation ─────────────────────────────────────────────────

describe('handleUnbreakableMajesty — activation', () => {
  beforeEach(() => resetMocks());

  it.each([undefined, false, null, 1, 'true'])(
    'activates when stored flag is %o (strict !== true gate)',
    async (storedFlag) => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });

      useRuntimeState.getRuntimeValue.mockReturnValue(storedFlag);

      const result = await handle(action, ps, campaignName, 'DungeonMap');

      expect(result.payload.description).toContain('activated');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Paladin', 'unbreakableMajestyActive', true, campaignName
      );
    }
  );

  it('returns the full activation popup composition', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);

    const result = await handle(action, ps, campaignName, 'DungeonMap');

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Test Reaction',
        description: 'Test Reaction activated. For 1_minute, the first attack per turn that hits you forces the attacker to make a CHA save (DC 13) or the attack misses. Ends if you are Incapacitated.',
        automation: action.automation,
      },
    });
  });

  it('writes the active flag and save DC keyed to playerStats.name', async () => {
    const ps = makePlayerStats({ name: 'Tyrion' });
    const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);

    await handle(action, ps, campaignName, 'DungeonMap');

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Tyrion', 'unbreakableMajestyActive', true, campaignName
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Tyrion', 'unbreakableMajestySaveDc', 13, campaignName
    );
  });

  it('adds activation log entry with DC in the description', async () => {
    const ps = makePlayerStats({ name: 'Jaina' });
    const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);

    await handle(action, ps, campaignName, 'DungeonMap');

    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: 'Jaina',
        abilityName: 'Test Reaction',
        description: 'Jaina activated Test Reaction. Attacks against them may miss on a failed CHA save (DC 13).',
      })
    );
  });
});

// ── Save DC composition (8 + CHA + proficiency, ||0 defaults) ──

describe('handleUnbreakableMajesty — save DC composition', () => {
  beforeEach(() => resetMocks());

  it.each([
    ['default CHA 3 + prof 2', 13, makePlayerStats()],
    ['ability entry with no name never matches Charisma', 10, makePlayerStats({ abilities: [{ bonus: 5 }] })],
    ['empty abilities array', 10, makePlayerStats({ abilities: [] })],
    ['missing abilities array', 10, (() => { const ps = makePlayerStats(); delete ps.abilities; return ps; })()],
    ['missing proficiency defaults to 0', 11, (() => { const ps = makePlayerStats(); delete ps.proficiency; return ps; })()],
    ['CHA and proficiency both missing', 8, (() => { const ps = makePlayerStats({ abilities: [] }); delete ps.proficiency; return ps; })()],
  ])('%s → DC %i', async (_label, expectedDc, ps) => {
    const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);

    await handle(action, ps, campaignName, 'DungeonMap');

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Paladin', 'unbreakableMajestySaveDc', expectedDc, campaignName
    );
  });
});

// ── Expiration rounds: OWNER DURATION LAW (majestyDurationToExpiry) ──

describe('handleUnbreakableMajesty — expiration rounds (owner duration law)', () => {
  beforeEach(() => resetMocks());

  // ≥1 minute authored ⇒ FINITE minutes×10 + until:'combat' sweep marker.
  // Sub-minute 'N_rounds' ⇒ plain finite clock, until:null (passthrough leg).
  // This replaces the retired parseDurationRounds() || 10 laundering table
  // (minute-token-0 → ||10 AND the missing-duration fabrication): the disk row
  // always authors '1_minute', so an unparseable/missing byte is now a LOUD
  // throw before any state write.
  it.each([
    ['5_round', 5, null],     // genuine sub-minute: finite, no marker
    ['1_Round', 1, null],     // singular round token: finite, no marker
    ['1_minute', 10, 'combat'], // ≥1 minute: minutes×10 + sweep marker
    ['2_minutes', 20, 'combat'], // ≥1 minute: 2×10 + sweep marker
  ])('duration "%s" registers expiration with %i rounds + until:%s', async (duration, expectedRounds, expectedUntil) => {
    const ps = makePlayerStats();
    const action = makeAction({ effect: 'miss_on_failed_save', duration });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);

    await handle(action, ps, campaignName, 'DungeonMap');

    expect(expirations.addExpiration).toHaveBeenCalledWith(majestyExpiration(expectedRounds, expectedUntil));
  });

  it('refuses to arm a fabricated clock on an unparseable/missing duration (LOUD, before any write)', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ effect: 'miss_on_failed_save', duration: 'whenever' });

    useRuntimeState.getRuntimeValue.mockReturnValue(false);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(handle(action, ps, campaignName, 'DungeonMap')).rejects.toThrow(/unparseable duration/);
    expect(spy).toHaveBeenCalled();
    // The guard resolved the clock verdict UP FRONT — no flag/DC write, no
    // expiration, no log reached the store before the throw.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

// DURATION POLICY regression (fix#9 pattern, barkskinHandler.test.js twin):
// feed the PRODUCED stamp through the REAL expirationQueue consumer — the
// owner-law '1_minute' clock (10 finite rounds at 1 round = 6 seconds) matures
// exactly at appliedRound + 10 (not before) AND drains at the seam sweep
// (whichever hits first wins), proving the until:'combat' marker sweeps ahead
// of maturity.
describe('unbreakableMajesty owner-law finite+marker clock (duration-law regression)', () => {
  it('matures at appliedRound + 10 (not before) and drains at the seam sweep', async () => {
    vi.clearAllMocks();
    const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
    useRuntimeState.getRuntimeValue.mockReturnValue(false);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);

    const ps = makePlayerStats();
    const action = makeAction({ effect: 'miss_on_failed_save', duration: '1_minute' });
    await handle(action, ps, campaignName, 'DungeonMap');

    const args = expirations.addExpiration.mock.calls[0][0];
    expect(args.rounds).toBe(10);
    expect(args.until).toBe('combat');

    // Producer args feed the real queue (runtime store mocked; the
    // getCurrentCombatRound mock anchors appliedRound at 1).
    queue.addExpiration(args);
    const armed = useRuntimeState.setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2];
    expect(armed).toHaveLength(1);
    expect(armed[0]).toMatchObject({
      target: 'Paladin', appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null,
    });

    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // 1 + 10 = 11 is the maturity seam: round 10 is still armed.
    expect(queue.processExpirationList(armed, 10, 'Paladin', campaignName, 'Paladin'))
      .toEqual({ processed: armed, expiredCount: 0, changed: false });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();

    // The round seam matures the finite clock exactly at 11.
    const matured = queue.processExpirationList(armed, 11, 'Paladin', campaignName, 'Paladin');
    expect(matured.expiredCount).toBe(1);
    expect(matured.changed).toBe(true);
    expect(matured.processed).toEqual([]);

    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'Paladin' && key === 'pendingExpirations' ? armed : null));
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'Paladin' })).toBe(1);
    expect(useRuntimeState.setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2]).toEqual([]);
  });
});
