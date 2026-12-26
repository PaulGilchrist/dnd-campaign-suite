// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Base unit lane for damageUtils.js: damage-type extraction/formatting, resistance
// notices, change-data envelope handling (falsy campaign / not-ok / missing
// summary / fetch error), creature+target lookup, and AC math.
// 2026-12-25 pass: consolidated negative-path and sibling-lookup tests
// (extractDamageTypes, getResistanceNotice, attacker→target) — same assertions,
// fewer it-blocks; no coverage change.
// NOT owned here (sibling lanes — do not re-drive):
//   - URL construction: changeDataSnapshot.test.js (getCombatContext delegates
//     the fetch to changeDataSnapshot.fetchCampaignChangeData);
//   - LIVE-vs-baked activeCreatureName precedence:
//     damageUtils.live-active-boundary.test.js;
//   - console-level stall-escape / fault logging: damageUtils.stall-escape.test.js;
//   - legendary-uses economy truth-table: monsterLegendaryUses.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(),
}));

vi.mock('../core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import {
  extractDamageTypes,
  formatDamageTypes,
  getResistanceNotice,
  getCombatContext,
  findCreatureByName,
  getTargetFromAttacker,
  getAttackerTargetName,
  computePlayerAc,
  computeAcEstimate,
} from './damageUtils.js';

import { loadEquipment } from '../../ui/dataLoader.js';
import { parseMagicItemName } from '../core/attackCalc.js';

// ── Helpers ─────────────────────────────────────────────────────

const armor = (name, base, dex = {}) => ({
  name,
  equipment_category: 'Armor',
  armor_class: { base, ...dex },
});

const shield = (name = 'Shield') => ({ name, equipment_category: 'Shield' });

const cs = (...creatures) => ({ round: 1, creatures });

const dexChar = (dex, equipped) => ({
  abilities: [dex],
  ...(equipped ? { inventory: { equipped } } : {}),
});

function stubFetch(payload) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(payload),
  })));
}

// ── extractDamageTypes ────────────────────────────────────────

describe('extractDamageTypes', () => {
  it('returns [] for missing, non-string, type-free, or near-miss (word-boundary) descriptions', () => {
    for (const input of [null, undefined, 42, {}, [], 'The monster roars aggressively', 'The target takes no damage']) {
      expect(extractDamageTypes(input)).toEqual([]);
    }
    // A prefix must be leading AND end on a word boundary — longer words are not partial matches.
    expect(extractDamageTypes('Thundering noise')).toEqual([]);
    expect(extractDamageTypes('Acidic')).toEqual([]);
    expect(extractDamageTypes('Fireball')).toEqual([]);
  });

  it('finds every published damage type, case-insensitively, in fixed rules-table order', () => {
    // Full census: every 5e damage type is individually recognisable, so a
    // DAMAGE_TYPES-table regression (a dropped type) fails here.
    for (const dt of [
      'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning',
      'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder',
    ]) {
      expect(extractDamageTypes(`${dt} damage`)).toEqual([dt]);
    }
    expect(extractDamageTypes('The blade deals 1d8 slashing damage')).toEqual(['Slashing']);
    // No "damage" keyword required — the type word alone is enough.
    expect(extractDamageTypes('necrotic blast')).toEqual(['Necrotic']);
    expect(extractDamageTypes('COLD DAMAGE')).toEqual(['Cold']);
    expect(extractDamageTypes('Deals 2d6 fire and lightning damage')).toEqual(['Fire', 'Lightning']);
    // Output order is the fixed rules-table order, not mention order.
    expect(extractDamageTypes('fire damage and cold damage')).toEqual(['Cold', 'Fire']);
  });
});

// ── formatDamageTypes ──────────────────────────────────────────

