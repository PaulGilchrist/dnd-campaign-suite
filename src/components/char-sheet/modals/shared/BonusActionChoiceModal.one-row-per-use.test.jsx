// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:50:00
// LANE: cross-lane ONE-ROW-PER-USE campaign-log invariant for the Cunning Action
// chooser (backlog 2026-12-02 run AB): the REAL BonusActionChoiceModal over the
// REAL bonusActionChoiceHandler with mocked leaf services — the ONE commit seam
// neither single-lane file can see (bonusActionChoiceHandler.test.js pins the
// handler's ZERO rows; BonusActionChoiceModal.test.jsx mocks the handler). A
// bonus-action commit once wrote THREE near-duplicate ability_use rows; this lane
// pins the TOTAL addEntry count at exactly 1 with the exact "<Option> selected —
// <effect + duration>" row for Dash/Disengage/Hide (per-option suffix copy is
// owned here — the modal UI lane pins only the Fast Hands + generic-fallback
// suffixes).
// Trim 2026-12-26: three per-option tests consolidated into one it.each (same
// execution path); the exact grant-shape pins (te row / speed_boost buff /
// addExpiration args) removed as redundant with bonusActionChoiceHandler.test.js
// — replaced by a light addExpiration liveness pin per the lane AC "dedup the
// log, never silence the automation"; Done→onClose removed (owned by the modal
// UI lane's close-path tests); the dropped-row negative checks removed
// (logically subsumed by count===1 + exact payload).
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
});

describe('Cunning Action chooser — one ability_use row per bonus-action use', () => {

  it.each([
    { index: 0, option: 'Dash', row: 'Dash selected — Speed doubled until the end of the turn', grantLands: true },
    { index: 1, option: 'Disengage', row: 'Disengage selected — No Opportunity Attacks until the end of the turn', grantLands: true },
    // Hide's grant may or may not land through the internal-skill-check leg
    // (lastAttack null → the check fails; no write is guaranteed), so no grant
    // liveness pin for this option — the log invariant is the pin here.
    { index: 2, option: 'Hide', row: 'Hide selected — Dexterity (Stealth) check initiated', grantLands: false },
  ])('$option commit writes exactly ONE ability_use row across BOTH lanes', async ({ index, row, grantLands }) => {
    render(
      <BonusActionChoiceModal
        action={cunningAction}
        playerStats={playerStats}
        campaignName="test-campaign"
        onClose={vi.fn()}
      />
    );
    fireEvent.click(document.querySelectorAll('input[type="radio"]')[index]);
    fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
    await waitFor(() => {
      expect(logService.addEntry).toHaveBeenCalled();
    });

    // ONE row for the whole commit — across BOTH lanes (modal + real handler +
    // real grants), not just the modal's own writer. A resurrected duplicate
    // ("Disengage selected" handler row, grant-detail row) fails the count, and
    // the exact-payload assert rules out a rewritten or missing row — no
    // separate negative "dropped rows never reappear" checks needed.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'TestRogue',
      abilityName: 'Cunning Action',
      description: row,
    });

    // AC "never silence the automation": the real handler's grant still fires
    // end-to-end (liveness only — the exact te row / speed_boost buff /
    // addExpiration argument shapes are pinned in bonusActionChoiceHandler.test.js).
    if (grantLands) {
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    }
  });
});
