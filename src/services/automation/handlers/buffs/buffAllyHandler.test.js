// @maintained-by-ai 2026-12-13
// Deterministic handler-contract tests for buffAllyHandler. The volatile deps
// (buffToggle, addExpiration, runtime store) are mocked; the shared backstop-clock
// emitter (common/buffBackstopClock.js + zoneDurationClock.js) runs FOR REAL, so the
// activation test pins the true {rounds, until} clock derived from the authored
// duration text. Pins this handler's own stable contract: popup shape
// (activate / deactivate / exhausted), uses-key derivation + decrement, toggle
// effect resolution (buffExpression || effect), and that the player-owned
// remove_active_buff backstop clock is armed on activation only.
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

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve(undefined)),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle } from './buffAllyHandler.js';

import * as buffToggle from '../../common/buffToggle.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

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

function makeAction(automationOverrides = {}) {
  return {
    name: ACTION_NAME,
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
    const action = {
      name: 'Inspiring Shield',
      automation: { type: 'buff_ally', effect: '', duration: AUTHORED_DURATION },
    };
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

  // ── Uses exhausted ─────────────────────────────────────────────

  const EXHAUSTED_DESCRIPTION = `${ACTION_NAME} has been used and cannot be used again until a long rest.`;

  it.each([
    { label: 'uses fallback field', automation: { uses: 2 }, description: EXHAUSTED_DESCRIPTION },
    {
      label: 'Rage recharge hint included',
      automation: { usesMax: 1, recharge: 'long_rest_or_expend_rage' },
      description: `${EXHAUSTED_DESCRIPTION} You may expend one use of Rage to restore it.`,
    },
    {
      label: 'Rage recharge hint omitted for other recharges',
      automation: { usesMax: 1, recharge: 'short_rest' },
      description: EXHAUSTED_DESCRIPTION,
    },
  ])('returns the exhausted popup ($label) with zero store, toggle, or expiration writes, and logs the fleet refusal row', async ({ automation, description }) => {
    const action = makeAction(automation);
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: ACTION_NAME,
        description,
        automation: action.automation,
      },
    });
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    // W13=A: the economy-exhausted refusal now leaves exactly ONE fleet
    // refusal row (logFeatureRefusal) alongside the unchanged popup — zero
    // spend, zero writes, log only (same no_uses_remaining token the sibling
    // tracked-uses gates carry, why mirroring gateBuffUses' Long Rest copy).
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'automation',
      automationType: 'tactical_warning_refused',
      reason: 'no_uses_remaining',
      characterName: 'Fighter',
      abilityName: ACTION_NAME,
      description: `${ACTION_NAME} refused: no uses remaining (recharges on a Long Rest). Nothing spent.`,
      timestamp: expect.any(Number),
    });
  });

  // ── NaN-GATE corrupt stored bucket (fixpass#842 FENCE B lane 1) ───

  // A corrupt stored bucket coerces to NaN through the ?? default, and
  // `NaN <= 0` is FALSE — pre-fix the zero gate PASSED and the spend wrote
  // NaN−1 (counter back to "full" = infinite uses). The TWO-operand guard
  // (default leg = the automation-data fallback chain auto.usesMax ?? auto.uses
  // ?? 0, not provably finite — the celestialRevelationHandler fence-S twin)
  // refuses a PRESENT non-finite bucket: defect-naming popup, ZERO writes,
  // no toggle/expiration, NO no_uses_remaining refusal row (developer guard —
  // a corrupt store is NOT an exhaustion face). Finiteness, not typeof. The
  // unset (null) baseline leg is pinned by the tracking matrix below.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('NaN-GATE corrupt uses bucket (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
    const action = makeAction({ usesMax: 3 });
    useRuntimeState.getRuntimeValue.mockReturnValue(stored);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, makePlayerStats(), campaignName, null);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: ACTION_NAME,
          description: `${ACTION_NAME} could not be used — its stored tacticalWarningUses counter is invalid. Nothing was spent.`,
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        `[buffAllyHandler] Refusing ${ACTION_NAME} uses gate — stored tacticalWarningUses is not a finite number:`,
        'Fighter',
        stored,
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // ── Uses tracking (not exhausted) ──────────────────────────────

  it.each([
    {
      label: 'decrements under the default action-derived key',
      automation: { usesMax: 3 },
      currentUses: 1,
      expectedKey: 'tacticalWarningUses',
      expectedRemaining: 0,
    },
    {
      label: 'honors a custom resourceKey',
      automation: { usesMax: 3, resourceKey: 'myCustomResource' },
      currentUses: 2,
      expectedKey: 'myCustomResource',
      expectedRemaining: 1,
    },
    {
      label: 'treats an unset (null) runtime value as maxUses',
      automation: { usesMax: 3 },
      currentUses: null,
      expectedKey: 'tacticalWarningUses',
      expectedRemaining: 2,
    },
  ])('$label', async ({ automation, currentUses, expectedKey, expectedRemaining }) => {
    const action = makeAction(automation);
    useRuntimeState.getRuntimeValue.mockReturnValue(currentUses);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });

    await handle(action, makePlayerStats(), campaignName, null);

    expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('Fighter', expectedKey, campaignName);
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Fighter',
      expectedKey,
      expectedRemaining,
      campaignName,
    );
    expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
      'Fighter',
      ACTION_NAME,
      expect.any(Object),
      campaignName,
    );
  });

  it('skips usage tracking entirely when usesMax and uses are both absent', async () => {
    const action = makeAction();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(buffToggle.toggleBuff).toHaveBeenCalled();
    expect(result.type).toBe('popup');
  });
});