describe('formatDamageTypes', () => {
  it('joins types with / and returns null when there is nothing to join', () => {
    expect(formatDamageTypes(null)).toBeNull();
    expect(formatDamageTypes(undefined)).toBeNull();
    expect(formatDamageTypes([])).toBeNull();
    expect(formatDamageTypes(['Fire'])).toBe('Fire');
    expect(formatDamageTypes(['Fire', 'Necrotic'])).toBe('Fire/Necrotic');
    expect(formatDamageTypes(['Cold', 'Thunder', 'Force'])).toBe('Cold/Thunder/Force');
  });
});

// ── getResistanceNotice ────────────────────────────────────────

describe('getResistanceNotice', () => {
  it('returns null when nothing matches or there is nothing to match', () => {
    expect(getResistanceNotice(null, [], [], 'Orc')).toBeNull();
    expect(getResistanceNotice(undefined, [], [], 'Orc')).toBeNull();
    expect(getResistanceNotice([], [], [], 'Orc')).toBeNull();
    expect(getResistanceNotice([undefined], ['Fire'], [], 'Dragon')).toBeNull();
    expect(getResistanceNotice([''], ['Fire'], [], 'Dragon')).toBeNull();
    expect(getResistanceNotice(['Fire'], undefined, undefined, 'Goblin')).toBeNull();
    expect(getResistanceNotice(['Fire'], ['cold'], ['lightning'], 'Orc')).toBeNull();
  });

  it('composes IMMUNE / resists notices case-insensitively; immunity wins per type and suppresses the resist line', () => {
    expect(getResistanceNotice(['Fire'], [], ['fire'], 'Dragon')).toBe('Dragon is IMMUNE to Fire');
    expect(getResistanceNotice(['Cold'], ['Cold'], [], 'Ice Golem')).toBe('Ice Golem resists Cold');
    expect(getResistanceNotice(['NECROTIC'], [], ['necrotic'], 'Skeleton')).toBe('Skeleton is IMMUNE to NECROTIC');
    expect(getResistanceNotice(['Fire', 'Cold'], [], ['fire', 'cold'], 'Dragon')).toBe('Dragon is IMMUNE to Fire, Cold');
    expect(getResistanceNotice(['Fire', 'Cold'], ['fire', 'cold'], [], 'Orc')).toBe('Orc resists Fire, Cold');

    // Immunity beats resistance per type; any immunity suppresses the resist line entirely.
    expect(getResistanceNotice(['Fire'], ['fire'], ['fire'], 'Dragon')).toBe('Dragon is IMMUNE to Fire');
    // Mixed lists: immune types reported, resisted types dropped entirely.
    expect(getResistanceNotice(['Fire', 'Cold'], ['cold'], ['fire'], 'Dragon')).toBe('Dragon is IMMUNE to Fire');
    // [undefined, 'Fire'] skips the empty entry and still notices the immunity.
    expect(getResistanceNotice([undefined, 'Fire'], [], ['fire'], 'Dragon')).toBe('Dragon is IMMUNE to Fire');
  });
});

// ── getCombatContext ────────────────────────────────────────────

describe('getCombatContext', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns null without fetching when campaignName is falsy', async () => {
    vi.stubGlobal('fetch', vi.fn());
    for (const name of [null, undefined, '']) {
      expect(await getCombatContext(name)).toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns the combatSummary verbatim on ok, null on not-ok / missing summary / fetch error', async () => {
    // The not-ok and network-fault paths log at console.error BY DESIGN —
    // the log-level law is pinned in damageUtils.stall-escape.test.js; here
    // the spy only silences the expected noise and counts the disclosures.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const summary = { creatures: [{ name: 'Goblin' }] };
    stubFetch({ combatSummary: summary });
    expect(await getCombatContext('test')).toBe(summary);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: 'Server Error' }));
    expect(await getCombatContext('test')).toBeNull();

    stubFetch({ otherField: 'data' });
    expect(await getCombatContext('test')).toBeNull();

    fetch.mockRejectedValueOnce(new Error('network error'));
    expect(await getCombatContext('test')).toBeNull();

    // Exactly the two genuine fault paths disclose; ok and missing-summary stay silent.
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});

