// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:18:56
// Lane: the 5e Martial Arts gate's REFUSAL faces — attackCalc.js
// pushMartialArtsBenefits' corrupt-die validation (F15 fixpass#950, F17
// fixpass#953, #1006 fractional faces) + the #1243 dexterity mirror. The 5e
// lane reads the raw disk class_specific.martial_arts row BY POSITION
// ([level - 1] index); the guards validate BOTH faces (Number-normalized,
// integer-and-positive — the contract of both classRules getters) BEFORE
// building the expression, and refuse BOTH the die swap and the MA unarmed
// rows (the #1243 idiom) with one loud console.error. The 5e disk authors
// valid faces on every Monk row (20/20 census, #947), so these faces are
// reachable only via a corrupt character file — the guard is the family law,
// not a disk-reachability bet.
// NOT owned here: the gate-open/closed happy path + the d4→d10 ladder
// (attackCalc-5e-martial-arts.test.js), the fallback STR lane's row bytes
// (attackCalc-5e-fallback-guard.test.js), the 2024 twin
// (attackCalc2024.cla225-martial-arts-gate.test.js — its getter + consumer
// double-log is a DIFFERENT count convention; this lane validates inline at
// the consumer, so every refusal logs exactly ONCE).
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc.js';

// Catalog fixture — copied from the sibling lane owner
// (attackCalc-5e-martial-arts.test.js, disk-verified against
// public/data/equipment.json).
const CLUB = { name: 'Club', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };
const CATALOG = [CLUB];

// Canonical 2014 lv1-20 ladder from public/data/classes.json (Monk
// class_specific.martial_arts {dice_count: 1, dice_value}): d4 lv1-4, d6
// lv5-10, d8 lv11-16, d10 lv17-20. The 5e lane reads class_levels by
// [level - 1] index, so the corrupt row must sit at the level-matching
// index of the dense array.
const LADDER_2014 = Array.from({ length: 20 }, (_, i) => {
    const level = i + 1;
    const die = level <= 4 ? 4 : level <= 10 ? 6 : level <= 16 ? 8 : 10;
    return [level, die];
});

// STR 3 > DEX 2 (the sibling's #736 no-max falsifier face): the gate stays
// open on refusal (canUseMartialArts does not read the die), so the B2-5
// substitution still reads DEX +2 on the non-finesse Club. PB at lv5 = 3.
const corruptRowMonk = (corruptMartialArts, level = 5) => {
    const classLevels = LADDER_2014.map(([lv, die]) => ({
        level: lv,
        class_specific: { martial_arts: { dice_count: 1, dice_value: die } },
    }));
    classLevels[level - 1] = { level, class_specific: { martial_arts: corruptMartialArts } };
    return {
        name: 'Disciplined_Monk',
        level,
        proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
        abilities: [
            { name: 'Strength', bonus: 3 },
            { name: 'Dexterity', bonus: 2 },
        ],
        inventory: { equipped: ['Club'] },
        class: { name: 'Monk', fightingStyles: [], class_levels: classLevels },
    };
};

const unarmedRows = rows => rows.filter(a => a.name === 'Unarmed Strike');
const rowFor = (rows, name) => rows.find(a => a.name === name);

// The corrupt vocabulary of the pre-guard faces — each row built junk into
// every swapped row before its fix landed: `1dundefined`/`1dnull`/`1d0`/
// `1dabc` (the former object-truthy guard), `undefinedd6`/`nulld6`/`0d6`/
// `abcc6` (the unvalidated dice_count, F17 Face 2), `1d1.5` (the
// finite-but-fractional contract, #1006 finding 3). The exact Club pin below
// catches every laundering regression a weaker guard would allow — a
// truthiness guard would pass the absent/zero rows but fabricate `1dabc+2`/
// `1d1.5+2` here; an isFinite-only guard would fabricate `1d1.5+2`.
const CORRUPT_DIE_FACES = [
    ['dice_value absent', { dice_count: 1 }],
    ['dice_value zero (no d0 exists in RAW)', { dice_count: 1, dice_value: 0 }],
    ['dice_value non-numeric string', { dice_count: 1, dice_value: 'abc' }],
    ['dice_value fractional (#1006)', { dice_count: 1, dice_value: 1.5 }],
    ['dice_count absent', { dice_value: 6 }],
    ['dice_count zero (no 0-die expression exists)', { dice_count: 0, dice_value: 6 }],
    ['dice_count non-numeric string', { dice_count: 'abc', dice_value: 6 }],
    ['dice_count fractional (#1006)', { dice_count: 1.5, dice_value: 6 }],
    ['BOTH faces corrupt — one coherent log, never 2', { dice_count: 0 }],
];

