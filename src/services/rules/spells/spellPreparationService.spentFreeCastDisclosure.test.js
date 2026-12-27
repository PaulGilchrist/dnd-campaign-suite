// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:57:15
// spentPerSpellFreeCastFeature: read-only probe behind the popup's spent-grant
// disclosure line; perSpellFreeCastLatchKey: the runtime KEY of the live free-cast
// latch a mounted popup subscribes to so its free/paid faces adopt bucket echoes.
// Both mirror the per-spell lanes of the isFreeCastAuthorized scan (FT-070
// perSpellTracking entries, the CLA-252 Phantasmal twin, the CLA-308 Shadow Arts
// twin for the latch key) plus the shared-pool feature-keyed _freeCastCount lane.
// Pinned contracts: spent (stored <= 0) names the feature — per-spell as a plain
// string, shared pool as { feature, shared: true }; fresh (null) / partially
// available (>= 1) stay null; a grant that does not list the spell never fires;
// CLA-308 Shadow Arts is excluded from the SPENT probe (its spent copy lives in the
// popup) but IS covered by the latch key; a spent per-spell lane outranks the
// shared lane; both probes are READ-ONLY (never call setRuntimeValue).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { spentPerSpellFreeCastFeature, perSpellFreeCastLatchKey } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';

const SHADOW_MAGIC_ENTRY = {
  type: 'free_spell',
  spell: ['False Life', 'Invisibility'],
  name: 'Shadow Magic',
  uses: 1,
  recharge: 'long_rest',
  perSpellTracking: true,
};

const PHANTASMAL_PASSIVE = {
  type: 'phantasmal_creatures',
  name: 'Phantasmal Creatures',
  freeCastSpells: ['Summon Beast', 'Summon Fey'],
  usesMax: 1,
  recharge: 'long_rest',
};

const SHADOW_ARTS_PASSIVE = { ...PHANTASMAL_PASSIVE, type: 'shadow_arts', name: 'Shadow Arts', freeCastSpells: ['Darkness'] };

function makeStats({ specialActions = [], actions = [], passives = [] } = {}) {
  return {
    name: 'HexWarlock',
    rules: '2024',
    class: { name: 'Warlock' },
    spellAbilities: { spells: [] },
    automation: { actions, bonusActions: [], specialActions, passives },
  };
}

const seed = (map = {}) => {
  getRuntimeValue.mockImplementation((_name, key) => (key in map ? map[key] : null));
};

describe('spentPerSpellFreeCastFeature — spent-grant probe for the popup disclosure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seed();
  });

  it('perSpellTracking counter: fresh (null) and partially available (>= 1) stay null; consumed (0) names the feature', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });

    seed();
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBeNull();

    seed({ '_Shadow_Magic_False_Life_freeCastCount': 1 });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBeNull();

    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBe('Shadow Magic');
  });

  it('a perSpellTracking entry that does not list the spell never fires', () => {
    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(spentPerSpellFreeCastFeature(stats, 'Fireball', CAMPAIGN)).toBeNull();
  });

  it('CLA-252 twin: consumed Phantasmal counter names the passive, fresh stays null', () => {
    const stats = makeStats({ passives: [PHANTASMAL_PASSIVE] });
    expect(spentPerSpellFreeCastFeature(stats, 'Summon Beast', CAMPAIGN)).toBeNull();

    seed({ '_Phantasmal_Creatures_Summon_Beast_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Summon Beast', CAMPAIGN)).toBe('Phantasmal Creatures');
  });

  it('shared pool counter: fresh and partially available (>= 1) stay null; consumed (0) discloses the feat-scoped lane with the Magic Initiate parent name', () => {
    // Production latch key form: featureFreeCastKey underscores the spaces
    // (_Level_1_Spell_[Instance_1]_freeCastCount).
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    const stats = makeStats({ specialActions: [magicInitiate] });

    seed();
    expect(spentPerSpellFreeCastFeature(stats, 'Burning Hands', CAMPAIGN)).toBeNull();

    seed({ '_Level_1_Spell_[Instance_1]_freeCastCount': 1 });
    expect(spentPerSpellFreeCastFeature(stats, 'Burning Hands', CAMPAIGN)).toBeNull();

    seed({ '_Level_1_Spell_[Instance_1]_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Burning Hands', CAMPAIGN)).toEqual({ feature: 'Magic Initiate', shared: true });
  });

  it('shared pool: an entry that does not list the spell never fires', () => {
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    seed({ '_Level_1_Spell_[Instance_1]_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [magicInitiate] });
    expect(spentPerSpellFreeCastFeature(stats, 'Charm Person', CAMPAIGN)).toBeNull();
  });

  it('shared pool: honest feature names pass through and pooled uses_expression counters are covered too', () => {
    const sacredCharge = { type: 'free_spell', spell: 'Sanctuary', name: 'Sacred Charge', uses: 1, recharge: 'short_rest' };
    const feyStep = { type: 'free_spell', spell: 'Misty Step', name: 'Fey Step', uses_expression: 'WIS modifier_min_1', usesMax: 3 };
    const stats = makeStats({ specialActions: [sacredCharge, feyStep] });

    seed({ '_Sacred_Charge_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Sanctuary', CAMPAIGN)).toEqual({ feature: 'Sacred Charge', shared: true });

    seed({ '_Fey_Step_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Misty Step', CAMPAIGN)).toEqual({ feature: 'Fey Step', shared: true });
  });

  it('a spent per-spell lane outranks the shared lane (per-spell copy is the sharper one)', () => {
    const magicInitiate = { type: 'free_spell', spell: 'False Life', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY, magicInitiate] });
    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0, '_Level_1_Spell_[Instance_1]_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBe('Shadow Magic');
  });

  it('CLA-308 Shadow Arts is excluded — the popup already carries its own spent copy', () => {
    const stats = makeStats({ passives: [SHADOW_ARTS_PASSIVE] });
    seed({ '_Shadow_Arts_Darkness_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Darkness', CAMPAIGN)).toBeNull();
  });
});

