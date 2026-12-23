// @maintained-by-ai 2026-12-10
// Guard ownership for the useSpellMetamagicFlow exposed surface: every
// confirm/skip/two-stage handler must be a side-effect-free no-op when
// invoked WITHOUT pending state (misfire protection). A misfired handler must
// not dispatch (onExecute/executeHandler), pay (prepareSpellCast), log
// (addEntry), refund (setRuntimeValue / incrementFreeCastResource), or apply
// an effect — and its pending/stage key must stay closed.
// Each lane sweeps EVERY guarded handler in ONE test: the guards are shared
// factory code (useConfirmableFlow's createConfirmHandler/createSkipHandler
// and the per-family getPending checks), so one no-pending regression fails
// every row identically and per-key tests only repeated the same assertion
// 100+ times. The sweep also type-checks each handler's exposure by name —
// the WW1 bug class (a spec built a runner that index.js never re-exported).
// Adding a spell to SIMPLE_SPELL_SPECS / useCustomHandlers / area / complex
// lanes? Add one row here — the guard sweep owns no-pending coverage.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { prepareSpellCast, incrementFreeCastResource } from '../../services/rules/spells/spellPreparationService.js';
import { setRuntimeValue } from '../runtime/useRuntimeState.js';
import {
  executeHandler,
  applyResistanceEffect,
  applyEnhanceAbilityEffect,
  applyProtectionFromEnergyHandler,
} from '../../services/automation/index.js';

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
  applyProtectionFromEnergyHandler: vi.fn(),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyResistanceEffect: vi.fn(),
  executeHandler: vi.fn(() => Promise.resolve(null)),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(() => Promise.resolve(null)),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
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
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
  handleSanctuary: vi.fn(() => Promise.resolve(null)),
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

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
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

const CAMPAIGN = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

function renderFlow() {
  const onExecute = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: makePlayerStats(),
      campaignName: CAMPAIGN,
      onExecute,
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml: vi.fn(),
    })
  );
  return { result, onExecute };
}

// CamelCase spec keys → handle${key}Confirm / handle${key}Skip / pending${key}.
// Mirrors SIMPLE_SPELL_SPECS (useSimpleSpellHandlers.js) plus the custom
// (useCustomHandlers.js) and area (useAreaEffectHandlers.js) families.
const GUARDED_KEYS = [
  'Aid', 'Bane', 'Bless', 'FaerieFire', 'HolyAura', 'Slow', 'Haste',
  'Invisibility', 'GreaterInvisibility', 'FeignDeath', 'Heal', 'Longstrider',
  'TrueSeeing', 'WindWalk',
  'SpareTheDying', 'BeaconOfHope', 'HeroesFeast', 'AuraOfLife', 'AuraOfPurity',
  'CircleOfPower', 'Compulsion', 'AuraOfVitality', 'DeathWard', 'Heroism',
  'GreaterRestoration', 'LesserRestoration', 'RemoveCurse', 'MageArmor',
  'Foresight', 'ProtectionFromEvilAndGood', 'Regenerate',
  'Sanctuary', 'SleetStorm', 'CureWounds', 'HoldMonster', 'HoldPerson',
  'Polymorph', 'AnimalFriendship', 'CharmPerson', 'CharmMonster', 'Banishment',
  'PrismaticSpray', 'Hex', 'Revivify', 'StinkingCloud', 'Confusion',
  'HealingWord', 'Web', 'Grease',
  // custom + area lanes (same confirm/skip/pending naming convention)
  'Barkskin', 'PassWithoutTrace', 'ProtectionFromPoison', 'StoneSkin', 'WardingBond',
  'Globe', 'Forcecage', 'AntimagicField',
];

// Neutral payload: every guarded handler early-returns on !pending before
// touching `result`, so one shape covers the whole table.
const CONFIRM_ARG = ['Goblin A'];

// Complex lane: hand-written guards (getPending) + createConfirmHandler shapes.
const COMPLEX_CONFIRM_ROWS = [
  { handler: 'handleMagicMissileConfirm', arg: { distribution: {} } },
  { handler: 'handleAnimalShapesTargetConfirm', arg: CONFIRM_ARG },
  { handler: 'handleTruePolymorphTargetConfirm', arg: CONFIRM_ARG },
  { handler: 'handleTruePolymorphPathSelect', arg: 'creature_to_creature' },
];
// These skips carry no pending check of their own — they delegate to
// cfClearPending, whose identity check makes a no-pending clear a no-op.
const COMPLEX_SKIP_ROWS = [
  { handler: 'handleMagicMissileSkip' },
  { handler: 'handleAnimalShapesSkip' },
  { handler: 'handleTruePolymorphSkip' },
];

