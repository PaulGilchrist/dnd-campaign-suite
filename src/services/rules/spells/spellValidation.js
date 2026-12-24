/**
 * Spell validation service for character creation wizard
 * Provides non-blocking warnings about spell selection rules
 * Supports both 5e and 2024 rulesets
 */

import { loadClassData, loadRaceData, loadBackgroundData, loadFeatData, loadSpells } from '../../ui/dataLoader.js';
import { readSubraceSpellGrants } from '../../character/race-rules/subraceSpellGrants.js';

// #1530: canonical spell-catalog index (one Map per ruleset version, lazily built once);
// values are the disk spell entries, so captures canonicalize to the disk title AND read
// the disk level (0 -> cantrips bucket, above -> spells bucket). BOTH prose-parser arms
// (<em> and 'know/learn X cantrip') consult this one catalog. Prose-parser captures MUST
// match it with a case-insensitive EXACT key comparison (Map.get on the lowercased token —
// never substring: 'Armor' must not match 'Mage Armor'). Unmatched tokens are dropped —
// benign prose quantifiers (see PROSE_QUANTIFIER_TOKENS) quietly via console.debug,
// everything else loudly via console.error — and never enter a result bucket / the
// allowed-spells set.
const spellCatalogIndexCache = {};

// Backlog 2026-11-06: the 'know/learn X cantrip' pattern also captures RAW quantity prose
// ("You learn two cantrips", "you learn another cantrip") on EVERY caster sheet/wizard open.
// These words can never be spell names, so they are stoplisted and dropped at console.debug
// (parser noise, not an app fault); console.error stays reserved for real validation
// failures — plausible spell-name tokens missing from the catalog (#1530 contract).
const PROSE_QUANTIFIER_TOKENS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'twice', 'another', 'other', 'additional', 'several', 'both', 'this', 'that', 'some', 'any'
]);

async function getSpellCatalogIndex(version) {
  if (!spellCatalogIndexCache[version]) {
    const spells = await loadSpells(version);
    const index = new Map();
    spells.forEach(spell => {
      if (spell?.name) index.set(spell.name.toLowerCase(), spell);
      if (spell?.index) index.set(spell.index.toLowerCase(), spell);
    });
    spellCatalogIndexCache[version] = index;
  }
  return spellCatalogIndexCache[version];
}

// #47: the spell fields of a choose-one lineage option (2024 disk schema —
// automation.options entries): the scalar level-1/3/5 table spells plus the
// `cantrips` ARRAY face (S305 FACE 1 — one canonical shape; the 2024 PHB Rock
// Gnome grants TWO cantrips: "You know the Mending and Prestidigitation
// cantrips"). S293: 'level1Spell' joined the list with the Gnome data-fidelity
// fix — the 2024 PHB Gnomish Lineage has NO level ladder; Forest Gnome's
// Speak with Animals is a level-1 grant ("You also always have the Speak with
// Animals spell prepared" — PHB 2024), encoded as level1Spell on the option.
// An option's non-spell fields (spellcastingAbility, darkvisionRange,
// speedBonus, wizardCantripSwap, the *FreeCast usage specs) are not spell
// tokens and are never read.
const LINEAGE_OPTION_SPELL_FIELDS = ['level1Spell', 'level3Spell', 'level5Spell'];

// S305 FACE 1: read the chosen option's `cantrips` ARRAY face — ONE canonical
// shape (the retired singular `cantrip` key is gone, no dual read). Absence is
// honest (empty — no cantrip grant); a present-but-malformed face is LOUD and
// contributes nothing (no-fallback law).
function readChosenCantrips(chosen) {
  const cantrips = chosen.cantrips;
  if (cantrips === undefined) return [];
  if (!Array.isArray(cantrips) || !cantrips.every(n => typeof n === 'string' && n.trim())) {
    console.error(`[spellValidation] malformed cantrips on lineage option "${chosen.name}": ${JSON.stringify(cantrips)} — expected an array of spell names; contributing nothing`);
    return [];
  }
  return cantrips;
}

// #47: a choose-one lineage table lane — the trait's automation.options entries
// are objects whose `name` IS one of the race's subrace names (2024 Elf
// 'Elfish Lineage', Gnome 'Gnomish Lineage' carry their table twice: as prose
// listing EVERY lineage's row, and as this structured lane). String-shaped
// options (Aasimar 'Celestial Revelation' feature list) are NOT a spell lane.
function lineageOptionLane(automation) {
  const options = automation?.options;
  return Array.isArray(options) && options.length > 0
    && options.every(option => option && typeof option === 'object' && typeof option.name === 'string')
    ? options
    : null;
}

