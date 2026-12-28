// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 12:11:07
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
//   - full-HP confirm = refusal note payload, ZERO roll / heal / FP write /
//     log row / SSE heal — and the refusal wins over a STALE damaged row
//     because the bucket is re-read at CONFIRM time (no stale-enable hole)
//   - render→commit race: target damaged when the picker payload was built,
//     healed to max before the confirm click → still refused
//   - inverse stale face: damaged bucket under a full cs row → NOT refused
//     (bucket-first, no false refusals)
//   - damaged leg unchanged: spend (storedFP − 1), choke heal, honest
//     ability_use row, modal payload
//   - pool drained while the picker dwelt open → zero-spend refusal
//   - monk Focus ladder validate-first (gated#14, #11 loud-gate twin): 2024
//     authored face honored (explicit 0 SILENT — `== null` not `||`), 2024
//     absent/corrupt face loud (console.error) + zero-spend refusal, 5e
//     rule-true absence silent (the ki ladder rung still honored)
//   - out-of-combat self lanes (cs null): full → popup refusal; damaged →
//     CLA-092 applyHealingDirectly fallback intact
//
// Lane map in healingHandler.handOfHealing.cla159.test.js (armed target,
// picker seam, formula, skip/damaged self) — do NOT duplicate those.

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

  it('refuses a target the bucket says is at max over a STALE damaged cs row — zero roll, heal, spend, and log', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });
    // Confirm-time re-read (no stale-enable): the bucket has been healed to max
    // even though the cs row still reads 60/143.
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

  it('render→commit race: damaged when the picker opened, healed to max before the confirm click → still refused', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });
    // Picker rows were collected against the damaged bucket (60/143)…
    expect(payload.creatureTargets.find(t => t.name === 'Fighting_Rogue')).toMatchObject({ currentHp: 60, maxHp: 143 });
    // …then ANOTHER writer fills the target before the click.
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'focusPoints') return 3;
      if (name === 'Fighting_Rogue' && key === 'currentHitPoints') return 143;
      return null;
    });

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result).toEqual({ refusal: 'Fighting_Rogue is already at full HP. No focus spent.' });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('does NOT false-refuse a damaged bucket under a full cs row (bucket-first, inverse face)', async () => {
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
  });

  it('refuses a monster cs row at max on the row values alone (no bucket for monsters)', async () => {
    const fullBandit = { name: 'Bandit 1', type: 'monster', currentHp: 11, maxHp: 11 };
    const payload = await openPicker({ creatures: [monkCsRow, fullBandit] });

    const result = await payload.confirmHeal('Bandit 1');

    expect(result).toEqual({ refusal: 'Bandit 1 is already at full HP. No focus spent.' });
    expect(setRuntimeValue).not.toHaveBeenCalled();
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

  it('pool drained while the picker dwelt open: commit refuses with zero spend, zero heal, zero row', async () => {
    const payload = await openPicker({ creatures: [monkCsRow, rogueCsRow] });
    getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 0 : null));

    const result = await payload.confirmHeal('Fighting_Rogue');

    expect(result).toEqual({ refusal: 'No Focus Points remaining.' });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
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

  it('5e wording face: the refusal reports the ki pool (dual-ruleset label branch)', async () => {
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
      // The disk's lv1 face: an explicit authored 0 must NOT fall through the
      // ladder (the old `||` laundered it into the getClassFeatures rung).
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
});
