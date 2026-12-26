// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: the isHealing sign-stamp rows + the fixpass#378/#397 unresolvable-
// target-max refusal family of massHealUtils.createMassHealHandler (driven
// through confirmMassCureWounds). Per-target apply/clamp/log/popup behaviour
// is canonically owned by massCureWoundsHandler.confirm.test.js — not
// duplicated here.
// Audit hygiene (2026-11-14 MM bullet, follow-up to bug-hoh-negative-heal-stale-
// snapshot-clamp): the sign of the written delta is the truth for the isHealing
// stamp (healingRoll.js:88 law). massHealUtils.healMassTarget clamps
// actualHeal = min(roll + bonus, maxHp - currentHp) — a full-HP target lands on
// 0 (an over-cap stored row even below 0) and its hp_change row must NEVER
// stamp isHealing:true. The delta-0 over-log itself stays (renderer 'No HP
// Change' fourth arm, LogHpHealingEntry.jsx #880).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (scaffolding mirrored from
// massCureWoundsHandler.confirm.test.js) ────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximization: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
}));

vi.mock('../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve(null)),
}));

// ── Imports ────────────────────────────────────────────────────

import { confirmMassCureWounds } from './massCureWoundsHandler.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { hasHealingMaximizationForTarget } from '../../../combat/automation/automationService.js';
import { triggerPostCastSelfHeals } from '../../../rules/spells/postCastHealService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 10,
    proficiency: 4,
    hitPoints: 50,
    spellAbilities: { modifier: 3 },
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    ...overrides,
  };
}

function makeAction() {
  return {
    name: 'Mass Cure Wounds',
    spell: { name: 'Mass Cure Wounds', level: 5, heal_at_slot_level: { '5': '3d8 + MOD' } },
    automation: { type: 'mass_cure_wounds' },
  };
}

const hpRows = () => addEntry.mock.calls.filter(call => call[1].type === 'hp_change');

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
  vi.clearAllMocks();
  rollExpression.mockReturnValue({ total: 18, rolls: [6, 7, 5], modifier: 0 });
  getCombatContext.mockResolvedValue({
    players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
    creatures: [
      { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
      { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player' },
    ],
  });
  hasHealingMaximizationForTarget.mockReturnValue(false);
  applyHealingToTarget.mockReturnValue({ actualHeal: 18, oldHp: 20, newHp: 38 });
});

// ── Tests ──────────────────────────────────────────────────────

describe('massHealUtils isHealing sign-stamp', () => {
  it('full-HP target: honest delta-0 row with isHealing:false, zero apply; positive twin keeps isHealing:true', async () => {
    getRuntimeValue.mockImplementation((name, prop) => {
      if (prop === 'currentHitPoints') return name === 'Fighter' ? 45 : 10;
      return null;
    });

    await confirmMassCureWounds({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      selectedTargetNames: ['Fighter', 'Rogue'],
      healExpression: '3d8 + 3',
      maximize: false,
      bonusHeal: 0,
      bonusDetails: [],
      slotLevel: 5,
    });

    const rows = hpRows();
    expect(rows).toHaveLength(2);
    const fullRow = rows.find(r => r[1].targetName === 'Fighter')[1];
    expect(fullRow).toMatchObject({ delta: 0, currentHp: 45, maxHp: 45, isHealing: false });
    expect(applyHealingToTarget).not.toHaveBeenCalledWith(expect.anything(), 'Fighter', expect.anything(), campaignName);

    const healedRow = rows.find(r => r[1].targetName === 'Rogue')[1];
    expect(healedRow).toMatchObject({ delta: 18, isHealing: true });
  });

  it('over-cap stored row (negative headroom): delta is signed-honest, never claims healing', async () => {
    getRuntimeValue.mockImplementation((_name, prop) => {
      if (prop === 'currentHitPoints') return 50; // stored 50 > row max 45
      return null;
    });

    await confirmMassCureWounds({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      selectedTargetNames: ['Fighter'],
      healExpression: '3d8 + 3',
      maximize: false,
      bonusHeal: 0,
      bonusDetails: [],
      slotLevel: 5,
    });

    // headroom 45−50 = −5 clamps the roll 18 to exactly −5 — the honest signed
    // delta ("an over-cap stored row even below 0"); the stamp follows the sign
    // (isHealing:false) and actualHeal ≤ 0 never applies.
    expect(hpRows()[0][1]).toMatchObject({ delta: -5, currentHp: 45, maxHp: 45, isHealing: false });
    expect(applyHealingToTarget).not.toHaveBeenCalled();
  });
});

