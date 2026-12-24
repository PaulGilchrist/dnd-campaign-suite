/**
 * Ruling 5.5(2) (owner-adjudicated 2026-12-21): canonical read of the STRUCTURED
 * spell-grant faces on 5e race rows (public/data/races.json) — the Genasi
 * damage_resistance precedent (damageResistanceTypes.js): a structured
 * field code reads, never a prose tokenizer; the trait `description` prose stays
 * human copy and is never parsed for grants.
 *
 * Disk faces (one per concept — the 2026-12-21 census found the subrace faces;
 * #1121 added the first race-level face):
 *  - `trait.spells`: [{ name, min_character_level?, free_cast? }] — DEFINITE
 *    grants. S293: `free_cast` ({ uses: positive-integer | 'proficiency_bonus',
 *    recharge: 'long_rest', cast_level? }) is the BOOK-STATED free-cast usage
 *    limit on the grant ("you can cast it once with this trait and regain the
 *    ability to do so when you finish a long rest" — PHB 2014 Drow Magic /
 *    Infernal Legacy; EEPCC Earth Genasi Merge with Stone). S313: the optional
 *    `cast_level` names the book-stated CAST LEVEL of the free-cast INSTANCE
 *    — PHB 2014 p.42 Tiefling Infernal Legacy fixes the free Hellish Rebuke
 *    "as a 2nd-level spell" (cast_level: 2), the ONLY level-stated face in
 *    either edition (S313 census). Absence = unlimited (cantrip rows).
 *    Race-level: Tiefling "Infernal Legacy" (Thaumaturgy; Hellish Rebuke at
 *    character 3; Darkness at 5 — #1121, the book-true PHB ladder; the retired
 *    race-name carrier in spellCalc.js read this face). Subrace racial_traits:
 *    Dark Elf "Drow Magic" (Dancing Lights; Faerie Fire at character 3;
 *    Darkness at 5), Earth Genasi "Merge With Stone" (Pass Without Trace),
 *    Forest Gnome "Natural Illusionist" (Minor Illusion). min_character_level
 *    gates the ladder rows. The spell's OWN level is never stored here — the
 *    spell catalog is the single source for it; `cast_level` states the level
 *    the free-cast INSTANCE resolves at (S313), which the cast lane lifts the
 *    authorized instance onto through the existing upcast machinery.
 *  - `trait.trait_specific.spell_options`: { choose, from: [name...] } — the
 *    player's CHOICE menu (High Elf Cantrip). A menu is never a stamped grant:
 *    the validation lane admits the whole menu to the allowed set;
 *    pre-selection picks nothing from it; the runtime lane counts `choose`
 *    toward cantrips_known (#1032 — the disk pick-count, never fabricated).
 *
 * Absence is honest: a trait with neither face grants nothing (most traits) and
 * silence is correct. A face that IS present but malformed is loud
 * (console.error) and contributes nothing — no silent fallback, no value
 * fabrication (no-fallback law): a malformed min_character_level refuses ITS ROW
 * (never grants it ungated — that would fabricate a wider grant than the disk
 * states).
 */

// S293: the book-stated free-cast usage limit on a `spells` row — the
// `free_cast` face ({ uses, recharge, cast_level? }). VALIDATION (no-fallback
// law, same bar as min_character_level): uses is a positive integer or the disk
// idiom 'proficiency_bonus' (the Goliath Cloud's Jaunt spelling — races.json
// subraces[].traits[].automation); recharge is 'long_rest' (every book face
// this build encodes recharges at the long rest — "regain the ability to do
// so when you finish a long rest"). S313: the optional `cast_level` names the
// book-stated CAST LEVEL of the free-cast INSTANCE — PHB 2014 p.42 Tiefling
// Infernal Legacy fixes the free Hellish Rebuke "as a 2nd-level spell"
// (cast_level: 2); it carries the SAME bar (a positive integer) and is parsed
// to the canonical camelCase `castLevel` (the min_character_level idiom). A
// malformed face refuses ITS ROW (the disk row is corrupt; granting half of it
// would fabricate a shape the disk never stated — never a silent base-level
// fallback). Absence is honest: no face = an unlimited grant (the Beguiling
// precedent — no stated limit = no limit; cantrip rows carry none).
function readFreeCastRow(row, context) {
    if (row.free_cast === undefined) return null;
    const fc = row.free_cast;
    const usesValid = (Number.isInteger(fc?.uses) && fc.uses > 0) || fc?.uses === 'proficiency_bonus';
    if (!fc || typeof fc !== 'object' || Array.isArray(fc) || !usesValid || fc.recharge !== 'long_rest') {
        console.error(`[subraceSpellGrants] malformed free_cast on "${row.name}" for ${context}: ${JSON.stringify(fc)} — expected { uses: positive-integer | 'proficiency_bonus', recharge: 'long_rest', cast_level?: positive-integer }; refusing the row`);
        return undefined; // sentinel: refuse the row (loud)
    }
    if (fc.cast_level !== undefined && (!Number.isInteger(fc.cast_level) || fc.cast_level < 1)) {
        console.error(`[subraceSpellGrants] malformed cast_level ${JSON.stringify(fc.cast_level)} on "${row.name}" for ${context} — expected a positive integer; refusing the row (never a silent base-level fallback)`);
        return undefined;
    }
    const parsed = { uses: fc.uses, recharge: fc.recharge };
    if (fc.cast_level !== undefined) parsed.castLevel = fc.cast_level;
    return parsed;
}

