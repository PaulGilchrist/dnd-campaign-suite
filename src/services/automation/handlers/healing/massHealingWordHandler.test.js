// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Opener lane of the massHealingWord trio. massHealingWordHandler.js is a 12-line config
// wrapper around massHealUtils.createMassHealHandler. The shared opener contract (casting-mod
// branches, exact-key heal-expression lookup + corrupt-data refusal faces, null-combat-context
// guard, unnamed-creature filtering, <=maxTargets routing boundary incl. exactly-max, modal
// payload schema, bonus resolution) is canonically pinned by massCureWoundsHandler.test.js
// (main lane); confirmFn application lives in massCureWoundsHandler.confirm.test.js and the
// MHW confirm deltas in massHealingWordHandler.confirm.test.js; the shared undead/construct
// gate module itself in rules/features/undeadConstructExclusion.test.js; the prayer latch in
// prayerOfHealingHandler.test.js. What lives HERE is massHealingWordHandler.js's OWN config
// deltas, each pinned on a face only this file can catch: defaultSlotLevel 3,
// defaultMaxTargets 6 + modalName 'massHealingWordTarget', emptyMessage full-string
// own-composition, oncePerLongRest UNSET (the no-currentRound pin runs a 2024 caster so it
// fails if the latch is ever wired into this config), and the canonical factory wiring of the
// rules-aware undead/construct gate (5e filters / 2024 RAW-legal — the lane the massCureWounds
// opener explicitly defers to). Fixture dice mirror the 5e disk row (public/data/spells.json,
// SRD 5.1: 1d4 + MOD at slot 3, +1d4 per slot above); the heal_at_slot_level ladder itself
// belongs to the shared resolver, not this handler's config — not re-pinned here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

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
  setRuntimeBatch: vi.fn(),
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

import { handle } from './massHealingWordHandler.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import {
  resolveHealingBonusesWithDetails,
  hasHealingMaximization,
  hasHealingMaximizationForTarget,
} from '../../../combat/automation/automationService.js';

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

// Overrides MERGE into nested spell/automation — never replace them wholesale.
function makeAction(overrides = {}) {
  const { spell: spellOverrides, automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Mass Healing Word',
    spell: {
      name: 'Mass Healing Word',
      level: 3,
      // Mirrors the 5e disk row's base rung (SRD 5.1: 1d4 + MOD). Only rung 3 is
      // exercised in this lane — the full-ladder exact-key lookup is canonically
      // pinned in massCureWoundsHandler.test.js (shared resolver).
      heal_at_slot_level: { '3': '1d4 + MOD' },
      ...spellOverrides,
    },
    automation: { type: 'mass_healing_word', ...automationOverrides },
    ...rest,
  };
}

function makeCombatSummary(creatures) {
  return {
    players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
    creatures,
  };
}

