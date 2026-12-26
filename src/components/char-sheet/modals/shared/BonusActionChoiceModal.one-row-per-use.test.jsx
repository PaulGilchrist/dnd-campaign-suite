// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// LANE: ONE-ROW-PER-USE campaign-log invariant for the Cunning Action chooser
// (backlog 2026-12-02 run AB). One bonus-action commit used to write THREE
// near-duplicate ability_use rows ("Disengage selected" from
// applyBonusActionChoice, the grant-detail row from grantDisengage, and the
// modal's "Disengage selected — No Opportunity Attacks until the end of the
// turn"). Fix: the handler + grants log NOTHING; the modal confirm row is the
// sole producer. This lane runs the REAL BonusActionChoiceModal against the
// REAL bonusActionChoiceHandler over mocked leaf services and pins the TOTAL
// addEntry call count at exactly 1 per commit for Dash/Disengage/Hide — the
// cross-lane sum neither single-lane file can see. Grant side effects stay
// live here too (te row, speed_boost buff, expiry clock) — AC: dedup the log,
// never silence the automation. Selection-gating / economy-charge / popup-copy
// faces are owned by BonusActionChoiceModal.test.jsx and
// BonusActionChoiceModal.economy-charge.test.jsx + bonusActionChoiceHandler.test.js.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (leaf services only — modal + handler stay REAL) ──

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
  setRuntimeBatch: vi.fn().mockResolvedValue(undefined),
  getRuntimeKeysByPrefix: vi.fn(() => []),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => ({ round: 1, activeCreatureName: 'TestRogue' })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
  applyTurnStartEffects: vi.fn(),
  processExpirationList: vi.fn(),
  expireForCreature: vi.fn(),
  expireForTarget: vi.fn(),
  clearExpirationEffects: vi.fn(),
  expireStaleEffects: vi.fn(),
  clearAllExpirationEffects: vi.fn(),
  applyAuraDamage: vi.fn(),
  applyHolyNimbusDamage: vi.fn(),
  applyTurnEndConditionRemoval: vi.fn(),
}));

vi.mock('../../../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
}));

import BonusActionChoiceModal from './BonusActionChoiceModal.jsx';
import * as logService from '../../../../services/ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../../services/rules/effects/expirations.js';

// ── Fixture ─────────────────────────────────────────────────────

const cunningAction = {
  name: 'Cunning Action',
  automation: {
    type: 'bonus_action_choice',
    oncePerTurn: true,
    options: [
      { name: 'Dash', description: 'Double your movement speed until the end of the turn' },
      { name: 'Disengage', description: 'Your movement doesn\'t provoke opportunity attacks until the end of the turn' },
      { name: 'Hide', description: 'Attempt to hide from creatures until the end of the turn' },
    ],
  },
};

const playerStats = { name: 'TestRogue', level: 3, speed: 30 };

beforeEach(() => {
  vi.clearAllMocks();
  logService.addEntry.mockResolvedValue(undefined);
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
  useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
});

async function commitOption(index, expectedRow) {
  const onClose = vi.fn();
  render(
    <BonusActionChoiceModal
      action={cunningAction}
      playerStats={playerStats}
      campaignName="test-campaign"
      onClose={onClose}
    />
  );
  fireEvent.click(document.querySelectorAll('input[type="radio"]')[index]);
  fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
  await waitFor(() => {
    expect(logService.addEntry).toHaveBeenCalled();
  });
  // ONE ability_use row for the whole commit — across BOTH lanes (modal +
  // real handler + real grants), not just the modal's own writer.
  expect(logService.addEntry).toHaveBeenCalledTimes(1);
  expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
    type: 'ability_use',
    characterName: 'TestRogue',
    abilityName: 'Cunning Action',
    description: expectedRow,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onClose).toHaveBeenCalledTimes(1);
}

describe('Cunning Action chooser — one ability_use row per bonus-action use', () => {

  it('Disengage commit logs exactly the effect+duration row', async () => {
    await commitOption(1, 'Disengage selected — No Opportunity Attacks until the end of the turn');

    // The dropped rows never reappear anywhere in the payload set.
    const logged = logService.addEntry.mock.calls.map(([, entry]) => entry.description);
    expect(logged).not.toContain('Disengage selected');
    expect(logged.some(d => d.startsWith('Disengage: movement'))).toBe(false);
    // AC4: the mechanical grant still lands — no_opportunity_attacks te row +
    // the end-of-turn remove_target_effect clock.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'campaign', 'targetEffects',
      [{ target: 'TestRogue', source: 'Cunning Action', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' }],
      'test-campaign',
    );
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Cunning Action', target: 'TestRogue' }],
      expireOnCreatureName: 'TestRogue',
    }));
  });

  it('Dash commit logs exactly one row (no "Dash selected" + speed-detail pair)', async () => {
    await commitOption(0, 'Dash selected — Speed doubled until the end of the turn');

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestRogue', 'activeBuffs',
      [{ name: 'Cunning Action', effect: 'speed_boost', speedBonus: 30, duration: 'until_end_of_turn' }],
      'test-campaign',
    );
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
  });

  it('Hide commit logs exactly one row (no roll-detail duplicate row)', async () => {
    await commitOption(2, 'Hide selected — Dexterity (Stealth) check initiated');

    // The stealth roll still dispatches through the internal-skill-check lane.
    // Grants may or may not land (mocked lastAttack → failure leg); the log
    // invariant is the pin here.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
  });
});
