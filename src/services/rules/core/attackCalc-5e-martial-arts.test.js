// @maintained-by-ai 2026-12-20
// W-MONK #42/#43: 5e (2014 PHB) Martial Arts canonical gate + damage-die
// swap — the 5e twin of attackCalc2024.cla225-martial-arts-gate.test.js.
// Book text (2014 PHB Monk, rules-verified against the 2014 SRD page):
// "You gain the following benefits while you are unarmed or wielding only
// monk weapons and you aren't wearing armor or wielding a shield: ... You
// can roll a d4 in place of the normal damage of your unarmed strike or
// monk weapon. This die changes as you gain monk levels, as shown in the
// Martial Arts column of the Monk table."
// The gate is the shared canUseMartialArts (attackWeaponUtils.js — CLA-225/
// B2-5, shared by BOTH rulesets by design; the 2014 conditions match the
// canonical gate exactly — no fork). The 2014 ladder
// d4@1-4 / d6@5-10 / d8@11-16 / d10@17-20 CAPS AT d10 (Perfect Self does
// not raise it — the d12 is the 2024 ladder's top) and rides the disk
// class_specific.martial_arts rows (public/data/classes.json, the same
// rows classRules.test.js getMonkFeatures pins).
// Lane owner: the 5e getAttacks MA block (attackCalc.js) — gate closure
// falsifiers (armor / Shield / non-monk weapon / non-Monk class / fallback
// face), the lv1-20 die ladder on the Monk weapon rows + MA unarmed rows,
// the finesse-keeps-its-choice swap stacking, and the off-hand threading.
// fixpass#1029 (ledger #12, SESSION 34 wave 2) adds the "accepted 5e
// leniency" block at the bottom: the Greatclub/Scimitar shared-list spread
// is INTENTIONAL (disk lock + lane behavior) — do not "fix" it.
import { readFileSync } from 'fs';
import { describe, it, expect } from 'vitest';
import { getAttacks } from './attackCalc.js';

// ---------------------------------------------------------------------------
// Catalog fixtures — copied from public/data/equipment.json via the B2-5 set
// in attackCalc.test.js (disk-verified 2026-12-20) + the cla225 Shield/Bedroll
// gate-closure faces.
// ---------------------------------------------------------------------------

const QUARTERSTAFF = { name: 'Quarterstaff', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Versatile', 'Monk'] };
const CLUB = { name: 'Club', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };
const SICKLE = { name: 'Sickle', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Slashing' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };
const SHORTSWORD = { name: 'Shortsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Light', 'Finesse', 'Monk'] };
const LONGSWORD = { name: 'Longsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d8', damage_type: 'Slashing' }, range: { normal: 5 }, properties: [] };
const LEATHER = { name: 'Leather', equipment_category: 'Armor', armor_category: 'Light' };
const SHIELD = { name: 'Shield', equipment_category: 'Armor', armor_category: 'Shield' };
const BEDROLL = { name: 'Bedroll', equipment_category: 'Adventuring Gear' };

const CATALOG = [QUARTERSTAFF, CLUB, SICKLE, SHORTSWORD, LONGSWORD, LEATHER, SHIELD, BEDROLL];

// Canonical 2014 lv1-20 ladder from public/data/classes.json (Monk
// class_specific.martial_arts {dice_count: 1, dice_value}): d4 lv1-4, d6
// lv5-10, d8 lv11-16, d10 lv17-20 — CAPS AT d10. The 5e lane reads
// class_levels by [level - 1] index, so the fixture is the dense 20-row
// array (index === level - 1), each row carrying the disk's
// class_specific.martial_arts shape.
const LADDER_2014 = Array.from({ length: 20 }, (_, i) => {
    const level = i + 1;
    const die = level <= 4 ? 4 : level <= 10 ? 6 : level <= 16 ? 8 : 10;
    return [level, die];
});
const classLevels = () => LADDER_2014.map(([level, die]) => ({
    level,
    class_specific: { martial_arts: { dice_count: 1, dice_value: die } },
}));

// STR 3 > DEX 2 (the #736 no-max falsifier face from attackCalc.test.js):
// the B2-5 substitution must read the LOWER DEX modifier on a non-finesse
// monk weapon while the gate is open. PB derived from level (lv5 → 3).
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
// #42 — Gate closure: each disjunct of the canonical gate gets its own
// falsifier. Closed = NO MA unarmed rows AND NO die swap (the Monk weapon
// row keeps its own die + Strength).
// ---------------------------------------------------------------------------

