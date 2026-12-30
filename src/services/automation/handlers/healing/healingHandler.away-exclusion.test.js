// bug-heal-candidate-builders-include-away-heroes — monk touch-heal picker-lane regression pin.
//
// healingHandler.collectTouchTargets built the Hand of Healing (CLA-163
// picker branch) candidate list with ONLY a self-short-circuit +
// isWithinRange filter, so a hero marked `away:true` (Split Party — removed
// from the encounter) still appeared as a touch-heal candidate in the picker,
// was selectable, and was actually healed. That violates the canonical
// split-party law the target collector getCsAndTargets carries ("Split-party
// law: away PCs hold no slot and are not valid targets") and every other
// target lane enforces (TargetSelect, EffectAdder, AreaEffectTargetModalBase,
// metamagic) via isCreaturePresent.
//
// This lane pins the PICKER: the away hero must never appear in
// creatureTargets and is never range-consulted — the gate runs BEFORE the
// self-short-circuit AND the fail-open 5 ft isWithinRange seam (owner law:
// maps are optional, so range can never be what excludes an unplaced away
// token; the self-short-circuit is a RANGE exemption, not a presence
// exemption). Present heroes (and NPCs — the flag is player-only) are
// unaffected. It mirrors the landed away-exclusion pins
// massHealUtils.away-exclusion.test.js (picker-lane twin) and
// massHealSpellFactory.away-exclusion.test.js (trigger-lane twin), commit
// 1c2006bc6.
//
// Harness conventions mirrored from healingHandler.touchTargetLiveHp.test.js
// (the picker lane this pin shares): the handler is exercised through handle()
// with the monk heal action, resolveTarget null (no armed target) and the
// combat context mocked. The picker ROW shape / bucket-first HP display
// belongs to that lane + cla159 — do NOT duplicate those here.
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

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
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
import * as classFeatures from '../../../character/classFeatures.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as automationService from '../../../combat/automation/automationService.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

const monkStats = {
  name: 'Disciplined_Monk',
  rules: '2024',
  level: 20,
  proficiency: 6,
  currentHitPoints: 183,
  maxHitPoints: 183,
  abilities: [{ name: 'Wisdom', bonus: 7 }],
  specialActions: [],
};

const hohAction = {
  name: 'Hand of Healing',
  automation: {
    type: 'healing',
    healExpression: 'martial_arts_die + WIS modifier',
    action: 'bonus_action',
    resourceCost: 'focus_point',
  },
};

// Full-HP self row: the away-only-board leg's honest self-heal refusal face.
const monkCsRow = { name: 'Disciplined_Monk', type: 'player', currentHp: 183, maxHp: 183 };

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
  vi.clearAllMocks();
  classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12 });
  automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
  automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
  automationService.hasRerollHealingOnes.mockReturnValue(false);
  rangeCheck.isWithinRange.mockImplementation(async () => true);
  applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 100, newHp: 105, maxHp: 143 });
  targetResolver.resolveTarget.mockResolvedValue(null);
  getRuntimeValue.mockReturnValue(null);
});

// ── Tests ──────────────────────────────────────────────────────

describe('HoH touch picker — split-party presence gate (isCreaturePresent)', () => {
  // The away hero must never appear in the picker's creatureTargets, and the
  // gate runs BEFORE the fail-open range seam (the away hero is never
  // range-consulted). Present players and NPCs are unaffected. This is the
  // exact face the pre-fix lane shipped: the away hero was a selectable
  // picker row.
  it('picker candidates exclude the AWAY player and keep every present hero (player + npc)', async () => {
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        monkCsRow,
        { name: 'Fighting_Rogue', type: 'player', currentHp: 100, maxHp: 100 },
        { name: 'Away_Rogue', type: 'player', currentHp: 40, maxHp: 60, away: true }, // ← away hero
        { name: 'Bandit 2', type: 'monster', currentHp: 9, maxHp: 11 },
      ],
    });

    const result = await handle(hohAction, monkStats, campaignName, null, []);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('handOfHealing');
    expect(result.payload.pending).toBe(true);
    // The away hero holds no slot and is not a valid target — never a candidate.
    expect(result.payload.creatureTargets.map(t => t.name)).not.toContain('Away_Rogue');
    // Present heroes (player + npc) are unaffected, in board order (self
    // short-circuits its own range probe).
    expect(result.payload.creatureTargets.map(t => t.name))
      .toEqual(['Disciplined_Monk', 'Fighting_Rogue', 'Bandit 2']);
    // The presence gate PRECEDES the range seam: the away hero is never
    // range-consulted (a fail-open range check could never exclude it
    // anyway).
    expect(rangeCheck.isWithinRange.mock.calls).toEqual([
      ['Disciplined_Monk', 'Fighting_Rogue', 5],
      ['Disciplined_Monk', 'Bandit 2', 5],
    ]);
  });

  // An away-only board leaves the picker with ONLY self — the away hero never
  // gets a slot, so the picker branch (which needs >1 candidate) never opens
  // and the self-heal leg runs instead. The full-HP self row refuses
  // honestly: zero heal writes, zero log rows, zero Focus spent.
  it('an away-only board never opens the picker — the self-heal leg runs and honestly refuses (zero writes)', async () => {
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        monkCsRow,
        { name: 'Away_Rogue', type: 'player', currentHp: 40, maxHp: 60, away: true },
      ],
    });

    const result = await handle(hohAction, monkStats, campaignName, null, []);

    // The picker modal (pending handOfHealing) never mounts — the board had
    // ≤1 valid candidate, so the away hero held no slot.
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Disciplined_Monk is already at full HP. No focus spent.');
    // Zero heal writes, zero log rows.
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // The away hero was never range-consulted (gate-before-range); self
    // short-circuits the range gate (picker self-entry needs no token).
    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
  });

  // Control: a present player (away:false) and an npc row are BOTH kept —
  // the gate excludes only away===true player rows, never a healthy present
  // face.
  it('control: away:false player and npc rows are kept (the gate is player+away-specific)', async () => {
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        monkCsRow,
        { name: 'Fighting_Rogue', type: 'player', currentHp: 100, maxHp: 100, away: false },
        { name: 'Bandit 2', type: 'monster', currentHp: 9, maxHp: 11 },
      ],
    });

    const result = await handle(hohAction, monkStats, campaignName, null, []);

    expect(result.type).toBe('modal');
    expect(result.payload.creatureTargets.map(t => t.name))
      .toEqual(['Disciplined_Monk', 'Fighting_Rogue', 'Bandit 2']);
  });
});