/**
 * Checks if a race grants any spells
 * @param {object} raceData - The race data object
 * @param {string} version - '5e' or '2024'
 * @param {string} subraceName - the character's CHOSEN subrace name (#47); '' = none chosen
 * @returns {object} - { spells: string[], cantrips: string[], details: string[] }
 */
async function extractRaceSpells(raceData, version = '5e', subraceName = '') {
  const result = { spells: [], cantrips: [], details: [] };
  
  if (!raceData) {
    return result;
  }

  // #47: the chosen subrace is threaded. A lineage lane's prose lists EVERY
  // lineage's grants, so lane prose is never parsed; only the chosen option's
  // spell fields are collected (catalog-validated, disk-level bucketed through
  // recordEmCapture). No chosen subrace attributes nothing — "Choose one of the
  // following options" grants nothing until one is chosen. Traits without a
  // lane parse their prose as before (unconditional grants). BOTH rulesets
  // coerce through the shared joinDescription — the same fix#342(b) recipe the
  // feat/background extractors use (the 2024 raw-read quirk is retired;
  // disk-inert: zero array descriptions in either races.json).
  for (const trait of raceData.traits || []) {
    const lane = lineageOptionLane(trait.automation);
    if (!lane) {
      // S55: the race-level STRUCTURED spell faces (Ruling 5.5(2) — the 5e
      // Tiefling "Infernal Legacy" `spells` face is the first race-level row,
      // #1121) enter the allowed set through the SAME canonical reader the
      // subrace path consumes below; the trait prose is still parsed
      // (unconditional-grant copy — the two arms dedupe by canonical name).
      await collectTraitSpellGrants(trait, raceTraitContext(raceData, trait), result, version);
      await extractSpellsFromDescription(joinDescription(trait.description), result, version);
      continue;
    }
    const chosen = subraceName ? lane.find(option => option.name === subraceName) : null;
    if (!chosen) continue;
    const catalog = await getSpellCatalogIndex(version);
    for (const field of LINEAGE_OPTION_SPELL_FIELDS) {
      if (typeof chosen[field] !== 'string') continue;
      recordEmCapture(catalog, chosen[field], result, version);
    }
    // S305 FACE 1: the `cantrips` ARRAY face (reader above — validate-first).
    for (const cantripName of readChosenCantrips(chosen)) {
      recordEmCapture(catalog, cantripName, result, version);
    }
  }

  // #47: only the CHOSEN subrace's own description is parsed — never every
  // subrace's (the Rock/Forest Gnome cross-contamination fed BOTH lineages'
  // descriptions into one result).
  const subrace = subraceName
    ? (raceData.subraces || []).find(entry => entry.name === subraceName)
    : null;
  if (subrace) {
    // Ruling 5.5(2): the chosen subrace's racial_traits carry the STRUCTURED
    // spell faces (the field is canonical; the trait description prose is
    // human copy and is never parsed for grants here).
    await collectSubraceTraitSpellGrants(subrace, result, version);
    await extractSpellsFromDescription(joinDescription(subrace.description), result, version);
  }
  
  return result;
}

// Ruling 5.5(2): one trait's structured spell faces → the allowed set, through
// the canonical readSubraceSpellGrants reader (race-rules/subraceSpellGrants.js
// — the damageResistanceTypes.js idiom; the shape read + loud refusals live
// there). Definite grants AND the choice menu both enter the allowed set;
// recordEmCapture catalog-validates every name (disk level buckets cantrips).
// Level-agnostic, mirroring the #47 lineage lane in extractRaceSpells (its
// level3/level5 fields collect ungated — the pre-selection lane owns the
// character-level gate). A trait with neither face attributes nothing — honest
// absence, silence correct — and the spell catalog is never loaded for it.
// Shared by the race-level traits (S55) and the chosen subrace's
// racial_traits (Ruling 5.5(2)).
async function collectTraitSpellGrants(trait, context, result, version) {
  const { grants, choicePool } = readSubraceSpellGrants(trait, context);
  const names = [...grants.map((grant) => grant.name), ...choicePool];
  if (names.length === 0) return;
  const catalog = await getSpellCatalogIndex(version);
  for (const name of names) {
    recordEmCapture(catalog, name, result, version);
  }
}

