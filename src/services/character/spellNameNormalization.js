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
 * W19(a) extension (owner ruling SESSION 25, 2026-12-18 — Wave 19, backlog
 * :47 / fixpass#302 follow-on 2): the feat-granted spell-name fields ride
 * the SAME boundary — `shadowTouchedSpell` and `ritualMasterSpells` are
 * user-editable on the Upload lane while this normalizer covered `spells`
 * only: the same bare-row degradation class for feat-granted spells. CENSUS
 * of the exact shapes (2026-12-18): `shadowTouchedSpell` is a SINGLE name
 * STRING (ShadowTouchedModal stores the clicked canonical `spell.name`;
 * live instances test-campaign CelestialWarlock.json / HexWarlock.json
 * "False Life", Testing G1 elarielle.json "Disguise Self"; consumers
 * rules.js addShadowTouchedFreeCasts + spellValidation.js read it as one
 * name); `ritualMasterSpells` is an ARRAY of name strings (RitualMasterModal
 * stores `[...selected]`; spellCalc2024 guards Array.isArray; the live
 * warlocks carry the five chosen rituals). Each field normalizes in its OWN
 * canonical shape; a field in any other shape passes through untouched (the
 * normalizer acts on NAMES, never shapes — no dual-path tolerance), and an
 * absent field stays absent (never invented).
 *
 * Q14 extension (owner ruling 2026-12-19 — fixpass#700 follow-on, batch item
 * 6): the same gap closes for the remaining feat-granted fields, one per
 * shape class. `feyTouchedSpell` is the EXACT string-field twin of
 * `shadowTouchedSpell` (FeyTouchedModal stores the clicked canonical
 * `spell.name`; live instance Testing G1/elarielle.json "Detect Evil and
 * Good"; consumers rules.js addFeyTouchedFreeCast + spellValidation.js read
 * it as one name). `magicInitiateInstances` is the nested-OBJECT shape class:
 * an ARRAY of instance objects `{ class, cantrips: [name|null, name|null],
 * level1Spell }` (MagicInitiateModal createEmptyInstance/saveAll produce
 * exactly that; live instances liora/elarielle/Luna/Actaea carry it;
 * consumers spellValidation.js + rules.js addMagicInitiateFreeCasts read the
 * nested names). Same laws: each field normalizes in its OWN canonical shape;
 * a field in any other shape passes through untouched; an absent field stays
 * absent (never invented).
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
 * Map a single entered name to its canonical spelling — the STRING-shape
 * twin of normalizeSpellNames (W19(a): `shadowTouchedSpell` is one name,
 * not a list). Unknown/homebrew names, non-string values, and
 * already-canonical names pass through BYTE-IDENTICAL.
 * @param {*} name - entered spell name (or anything else)
 * @param {Map<string, string>} canonicalIndex - buildSpellCanonicalIndex output
 * @returns {*} the canonical name, or the input untouched when not a string
 */
export function normalizeSpellName(name, canonicalIndex) {
  if (typeof name !== 'string') return name;
  const canonical = canonicalIndex.get(foldSpellName(name));
  return canonical === undefined ? name : canonical;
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
  return spellNames.map((name) => normalizeSpellName(name, canonicalIndex));
}

/**
 * Element-map for `magicInitiateInstances` — the nested-OBJECT shape class
 * (Q14): the census shape is an ARRAY of instance objects
 * `{ class, cantrips: [name|null, name|null], level1Spell }`. Each nested
 * spell-name field rides the SAME legs as the bare fields: `cantrips` via
 * the array leg (normalizeSpellNames — null slots pass through untouched),
 * `level1Spell` via the single-name leg (normalizeSpellName). Every OTHER
 * key on the instance (`class` and anything else) passes through untouched,
 * and every element in a NON-canonical shape (non-object elements, non-array
 * cantrips, non-string level1Spell) passes through BYTE-IDENTICAL — the
 * normalizer acts on names, never shapes — while an absent nested field
 * stays absent (never invented).
 * @param {object[]} instances - entered instance array (or anything else)
 * @param {Map<string, string>} canonicalIndex - buildSpellCanonicalIndex output
 * @returns {*} the normalized array, or the input untouched when not an array
 */
export function normalizeMagicInitiateInstances(instances, canonicalIndex) {
  if (!Array.isArray(instances)) return instances;
  return instances.map((inst) => {
    // Only plain-object instances are the normalizer's to walk; primitives,
    // null, and array elements are non-canonical shapes — byte-identical.
    if (inst === null || typeof inst !== 'object' || Array.isArray(inst)) return inst;
    const normalized = { ...inst };
    if (Array.isArray(inst.cantrips)) normalized.cantrips = normalizeSpellNames(inst.cantrips, canonicalIndex);
    if (typeof inst.level1Spell === 'string') normalized.level1Spell = normalizeSpellName(inst.level1Spell, canonicalIndex);
    return normalized;
  });
}

/**
 * The ingest-seam entry point: returns `character` (shallow copy) with its
 * spell-name fields normalized against the character's own ruleset master
 * list — the `spells` array, the single-string `shadowTouchedSpell`, and the
 * `ritualMasterSpells` array (W19(a)), plus the single-string
 * `feyTouchedSpell` and the instance-object `magicInitiateInstances` array
 * (Q14). A character with NONE of the five fields present in its canonical
 * shape is returned AS-IS (zero loader cost — the wizard-picker no-op law and
 * spell-less uploads never touch the network). Absent fields stay absent
 * (never invented); a field whose value is not its canonical shape passes
 * through BYTE-IDENTICAL — the normalizer acts on names, never on shapes.
 * @param {object} character - the character payload about to be persisted
 * @returns {Promise<object>} the character with canonical-spelled spell names
 */
export async function normalizeCharacterSpellList(character) {
  // Census shapes (2026-12-18: spells/shadowTouchedSpell/ritualMasterSpells;
  // 2026-12-19 Q14: feyTouchedSpell/magicInitiateInstances): spells +
  // ritualMasterSpells are name ARRAYS, shadowTouchedSpell + feyTouchedSpell
  // are SINGLE name strings, magicInitiateInstances is an ARRAY of instance
  // objects — each field normalizes in its own shape; a field in any other
  // shape is not the normalizer's to reshape.
  const hasSpells = Array.isArray(character.spells);
  const hasShadowTouched = typeof character.shadowTouchedSpell === 'string';
  const hasRitualMaster = Array.isArray(character.ritualMasterSpells);
  const hasFeyTouched = typeof character.feyTouchedSpell === 'string';
  const hasMagicInitiate = Array.isArray(character.magicInitiateInstances);
  if (!hasSpells && !hasShadowTouched && !hasRitualMaster && !hasFeyTouched && !hasMagicInitiate) return character;
  const masterSpells = await loadSpells(character.rules === '2024' ? '2024' : '5e');
  const canonicalIndex = buildSpellCanonicalIndex(masterSpells);
  const normalized = { ...character };
  if (hasSpells) normalized.spells = normalizeSpellNames(character.spells, canonicalIndex);
  if (hasShadowTouched) normalized.shadowTouchedSpell = normalizeSpellName(character.shadowTouchedSpell, canonicalIndex);
  if (hasRitualMaster) normalized.ritualMasterSpells = normalizeSpellNames(character.ritualMasterSpells, canonicalIndex);
  if (hasFeyTouched) normalized.feyTouchedSpell = normalizeSpellName(character.feyTouchedSpell, canonicalIndex);
  if (hasMagicInitiate) normalized.magicInitiateInstances = normalizeMagicInitiateInstances(character.magicInitiateInstances, canonicalIndex);
  return normalized;
}

export default normalizeCharacterSpellList;