// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-075: handleMagicMissileConfirm hardcoded isUpcast:false and took slotLevel
// from spell.level, so prepareSpellCast paid the lv1 slot even when the popup
// carried a Level 2/4 selection on spell.upcastLevel — the lv-N slot was never
// paid and executeMagicMissile logged 3 darts. This file pins the CLA-312
// effective-level threading through the confirm lane: the popup's upcast choice
// reaches isFreeCastAuthorized (slotLevel arg), the prepareSpellCast options
// (isUpcast/upcastLevel) and the metaCtx handed to onExecute — one pay, one
// execute, pending cleared.
//
// The case matrix IS the producer payload space: SpellDetailPopup onCast emits
// { isUpcast: false, upcastLevel: undefined } at base level or { isUpcast: true,
// upcastLevel: N > spell.level } when upcast — never a same-level upcastLevel.
// A second upcast tier adds no branch (no level-specific code exists in this
// lane), so it is not repeated here.
//
// Owned elsewhere (cited, not duplicated):
//  - gate-side dart totals + pending payload: spellGates.magicMissile.test.js
//    (the 1–9 dart matrix: spellDamageUtils.magicMissileDarts.test.js)
//  - execution-side dice from metaCtx.slotLevel:
//    spellCastService/execution/helpers.sp075-magicMissile-upcast.test.js
//  - unpaid-refusal face on this seam:
//    useSpellMetamagicFlow/useComplexSpellHandlers.magicMissile-unpaid.test.js
//  - lv1 execution-path threading is ALSO pinned in .spellConfirm.test.js and
//    confirm-payloads.test.js; this file owns the PAYMENT-OPTIONS contract
//    (isUpcast/upcastLevel/slotLevel into prepare) at both tiers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../services/rules/spells/spellPreparationService.js';
import spells5e from '../../../public/data/spells.json';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(() => Promise.resolve({ type: 'humanoid' })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [{ name: 'DivinationWizard', type: 'player' }, { name: 'Goblin A', type: 'monster' }, { name: 'Goblin B', type: 'monster' }],
  })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(async (spell, metaCtx) => ({ modifiedSpell: spell, metaCtx: metaCtx || {}, slotConsumed: true, freeCastUsed: false })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

global.fetch = vi.fn(() => Promise.resolve({
  ok: true,
  status: 200,
  json: () => Promise.resolve({}),
  text: () => Promise.resolve(''),
}));

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

const CAMPAIGN = 'test-campaign';
const CASTER = 'DivinationWizard';

function renderFlow(onExecute) {
  return renderHook(() => useSpellMetamagicFlow({
    playerStats: { name: CASTER, class: { name: 'Wizard' }, level: 20 },
    campaignName: CAMPAIGN,
    onExecute,
    setSecondaryTargetModal: null,
    characters: [],
    setPopupHtml: vi.fn(),
  }));
}

// Confirm cases mirror SpellDetailPopup onCast: upcasts arrive as isUpcast +
// upcastLevel while spell.level stays 1. Darts = 3 + (slotLevel - 1) per the
// spells.json higher_level text, distributed across two goblins (2 to B, rest
// to A).
const CONFIRM_CASES = [
  { label: 'lv1 baseline: isUpcast false, no upcastLevel — pays slot 1', spell: { isUpcast: false }, slotLevel: 1, isUpcast: false },
  { label: 'lv2 upcast: upcastLevel 2 threaded, pays slot 2', spell: { isUpcast: true, upcastLevel: 2 }, slotLevel: 2, isUpcast: true },
];

describe('SP-075 Magic Missile — confirm lane pays the upcast slot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(CONFIRM_CASES)('$label', async ({ spell, slotLevel, isUpcast }) => {
    const darts = 3 + (slotLevel - 1);
    const distribution = { 'Goblin A': darts - 2, 'Goblin B': 2 };
    const onExecute = vi.fn();
    const { result } = renderFlow(onExecute);

    await act(async () => {
      await result.current.gateMetamagic({
        name: 'Magic Missile',
        level: 1,
        casting_time: 'Action',
        range: '120 feet',
        // Run-BK 2026-12-06: gateMagicMissile derives dart totals from the
        // canonical disk damage_at_slot_level rows — fixture carries the real row.
        damage: spells5e.find(s => s.name === 'Magic Missile').damage,
        ...spell,
      });
    });
    // Gate armed the pending at the effective-level dart total (the full totals
    // matrix lives in spellDamageUtils.magicMissileDarts.test.js — this only
    // proves confirm had pending state to consume before cfClearPending).
    expect(result.current.pendingMagicMissile.totalMissiles).toBe(darts);

    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution });
    });

    // Free-cast was checked at the EFFECTIVE slot level, not the base level.
    expect(isFreeCastAuthorized).toHaveBeenCalledWith(CASTER, 'Magic Missile', slotLevel, expect.any(Object), CAMPAIGN);
    // CLA-389: the MM gate early-returns before the generic prepare — the slot
    // is paid exactly ONCE, at confirm.
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    const prepareArgs = prepareSpellCast.mock.calls[0];
    // The spell handed to prepare keeps the disk lv1 row — the effective level
    // rides the options/metaCtx, never a rewritten spell.level.
    expect(prepareArgs[0]).toEqual(expect.objectContaining({ name: 'Magic Missile', level: 1 }));
    expect(prepareArgs[1]).toEqual(expect.objectContaining({ magicMissileDistribution: distribution, slotLevel }));
    expect(prepareArgs[2]).toEqual(expect.objectContaining({
      playerName: CASTER,
      campaignName: CAMPAIGN,
      isUpcast,
    }));
    // The popup's chosen tier rides the options ONLY when actually upcast;
    // the base tier sends no upcastLevel. A hardcoded tier (SP-075's bug
    // shape) fails this in one direction or the other.
    expect(prepareArgs[2].upcastLevel).toBe(isUpcast ? slotLevel : undefined);
    // Exactly one execute: the unrewritten spell + the distribution/slot metaCtx.
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Magic Missile', level: 1 }),
      expect.objectContaining({ magicMissileDistribution: distribution, slotLevel })
    );
    expect(result.current.pendingMagicMissile).toBeNull();
  });
});