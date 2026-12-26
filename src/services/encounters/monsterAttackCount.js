// Attacks-per-turn for a bestiary row — derived at runtime from the stat
// block itself (public/data/monsters.json), never persisted as a second
// source of truth. The Multiattack action's free-text description is the
// ONLY place a multi-attack count exists in the data; the clause grammar
// below covers every authored shape in the file (pinned by the golden census
// in monsterAttackCount.test.js, which parses all 636 rows on disk).
//
// Grammar (examples are verbatim disk rows):
//   "The griffon makes two Rend attacks."                     → 2  (named base)
//   "Apep makes two Bite attacks and one Constrict attack."   → 3  (named base + and-addition)
//   "The chimera makes one Ram attack, one Bite attack, and
//    one Claw attack. It can replace the Claw attack …"       → 3  (comma list; the replace
//                                                                   clause is a second sentence)
//   "The guard makes two attacks, using Javelin or Longsword
//    in any combination."                                     → 2  (explicit total)
//   "The dragon turtle makes three attacks: one with its bite
//    and two with its claws. …"                               → 3  (explicit total; the colon
//                                                                   elaboration never adds)
//   "The duodrone makes two fist attacks or two javelin
//    attacks."                                                → 2  (OR-alternative: the scan
//                                                                   stops at "or")
//   "The beholder uses Eye Rays three times."                  → 3  ("uses … N times" family)
//   "The zombie uses Eye Rays twice."                          → 2  (twice/thrice multiplier)
// No Multiattack row → 1 when the monster has any attack action
// (numeric attack_bonus, or an "… Attack: / … Attack Roll:" description),
// else 0. A Multiattack row whose description matches NO known shape is a
// loud console.error + null (honest refusal — the row renders "—", never a
// fabricated number). The one AUTHORED variable shape — the Hydra's "as many
// Bite attacks as it has heads" — is null WITHOUT the error log: the stat
// block deliberately states no fixed count (heads sever and regrow in play),
// so "—" is the honest face, not a data fault.

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const COUNT_WORD = '(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+)';

const MAKES_PATTERN = new RegExp(`\\bmakes\\s+${COUNT_WORD}\\b`, 'i');
const TIMES_PATTERN = new RegExp(`\\buses\\b[^.]*?\\b${COUNT_WORD}\\s+times\\b`, 'i');
const MULTIPLIER_PATTERN = new RegExp(`\\buses\\b[^.]*?\\b(twice|thrice)\\b`, 'i');
const MULTIPLIER_WORDS = { twice: 2, thrice: 3 };
// "… N <up to 8 words> attack(s)" — one enumeration item of the base clause.
const ADDITION_PATTERN = new RegExp(`\\b${COUNT_WORD}\\b(?:\\s+[\\w,'&()\\-]+){0,8}?\\s+\\battacks?\\b`, 'gi');
// The Hydra's open-ended shape — recognized, deliberately uncountable.
const VARIABLE_HEADS_PATTERN = /\bas many\b[^.]*?\bas it has heads\b/i;

function toCount(word) {
  const asNumber = Number(word);
  if (Number.isInteger(asNumber) && asNumber > 0) return asNumber;
  return NUMBER_WORDS[word.toLowerCase()] ?? null;
}

/** True for the authored variable shape ("as many … as it has heads"). */
export function isVariableMultiattackDescription(description) {
  return VARIABLE_HEADS_PATTERN.test(stripMarkup(description));
}