// One `spells` row → { name, minCharacterLevel, freeCast? } or null (loud refusal).
// A malformed min_character_level refuses the row — never grants it ungated
// (that would fabricate a wider grant than the disk states).
function readSpellRow(row, context) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.name !== 'string' || !row.name.trim()) {
        console.error(`[subraceSpellGrants] malformed spells row for ${context}: ${JSON.stringify(row)} — expected { name, min_character_level?, free_cast? }; refusing the row`);
        return null;
    }
    let minCharacterLevel = null;
    if (row.min_character_level !== undefined) {
        if (!Number.isInteger(row.min_character_level) || row.min_character_level < 1) {
            console.error(`[subraceSpellGrants] malformed min_character_level ${JSON.stringify(row.min_character_level)} on "${row.name}" for ${context} — expected a positive integer; refusing the row (never granting it ungated)`);
            return null;
        }
        minCharacterLevel = row.min_character_level;
    }
    const freeCast = readFreeCastRow(row, context);
    if (freeCast === undefined) return null; // malformed free_cast — the row is refused (loud, above)
    return freeCast
        ? { name: row.name.trim(), minCharacterLevel, freeCast }
        : { name: row.name.trim(), minCharacterLevel };
}

// The DEFINITE-grant face: trait.spells → { name, minCharacterLevel }[] (loud
// per malformed row; a non-array face refuses the whole face).
function readSpellGrants(trait, context) {
    const grants = [];
    if (trait.spells === undefined) return grants;
    if (!Array.isArray(trait.spells)) {
        console.error(`[subraceSpellGrants] unexpected spells shape for ${context}: ${JSON.stringify(trait.spells)} — expected an array of { name, min_character_level?, free_cast? } rows; granting nothing`);
        return grants;
    }
    for (const row of trait.spells) {
        const grant = readSpellRow(row, context);
        if (grant) grants.push(grant);
    }
    return grants;
}

// The CHOICE-menu face: trait.trait_specific.spell_options → { names, choose }
// (a malformed menu refuses the whole face; absence is silent). `choose` is the
// disk pick-count — the runtime lane counts it toward cantrips_known (#1032);
// a menu with a malformed `choose` is malformed as a whole face (the disk row
// shape is { choose, from }).
function readChoiceMenu(trait, context) {
    const options = trait.trait_specific?.spell_options;
    if (options === undefined) return { names: [], choose: 0 };
    if (!options || typeof options !== 'object' || Array.isArray(options)
        || !Number.isInteger(options.choose) || options.choose < 1
        || !Array.isArray(options.from)
        || !options.from.every((name) => typeof name === 'string' && name.trim())) {
        console.error(`[subraceSpellGrants] unexpected spell_options shape for ${context}: ${JSON.stringify(options)} — expected { choose, from: [name...] }; granting nothing`);
        return { names: [], choose: 0 };
    }
    return { names: options.from.map((name) => name.trim()), choose: options.choose };
}

/**
 * @param {object} trait - a racial_traits row (any input; malformed → loud empty)
 * @param {string} context - whose trait this is, for the error messages
 * @returns {{ grants: Array<{ name: string, minCharacterLevel: number|null, freeCast?: { uses: number|string, recharge: string, castLevel?: number } }>, choicePool: string[], choiceCount: number }}
 */
export function readSubraceSpellGrants(trait, context) {
    if (!trait || typeof trait !== 'object' || Array.isArray(trait)) {
        console.error(`[subraceSpellGrants] expected a trait object for ${context}, got ${JSON.stringify(trait)} — granting nothing`);
        return { grants: [], choicePool: [], choiceCount: 0 };
    }
    const menu = readChoiceMenu(trait, context);
    return { grants: readSpellGrants(trait, context), choicePool: menu.names, choiceCount: menu.choose };
}