// The race-level context label for the structured-face reader's loud refusals
// (hoisted out of extractRaceSpells to keep it under the complexity cap —
// playbook §5, the recordCantripCapture idiom).
function raceTraitContext(raceData, trait) {
  return `${raceData.name || 'unknown race'} / ${trait?.name || 'unnamed trait'}`;
}

// Ruling 5.5(2): the chosen subrace's structured racial_traits spell faces →
// the allowed set. A subrace without a racial_traits array (the 5e Dragonborn
// rows, every 2024 subrace) attributes nothing — honest absence, silence
// correct.
async function collectSubraceTraitSpellGrants(subrace, result, version) {
  if (!Array.isArray(subrace.racial_traits)) return;
  for (const trait of subrace.racial_traits) {
    await collectTraitSpellGrants(trait, `${subrace.name || 'unknown'} subrace / ${trait?.name || 'unnamed trait'}`, result, version);
  }
}

// Case-insensitive EXACT catalog lookup for one captured token: a hit returns the disk
// spell entry (canonical title + level); a miss drops on the channel that matches its kind
// — stoplisted quantifiers (words that can never be spell names) -> console.debug, real
// misses -> console.error (#1530 loud-drop contract). Shared by both prose arms and the
// #47 lineage-option lane (via recordEmCapture).
function lookupCatalogSpell(catalog, token, version) {
  const spell = catalog.get(token.toLowerCase());
  if (spell) return spell;
  const dropMessage = `spellValidation: dropping non-spell token "${token}" captured from feature text (not in ${version} spell catalog)`;
  if (PROSE_QUANTIFIER_TOKENS.has(token.toLowerCase())) {
    console.debug(dropMessage);
  } else {
    console.error(dropMessage);
  }
  return null;
}

// One captured clause from the 'know/learn X cantrip' pattern: split on conjunctions/slashes,
// case-fold EXACT-match each part against the spell catalog, and drop misses on the channel
// that matches their kind. Hoisted to keep the parser under the complexity cap (playbook §5).
function recordCantripCapture(catalog, captured, result, version) {
  for (const fragment of captured.split(/\s+and\s+|\s*\/\s*/)) {
    const token = fragment.trim();
    if (!token) continue;
    const spell = lookupCatalogSpell(catalog, token, version);
    if (!spell) continue;
    if (!result.cantrips.includes(spell.name) && !result.spells.includes(spell.name)) {
      result.cantrips.push(spell.name);
    }
  }
}

// One <em>-marked capture: the tags wrap a single author-marked spell name (no
// conjunction/slash splitting — the markup delimits exactly one name). Catalog-validated
// like the pattern arm; the disk entry's level picks the bucket (0 -> cantrips, above ->
// spells) and the disk title is the stored name.
function recordEmCapture(catalog, captured, result, version) {
  const token = captured.trim();
  if (!token) return;
  const spell = lookupCatalogSpell(catalog, token, version);
  if (!spell) return;
  if (result.cantrips.includes(spell.name) || result.spells.includes(spell.name)) return;
  (spell.level === 0 ? result.cantrips : result.spells).push(spell.name);
}

/**
 * Extracts spell names from a text description
 * This is a heuristic approach - looks for italicized spell names
 * #1530: BOTH prose arms are catalog-validated (case-fold EXACT match via loadSpells):
 * the <em> arm buckets each capture by its disk level (0 -> cantrips) and the
 * 'know/learn X cantrip' arm splits conjunction/slash fragments before matching. Junk
 * tokens are dropped (benign quantifiers console.debug'd, real misses console.error'd)
 * — never stored as pseudo-spells.
 * @param {string} description - The text description
 * @param {object} result - The result object to add spells to
 * @param {string} version - '5e' or '2024' (selects the spell catalog)
 */
