// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// F15 (fixpass#950, Class C family extension of #947): the 5e twin of
// attackCalc2024.cla225-martial-arts-gate.test.js's "CLA-225 MA die refusal
// (F14 consumer guard)" block. The 5e lane (attackCalc.js getAttacks) reads
// the raw disk class_specific.martial_arts row BY POSITION ([level - 1]
// index); the former object-truthy guard let a row whose martial_arts object
// is present but whose dice_value is absent/corrupt build `1dundefined`/
// `1dnull` junk into every swapped row. The landed guard validates the die
// BEFORE building the expression (Number-normalized, finite-and-positive —
// the contract of both classRules getters) and refuses BOTH the die swap and
// the MA unarmed rows (the #1243 idiom) with one loud console.error. The 5e
// disk authors dice_value on every Monk row (20/20 census, #947), so these
// faces are reachable only via a corrupt character file — the guard is the
// family law, not a disk-reachability bet.
//
// fixpass#953 (F17) extends this lane with the two remaining unguarded faces
// of the same MA gate: Face 1 (#1243 dexterity mirror, Class C) — the bare
// dexterity.bonus deref at the buildMonkAttacks call threw a TypeError on an
// absent Dexterity row; the 2024 twin's guard (attackCalc2024.js:699-700) is
// the mirror source. Face 2 (dice_count validation, Class A) — F15 validated
// only dice_value; an absent/corrupt dice_count still fabricated
// `undefinedd6`/`nulld6` junk in the expression build.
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
// Zero junk on ANY row — covers the whole former-junk vocabulary of the
// object-truthy guard: `1dundefined` (absent), `1dnull` (null), `1d0` (0-byte,
// no d0 exists in RAW) and `1dabc` (non-numeric).
const junkFree = rows => rows.every(a => !/1d(null|undefined|0|abc)/.test(a.damage ?? ''));

// fixpass#953 (F17) fixtures/helpers — see the header's F17 paragraph.

// F17 Face 1 fixture — the #1243 shape at the MA consumer: the abilities
// ARRAY is present but the Dexterity ROW is absent, and NO weapon is
// equipped so the melee lane's own (deliberately unguarded — pinned by
// abilities-guard.test.js's throw-parity; resolveMeleeAbilityPair's doc)
// ability derefs never run before the MA block. The die row is lv5's VALID
// ladder row (d6) so the refusal is attributable to the dexterity guard
// alone. canUseMartialArts reads class + equipment only — the gate stays
// OPEN on the empty loadout.
const noDexRowMonk = () => {
    const monk = corruptRowMonk({ dice_count: 1, dice_value: 6 });
    monk.inventory = { equipped: [] };
    monk.abilities = [{ name: 'Strength', bonus: 3 }];
    return monk;
};

// F17 Face 2 junk vocabulary — the COUNT face's former junk
// (`undefinedd6`/`nulld6`/`0d6`/`abcc6`) all fail the positive die-face
// pin: every row's damage must START with `<number>d<number>`.
const dieFaceIntact = rows => rows.every(a => /^\d+d\d+/.test(a.damage ?? ''));

// ---------------------------------------------------------------------------
// F15 refusal faces — the corrupt die sits at the level-matching index of the
// dense ladder; the gate stays open (Monk, no armor/shield, Monk weapon).
// ---------------------------------------------------------------------------

describe('W-MONK MA die refusal (F15 consumer guard)', () => {
    it('refuses the MA rows with ZERO junk rows when the level row has no dice_value', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 1 }));

        // No MA unarmed rows — the die is unknown, they cannot be built...
        expect(unarmedRows(result)).toHaveLength(0);
        // ...no `1dundefined`/`1dnull` junk on ANY row (the old object-truthy
        // guard built `1dundefined+2` on every row here)...
        expect(junkFree(result)).toBe(true);
        // ...and the Club keeps its NORMAL die (no swap). The B2-5
        // substitution still applies — the gate is open (canUseMartialArts
        // does not read the die): DEX +2 on the normal 1d4.
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(rowFor(result, 'Club').hitBonusFormula).toContain('Dexterity Bonus (2)');
        // One loud refusal: this lane validates INLINE at the consumer (the
        // raw-disk read has no getter hop), so the count is 1 — unlike the
        // 2024 twin's getter + consumer double log.
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses on a corrupt 0-byte die too (no d0 exists in RAW)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 1, dice_value: 0 }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(junkFree(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses on a non-numeric die (string junk is not a rules-true baseline)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 1, dice_value: 'abc' }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(junkFree(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): the
    // finite-and-positive contract ADMITTED FRACTIONAL dice (dice_value: 1.5 →
    // '1d1.5' junk vocabulary). isInteger subsumes isFinite — a fractional
    // face/count is refused here too. Zero fabricated rows; the integer path
    // is byte-identical (the Club keeps its normal die on refusal).
    it('fixpass#1006: refuses a FRACTIONAL dice_value (1.5) with ZERO junk rows — the 1d1.5 vocabulary is dead', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 1, dice_value: 1.5 }));

        expect(unarmedRows(result)).toHaveLength(0);
        // No row carries a fractional face (the 1d1.5 junk vocabulary).
        expect(result.every(a => !/\d+d\d*\.\d+/.test(a.damage ?? ''))).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('fixpass#1006: refuses a FRACTIONAL dice_count (1.5) with ZERO junk rows', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 1.5, dice_value: 6 }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(dieFaceIntact(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });
});