// ---------------------------------------------------------------------------
// F15/F17/#1006 — corrupt dice_count/dice_value refusal. The corrupt face
// sits at the level-matching index of the dense ladder; the gate stays OPEN
// (Monk, no armor/shield, Monk weapon — canUseMartialArts reads class +
// equipment only, never the die).
// ---------------------------------------------------------------------------

describe('W-MONK MA die refusal (F15/F17/#1006 consumer guard)', () => {
    it.each(CORRUPT_DIE_FACES)('corrupt %s → MA rows refused, Club keeps its normal die, ONE loud refusal', (_face, corruptMartialArts) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk(corruptMartialArts));

        // Zero fabricated MA rows — the die is unknown, they cannot be built
        // (the #1243 idiom: every refusal path contributes ZERO rows)...
        expect(unarmedRows(result)).toHaveLength(0);
        // ...no die swap — the Club keeps its NORMAL 1d4 (the former guards
        // stamped `1dundefined+2`/`undefinedd6+2`/`1d1.5+2` junk here). The
        // B2-5 substitution still applies: the gate is open on refusal, so
        // DEX +2 rides the normal die.
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        // One loud refusal — the count + value faces share ONE validation
        // pass (single condition), so even a BOTH-faces-corrupt row logs
        // exactly 1, never 2 (inline consumer validation, no getter hop).
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });
});

// ---------------------------------------------------------------------------
// F17 Face 1 (#1243 dexterity mirror, Class C): the bare dexterity.bonus deref
// at the buildMonkAttacks call threw a TypeError on an absent Dexterity row.
// The guard mirrors attackCalc2024.js:766-767 exactly — same refusal idiom/
// log conventions, same skip behavior (BOTH the die swap and the MA unarmed
// rows). Reachable shape: empty loadout (a CLUB would throw EARLIER in the
// melee lane — resolveMeleeAbilityPair's unguarded-by-design derefs, a
// different ledger face pinned by attackCalc2024-abilities-guard.test.js's
// 5e-twin parity block).
// ---------------------------------------------------------------------------

// F17 Face 1 fixture — the #1243 shape at the MA consumer: the abilities
// ARRAY is present but the Dexterity ROW is absent, and NO weapon is equipped
// so the melee lane's own (deliberately unguarded) ability derefs never run
// before the MA block. The die row is lv5's VALID ladder row (d6) so the
// refusal is attributable to the dexterity guard alone. canUseMartialArts
// reads class + equipment only — the gate stays OPEN on the empty loadout.
const noDexRowMonk = () => {
    const monk = corruptRowMonk({ dice_count: 1, dice_value: 6 });
    monk.inventory = { equipped: [] };
    monk.abilities = [{ name: 'Strength', bonus: 3 }];
    return monk;
};

describe('W-MONK MA dexterity refusal (F17 Face 1, #1243 mirror)', () => {
    it('absent Dexterity row → no TypeError, loud refusal, guarded STR fallback (no fabricated +0 DEX)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // The former bare dexterity.bonus deref threw a TypeError here...
        let result;
        expect(() => { result = getAttacks(CATALOG, [], noDexRowMonk()); }).not.toThrow();

        // ...now the #1243 idiom: the MA rows are refused and the sheet falls
        // to the guarded STR fallback (the attacks.length === 0 lane — its
        // row bytes are pinned byte-intact by attackCalc-5e-fallback-guard.
        // test.js; only the LANDING is pinned here: STR +3 read, never a
        // fabricated +0 DEX row). The same landing the 2024 twin reaches on
        // this shape.
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Unarmed Strike');
        expect(result[0].weaponType).toBe('unarmed');
        expect(result[0].damage).toBe('1d4+3'); // STR +3 (DEX row absent, not fabricated)
        expect(result[0].hitBonus).toBe(6); // STR 3 + PB 3 at lv5
        // Count convention: the dexterity guard short-circuits the die
        // validation pass (nested shape, exactly like attackCalc2024.js), so
        // exactly 1 loud refusal even though the die faces are VALID here.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('Dexterity row missing');
        expect(String(errSpy.mock.calls[0][0])).toContain('#1243');
        errSpy.mockRestore();
    });
});
