// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Generic upcast maxTargets threading through the gate lane: extractMaxTargets
// (spellGateHelpers.js) parsing the "N targets" string from upcast_at_slot_level
// into pending.maxTargets for Charm Monster and Banishment — the two gates no
// sibling lane pins (gate.test.js owns the Hold Monster effective-slot parse and
// the gate-open breadth; spellGates.bane.test.js the Bane raw ladder). Fixtures
// mirror public/data/2024/spells.json ladders (the 5e rows for these spells
// carry no upcast_at_slot_level). Defensive-branch coverage is unique to this
// lane and kept as a folded table.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { getMultiTargetSpreadForSpell } from '../../services/rules/spells/postCastRiderService.js';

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
  getMonsterData: vi.fn(),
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
  applyProtectionFromEnergyHandler: vi.fn(),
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
  applyProtectionFromEvilAndGood: vi.fn(),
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

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A' },
      { name: 'Goblin B' },
      { name: 'Goblin C' },
    ],
  })),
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

// 2024 spells.json ladders (both spells): +1 target per slot above 4th.
const UPCAST_LADDER_4TO9 = { 4: '1 target', 5: '2 targets', 6: '3 targets', 7: '4 targets', 8: '5 targets', 9: '6 targets' };

function gate(spellOverrides, pendingKey) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: { name: 'TestSorcerer', class: { name: 'Sorcerer' }, level: 9 },
      campaignName: 'TestCampaign',
      onExecute: vi.fn(),
    })
  );
  let spell;
  act(() => {
    spell = {
      casting_time: '1 action',
      range: '30 feet',
      ...spellOverrides,
    };
    result.current.gateMetamagic(spell);
  });
  return { pending: result.current[pendingKey], spell };
}

describe('useSpellMetamagicFlow — upcast maxTargets threading (Charm Monster / Banishment)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMultiTargetSpreadForSpell.mockReturnValue(null);
  });

  // The disk ladder (or the spell's own level when no upcastLevel is supplied)
  // must land on pending.maxTargets; the pending must carry the very spell row
  // that was gated.
  it.each([
    { label: 'Charm Monster upcast to slot 6', name: 'Charm Monster', pendingKey: 'pendingCharmMonster', level: 4, upcastLevel: 6, expectedMaxTargets: 3 },
    { label: 'Banishment upcast to slot 5', name: 'Banishment', pendingKey: 'pendingBanishment', level: 4, upcastLevel: 5, expectedMaxTargets: 2 },
    { label: 'Charm Monster with no upcastLevel falls back to spell.level 6', name: 'Charm Monster', pendingKey: 'pendingCharmMonster', level: 6, expectedMaxTargets: 3 },
  ])('$label threads maxTargets $expectedMaxTargets onto the pending', ({ name, pendingKey, level, upcastLevel, expectedMaxTargets }) => {
    const { pending, spell } = gate({
      name,
      level,
      upcastLevel,
      upcast_at_slot_level: UPCAST_LADDER_4TO9,
    }, pendingKey);

    expect(pending).not.toBeNull();
    expect(pending.spell).toBe(spell);
    expect(pending.maxTargets).toBe(expectedMaxTargets);
  });

  // Grammar beyond the on-disk "N target(s)" shape: leading prose + case.
  it('parses a prose-wrapped, uppercase rung ("up to 4 TARGETS or more")', () => {
    const { pending } = gate({
      name: 'Charm Monster',
      level: 4,
      upcastLevel: 6,
      upcast_at_slot_level: { 6: 'up to 4 TARGETS or more' },
    }, 'pendingCharmMonster');

    expect(pending.maxTargets).toBe(4);
  });

  // Defensive branches: every malformed ladder shape yields null maxTargets
  // (the gate stays open; the picker then runs uncapped). Covers all three
  // extractMaxTargets guard sites: missing ladder, non-object ladder,
  // no matching slot key, non-string rung.
  it.each([
    ['missing ladder', undefined],
    ['string ladder', '4 targets'],
    ['no matching slot key', { 7: '4 targets' }],
    ['non-string rung', { 6: 42 }],
  ])('returns null maxTargets when the ladder is %s', (_label, ladder) => {
    const { pending } = gate({
      name: 'Charm Monster',
      level: 4,
      upcastLevel: 6,
      ...(ladder === undefined ? {} : { upcast_at_slot_level: ladder }),
    }, 'pendingCharmMonster');

    expect(pending).not.toBeNull();
    expect(pending.maxTargets).toBeNull();
  });
});