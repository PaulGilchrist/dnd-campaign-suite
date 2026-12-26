// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// W-MONK #42/#43: 5e (2014 PHB) Martial Arts canonical gate + damage-die
// swap — the 5e twin of attackCalc2024.cla225-martial-arts-gate.test.js.
// Book text (2014 PHB Monk): "You gain the following benefits while you are
// unarmed or wielding only monk weapons and you aren't wearing armor or
// wielding a shield: ... You can roll a d4 in place of the normal damage of
// your unarmed strike or monk weapon. This die changes as you gain monk
// levels, as shown in the Martial Arts column of the Monk table." The gate
// is the shared canUseMartialArts (attackWeaponUtils.js — CLA-225/B2-5, one
// gate for BOTH rulesets by design). The 2014 ladder d4@1-4 / d6@5-10 /
// d8@11-16 / d10@17-20 CAPS AT d10 (Perfect Self does not raise it) and
// rides the disk class_specific.martial_arts rows (public/data/classes.json
// — the same rows classRules.test.js getMonkFeatures pins verbatim from
// disk, so the lane tests here prove only the [level - 1] index consumption
// + the swap, at every band and seam). Lane owner: the 5e getAttacks MA
// block (attackCalc.js) — gate-closure falsifiers, the die ladder, the
// finesse-keeps-its-choice swap stacking, and the off-hand threading.
// Corrupt-die refusal faces live in attackCalc-5e-martial-arts-gate.test.js
// (F15/F17). fixpass#1029 (ledger #12) adds the "accepted 5e leniency"
// block at the bottom: the Greatclub/Scimitar shared-list spread is
// INTENTIONAL (disk lock + lane behavior) — do not "fix" it.
import { readFileSync } from 'fs';
import { describe, it, expect } from 'vitest';
import { getAttacks } from './attackCalc.js';

// ---------------------------------------------------------------------------
// Catalog fixtures — disk-verbatim copies of public/data/equipment.json rows
// (the B2-5 set shared with attackCalc.test.js + the gate-closure faces).
// ---------------------------------------------------------------------------

const CLUB = { name: 'Club', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };
const SICKLE = { name: 'Sickle', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Slashing' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };
const SHORTSWORD = { name: 'Shortsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Light', 'Finesse', 'Monk'] };
const LONGSWORD = { name: 'Longsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d8', damage_type: 'Slashing' }, range: { normal: 5 }, properties: [] };
const LEATHER = { name: 'Leather', equipment_category: 'Armor', armor_category: 'Light' };
const SHIELD = { name: 'Shield', equipment_category: 'Armor', armor_category: 'Shield' };
const BEDROLL = { name: 'Bedroll', equipment_category: 'Adventuring Gear' };

const CATALOG = [CLUB, SICKLE, SHORTSWORD, LONGSWORD, LEATHER, SHIELD, BEDROLL];

// Canonical 2014 lv1-20 ladder from public/data/classes.json (Monk
// class_specific.martial_arts {dice_count: 1, dice_value}). The 5e lane
// reads class_levels by [level - 1] index, so the fixture is the dense
// 20-row array (index === level - 1). The banding formula here mirrors the
// disk; the disk values themselves are pinned verbatim by classRules.test.js.
const LADDER_2014 = Array.from({ length: 20 }, (_, i) => {
    const level = i + 1;
    const die = level <= 4 ? 4 : level <= 10 ? 6 : level <= 16 ? 8 : 10;
    return [level, die];
});
const classLevels = () => LADDER_2014.map(([level, die]) => ({
    level,
    class_specific: { martial_arts: { dice_count: 1, dice_value: die } },
}));

// STR 3 > DEX 2 (the #736 no-max falsifier face): the B2-5 substitution
// must read the LOWER DEX modifier on a non-finesse monk weapon while the
// gate is open. PB derived from level (lv5 → 3).
const monk = (equipped, level = 5) => ({
    name: 'Disciplined_Monk',
    level,
    proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Dexterity', bonus: 2 },
    ],
    inventory: { equipped },
    class: { name: 'Monk', fightingStyles: [], class_levels: classLevels() },
});

const unarmedRows = rows => rows.filter(a => a.name === 'Unarmed Strike');
const rowFor = (rows, name) => rows.find(a => a.name === name);

// ---------------------------------------------------------------------------
// #42 — Gate closure: each disjunct of the canonical gate gets a falsifier.
// Closed = NO MA unarmed rows AND NO die swap (the weapon row keeps its own
// die + Strength, no B2-5 substitution).
// ---------------------------------------------------------------------------