async function extractSpellsFromDescription(description, result, version = '5e') {
  if (!description) return;
  
  // Look for spell names in italics (HTML format)
  // Pattern: <em>Spell Name</em>
  // Catalog-validated (#1530): every <em> capture matches the disk spell catalog
  // case-insensitively EXACT — never a hardcoded name list — and is bucketed by its disk
  // level (0 -> cantrips). Em-marked grants outside any hand-kept list extract or drop
  // loud; they are never silently missed.
  const emPattern = /<em>([^<]+)<\/em>/gi;
  let match;
  let catalog = null;
  
  while ((match = emPattern.exec(description)) !== null) {
    catalog = catalog || await getSpellCatalogIndex(version);
    recordEmCapture(catalog, match[1], result, version);
  }
  
  // Also check for "you know the X cantrip" pattern — catalog-validated (#1530).
  // The lazy capture grabs whole clause fragments, so each capture is first split on
  // conjunctions/slashes ("Mending and Prestidigitation"), then every part is looked up
  // in the spell catalog case-insensitively (rescues lowercase prose like 'thaumaturgy').
  // Catalog misses split by the stoplist (backlog 2026-11-06): benign quantifiers ('two',
  // 'another') drop at console.debug; any other miss is a real validation failure and stays
  // a console.error.
  const cantripPattern = /(?:know|learn)\s+(?:the\s+)?([\w\s/]+?)\s+cantrip/gi;
  while ((match = cantripPattern.exec(description)) !== null) {
    catalog = catalog || await getSpellCatalogIndex(version);
    recordCantripCapture(catalog, match[1], result, version);
  }
}

// Shared description-shape coercion (fix#342(b)): disk prose arrives either as a string
// or as an array of prose blocks (5e feats.json BY-name: Magic Initiate 3 elements,
// Actor/Alert/Athlete 1 each) — join arrays so BOTH shapes reach the identical
// catalog-validated text parser instead of an array defeating a string includes-gate.
function joinDescription(description) {
  return Array.isArray(description) ? description.join(' ') : (description || '');
}

/**
 * Checks if a background grants any spells
 * @param {object} backgroundData - The background data object
 * @param {string} version - '5e' or '2024'
 * @returns {object} - { spells: string[], cantrips: string[], details: string[] }
 */
async function extractBackgroundSpells(backgroundData, version = '5e') {
  const result = { spells: [], cantrips: [], details: [] };
  
  if (!backgroundData) {
    return result;
  }
  
  // Check features/traits for spell-granting abilities
  const features = backgroundData.features || backgroundData.traits || [];
  for (const feature of features) {
    await extractSpellsFromDescription(joinDescription(feature.description), result, version);
  }
  
  return result;
}

/**
 * Checks if a feat grants any spells
 * @param {object} featData - The feat data object
 * @param {string} version - '5e' or '2024'
 * @returns {object} - { spells: string[], cantrips: string[], spellListAccess: string[], details: string[] }
 */
async function extractFeatSpells(featData, version = '5e') {
  const result = { 
    spells: [], 
    cantrips: [], 
    spellListAccess: [], 
    details: [],
    grantedSpellLevels: {} 
  };
  
  if (!featData) {
    return result;
  }
  
  const featName = featData.name || '';
  // fix#342(b): 5e feats.json descriptions ARE arrays; the old `featData.description || ''`
  // kept the array, so the spell-text gate below became a strict element check
  // ('cantrip'/'spell' vs whole prose blocks) that never matched -> ALL 5e feat spell-text
  // parsing was bypassed (#1530 Q3). Coerce via joinDescription (same recipe the background
  // extractor uses) so both shapes flow through the identical validated parse path.
  // Over-grant audit (fix#342): re-enabled parsing admits ZERO new disk grants — no 5e feat
  // text carries <em> markup or a catalog-matched 'know/learn X cantrip' capture; Magic
  // Initiate's 'two' is refused quietly by the stoplist (backlog 2026-11-06).
  const desc = joinDescription(featData.description);
  
  // Magic Initiate feat
  if (featName === 'Magic Initiate') {
    // Grants 2 cantrips and 1 first-level spell from a chosen class's spell list
    result.details.push('Magic Initiate grants 2 cantrips and 1 first-level spell from a chosen class spell list');
    result.spellListAccess.push('Any class (chosen by player)');
    result.grantedSpellLevels.cantrips = 2;
    result.grantedSpellLevels.level1 = 1;
  }
  
  // Fey Touched feat (2024)
  if (featName === 'Fey Touched') {
    // Grants Misty Step and one level 1 spell from Divination or Enchantment
    result.spells.push('Misty Step');
    result.details.push('Fey Touched grants Misty Step and one level 1 Divination or Enchantment spell');
    result.grantedSpellLevels.level1 = 1; // Plus one player-chosen
  }
  
  // Shadow Touched feat (2024)
  if (featName === 'Shadow Touched') {
    // Grants Invisibility and one level 1 spell from Illusion or Necromancy
    result.spells.push('Invisibility');
    result.details.push('Shadow Touched grants Invisibility and one level 1 Illusion or Necromancy spell');
    result.grantedSpellLevels.level1 = 1; // Plus one player-chosen
  }
  
  // Telepathy feat (2024)
  if (featName === 'Telepathy') {
    // Grants Detect Thoughts (level 2) as a free spell
    result.spells.push('Detect Thoughts');
    result.details.push('Telepathy grants Detect Thoughts (level 2) as a free spell');
    result.grantedSpellLevels.level2 = 1;
  }
  
  // War Caster feat - doesn't grant spells but affects casting
  // No special handling needed
  
  // Tough - no spells
  
  // Check for other spell-granting feats by parsing description
  if (desc.includes('cantrip') || desc.includes('spell')) {
    await extractSpellsFromDescription(desc, result, version);
  }
  
  // Check benefits array (2024 format)
  if (featData.benefits) {
    for (const benefit of featData.benefits) {
      if (benefit.type === 'spell') {
        const benefitDesc = benefit.description || '';
        await extractSpellsFromDescription(benefitDesc, result, version);
      }
    }
  }
  
  return result;
}

