// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Two-stage flow-orchestration seam for useSpellMetamagicFlow.
// Owns: gateMetamagic → stage-machine entry, select→advance→confirm→clear+log,
// armed-skip zero-write dismissal, and the flow-level stage-order asymmetry
// (PfE parks on a skipped stage-1 select; Resistance proceeds) for the three
// two-stage handlers (Enhance Ability: ability→target; Protection from Energy
// / Resistance: target→type).
// Deferred owners: per-handler internals (payloads, SP-093 pay-at-confirm,
// popup shape, module-unit stage guards) → useTwoStageHandlers.* tests;
// no-pending misfire superset → handler-guards.test.js; gate-armed simple/
// complex skip census → skip.test.js; paid-skip refund pair →
// useConfirmableFlow.skip-paid-gate.test.js; gate routing → gate.test.js;
// Sorcerer payment → gate-sorcerer; material gate → gate-material.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { applyResistanceEffect } from '../../services/automation/index.js';
import { incrementFreeCastResource } from '../../services/rules/spells/spellPreparationService.js';
import { setRuntimeValue } from '../runtime/useRuntimeState.js';

// ── Mocks (module-graph boilerplate shared by the lane; keep complete for
// every named import the flow's handler factories evaluate) ─────────────────

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(() => Promise.resolve({ type: 'beast' })),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  // useConfirmableFlow.js:5 imports both riders; missing exports surface as
  // swallowed rider-error noise in every confirm.
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A' },
      { name: 'Goblin B' },
      { name: 'Goblin C' },
    ],
  })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyShieldOfFaithEffect: vi.fn(),
  applyProtectionFromEnergyHandler: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(),
  applyResistanceEffect: vi.fn(() => Promise.resolve(null)),
  // useTwoStageHandlers.js:6 imports the B1-3 save_bonus applier beside the
  // damage_reduction one — the mock must carry both or the save-bonus face
  // resolves to an undefined binding.
  applyResistanceSaveBonusEffect: vi.fn(() => Promise.resolve(null)),
  executeHandler: vi.fn(),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyFeignDeath: vi.fn(() => Promise.resolve(null)),
  applyLongstriderEffect: vi.fn(() => Promise.resolve(null)),
  applySpareTheDyingEffect: vi.fn(() => Promise.resolve(null)),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyBeaconOfHopeEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(() => Promise.resolve(null)),
  applyCompulsionEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfVitalityEffect: vi.fn(() => Promise.resolve(null)),
  applyDeathWardEffect: vi.fn(() => Promise.resolve(null)),
  applyHeroism: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/greaterRestorationService.js', () => ({
  confirmGreaterRestoration: vi.fn(),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/regenerateService.js', () => ({
  confirmRegenerate: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/holdMonsterService.js', () => ({
  triggerHoldMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/charmPersonService.js', () => ({
  triggerCharmPerson: vi.fn(),
}));

vi.mock('../../services/rules/features/charmMonsterService.js', () => ({
  triggerCharmMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/banishmentService.js', () => ({
  triggerBanishment: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/faerieFireService.js', () => ({
  triggerFaerieFire: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/healService.js', () => ({
  triggerHeal: vi.fn(),
}));

vi.mock('../../services/rules/features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/revivifyService.js', () => ({
  triggerRevivify: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  applyPolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn(() => Promise.resolve({ ok: false })),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

global.fetch = vi.fn((url) => {
  if (url && url.includes('combat-summary')) {
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ creatures: [] }),
    });
  }
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
  });
});

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

// ── Fixtures & helper ─────────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

// Renders the hook and gates a spell, returning the hook result.
// playerOverrides threads a caster-ruleset field (B1-3: the Resistance gate is
// ruleset-aware — the two-stage chooser table below pins the 2024 lane, which
// needs rules:'2024'; the 5e/ruleset-ABSENT default is the single-stage
// save-bonus lane pinned in useTwoStageHandlers.resistance.test.js).
// spellExtras threads row-level bytes the gate validate-first requires (Class
// A #1131: the Protection from Energy gate refuses a row without a usable
// automation.damageTypes — the retired 5-type default fabricated the chooser
// menu — so the PFE fixture carries the disk face, the same list the
// two-stage lane owner test pins. S116 extends the same law to the 2024
// Resistance gate — the disk row's authored 11-type menu rides via spellExtras).
function renderWithSpell(spellName, spellLevel, playerOverrides = {}, spellExtras = {}) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: makePlayerStats(playerOverrides),
      campaignName: 'test-campaign',
      onExecute: vi.fn(),
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml: vi.fn(),
    })
  );
  act(() => {
    result.current.gateMetamagic({
      name: spellName,
      level: spellLevel,
      casting_time: '1 Action',
      range: '150 ft.',
      ...spellExtras,
    });
  });
  return result;
}

