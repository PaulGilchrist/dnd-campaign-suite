/**
 * Canonical extraction of damage-type strings from race/subrace
 * `damage_resistance` disk rows (test-maintain bug #2052 fix).
 *
 * DISK TRUTH (public/data/races.json + public/data/2024/races.json): exactly
 * two shapes exist —
 *  - a single type string:  "Fire"            (all Dragonborn, Fire/Air Genasi,
 *                                              2024 Tiefling legacy subraces)
 *  - an array of strings:   ["Acid","Cold"]   (5e Earth/Water Genasi subraces)
 *
 * Both ruleset extractors must push canonical INDIVIDUAL type strings into
 * `resistances` (consumers like applyDamage.js compare each entry with
 * `r.toLowerCase()`, so a nested array crashes hit resolution and a joined
 * display string never matches). Display-side shape tolerance precedent:
 * WizardStepSubrace.jsx (Array.isArray-then-join) — combat lanes must NOT
 * join; they flatten to canonical strings.
 *
 * Shapes disk never carries (keyed objects, object rows, mixed arrays) are
 * loud (console.error) and contribute nothing — no silent fallback.
 *
 * @param {string|string[]} value - raw damage_resistance disk value
 * @param {string} context - whose row this came from, for the error message
 * @returns {string[]} individual damage type strings ([] when unknown)
 */
export function normalizeDamageResistanceTypes(value, context) {
    if (typeof value === 'string') {
        return [value];
    }
    if (Array.isArray(value) && value.every((entry) => typeof entry === 'string')) {
        return [...value];
    }
    console.error(`[race-rules] unexpected damage_resistance shape for ${context}: ${JSON.stringify(value)} — expected a type string or an array of type strings; granting nothing`);
    return [];
}
