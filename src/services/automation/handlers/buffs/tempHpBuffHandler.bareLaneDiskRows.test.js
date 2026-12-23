// @maintained-by-ai 2026-12-19 — PP5 Data-Authority migration wiring pin (IL leg
// flipped for owner ruling 2026-12-19 Q5, D=Y, cold-disk). Dark One's Blessing is
// the ONLY remaining bare-lane 5e temp_hp_buff disk row and must resolve
// END-TO-END through the house expression vocabulary — DISK row → REAL
// evaluateAutoExpression (buildDiceTokenPairs) → tempHpBuffHandler bare lane →
// setTempHp grant — instead of dead-ending at the "Could not calculate" guard.
// Pre-migration the row carried the unknown `cha_modifier` (underscore) token;
// migrated 2026-12-15 to the house vocabulary ("CHA modifier" / "warlock level" /
// "level"). Inspiring Leader was the second bare-lane row until Q5 authored
// `multiTargetAlly: true` into its feats.json automation — it now dispatches to
// the multi-target lane (tempHpBuffHandler.js:43), whose disk-row coverage lives
// in tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js (census + the
// row's as-is automation through the REAL engine). Sibling lanes own the fixed
// routes (bolsteringTreats, mantleOfInspiration, multiTargetAlly,
// vitalityOfTheTree) and the bare lane's MOCKED contract
// (tempHpBuffHandler.handle.test.js); this pin is the REAL-resolver counterpart
// and reads the DISK row directly (disk-import precedent:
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

// Disk-row census: the finder must locate EXACTLY ONE 5e DOB row (the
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

// CHA +1 / level 5 fixture — the row's OWN description text does the arithmetic:
// DOB "temporary hit points equal to your Charisma modifier + your warlock level
// (minimum of 1)" → 1 + 5 = 6 (the min-1 floor is non-binding at 6).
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

  it('census: exactly one 5e temp_hp_buff Dark One\'s Blessing row on disk — the bare lane\'s only remaining disk row (Inspiring Leader moved to the multiTargetAlly lane per owner ruling 2026-12-19 Q5)', () => {
    expect(dobRows).toHaveLength(1);
  });

  it.each([
    ['Dark One\'s Blessing', dobRows[0], 'CHA modifier + warlock level', 6],
  ])(
    '%s: disk buffExpression is the migrated house vocabulary and resolves to %i (row description arithmetic)',
    (_label, row, expectedExpression, expectedAmount) => {
      expect(row.automation.buffExpression).toBe(expectedExpression);
      expect(evaluateAutoExpression(row.automation.buffExpression, makeFiendWarlockStats())).toBe(expectedAmount);
    },
  );

  it.each([
    ['Dark One\'s Blessing', dobRows[0], 6],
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

// S264 FACE 3 (2026-12-23 — book-verify-first Class B, #1313 follow-on): the 2014
// Dark One's Blessing text states NO action cost — "Starting at 1st level, when you
// reduce a hostile creature to 0 hit points, you gain temporary hit points equal to
// your Charisma modifier + your warlock level (minimum of 1)." (2014 PHB, The Fiend;
// SRD 5.1 mirrors: dnd-wiki.org/wiki/SRD5:The_Fiend · app.roll20.net Compendium ·
// farreachco.com/dnd/5e/srd). The disk row formerly carried casting_time
// "1 bonus action" — a book-contradicted value the categorizer CONSUMED as a
// value-reading: featureCategorizationUtils.js CASTING_TIME_CATEGORY (:20) routed it
// to bonusActions (the fix#221 carrier-#2 path in darkOnesBlessingService.js) and
// classifyBucket's CASTING_BUCKET charged it as a bonus-action slot. Migrated to
// "passive" — the app's no-cost dialect (the same subclass's siblings Fiendish
// Resilience + Hurl Through Hell both declare "passive"): the categorizer has no
// 'passive' entry, so the row falls through to the specialActions default (:74) —
// the PRIMARY carrier read (#1188 producer census — the 2024 row's documented
// shape) — and classifyBucket maps 'passive' → FREE (never charges). Kill-trigger
// lane is carrier-invariant (specialActions PRIMARY + bonusActions legacy fallback
// both resolve the row); the temp.js:78 `|| '1 bonus action'` builder tail (filed
// #1313 follow-on) no longer fires on this row — 'passive' rides verbatim.
describe('S264 FACE 3 — DOB casting_time book-faithful face (2014 PHB: no action cost)', () => {
  it('the 5e DOB disk row declares casting_time "passive" — never a charged economy token', () => {
    expect(dobRows[0].automation.casting_time).toBe('passive');
  });
});
