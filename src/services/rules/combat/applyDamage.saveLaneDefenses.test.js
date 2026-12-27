// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:45:58
// B2-8 LANE (owner ruling 2026-12-20 — `save-lane-resistance-fold`): the shared
// save-lane defense fold resolveSaveLaneDefenses — the local pre-reduction
// consumer of the AOE save modal (SaveAttackAoeModal.jsx:257 getTargetDefenses;
// the 49 SaveAttackAoeModal.* test siblings contract-MOCK this export, so the
// REAL fold is verified ONLY here) so a save instance folds the SAME runtime
// resistance/immunity sources the attack lane's canonical pipeline
// (resolveCreatureDefenses) folds. Elemental Attunement is a folded CHOOSER
// SOURCE, not a consumer — its modal is a separate host lane (CharSpecialActions)
// and applies no damage. Per-source SAVE
// applicability is rules-verified in the helper's own comment block (every
// folded producer is damage-type-scoped — no attack qualifier; the attack-scoped
// CLA-023 suppression and the unreachable passives/baked-base families are NOT
// folded, with reasons, there).
// Cite owners (NEVER re-driven here):
// - Resistance/immunity arithmetic CANON (immunity-beats-resistance, floor
//   halving) → applyDamage.helpers.test.js (#1182) — the helper returns the
//   LISTS; the lanes feed them into the engine's own compute function.
// - Canonical pipeline's own folds (same readers) → applyDamage.buffs.test.js /
//   .epitome.test.js / .energy-resistance.test.js / .elemental-affinity.test.js /
//   .elemental-absorption.test.js / .silence.test.js / .auraWarding.test.js.
// - Aura producer self-filter/range → auraComboEffects.test.js; here the
//   producer is a contract mock (auraWarding.test.js :72-74 idiom) and the pin
//   is the helper's MERGE + exact producer args.
// - Silence zone geometry → silenceService.test.js; here the zone verdict is a
//   boolean input (silence.test.js :47-51 idiom).
// The merge ORDER pin (T1) is the "same ordering" semantics the ruling demands:
// base → Boon chooser → Affinity chooser → generic buff resistanceTypes →
// epitome → (silence immunities) → aura — the canonical player-branch order
// (resolveCreatureDefenses), Set-deduped.
// Runtime is stubbed KEYED by `${target}.${key}` (#1057 determinism).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ───────────────────

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

// rangeValidation: live via silenceService/wardingBondService in this lane's
// graph — kept inert (buffs.test.js idiom).
vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

// The zone verdict is silenceService.test.js's contract — at this seam it is a
// boolean input into the fold (silence.test.js idiom).
vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(),
}));