// The three two-stage lanes share one orchestration shape: gate opens the
// stage machine at firstStage, a mid select advances to secondStage, and the
// confirm clears stage + pending and logs the cast. An armed skip dismisses
// with zero writes — every two-stage gate arms UNPAID (pay-at-confirm), so
// the 2026-11-15 pay-state gate retired the phantom cast row and any slot
// rollback (refund pair bytes are pinned on the paid lane by
// useConfirmableFlow.skip-paid-gate.test.js). Levels/spell names mirror
// public/data/spells.json (Enhance Ability lv2, Protection From Energy lv3,
// Resistance cantrip).
// Class A #1131 (S46): the disk protection_from_energy automation authors
// damageTypes ['Acid','Cold','Fire','Lightning','Thunder'] on BOTH rulesets —
// the gate now validate-first refuses a row without one (the retired 5-type
// default fabricated the chooser menu), so the PFE fixture carries the disk
// face via spellExtras.
const PFE_DAMAGE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];
// S116 (#1176 follow-on #1 — O-5 data-authority wiring): the 2024 Resistance
// disk row authors the book-true 11-type menu (PHB'24 p.312, #1176 S59[b]) —
// the gate now validate-first refuses a 2024 row without one (the retired
// spellGates.js:832 hardcoded constant laundered corrupt rows past the B5-13
// law), so the Resistance fixture carries the disk face via spellExtras (the
// PFE idiom above).
const RESISTANCE_DAMAGE_TYPES = [
  'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning',
  'Necrotic', 'Piercing', 'Poison', 'Radiant', 'Slashing', 'Thunder',
];
const twoStageFlows = [
  {
    spell: 'Enhance Ability',
    level: 2,
    pendingKey: 'pendingEnhanceAbility',
    stageKey: 'enhanceAbilityStage',
    firstStage: 'ability',
    secondStage: 'target',
    midSelect: 'handleEnhanceAbilityAbilitySelect',
    midSelectArg: 'Bear Might',
    confirm: 'handleEnhanceAbilityConfirm',
    confirmArg: { targetName: 'Goblin A' },
    target: 'Goblin A',
    skip: 'handleEnhanceAbilitySkip',
  },
  {
    spell: 'Protection from Energy',
    level: 3,
    pendingKey: 'pendingProtectionFromEnergy',
    stageKey: 'protectionFromEnergyStage',
    firstStage: 'target',
    secondStage: 'type',
    midSelect: 'handleProtectionFromEnergyTargetSelect',
    midSelectArg: 'Goblin B',
    confirm: 'handleProtectionFromEnergyTypeSelect',
    confirmArg: 'cold',
    target: 'Goblin B',
    skip: 'handleProtectionFromEnergySkip',
    // Class A #1131: the gate validate-first refuses a row without a usable
    // automation.damageTypes — the fixture carries the disk face.
    spellExtras: { automation: { damageTypes: PFE_DAMAGE_TYPES } },
  },
  {
    spell: 'Resistance',
    level: 0,
    pendingKey: 'pendingResistance',
    stageKey: 'resistanceStage',
    firstStage: 'target',
    secondStage: 'type',
    midSelect: 'handleResistanceTargetSelect',
    midSelectArg: 'Goblin C',
    confirm: 'handleResistanceTypeSelect',
    confirmArg: 'fire',
    target: 'Goblin C',
    skip: 'handleResistanceSkip',
    // B1-3: the two-stage target→type chooser IS the 2024 lane (effectMode
    // 'damage_reduction'). The 5e/ruleset-ABSENT default is the single-stage
    // save-bonus lane (target-select completes the cast) — pinned in
    // useTwoStageHandlers.resistance.test.js.
    playerStats: { rules: '2024' },
    // S116: the gate validate-first refuses a 2024 row without the authored
    // damageTypes face — the fixture carries the disk face (PHB'24 p.312).
    spellExtras: { automation: { damageTypes: RESISTANCE_DAMAGE_TYPES } },
  },
];

