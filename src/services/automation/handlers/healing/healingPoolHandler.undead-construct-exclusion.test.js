// bug-healing-pool-undead-construct-gate-book-check — healing_pool scan-lane
// undead/construct exclusion pin.
//
// The 5e Paladin Lay on Hands row (public/data/classes.json "Lay on Hands")
// carries the verbatim SRD clause "This feature has no effect on undead and
// constructs." — but healingPoolHandler.handle built its candidate list with
// ONLY the split-party presence gate, so a 5e caster's pool could list (and
// heal) undead/construct rows the book excludes. The fix folds the ONE shared
// rules-aware gate (undeadConstructExclusion.js — the same mechanism the
// mass-heal family carries) into the SAME pre-filter:
//   !(is5eUndeadConstructContext(playerStats) && isUndeadOrConstruct(c))
// — presence-first, gate BEFORE the fail-open range seam (an excluded row is
// never range-consulted; a fail-open range check could never exclude it
// anyway).
//
// Edition truth this pin encodes (book-verified 2026-12-30, SRD mirrors):
// - 5e (and UNSET rules → 5e default, the rulesFactory `rules || '5e'` idiom):
//   the clause EXISTS → undead/construct rows are excluded.
// - 2024 (SRD 5.2.1 / PHB 2024 — the revision REMOVED the clause from Lay On
//   Hands; the 2024 rows carry no clause): NOT excluded — blocking a 2024
//   caster would be stricter than 2024 RAW (the Q13 item (4) ruling shape).
//
// Harness conventions mirrored from healingPoolHandler.away-exclusion.test.js:
// bare vi.fn factories with ALL defaults re-installed in beforeEach after
// resetAllMocks; rangeValidation.js stays REAL (rangeToFeet) with its
// isDistanceInRange import kept live as a pure delegate. undeadConstructExclusion.js
// and creaturePresence.js stay REAL — the gate under test is never mocked.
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
// (mirrors healingPoolHandler.away-exclusion.test.js).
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

// 5e Lay on Hands shape (public/data/classes.json — poolExpression 5 * paladin level,
// no range key → the scan's 60 ft lenient default).
function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...top } = overrides;
  return {
    name: 'Lay on Hands',
    ...top,
    automation: {
      type: 'healing_pool',
      poolExpression: '5 * paladin level',
      ...automationOverrides,
    },
  };
}

// Caster shapes: explicit 5e, UNSET (→ 5e default), and 2024 (clause removed).
const layOnHands5e = { name: 'Aric', level: 5, rules: '5e' };
const layOnHandsUnset = { name: 'Bare', level: 5 };
const layOnHands2024 = { name: 'Elder', level: 20, rules: '2024' };

// Board mixing both exclusion faces (capitalized + lowercased monsterType —
// monsters.json ships both faces; the resolver case-folds consumer-side) plus
// controls: a player row (no monsterType — never matches) and a humanoid NPC.
function mixedBoard() {
  return {
    creatures: [
      { name: 'Fighter', type: 'player', currentHp: 20, maxHp: 45 },
      { name: 'Skeleton', type: 'monster', monsterType: 'Undead', currentHp: 13, maxHp: 13 },
      { name: 'Animated Armor', type: 'monster', monsterType: 'construct', currentHp: 33, maxHp: 33 },
      { name: 'Goblin', type: 'humanoid', currentHp: 7, maxHp: 7 },
    ],
  };
}

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
  vi.resetAllMocks();
  // Bucket-first HP resolves to the ROW fallback (null bucket ⇒ row values —
  // liveTargetHp.test.js owns the precedence semantics; this pin only needs
  // the deterministic target shape).
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
  damageUtils.getCombatContext.mockResolvedValue(null);
  rangeCheck.isWithinRange.mockResolvedValue(true);
});

// ── Tests ──────────────────────────────────────────────────────

describe('healingPoolHandler scan lane — undead/construct exclusion (5e Lay on Hands clause)', () => {
  // The 5e-context caster: undead/construct rows are not candidates at all —
  // never in creatureTargets, never range-consulted (the gate PRECEDES the
  // fail-open range seam). Present rows (player + humanoid NPC) are kept in
  // board order. This is the exact face the pre-fix lane shipped: the 5e
  // Lay on Hands chooser listed undead/construct rows the SRD excludes.
  it('5e caster: Undead + construct rows excluded and never range-consulted; present rows kept in board order', async () => {
      damageUtils.getCombatContext.mockResolvedValue(mixedBoard());

      const result = await handle(makeAction(), layOnHands5e, campaignName, mapName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('healingPool');
      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Fighter', 'Goblin']);
      expect(rangeCheck.isWithinRange.mock.calls).toEqual([
          ['Aric', 'Fighter', 60],
          ['Aric', 'Goblin', 60],
      ]);
  });

  // UNSET rules honors the 5e default (rulesFactory `rules || '5e'` — the
  // is5eUndeadConstructContext idiom): same exclusion, exact call census.
  it('unset rules honors the 5e default — same exclusion, same zero range probes', async () => {
      damageUtils.getCombatContext.mockResolvedValue(mixedBoard());

      const result = await handle(makeAction(), layOnHandsUnset, campaignName, mapName);

      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Fighter', 'Goblin']);
      expect(rangeCheck.isWithinRange.mock.calls).toEqual([
          ['Bare', 'Fighter', 60],
          ['Bare', 'Goblin', 60],
      ]);
  });

  // Control: a 2024 caster is NOT blocked — the 2024 revision removed the
  // clause (SRD 5.2.1 / PHB 2024; the 2024 rows carry none), so undead/
  // construct rows are RAW-legal targets. Blocking them would be STRICTER
  // than 2024 RAW (the Q13 item (4) ruling shape).
  it('2024 caster: undead/construct rows are KEPT (the 2024 revision removed the clause)', async () => {
      damageUtils.getCombatContext.mockResolvedValue(mixedBoard());

      const result = await handle(makeAction(), layOnHands2024, campaignName, mapName);

      expect(result.payload.creatureTargets.map(t => t.name)).toEqual([
          'Fighter', 'Skeleton', 'Animated Armor', 'Goblin',
      ]);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(4);
  });

  // A 5e caster on an undead-only board leaves ZERO chooser candidates — the
  // honest null creatureTargets face (the modal opens with no candidates),
  // zero range probes. The lowercased 'undead' face is excluded too (the
  // resolver case-folds consumer-side).
  it('5e caster on an undead-only board: creatureTargets stays null, zero range probes', async () => {
      damageUtils.getCombatContext.mockResolvedValue({
          creatures: [
              { name: 'Skeleton', type: 'monster', monsterType: 'Undead', currentHp: 13, maxHp: 13 },
              { name: 'Ghost', type: 'monster', monsterType: 'undead', currentHp: 45, maxHp: 45 },
          ],
      });

      const result = await handle(makeAction(), layOnHands5e, campaignName, mapName);

      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets).toBe(null);
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
  });
});