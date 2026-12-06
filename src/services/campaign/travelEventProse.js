// Wander-encounter prose builder (owner ruling 2026-12-06, bug
// bug-travel-wander-event-roster-ignores-description): the party-matched
// roster from generateEncounterSuggestions stays the difficulty authority,
// and the event title/description are DERIVED from the roster actually
// chosen — prose and roster can never contradict. Static TERRAIN_EVENT_TABLES
// combat prose is only the roll's seed (and the honest face of the
// non-enhanced path, where the dialog shows no roster rows at all).
//
// Deterministic pure module: no AI, no timers, no Math.random — same roster
// bytes always produce the same sentences. Never names a species that is
// absent from the roster; multi-species rosters name every species.

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve',
];

// Last-word irregulars and mass nouns that actually occur in the bestiary.
const IRREGULAR_PLURALS = {
  wolf: 'wolves',
  elf: 'elves',
  dwarf: 'dwarves',
  ox: 'oxen',
};
const MASS_NOUNS = new Set(['deer', 'sheep', 'swine', 'perch']);

// True when a word already reads plural (e.g. the tail of "Swarm of Bats",
// or "Triceratops") — pluralizing it again would break the sentence.
function readsPlural(word) {
  const w = word.toLowerCase();
  if (MASS_NOUNS.has(w)) return true;
  if (!w.endsWith('s')) return false;
  // -us / -ss are singular-looking ("Hippopotamus", "Priestess") → not plural.
  return !(w.endsWith('us') || w.endsWith('ss'));
}

// Pluralize only the LAST word of a bestiary name ("Bandit Captain" →
// "Bandit Captains", "Wolf" → "Wolves"), preserving the original casing of
// the replaced word's first letter.
export function pluralizeCreatureName(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const last = words[words.length - 1];
  const low = last.toLowerCase();
  if (readsPlural(last)) return words.join(' ');
  let plural;
  if (IRREGULAR_PLURALS[low]) {
    const word = IRREGULAR_PLURALS[low];
    plural = low[0] === last[0]
      ? word
      : word.charAt(0).toUpperCase() + word.slice(1);
  } else if (low.endsWith('us') || low.endsWith('ss') || low.endsWith('x') || low.endsWith('z')
      || /[aeou]ch$/.test(low) || low.endsWith('sh')) {
    plural = `${last}es`;
  } else if (/[^aeiou]y$/.test(low)) {
    plural = `${last.slice(0, -1)}ies`;
  } else {
    plural = `${last}s`;
  }
  return [...words.slice(0, -1), plural].join(' ');
}

function countWord(qty) {
  return NUMBER_WORDS[qty] || String(qty);
}

function indefinite(name) {
  return /^[aeiou]/i.test(name) ? 'an' : 'a';
}

// Title collective per creature type (rows carry `type` verbatim, with
// mixed casing and parenthetical subtags like "humanoid (any race)" —
// normalize to the leading word). Unknown types fall back by herd size.
function collectiveFor(rows) {
  const type = String(rows[0].type || '').toLowerCase().split(/[\s(]/)[0];
  if (type === 'humanoid') return 'Band';
  if (type === 'giant') return 'Gathering';
  if (type === 'undead') return 'Horde';
  if (type === 'construct' || type === 'ooze') return 'Cluster';
  if (type === 'dragon') return 'Flight';
  if (type === 'beast' || type === 'monstrosity' || type === 'fey') return 'Pack';
  const total = rows.reduce((sum, r) => sum + r.qty, 0);
  return total >= 5 ? 'Horde' : 'Pack';
}

function titleCaseName(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// "Goblins, Wolves and Skeletons" — names every species up to three; a
// wider mixed roster uses a faithful collective that invents no species.
function speciesTitle(plurals) {
  if (plurals.length === 1) return plurals[0];
  if (plurals.length === 2) return `${plurals[0]} and ${plurals[1]}`;
  if (plurals.length === 3) return `${plurals[0]}, ${plurals[1]} and ${plurals[2]}`;
  return `${plurals[0]} and Other Creatures`;
}

// Sentence tail per terrain. The {s} marker becomes "s" for exactly ONE
// creature so the verb agrees ("a lone hill giant emerges…" / "four
// cockatrices emerge…"). Unknown terrain uses the fallback arrival.
const TERRAIN_ARRIVALS = {
  plains: 'emerge{s} from the tall grass, cutting off the party\'s path',
  forest: 'burst{s} from the undergrowth, blocking the trail ahead',
  hills: 'appear{s} among the rocky slopes, cutting off the path ahead',
  mountains: 'block{s} the trail through the pass',
  desert: 'cut{s} across the dunes, converging on the party',
  swamp: 'rise{s} out of the murk, surrounding the party',
  tundra: 'loom{s} through the blowing snow, bearing down on the party',
  beach: 'come{s} out of the surf, cutting off the coastal path',
};
const FALLBACK_ARRIVAL = 'stand{s} between the party and the road ahead';

function subjectPhrase(row, isSoloRoster) {
  if (row.qty === 1) {
    // "a lone X" only when the roster really is ONE creature; a qty-1
    // species inside a bigger mixed roster reads "a goblin", not "lone".
    return isSoloRoster
      ? `a lone ${row.name.toLowerCase()}`
      : `${indefinite(row.name)} ${row.name.toLowerCase()}`;
  }
  return `${countWord(row.qty)} ${pluralizeCreatureName(row.name).toLowerCase()}`;
}

function joinSubjects(phrases) {
  if (phrases.length === 1) return phrases[0];
  if (phrases.length === 2) return `${phrases[0]} and ${phrases[1]}`;
  return `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}`;
}

function capitalize(sentence) {
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/**
 * Build honest title+description for a composed wander-encounter roster.
 * @param {string} terrainType the event hex's terrain id (plains/hills/…)
 * @param {Array<{name:string, qty:number, type?:string}>} roster the chosen
 *   monster groups (name + count; `type` feeds the title collective when
 *   the bestiary row carries it).
 * @returns {{title:string, description:string}|null} null when the roster
 *   carries no countable creature — the caller then keeps the seeded prose
 *   (never rewrite prose the roster cannot support).
 */
export function buildCombatEventProse(terrainType, roster) {
  const rows = (Array.isArray(roster) ? roster : [])
    .map(r => ({ name: String(r?.name || '').trim(), qty: Number(r?.qty) || 0, type: r?.type }))
    .filter(r => r.name && r.qty > 0);
  if (rows.length === 0) return null;

  const total = rows.reduce((sum, r) => sum + r.qty, 0);
  let title;
  if (rows.length === 1 && rows[0].qty === 1) {
    title = rows[0].name;
  } else if (rows.length === 1) {
    title = `${collectiveFor(rows)} of ${pluralizeCreatureName(rows[0].name)}`;
  } else {
    title = speciesTitle(rows.map(r =>
      (r.qty === 1 ? titleCaseName(r.name) : pluralizeCreatureName(r.name))));
  }

  const verb = (TERRAIN_ARRIVALS[terrainType] || FALLBACK_ARRIVAL)
    .replace('{s}', total === 1 ? 's' : '');
  const isSoloRoster = total === 1;
  const description = `${capitalize(joinSubjects(rows.map(r => subjectPhrase(r, isSoloRoster))))} ${verb}.`;
  return { title, description };
}
