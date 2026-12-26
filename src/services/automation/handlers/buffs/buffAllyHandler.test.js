// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic handler-contract tests for buffAllyHandler. The volatile deps
// (buffToggle, addExpiration, runtime store) are mocked; the shared backstop-clock
// emitter (common/buffBackstopClock.js + zoneDurationClock.js) runs FOR REAL, so the
// activation test pins the true {rounds, until} clock derived from the authored
// duration text. Pins this handler's own stable contract: popup shape
// (activate / deactivate), toggle effect resolution (buffExpression || effect),
// and that the player-owned remove_active_buff backstop clock is armed on
// activation only. (B7-A #14, 2026-12-20: the uses-branch pin groups were
// deleted with the dead uses lane; no disk buff_ally row declares uses.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

// The runtime-store + log mocks stay load-bearing for the REAL backstop emitter
// (zoneDurationClock.js imports both) even though the handler itself no longer
// touches the store or the log after the B7-A #14 uses-lane deletion.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve(undefined)),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle } from './buffAllyHandler.js';

import * as buffToggle from '../../common/buffToggle.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const ACTION_NAME = 'Tactical Warning';
// Verbatim automation.duration byte of the disk buff_ally/Haste rows (both
// rulesets) — keeps the real backstop emitter on its parse path, not its
// unparseable-duration fallback.
const AUTHORED_DURATION = 'Concentration, up to 1 minute';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Fighter',
    level: 3,
    ...overrides,
  };
}

function makeAction(automationOverrides = {}, name = ACTION_NAME) {
  return {
    name,
    automation: {
      type: 'buff_ally',
      effect: '',
      duration: AUTHORED_DURATION,
      ...automationOverrides,
    },
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('buffAllyHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Activation / deactivation ──────────────────────────────────

  it('activates: returns the activation popup and arms a player-owned remove_active_buff backstop clock', async () => {
    const ps = makePlayerStats({ name: 'Valorous Paladin' });
    // Distinct name proves the clock/popup carry the ARG names, not constants.
    const action = makeAction({}, 'Inspiring Shield');
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });

    const result = await handle(action, ps, campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Inspiring Shield',
        automationType: 'buff_ally',
        description:
          'Inspiring Shield activated — allies have Advantage on attack rolls and saving throws until the start of your next turn',
        automation: action.automation,
      },
    });
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Valorous Paladin',
      targetName: 'Valorous Paladin',
      effects: [{ type: 'remove_active_buff', buffName: 'Inspiring Shield' }],
      campaignName,
      rounds: 10,
      until: 'combat',
    });
  });

  it('deactivates: returns the expired popup and arms no clock', async () => {
    const action = makeAction();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: true });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: ACTION_NAME,
        automationType: 'buff_ally',
        description: `${ACTION_NAME} expired`,
        automation: action.automation,
      },
    });
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });

  // ── Toggle effect resolution (buffExpression || effect) ────────

  it.each([
    { label: 'prefers buffExpression over effect', automation: { effect: 'my_effect', buffExpression: 'custom_expression' }, expected: 'custom_expression' },
    { label: 'falls back to effect when buffExpression is absent', automation: { effect: 'my_effect' }, expected: 'my_effect' },
  ])('passes the resolved effect to toggleBuff ($label)', async ({ automation, expected }) => {
    const action = makeAction(automation);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });

    await handle(action, makePlayerStats(), campaignName, null);

    expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
      'Fighter',
      ACTION_NAME,
      expect.objectContaining({ effect: expected }),
      campaignName,
    );
  });
});