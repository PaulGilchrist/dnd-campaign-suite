// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:58:59
//
// ── #1811 monk lane — healingHandler.js self_healing dispatch ─────────────
// SUBJECT: handleMonkHealing's isSelf=true routing (self_healing monk actions
// skip the armed-target/picker machinery entirely) + performMonkHeal's modal
// payload basics in healingHandler.js, reached via handle()'s isMonkHealing
// dispatch (healExpression includes 'martial_arts_die' && 'WIS').
// Production caller: src/services/automation/index.js `healing:` /
// `self_healing:` → handleHealing. LIVE, verified 2026-10-15.
// Authored 2024 Hand of Healing (public/data/2024/classes.json, type
// 'healing') is the cla159 lane; this lane pins the SELF-side half of the
// same seam — self_healing-type monk actions route straight to self, and the
// modal payload / martialArtsDie ladder / bonus weaving / Physician's Touch
// fields are pinned here.
//
// NOTE (HoH pre-spend-at-full-HP improve): isSelf no longer bypasses the
// commit — performMonkHeal is the SOLE Focus writer for this feature and the
// self path runs the same gateMonkHealCommit gate + 1-FP write. The positive
// self-path commit census (one focusPoints write, currentFP−1) is owned HERE;
// the refusal family around it is pinned stronger in full-hp-refusal.
//
// This lane owns:
//   - full self-path commit: exact modal result shape, exact ability_use log
//     row, single Focus spend census, one SSE heal row, applyHealingDirectly
//     to self with the pre-clamp healAmount
//   - self routing guard: resolveTarget / getCombatContext /
//     applyHealingToTarget NEVER touched on the isSelf=true dispatch
//   - martialArtsDie pass-through from class features + validate-first refusal
//     (fixpass#935 THEME 1.3: the d4 default is DELETED — a null/0/corrupt die
//     refuses with ZERO Focus spent)
//   - resolveHealingBonusesWithDetails weaving into formula/bonus/healAmount
//   - Fortified Health mark delegation incl. the actualHeal<=0 no-mark gate
//     (markFortifiedHealthIfApplied; the marking internals owned upstream)
//   - Physician's Touch presence/absence in payload
//
// NOT owned here (do NOT re-absorb — lane map in
// healingHandler.battleMedic.test.js):
//   - CLA-160 armed target, CLA-163 picker/confirmHeal, CLA-092 choke-args,
//     canonical d12 formula, picker-skip damaged self
//     → healingHandler.handOfHealing.cla159.test.js
//   - full-HP/pool-drained refusal family + zero-spend censuses + 5e/2024
//     focus/ki wording + out-of-combat self fallback refusal
//     → healingHandler.handOfHealing.full-hp-refusal.test.js
//   - payload.actualHeal clamped-face regression
//     → healingHandler.monk-actual-heal-payload.test.js
//   - handleHealersKit kit seam → healingHandler.battleMedic.test.js
//   - handleSelfHealing generic self branch → healingHandler.secondWind.test.js,
//     healingHandler.test.js (#1815 gates/uses/hit_die_roll, self
//     reroll/maximize on the generic path)
//   - rollHeal maximized/reroll-ones branch selection → healingHandler.test.js
//     (#1815 — the SAME shared rollHeal wiring; this lane never flips maximize,
//     so no maximized rollExpression face is pinned or mocked here)
//   - triggerTacticalShift → healingHandler.tacticalShift.test.js
//   - handleUsesHealing / handleFlatHeal → healingHandler.targeted.test.js
//
// Deterministic: all seams mocked (incl. damageUtils/logService and the
// combatData live-cache read, so the no-cache-adopted precondition is
// explicit and no fetch is reachable), FROZEN Date.now, no timers. The
// applyHealingDirectly mock CLAMPS from its stats argument per fixture — no
// mirrored hardcoded amounts (run2#1844 mispaint class).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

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

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
  hasRerollHealingOnes: vi.fn(),
  hasTacticalShift: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(),
  computeHitDieRecovery: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './healingHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as classFeatures from '../../../character/classFeatures.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as combatData from '../../../encounters/combatData.js';
import * as automationService from '../../../combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const FROZEN_NOW = 1700000000000;

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHealer',
    level: 5,
    proficiency: 3,
    currentHitPoints: 10,
    maxHitPoints: 20,
    abilities: [{ name: 'Wisdom', bonus: 2 }],
    specialActions: [],
    ...overrides,
  };
}