describe('W-MONK #42 armor/shield gate', () => {
    it('closes the gate with armor alone (Leather, no Shield)', () => {
        const result = getAttacks(CATALOG, [], monk(['Club', 'Leather']));

        expect(unarmedRows(result)).toHaveLength(0);
        // No swap: the Club keeps its own 1d4; non-finesse + gate closed → Strength +3.
        expect(rowFor(result, 'Club').damage).toBe('1d4+3');
        expect(rowFor(result, 'Club').hitBonusFormula).toContain('Strength Bonus (3)');
    });

    it('closes the gate with a Shield alone (no armor)', () => {
        const result = getAttacks(CATALOG, [], monk(['Club', 'Shield']));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(rowFor(result, 'Club').damage).toBe('1d4+3');
    });

    it('closes the gate while wielding a non-Monk weapon (Longsword)', () => {
        const result = getAttacks(CATALOG, [], monk(['Longsword']));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(rowFor(result, 'Longsword').damage).toBe('1d8+3');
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
// weapon row across the full canonical lv1-20 ladder, and the MA unarmed
// rows (#42) carry the same die on DEX.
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

    it.each(LADDER_2014)('lv%i: MA die 1d%i applies to the Club row and the MA unarmed rows', (level, die) => {
        const result = getAttacks(CATALOG, [], monk(['Club'], level));

        expect(rowFor(result, 'Club').damage).toBe(`1d${die}+2`);
        const unarmed = unarmedRows(result);
        expect(unarmed).toHaveLength(2);
        expect(unarmed[0].damage).toBe(`1d${die}+2`);
    });

    it('every equipped Monk weapon row swaps (Club + Quarterstaff at lv11)', () => {
        const result = getAttacks(CATALOG, [], monk(['Club', 'Quarterstaff'], 11));

        expect(rowFor(result, 'Club').damage).toBe('1d8+2');
        expect(rowFor(result, 'Quarterstaff').damage).toBe('1d8+2');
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
// fixpass#1029 (ledger #12, SESSION 34 wave 2) — the ACCEPTED 5e leniency:
// the Greatclub/Scimitar shared-list spread is INTENTIONAL (adjudicated).
//
// Ruling (test-maintain-gated.md ledger #12, DECIDED (a)): ACCEPT the
// documented 5e leniency + this explicit 5e-lane pin. One version-agnostic
// equipment.json row cannot express per-edition properties without schema
// work (edition split = feature-scale, EXCLUDED); the Scimitar's disk 'Monk'
// property is the ADJUDICATED 2024-eligibility face (owner ruling 5.2 /
// fixpass#962 — reverting it would contradict that ruling). The 2014 derived
// monk set excludes the Scimitar (Martial Melee — attackWeaponUtils.js
// weaponHasMonk doc), so the property rides the shared row into the 5e lane:
// a 5e Monk wielding a Scimitar gets the FULL Martial Arts face the 2014 book
// would deny. That spread is ACCEPTED, not a defect — do NOT "fix" it by
// stripping the disk 'Monk' (forbidden revert) or by schema-splitting the
// equipment list (excluded feature-scale).
//
// The Greatclub is the spread's other half: its 'Two-Handed' property keeps
// it OUT of the derived set in BOTH lanes (the app's own 2024 class text —
// public/data/2024/classes.json Monk L1, bare "Simple Melee weapons" — would
// admit it; that per-edition derivation tension was filed out-of-scope by
// ruling 5.2 and resolved by the same no-split ruling). The 5e closure below
// is the shared-derivation face the ruling accepted.
//
// Pins: disk lock (the exact shared-row property sets) + the 5e-lane behavior
// (gate OPEN on the Scimitar / gate CLOSED on the Greatclub), fed by the disk
// rows THEMSELVES. 2024 twin: attackCalc2024.cla225-martial-arts-gate.test.js
// F23 (the Scimitar gate pin — the adjudicated 2024 face this leniency rides).
// ---------------------------------------------------------------------------

// Disk extraction with the sibling file's load-time guard (the
// attackCalc-5e-attacks.test.js idiom): these pins test the REAL
// equipment.json rows, and a forbidden revert (stripping the Scimitar's
// 'Monk') or an un-adjudicated property add fails loudly HERE, at the source.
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
        // The disk row ITSELF feeds the lane (no transcribed copy): gate open
        // → the MA unarmed rows exist + the Scimitar row carries the lv20 MA
        // die (d10). Finesse keeps its choice: STR +3 (the #736 no-max face).
        const result = getAttacks([DISK_SCIMITAR], [], monk(['Scimitar'], 20));

        const unarmed = unarmedRows(result);
        expect(unarmed).toHaveLength(2);
        expect(unarmed.map(a => a.type)).toEqual(['Action', 'Bonus Action']);
        expect(unarmed[0].damage).toBe('1d10+2'); // lv20 MA die d10 + DEX 2

        const scimitar = rowFor(result, 'Scimitar');
        expect(scimitar.damage).toBe('1d10+3'); // MA die swap + STR 3 (finesse)
        expect(scimitar.hitBonus).toBe(9); // STR 3 + PB 6
        expect(scimitar.hitBonusFormula).toContain('Strength Bonus (3)');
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