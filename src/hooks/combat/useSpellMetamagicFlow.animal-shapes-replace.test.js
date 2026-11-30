// @maintained-by-ai 2026-11-29
// ASLAN-3 WITNESS (test-only, 2026-11-29): UI-level replace-before-arm proof for
// the 5e Animal Shapes family. fix#45 landed the per-ruleset concentration
// (service stamp guard animalShapesService.js stampAnimalShapesConcentration)
// and noted NO live witness existed for the cast-lane replace cooperation —
// this file is that witness. It drives the REAL gate/chooser machine
// (gateMetamagic → createConfirmHandler → REAL prepareSpellCast — the unit
// under test here, deliberately NOT mocked) with a faithful concentration-
// service double, and pins both outcomes:
//   * accept-replace: a caster holding a DIFFERENT concentration spell (Hex)
//     arms the chooser UNPAID (old concentration untouched at arm time — the
//     replace-before-arm seam is the CONFIRM leg), then target-confirm breaks
//     the old spell, purges it via cleanupConcentrationEffects, and lands the
//     Animal Shapes stamp on the caster's slot BEFORE the family's
//     applyAnimalShapes runs (the fix#45 empty-slot guard therefore sees an
//     already-armed slot and idempotently skips — the armed-face of the guard
//     is pinned in the service suite; this lane proves the cooperation order).
//   * cancel-preserve: Skip on the unpaid chooser never reaches
//     prepareSpellCast — Hex survives intact, zero slot/concentration writes,
//     zero cast row (unpaid-lane law, useConfirmableFlow.js :194).
// Harness idiom copied from useSpellMetamagicFlow.multi-stage.test.js; the
// disk 5e row is anchored BY-name with a drift throw (spellPreparationService
// .test.js DISK idiom + fix#45 animalShapesSpellData anchor).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'fs';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { applyAnimalShapes } from '../../services/automation/handlers/spells/animalShapesService.js';
import { getRuntimeValue, __mem } from '../../hooks/runtime/useRuntimeState.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../services/combat/concentration/concentrationService.js';
import { addEntry } from '../../services/ui/logService.js';
import * as storageModule from '../../services/ui/storage.js';

// ── Disk law (drift throw): the 5e row this witness casts. fix#45: the 5e
// face MUST carry concentration:true; if that byte ever flips, this lane's
// whole premise is void — throw instead of silently witnessing nothing.
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const diskRow5e = (Array.isArray(spells5e) ? spells5e : spells5e.spells).find(s => s.name === 'Animal Shapes');
if (!diskRow5e) throw new Error('ASLAN-3 witness disk drift: Animal Shapes no longer exists in public/data/spells.json');
if (diskRow5e.concentration !== true || diskRow5e.level !== 8) {
  throw new Error(`ASLAN-3 witness disk drift: 5e Animal Shapes bytes changed (${JSON.stringify({ level: diskRow5e.level, concentration: diskRow5e.concentration })} !== { level: 8, concentration: true }) — the replace lane this witnesses no longer exists; update or retire this file`);
}

// ── Mutable combat summary (REAL prepareSpellCast mutates through the double
// below, so the fixture IS the live concentration store for this lane) ───────
const CAMPAIGN = 'test-campaign';
const CASTER = 'Mira Velderis'; // non-impersonating synthetic caster (#1492)
const OLD_CONC = 'Hex';
let csFixture = null;
function freshCs() {
  return {
    creatures: [
      { name: CASTER, concentration: { id: 'old-stamp', spell: OLD_CONC, dc: 15, target: 'Goblin A' } },
      { name: 'Goblin A' },
      { name: 'Goblin B' },
    ],
  };
}

// ── Mocks — same minimal graph set as useSpellMetamagicFlow.multi-stage
// .test.js, EXCEPT spellPreparationService stays REAL (unit under test). ─────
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
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve()),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => csFixture),
  loadCombatSummary: vi.fn(() => Promise.resolve(csFixture)),
}));

// Faithful doubles of the three concentration primitives spellPreparationService
// consumes (bytes mirrored from concentrationService.js addConcentration :111-120
// and concentrationRules.breakConcentration → null), spies on every call.
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn((cs, creatureName) => {
    const creature = cs.creatures.find(c => c.name === creatureName);
    if (creature) creature.concentration = null;
  }),
  addConcentration: vi.fn((cs, creatureName, spellName, dc, target = null) => {
    const creature = cs.creatures.find(c => c.name === creatureName);
    if (!creature) return;
    creature.concentration = { id: 'witness-stamp', spell: String(spellName).trim(), dc, target };
  }),
  cleanupConcentrationEffects: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  getMaterialRequirementMessage: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  return {
    getRuntimeValue: vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined)),
    setRuntimeValue: vi.fn((_name, key, value) => { mem.set(key, value); }),
    clearRuntimeState: vi.fn(() => mem.clear()),
    __mem: mem,
  };
});

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase(), 'goblin a', 'goblin b']),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn(() => Promise.resolve({ ok: true })),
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

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve({ payload: 'true-polymorph-popup' })),
}));