describe('W-MONK #42 gate closure', () => {
    it.each([
        ['armor alone (Leather)', ['Club', 'Leather'], 'Club', '1d4+3'],
        ['a Shield alone', ['Club', 'Shield'], 'Club', '1d4+3'],
        ['a non-Monk weapon (Longsword)', ['Longsword'], 'Longsword', '1d8+3'],
    ])('closes the gate with %s — no MA rows, the weapon keeps its own die on Strength', (_face, equipped, weapon, damage) => {
        const result = getAttacks(CATALOG, [], monk(equipped));

        expect(unarmedRows(result)).toHaveLength(0);
        const row = rowFor(result, weapon);
        expect(row.damage).toBe(damage);
        expect(row.hitBonusFormula).toContain('Strength Bonus (3)');
    });

    it('non-Monk classes never receive MA rows (Fighter with a Club)', () => {
        const result = getAttacks(CATALOG, [], {
            ...monk(['Club']),
            class: { name: 'Fighter', fightingStyles: [] },
        });

        expect(unarmedRows(result)).toHaveLength(0);
        // Fighter club keeps its normal damage — no MA die swap either.
        expect(rowFor(result, 'Club').damage).toBe('1d4+3');
    });

    it('armored unarmed monk falls back to the plain STR row (no MA benefit)', () => {
        const result = getAttacks(CATALOG, [], monk(['Leather']));

        // Gate closed + no weapons → the fallback unarmed strike (Strength,
        // no MA die, no DEX substitution) — the honest non-MA face.
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Unarmed Strike');
        expect(result[0].damage).toBe('1d4+3');
        expect(result[0].hitBonus).toBe(6); // str(3) + prof(3)
        expect(result[0].weaponType).toBe('unarmed');
    });
});

// ---------------------------------------------------------------------------
// #43 — Gate open: the MA die replaces the normal damage of every Monk
// weapon row across the ladder, and the MA unarmed rows carry the same die
// on DEX (B2-5 substitution on the STR>DEX monk).
// ---------------------------------------------------------------------------

describe('W-MONK #43 MA die replaces Monk weapon damage', () => {
    it('lv20 Club-only: club row is 1d10+DEX (B2-5 substitution + swap), MA unarmed rows keep DEX', () => {
        const result = getAttacks(CATALOG, [], monk(['Club'], 20));

        const club = rowFor(result, 'Club');
        expect(club.damage).toBe('1d10+2');
        expect(club.damageFormula).toContain('1d10');
        expect(club.hitBonus).toBe(8); // DEX 2 + PB 6 (B2-5 substitution)
        expect(club.hitBonusFormula).toContain('Dexterity Bonus (2)');

        const unarmed = unarmedRows(result);
        expect(unarmed).toHaveLength(2);
        expect(unarmed.map(a => a.type)).toEqual(['Action', 'Bonus Action']);
        expect(unarmed[0].damage).toBe('1d10+2');
    });

    // Every band interior + every seam (die steps 5/11/17) + both endpoints
    // (an out-of-range [level - 1] read refuses loudly) — the index mapping
    // is pinned at every level where the adjacent row differs.
    const SEAMS = [[1, 4], [4, 4], [5, 6], [10, 6], [11, 8], [16, 8], [17, 10], [20, 10]];
    it.each(SEAMS)('lv%i: MA die 1d%i applies to the Club row and the MA unarmed rows', (level, die) => {
        const result = getAttacks(CATALOG, [], monk(['Club'], level));

        expect(rowFor(result, 'Club').damage).toBe(`1d${die}+2`);
        expect(unarmedRows(result)[0].damage).toBe(`1d${die}+2`);
    });

    it('finesse keeps its choice AND swaps: FINESSE monk weapon on the STR>DEX monk reads max = Strength under the MA die', () => {
        const result = getAttacks(CATALOG, [], monk(['Shortsword'], 11));

        const sword = rowFor(result, 'Shortsword');
        // Finesse branch wins (branch order): max(3,2) = STR +3; the die swap
        // still applies (Monk property) → lv11 die 8.
        expect(sword.damage).toBe('1d8+3');
        expect(sword.hitBonus).toBe(7); // STR 3 + PB 4 (lv11)
        expect(sword.hitBonusFormula).toContain('Strength Bonus (3)');
    });

    it('the off-hand light row swaps too: Club main + Sickle off-hand, no ability on off-hand damage', () => {
        const result = getAttacks(CATALOG, [], monk(['Club', 'Sickle'], 11));

        const club = rowFor(result, 'Club');
        const sickle = result.find(a => a.name === 'Sickle' && a.type === 'Bonus Action');
        expect(club.damage).toBe('1d8+2');
        expect(sickle).toBeDefined();
        // includeAbilityBonusInDamage=false → dice-only off-hand row; the
        // swap still replaces its 1d4 with the lv11 MA die.
        expect(sickle.damage).toBe('1d8');
    });

    it('keeps the gate open for equipped items that are not weapons (Bedroll)', () => {
        const result = getAttacks(CATALOG, [], monk(['Club', 'Bedroll']));

        expect(unarmedRows(result)).toHaveLength(2);
        expect(rowFor(result, 'Club').damage).toBe('1d6+2');
    });
});

