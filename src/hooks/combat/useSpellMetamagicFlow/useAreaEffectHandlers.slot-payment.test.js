// @maintained-by-ai 2026-12-01
// Slot-payment authority for the area-effect confirm lanes (bug-forcecage-
// globe-antimagic-confirm-lanes-never-pay-spell-slots): gateGlobe /
// gateForcecage / gateAntimagicField arm their pendings UNPAID (spellGates.js
// makePending never spends), so payment must fire at CONFIRM. Since run CK
// 2026-12-09 the three lanes ride the shared seam (useConfirmableFlow.
// createConfirmHandler) — this file pins the payment CALL shape the seam emits
// for them end-to-end (gateMetamagic → pending → confirm).
// Before the fix these three lanes paid material + wrote spell/condition rows
// but never deducted a slot — an infinite-cast loophole for lv7/lv7/lv8 spells.
// Siblings own the rest of this lane: refusal face (unpaid-confirm.test.js),
// payloads (confirm-payloads.test.js), execute/log shape
// (useSpellMetamagicFlow.complex-handlers.spells.test.js), skip clearing (skip
// tests). This file owns ONLY the payment pin.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useSpellMetamagicFlow } from '../useSpellMetamagicFlow.js';
import { addEntry } from '../../../services/ui/logService.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js';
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

function makePlayerStats(overrides = {}) {
  return { name: 'TestWizard', class: { name: 'Wizard' }, level: 20, proficiency: 6, ...overrides };
}

async function renderGated(spell, playerStats = makePlayerStats()) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats,
      campaignName: CAMPAIGN,
      onExecute: vi.fn(),
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml: vi.fn(),
    })
  );
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
  return result;
}

describe('useAreaEffectHandlers — confirm-lane slot payment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const PAYING_ROWS = [
    { spell: 'Globe of Invulnerability', handler: 'handleGlobeConfirm', pending: 'pendingGlobe' },
    { spell: 'Forcecage', handler: 'handleForcecageConfirm', pending: 'pendingForcecage' },
    { spell: 'Antimagic Field', handler: 'handleAntimagicFieldConfirm', pending: 'pendingAntimagicField' },
  ];

  for (const row of PAYING_ROWS) {
    it(`${row.spell} lv${SPELL_ROWS[row.spell].level}: confirm pays the slot via prepareSpellCast at the base level`, async () => {
      const spell = SPELL_ROWS[row.spell];
      const playerStats = makePlayerStats();
      const result = await renderGated(spell, playerStats);
      expect(result.current[row.pending]).not.toBeNull();

      await act(async () => {
        await result.current[row.handler](['Goblin A']);
      });

      expect(isFreeCastAuthorized).toHaveBeenCalledWith(
        'TestWizard', row.spell, spell.level, playerStats, CAMPAIGN
      );
      expect(prepareSpellCast).toHaveBeenCalledTimes(1);
      expect(prepareSpellCast).toHaveBeenCalledWith(
        expect.objectContaining({ name: row.spell }),
        {},
        {
          playerName: 'TestWizard',
          playerStats,
          campaignName: CAMPAIGN,
          isUpcast: false,
          upcastLevel: undefined,
          freeCastAuthorized: false,
        }
      );
      // The cast still executes after payment, and the pending is cleared.
      expect(executeHandler).toHaveBeenCalledTimes(1);
      expect(result.current[row.pending]).toBeNull();
    });
  }

  it('upcast Forcecage pays the effective upcast level (gateLevel + isUpcast thread to prepareSpellCast)', async () => {
    const spell = { ...SPELL_ROWS['Forcecage'], upcastLevel: 8 };
    const playerStats = makePlayerStats();
    const result = await renderGated(spell, playerStats);

    await act(async () => {
      await result.current.handleForcecageConfirm(['Goblin A']);
    });

    expect(isFreeCastAuthorized).toHaveBeenCalledWith('TestWizard', 'Forcecage', 8, playerStats, CAMPAIGN);
    expect(prepareSpellCast).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Forcecage' }),
      {},
      expect.objectContaining({ isUpcast: true, upcastLevel: 8 })
    );
    // CLA-086 canonical row from the seam: the ONE spell row stamps the level
    // actually PAID (8), not the base row level (7).
    const spellRow = addEntry.mock.calls.find(([, e]) => e.type === 'spell');
    expect(spellRow?.[1]).toEqual(expect.objectContaining({
      type: 'spell',
      spellName: 'Forcecage',
      spellLevel: 8,
      targetName: 'Goblin A',
      targets: ['Goblin A'],
    }));
  });

  it('cantrip-shaped pending (level 0) short-circuits — executes but pays nothing', async () => {
    const spell = { ...SPELL_ROWS['Globe of Invulnerability'], level: 0 };
    const result = await renderGated(spell);

    await act(async () => {
      await result.current.handleGlobeConfirm(['Goblin A']);
    });

    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(executeHandler).toHaveBeenCalledTimes(1);
  });

  it('no pending (already cleared) — confirm pays and executes nothing', async () => {
    const result = await renderGated(SPELL_ROWS['Forcecage']);
    await act(async () => {
      await result.current.handleForcecageConfirm(['Goblin A']);
    });
    vi.clearAllMocks();

    await act(async () => {
      await result.current.handleForcecageConfirm(['Goblin A']);
    });

    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(executeHandler).not.toHaveBeenCalled();
  });
});