global.fetch = vi.fn((url) => {
  if (url && url.includes('combat-summary')) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ creatures: [] }) });
  }
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), text: () => Promise.resolve('') });
});

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

// ── Factories ────────────────────────────────────────────────────────────────

function makeClericStats(overrides = {}) {
  return {
    name: CASTER,
    class: { name: 'Druid' },
    rules: '5e',
    level: 17,
    proficiency: 3,
    spellAbilities: { saveDc: 17, spell_slots_level_8: 1 },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    ...overrides,
  };
}

function renderFlow(playerStats = makeClericStats()) {
  const setPopupHtml = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats,
      campaignName: CAMPAIGN,
      onExecute: vi.fn(),
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml,
    })
  );
  return { result, setPopupHtml };
}

const casterRow = () => csFixture.creatures.find(c => c.name === CASTER);

async function gateAnimalShapes(result) {
  await act(async () => {
    await result.current.gateMetamagic({ ...diskRow5e });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  __mem.clear();
  csFixture = freshCs();
});

describe('ASLAN-3 — 5e Animal Shapes replace-before-arm witness (cast lane)', () => {
  it('arm opens the chooser UNPAID: the old Hex concentration is NOT touched at arm time (replace is the confirm seam)', async () => {
    const { result } = renderFlow();

    await gateAnimalShapes(result);

    expect(result.current.pendingAnimalShapes).not.toBeNull();
    // replace-before-arm: nothing has broken or set yet — the chooser arms
    // unpaid (gates short-circuit BEFORE every payment lane).
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(casterRow().concentration.spell).toBe(OLD_CONC);
    expect(__mem.has('spell_slots_level_8')).toBe(false);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('accept-replace: target-confirm breaks Hex, purges it, lands the Animal Shapes stamp, THEN the family applies (guard-cooperation order)', async () => {
    const { result, setPopupHtml } = renderFlow();

    await gateAnimalShapes(result);

    // Stage-2 confirm = createConfirmHandler → REAL prepareSpellCast.
    await act(async () => {
      await result.current.handleAnimalShapesTargetConfirm(['Goblin A']);
    });

    // Old concentration released cleanly, once, before anything new:
    expect(breakConcentration).toHaveBeenCalledTimes(1);
    expect(breakConcentration.mock.calls[0][1]).toBe(CASTER);
    expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(1);
    expect(cleanupConcentrationEffects).toHaveBeenCalledWith(CASTER, OLD_CONC, CAMPAIGN);

    // The Animal Shapes stamp landed on the caster's (now-empty) slot,
    // SP-103 caster-save-DC-first:
    expect(addConcentration).toHaveBeenCalledTimes(1);
    expect(addConcentration.mock.calls[0][1]).toBe(CASTER);
    expect(addConcentration.mock.calls[0][2]).toBe('Animal Shapes');
    expect(addConcentration.mock.calls[0][3]).toBe(17);
    expect(casterRow().concentration.spell).toBe('Animal Shapes');

    // The lv8 slot paid exactly once (max 1 → 0) and the cast row stamped:
    expect(getRuntimeValue(CASTER, 'spell_slots_level_8', CAMPAIGN)).toBe(0);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ type: 'spell', spellName: 'Animal Shapes' }));
    // Both replace persists ride the summary (break-persist + set-persist,
    // the base-lane T2 twice-persist quipped quirk — same bytes here):
    expect(storageModule.default.set).toHaveBeenCalledWith('combatSummary', csFixture, CAMPAIGN);

    // Beast-picker popup opened — the family apply is still downstream:
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'animal_shapes_target_selection',
      targets: ['Goblin A'],
    }));

    // Stage-3 beast confirm: applyAnimalShapes runs with the stamp ALREADY
    // armed → the fix#45 service guard (casterCreature.concentration truthy)
    // idempotently skips its own addConcentration. That armed-face lives in
    // the service suite; this pins the ORDER that makes it skip.
    await act(async () => {
      await result.current.handleAnimalShapesBeastConfirm({ 'Goblin A': 'Wolf' });
    });
    expect(applyAnimalShapes).toHaveBeenCalledTimes(1);
    expect(casterRow().concentration.spell).toBe('Animal Shapes');
    expect(setPopupHtml).toHaveBeenLastCalledWith(null);
  });

  it('cancel-preserve: Skip on the unpaid chooser never consults prepareSpellCast — Hex survives, zero writes', async () => {
    const { result, setPopupHtml } = renderFlow();

    await gateAnimalShapes(result);

    await act(async () => {
      result.current.handleAnimalShapesSkip();
    });

    // The whole replace machine stays dark:
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    // Old concentration PRESERVED byte-identical:
    expect(casterRow().concentration).toStrictEqual({ id: 'old-stamp', spell: OLD_CONC, dc: 15, target: 'Goblin A' });
    // Unpaid-lane law: Skip neither pays nor refunds (no slot write at all)
    // and stamps no cast row for a cast that never happened:
    expect(__mem.has('spell_slots_level_8')).toBe(false);
    expect(addEntry).not.toHaveBeenCalled();
    expect(applyAnimalShapes).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(result.current.pendingAnimalShapes).toBeNull();
  });
});
