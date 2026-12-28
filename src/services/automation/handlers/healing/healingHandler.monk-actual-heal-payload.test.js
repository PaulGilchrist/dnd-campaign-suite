// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:07:15
//
// ── Regression pin for bug-hand-of-healing-modal-overstates-restored-hp ──
// performMonkHeal computes BOTH healAmount (pre-clamp roll sum) and
// actualHeal (clamped, the amount really restored — what healDesc/the audit
// row reports), but the handOfHealing modal payload only carried healAmount,
// so the result modal over-reported healing on an at-max target. The payload
// must carry actualHeal, and the ability_use log line stays the honest
// "(Already at full HP)" annotation via healDesc.
//
// Post gateMonkHealCommit (HoH pre-spend-at-full-HP improve — the refusal
// family is pinned in healingHandler.handOfHealing.full-hp-refusal.test.js),
// an at-max target is usually refused BEFORE the spend, so the plain at-max
// face rarely reaches the modal any more. What this lane owns is the contract
// that survives for EVERY face that does reach the modal: whatever the
// application leg reports, the payload carries it as actualHeal (never the
// pre-clamp healAmount) and the audit row annotates from the SAME value.
// Lane map: payload basics + the normal damaged-face full-shape pin →
// healingHandler.monk.test.js; picker application-leg row choice →
// healingHandler.handOfHealing.stale-snapshot-apply-leg.test.js.
// Mock set mirrors healingHandler.monk.test.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
  logHealingToSSE: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// No adopted live cache by default → the commit gate and the application leg
// both keep the captured-cs/stats bytes (declared fixture, sibling convention
// — the real module's empty-cache accident is not a precondition).
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
  hasRerollHealingOnes: vi.fn(),
  hasTacticalShift: vi.fn(() => false),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(),
  computeHitDieRecovery: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle } from './healingHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as classFeatures from '../../../character/classFeatures.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as automationService from '../../../combat/automation/automationService.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';

describe('healingHandler monk payload carries the clamped actualHeal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The commit lane (performMonkHeal) is the sole Focus writer — a readable
    // pool is required for the spend leg; no bucket HP truth (null) and no
    // adopted cache keep the gate's full-HP check on the 10/20 stats face
    // below (honestly NOT full → the gate stays open and the heal proceeds).
    getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 4 : null));
    diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7], modifier: 0 });
    classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
  });

  it('a zero-delta apply leg keeps the payload AND the audit honest: actualHeal 0 beside the pre-clamp healAmount, "(Already at full HP)" annotation', async () => {
    // Fixture face: the gate's stats truth says damaged (10/20 → open), while
    // the application leg's clamp truth reports the target at max (112/112,
    // actualHeal 0 — the mock return IS the apply leg's reported truth).
    // self_healing + martial_arts_die/WIS expression → the monk healing lane.
    healingRoll.applyHealingDirectly.mockReturnValue({ newHp: 112, maxHp: 112, actualHeal: 0 });
    const playerStats = {
      name: 'TestHealer',
      level: 5,
      proficiency: 3,
      currentHitPoints: 10,
      maxHitPoints: 20,
      abilities: [{ name: 'Wisdom', bonus: 7 }],
    };
    const action = {
      name: 'Hand of Healing',
      automation: {
        type: 'self_healing',
        healExpression: 'martial_arts_die + WIS',
      },
    };

    const result = await handle(action, playerStats, campaignName, null);

    // THE regression pin (bug-hand-of-healing-modal-overstates-restored-hp):
    // healAmount keeps the pre-clamp roll sum, actualHeal carries the clamped
    // apply-leg value — the two MUST differ on this face (0 ≠ 16), which a
    // healAmount-fed payload regression cannot fake.
    expect(result.modalName).toBe('handOfHealing');
    expect(result.payload.healAmount).toBe(16); // 1d12(7) + WIS 7 + bonus 2
    expect(result.payload.actualHeal).toBe(0);

    // The audit row annotates from the SAME actualHeal — the honest
    // "(Already at full HP)" copy the zero-restore heal earns. (The exact
    // full-line shape is pinned in healingHandler.monk.test.js; this lane
    // owns the zero-delta annotation facet.)
    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        description: expect.stringContaining('= 16 (Already at full HP).'),
      }),
    );
  });
});