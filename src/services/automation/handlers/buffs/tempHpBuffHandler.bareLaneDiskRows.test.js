// @maintained-by-ai 2026-12-15 — PP5 Data-Authority migration wiring pin. The TWO
// bare-lane 5e temp_hp_buff disk rows (Dark One's Blessing + Inspiring Leader) must
// resolve END-TO-END through the house expression vocabulary — DISK row → REAL
// evaluateAutoExpression (buildDiceTokenPairs) → tempHpBuffHandler bare lane →
// setTempHp grant — instead of dead-ending at the "Could not calculate" guard.
// Pre-migration the rows carried the unknown `cha_modifier` (underscore) token;
// migrated 2026-12-15 to the house vocabulary ("CHA modifier" / "warlock level" /
// "level"). Sibling lanes own the fixed routes (bolsteringTreats,
// mantleOfInspiration, multiTargetAlly, vitalityOfTheTree) and the bare lane's
// MOCKED contract (tempHpBuffHandler.handle.test.js); this pin is the REAL-resolver
// counterpart and reads the DISK rows directly (disk-import precedent:
// automation/index.psychicTeleportation.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// Real expression engine — NOT the mocked stub the sibling contract lane uses: the
// whole point of this pin is that the DISK expression strings resolve through
// buildDiceTokenPairs/evaluateAutoExpression.
vi.mock('../../../combat/automation/automationService.js', async () => {
  const real = await import('../../../combat/automation/automationExpressions.js');
  return { evaluateAutoExpression: real.evaluateAutoExpression };
});

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

import { handle } from './tempHpBuffHandler.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as tempHpService from './tempHpService.js';
import classes5e from '../../../../../public/data/classes.json';
import feats5e from '../../../../../public/data/feats.json';

// Disk-row census: the finder must locate EXACTLY ONE 5e row per feature (the
// 2024 counterparts live in public/data/2024/** with their own shapes — the
// 2024 DOB row is type 'dark_ones_blessing' + tempHpExpression, routed by other
// lanes; it is NOT a bare-lane row).
function findRows(tree, predicate) {
  const found = [];
  (function walk(value) {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (value && typeof value === 'object') {
      if (predicate(value)) found.push(value);
      Object.values(value).forEach(walk);
    }
  })(tree);
  return found;
}

const dobRows = findRows(
  classes5e,
  f => f.name === "Dark One's Blessing" && f.automation?.type === 'temp_hp_buff',
);
const ilRows = feats5e.filter(f => f.index === 'inspiring-leader');

// CHA +1 / level 5 fixture — each row's OWN description text does the arithmetic:
// DOB "temporary hit points equal to your Charisma modifier + your warlock level
// (minimum of 1)" → 1 + 5 = 6 (the min-1 floor is non-binding at 6);
// IL "temporary hit points equal to your level + your Charisma modifier" → 5 + 1 = 6.
function makeFiendWarlockStats() {
  return {
    name: 'CharismaWarlock',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 1 }],
    class: { name: 'Warlock', class_levels: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4 }, { level: 5 }] },
  };
}

const CAMPAIGN = 'TestCampaign';

describe('bare-lane disk rows — house-vocabulary migration (PP5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('census: exactly one 5e temp_hp_buff Dark One\'s Blessing row and one Inspiring Leader feat on disk', () => {
    expect(dobRows).toHaveLength(1);
    expect(ilRows).toHaveLength(1);
  });

  it.each([
    ['Dark One\'s Blessing', dobRows[0], 'CHA modifier + warlock level', 6],
    ['Inspiring Leader', ilRows[0], 'level + CHA modifier', 6],
  ])(
    '%s: disk buffExpression is the migrated house vocabulary and resolves to %i (row description arithmetic)',
    (_label, row, expectedExpression, expectedAmount) => {
      expect(row.automation.buffExpression).toBe(expectedExpression);
      expect(evaluateAutoExpression(row.automation.buffExpression, makeFiendWarlockStats())).toBe(expectedAmount);
    },
  );

  it.each([
    ['Dark One\'s Blessing', dobRows[0], 6],
    ['Inspiring Leader', ilRows[0], 6],
  ])(
    '%s: the bare lane GRANTS the buff (setTempHp) instead of the "Could not calculate" guard',
    async (_label, row, expectedAmount) => {
      const result = await handle(row, makeFiendWarlockStats(), CAMPAIGN);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(`Gained ${expectedAmount} temporary hit points from ${row.name}.`);
      expect(result.payload.description).not.toContain('Could not calculate');
      expect(tempHpService.setTempHp).toHaveBeenCalledWith('CharismaWarlock', expectedAmount, CAMPAIGN);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    },
  );
});
