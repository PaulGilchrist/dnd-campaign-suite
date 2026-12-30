// bug-mass-heal-picker-includes-away-heroes — picker-lane regression pin.
//
// The mass-heal target lanes (Mass Cure Wounds / Mass Healing Word / Prayer of
// Healing — all thin wrappers over massHealUtils.createMassHealHandler) built
// their candidate list with ONLY a name + undead/construct filter, so a hero
// marked `away:true` (Split Party — removed from the encounter) still appeared
// as a heal candidate, was selectable, and was actually healed. That violates
// the canonical split-party law the target collector getCsAndTargets carries
// ("Split-party law: away PCs hold no slot and are not valid targets") and
// every other target lane enforces (TargetSelect, EffectAdder,
// AreaEffectTargetModalBase, metamagic) via isCreaturePresent.
//
// This lane pins the picker OPENER (handle()): the away hero must NOT appear in
// the modal candidate list (creatureTargets) nor in the auto-confirm handoff,
// while present heroes (and NPCs — the flag is player-only) are unaffected. It
// mirrors the away-exclusion pins in EffectAdder.creatures.test.jsx /
// MonsterCardModal.target-arm.test.jsx. The sibling spellCast-trigger lane's
// gate is pinned in massHealSpellFactory.away-exclusion.test.js.
//
// Harness conventions mirrored from massCureWoundsHandler.test.js (the opener
// lane this factory drives) and massHealUtils.sign-stamp.test.js (factory
// behaviour exercised through the concrete massCureWoundsHandler instance).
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

import { handle } from './massCureWoundsHandler.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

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
    name: 'Mass Cure Wounds',
    spell: {
      name: 'Mass Cure Wounds',
      level: 5,
      heal_at_slot_level: { '5': '3d8 + MOD' },
      ...spellOverrides,
    },
    automation: { type: 'mass_cure_wounds', ...automationOverrides },
    ...rest,
  };
}

function makeCombatSummary(creatures) {
  return {
    players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
    creatures,
  };
}

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
  vi.clearAllMocks();
  rollExpression.mockReturnValue({ total: 18, rolls: [6, 7, 5], modifier: 0 });
  getRuntimeValue.mockImplementation((_name, prop) => {
    if (prop === 'currentHitPoints') return 20;
    if (prop === 'hitPoints') return 50;
    return null;
  });
  applyHealingToTarget.mockReturnValue({ actualHeal: 18, oldHp: 20, newHp: 38 });
});

// ── Tests ──────────────────────────────────────────────────────

describe('massHealUtils picker lane — split-party presence gate (isCreaturePresent)', () => {
  // Modal path: eligible EXCEEDS maxTargets, so handle() returns the picker
  // modal with creatureTargets. The away hero must be absent from that list
  // while every present hero (player + npc — the away flag is player-only) is
  // kept. This is the exact face the live repro showed: the away FeyRanger was
  // listed as a selectable checkbox.
  it('modal candidates exclude the AWAY player and keep every present hero (player + npc)', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
      { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player', away: true }, // ← away hero
      { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
      { name: 'Wizard', maxHp: 25, currentHp: 15, type: 'player' },
    ]));
    // maxTargets 1 forces the modal path (3 eligible > 1).
    const result = await handle(makeAction({ automation: { maxTargets: 1 } }), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('massCureWoundsTarget');
    // The away hero holds no slot and is not a valid target — never a candidate.
    expect(result.payload.creatureTargets).not.toContain('Rogue');
    // Present heroes (player + npc) are unaffected.
    expect(result.payload.creatureTargets).toEqual(['Fighter', 'Barbarian', 'Wizard']);
  });

  // Auto-confirm path: eligible WITHIN maxTargets, so handle() hands every
  // eligible name straight to confirmFn (no picker). The away hero must not be
  // in that handoff and must not be healed / logged.
  it('auto-confirm handoff excludes the AWAY player — never healed, never logged', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
      { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player', away: true }, // ← away hero
    ]));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // 1 eligible ≤ default max 6 → popup heal_multi (auto-confirm), not a modal.
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('heal_multi');
    expect(result.payload.results.map(r => r.targetName)).toEqual(['Fighter']);
    // The away hero received no heal write and no hp_change row.
    expect(applyHealingToTarget).not.toHaveBeenCalledWith(expect.anything(), 'Rogue', expect.anything(), campaignName);
    const healedNames = addEntry.mock.calls.filter(c => c[1].type === 'hp_change').map(c => c[1].targetName);
    expect(healedNames).not.toContain('Rogue');
    expect(healedNames).toContain('Fighter');
  });

  // An away-only board leaves ZERO valid targets — the honest empty-message
  // popup, not a fabricated candidate list.
  it('an away-only board yields the empty-targets popup (no valid candidates)', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player', away: true },
      { name: 'Druid', maxHp: 35, currentHp: 10, type: 'player', away: true },
    ]));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Mass Cure Wounds: No creatures in combat.');
    expect(applyHealingToTarget).not.toHaveBeenCalled();
  });

  // Control: a present player (away:false) and an away:false npc are BOTH kept —
  // the gate excludes only away===true player rows, never a healthy present face.
  it('control: away:false player and npc rows are kept (the gate is player+away-specific)', async () => {
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player', away: false },
      { name: 'Goblin', maxHp: 7, currentHp: 7, type: 'npc' },
    ]));
    const result = await handle(makeAction({ automation: { maxTargets: 1 } }), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.creatureTargets).toEqual(['Fighter', 'Goblin']);
  });
});