function stripMarkup(text) {
  return String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

// First sentence of the description (the base clause lives there; every
// replace/or-qualification tail in the file starts a NEW sentence).
function firstSentence(text) {
  const end = text.indexOf('.');
  return end === -1 ? text : text.slice(0, end);
}

/**
 * Parse the attack count out of a Multiattack description. Returns null when
 * the text matches no known shape — the caller refuses loudly, never guesses.
 */
export function parseMultiattackCount(description) {
  const text = stripMarkup(description);
  if (!text) return null;

  // "makes N …" — the count verb of every authored Multiattack except the
  // "uses … N times" family (Beholder/Spectator line), which has no "makes".
  const makes = text.match(MAKES_PATTERN);
  if (makes) {
    const base = toCount(makes[1]);
    if (base === null) return null;

    const afterCount = text.slice(makes.index + makes[0].length);
    // Explicit total: "makes N attacks" — the word right after the count IS
    // "attack(s)" ("makes three attacks: one with its bite…", "makes two
    // attacks, using Javelin or Longsword…"). The total is stated; anything
    // after it is elaboration or qualification and must never add.
    if (/^\s+attacks?\b/i.test(afterCount)) return base;

    // Named base ("makes two Rend attacks"): the base phrase ends at the
    // first "attack(s)" after the count; the rest of the FIRST sentence may
    // enumerate additions (", one Bite attack, and one Claw attack"), cut at
    // the first "or" (an alternative, not an addition).
    const baseEnd = afterCount.search(/\battacks?\b/i);
    if (baseEnd === -1) return null;
    let additions = 0;
    const remainder = firstSentence(afterCount.slice(baseEnd + 'attacks'.length));
    const orCut = remainder.search(/\bor\b/i);
    const scanText = orCut === -1 ? remainder : remainder.slice(0, orCut);
    for (const match of scanText.matchAll(ADDITION_PATTERN)) {
      const count = toCount(match[1]);
      if (count !== null) additions += count;
    }
    return base + additions;
  }

  // "uses Eye Rays three times" family (and its twice/thrice multipliers).
  const times = text.match(TIMES_PATTERN);
  if (times) return toCount(times[1]);
  const multiplier = text.match(MULTIPLIER_PATTERN);
  if (multiplier) return MULTIPLIER_WORDS[multiplier[1].toLowerCase()];

  return null;
}

// An action is an attack action when it carries a numeric attack_bonus or
// its description opens an attack roll ("Melee Weapon Attack:", "Ranged
// Spell Attack:", "Melee Attack Roll:"). Multiattack rows are excluded — the
// Multiattack branch owns them (their own bonus fields are data noise).
const MULTIATTACK_NAME = /^multi ?attack/i;

function isAttackAction(action) {
  if (MULTIATTACK_NAME.test(action.name || '')) return false;
  if (typeof action.attack_bonus === 'number') return true;
  return /\battack roll\b|attack:/i.test(action.description || '');
}

/**
 * Attacks the monster makes on its own turn with its Action:
 * the Multiattack count when it has one, else 1 for any attack action,
 * else 0. Returns null — an honest unknown — for a stub row (no actions
 * array) or a Multiattack description matching no known shape (loud
 * console.error at the call site, except the authored variable shape).
 */
export function getMonsterAttacksPerTurn(monster) {
  // A row with no actions ARRAY at all is a stub (a saved encounter ref that
  // no longer resolves to a bestiary row — {index, name, qty} only): the stat
  // block is unavailable, so the count is unknown, not zero. An explicit
  // `actions: []` (Sea Horse, Shrieker Fungus) IS the authored zero.
  if (!Array.isArray(monster?.actions)) return null;
  const multiattack = monster.actions.find((a) => MULTIATTACK_NAME.test(a.name || ''));
  if (multiattack) {
    const count = parseMultiattackCount(multiattack.description);
    if (count === null) {
      // The authored variable shape (Hydra) is null BY DESIGN — no log.
      // Anything else is an unrecognized description: refuse loudly.
      if (!isVariableMultiattackDescription(multiattack.description)) {
        console.error(
          `[monsterAttackCount] cannot parse the Multiattack count for "${monster?.name}" — ` +
          `the description matches no known shape; refusing to guess. Description:`,
          multiattack.description
        );
      }
      return null;
    }
    return count;
  }
  return monster.actions.some(isAttackAction) ? 1 : 0;
}

/**
 * Total attacks per round across a selection: Σ qty × per-monster count.
 * Rows whose count is null (unparseable Multiattack) are excluded and
 * reported through `unknown`, so a total is never silently incomplete.
 */
export function totalMonsterAttacks(selectedMonsters) {
  let total = 0;
  let unknown = 0;
  for (const monster of selectedMonsters || []) {
    const count = getMonsterAttacksPerTurn(monster);
    if (count === null) {
      unknown += 1;
      continue;
    }
    total += count * (monster.qty || 1);
  }
  return { total, unknown };
}