/**
 * Gets all spell-granting sources for a character
 * @param {object} formData - The character form data
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object>} - Object containing all spell sources
 */
async function applyRaceSpellSource(sources, formData, version) {
  const races = await loadRaceData(version);
  const raceData = races.find(r => r.name === formData.race.name);
  // #47: thread the CHOSEN subrace (the wizard's Subrace step writes exactly
  // formData.race.subrace.name) so race-spell extraction reads this character's
  // lineage — never every lineage on disk.
  const subraceName = formData.race.subrace?.name || '';
  const raceSpells = await extractRaceSpells(raceData, version, subraceName);

  sources.race.spells = raceSpells.spells;
  sources.race.cantrips = raceSpells.cantrips;
}

async function applyBackgroundSpellSource(sources, formData, version) {
  const backgrounds = await loadBackgroundData(version);
  const backgroundData = backgrounds.find(b => b.name === formData.background.name);
  const backgroundSpells = await extractBackgroundSpells(backgroundData, version);

  sources.background.spells = backgroundSpells.spells;
  sources.background.cantrips = backgroundSpells.cantrips;
}

async function applyFeatSpellSources(sources, formData, version) {
  const feats = await loadFeatData(version);

  for (const featName of formData.feats) {
    const featData = feats.find(f => f.name === featName);
    if (featData) {
      const featSpells = await extractFeatSpells(featData, version);

      sources.feats.grantedSpells.push(...featSpells.spells);
      sources.feats.grantedCantrips.push(...featSpells.cantrips);
      sources.feats.spellListAccess.push(...featSpells.spellListAccess);
    }
  }
}

// fix#342(a): RAW caster-detection law (#1530 Q1: isSpellcaster was TRUE
// unconditionally for ANY class name, incl. off-disk 'Artificer' — UI over-admitted
// non-casters). The oracle is the disk class spellcasting table BY-name:
// public/data/classes.json Barbarian/Fighter/Monk/Rogue carry ZERO spellcasting rows
// while Bard/Cleric/Druid/Paladin/Ranger/Sorcerer/Warlock/Wizard carry one at lv1;
// public/data/2024/classes.json gates the four non-caster classes' rows behind
// required_major. Recipe mirrors the sibling rules module spellLimits.js —
// requiresOtherMajor (:85) + findSpellcastingInClass (:173): rows at-or-below the
// character level; a required_major-gated row (2024) is in force only when the
// character's chosen major matches; 5e subclass casters (Eldritch Knight/Arcane
// Trickster, subclass rows lv3+) come from the class's subclasses[].class_levels.
function spellcastingRowActive(row, level, version, majorName) {
  const sc = row?.spellcasting;
  if (!sc || row.level > level) return false;
  return !(version === '2024' && sc.required_major && sc.required_major !== majorName);
}

