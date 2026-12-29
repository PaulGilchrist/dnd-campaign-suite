// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:22:23
//
// ── HoH pre-spend-at-full-HP improve — REFUSE PRE-SPEND (owner decision) ──
// SUBJECT: performMonkHeal's confirm-time capacity + Focus gates in
// healingHandler.js (picker confirmHeal closure, armed/self lanes), plus the
// moved spend seam: the COMMIT lane is now the SOLE Focus writer for standalone
// Hand of Healing (useCharActionsAutomation only gates pool exhaustion on the
// row click). Mirrors the Healing-Light noHealCapacity gate (d595cff2c) with
// bucket-first live HP via resolveLiveTargetHp (7dca2c6d3 chooser law applied
// to the commit itself).
//
// Locked faces:
//   - render→commit race: picker built against the damaged bucket-less row,
//     ANOTHER writer heals the target to max before the confirm click → still
//     refused — full-HP confirm = refusal note payload, ZERO roll / heal / FP
//     write / log row / SSE heal; the bucket is re-read at CONFIRM time so the
//     stale damaged row cannot stale-enable the spend
//   - inverse stale face: damaged bucket under a full cs row → NOT refused
//     (bucket-first, no false refusals) — the commit proceeds through the choke
//   - damaged leg unchanged: spend (storedFP − 1), choke heal, honest
//     ability_use row, modal payload
//   - pool drained while the picker dwelt open → zero-spend refusal
//   - out-of-combat self lanes (cs null): full → popup refusal; damaged →
//     CLA-092 applyHealingDirectly fallback intact
//   - 5e wording face: the refusal reports the ki pool (dual-ruleset label
//     branch)
//   - monk Focus ladder validate-first (gated#14, #11 loud-gate twin): 2024
//     authored face honored (explicit 0 SILENT — `== null` not `||`, with the
//     laundering target FUNDED so the face discriminates), 2024 absent/corrupt
//     face loud (console.error) + zero-spend refusal, 5e rule-true absence
//     silent (the ki ladder rung still honored)
//   - commit-gate finiteness guard (fixpass⚠#480 NaN-spend family): a corrupt
//     focus face — stored bucket NaN (:411) or corrupt-TRUTHY class face
//     (:429) — → LOUD defect-naming refusal, ZERO writes, no NaN spend
//
// Lane map: the monster-row-at-max / no-cache-adopted gate faces are pinned in
// healingHandler.handOfHealing.live-cs-hp-echo.test.js ("no cache adopted") —
// do NOT duplicate. Picker row DISPLAY bucket-first → touchTargetLiveHp;
// armed target / picker seam / formula / skip-damaged-self → cla159; self
// commit census → monk.test.js; application-leg clamp →
// stale-snapshot-apply-leg. The combatData live-cache read is mocked null here
// so the no-cache-adopted precondition is a DECLARED fixture, not implicit
// real-module state (sibling convention).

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

// No adopted live cache by default → the gate keeps its captured-cs bytes
// (explicit precondition; the sibling live-cs-hp-echo lane pins the echo side).
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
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
import * as diceRoller from '../../../dice/diceRoller.js';
import * as classFeatures from '../../../character/classFeatures.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as automationService from '../../../combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

