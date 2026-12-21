// @maintained-by-ai 2026-12-13 — action-handler wiring lane: popup-confirm dispatch args, SoF cast threading, prepared-spell cap writes, latch-reset gate, sheet event listeners
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import CharSheet from './CharSheet';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import rulesFactory from '../../services/rules/rulesFactory.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { confirmPolymorphTransform } from '../../services/automation/handlers/spells/polymorphService.js';
import { confirmShapechangeTransform } from '../../services/automation/handlers/spells/shapechangeService.js';
import { applyAnimalShapes } from '../../services/automation/handlers/spells/animalShapesService.js';
import { confirmTruePolymorphTransform, applyObjectTransform } from '../../services/automation/handlers/spells/truePolymorphService.js';
import { applyShieldOfFaith } from '../../services/automation/handlers/shieldOfFaithHandler.js';

import {
  createMockStore,
  createDefaultProps,
  createMockPlayerStats,
  createSharedPopupReturnValue,
  resetTestState,
  setPopup,
} from './CharSheet.test-utils';

// ---------------------------------------------------------------------------
// Mocks — child components
// ---------------------------------------------------------------------------

vi.mock('./char-summary/CharSummary.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-summary"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharAbilities.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-abilities"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharActions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-actions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharInventory.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-inventory"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharReactions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-reactions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharSpecialActions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-special-actions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharCharacterAdvancement.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-character-advancement"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./char-spells/CharSpells.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-spells"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

// ---------------------------------------------------------------------------
// Mocks — services
// ---------------------------------------------------------------------------

vi.mock('../../services/automation/handlers/shieldOfFaithHandler.js', () => ({
  applyShieldOfFaith: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraComboEffects.js', () => ({
  computeAuraComboEffects: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn().mockReturnValue({
    attackAdvantageCount: 0,
    attackDisadvantageCount: 0,
    autoReroll: false,
    autoRerollCondition: null,
    autoRerollBonus: null,
    cannotAct: false,
    autoRerollForSaves: false,
    strokeOfLuck: false,
  }),
  getNetAttackMode: vi.fn().mockReturnValue('normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn().mockReturnValue({ creatures: [] }),
  loadCombatSummary: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => expr),
}));

vi.mock('../../services/automation/handlers/buffs/protectionFromEvilAndGoodHandler.js', () => ({
  isCreatureWarded: vi.fn().mockReturnValue(false),
}));

vi.mock('../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
  getHolyAuraTargets: vi.fn().mockReturnValue(false),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn().mockReturnValue(null),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
  getSuperiorityDice: vi.fn().mockReturnValue(0),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({
  activateWildShape: vi.fn().mockResolvedValue(undefined),
}));

// Q14 (#696 family): the four confirm services' settles are READ by the host
// (refusal surfacing) — every mock must return the service's real {ok} object,
// never undefined (the W13a contract-shape law).
vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  confirmPolymorphTransform: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
  confirmShapechangeTransform: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn().mockResolvedValue({ ok: true, results: [] }),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  confirmTruePolymorphTransform: vi.fn().mockResolvedValue({ ok: true }),
  // Contract shape (W13a): the host reads the settle — the mock must return
  // the service's real {ok} object, never undefined.
  applyObjectTransform: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('./DiceRollResult.jsx', () => ({
  default: vi.fn(({ name }) => (
    <div data-testid="dice-roll-result"><span>{name || 'dice'}</span></div>
  )),
}));

vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="secondary-target-modal">modal</div>),
}));

vi.mock('./modals/PolymorphSelectionModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="polymorph-selection-modal">modal</div>),
}));

vi.mock('./modals/AnimalShapesSelectionModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="animal-shapes-selection-modal">modal</div>),
}));

vi.mock('./modals/ObjectTransformModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="object-transform-modal">modal</div>),
}));

vi.mock('../common/popup.jsx', () => ({
  default: vi.fn(({ children }) => <div data-testid="popup">{children}</div>),
}));

vi.mock('../common/AttackResultPopup.jsx', () => ({
  default: vi.fn((props) => (
    <div data-testid="attack-result-popup">
      <span>{props.popupHtml?.name || 'Attack'}</span>
    </div>
  )),
}));

// ---------------------------------------------------------------------------
// Mocks — hooks
// ---------------------------------------------------------------------------

