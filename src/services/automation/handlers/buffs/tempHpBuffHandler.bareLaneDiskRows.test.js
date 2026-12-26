// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — REAL-resolver disk-row pin for the ONLY remaining
// bare-lane 5e temp_hp_buff disk row: Dark One's Blessing (public/data/classes.json).
// The row's OWN automation bytes must resolve END-TO-END through the house expression
// vocabulary (migrated 2026-12-15 off the unknown `cha_modifier` token, PP5) — DISK
// row → REAL evaluateAutoExpression (buildDiceTokenPairs) → tempHpBuffHandler bare
// lane (tempHpBuffHandler.js:76-107) → setTempHp grant — instead of dead-ending at
// the "Could not calculate" guard. Sibling coverage (never re-driven here): the bare
// lane's MOCKED contract (tempHpBuffHandler.handle.test.js); Inspiring Leader — the
// second bare-lane row until owner ruling 2026-12-19 Q5 authored `multiTargetAlly:
// true` into its feats.json automation — now rides the multi-target lane
// (tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js); the fixed lanes
// (bolsteringTreats, mantleOfInspiration, vitalityOfTheTree); and the DOB kill-
// trigger CONSUMER seam (darkOnesBlessingService via applyDamage — a different code
// path) in applyDamage.darkOnesBlessing.test.js.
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
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as tempHpService from './tempHpService.js';
import classes5e from '../../../../../public/data/classes.json';

// Disk-row census: the finder must locate EXACTLY ONE 5e DOB row (the 2024
// counterparts live in public/data/2024/** with their own shapes — the 2024 DOB
// row is type 'dark_ones_blessing' + tempHpExpression, routed by other lanes; it
// is NOT a bare-lane row).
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

describe("bare-lane disk rows — Dark One's Blessing (the ONLY remaining bare-lane 5e disk row)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Disk-row SHAPE pins. buffExpression: the PP5 house-vocabulary migration (the
  // pre-migration row carried the unknown `cha_modifier` token). casting_time:
  // S264 FACE 3 (2026-12-23, book-verify-first Class B) — the 2014 PHB (The Fiend)
  // states NO action cost for DOB, but the row formerly carried casting_time
  // "1 bonus action", a book-contradicted value featureCategorizationUtils
  // consumed as a value-reading (charged a bonus-action slot). "passive" is the
  // app's no-cost dialect (the subclass's siblings Fiendish Resilience + Hurl
  // Through Hell declare the same): the categorizer has no 'passive' entry, so the
  // row falls through to the specialActions default and classifyBucket maps
  // 'passive' → FREE (never charges).
  it('is the migrated book face — exactly one bare-lane row, house-vocabulary buffExpression, casting_time "passive" (never a charged economy token)', () => {
    expect(dobRows).toHaveLength(1);
    expect(dobRows[0].automation.buffExpression).toBe('CHA modifier + warlock level');
    expect(dobRows[0].automation.casting_time).toBe('passive');
  });

  // The end-to-end grant: the row's OWN automation rides handle() through the REAL
  // engine (the mock above wires automationService → automationExpressions). A
  // vocabulary regression (e.g. the pre-migration `cha_modifier`) fails the
  // evaluate inside the handler → "Could not calculate" popup + zero setTempHp
  // calls — reddening both assertions below.
  it('the bare lane GRANTS the buff (setTempHp) with the success popup — never the "Could not calculate" guard', async () => {
    const result = await handle(dobRows[0], makeFiendWarlockStats(), CAMPAIGN);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe("Gained 6 temporary hit points from Dark One's Blessing.");
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('CharismaWarlock', 6, CAMPAIGN);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});