// MERGES automation overrides onto the self_healing monk base — do not
// replace wholesale.
function makeMonkAction(automation = {}) {
  return {
    name: 'Hand of Healing',
    automation: {
      type: 'self_healing',
      healExpression: 'martial_arts_die + WIS',
      ...automation,
    },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('healingHandler monk lane (self_healing martial_arts_die + WIS)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    // The commit lane (performMonkHeal) is the sole Focus writer — the lane
    // needs a readable pool; no bucket HP truth (null) keeps the full-HP gate
    // on the makePlayerStats 10/20 face, and no adopted combat cache keeps
    // the self path on the applyHealingDirectly fallback.
    getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 4 : null));
    setRuntimeValue.mockResolvedValue(undefined);
    combatData.getCombatSummary.mockReturnValue(null);
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    // No rollExpressionMaximized face: maximize is false on every face here
    // (the rollHeal branch selection is owned by healingHandler.test.js #1815).
    classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 6 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
    automationService.hasTacticalShift.mockReturnValue(false);
    automationService.markFortifiedHealthUsed.mockResolvedValue(undefined);
    addEntry.mockResolvedValue(undefined);
    // Arg-derived clamp mirror of the direct-write contract: actualHeal is the
    // heal clamped at the stats face's max (never a hardcoded amount).
    healingRoll.applyHealingDirectly.mockImplementation((stats, _target, amount) => {
      const actualHeal = Math.max(0, Math.min(amount, stats.maxHitPoints - stats.currentHitPoints));
      return { newHp: stats.currentHitPoints + actualHeal, maxHp: stats.maxHitPoints, actualHeal };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('self_healing dispatch routes to self and commits: full modal shape, one Focus spend, exact audit row, armed/picker/choke machinery untouched', async () => {
    const ps = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 3 }] });

    const result = await handle(makeMonkAction(), ps, campaignName, null);

    // Full-shape modal result (roll 5 + WIS 3; clamp-derived direct write:
    // 8 into a 10/20 face → actualHeal 8, newHp 18).
    expect(result).toEqual({
      type: 'modal',
      modalName: 'handOfHealing',
      payload: {
        healName: 'Hand of Healing',
        formula: '1d6 + 3',
        rolls: [5],
        bonus: 3,
        healAmount: 8,
        actualHeal: 8,
        monkName: 'TestHealer',
        targetName: 'TestHealer',
        targetCurrentHp: 18,
        targetMaxHp: 20,
        hasPhysiciansTouch: false,
        rerollOnes: false,
      },
    });

    // Commit census: exactly one Focus write at currentFP−1 and one SSE heal
    // row, one ability_use row.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestHealer', 'focusPoints', 3, campaignName);
    expect(healingRoll.logHealingToSSE).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestHealer',
      abilityName: 'Hand of Healing',
      description: 'TestHealer expended 1 ki point to use Hand of Healing on TestHealer: 1d6 + 3 = 8 (Regained 8 HP).',
      timestamp: FROZEN_NOW,
    });

    // Self-routing guard: the isSelf=true dispatch never enters the
    // armed-target/picker/choke machinery; the heal lands directly on self
    // with the PRE-CLAMP healAmount.
    expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    // 5th argument = resolveTargetMaxHp('TestHealer') → undefined on this
    // face (no bucket 'hitPoints' seed, no combat row) — healingRoll's
    // SELF-law fallback (playerStats.hitPoints) governs the self clamp.
    expect(healingRoll.applyHealingDirectly).toHaveBeenCalledWith(ps, 'TestHealer', 8, campaignName, undefined);
  });

  // fixpass#935 (owner ruling 2026-12-21 THEME 1.3/1.4 — FLIPPED): the d4
  // fabrication is DELETED — a missing/corrupt die refuses LOUD with ZERO Focus
  // spent (the validate-first gate sits BEFORE gateMonkHealCommit's spend),
  // zero roll, zero heal, no ability_use row (the lane's infoPopup refusal
  // idiom; the picker's confirmHeal transport surfaces it as an inline note).
  it('martialArtsDie ladder: uses the class-feature die; a missing/corrupt die refuses with ZERO Focus spent (the d4 default is DELETED)', async () => {
    classFeatures.getClassFeatures.mockReturnValue({ martialArtsDie: 8 });
    const ladder = await handle(makeMonkAction(), makePlayerStats(), campaignName, null);
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
    expect(ladder.payload.formula).toBe('1d8 + 2');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    diceRoller.rollExpression.mockClear();
    setRuntimeValue.mockClear();
    addEntry.mockClear();
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
    // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
    // isFinite. Zero Focus spent, zero roll, zero heal.
    for (const face of [null, { martialArtsDie: 0 }, { martialArtsDie: 'abc' }, { martialArtsDie: 1.5 }]) {
      classFeatures.getClassFeatures.mockReturnValue(face);
      const refused = await handle(makeMonkAction(), makePlayerStats(), campaignName, null);
      expect(refused.type).toBe('popup');
      expect(refused.payload.description).toBe('Hand of Healing: Martial Arts die unavailable — no ki point spent.');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled(); // ZERO Focus spent
      expect(addEntry).not.toHaveBeenCalled();
    }
    expect(errSpy).toHaveBeenCalledTimes(4);
    errSpy.mockRestore();
  });

  // Class A (modifier-laundering family) regression: the retired `|| 0` tail
  // LAUNDERED a missing/corrupt Wisdom row into a fabricated +0 folded into
  // healAmount (roll + WIS + bonuses) — a resolving heal write. The
  // validate-first gate sits BEFORE gateMonkHealCommit's spend (the die
  // gate's own placement — the spend is this lane's first write): a refused
  // WIS spends NOTHING, rolls nothing, heals nothing, logs no row (the
  // lane's infoPopup idiom; the picker's confirmHeal transport surfaces it
  // as an inline note). Rules-true 0/negative WIS is finite and folds signed
  // unchanged (the 0 face below pins the pass-through; the -1 sign-aware
  // fold leg is pinned in bonusAttacksHandler.cla144).
  it.each([
    ['missing Wisdom row', []],
    ['Wisdom row without bonus', [{ name: 'Wisdom' }]],
    ['non-numeric Wisdom bonus', [{ name: 'Wisdom', bonus: 'abc' }]],
  ])('a %s refuses the monk heal with ZERO Focus spent', async (_label, abilities) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const refused = await handle(makeMonkAction(), makePlayerStats({ abilities }), campaignName, null);

    expect(refused.type).toBe('popup');
    expect(refused.payload.description).toBe('Hand of Healing: Wisdom modifier unavailable — no ki point spent.');
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled(); // ZERO Focus spent
    expect(addEntry).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('folds a rules-true 0 Wisdom modifier unchanged — formula 1d6 + 0, heal = roll', async () => {
    const ps = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 0 }] });

    const result = await handle(makeMonkAction(), ps, campaignName, null);

    expect(result.payload.formula).toBe('1d6 + 0');
    expect(result.payload.bonus).toBe(0);
    expect(result.payload.healAmount).toBe(5); // roll 5 + WIS 0
    // The one Focus spend lands (the guard only refuses the corrupt face).
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestHealer', 'focusPoints', 3, campaignName);
  });

  // fixpass#1084 (owner ruling 2026-12-22): Disciple of Life adds 2 + the
  // spell's level to hit points restored BY A SPELL — feature-heals are not
  // spells; the lane strips the bonus (resolveFeatureHealBonuses). The mocked
  // +2 that handle()'s fabricated slotLevel used to fold into the monk heal
  // is gone: formula/bonus/healAmount carry roll + WIS only.
  it('strips the spell-scoped Disciple of Life bonus — formula, bonus and healAmount carry roll + WIS only', async () => {
    const ps = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 3 }] });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({
      totalBonus: 2,
      details: [{ name: 'Disciple of Life', amount: 2 }],
    });

    const result = await handle(makeMonkAction(), ps, campaignName, null);

    expect(result.payload.formula).toBe('1d6 + 3');
    expect(result.payload.bonus).toBe(3);
    expect(result.payload.healAmount).toBe(8); // roll 5 + WIS 3 — the fabricated +2 is stripped
  });

  // The monk lane's delegation gate is markFortifiedHealthIfApplied (the
  // actualHeal<=0 early-return + the Fortified Health detail probe) — the
  // targeted lane pins its OWN twin (markFortifiedIfHealed); this file owns
  // this function's three faces.
  it('delegates Fortified Health marking only for a landed heal whose details carry it', async () => {
    const ps = makePlayerStats();
    const fhDetails = { totalBonus: 0, details: [{ name: 'Fortified Health' }] };

    // (1) no Fortified Health in the bonus details → never marked
    await handle(makeMonkAction(), ps, campaignName, null);
    expect(automationService.markFortifiedHealthUsed).not.toHaveBeenCalled();

    // (2) Fortified Health details but a ZERO-delta heal (the applied heal
    // restores nothing — the monk-actual-heal-payload actualHeal 0 face) →
    // NOT marked: the actualHeal<=0 gate.
    automationService.resolveHealingBonusesWithDetails.mockReturnValue(fhDetails);
    healingRoll.applyHealingDirectly.mockReturnValueOnce({ newHp: 20, maxHp: 20, actualHeal: 0 });
    await handle(makeMonkAction(), ps, campaignName, null);
    expect(automationService.markFortifiedHealthUsed).not.toHaveBeenCalled();

    // (3) Fortified Health details + a landed heal (actualHeal > 0) → marked once.
    await handle(makeMonkAction(), ps, campaignName, null);
    expect(automationService.markFortifiedHealthUsed).toHaveBeenCalledTimes(1);
    expect(automationService.markFortifiedHealthUsed).toHaveBeenCalledWith(ps, campaignName);
  });

  it("flags hasPhysiciansTouch by the feature's presence in specialActions", async () => {
    const present = await handle(
      makeMonkAction(),
      makePlayerStats({ specialActions: [{ name: "Physician's Touch" }] }),
      campaignName,
      null,
    );
    expect(present.payload.hasPhysiciansTouch).toBe(true);

    const absent = await handle(
      makeMonkAction(),
      makePlayerStats({ specialActions: [{ name: 'Step of the Wind' }] }),
      campaignName,
      null,
    );
    expect(absent.payload.hasPhysiciansTouch).toBe(false);

    // fixpass#425: specialActions ENTIRELY ABSENT (undefined key — the
    // optional chain yields undefined) coerces to the SAME false the array
    // faces pin; the commit payload's hasPhysiciansTouch is a strict
    // boolean, never undefined.
    const noSpecialActions = await handle(
      makeMonkAction(),
      makePlayerStats({ specialActions: undefined }),
      campaignName,
      null,
    );
    expect(noSpecialActions.payload.hasPhysiciansTouch).toBe(false);
  });
});