function sevenCreatures() {
  return [
    { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
    { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player' },
    { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
    { name: 'Wizard', maxHp: 25, currentHp: 15, type: 'player' },
    { name: 'Paladin', maxHp: 50, currentHp: 25, type: 'player' },
    { name: 'Ranger', maxHp: 40, currentHp: 20, type: 'npc' },
    { name: 'Druid', maxHp: 35, currentHp: 10, type: 'npc' },
  ];
}

// ── Tests ──────────────────────────────────────────────────────

describe('massHealingWordHandler handle() opener — config deltas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollExpression.mockReturnValue({ total: 12, rolls: [5, 4, 3], modifier: 0 });
    getCombatContext.mockResolvedValue(
      makeCombatSummary([
        { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
        { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player' },
        { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
      ]),
    );
    getRuntimeValue.mockImplementation((_name, prop) => {
      if (prop === 'currentHitPoints') return 20;
      return null;
    });
    hasHealingMaximization.mockReturnValue(false);
    hasHealingMaximizationForTarget.mockReturnValue(false);
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
  });

  // ── defaultSlotLevel 3 config ─────────────────────────────────

  it('defaults to defaultSlotLevel 3 when neither automation nor spell carries a level', async () => {
    // Built inline: no spell.level and no automation.slotLevel. The two-entry table
    // makes the default distinguishable — a default of 4 would resolve '2d4 + 3'.
    const action = {
      name: 'Mass Healing Word',
      spell: { name: 'Mass Healing Word', heal_at_slot_level: { '3': '1d4 + MOD', '4': '2d4 + MOD' } },
      automation: { type: 'mass_healing_word' },
    };
    await handle(action, makePlayerStats(), campaignName, null);
    expect(rollExpression).toHaveBeenLastCalledWith('1d4 + 3');
  });

  // ── modalName + defaultMaxTargets 6 config ────────────────────

  it('routes 7 eligible to the massHealingWordTarget modal at default maxTargets 6; a 2024 caster gets no prayer-latch round stamp', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary(sevenCreatures()));

    const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('massHealingWordTarget');
    expect(result.payload.maxTargets).toBe(6);
    expect(result.payload.creatureTargets).toEqual(
      ['Fighter', 'Rogue', 'Barbarian', 'Wizard', 'Paladin', 'Ranger', 'Druid'],
    );
    expect(result.payload.healExpression).toBe('1d4 + 3');
    expect(result.payload.slotLevel).toBe(3);
    // MHW config leaves oncePerLongRest unset — the latch is Prayer of Healing's alone.
    // Pinned on a 2024 caster so it is non-vacuous: wiring the latch into this config
    // would stamp currentRound on the modal payload and fail this assertion.
    expect(result.payload).not.toHaveProperty('currentRound');
  });

  // ── undead/construct exclusion (shared rules-aware gate wiring) ──

  // W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the shared
  // mechanism (undeadConstructExclusion.js — #796 origin) filters the factory's
  // eligible pool. The 5e 'Mass Healing Word' disk row carries "This spell has no
  // effect on undead or constructs" (both rulesets' MHW rows route through this
  // factory lane); the 2024 row carries NO clause (SRD 5.2.1 / PHB 2024 p.296) — a
  // 2024 caster's undead/construct targets are RAW-legal candidates. 8 creatures keep
  // BOTH faces on the modal path (5e pool 7 > maxTargets 6; 2024 pool 8 > 6). The
  // massCureWounds opener defers this factory-wiring pin to this lane.
  const exclusionBoard = makeCombatSummary([
    { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
    { name: 'Zombie', maxHp: 22, currentHp: 10, type: 'npc', monsterType: 'Undead' },
    { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player' },
    { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
    { name: 'Wizard', maxHp: 25, currentHp: 15, type: 'player' },
    { name: 'Paladin', maxHp: 50, currentHp: 25, type: 'player' },
    { name: 'Ranger', maxHp: 40, currentHp: 20, type: 'npc' },
    { name: 'Druid', maxHp: 35, currentHp: 10, type: 'npc' },
  ]);

  it.each([
    {
      label: '5e caster: the shared exclusion filters undead/constructs from the eligible pool',
      rules: '5e',
      expected: ['Fighter', 'Rogue', 'Barbarian', 'Wizard', 'Paladin', 'Ranger', 'Druid'],
    },
    {
      label: '2024 caster: undead/construct targets are RAW-legal — no type filter (2024 rows carry no clause)',
      rules: '2024',
      expected: ['Fighter', 'Zombie', 'Rogue', 'Barbarian', 'Wizard', 'Paladin', 'Ranger', 'Druid'],
    },
  ])('$label', async ({ rules, expected }) => {
    getCombatContext.mockResolvedValue(exclusionBoard);

    const result = await handle(makeAction(), makePlayerStats({ rules }), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.creatureTargets).toEqual(expected);
  });

  // ── empty combat: own-composition emptyMessage ────────────────

  it('returns popup error with its own emptyMessage when no creatures in combat', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary([]));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    // Full-string own-composition pin: `${spellName}: ${emptyMessage}` config.
    expect(result.payload.description).toBe('Mass Healing Word: No creatures in combat.');
    expect(rollExpression).not.toHaveBeenCalled();
  });
});