// ── findCreatureByName ─────────────────────────────────────────

describe('findCreatureByName', () => {
  it('returns null when combatSummary has no creatures list or name is falsy', () => {
    expect(findCreatureByName(null, 'Goblin')).toBeNull();
    expect(findCreatureByName({}, 'Goblin')).toBeNull();
    const summary = cs({ name: 'Goblin' });
    expect(findCreatureByName(summary, null)).toBeNull();
    expect(findCreatureByName(summary, '')).toBeNull();
  });

  it('prefers an exact match, then the first WORD-BOUNDARY prefix match; anything else is falsy', () => {
    // Prefix candidate is listed FIRST; exact must still win.
    const summary = cs({ name: 'Goblin Grunt' }, { name: 'Goblin' });
    expect(findCreatureByName(summary, 'Goblin').name).toBe('Goblin');
    expect(findCreatureByName(summary, 'Goblin Grunt').name).toBe('Goblin Grunt');

    // No exact — first prefix match wins.
    const prefixOnly = cs({ name: 'Goblin Grunt' }, { name: 'Goblin Boss' });
    expect(findCreatureByName(prefixOnly, 'Goblin').name).toBe('Goblin Grunt');

    // No match at all: raw Array#find miss → falsy (undefined, not guarded to null).
    expect(findCreatureByName(summary, 'Orc')).toBeFalsy();

    // A prefix must be leading AND end on a word boundary.
    const dungeon = cs({ name: 'Dungeon Master' });
    expect(findCreatureByName(dungeon, 'Dune')).toBeFalsy();
    expect(findCreatureByName(dungeon, 'Dun')).toBeFalsy();
    expect(findCreatureByName(dungeon, 'Master')).toBeFalsy();
  });
});

// ── getTargetFromAttacker / getAttackerTargetName ─────────────

describe('attacker → target lookup', () => {
  it('resolves the attacker targetName to the target creature object (getTargetFromAttacker) and the raw name (getAttackerTargetName); null when any link is unresolvable', () => {
    const fighter = { name: 'Fighter' };
    expect(getTargetFromAttacker(cs({ name: 'Goblin', targetName: 'Fighter' }, fighter), 'Goblin')).toBe(fighter);

    // Null combatSummary / attacker absent / no targetName / target not in initiative.
    const summary = cs({ name: 'Orc' }, { name: 'Goblin', targetName: 'MissingTarget' });
    expect(getTargetFromAttacker(null, 'Goblin')).toBeNull();
    expect(getTargetFromAttacker(summary, 'Ghost')).toBeNull();
    expect(getTargetFromAttacker(summary, 'Orc')).toBeNull();
    expect(getTargetFromAttacker(summary, 'Goblin')).toBeNull();

    // getAttackerTargetName: the raw targetName when present, null otherwise
    // (including empty-string and explicit-undefined).
    expect(getAttackerTargetName(cs({ name: 'Goblin', targetName: 'Fighter' }), 'Goblin')).toBe('Fighter');
    expect(getAttackerTargetName(null, 'Goblin')).toBeNull();
    expect(getAttackerTargetName(cs({ name: 'Orc' }), 'Ghost')).toBeNull();
    expect(getAttackerTargetName(cs({ name: 'Goblin' }), 'Goblin')).toBeNull();
    expect(getAttackerTargetName(cs({ name: 'Goblin', targetName: undefined }), 'Goblin')).toBeNull();
    expect(getAttackerTargetName(cs({ name: 'Goblin', targetName: '' }), 'Goblin')).toBeNull();
  });
});

// ── computePlayerAc (loadEquipment + parseMagicItemName stubs) ────

