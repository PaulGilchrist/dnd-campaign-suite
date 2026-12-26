// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Double-press idempotency on the area-effect confirm lanes: the shared seam
// (useConfirmableFlow.createConfirmHandler) pays and DISMISSES the pending at
// confirm, so a SECOND press must be a pure no-op — no re-payment, no
// re-execution, no extra ledger rows, no re-consumed materials. Pinned here
// through the REAL gate lane (gateMetamagic → pendingForcecage → confirm),
// the richest of the three area lanes (Ruby Dust beforeCastLog + forcecage
// service delegation): without the seam's `if (!pending) return` guard a
// button-mash would double-spend a lv7 slot and stamp duplicate spell rows.
// Trim pass 2026-12-13 removed this file's payment-call-shape, upcast and
// cantrip pins — all covered stronger elsewhere: payment/refusal outcomes
// end-to-end with REAL prepareSpellCast across all three lanes (the paid-twin
// control legs of useAreaEffectHandlers.unpaid-confirm.test.js), gate arming
// shape (useSpellMetamagicFlow.gate.test.js registry breadth), upcast CLA-086
// payment + paid-level cast row (useSpellMetamagicFlow.cla086-upcast-slot
// .test.js), cantrip no-pay (useConfirmableFlow.skip-paid-gate.test.js +
// PFEG/EA lane tables), Forcecage envelope (useAreaEffectHandlers.
// forcecage-envelope.test.js). This file owns ONLY the second-press no-op.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useSpellMetamagicFlow } from '../useSpellMetamagicFlow.js';
import { addEntry } from '../../../services/ui/logService.js';
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js';
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js';
import { executeHandler } from '../../../services/automation/index.js';

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [{ name: 'Goblin A' }, { name: 'Goblin B' }],
  })),
}));

vi.mock('../../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

// Automation index — the named surface the flow modules import.
vi.mock('../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(() => Promise.resolve(null)),
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyShieldOfFaithEffect: vi.fn(),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyBeaconOfHopeEffect: vi.fn(),
  applyHolyAuraEffect: vi.fn(),
  applyHaste: vi.fn(),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(),
  applyCompulsionEffect: vi.fn(),
  applyAuraOfVitalityEffect: vi.fn(),
  applyDeathWardEffect: vi.fn(),
  applyFeignDeath: vi.fn(),
  applyHeroism: vi.fn(),
  applyLongstriderEffect: vi.fn(),
  applySpareTheDyingEffect: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(),
  applyResistanceEffect: vi.fn(),
  applyBarkskinEffect: vi.fn(),
  applyPassWithoutTraceEffect: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(),
  applyStoneSkinHandler: vi.fn(),
  handleSanctuary: vi.fn(),
}));

global.fetch = vi.fn(() =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), text: () => Promise.resolve('') })
);

const CAMPAIGN = 'test-campaign';
const SPELL_ROWS = Object.fromEntries(
  JSON.parse(readFileSync('public/data/spells.json', 'utf8')).map((s) => [s.name, s])
);

describe('useAreaEffectHandlers — confirm double-press idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Forcecage: the second confirm press is a pure no-op — no re-payment, no re-execution, no extra rows', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({
        playerStats: { name: 'TestWizard', class: { name: 'Wizard' }, level: 20, proficiency: 6 },
        campaignName: CAMPAIGN,
        onExecute: vi.fn(),
        setSecondaryTargetModal: null,
        characters: [],
        setPopupHtml: vi.fn(),
      })
    );
    await act(async () => {
      await result.current.gateMetamagic(SPELL_ROWS['Forcecage']);
    });
    expect(result.current.pendingForcecage).not.toBeNull();

    // First press pays, executes and dismisses the chooser.
    await act(async () => {
      await result.current.handleForcecageConfirm(['Goblin A']);
    });
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeHandler).toHaveBeenCalledTimes(1);
    expect(result.current.pendingForcecage).toBeNull();

    // Button-mash: the pending is gone, so the second press must do NOTHING —
    // no second lv7 slot charge, no second Ruby Dust burn, no second cast row.
    vi.clearAllMocks();
    await act(async () => {
      await result.current.handleForcecageConfirm(['Goblin A']);
    });

    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(consumeMaterial).not.toHaveBeenCalled();
    expect(executeHandler).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});