// The aura producer is a contract mock here (auraWarding.test.js idiom): the
// pin is the helper's merge + exact producer args, not the producer itself.
vi.mock('../../combat/auras/auraComboEffects.js', () => ({
  computeAuraComboEffects: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Fire-and-forget network legs in the import graph must never hit the wire here.
global.fetch = vi.fn(() => new Promise(() => {}));

// ── Imports ─────────────────────────────────────────────────────

import { resolveSaveLaneDefenses } from './applyDamage.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { isCreatureInSilenceZone } from '../../rules/features/silenceService.js';
import { computeAuraComboEffects } from '../../combat/auras/auraComboEffects.js';

// ── Helpers ─────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

// Store-faithful keyed stub (#1057): map keys are `${target}.${runtimeKey}`;
// every unstubbed read returns undefined (each consumer guards it), so the stub
// is independent of source call order.
function stubRuntime(map = {}) {
  getRuntimeValue.mockImplementation((target, key) => map[`${target}.${key}`]);
}

function playerCreature(name, extra = {}) {
  return {
    name,
    type: 'player',
    maxHp: 30,
    currentHp: 30,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...extra,
  };
}

function npcCreature(name, extra = {}) {
  return { ...playerCreature(name, extra), type: 'npc' };
}

function emptyAuraEffects() {
  return {
    speedBonus: 0,
    speedSource: null,
    immunities: [],
    immunitySources: {},
    resistances: [],
    resistanceSource: null,
  };
}

// Exact Aura of Warding grant shape (auraWarding.test.js :98-107).
function wardingAuraEffects() {
  return { ...emptyAuraEffects(), resistances: ['Necrotic', 'Psychic', 'Radiant'], resistanceSource: 'Paladin' };
}

// Verbatim production Silence buff shape (silence.test.js :84-87).
function silenceBuff(sourceCharacter = 'Bard') {
  return { name: 'Silence', effect: 'silence', duration: 'concentration', sourceCharacter };
}

beforeEach(() => {
  vi.clearAllMocks();
  stubRuntime({});
  isCreatureInSilenceZone.mockReturnValue(false);
  computeAuraComboEffects.mockResolvedValue(emptyAuraEffects());
});

// ── Tests ───────────────────────────────────────────────────────

describe('resolveSaveLaneDefenses — B2-8 save-lane fold', () => {
  it('T1 player branch folds every canonical channel in the canonical merge order, Set-deduped (base → Boon → Affinity → buff resistanceTypes → epitome)', async () => {
    stubRuntime({
      'Wizard.activeBuffs': [
        // 'Cold' duplicates the base list — pins the Set-dedup: a naive concat
        // would emit Cold twice and fail the exact-order assertion below.
        { name: 'Protection', resistanceTypes: ['Fire', 'Cold'] },
        { name: 'Elemental Epitome', effect: 'epitome_resistance', damageType: 'Lightning' },
      ],
      'Wizard._Energy_Resistances_chosenTypes': ['Acid'],
      'Wizard._Elemental_Affinity_chosenType': 'Thunder',
    });
    const wizard = playerCreature('Wizard', { resistances: ['Cold'] });

    const { resistances, immunities } = await resolveSaveLaneDefenses({ creature: wizard, campaignName: CAMPAIGN, characters: [] });

    // Exact order = the canonical player-branch merge sequence, Set-deduped.
    expect(resistances).toEqual(['Cold', 'Acid', 'Thunder', 'Fire', 'Lightning']);
    expect(immunities).toEqual([]);
  });

  it('T1b player branch folds an armed elemental_absorption through the generic buff channel (W8(a) uniformity: the player channel folds ANY resistanceTypes row, effect-tagged or not)', async () => {
    stubRuntime({
      'Wizard.activeBuffs': [{ effect: 'elemental_absorption', resistanceTypes: ['Fire'] }],
    });
    const wizard = playerCreature('Wizard');

    const { resistances } = await resolveSaveLaneDefenses({ creature: wizard, campaignName: CAMPAIGN, characters: [] });

    expect(resistances).toEqual(['Fire']);
  });

  it('T2 player branch with no channels armed is byte-inert (base lists pass through)', async () => {
    const wizard = playerCreature('Wizard', { resistances: ['Cold'], immunities: ['Poison'] });

    const { resistances, immunities } = await resolveSaveLaneDefenses({ creature: wizard, campaignName: CAMPAIGN, characters: [] });

    expect(resistances).toEqual(['Cold']);
    expect(immunities).toEqual(['Poison']);
  });

  it('T3 NPC branch folds ONLY the armed absorption — generic buff resistanceTypes never fold (the canonical NPC branch; buffs.test.js T3 mirror)', async () => {
    stubRuntime({
      'Goblin.activeBuffs': [
        { effect: 'elemental_absorption', resistanceTypes: ['Fire'] },
        { name: 'Decoy Ward', resistanceTypes: ['Poison'] },
      ],
    });
    const goblin = npcCreature('Goblin', { resistances: ['Cold'] });

    const { resistances } = await resolveSaveLaneDefenses({ creature: goblin, campaignName: CAMPAIGN, characters: [] });

    expect(resistances).toEqual(['Cold', 'Fire']);
  });

  it('T4 silence thunder immunity folds into the immunities for a target in the zone — any creature, merged with base immunities', async () => {
    stubRuntime({ 'Goblin.activeBuffs': [silenceBuff()] });
    isCreatureInSilenceZone.mockReturnValue(true);
    const goblin = npcCreature('Goblin', { immunities: ['Poison'] });

    const { immunities } = await resolveSaveLaneDefenses({ creature: goblin, campaignName: CAMPAIGN, characters: [] });

    expect(isCreatureInSilenceZone).toHaveBeenCalledWith('Goblin', 'Bard', CAMPAIGN);
    expect(immunities).toEqual(['Poison', 'Thunder']);
  });

  it('T4b silence buff present but OUTSIDE the zone → no Thunder fold (the falsifier)', async () => {
    stubRuntime({ 'Goblin.activeBuffs': [silenceBuff()] });
    isCreatureInSilenceZone.mockReturnValue(false);
    const goblin = npcCreature('Goblin');

    const { immunities } = await resolveSaveLaneDefenses({ creature: goblin, campaignName: CAMPAIGN, characters: [] });

    expect(immunities).toEqual([]);
  });

  it('T5 aura-granted resistances merge additively, with the exact producer args (targetName = the creature, characters = the party list)', async () => {
    computeAuraComboEffects.mockResolvedValue(wardingAuraEffects());
    const goblin = npcCreature('Goblin', { resistances: ['Cold'] });
    const party = [{ name: 'Paladin' }];

    const { resistances } = await resolveSaveLaneDefenses({ creature: goblin, campaignName: CAMPAIGN, characters: party });

    expect(computeAuraComboEffects).toHaveBeenCalledWith({ targetName: 'Goblin', characters: party });
    expect(resistances).toEqual(['Cold', 'Necrotic', 'Psychic', 'Radiant']);
  });

  it('T6 an absent party list normalizes to [] — the aura fold consults nobody (the fleet party-list idiom; the prop-absent test case)', async () => {
    const goblin = npcCreature('Goblin');

    await resolveSaveLaneDefenses({ creature: goblin, campaignName: CAMPAIGN, characters: undefined });

    expect(computeAuraComboEffects).toHaveBeenCalledWith({ targetName: 'Goblin', characters: [] });
  });
});