describe('perSpellFreeCastLatchKey — live-subscription key for the popup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seed();
  });

  it('perSpellTracking entry: namespaced per-spell key, spaces underscored', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(perSpellFreeCastLatchKey(stats, 'False Life')).toBe('_Shadow_Magic_False_Life_freeCastCount');
    expect(perSpellFreeCastLatchKey(stats, 'Invisibility')).toBe('_Shadow_Magic_Invisibility_freeCastCount');
  });

  it('passive twins: the CLA-252 Phantasmal and CLA-308 Shadow Arts per-spell keys', () => {
    expect(perSpellFreeCastLatchKey(makeStats({ passives: [PHANTASMAL_PASSIVE] }), 'Summon Beast'))
      .toBe('_Phantasmal_Creatures_Summon_Beast_freeCastCount');
    expect(perSpellFreeCastLatchKey(makeStats({ passives: [SHADOW_ARTS_PASSIVE] }), 'Darkness'))
      .toBe('_Shadow_Arts_Darkness_freeCastCount');
  });

  it('shared pool: the feature-keyed latch key (open popup live-adopts shared-pool flips)', () => {
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    expect(perSpellFreeCastLatchKey(makeStats({ specialActions: [magicInitiate] }), 'Burning Hands'))
      .toBe('_Level_1_Spell_[Instance_1]_freeCastCount');
  });

  it('null when no grant lists the spell (strangers, empty stats, unlisted spell)', () => {
    expect(perSpellFreeCastLatchKey(makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] }), 'Fireball')).toBeNull();
    expect(perSpellFreeCastLatchKey(makeStats(), 'False Life')).toBeNull();
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    expect(perSpellFreeCastLatchKey(makeStats({ specialActions: [magicInitiate] }), 'Charm Person')).toBeNull();
  });

  it('a missing caster or spell name yields null (hook guards on a falsy key)', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(perSpellFreeCastLatchKey({ ...stats, name: undefined }, 'False Life')).toBeNull();
    expect(perSpellFreeCastLatchKey(stats, undefined)).toBeNull();
  });
});

it('both probes are READ-ONLY on the disclosure channel — never write to the runtime store', () => {
  vi.clearAllMocks();
  seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
  const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
  spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN);
  spentPerSpellFreeCastFeature(stats, 'Fireball', CAMPAIGN);
  spentPerSpellFreeCastFeature(makeStats(), 'False Life', CAMPAIGN);
  perSpellFreeCastLatchKey(stats, 'False Life');
  perSpellFreeCastLatchKey(makeStats(), 'False Life');
  expect(setRuntimeValue).not.toHaveBeenCalled();
});