describe('computePlayerAc', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Contract stub for the OTHER module: strip "+N " magic prefixes.
    parseMagicItemName.mockImplementation(name => ({
      baseName: String(name).replace(/^\+\d+\s/, ''),
    }));
  });

  it('returns 10 for a null character WITHOUT loading equipment; 10 + Dex on every unarmored path (empty equipment table, missing inventory)', async () => {
    expect(await computePlayerAc(null)).toBe(10);
    expect(loadEquipment).not.toHaveBeenCalled();

    // Empty equipment table → early unarmored fallback (one queued [] per call).
    loadEquipment.mockResolvedValueOnce([]);
    expect(await computePlayerAc({})).toBe(10);

    loadEquipment.mockResolvedValueOnce([]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 16 }))).toBe(13);
    loadEquipment.mockResolvedValueOnce([]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 4 }))).toBe(14);
    loadEquipment.mockResolvedValueOnce([]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: -2 }))).toBe(8);

    // Non-empty table but no inventory.equipped → the equipped loop skips to
    // the 10 + Dex fallback (distinct branch from the early return above).
    loadEquipment.mockResolvedValueOnce([armor('Chain Mail', 16)]);
    expect(await computePlayerAc({ abilities: [{ name: 'Dexterity', bonus: 2 }] })).toBe(12);
  });

  it('applies armor_class: base only, +dex, max_bonus cap, negative dex, missing fields', async () => {
    // No dex_bonus flag → Dex ignored entirely (even +5).
    loadEquipment.mockResolvedValueOnce([armor('Chain Mail', 16)]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 20 }, ['Chain Mail']))).toBe(16);

    // dex_bonus:true → full dex.
    loadEquipment.mockResolvedValueOnce([armor('Leather Armor', 11, { dex_bonus: true })]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 18 }, ['Leather Armor']))).toBe(15);

    // Capped dex.
    loadEquipment.mockResolvedValueOnce([armor('Studded Leather', 12, { dex_bonus: true, max_bonus: 2 })]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 5 }, ['Studded Leather']))).toBe(14);

    // max_bonus 0 blocks dex without disabling the armor itself.
    loadEquipment.mockResolvedValueOnce([armor('Heavy Plate', 18, { dex_bonus: true, max_bonus: 0 })]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 5 }, ['Heavy Plate']))).toBe(18);

    // null max_bonus means no effective cap (defaults to 99).
    loadEquipment.mockResolvedValueOnce([armor('Armor', 11, { dex_bonus: true, max_bonus: null })]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 5 }, ['Armor']))).toBe(16);

    // Negative dex applies through armor.
    loadEquipment.mockResolvedValueOnce([armor('Leather Armor', 11, { dex_bonus: true })]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: -2 }, ['Leather Armor']))).toBe(9);

    // Wearing two armors: the LAST one in the equipped list wins (current behavior).
    loadEquipment.mockResolvedValueOnce([
      armor('Leather Armor', 11, { dex_bonus: true }),
      armor('Chain Mail', 16),
    ]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Leather Armor', 'Chain Mail']))).toBe(16);
  });

  it('adds the +2 shield exactly once on both arms — armored and shield-only (fix#1213)', async () => {
    // Armored + shield: unchanged 14 + 2 = 16.
    loadEquipment.mockResolvedValueOnce([armor('Scale Mail', 14), shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 10 }, ['Scale Mail', 'Shield']))).toBe(16);

    // Shield listed BEFORE armor: armor's contribution must not wipe the shield (+ held).
    loadEquipment.mockResolvedValueOnce([shield(), armor('Scale Mail', 14)]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 10 }, ['Shield', 'Scale Mail']))).toBe(16);

    // Shield-only, RAW: 10 + dex + shield = 10 + 3 + 2 = 15.
    // Pre-fix the !hasArmor fallback recomputed 10+dex = 13, discarding the +2
    // (honest pin flipped to lawful per #1213).
    loadEquipment.mockResolvedValueOnce([shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Shield']))).toBe(15);

    // Shield-only with negative dex: 10 + (-1) + 2 = 11.
    loadEquipment.mockResolvedValueOnce([shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: -1 }, ['Shield']))).toBe(11);

    // Disk-faithful shield row (equipment_category "Shield" + armor_category "Shield",
    // public/data/equipment.json:4139-4156 — owner ruling 2026-12-18 corrected the
    // category from "Armor": a shield is not armor): recognized as shield via the
    // equipment_category leg, +2 lands.
    loadEquipment.mockResolvedValueOnce([{
      name: 'Shield', equipment_category: 'Shield', armor_category: 'Shield',
      armor_class: { base: 2, dex_bonus: false, max_bonus: null },
    }]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Shield']))).toBe(15);

    // Magic-prefixed shield resolves via stripped baseName; enhancement not double-counted.
    loadEquipment.mockResolvedValueOnce([shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['+1 Shield']))).toBe(15);

    // No equipment at all: unarmored base 10 + dex (no spurious shield).
    loadEquipment.mockResolvedValueOnce([shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, []))).toBe(13);

    // Two shields equipped: accumulates per row (current behavior — inventory
    // hygiene caps real chars at one shield; honest pin).
    loadEquipment.mockResolvedValueOnce([shield(), shield()]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Shield', 'Shield']))).toBe(17);
  });

  it('resolves magic-prefixed names, ignores unknown items, non-armor categories, and missing armor_class', async () => {
    // "+2 Plate Armor" resolves via stripped baseName; its own +2 is not double-counted here.
    loadEquipment.mockResolvedValueOnce([armor('Plate Armor', 18)]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', baseScore: 10 }, ['+2 Plate Armor']))).toBe(18);

    // Unknown equipment name → unarmored fallback.
    loadEquipment.mockResolvedValueOnce([]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Ghost Armor']))).toBe(13);

    // Non-armor category (Potion) is skipped; armor still counts.
    loadEquipment.mockResolvedValueOnce([armor('Chain Shirt', 13, { dex_bonus: true, max_bonus: 2 }), { name: 'Potion', equipment_category: 'Other' }]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 5 }, ['Chain Shirt', 'Potion']))).toBe(15);

    // Mis-tagged Armor item with no armor_class: base falls to 0, and the
    // null sentinel (armorAc !== null) keeps that lawful 0 instead of the
    // 10+dex fallback (current, honest pin).
    loadEquipment.mockResolvedValueOnce([{ name: 'Magic Sword', equipment_category: 'Armor' }]);
    expect(await computePlayerAc(dexChar({ name: 'Dexterity', bonus: 3 }, ['Magic Sword']))).toBe(0);
  });
});

// ── computeAcEstimate (sync, no IO) ────────────────────────────

describe('computeAcEstimate', () => {
  it('estimates 10 without character/abilities/Dexterity, else 10 + the Dex modifier', () => {
    // Guard paths.
    expect(computeAcEstimate(null)).toBe(10);
    expect(computeAcEstimate({})).toBe(10);
    expect(computeAcEstimate({ abilities: [{ name: 'Strength', bonus: 5 }] })).toBe(10);

    // Explicit bonus preferred over baseScore; otherwise derived; negatives included.
    expect(computeAcEstimate({ abilities: [{ name: 'Dexterity', bonus: 3 }] })).toBe(13);
    expect(computeAcEstimate({ abilities: [{ name: 'Dexterity', bonus: 3, baseScore: 20 }] })).toBe(13);
    expect(computeAcEstimate({ abilities: [{ name: 'Dexterity', baseScore: 18 }] })).toBe(14);
    expect(computeAcEstimate({ abilities: [{ name: 'Dexterity', baseScore: 10 }] })).toBe(10);
    expect(computeAcEstimate({ abilities: [{ name: 'Dexterity', baseScore: 7 }] })).toBe(8);
  });
});