// ---------------------------------------------------------------------------
// F17 Face 1 (#1243 dexterity mirror, Class C): the bare dexterity.bonus
// deref at the buildMonkAttacks call threw a TypeError on an absent Dexterity
// row. The guard mirrors attackCalc2024.js:699-700 exactly — same validation
// shape (bare-row check at the top of the gate), same refusal idiom/log
// conventions, same skip behavior (BOTH the die swap and the MA unarmed
// rows). Reachable shape: empty loadout (a CLUB would throw EARLIER in the
// melee lane — resolveMeleeAbilityPair's unguarded-by-design derefs, a
// different ledger face pinned by abilities-guard.test.js).
// ---------------------------------------------------------------------------

describe('W-MONK MA dexterity refusal (F17 Face 1, #1243 mirror)', () => {
    it('no TypeError + loud refusal + guarded STR fallback when the Dexterity row is absent', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // The former bare dexterity.bonus deref threw a TypeError here...
        let result;
        expect(() => { result = getAttacks(CATALOG, [], noDexRowMonk()); }).not.toThrow();

        // ...now the #1243 idiom: the MA rows are refused and the sheet falls
        // to the guarded STR fallback (attacks.length === 0 lane, pinned bytes
        // from buildFallbackUnarmedAttacks) — the same landing the 2024 twin
        // reaches on this shape. No fabricated +0 DEX MA row anywhere.
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Unarmed Strike');
        expect(result[0].weaponType).toBe('unarmed');
        expect(result[0].damage).toBe('1d4+3'); // STR +3 (DEX row absent, not fabricated)
        expect(result[0].hitBonus).toBe(6); // STR 3 + PB 3 at lv5
        expect(result[0].hitBonusFormula).toBe('To Hit Bonus Formula = Strength Bonus (3) + Proficiency (3)');
        expect(dieFaceIntact(result)).toBe(true);
        // Count convention: the dexterity guard short-circuits the die
        // validation pass (nested else, exactly like attackCalc2024.js), so
        // exactly 1 loud refusal even though the die faces are VALID here.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('Dexterity row missing');
        expect(String(errSpy.mock.calls[0][0])).toContain('#1243');
        errSpy.mockRestore();
    });
});

// ---------------------------------------------------------------------------
// F17 Face 2 (dice_count validation, Class A): the unvalidated dice_count in
// the expression build fabricated `undefinedd6`/`nulld6`/`0d6` junk when the
// count was absent/corrupt — F15 validated only dice_value. The count now
// joins the SAME validation pass (Number-normalized, finite-and-positive),
// so one corrupt face OR both share ONE refusal log (single condition).
// Disk census: dice_count is 1 (number) on all 20 5e Monk rows — latent
// face, reachable only via a corrupt character file.
// ---------------------------------------------------------------------------

describe('W-MONK MA dice_count refusal (F17 Face 2 consumer guard)', () => {
    it('refuses with ZERO count-face junk when the level row has no dice_count', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_value: 6 }));

        // No MA unarmed rows — the count is unknown, they cannot be built...
        expect(unarmedRows(result)).toHaveLength(0);
        // ...no `undefinedd6` junk on ANY row (the former unvalidated build
        // stamped `undefinedd6+2` on the Club here)...
        expect(dieFaceIntact(result)).toBe(true);
        // ...and the Club keeps its NORMAL die (no swap). The B2-5
        // substitution still applies — the gate is open (canUseMartialArts
        // does not read the die): DEX +2 on the normal 1d4.
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        // One loud refusal — the count + value faces share ONE validation
        // pass, so even a BOTH-faces-corrupt row logs exactly 1 (same count
        // convention as the F15 faces above: inline consumer validation, no
        // getter hop).
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses on a zero dice_count too (no 0-die expression exists in RAW)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 0, dice_value: 6 }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(dieFaceIntact(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses on a non-numeric dice_count (string junk is not a rules-true baseline)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 'abc', dice_value: 6 }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(dieFaceIntact(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('logs ONCE when BOTH faces are corrupt (one coherent validation pass)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks(CATALOG, [], corruptRowMonk({ dice_count: 0 }));

        expect(unarmedRows(result)).toHaveLength(0);
        expect(dieFaceIntact(result)).toBe(true);
        expect(rowFor(result, 'Club').damage).toBe('1d4+2');
        // The single-condition pass refuses on the first corrupt face —
        // 1 log total, never 2 (one per face).
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });
});