async function applyClassSpellSource(sources, formData, version) {
  const classes = await loadClassData(version);
  const classData = classes.find(c => c.name === formData.class.name);

  const level = parseInt(formData.level, 10) || 1;
  const majorName = formData.class.major?.name || formData.class.subclass?.name || null;
  const subclassRows = (classData?.subclasses || [])
    .find(s => s.name === majorName || s.index === majorName?.toLowerCase())?.class_levels || [];

  sources.class.isSpellcaster = [...(classData?.class_levels || []), ...subclassRows]
    .some(row => spellcastingRowActive(row, level, version, majorName));
  sources.class.spellList = classData ? [formData.class.name] : [];
}

function sourceName(block) {
  return block?.name || '';
}

export async function getSpellSources(formData, version = '5e') {
  const sources = {
    class: {
      name: sourceName(formData.class),
      spellList: [],
      isSpellcaster: false
    },
    race: {
      name: sourceName(formData.race),
      spells: [],
      cantrips: []
    },
    background: {
      name: sourceName(formData.background),
      spells: [],
      cantrips: []
    },
    feats: {
      grantedSpells: [],
      grantedCantrips: [],
      spellListAccess: []
    }
  };
  
  // Get class spell list
  if (formData.class?.name) {
    await applyClassSpellSource(sources, formData, version);
  }
  
  // Get race spells
  if (formData.race?.name) {
    await applyRaceSpellSource(sources, formData, version);
  }
  
  // Get background spells
  if (formData.background?.name) {
    await applyBackgroundSpellSource(sources, formData, version);
  }
  
  // Get feat spells
  if (formData.feats && formData.feats.length > 0) {
    await applyFeatSpellSources(sources, formData, version);
  }
  
  return sources;
}

// Allowed-spells set from every non-class source (race/background/feat grants,
// explicitly granted spells, and feat-chosen spells — these never trigger the
// "outside class list" warning).
function buildAllowedSpells(sources, formData, grantedSpells) {
  const allowedSpells = new Set();

  sources.race.spells.forEach(spell => allowedSpells.add(spell));
  sources.race.cantrips.forEach(spell => allowedSpells.add(spell));
  sources.background.spells.forEach(spell => allowedSpells.add(spell));
  sources.background.cantrips.forEach(spell => allowedSpells.add(spell));
  sources.feats.grantedSpells.forEach(spell => allowedSpells.add(spell));
  sources.feats.grantedCantrips.forEach(spell => allowedSpells.add(spell));

  // Any explicitly granted spells (auto-assigned from subclass/race/subrace/feats)
  grantedSpells.forEach(spell => allowedSpells.add(spell));

  // Magic Initiate spells — granted by the feat
  (formData.magicInitiateInstances || []).forEach(inst => {
    if (inst.cantrips?.[0]) allowedSpells.add(inst.cantrips[0]);
    if (inst.cantrips?.[1]) allowedSpells.add(inst.cantrips[1]);
    if (inst.level1Spell) allowedSpells.add(inst.level1Spell);
  });

  // Fey Touched / Shadow Touched spells — granted by the feat
  if (formData.feyTouchedSpell) {
    allowedSpells.add(formData.feyTouchedSpell);
  }
  if (formData.shadowTouchedSpell) {
    allowedSpells.add(formData.shadowTouchedSpell);
  }

  return allowedSpells;
}

// Canonical lists a 2024 Bard may draw Magical Secrets from (classes.json lv10 feature).
export const MAGICAL_SECRETS_CLASS_LISTS = ['Bard', 'Cleric', 'Druid', 'Wizard'];

// 2024 Bard Magical Secrets is gained at level 10 and re-opens whenever the
// Prepared Spells number in the Bard Features table increases — so the four-list
// pool is available at every level from 10 onward (CLA-221), not only the level
// carrying the class_specific.magical_secrets key.
export function hasMagicalSecretsAccess(className, version, level) {
  return className === 'Bard' && version === '2024' && (parseInt(level, 10) || 0) >= 10;
}

// Is this spell allowed for the character by class, half/third-caster proxy,
// subclass spell list, or 2024 Bard Magical Secrets?
function isSpellAllowedByClass(spellData, spellClasses, ctx) {
  const { className, isMagicalSecretsBard } = ctx;
  const MONK_SUBCLASS_SPELLS = ['Darkness', 'Darkvision', 'Pass Without Trace', 'Silence'];
  if (spellClasses.includes(className)) return true;
  if ((className === 'Fighter' || className === 'Rogue') && spellClasses.includes('Wizard')) return true;
  if (className === 'Monk' && MONK_SUBCLASS_SPELLS.includes(spellData.name)) return true;

  // 2024 Bard Magical Secrets: allow spells from Bard, Cleric, Druid, and Wizard lists
  if (isMagicalSecretsBard && MAGICAL_SECRETS_CLASS_LISTS.some(c => spellClasses.includes(c))) return true;

  return false;
}