const mockStore = createMockStore();
const sharedPopupReturnValue = createSharedPopupReturnValue();

vi.mock('../../hooks/combat/useSharedPopup.js', () => {
  const mockFn = vi.fn();
  mockFn.mockImplementation(() => {
    return { ...sharedPopupReturnValue, Provider: ({ children }) => children };
  });
  return { default: mockFn };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => mockStore),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop, _camp) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn((_key, _prop, _val, _camp) => mockStore.set(`${_key}:${_prop}`, _val)),
  useRuntimeValue: vi.fn((key, prop) => {
    if (prop === 'exhaustionLevel') return 0;
    if (prop === 'activeConditions' || prop === 'targetEffects') return [];
    // activeBuffs reads the store (with the same [] fallback) so tests can arm
    // the raging lane (a damageBonusExpression buff -> isRaging) when pinning
    // the fanaticalFocusUsed latch reset gate.
    if (prop === 'activeBuffs') return mockStore.get(`${key}:activeBuffs`) ?? [];
    const defaults = {
      bardicInspirationGrantedBy: 'unknown',
      indomitableUses: 0,
      bardicInspirationUses: 0,
      secondWindUses: 0,
      superiorityDice: 0,
      psionicEnergy: 0,
    };
    const def = Object.prototype.hasOwnProperty.call(defaults, prop) ? defaults[prop] : null;
    return mockStore.get(`${key}:${prop}`) ?? def;
  }),
}));