const monkStats = {
  name: 'Disciplined_Monk',
  rules: '2024',
  level: 20,
  proficiency: 6,
  currentHitPoints: 150,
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

const monkCsRow = { name: 'Disciplined_Monk', type: 'player', currentHp: 150, maxHp: 183 };
const rogueCsRow = { name: 'Fighting_Rogue', type: 'player', currentHp: 60, maxHp: 143 };

// Picker fixture: monk + rogue, both in range (isWithinRange mock is always-true),
// no armed target → CLA-163 pending-picker branch.
async function openPicker(cs) {
  targetResolver.resolveTarget.mockResolvedValue(null);
  damageUtils.getCombatContext.mockResolvedValue(cs);
  const result = await handle(hohAction, monkStats, campaignName, null, []);
  expect(result.type).toBe('modal');
  expect(result.payload.pending).toBe(true);
  return result.payload;
}

describe('HoH confirm-time full-HP refusal (REFUSE PRE-SPEND)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12 });
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
    applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 60, newHp: 65, maxHp: 143 });
    healingRoll.applyHealingDirectly.mockReturnValue({ newHp: 160, maxHp: 183, actualHeal: 10 });
    // readable Focus pool; no bucket HP truth by default (cs-row fallback).
    getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 3 : null));
  });

  it('render→commit race: picker built against the damaged bucket-less row, healed to max before the confirm click → still refused with ZERO roll, heal, spend, and log', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });
    // Render-time face: with NO bucket, the picker row displays the damaged cs
    // row (60/143) — the state the picker was built against…
    expect(payload.creatureTargets.find(t => t.name === 'Fighting_Rogue')).toMatchObject({ currentHp: 60, maxHp: 143 });
    // …then ANOTHER writer heals the target to max before the click. The gate
    // re-reads the bucket at CONFIRM time (bucket-first), so the stale damaged
    // row cannot stale-enable the spend.
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'focusPoints') return 3;
      if (name === 'Fighting_Rogue' && key === 'currentHitPoints') return 143;
      if (name === 'Fighting_Rogue' && key === 'hitPoints') return 143;
      return null;
    });

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result).toEqual({ refusal: 'Fighting_Rogue is already at full HP. No focus spent.' });
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
  });

  it('does NOT false-refuse a damaged bucket under a full cs row (bucket-first, inverse face) — the commit proceeds', async () => {
    const fullRow = { name: 'Fighting_Rogue', type: 'player', currentHp: 143, maxHp: 143 };
    const payload = await openPicker({ creatures: [monkCsRow, fullRow] });
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'focusPoints') return 3;
      if (name === 'Fighting_Rogue' && key === 'currentHitPoints') return 100;
      if (name === 'Fighting_Rogue' && key === 'hitPoints') return 143;
      return null;
    });

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result.refusal).toBeUndefined();
    expect(result.targetName).toBe('Fighting_Rogue');
    // The gate opened: the heal actually lands through the CLA-092 choke.
    expect(applyHealing.applyHealingToTarget).toHaveBeenCalled();
  });

  it('pool drained while the picker dwelt open: commit refuses with zero spend, zero heal, zero row', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });
    getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 0 : null));

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result).toEqual({ refusal: 'No Focus Points remaining.' });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('damaged leg unchanged: spends 1 Focus at commit, heals via the choke, logs the ability_use row', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result.refusal).toBeUndefined();
    expect(result.targetName).toBe('Fighting_Rogue');
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 2, campaignName);
    expect(applyHealing.applyHealingToTarget).toHaveBeenCalled();
    expect(healingRoll.logHealingToSSE).toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      description: expect.stringContaining('expended 1 Focus Point to use Hand of Healing on Fighting_Rogue'),
    }));
  });

  it('out-of-combat self at max is refused before any spend; damaged self keeps the CLA-092 direct-write fallback', async () => {
    targetResolver.resolveTarget.mockResolvedValue(null);
    damageUtils.getCombatContext.mockResolvedValue(null);

    const full = await handle(hohAction, { ...monkStats, currentHitPoints: 183 }, campaignName, null, []);
    expect(full.type).toBe('popup');
    expect(full.payload.description).toBe('Disciplined_Monk is already at full HP. No focus spent.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();

    const damaged = await handle(hohAction, monkStats, campaignName, null, []);
    expect(damaged.type).toBe('modal');
    expect(healingRoll.applyHealingDirectly).toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 2, campaignName);
  });

  it('5e wording face: a monster row at max (no bucket) refuses on the row values alone with the ki label (dual-ruleset label branch)', async () => {
    const fullBandit = { name: 'Bandit 1', type: 'monster', currentHp: 11, maxHp: 11 };
    targetResolver.resolveTarget.mockResolvedValue(null);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [monkCsRow, fullBandit] });
    const result = await handle(hohAction, { ...monkStats, rules: '5e' }, campaignName, null, []);
    const confirmed = await result.payload.confirmHeal('Bandit 1');

    expect(confirmed).toEqual({ refusal: 'Bandit 1 is already at full HP. No ki spent.' });
  });

  // ── gated#14 (2026-12-27) — monk Focus ladder validate-first (the #11
  // classRules2024.getFocusPoints loud-gate twin): resolveMonkFocusPoints'
  // class-ladder rung used to read `classLevel?.focus_points || ...` — the
  // direct `||` read SHADOWED the loud gate (absent laundered into the next
  // rung, corrupt/absent silently defaulted through the `|| 0` tail). These
  // faces pin the fixed ladder through the out-of-combat SELF lane (bucket
  // unset → class ladder), the census the bucket-mocked faces above never
  // reach. DATA-SCHEMA-AWARE: 2024 authors focus_points on EVERY Monk row
  // (20/20 — explicit 0 at lv1) → absence = corrupt → loud; 5e authors
  // ki_points instead (focus_points rule-true absent) → silent ki rung.
  describe('monk Focus ladder — validate-first loud gate (gated#14)', () => {
    // Bucket unset on every key: the full-HP gate falls back to the fixture's
    // 150/183 damaged face and the focus resolver falls to the class ladder.
    const openSelfLadder = () => {
      getRuntimeValue.mockReturnValue(null);
      targetResolver.resolveTarget.mockResolvedValue(null);
      damageUtils.getCombatContext.mockResolvedValue(null);
    };

    it('2024 authored face honored: the level-matching focus_points ladder funds the commit (5 → spend 4), silent', async () => {
      openSelfLadder();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ps = { ...monkStats, class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 5 }] } };

      const result = await handle(hohAction, ps, campaignName, null, []);

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 4, campaignName);
      expect(errSpy).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('2024 AUTHORED 0 stays honored AND silent (`== null` not `||`) — zero-pool refusal, zero spend, no console.error', async () => {
      openSelfLadder();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      // The laundering target is FUNDED (maxFocusPoints 5): a regressed `||`
      // read would silently spend from the next rung instead of honoring the
      // explicit 0 — the face only discriminates when the rung it must NOT
      // fall through to can actually pay. The disk's lv1 face: an explicit
      // authored 0 (`??` honors it; `||` would launder it).
      classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12, maxFocusPoints: 5 });
      const ps = { ...monkStats, class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 0 }] } };

      const result = await handle(hohAction, ps, campaignName, null, []);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Focus Points remaining.');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(errSpy).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('2024 ABSENT focus_points (corrupt row) refuses LOUD — exact console.error, zero spend, zero roll, zero rows', async () => {
      openSelfLadder();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      // The level-matching row exists but authors NO focus_points — a corrupt
      // 2024 row (the disk authors it on every Monk row), never a grant.
      const ps = { ...monkStats, class: { name: 'Monk', class_levels: [{ level: 20 }] } };

      const result = await handle(hohAction, ps, campaignName, null, []);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Focus Points remaining.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[healingHandler] resolveMonkFocusPoints: refusing to fabricate — the level-matching class_levels entry authors no focus_points (character:',
        'Disciplined_Monk', 'class:', 'Monk', 'level:', 20, 'raw:', undefined, ')',
      );
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('5e rule-true absence stays SILENT — the focus_points rung is 5e-dead, the ki ladder (getClassFeatures maxFocusPoints) funds the commit', async () => {
      openSelfLadder();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      // 5e Monk rows carry NO focus_points (ki lives in class_specific) — the
      // absence is rule-true, so the loud gate must NOT fire (parity: a 5e
      // monk is never disadvantaged) and the ki ladder rung still resolves.
      classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12, maxFocusPoints: 5 });
      const ps = { ...monkStats, rules: '5e', class: { name: 'Monk', class_levels: [{ level: 20 }] } };

      const result = await handle(hohAction, ps, campaignName, null, []);

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 4, campaignName);
      expect(errSpy).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });

  // ── fixpass⚠#480 (NaN-GATE family, B5-13) — commit-gate finiteness guard:
  // resolveMonkFocusPoints' every rung funnels into gateMonkHealCommit's single
  // Focus spend. A corrupt face reaching the gate non-finite — the stored
  // bucket via Number() (NaN, the :411 face) or a corrupt-TRUTHY class face
  // via the `== null` gate (a non-numeric string, the :429 face) — made
  // `currentFP <= 0` FALSE, the gate PASSED, and the spend wrote NaN−1. The
  // validate-first guard refuses loudly (defect-naming popup, ZERO writes)
  // before the exhaustion gate. ──
  describe('commit-gate finiteness guard (fixpass⚠#480 NaN-spend family)', () => {
    const openSelf = () => {
      targetResolver.resolveTarget.mockResolvedValue(null);
      damageUtils.getCombatContext.mockResolvedValue(null);
    };

    it('corrupt-TRUTHY stored focusPoints bucket → LOUD refusal, ZERO writes, zero roll/heal (the :411 stored-bucket face)', async () => {
      openSelf();
      // Bucket 'abc' → Number('abc') = NaN; `NaN <= 0` is FALSE — the retired
      // gate PASSED and wrote NaN−1. The guard refuses before the spend.
      getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 'abc' : null));
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(hohAction, monkStats, campaignName, null, []);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Hand of Healing could not be used — its focus counter is invalid. Nothing was spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[healingHandler] Refusing monk heal — resolved focusPoints is not a finite number:',
        'Disciplined_Monk', NaN,
      );
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('corrupt-TRUTHY class focus_points → LOUD refusal, ZERO writes — no NaN spend, no `||` laundering to the funded rung (the :429 item-14 face)', async () => {
      openSelf();
      // Bucket unset on every key → the resolver falls to the class ladder.
      getRuntimeValue.mockReturnValue(null);
      // The laundering target is FUNDED (maxFocusPoints 5): a regressed `||`
      // read would silently spend 4 from the next rung instead of refusing the
      // corrupt 'abc' — the face only discriminates when the rung it must NOT
      // fall through to can actually pay.
      classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 12, maxFocusPoints: 5 });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      // The level-matching row authors a corrupt-TRUTHY focus_points — the
      // `== null` gate passed it through silently (raw), and the spend would
      // have written 'abc' − 1 = NaN.
      const ps = { ...monkStats, class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 'abc' }] } };

      const result = await handle(hohAction, ps, campaignName, null, []);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Hand of Healing could not be used — its focus counter is invalid. Nothing was spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[healingHandler] Refusing monk heal — resolved focusPoints is not a finite number:',
        'Disciplined_Monk', 'abc',
      );
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });
});