// @maintained-by-ai 2026-12-11
// Multi-stage state-machine lane — unique seams only:
//  * True Polymorph path-storage: path-select persists the chosen path on the open
//    pending machine. The persist is the field the creature picker's guard reads
//    (CreatureTargetPopups.jsx: flowTruePolymorph?.path) and NO sibling lane can see
//    it — the target-confirm payload leg defaults to 'creature_to_creature' when the
//    persist is missing, so complex-handlers.spells passes with or without it.
//  * Animal Shapes stage-2→3 handoff: the beast map threads to applyAnimalShapes and
//    the beast-picker popup is REPLACED by the honest automation_info refusal on
//    a rejected apply (ok:false) — the service's own reason mapped to copy
//    byte-identical with the CharSheet.jsx landed twin (owner ruling 2026-12-19,
//    :1123 sibling extension of the #696/#813 idiom; the old "closes even when
//    rejected" pin flipped with the fix). No stuck picker, no silent close.
// Deliberately NOT here (owned elsewhere): picker popup payload authority + TP slot
// payment legs (confirm-payloads, complex-handlers.spells), TP skip mid-machine
// (special-paths.animal-polymorph), no-pending guards (handler-guards), the
// concentration-replace order (animal-shapes-replace), Resistance / Protection from
// Energy / Enhance Ability two-stage chains (gate-two-stage), Magic Missile
// arm/pay/execute (sp075 + spellConfirm). The ASLAN-2 (2026-11-29) concentration
// stamp legs retired from here pinned dead writes (no reader repo-wide) — deleted
// from source too; see the note in useComplexSpellHandlers.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { applyAnimalShapes } from '../../services/automation/handlers/spells/animalShapesService.js';
import { setRuntimeValue } from '../runtime/useRuntimeState.js';

// ── Minimal mocks (only what this lane's state machines exercise) ──────────────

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
  getMonsterData: vi.fn().mockResolvedValue({ type: 'beast' }),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn().mockReturnValue(null),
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
  applyShieldOfFaithEffect: vi.fn(() => Promise.resolve({ payload: 'shieldOfFaith-popup' })),
  applyProtectionFromEnergyHandler: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve({ payload: 'protectionFromPoison-popup' })),
  applyResistanceEffect: vi.fn(),
  executeHandler: vi.fn(() => Promise.resolve(null)),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(() => Promise.resolve(null)),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve({ payload: 'barkskin-popup' })),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyFeignDeath: vi.fn(() => Promise.resolve(null)),
  applyLongstriderEffect: vi.fn(() => Promise.resolve(null)),
  applySpareTheDyingEffect: vi.fn(() => Promise.resolve(null)),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyBeaconOfHopeEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(() => Promise.resolve({ payload: 'circleOfPower-popup' })),
  applyCompulsionEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfVitalityEffect: vi.fn(() => Promise.resolve({ payload: 'auraOfVitality-popup' })),
  applyDeathWardEffect: vi.fn(() => Promise.resolve({ payload: 'deathWard-popup' })),
  applyHeroism: vi.fn(() => Promise.resolve({ payload: 'heroism-popup' })),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve({ payload: 'stoneSkin-popup' })),
  handleSanctuary: vi.fn(() => Promise.resolve({ payload: 'sanctuary-popup' })),
}));

vi.mock('../../services/rules/features/greaterRestorationService.js', () => ({
  confirmGreaterRestoration: vi.fn(),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve({ payload: 'removeCurse-popup' })),
}));

vi.mock('../../services/rules/features/regenerateService.js', () => ({
  confirmRegenerate: vi.fn(() => Promise.resolve({ payload: 'regenerate-popup' })),
}));

vi.mock('../../services/rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(() => Promise.resolve({ payload: 'foresight-popup' })),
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
  triggerBanishment: vi.fn(() => Promise.resolve({ payload: 'banishment-popup' })),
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
  triggerRevivify: vi.fn(() => Promise.resolve({ payload: 'revivify-popup' })),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  applyPolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  // Configurable per test — the settle's ok/reason IS the unit under test now
  // (the honest-refusal faces pin the exact payload per reason).
  applyAnimalShapes: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve({ payload: 'true-polymorph-popup' })),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(async (spell, metaCtx) => ({
    modifiedSpell: spell,
    metaCtx: { ...metaCtx },
    slotConsumed: false,
    freeCastUsed: false,
  })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase(), 'goblin a', 'goblin b']),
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

// ── Factories ──────────────────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    casting_time: '1 Action',
    range: '150 ft.',
    ...overrides,
  };
}