// Loader-pure validation core shared by validateSpells and getSpellValidationInfo.
// The caller supplies pre-loaded sources — #1530 leg c: getSpellValidationInfo used to
// load sources twice (once inside validateSpells, once directly); one load now feeds both.
// #1530 leg a: the dead `_spellLevel` self-compute (computed then `void`-ed, never read)
// is removed. #1530 leg b: `valid` no longer filters by type — this function's `warnings`
// array has exactly two producers and both push type 'warning', so the filter was vacuous.
// The 'warning'|'info' type vocabulary belongs to the sibling character validators and the
// WarningList display layer; here valid === zero warnings (spellLimits.js violations.length
// convention).
function validateAgainstSources({ sources, formData, selectedSpellNames, allSpells, version, grantedSpells }) {
  const warnings = [];

  // Allowed spells from all granted (non-class) sources; class spell-list membership
  // is checked per spell below (we don't add all class spells to the set).
  const allowedSpells = buildAllowedSpells(sources, formData, grantedSpells);

  const className = sources.class.name;
  const isMagicalSecretsBard = hasMagicalSecretsAccess(className, version, formData.level);
  const classCheckCtx = { className, isMagicalSecretsBard };

  // Check each selected spell
  const spellsOutsideClassList = [];

  for (const spellName of selectedSpellNames) {
    const spellData = allSpells.find(s => s.name === spellName || s.index === spellName);
    if (!spellData) {
      warnings.push({
        message: `Spell "${spellName}" not found in spell database.`,
        type: 'warning'
       });
      continue;
     }

    const spellClasses = spellData.classes || [];

    // If not a class spell and not granted by another source and not a Magical Secrets spell, collect it
    if (!isSpellAllowedByClass(spellData, spellClasses, classCheckCtx) && !allowedSpells.has(spellName)) {
      spellsOutsideClassList.push(spellName);
     }
   }

  // Add a single consolidated warning for all spells outside the class list
  if (spellsOutsideClassList.length > 0) {
    const count = spellsOutsideClassList.length;
    const spellText = count === 1 ? 'Spell' : 'Spell(s)';
    warnings.push({
      message: `${spellText} (${count}) chosen outside of the class spell list.`,
      type: 'warning'
     });
  }
  // Note: Spell limit validation is handled in the UI by showing exceeded counts in red
  // We don't add redundant warnings here since the summary already shows this visually

  return {
    warnings,
    valid: warnings.length === 0
   };
}

/**
 * Validates spell selections and returns warnings
 * @param {object} formData - The character form data
 * @param {array} selectedSpells - Array of selected spell names
 * @param {array} allSpells - All available spells data
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object>} - { warnings: array, valid: boolean }
 */
export async function validateSpells(formData, selectedSpells, allSpells, version = '5e', grantedSpells = []) {
  const selectedSpellNames = selectedSpells || [];

  if (selectedSpellNames.length === 0) {
    return { warnings: [], valid: true };
   }

  // Get all spell sources for this character
  const sources = await getSpellSources(formData, version);

  return validateAgainstSources({ sources, formData, selectedSpellNames, allSpells, version, grantedSpells });
}

/**
 * Gets spell validation info for display
 * @param {object} formData - The character form data
 * @param {array} selectedSpells - Array of selected spell names
 * @param {array} allSpells - All available spells data
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object>} - Object with validation info for UI display
 */
export async function getSpellValidationInfo(formData, selectedSpells, allSpells, version = '5e', grantedSpells = []) {
  // Single sources load feeding both the validation and the info block (#1530 leg c —
  // was double-loaded: validateSpells + direct getSpellSources with identical args).
  const sources = await getSpellSources(formData, version);
  const validation = validateAgainstSources({ sources, formData, selectedSpellNames: selectedSpells || [], allSpells, version, grantedSpells });

  return {
    ...validation,
    sources,
    spellCount: selectedSpells?.length || 0,
    classSpellList: sources.class.spellList,
    isSpellcaster: sources.class.isSpellcaster
   };
}