vi.mock('../../services/rules/rulesFactory.js', () => ({
  default: {
    getPlayerStats: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const CAMPAIGN = 'test-campaign';
const CHARACTER = 'Test Character';
const BEAST = { name: 'Giant Eagle', cr: 1 };
// Deliberately NOT equal to CAMPAIGN: popup-threaded handlers receive the
// popup's campaignName while props-threaded handlers (Animal Shapes, Shield of
// Faith) receive the component's. Identical values would let a mutant swap the
// two sources silently.
const POPUP_CAMPAIGN = 'popup-campaign';

let stats;
let props;

const renderSheet = async () => {
  render(<CharSheet {...props} />);
  await waitFor(() => {
    expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
  });
};

// Returns the props of the most recent render of a mocked modal component.
const lastModalProps = async (path) => {
  const { default: Modal } = await import(path);
  return Modal.mock.calls.at(-1)[0];
};

beforeEach(() => {
  resetTestState(sharedPopupReturnValue);
  mockStore.clear();
  stats = createMockPlayerStats();
  vi.mocked(rulesFactory.getPlayerStats).mockImplementation(() => Promise.resolve(stats));
  // resetTestState's clearAllMocks keeps mockReturnValue/mockResolvedValue
  // (leak class): re-baseline every mid-test-overridable stub here.
  vi.mocked(applyShieldOfFaith).mockResolvedValue(null);
  vi.mocked(applyObjectTransform).mockResolvedValue({ ok: true });
  // Q14: the four confirm services are mid-test-overridable in the refusal
  // tests below — re-baseline their {ok:true} contract shape every test.
  vi.mocked(confirmPolymorphTransform).mockResolvedValue({ ok: true });
  vi.mocked(confirmShapechangeTransform).mockResolvedValue({ ok: true });
  vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: true, results: [] });
  vi.mocked(confirmTruePolymorphTransform).mockResolvedValue({ ok: true });
  // B4-6d: the cast-event stamp's round source (getCombatSummary) is
  // mid-test-overridable in the B4-6d describe below — re-baseline the
  // factory default every test (same leak class as the stubs above).
  vi.mocked(getCombatSummary).mockReturnValue({ creatures: [] });
  props = createDefaultProps();
});

// ---------------------------------------------------------------------------
// Tests — shape-change popup confirms dispatch to their services
// ---------------------------------------------------------------------------

describe('shape-change popup confirms dispatch to their services', () => {
  // Wild Shape confirm is NOT restated here — CharSheet.wild-shape-chooser.test.jsx
  // owns it stronger (exact shape_shift buff stamp + these same
  // activateWildShape args + popup close).
  it.each([
    {
      label: 'Polymorph',
      popupHtml: {
        type: 'polymorph_select',
        maxCR: 4,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Polymorph' },
        spellLevel: 5,
        campaignName: POPUP_CAMPAIGN,
      },
      service: confirmPolymorphTransform,
      expectedArgs: () => [{
        targetName: 'Ally One',
        beast: BEAST,
        casterName: CHARACTER,
        spell: { name: 'Polymorph' },
        spellLevel: 5,
        playerStats: stats,
        campaignName: POPUP_CAMPAIGN,
      }],
    },
    {
      label: 'Shapechange',
      popupHtml: {
        type: 'shapechange_select',
        maxCR: 9,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        formChange: true,
        campaignName: POPUP_CAMPAIGN,
      },
      service: confirmShapechangeTransform,
      expectedArgs: () => [{
        targetName: 'Ally One',
        form: BEAST,
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        playerStats: stats,
        campaignName: POPUP_CAMPAIGN,
        formChange: true,
      }],
    },
    {
      // Negative leg of the !! coercion: a popup without formChange must
      // forward false, not true/undefined.
      label: 'Shapechange without formChange',
      popupHtml: {
        type: 'shapechange_select',
        maxCR: 9,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        campaignName: POPUP_CAMPAIGN,
      },
      service: confirmShapechangeTransform,
      expectedArgs: () => [{
        targetName: 'Ally One',
        form: BEAST,
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        playerStats: stats,
        campaignName: POPUP_CAMPAIGN,
        formChange: false,
      }],
    },
    {
      label: 'True Polymorph',
      popupHtml: {
        type: 'true_polymorph_select',
        maxCR: 13,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'True Polymorph' },
        spellLevel: 9,
        campaignName: POPUP_CAMPAIGN,
      },
      service: confirmTruePolymorphTransform,
      // Default mode when the popup carries none.
      expectedArgs: () => [{
        targetName: 'Ally One',
        creature: BEAST,
        casterName: CHARACTER,
        spell: { name: 'True Polymorph' },
        spellLevel: 9,
        playerStats: stats,
        campaignName: POPUP_CAMPAIGN,
        mode: 'creature_to_creature',
      }],
    },
  ])('confirming $label closes the popup once and calls the transform service', async ({ popupHtml, service, expectedArgs }) => {
    setPopup(sharedPopupReturnValue, popupHtml);
    await renderSheet();

    const modalProps = await lastModalProps('./modals/PolymorphSelectionModal.jsx');
    await act(async () => { await modalProps.onConfirm(BEAST); });

    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(...expectedArgs());
    // Success path (Q14): the {ok:true} settle surfaces NOTHING — the ONLY
    // popup call is the modal's own close. The refusal leg is pinned in the
    // Q14 refusal-surface describe below.
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(null);
  });

  it('confirming Animal Shapes clears the popup and applies the target-beast map', async () => {
    const targetBeastMap = { 'Ally One': BEAST };
    // The popup carries its own campaignName, but this handler threads the
    // COMPONENT's campaign prop — the distinct POPUP_CAMPAIGN value proves it.
    setPopup(sharedPopupReturnValue, {
      type: 'animal_shapes_target_selection',
      targets: [{ name: 'Ally One' }],
      maxCR: 4,
      campaignName: POPUP_CAMPAIGN,
    });
    await renderSheet();

    const modalProps = await lastModalProps('./modals/AnimalShapesSelectionModal.jsx');
    await act(async () => { await modalProps.onConfirm(targetBeastMap); });

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(applyAnimalShapes).toHaveBeenCalledWith({
      targetBeastMap,
      casterName: CHARACTER,
      spell: { name: 'Animal Shapes', level: 8 },
      playerStats: stats,
      campaignName: CAMPAIGN,
    });
    // Success path (Q14): the {ok:true} settle surfaces NOTHING — the handler's
    // own close is the ONLY popup call.
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(null);
  });

  it('confirming an object transform falls back to the caster as target', async () => {
    const spell = { name: 'True Polymorph' };
    // popupHtml carries no targetName — the caster must be used instead.
    setPopup(sharedPopupReturnValue, {
      type: 'true_polymorph_object',
      casterName: CHARACTER,
      spell,
      campaignName: POPUP_CAMPAIGN,
    });
    await renderSheet();

    const modalProps = await lastModalProps('./modals/ObjectTransformModal.jsx');
    await act(async () => { await modalProps.onConfirm('statue'); });

    expect(applyObjectTransform).toHaveBeenCalledTimes(1);
    expect(applyObjectTransform).toHaveBeenCalledWith({
      targetName: CHARACTER,
      objectType: 'statue',
      casterName: CHARACTER,
      spell,
      campaignName: POPUP_CAMPAIGN,
      playerStats: stats,
    });
    // Success path (W13a): the ONLY popup call is the modal's own close —
    // a successful transform must never surface a failure popup.
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(null);
  });

  it('a refused object transform ({ok:false, no_target}) surfaces the failure popup (W13a)', async () => {
    const spell = { name: 'True Polymorph' };
    setPopup(sharedPopupReturnValue, {
      type: 'true_polymorph_object',
      targetName: 'Ally One',
      casterName: CHARACTER,
      spell,
      campaignName: POPUP_CAMPAIGN,
    });
    vi.mocked(applyObjectTransform).mockResolvedValue({ ok: false, reason: 'no_target' });
    await renderSheet();

    const modalProps = await lastModalProps('./modals/ObjectTransformModal.jsx');
    await act(async () => { await modalProps.onConfirm('statue'); });

    // The refusal is the service's (the host does not pre-check combat); the
    // host's job is to SURFACE the {ok:false} settle — the lane's refusal idiom.
    expect(applyObjectTransform).toHaveBeenCalledTimes(1);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(null);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'True Polymorph',
      description: 'Ally One is not in combat — the transformation was not applied. Add them to the initiative tracker first.',
    });
    // Honest-copy law: the surfaced copy never claims the transform happened.
    const refusalCall = sharedPopupReturnValue.setPopupHtml.mock.calls
      .find(([payload]) => payload?.type === 'automation_info');
    expect(refusalCall[0].description).not.toMatch(/transformed/i);
  });
});