function renderFlow(playerStats = makePlayerStats()) {
  const setPopupHtml = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats,
      campaignName: 'test-campaign',
      onExecute: vi.fn(),
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml,
    })
  );
  return { result, setPopupHtml };
}

// Gate a spell and drive the Animal Shapes machine to the beast-picker stage:
// gate → target-select opens the stage-2 popup, whose choice lands in beast-confirm.
async function openAnimalShapesBeastPicker(result, casterName = 'Goblin A') {
  await act(async () => {
    await result.current.gateMetamagic(makeSpell({ name: 'Animal Shapes', level: 8 }));
  });
  await act(async () => {
    await result.current.handleAnimalShapesTargetConfirm([casterName]);
  });
}

// ── True Polymorph — path-storage on the open machine ─────────────────────────

describe('useSpellMetamagicFlow — multi-stage path storage (True Polymorph)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('path-select persists the chosen path on the still-open pending machine', async () => {
    const { result } = renderFlow();

    await act(async () => {
      await result.current.gateMetamagic(makeSpell({ name: 'True Polymorph', level: 9 }));
    });
    expect(result.current.pendingTruePolymorph).not.toBeNull();

    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('creature_to_creature');
    });

    // Machine stays open, remembering the path for the terminal target-confirm:
    // the creature picker's guard keys off this exact field, so a dropped
    // persist would strand the caster after path-select.
    expect(result.current.pendingTruePolymorph).not.toBeNull();
    expect(result.current.pendingTruePolymorph.path).toBe('creature_to_creature');
  });
});

// ── Animal Shapes — stage-2→3 handoff ─────────────────────────────────────────

describe('useSpellMetamagicFlow — Animal Shapes beast-picker handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('beast-confirm threads the beast map to applyAnimalShapes and surfaces a no_targets refusal as an honest automation_info popup', async () => {
    vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: false, reason: 'no_targets' });
    const { result, setPopupHtml } = renderFlow();

    await openAnimalShapesBeastPicker(result);
    // Stage-arrival proof for the handoff chain (beast-confirm has no pending
    // guard, so without this the test could pass vacuously). Full popup payload
    // authority — casterName/spellLevel/maxCR — is pinned by confirm-payloads.
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'animal_shapes_target_selection',
      targets: ['Goblin A'],
    }));

    // Scope the zero-write census to the beast-confirm press itself.
    vi.mocked(setRuntimeValue).mockClear();
    await act(async () => {
      await result.current.handleAnimalShapesBeastConfirm({ 'Goblin A': 'Wolf' });
    });

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(applyAnimalShapes).toHaveBeenCalledWith(expect.objectContaining({
      targetBeastMap: { 'Goblin A': 'Wolf' },
      casterName: 'TestSorcerer',
      campaignName: 'test-campaign',
    }));
    // The refusal SURFACES (owner ruling 2026-12-19, :1123 sibling extension):
    // the picker is REPLACED by the automation_info popup carrying the
    // service's own reason mapped to the landed-twin copy — never a silent
    // close, never a stuck picker.
    expect(setPopupHtml).toHaveBeenLastCalledWith({
      type: 'automation_info',
      name: 'Animal Shapes',
      description: 'No allies were selected — the transformation was not applied. Choose at least one ally to transform.',
    });
    // Zero state writes on the refusal path.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('aggregate refusal ({ok:false, results}) surfaces the not-in-combat remedial copy', async () => {
    // The service's aggregate shape: per-target causes are no_target, so the
    // remedial mirrors the shared not-in-combat step (landed-twin copy).
    vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: false, results: [{ ok: false, reason: 'no_target' }] });
    const { result, setPopupHtml } = renderFlow();

    await openAnimalShapesBeastPicker(result);

    await act(async () => {
      await result.current.handleAnimalShapesBeastConfirm({ 'Goblin A': 'Wolf' });
    });

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenLastCalledWith({
      type: 'automation_info',
      name: 'Animal Shapes',
      description: 'One or more allies could not be transformed. Add them to the initiative tracker first.',
    });
  });

  it('accepted apply still tears the picker down (setPopupHtml(null))', async () => {
    vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: true });
    const { result, setPopupHtml } = renderFlow();

    await openAnimalShapesBeastPicker(result);

    await act(async () => {
      await result.current.handleAnimalShapesBeastConfirm({ 'Goblin A': 'Wolf' });
    });

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenLastCalledWith(null);
    expect(setPopupHtml).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'automation_info' }));
  });
});
