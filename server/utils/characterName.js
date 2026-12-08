/**
 * Server-owned character-name handling, shared by the create (POST) and
 * rename/save (PUT) lanes of campaigns-character.js. One display-name
 * normalization + one filename recipe, so the two lanes can never drift
 * (bug-character-delete-sanitizer-mismatch class, 2026-10-28-P backlog).
 *
 * The client mirror lives in src/services/campaign/characterFileName.js
 * (Vite cannot import from server/, so it is a documented byte-identical
 * copy); server/utils/characterName.test.js pins their equivalence for a
 * fixture list of nasty names.
 */

/**
 * Normalize a display name at the server boundary: trim the edges and
 * collapse internal whitespace runs to a single space, so " X " stores as
 * "X" and "A  B" collapses to "A B" — the exact string a clean spelling
 * produces, which makes the duplicate-name guard collide (400) instead of
 * creating edge-underscore files like "X_.json".
 * @param {*} name - proposed display name (any type; non-strings normalize to '')
 * @returns {string} normalized name, '' when absent/blank (caller 400s)
 */
export function normalizeCharacterName(name) {
    if (typeof name !== 'string') return '';
    return name.trim().replace(/\s+/g, ' ');
}

/**
 * Canonical character-name → on-disk filename recipe: case preserved, every
 * non-alphanumeric character becomes '_'. Applied to the NORMALIZED name by
 * both route lanes.
 * @param {string} name - normalized display name
 * @returns {string} filename, e.g. 'QA_Trim_Probe.json'
 */
export function characterFileName(name) {
    return `${String(name).replace(/[^a-zA-Z0-9]/g, '_')}.json`;
}

/**
 * Plain-English DELETE pointer clause for name forms that can never match the
 * on-disk filename (run BS backlog 2026-12-07). A display-name DELETE —
 * "BS Upload Newbie" on the change-data wildcard, or "BS Upload Newbie.json"
 * on the character-file lane — 404s honestly but names the wrong concept for
 * a caller hunting the character file; this clause adds the underscored
 * filename derived from the request so the retry is one round trip.
 *
 * Gated on the request CONTAINING WHITESPACE (after stripping a trailing
 * `.json`): unrelated change-data keys and the working underscored-filename
 * form keep their existing bare 404 copy untouched.
 * @param {string} campaign - campaign name, interpolated into the suggested path
 * @param {string} requested - raw :key/:file route param (spaces already decoded)
 * @returns {string} ' — …' clause, or '' when the request is not display-name-shaped
 */
export function characterFileDeletePointer(campaign, requested) {
    const withoutExt = String(requested).replace(/\.json$/i, '');
    if (!/\s/.test(withoutExt)) return '';
    const fileName = characterFileName(normalizeCharacterName(withoutExt));
    return ` — characters are stored as files: try DELETE /api/campaigns/${campaign}/${fileName}`;
}