// ---------------------------------------------------------------------------
// Tests — Q14 (#696 family): confirm-handler refusal surfacing. Each of the
// four confirm handlers must surface the services' {ok:false} settles as an
// automation_info popup with honest copy + remedial step (the Grapple / W13a
// idiom) — never a silent drop. Every refusal reason the service contract
// declares is pinned to its exact popup payload.
// ---------------------------------------------------------------------------

describe('confirm-handler refusals surface as automation_info popups (Q14 #696 family)', () => {
  it.each([
    {
      label: 'Polymorph transform (no_target)',
      popupHtml: {
        type: 'polymorph_select',
        maxCR: 4,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Polymorph' },
        spellLevel: 5,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmPolymorphTransform,
      refusal: { ok: false, reason: 'no_target' },
      expectedPopup: {
        type: 'automation_info',
        name: 'Polymorph',
        description: 'Ally One is not in combat — the transformation was not applied. Add them to the initiative tracker first.',
      },
    },
    {
      label: 'Shapechange transform (no_target)',
      popupHtml: {
        type: 'shapechange_select',
        maxCR: 9,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmShapechangeTransform,
      refusal: { ok: false, reason: 'no_target' },
      expectedPopup: {
        type: 'automation_info',
        name: 'Shapechange',
        description: 'Ally One is not in combat — the transformation was not applied. Add them to the initiative tracker first.',
      },
    },
    {
      label: 'Shapechange form change (not_shapechanged)',
      popupHtml: {
        type: 'shapechange_select',
        maxCR: 9,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'Shapechange' },
        spellLevel: 9,
        formChange: true,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmShapechangeTransform,
      refusal: { ok: false, reason: 'not_shapechanged' },
      expectedPopup: {
        type: 'automation_info',
        name: 'Shapechange',
        description: 'Ally One is not transformed — the form change was not applied. Cast Shapechange on them first.',
      },
    },
    {
      label: 'Animal Shapes cast (no_targets)',
      popupHtml: {
        type: 'animal_shapes_target_selection',
        targets: [{ name: 'Ally One' }],
        maxCR: 4,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/AnimalShapesSelectionModal.jsx',
      confirmArg: { 'Ally One': BEAST },
      service: applyAnimalShapes,
      refusal: { ok: false, reason: 'no_targets' },
      expectedPopup: {
        type: 'automation_info',
        name: 'Animal Shapes',
        description: 'No allies were selected — the transformation was not applied. Choose at least one ally to transform.',
      },
    },
    {
      label: 'Animal Shapes aggregate refusal',
      popupHtml: {
        type: 'animal_shapes_target_selection',
        targets: [{ name: 'Ally One' }],
        maxCR: 4,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/AnimalShapesSelectionModal.jsx',
      confirmArg: { 'Ally One': BEAST },
      service: applyAnimalShapes,
      refusal: { ok: false, results: [{ ok: false, reason: 'no_target' }] },
      expectedPopup: {
        type: 'automation_info',
        name: 'Animal Shapes',
        description: 'One or more allies could not be transformed. Add them to the initiative tracker first.',
      },
    },
    {
      label: 'True Polymorph transform (no_target)',
      popupHtml: {
        type: 'true_polymorph_select',
        maxCR: 13,
        targetName: 'Ally One',
        casterName: CHARACTER,
        spell: { name: 'True Polymorph' },
        spellLevel: 9,
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmTruePolymorphTransform,
      refusal: { ok: false, reason: 'no_target' },
      expectedPopup: {
        type: 'automation_info',
        name: 'True Polymorph',
        description: 'Ally One is not in combat — the transformation was not applied. Add them to the initiative tracker first.',
      },
    },
    {
      label: 'True Polymorph object_into_creature summon (no_combat)',
      popupHtml: {
        type: 'true_polymorph_select',
        maxCR: 9,
        casterName: CHARACTER,
        spell: { name: 'True Polymorph' },
        spellLevel: 9,
        mode: 'object_into_creature',
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmTruePolymorphTransform,
      refusal: { ok: false, reason: 'no_combat' },
      expectedPopup: {
        type: 'automation_info',
        name: 'True Polymorph',
        description: 'No combat is active — the creature was not summoned. Start combat first.',
      },
    },
    {
      label: 'True Polymorph object_into_creature summon (no_monster)',
      popupHtml: {
        type: 'true_polymorph_select',
        maxCR: 9,
        casterName: CHARACTER,
        spell: { name: 'True Polymorph' },
        spellLevel: 9,
        mode: 'object_into_creature',
        campaignName: POPUP_CAMPAIGN,
      },
      modalPath: './modals/PolymorphSelectionModal.jsx',
      confirmArg: BEAST,
      service: confirmTruePolymorphTransform,
      refusal: { ok: false, reason: 'no_monster' },
      expectedPopup: {
        type: 'automation_info',
        name: 'True Polymorph',
        description: 'The chosen creature form could not be found — the creature was not summoned. Choose a different form.',
      },
    },
  ])('a refused $label surfaces the failure popup', async ({ popupHtml, modalPath, confirmArg, service, refusal, expectedPopup }) => {
    setPopup(sharedPopupReturnValue, popupHtml);
    vi.mocked(service).mockResolvedValue(refusal);
    await renderSheet();

    const modalProps = await lastModalProps(modalPath);
    await act(async () => { await modalProps.onConfirm(confirmArg); });

    // The refusal is the service's (the host does not pre-check); the host's
    // job is to SURFACE the {ok:false} settle — the lane's refusal idiom.
    expect(service).toHaveBeenCalledTimes(1);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(null);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenCalledWith(expectedPopup);
    // Honest-copy law: the surfaced copy never claims the action happened.
    const refusalCall = sharedPopupReturnValue.setPopupHtml.mock.calls
      .find(([payload]) => payload?.type === 'automation_info');
    expect(refusalCall[0].description).not.toMatch(/was applied\.|has been applied/);
  });
});

// ---------------------------------------------------------------------------
// Tests — Animal Shapes cast-event stamp (B4-6d — PP169/#398 Wave 19, the
// B4-6c follow-on #1): the CharSheet CAST face (handleAnimalShapesBeastConfirm
// → applyAnimalShapes) stamps the campaign lastSpellCast record ONLY on the
// {ok:true} proceeding face — the {ok:false} no_targets / aggregate-refusal
// faces stamp NOTHING (B3-3's honest-refusal boundary). The gate-confirm
// opener stamps nothing either (pinned in useSpellMetamagicFlow.animal-shapes-
// replace.test.js — a Cancel after the opener must leave no phantom record).
// ---------------------------------------------------------------------------

describe('Animal Shapes cast-event stamp (B4-6d)', () => {
  const castEventWrites = () => vi.mocked(setRuntimeValue).mock.calls.filter((c) => c[1] === 'lastSpellCast');

  const confirmBeastSelection = async () => {
    setPopup(sharedPopupReturnValue, {
      type: 'animal_shapes_target_selection',
      targets: [{ name: 'Ally One' }],
      maxCR: 4,
      campaignName: POPUP_CAMPAIGN,
    });
    await renderSheet();
    const modalProps = await lastModalProps('./modals/AnimalShapesSelectionModal.jsx');
    await act(async () => { await modalProps.onConfirm({ 'Ally One': BEAST }); });
  };

  it('the {ok:true} proceeding face stamps the campaign lastSpellCast record with the cached-board round', async () => {
    vi.mocked(getCombatSummary).mockReturnValue({ creatures: [], round: 7 });
    await confirmBeastSelection();

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    // Exactly ONE campaign cast record, the #789 shape, carrying the SYNC
    // cached-board round (7, the override's) — the Mage Slayer gate
    // (reactionDamageHandler gateNearbySpellCast) now sees the cast.
    expect(castEventWrites()).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: CHARACTER, spellName: 'Animal Shapes', round: 7, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]]);
  });

  it('a cold board cache degrades the stamped round to 1 (the sync cached-board read never fetches)', async () => {
    vi.mocked(getCombatSummary).mockReturnValue(null);
    await confirmBeastSelection();

    const writes = castEventWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0][2].round).toBe(1);
  });

  it('the {ok:false} no_targets face stamps NOTHING (B3-3 honest-refusal boundary)', async () => {
    vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: false, reason: 'no_targets' });
    await confirmBeastSelection();

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(castEventWrites()).toHaveLength(0);
  });

  it('the {ok:false} aggregate-refusal face stamps NOTHING (B3-3 honest-refusal boundary)', async () => {
    vi.mocked(applyAnimalShapes).mockResolvedValue({ ok: false, results: [{ ok: false, reason: 'no_target' }] });
    await confirmBeastSelection();

    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(castEventWrites()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — Shield of Faith target selection dispatch
// ---------------------------------------------------------------------------

describe('Shield of Faith target selection', () => {
  it('casts on the selected target and shows the result popup, closing when the cast fails', async () => {
    // The cast threads the COMPONENT's campaign prop (the popup payload
    // carries none) — a value distinct from CAMPAIGN proves that source.
    const SOF_CAMPAIGN = 'sheet-campaign';
    props = createDefaultProps({ campaignName: SOF_CAMPAIGN });
    const popupHtml = {
      type: 'shield_of_faith_target_selection',
      creatureTargets: ['Ally One', 'Ally Two'],
      duration: 'Concentration, up to 1 minute',
      range: '60 feet',
    };
    const resultPayload = { type: 'automation_info', name: 'Shield of Faith' };
    vi.mocked(applyShieldOfFaith).mockResolvedValue({ payload: resultPayload });
    setPopup(sharedPopupReturnValue, popupHtml);
    await renderSheet();

    const modalProps = await lastModalProps('./modals/shared/SecondaryTargetModal.jsx');
    await act(async () => { await modalProps.onTargetSelected('Ally One'); });

    expect(applyShieldOfFaith).toHaveBeenCalledTimes(1);
    expect(applyShieldOfFaith).toHaveBeenCalledWith({
      name: 'Shield of Faith',
      spell: { duration: popupHtml.duration, range: popupHtml.range },
      automation: { type: 'shield_of_faith' },
    }, stats, SOF_CAMPAIGN, null, ['Ally One']);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenLastCalledWith(resultPayload);

    // Failed cast (no result) closes the popup instead of showing a payload.
    vi.mocked(applyShieldOfFaith).mockResolvedValue(null);
    await act(async () => { await modalProps.onTargetSelected('Ally Two'); });
    expect(applyShieldOfFaith).toHaveBeenCalledTimes(2);
    expect(applyShieldOfFaith).toHaveBeenLastCalledWith({
      name: 'Shield of Faith',
      spell: { duration: popupHtml.duration, range: popupHtml.range },
      automation: { type: 'shield_of_faith' },
    }, stats, SOF_CAMPAIGN, null, ['Ally Two']);
    expect(sharedPopupReturnValue.setPopupHtml).toHaveBeenLastCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// Tests — prepared spells toggle (respecting the max prepared cap)
// ---------------------------------------------------------------------------

describe('handleTogglePreparedSpells', () => {
  it('toggles preparation in the runtime store and refuses past the max prepared cap', async () => {
    stats = createMockPlayerStats({
      spellAbilities: {
        spells: [{ name: 'Fireball', prepared: '' }, { name: 'Shield', prepared: 'Prepared' }],
        maxPreparedSpells: 1,
      },
    });
    vi.mocked(rulesFactory.getPlayerStats).mockImplementation(() => Promise.resolve(stats));
    mockStore.set(`${CHARACTER}:preparedSpells`, ['Shield']);
    await renderSheet();

    const toggle = async (spellName) => {
      const modalProps = await lastModalProps('./char-spells/CharSpells.jsx');
      await act(async () => { modalProps.handleTogglePreparedSpells(spellName); });
    };
    const passedSpells = async () => {
      const modalProps = await lastModalProps('./char-spells/CharSpells.jsx');
      return modalProps.playerStats.spellAbilities.spells;
    };

    // Cap already reached (Shield prepared, max 1) — Fireball stays unprepared.
    await toggle('Fireball');
    expect(mockStore.get(`${CHARACTER}:preparedSpells`)).toEqual(['Shield']);
    expect((await passedSpells()).find(s => s.name === 'Fireball').prepared).toBe('');

    // Unprepare Shield — store clears, making room.
    await toggle('Shield');
    expect(mockStore.get(`${CHARACTER}:preparedSpells`)).toEqual([]);
    expect((await passedSpells()).find(s => s.name === 'Shield').prepared).toBe('');

    // Fireball now fits under the cap and becomes prepared.
    await toggle('Fireball');
    expect(mockStore.get(`${CHARACTER}:preparedSpells`)).toEqual(['Fireball']);
    expect((await passedSpells()).find(s => s.name === 'Fireball').prepared).toBe('Prepared');
    // Mock store keys ignore campaignName, and the hitPoints publish effect
    // re-fires on every stats change — census the preparedSpells writes only,
    // with full 4-arg shape.
    const preparedWrites = vi.mocked(setRuntimeValue).mock.calls.filter(([, prop]) => prop === 'preparedSpells');
    expect(preparedWrites).toEqual([
      [CHARACTER, 'preparedSpells', ['Shield'], CAMPAIGN],
      [CHARACTER, 'preparedSpells', [], CAMPAIGN],
      [CHARACTER, 'preparedSpells', ['Fireball'], CAMPAIGN],
    ]);
  });
});

// ---------------------------------------------------------------------------
// Tests — runtime sync effects
// ---------------------------------------------------------------------------

describe('runtime sync on load', () => {
  it('publishes hitPoints to the runtime store and writes ZERO latch reset when fanaticalFocusUsed was never consumed', async () => {
    await renderSheet();

    await waitFor(() => {
      // Canonical engine shape: the engine's hitPoints IS the max HP number,
      // and the publish effect forwards it verbatim.
      expect(mockStore.get(`${CHARACTER}:hitPoints`)).toBe(40);
    });
    // Store keys ignore campaignName — pin the full 4-arg publish call.
    expect(setRuntimeValue).toHaveBeenCalledWith(CHARACTER, 'hitPoints', 40, CAMPAIGN);
    // Write-only-if-changed gate: absence already means "latch unused" to every
    // reader, so opening a fresh sheet must NOT seed the paladin-flavored key
    // into the bucket (the old unconditional false POST ghosted it onto every
    // non-barbarian character — improve fanatical-focus-latch-reset-gate).
    expect(mockStore.get(`${CHARACTER}:fanaticalFocusUsed`)).toBeUndefined();
    expect(setRuntimeValue).not.toHaveBeenCalledWith(CHARACTER, 'fanaticalFocusUsed', false, CAMPAIGN);
  });

  it('clears a consumed fanaticalFocusUsed latch when the sheet opens outside rage (rearms the reroll lane)', async () => {
    mockStore.set(`${CHARACTER}:fanaticalFocusUsed`, true);
    await renderSheet();

    await waitFor(() => {
      expect(setRuntimeValue).toHaveBeenCalledWith(CHARACTER, 'fanaticalFocusUsed', false, CAMPAIGN);
    });
    expect(mockStore.get(`${CHARACTER}:fanaticalFocusUsed`)).toBe(false);
  });

  it('holds a consumed fanaticalFocusUsed latch while raging (once-per-rage)', async () => {
    mockStore.set(`${CHARACTER}:fanaticalFocusUsed`, true);
    mockStore.set(`${CHARACTER}:activeBuffs`, [{ damageBonusExpression: '2d6' }]);
    await renderSheet();

    // Gate the negative leg: hitPoints is published by the PARENT (CharSheet)
    // effect of the same commit that mounts CharSheetContent, and React flushes
    // child passive effects before parent ones — so hitPoints in the store
    // proves the latch-reset effect (CharSheetContent) has already run.
    // Without the gate, a late-flushing effect would let a broken raging guard
    // pass the "no write" assertions below vacuously.
    await waitFor(() => {
      expect(mockStore.get(`${CHARACTER}:hitPoints`)).toBe(40);
    });
    expect(mockStore.get(`${CHARACTER}:fanaticalFocusUsed`)).toBe(true);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(CHARACTER, 'fanaticalFocusUsed', false, CAMPAIGN);
  });
});

// ---------------------------------------------------------------------------
// Tests — counterspell / dispel magic save-result popups
// ---------------------------------------------------------------------------

describe('counterspell and dispel magic save-result events', () => {
  it('updates the popup from counterspell and dispel events, ignoring irrelevant ones', async () => {
    // FLAKE WATCH #4 fix (#216: lastCall undefined in full-suite, green isolated).
    // CharSheet returns null until its async playerStats load resolves, so
    // CharSheetContent — the only component in this mocked tree that registers
    // these window listeners — mounts in a scheduler-driven render outside act.
    // renderSheet()'s waitFor resolves on the commit's DOM mutation, which can
    // land BEFORE the passive-effect flush that calls window.addEventListener;
    // under full-suite contention the synchronous dispatch below then hits zero
    // listeners and the call log stays empty (scratch repro: 1 lost dispatch per
    // 400 rounds unprompted, more under CPU oversubscription; gated pattern:
    // 0/100). Causal gate (fix#152 idiom): wait for the registrations
    // themselves before dispatching. All assertions below are unchanged.
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    await renderSheet();
    await waitFor(() => {
      const registered = addEventListenerSpy.mock.calls.map(([type]) => type);
      expect(registered).toContain('counterspell-save-result');
      expect(registered).toContain('spell-result');
    });
    addEventListenerSpy.mockRestore();

    const setPopupHtml = sharedPopupReturnValue.setPopupHtml;

    window.dispatchEvent(new CustomEvent('counterspell-save-result', {
      detail: {
        attackerName: 'Goblin Boss',
        spellName: 'Fireball',
        saveDc: 15,
        spellResult: 'fails',
        counterspellResult: 'counterspell fails',
      },
    }));
    // Full-shape pins: exactly {type, name, description} — no extra/missing keys.
    expect(setPopupHtml).toHaveBeenLastCalledWith({
      type: 'automation_info',
      name: 'Counterspell',
      description: "Goblin Boss's 'Fireball' counterspell fails — Goblin Boss fails their CON save (DC 15).",
    });

    // Events missing required fields or aimed at another caster must not touch the popup.
    const callsWithoutPopup = setPopupHtml.mock.calls.length;
    window.dispatchEvent(new CustomEvent('counterspell-save-result', {
      detail: { spellName: 'Fireball', saveDc: 15 },
    }));
    window.dispatchEvent(new CustomEvent('spell-result', {
      detail: { casterName: 'Someone Else', targetName: 'Ally One', checkBonus: 7, targetDC: 13, total: 15, checkFailed: false },
    }));
    expect(setPopupHtml).toHaveBeenCalledTimes(callsWithoutPopup);

    window.dispatchEvent(new CustomEvent('spell-result', {
      detail: { casterName: CHARACTER, targetName: 'Goblin Boss', checkBonus: 7, targetDC: 13, total: 15, checkFailed: false },
    }));
    expect(setPopupHtml).toHaveBeenLastCalledWith({
      type: 'automation_info',
      name: 'Dispel Magic',
      description: 'Goblin Boss: ability check 15 (+7) vs DC 13 — spell ended.',
    });

    // CLA-322 negative leg: a failed check flips both the total/sign math and
    // the outcome phrase.
    window.dispatchEvent(new CustomEvent('spell-result', {
      detail: { casterName: CHARACTER, targetName: 'Goblin Boss', checkBonus: 1, targetDC: 18, total: 11, checkFailed: true },
    }));
    expect(setPopupHtml).toHaveBeenLastCalledWith({
      type: 'automation_info',
      name: 'Dispel Magic',
      description: 'Goblin Boss: ability check 11 (+1) vs DC 18 — failed, spell not stopped.',
    });
  });
});
