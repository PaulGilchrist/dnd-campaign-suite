// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// CLA-312 feat-lane regression: once-per-long-rest feat free casts
// (perSpellTracking entries, uses/recharge entries, and the CLA-252/CLA-308
// per-spell passive twins) are FIXED to the level the grant names — the entry's
// declared "Level N Spell" annotation or the spell row's own base level. Before
// the fix these three branches ignored spellLevel entirely, so on a warlock —
// whose popup selector defaults to its only slot tier — Shadow Magic's False
// Life cast FREE at level 5 (30 temp HP for zero slot cost; the spell log row
// carried spellLevel 5 while spell_slots_level_5 stayed 4). The uses_expression
// branch already gated on featureLevel === spellLevel (:101); the three open
// branches now consult freeCastGrantPastBaseLevel and deny past the grant level.
//
// LEDGER DISCIPLINE (sibling-cited, not re-grown):
//   - authorization is READ-ONLY (no setRuntimeValue on this channel);
//   - consume/restore/arity ledgers are owned by shadowTouched / shadowArts /
//     resource-flow lanes — this file pins ONLY the level gate;
//   - fixtures are disk-derived (spells.json rows carry `level`; the Shadow
//     Magic entry mirrors rules.js addShadowTouchedFreeCasts output).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { isFreeCastAuthorized, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));

const diskSpell = (name) => {
  const s = spells2024.find(x => x.name === name);
  if (!s) throw new Error(`disk drift: ${name} absent from 2024 spells.json`);
  return s;
};
const DISK_FALSE_LIFE = diskSpell('False Life');
const DISK_INVISIBILITY = diskSpell('Invisibility');
const DISK_BURNING_HANDS = diskSpell('Burning Hands');
if (DISK_FALSE_LIFE.level !== 1 || DISK_INVISIBILITY.level !== 2 || DISK_BURNING_HANDS.level !== 1) {
  throw new Error('disk drift: fixture spell base levels changed — re-read the fixtures');
}

// Shadow Touched benefit, derived from disk exactly like the shadowTouched lane.
const stFeat = feats2024.find(f => f.name === 'Shadow Touched');
if (!stFeat) throw new Error('disk drift: Shadow Touched row absent from 2024 feats.json');
const stBenefit = stFeat.benefits.find(b => b.automation?.perSpellTracking === true);
if (!stBenefit || stBenefit.name !== 'Shadow Magic') throw new Error("disk drift: Shadow Touched perSpellTracking benefit is no longer named 'Shadow Magic'");
const SHADOW_MAGIC_ENTRY = {
  type: stBenefit.automation.type,
  spell: ['False Life', ...stBenefit.automation.spell],
  name: stBenefit.name,
  uses: 1,
  recharge: stBenefit.automation.recharge,
  perSpellTracking: true,
};

// Magic Initiate 2024 specialActions build byte (matches the HexWarlock disk row:
// {free_spell, spell:'Burning Hands', name:'Level 1 Spell [Instance 1]', uses:1,
// recharge:'long_rest'} — the generic uses/recharge branch).
const MAGIC_INITIATE_ENTRY = {
  type: 'free_spell',
  spell: 'Burning Hands',
  name: 'Level 1 Spell [Instance 1]',
  uses: 1,
  recharge: 'long_rest',
};

// CLA-308 Shadow Arts passive (the perSpellFreeCastAvailable twin carrier).
const SHADOW_ARTS_PASSIVE = {
  type: 'shadow_arts',
  name: 'Shadow Arts',
  freeCastSpells: ['Darkness', 'Darkvision', 'Pass Without Trace', 'Silence'],
  usesMax: 1,
  recharge: 'long_rest',
};

const CAMPAIGN = 'test-campaign';
const PLAYER = 'HexWarlock';

function makeStats({ specialActions = [], passives = [], warlock = true } = {}) {
  return {
    name: PLAYER,
    rules: '2024',
    level: 20,
    class: { name: warlock ? 'Warlock' : 'Wizard', major: { name: 'The Hex' } },
    spellAbilities: {
      spell_slots_level_5: warlock ? 4 : 0,
      // Feat-granted rows ride the caster's list at their DISK base level
      // (spellCalc2024 remaps grant rows onto full DB detail).
      spells: [
        { ...DISK_FALSE_LIFE, prepared: 'Always' },
        { ...DISK_INVISIBILITY, prepared: 'Always' },
        { ...DISK_BURNING_HANDS, prepared: 'Always' },
        { ...diskSpell('Darkness'), prepared: 'Always' },
      ],
    },
    automation: { actions: [], bonusActions: [], specialActions, passives },
  };
}