// fixpass#378 (unresolvable-target-max heal faces): resolveTargetMaxHp's old
// `|| playerStats.hitPoints || 0` tail fabricated the HEALER's frame as the
// target ceiling; it now returns undefined and healMassTarget refuses the leg
// (loud console.error, ZERO writes) — confirmFn skips null results.
// fixpass#397 (PP149 follow-on to #378): the monster-row leg's same tail was
// deleted too — a corrupt maxHp-less monster row resolved to the FINITE
// healer frame, so #378's guard passed it → finite-but-wrong clamped writes +
// lying hp_change rows. The row leg (creature.maxHp — the canonical
// monsters.json bake) stays; an unresolvable row max now returns undefined
// into the same validate-first guard. Both faces below pin the ONE guard.
describe('massHealUtils unresolvable-target-max refusal (fixpass#378/#397)', () => {
  it.each([
    {
      label: 'rowless target with no max anywhere (fixpass#378)',
      targetName: 'Ghost',
      creatures: [{ name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' }],
    },
    {
      label: 'corrupt maxHp-less monster row — no healer-frame clamp (fixpass#397)',
      targetName: 'Goblin',
      creatures: [{ name: 'Goblin', type: 'npc' }], // corrupt row: no maxHp
    },
  ])('$label: loud refusal, zero writes, CLA-038 rider silent, skipped from results', async ({ targetName, creatures }) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCombatContext.mockResolvedValue({
      players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
      creatures,
    });
    getRuntimeValue.mockImplementation(() => null);

    const result = await confirmMassCureWounds({
      action: makeAction(),
      playerStats: makePlayerStats(), // hitPoints: 50 — the frame the retired tails fabricated
      campaignName,
      selectedTargetNames: [targetName],
      healExpression: '3d8 + 3',
      maximize: false,
      bonusHeal: 0,
      bonusDetails: [],
      slotLevel: 5,
    });

    // No combatSummary row max and no runtime 'hitPoints' bucket → the resolver
    // returns undefined (never the HEALER frame / 0) and healMassTarget refuses
    // before any clamp — no apply, no log row at all, no pool claim, CLA-038
    // gate closed (zero results), empty payload.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe(`[massHealUtils] Mass Cure Wounds: refusing heal of ${targetName} — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No clamp, no write, no log, no latch.`);
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    expect(addEntry.mock.calls).toEqual([]);
    expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();
    expect(result.payload.results).toEqual([]);
    expect(result.payload.totalHealed).toBe(0);
    errorSpy.mockRestore();
  });

  it('runtime hitPoints bucket resolves the max over a 1/1 placeholder row (untouched face)', async () => {
    getCombatContext.mockResolvedValue({
      players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
      creatures: [
        { name: 'Fighter', maxHp: 1, currentHp: 1, type: 'player' },
      ],
    });
    getRuntimeValue.mockImplementation((name, prop) => {
      if (prop === 'currentHitPoints') return 100;
      if (name === 'Fighter' && prop === 'hitPoints') return 143;
      return null;
    });

    await confirmMassCureWounds({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      selectedTargetNames: ['Fighter'],
      healExpression: '3d8 + 3',
      maximize: false,
      bonusHeal: 0,
      bonusDetails: [],
      slotLevel: 5,
    });

    // Bucket max 143 wins over the placeholder row: missing 43 ≥ roll 18 → 18.
    const row = hpRows()[0][1];
    expect(row).toMatchObject({ delta: 18, currentHp: 118, maxHp: 143, isHealing: true });
    expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Fighter', 18, campaignName);
  });

  it('sane monster row heals against its OWN row max — untouched face (fixpass#397)', async () => {
    const summary = {
      players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
      creatures: [{ name: 'Goblin', maxHp: 7, currentHp: 7, type: 'npc' }],
    };
    getCombatContext.mockResolvedValue(summary);
    getRuntimeValue.mockImplementation((name, prop) => {
      if (prop === 'currentHitPoints') return 2;
      return null;
    });

    const result = await confirmMassCureWounds({
      action: makeAction(),
      playerStats: makePlayerStats(), // hitPoints: 50 must never enter the math
      campaignName,
      selectedTargetNames: ['Goblin'],
      healExpression: '3d8 + 3',
      maximize: false,
      bonusHeal: 0,
      bonusDetails: [],
      slotLevel: 5,
    });

    // Row max 7 (the canonical monsters.json face), stored current 2 → headroom 5
    // clamps the roll 18 to 5; the healer's 50 appears nowhere.
    expect(applyHealingToTarget).toHaveBeenCalledWith(summary, 'Goblin', 5, campaignName);
    expect(hpRows()[0][1]).toMatchObject({ targetName: 'Goblin', delta: 5, currentHp: 7, maxHp: 7, isHealing: true });
    expect(result.payload.totalHealed).toBe(5);
  });
});
