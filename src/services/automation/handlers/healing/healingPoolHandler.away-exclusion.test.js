// bug-heal-candidate-builders-include-away-heroes — healing_pool scan-lane regression pin.
//
// healingPoolHandler.handle built the healing_pool candidate list (Warrior of
// the Gods / Preserve Life / Recover Vitality faces) with ONLY an
// isWithinRange filter, so a hero marked `away:true` (Split Party — removed
// from the encounter) still appeared as a heal candidate in the healingPool
// modal's chooser, was selectable, and was actually healed. That violates the
// canonical split-party law the target collector getCsAndTargets carries
// ("Split-party law: away PCs hold no slot and are not valid targets") and
// every other target lane enforces (TargetSelect, EffectAdder,
// AreaEffectTargetModalBase, metamagic) via isCreaturePresent.
//
// This lane pins the SCAN: the away hero must never appear in creatureTargets
// and is never range-consulted — the gate runs BEFORE the fail-open
// isWithinRange seam (owner law: maps are optional, so range can never be
// what excludes an unplaced away token). Present heroes (and NPCs — the flag
// is player-only) are unaffected. It mirrors the landed away-exclusion pins
// massHealUtils.away-exclusion.test.js (picker-lane twin) and
// massHealSpellFactory.away-exclusion.test.js (trigger-lane twin), commit
// 1c2006bc6.
//
// Harness conventions mirrored from healingPoolHandler.test.js: bare vi.fn
// factories with ALL defaults re-installed in beforeEach after resetAllMocks;
// rangeValidation.js stays REAL (rangeToFeet) with its isDistanceInRange
// import kept live as a pure delegate.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

// Combat context + range check mocked so the scan seam is deterministic
// (mirrors healingPoolHandler.test.js).
vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// rangeValidation.js stays REAL (rangeToFeet) but imports isDistanceInRange
// from this module — keep that export live as a pure delegate.
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
  isWithinRangeOf: vi.fn(),
  isDistanceInRange: (dist, rangeFt) => dist != null && dist <= rangeFt,
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './healingPoolHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

// Warrior of the Gods shape (mirrors healingPoolHandler.test.js).
function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...top } = overrides;
  return {
    name: 'Warrior of the Gods',
    ...top,
    automation: {
      type: 'healing_pool',
      poolExpression: '4d12',
      ...automationOverrides,
    },
  };
}

const warriorStats = { name: 'Warrior of the Gods', level: 5 };

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
  vi.resetAllMocks();
  // Bucket-first HP resolves to the ROW fallback (null bucket ⇒ row values —
  // liveTargetHp.test.js owns the precedence semantics; this pin only needs
  // the deterministic 4-key target shape).
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
  damageUtils.getCombatContext.mockResolvedValue(null);
  rangeCheck.isWithinRange.mockResolvedValue(true);
});

// ── Tests ──────────────────────────────────────────────────────

describe('healingPoolHandler scan lane — split-party presence gate (isCreaturePresent)', () => {
  // The away hero must never appear in the chooser's creatureTargets, and
  // the gate runs BEFORE the fail-open range seam (the away hero is never
  // range-consulted). Present players and NPCs are unaffected. This is the
  // exact face the pre-fix lane shipped: the away hero was a selectable
  // chooser row in the healingPool modal.
  it('scan excludes the AWAY player and keeps every present hero (player + npc)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({
          creatures: [
              { name: 'Fighter', type: 'player', currentHp: 20, maxHp: 45 },
              { name: 'Rogue', type: 'player', currentHp: 10, maxHp: 30, away: true }, // ← away hero
              { name: 'Barbarian', type: 'humanoid', currentHp: 30, maxHp: 60 },
          ],
      });

      const result = await handle(makeAction(), warriorStats, campaignName, mapName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('healingPool');
      // The away hero holds no slot and is not a valid target — never a candidate.
      expect(result.payload.creatureTargets.some(t => t.name === 'Rogue')).toBe(false);
      // Present heroes (player + npc) are unaffected, in board order.
      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Fighter', 'Barbarian']);
      // The presence gate PRECEDES the range seam: the away hero is never
      // range-consulted (a fail-open range check could never exclude it
      // anyway) — surviving probes run in board order at the 60 ft default.
      expect(rangeCheck.isWithinRange.mock.calls).toEqual([
          ['Warrior of the Gods', 'Fighter', 60],
          ['Warrior of the Gods', 'Barbarian', 60],
      ]);
  });

  // An away-only board leaves ZERO chooser candidates — the honest null
  // creatureTargets face (the modal opens with no candidates), zero range
  // probes.
  it('an away-only board yields null creatureTargets (no valid candidates, zero range probes)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({
          creatures: [
              { name: 'Rogue', type: 'player', currentHp: 10, maxHp: 30, away: true },
              { name: 'Druid', type: 'player', currentHp: 10, maxHp: 35, away: true },
          ],
      });

      const result = await handle(makeAction(), warriorStats, campaignName, mapName);

      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets).toBe(null);
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
  });

  // Control: a present player (away:false) and an npc row are BOTH kept —
  // the gate excludes only away===true player rows, never a healthy present
  // face.
  it('control: away:false player and npc rows are kept (the gate is player+away-specific)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({
          creatures: [
              { name: 'Fighter', type: 'player', currentHp: 20, maxHp: 45, away: false },
              { name: 'Goblin', type: 'humanoid', currentHp: 7, maxHp: 7 },
          ],
      });

      const result = await handle(makeAction(), warriorStats, campaignName, mapName);

      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Fighter', 'Goblin']);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(2);
  });
});