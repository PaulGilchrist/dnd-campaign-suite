// @maintained-by-ai 2026-12-02
// Run-Z backlog improvement — spentPerSpellFreeCastFeature: the read-only probe
// behind the popup's spent-grant disclosure line. Mirrors the two per-spell lanes
// of the isFreeCastAuthorized scan (FT-070 free_spell perSpellTracking entries +
// the CLA-252 Phantasmal Creatures passive twin) and names the feature whose
// per-spell counter is consumed for the day. Pins: spent (stored <= 0) → feature
// name; fresh (null) / partially available (>= 1) → null; a grant that does not
// list the spell never fires; CLA-308 Shadow Arts is NOT this lane (its spent
// copy already lives in the popup); the probe never writes.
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

  it('perSpellTracking entry: consumed counter (0) names the feature, fresh (null) does not', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBeNull();

    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBe('Shadow Magic');
  });

  it('perSpellTracking entry: a partially-drained pool (>= 1) stays AVAILABLE, not spent', () => {
    seed({ '_Shadow_Magic_False_Life_freeCastCount': 1 });
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN)).toBeNull();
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

  it('a shared (non-per-spell) uses/recharge grant is NOT this lane — no false spent line', () => {
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    seed({ '_Level 1 Spell [Instance 1]_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [magicInitiate] });
    expect(spentPerSpellFreeCastFeature(stats, 'Burning Hands', CAMPAIGN)).toBeNull();
  });

  it('CLA-308 Shadow Arts is excluded — the popup already carries its own spent copy', () => {
    const stats = makeStats({ passives: [{ ...PHANTASMAL_PASSIVE, type: 'shadow_arts', name: 'Shadow Arts', freeCastSpells: ['Darkness'] }] });
    seed({ '_Shadow_Arts_Darkness_freeCastCount': 0 });
    expect(spentPerSpellFreeCastFeature(stats, 'Darkness', CAMPAIGN)).toBeNull();
  });

  it('the probe is READ-ONLY on the disclosure channel', () => {
    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    spentPerSpellFreeCastFeature(stats, 'False Life', CAMPAIGN);
    spentPerSpellFreeCastFeature(stats, 'Fireball', CAMPAIGN);
    spentPerSpellFreeCastFeature(makeStats(), 'False Life', CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});

// Run-AA backlog (2026-12-02) — companion probe: the runtime KEY of the live
// per-spell latch a mounted popup must subscribe to (useRuntimeValue trigger) so
// its free/paid faces adopt bucket echoes while OPEN. Mirrors the scan lanes:
// FT-070 perSpellTracking first, then the CLA-252 Phantasmal twin, then the
// CLA-308 Shadow Arts lane (its spent copy lives in the popup, so the latch key
// probe still covers it — unlike spentPerSpellFreeCastFeature above).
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

  it('CLA-252 twin: the Phantasmal_Creatures-prefixed key', () => {
    const stats = makeStats({ passives: [PHANTASMAL_PASSIVE] });
    expect(perSpellFreeCastLatchKey(stats, 'Summon Beast')).toBe('_Phantasmal_Creatures_Summon_Beast_freeCastCount');
  });

  it('CLA-308 Shadow Arts: the Shadow_Arts-prefixed key', () => {
    const stats = makeStats({ passives: [{ ...PHANTASMAL_PASSIVE, type: 'shadow_arts', name: 'Shadow Arts', freeCastSpells: ['Darkness'] }] });
    expect(perSpellFreeCastLatchKey(stats, 'Darkness')).toBe('_Shadow_Arts_Darkness_freeCastCount');
  });

  it('null when no per-spell grant lists the spell (shared pools and strangers subscribe to nothing)', () => {
    const magicInitiate = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
    expect(perSpellFreeCastLatchKey(makeStats({ specialActions: [magicInitiate] }), 'Burning Hands')).toBeNull();
    expect(perSpellFreeCastLatchKey(makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] }), 'Fireball')).toBeNull();
    expect(perSpellFreeCastLatchKey(makeStats(), 'False Life')).toBeNull();
  });

  it('a missing caster or spell name yields null (hook guards on a falsy key)', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(perSpellFreeCastLatchKey({ ...stats, name: undefined }, 'False Life')).toBeNull();
    expect(perSpellFreeCastLatchKey(stats, undefined)).toBeNull();
  });

  it('the probe is READ-ONLY', () => {
    seed({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    perSpellFreeCastLatchKey(stats, 'False Life');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
