/**
 * PP23 / held item #25 — SILENT spell-name normalization at the character-data
 * boundary (owner ruling SESSION 10, 2026-12-15).
 *
 * The character JSON `spells` is a user-editable string array, and every
 * disk-enrichment path (finalizeSpellList / remapSpellRow / lookupFullSpell /
 * resolveSpellDamage / buildUpcastLevels) matches names STRICTLY — so a
 * drifted name ("fireball") never enriches and degrades to a BARE row (no
 * level/damage/dc), which fails safe at the gated pickers / no-op +
 * console.error lane (the PP23 census). The live drift producer is the
 * player-authoring ingest lanes (Upload / Edit); the creation wizard is a
 * picker that stores the clicked canonical `spell.name`, so normalization on
 * that lane is a byte-identical no-op.
 *
 * This is the ONE canonical normalizer every ingest seam calls: a
 * case/space-insensitive match against the character's OWN ruleset master
 * spell list stores the canonical spelling; unknown/homebrew names — and
 * names already canonical — pass through BYTE-IDENTICAL (no fuzzy
 * closest-match, no invented correction). SILENT: no interactive moment, no
 * console output (the loader's own fail-loud logging is pre-existing).
 *
 * Deliberately NOT case-insensitive ENRICHMENT inside game logic (PP23
 * rejected that — the enrichment/lookup paths stay strict) and NOT the
 * free-cast authorization gates (case-exact by intentional design). Boundary
 * hygiene only: canonical names ARRIVE at those gates untouched.
 *
 * Master-list choice (census 2026-12-15): the character's OWN ruleset list.
 * `rules === '2024'` — exact-byte, the engine's own selection idiom
 * (CharSheet.jsx `playerSummary.rules === '2024' ? allSpells2024 : allSpells`
 * + rules-helpers is2024) — selects /data/2024/spells.json; everything else
 * (missing, '5e', or a drifted value) selects /data/spells.json. A name
 * unknown to that list passes through untouched, so normalization can never
 * invent a correction and a ruleset-foreign name still fails safe to a bare
 * row exactly as before. Neither master list carries duplicate or
 * fold-colliding names, so the key→canonical map is unambiguous.
 */
import { loadSpells } from '../ui/dataLoader.js';

// Fold idiom shared with normalizeCharacterName (trim + collapse internal
// whitespace runs) plus case folding — the match key for the canonical index.
function foldSpellName(name) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Build the fold-key → canonical-spelling map ONCE per normalization call
 * (the master lists run to hundreds of rows — never rebuild per name).
 * @param {object[]} masterSpells - the ruleset's master spell list
 * @returns {Map<string, string>} fold-key → canonical name
 */
export function buildSpellCanonicalIndex(masterSpells) {
  const index = new Map();
  for (const spell of masterSpells) {
    if (spell && typeof spell.name === 'string') {
      index.set(foldSpellName(spell.name), spell.name);
    }
  }
  return index;
}

/**
 * Map each entered name to its canonical spelling. Unknown/homebrew names,
 * non-string entries, and already-canonical names pass through
 * BYTE-IDENTICAL. A non-array input passes through untouched — absence is
 * not a list to normalize.
 * @param {string[]} spellNames - entered spell-name array (or anything else)
 * @param {Map<string, string>} canonicalIndex - buildSpellCanonicalIndex output
 * @returns {*} the normalized array, or the input untouched when not an array
 */
export function normalizeSpellNames(spellNames, canonicalIndex) {
  if (!Array.isArray(spellNames)) return spellNames;
  return spellNames.map((name) => {
    if (typeof name !== 'string') return name;
    const canonical = canonicalIndex.get(foldSpellName(name));
    return canonical === undefined ? name : canonical;
  });
}

/**
 * The ingest-seam entry point: returns `character` (shallow copy) with its
 * `spells` array normalized against the character's own ruleset master list.
 * A character without a spells array is returned AS-IS (zero loader cost —
 * the wizard picker lane and spell-less uploads never touch the network).
 * @param {object} character - the character payload about to be persisted
 * @returns {Promise<object>} the character with canonical-spelled spells
 */
export async function normalizeCharacterSpellList(character) {
  if (!Array.isArray(character.spells)) return character;
  const masterSpells = await loadSpells(character.rules === '2024' ? '2024' : '5e');
  return { ...character, spells: normalizeSpellNames(character.spells, buildSpellCanonicalIndex(masterSpells)) };
}

export default normalizeCharacterSpellList;