// ---------------------------------------------------------------------------
// fixpass#1029 (ledger #12, DECIDED (a)) — the ACCEPTED 5e leniency: the
// Greatclub/Scimitar shared-list spread is INTENTIONAL (adjudicated), pinned
// here so no future pass "fixes" it.
//
// The Scimitar's disk 'Monk' property is the adjudicated 2024-eligibility
// face (owner ruling 5.2 / fixpass#962 — reverting it would contradict that
// ruling). The 2014 derived monk set excludes the Scimitar (Martial Melee —
// attackWeaponUtils.js weaponHasMonk doc), so the property rides the shared
// equipment row into the 5e lane: a 5e Monk wielding a Scimitar gets the
// FULL Martial Arts face the 2014 book would deny. That spread is ACCEPTED,
// not a defect — do NOT "fix" it by stripping the disk 'Monk' (forbidden
// revert) or by schema-splitting the equipment list (excluded feature-scale;
// one version-agnostic row cannot express per-edition properties).
//
// The Greatclub is the spread's other half: its 'Two-Handed' property keeps
// it OUT of the derived set in BOTH lanes (the app's 2024 class text would
// admit it; that per-edition derivation tension was filed out-of-scope by
// ruling 5.2 and resolved by the same no-split ruling).
//
// Pins: disk lock (the exact shared-row property sets) + the 5e-lane
// behavior (gate OPEN on the Scimitar / gate CLOSED on the Greatclub), fed
// by the disk rows THEMSELVES. 2024 twin:
// attackCalc2024.cla225-martial-arts-gate.test.js F23.
// ---------------------------------------------------------------------------

// Disk extraction with the sibling file's load-time guard: these pins test
// the REAL equipment.json rows, and a forbidden revert (stripping the
// Scimitar's 'Monk') or an un-adjudicated property add fails loudly HERE,
// at the source.
const diskEquipment = JSON.parse(readFileSync('public/data/equipment.json', 'utf8'));
const diskWeapon = name => {
    const row = diskEquipment.find(e => e.name === name);
    expect(row, `equipment.json must carry a "${name}" row`).toBeDefined();
    return row;
};
const DISK_SCIMITAR = diskWeapon('Scimitar');
const DISK_GREATCLUB = diskWeapon('Greatclub');

describe('ledger #12 — accepted 5e leniency (Greatclub/Scimitar shared-list spread)', () => {
    it('disk lock: Scimitar carries the adjudicated 2024-eligibility Monk face; Greatclub stays outside the derived set', () => {
        // The exact shared-row property sets — the accepted spread, verbatim.
        expect(DISK_SCIMITAR.properties).toEqual(['Finesse', 'Light', 'Monk']);
        expect(DISK_GREATCLUB.properties).toEqual(['Two-Handed']);
        expect(DISK_GREATCLUB.properties).not.toContain('Monk');
    });

    it('5e lane: the Scimitar OPENS the Martial Arts gate — the accepted leniency the 2014 book would deny', () => {
        // The disk row ITSELF feeds the lane (no transcribed copy): gate
        // open → the MA unarmed rows exist, and the Scimitar row carries the
        // lv20 MA die with finesse STR (the #736 no-max face).
        const result = getAttacks([DISK_SCIMITAR], [], monk(['Scimitar'], 20));

        expect(unarmedRows(result)).toHaveLength(2);
        expect(rowFor(result, 'Scimitar').damage).toBe('1d10+3'); // MA die swap + STR 3 (finesse)
    });

    it('5e lane: the Greatclub CLOSES the gate — the shared 2014 derivation excludes Two-Handed simple melee', () => {
        const result = getAttacks([DISK_GREATCLUB], [], monk(['Greatclub']));

        // Gate closed: no MA unarmed rows, and the Greatclub keeps its own
        // 1d8 on Strength — the accepted shared-derivation face (the 2024-side
        // admission tension is recorded in the block header; the no-split
        // ruling stands — this pin is the accepted behavior, not a defect).
        expect(unarmedRows(result)).toHaveLength(0);
        expect(rowFor(result, 'Greatclub').damage).toBe('1d8+3');
        expect(rowFor(result, 'Greatclub').hitBonusFormula).toContain('Strength Bonus (3)');
    });
});