// Two-stage lane: stage-2 confirms (getPending-guarded) + stage-2 skips.
// None of these touch stage state on the no-pending path, so they sweep
// together against one fresh render.
const TWO_STAGE_ROWS = [
  { handler: 'handleResistanceTypeSelect', arg: 'fire', applyFn: applyResistanceEffect },
  { handler: 'handleEnhanceAbilityConfirm', arg: CONFIRM_ARG, applyFn: applyEnhanceAbilityEffect },
  { handler: 'handleProtectionFromEnergyTypeSelect', arg: 'fire', applyFn: applyProtectionFromEnergyHandler },
  { handler: 'handleResistanceSkip' },
  { handler: 'handleEnhanceAbilitySkip' },
  { handler: 'handleProtectionFromEnergySkip' },
];
const TWO_STAGE_NULL_KEYS = [
  'pendingResistance', 'resistanceStage',
  'pendingEnhanceAbility', 'enhanceAbilityStage',
  'pendingProtectionFromEnergy', 'protectionFromEnergyStage',
];

// Stage-1 selects intentionally advance the UI stage without pending; the
// misfire contract here is only that they never execute/log/refund — so they
// get no null-key assertions.
const STAGE1_ROWS = [
  { handler: 'handleResistanceTargetSelect', arg: CONFIRM_ARG },
  { handler: 'handleProtectionFromEnergyTargetSelect', arg: CONFIRM_ARG },
  { handler: 'handleEnhanceAbilityAbilitySelect', arg: 'strength' },
];

// One fresh hook render, every row invoked with nothing armed, then the
// unified zero-side-effect contract: no dispatch, no payment, no log, no
// refund, no declared applyFn call, and every nullKey (pending/stage) stays
// null. Fail-fast keeps diagnosis simple — a shared-guard regression fails
// every row identically; a missing handler fails the exposure check by name.
async function sweepMisfire(rows, nullKeys = []) {
  const { result, onExecute } = renderFlow();

  await act(async () => {
    for (const row of rows) {
      const handler = result.current[row.handler];
      expect(typeof handler, `${row.handler} must be exposed by useSpellMetamagicFlow`).toBe('function');
      await handler(row.arg);
    }
  });

  expect(onExecute).not.toHaveBeenCalled();
  expect(executeHandler).not.toHaveBeenCalled();
  expect(prepareSpellCast).not.toHaveBeenCalled();
  expect(addEntry).not.toHaveBeenCalled();
  expect(setRuntimeValue).not.toHaveBeenCalled();
  expect(incrementFreeCastResource).not.toHaveBeenCalled();
  for (const row of rows) {
    if (row.applyFn) expect(row.applyFn, `${row.handler} must not apply its effect`).not.toHaveBeenCalled();
  }
  for (const key of nullKeys) {
    expect(result.current[key], `${key} must stay null after a misfire`).toBeNull();
  }
}

describe('useSpellMetamagicFlow — misfire guards (no pending ⇒ no-op)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('every simple/custom/area confirm handler spends, logs, and executes nothing', async () => {
    await sweepMisfire(
      GUARDED_KEYS.map(key => ({ handler: `handle${key}Confirm`, arg: CONFIRM_ARG })),
      GUARDED_KEYS.map(key => `pending${key}`)
    );
  });

  it('every skip handler — incl. Greater Restoration no-effects — refunds nothing and logs nothing', async () => {
    await sweepMisfire(
      [...GUARDED_KEYS.map(key => ({ handler: `handle${key}Skip` })), { handler: 'handleGreaterRestorationNoEffects' }],
      GUARDED_KEYS.map(key => `pending${key}`)
    );
  });

  it('complex-lane confirm handlers do nothing', async () => {
    await sweepMisfire(COMPLEX_CONFIRM_ROWS, ['pendingMagicMissile', 'pendingAnimalShapes', 'pendingTruePolymorph']);
  });

  it('complex-lane skip handlers refund nothing and log nothing', async () => {
    await sweepMisfire(COMPLEX_SKIP_ROWS, ['pendingMagicMissile', 'pendingAnimalShapes', 'pendingTruePolymorph']);
  });

  it('two-stage stage-2 confirm/skip misfires apply nothing and leave stages closed', async () => {
    await sweepMisfire(TWO_STAGE_ROWS, TWO_STAGE_NULL_KEYS);
  });

  it('stage-1 selects never execute, log, or refund without pending', async () => {
    await sweepMisfire(STAGE1_ROWS);
  });
});