describe('useSpellMetamagicFlow — two-stage gate flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const flow of twoStageFlows) {
    it(`${flow.spell}: gate opens at '${flow.firstStage}', mid select advances to '${flow.secondStage}', confirm clears state and logs the cast`, async () => {
      const result = renderWithSpell(flow.spell, flow.level, flow.playerStats, flow.spellExtras);

      // Stage-machine entry: the effect opens the machine at firstStage the
      // moment the gate arms pending.
      expect(result.current[flow.stageKey]).toBe(flow.firstStage);
      expect(result.current[flow.pendingKey]).not.toBeNull();

      act(() => {
        result.current[flow.midSelect](flow.midSelectArg);
      });
      expect(result.current[flow.stageKey]).toBe(flow.secondStage);

      await act(async () => {
        await result.current[flow.confirm](flow.confirmArg);
      });

      expect(result.current[flow.stageKey]).toBeNull();
      expect(result.current[flow.pendingKey]).toBeNull();
      expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        type: 'spell',
        characterName: 'TestSorcerer',
        spellName: flow.spell,
        targetName: flow.target,
      }));
    });

    it(`${flow.spell}: armed skip dismisses with zero writes — clears stage and pending, no cast log, no slot rollback`, () => {
      const result = renderWithSpell(flow.spell, flow.level, flow.playerStats, flow.spellExtras);

      act(() => {
        result.current[flow.skip]();
      });

      expect(result.current[flow.stageKey]).toBeNull();
      expect(result.current[flow.pendingKey]).toBeNull();
      // Exhaustive zero-write census per the skip lane's audited channel list
      // (skip.test.js header): the log, the slot ledger, and the free-cast
      // credit (rollbackSpellSlot's second channel — the one a cantrip's
      // unpaid-as-paid regression would exploit).
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(incrementFreeCastResource).not.toHaveBeenCalled();
    });
  }

  // Flow-level stage-order asymmetry (module-unit guard internals live in the
  // per-handler files; no-pending misfires in handler-guards.test.js).
  it('Protection from Energy parks the armed machine at target when type-select skips stage 1', async () => {
    const result = renderWithSpell('Protection from Energy', 3, {}, { automation: { damageTypes: PFE_DAMAGE_TYPES } });

    await act(async () => {
      await result.current.handleProtectionFromEnergyTypeSelect('fire');
    });

    // Guarded: stage machine stays parked at 'target' until a target is chosen
    expect(result.current.protectionFromEnergyStage).toBe('target');
    expect(result.current.pendingProtectionFromEnergy).not.toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('Resistance has no stage-1 guard — type-select without a target still casts and clears', async () => {
    // B1-3: the no-target face is the 2024 chooser lane's contract (run2#1733)
    // — rigged rules:'2024' (effectMode 'damage_reduction'). S116: the fixture
    // carries the disk row's authored damageTypes face (the gate validate-first
    // refuses a 2024 row without one).
    const result = renderWithSpell('Resistance', 0, { rules: '2024' }, { automation: { damageTypes: RESISTANCE_DAMAGE_TYPES } });

    await act(async () => {
      await result.current.handleResistanceTypeSelect('lightning');
    });

    expect(result.current.resistanceStage).toBeNull();
    expect(result.current.pendingResistance).toBeNull();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'spell',
      spellName: 'Resistance',
    }));
    // The unguarded no-target face still applies NOTHING through the real gate
    // arm (run2#1733: selection state at rest is [], the effect loop runs zero
    // times — the exact-row bytes live in useTwoStageHandlers.resistance.test.js).
    expect(applyResistanceEffect).not.toHaveBeenCalled();
  });

  it('Resistance 5e lane: type-select on a save_bonus pending is a misfire — zero writes, stage and pending untouched', async () => {
    // B1-3: the 2014 lane completes at target-select — the 'type' stage never
    // arms for it, so a type-select there must NOT apply the 2024
    // damage-reduction effect (the defect class B1-3 fixes). The misfire is
    // silent (the no-pending idiom): no cast row, no apply, nothing cleared.
    const result = renderWithSpell('Resistance', 0);
    expect(result.current.pendingResistance?.effectMode).toBe('save_bonus');

    await act(async () => {
      await result.current.handleResistanceTypeSelect('lightning');
    });

    expect(result.current.resistanceStage).toBe('target');
    expect(result.current.pendingResistance).not.toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
  });
});