// Fresh latches: every absent key reads null (store-faithful, #1517).
function seedRuntime(map = {}) {
  getRuntimeValue.mockImplementation((_characterKey, key) => (key in map ? map[key] : null));
}

describe('CLA-312 feat-lane level gate — daily free casts never escalate past the grant level', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedRuntime();
  });

  it('perSpellTracking entry: fresh counters authorize at each spell row base level', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(isFreeCastAuthorized(PLAYER, 'False Life', 1, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(PLAYER, 'Invisibility', 2, stats, CAMPAIGN)).toBe(true);
  });

  it('perSpellTracking entry: the warlock face — level 5 selection is NOT free (it pays a slot)', () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    // Pre-fix this returned true: the branch never consulted spellLevel, so the
    // popup paired "Free Cast" with the caster's only slot tier and the cast
    // landed 2d4+24 temp HP for nothing.
    expect(isFreeCastAuthorized(PLAYER, 'False Life', 5, stats, CAMPAIGN)).toBe(false);
    // Denial is per-spell by ROW level: Invisibility is a lv2 grant, so 2 is
    // free while 5 still pays.
    expect(isFreeCastAuthorized(PLAYER, 'Invisibility', 5, stats, CAMPAIGN)).toBe(false);
    // The denial channel is read-only: the escalated query never consumes the latch.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('uses/recharge entry (Magic Initiate): authorizes at the lv1 grant, denies an escalated level', () => {
    const stats = makeStats({ specialActions: [MAGIC_INITIATE_ENTRY] });
    expect(isFreeCastAuthorized(PLAYER, 'Burning Hands', 1, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(PLAYER, 'Burning Hands', 5, stats, CAMPAIGN)).toBe(false);
  });

  it('per-spell passive twin (CLA-308 Shadow Arts): base level free, escalated level denied', () => {
    const stats = makeStats({ passives: [SHADOW_ARTS_PASSIVE] });
    expect(isFreeCastAuthorized(PLAYER, 'Darkness', 2, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(PLAYER, 'Darkness', 5, stats, CAMPAIGN)).toBe(false);
  });

  it('a spent counter stays denied at base level (existing halt face unchanged)', () => {
    seedRuntime({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    expect(isFreeCastAuthorized(PLAYER, 'False Life', 1, stats, CAMPAIGN)).toBe(false);
  });

  it('an unresolvable base level (spell off the caster list, custom entry) stays unguarded', () => {
    // The gate denies only when it can PROVE escalation. A custom specialActions
    // entry naming a spell the caster's spellAbilities never carried has no row
    // level and no declared "level N" annotation — behavior stays byte-identical
    // to pre-fix (no fabricated denial that could kill legitimate custom grants).
    const entry = { type: 'free_spell', spell: 'Custom Brew Spell', name: 'Custom Feature', uses: 1, recharge: 'long_rest' };
    const stats = makeStats({ specialActions: [entry] });
    seedRuntime({ '_Custom_Feature_freeCastCount': 1 });
    expect(isFreeCastAuthorized(PLAYER, 'Custom Brew Spell', 5, stats, CAMPAIGN)).toBe(true);
  });

  it('payment seam honors the revocation: a flagged-free lv5 cast REFUTES the flag and pays the slot', async () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await prepareSpellCast(
      { ...DISK_FALSE_LIFE, prepared: 'Always' }, {},
      {
        playerName: PLAYER,
        playerStats: stats,
        campaignName: CAMPAIGN,
        isUpcast: true,
        upcastLevel: 5,
        freeCastAuthorized: true, // caller claim past the fixed level — must be refuted
      },
    );
    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    // The refutation pays spell_slots_level_5 (4 -> 3); the feat latch is never touched.
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, 'spell_slots_level_5', 3, CAMPAIGN]]);
    const refuted = errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'));
    expect(refuted.length).toBe(1);
    errSpy.mockRestore();
  });

  it('free cast at the base level still lands free and consumes the feat latch only', async () => {
    const stats = makeStats({ specialActions: [SHADOW_MAGIC_ENTRY] });
    const result = await prepareSpellCast(
      { ...DISK_FALSE_LIFE, prepared: 'Always' }, {},
      {
        playerName: PLAYER,
        playerStats: stats,
        campaignName: CAMPAIGN,
        isUpcast: false,
        freeCastAuthorized: true,
      },
    );
    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(result.modifiedSpell.level).toBe(1);
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, '_Shadow_Magic_False_Life_freeCastCount', 0, CAMPAIGN]]);
    expect(getRuntimeValue.mock.calls.filter(c => c[1] === 'spell_slots_level_1')).toEqual([]);
  });
});
