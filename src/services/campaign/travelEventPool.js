/**
 * Travel event pool (travel-events-expansion plan, 2026-12-10 program) — the
 * pure content machinery behind the wander-event roll. The event ROWS live in
 * `/data/travel-events.json` (the six legacy types moved here from
 * randomEventService's code table so the JSON data files stay the one
 * canonical content authority, plus challenge rows referencing
 * `/data/travel-challenges.json`), and this module is the ONE picker:
 *
 *  - terrain filter + the committed route's archetype type-weight bias (the
 *    SAME multiplication generateRandomEvent used — the table/archetype law is
 *    unchanged: biases reshape weights, never add or remove rows);
 *  - the per-campaign DEDUPE ledger (`travel-eventsUsed`): used ids are
 *    filtered out of the pick, so nothing repeats within a campaign;
 *  - the RE-SKIN pass: when the terrain's unused pool runs thin/empty (≤
 *    RESKIN_THIN_UNUSED rows), a deterministic seeded re-skin (epithet +
 *    detail substitution from the authored pools below, seeded from
 *    terrain + base id + ledger size) makes the event feel new; the ledger
 *    records the re-skinned INSTANCE id (`<baseId>@r<ledgerSize>`);
 *  - challenge rows expand into a full challenge INSTANCE (approaches, DCs,
 *    outcome effects) ready for the `travel-activeChallenge` key;
 *  - the journeyChallenge slot's set-piece pick + the archetype-knowledge
 *    promise hook ("first journey challenge starts with 1 success").
 *
 * No React, no DOM, no side effects beyond honest console.error declines: the
 * pools are injected by the caller (dataLoader's cached loaders), and an
 * unusable pool declines the roll — the feature never engages on junk content.
 */
import { mulberry32, pick } from '../maps/rng.js';

// The re-skin pass engages when the terrain's unused pool runs THIN or EMPTY
// (plan §3): at or below this many unused rows, the next pick re-skins instead
// of consuming the last pristine rows — the campaign keeps seeing fresh-feeling
// events past exhaustion instead of a shrinking pool.
const RESKIN_THIN_UNUSED = 2;

// Re-skin vocabulary (plan §3: "name/detail substitution"). The plan's
// "existing name tables" parenthetical is underspecified; these are the
// authored substitution pools — a seeded epithet rides the title, a seeded
// per-terrain detail clause rides the description, and the mechanics/DCs never
// move (a re-skin re-flavors, never re-balances). Deterministic: the seed is
// FNV-1a over terrain + base id + ledger size, so the same campaign state
// always produces the same re-skin on every device.
const RESKIN_EPITHETS = [
  'the Ground Remembers',
  'a Second Warning',
  'What the Season Left',
  'the Long Shadow',
  'an Old Debt',
  'the Weather Turns',
  'a Borrowed Hour',
  'the Third Telling',
];

const RESKIN_DETAILS = {
  plains: [
    'the grass grows back over it twice a season, and keeps its own arithmetic',
    'an older trail crosses it, and the crossing is not marked for the likes of you',
  ],
  forest: [
    'the birds have not sung over it in a living',
    'old marker-stones stand here, and no mason in the green admits them',
  ],
  hills: [
    'the wind off the ridge has been saying your names for a year',
    'the old drovers crossed here at a slower, wiser pace',
  ],
  mountains: [
    'the stone above it has been moving, and the stone does not apologize',
    'the air is thin enough to make every promise expensive',
  ],
  desert: [
    'the sand has buried this once before, and will not ask your permission',
    'the heat-shimmer here draws lines that are not on any chart',
  ],
  swamp: [
    'the water here remembers every road that ever tried it',
    'the reeds grow in a pattern the fenmind did not choose',
  ],
  tundra: [
    'the ice here has opinions, and they are not yours',
    'the light does the work of two suns and answers to neither',
  ],
  beach: [
    'the tide rewrites the path twice a day, and keeps no copy',
    'the salt has been claiming this crossing since before the chart',
  ],
  water: [
    'the swell rolls under the hull like something breathing',
    'the deep keeps its own arithmetic, and keeps it twice',
  ],
};

// FNV-1a re-skin seed (the travelRouteService routeSeed idiom): same
// terrain + base id + ledger size ⇒ same seed ⇒ same re-skin, on every tab.
function reskinSeed(terrain, baseId, ledgerSize) {
  const text = `${terrain}>${baseId}>${ledgerSize}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// ── Shape reads (owner-authored pools, but a corrupt fetch degrades to
// "no event" — never a crash and never a junk instance). ─────────────────────

const CHALLENGE_ROW_TYPE = 'challenge';

/** Event rows: the six legacy types (id/terrain/type/title/description/weight)
 *  plus challenge rows (id/terrain/type:'challenge'/weight/challengeId — the
 *  title/description come from the referenced def at pick time, never the row). */
export function shapeReadEventRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => {
    if (!row || typeof row !== 'object') return false;
    if (typeof row.id !== 'string' || row.id.length === 0) return false;
    if (typeof row.terrain !== 'string' || row.terrain.length === 0) return false;
    if (typeof row.type !== 'string' || row.type.length === 0) return false;
    if (!Number.isFinite(row.weight)) return false;
    if (row.type === CHALLENGE_ROW_TYPE) {
      return typeof row.challengeId === 'string' && row.challengeId.length > 0;
    }
    return typeof row.title === 'string' && row.title.length > 0
      && typeof row.description === 'string';
  });
}

const CHALLENGE_KINDS = new Set(['puzzle', 'chase', 'social', 'hazard', 'setpiece']);

function shapeReadApproach(approach) {
  return approach
    && typeof approach === 'object'
    && typeof approach.label === 'string' && approach.label.length > 0
    && typeof approach.ability === 'string' && approach.ability.length > 0
    && Number.isFinite(approach.dc)
    && typeof approach.successText === 'string'
    && typeof approach.failureText === 'string';
}

// Expressible effect kinds (plan §1 — no new subsystems): a malformed effect
// declines the WHOLE challenge at shape-read (one canonical shape reaches the
// resolve lane; the lane never arithmetic-poisons on junk content).
function shapeReadEffect(effect) {
  if (!effect || typeof effect !== 'object') return false;
  switch (effect.kind) {
    case 'timeLoss': return Number.isFinite(effect.cost);
    case 'exhaustion': return Number.isFinite(effect.delta);
    case 'hp': return Number.isFinite(effect.amount) && (effect.mode === 'damage' || effect.mode === 'heal');
    case 'eventMod': return Number.isFinite(effect.shift) && Number.isFinite(effect.hexes) && effect.hexes > 0;
    case 'reroll': return Number.isFinite(effect.count);
    // R8 (hex-crawl-travel-rework Phase 4): the forage success refills a day's
    // food for the party — perMember is the whole effect (one ration per PC;
    // the lane reads the party size, the data never encodes it).
    case 'rations': return effect.perMember === true;
    default: return false;
  }
}

const effectsShapeOk = (block) => block && Array.isArray(block.effects) && block.effects.every(shapeReadEffect);

/** Challenge definitions — onPartial is OPTIONAL in the content; the instance
 *  shape is normalized here ONCE (empty effects list) so every consumer reads
 *  one canonical shape (no-legacy: no `?? []` branches downstream). */
function challengeBasicsOk(c) {
  return !!c
    && typeof c.id === 'string' && c.id.length > 0
    && typeof c.title === 'string' && c.title.length > 0
    && typeof c.description === 'string'
    && CHALLENGE_KINDS.has(c.kind)
    && Array.isArray(c.terrains) && c.terrains.length > 0;
}

function challengeThresholdsOk(c) {
  return Array.isArray(c.approaches) && c.approaches.length >= 2 && c.approaches.length <= 4
    && c.approaches.every(shapeReadApproach)
    && Number.isFinite(c.successesNeeded) && c.successesNeeded >= 1
    && Number.isFinite(c.failuresAllowed) && c.failuresAllowed >= 1;
}

export function shapeReadChallenges(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((c) => challengeBasicsOk(c) && challengeThresholdsOk(c)
    && effectsShapeOk(c.onSuccess)
    && effectsShapeOk(c.onFail)
    && (!c.onPartial || effectsShapeOk(c.onPartial)));
}

// ── The picker ───────────────────────────────────────────────────────────────

function pickWeighted(entries) {
  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) return entries[entries.length - 1] || null;
  let roll = Math.random() * totalWeight;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1];
}

/** The committed archetype's eventWeights multiply each row's weight by its
 *  type's bias (absent type = ×1) — the SAME law the code-table era's
 *  generateRandomEvent applied; the rows stay the one content source. */
function applyArchetypeWeights(rows, routeArchetype) {
  const weights = routeArchetype?.eventWeights;
  if (!weights || typeof weights !== 'object') return rows;
  return rows.map((row) => ({
    ...row,
    weight: row.weight * (Number.isFinite(weights[row.type]) ? weights[row.type] : 1),
  }));
}

/** Seeded re-skin of an already-built instance (plan §3): the id gains the
 *  ledger-size instance suffix, the title gains an epithet, the description
 *  gains a per-terrain detail clause. Mechanics never move. The re-skin BASE is
 *  the instance's pre-reskin id — the ROW id for a legacy event, the DEF id for
 *  a challenge (so a re-skinned challenge's ledger entry still names the
 *  challenge the slot's dedupe scan recognises). Deterministic: the seed is
 *  FNV-1a over terrain + base id + ledger size, so the same campaign state
 *  always produces the same re-skin on every tab. */
function applyReskin(instance, terrain, ledgerSize) {
  const baseId = instance.id;
  const rng = mulberry32(reskinSeed(terrain, baseId, ledgerSize));
  instance.id = `${baseId}@r${ledgerSize}`;
  instance.title = `${instance.title} — ${pick(RESKIN_EPITHETS, rng)}`;
  const details = RESKIN_DETAILS[terrain] || RESKIN_DETAILS.plains;
  instance.description = `${instance.description} ${pick(details, rng)}`;
}

/**
 * One wander event for the terrain, deduped against the campaign ledger and
 * re-skinned past thin exhaustion.
 *
 * @param {object} args
 * @param {string} args.terrain
 * @param {object|null} [args.routeArchetype] - committed route archetype (eventWeights bias)
 * @param {Array} args.eventRows - /data/travel-events.json rows
 * @param {Array} args.challengeRows - /data/travel-challenges.json defs
 * @param {Array<string>} args.usedIds - the travel-eventsUsed ledger
 * @param {string|null} [args.typeFilter] - restricts the draw to one event type
 *   (the camp night watch's 'combat' draw — owner ask 2027-01-02). The filter
 *   runs BEFORE the dedupe/reskin/archetype machinery, so every downstream
 *   law is unchanged; a terrain with no rows of the type declines the roll.
 * @returns {{ instance: object, reskinned: boolean } | null} null when the
 *   pool is unusable/empty or a challenge row's def is missing (content error
 *   — declined loudly, never as a junk instance)
 */
export function pickTravelEvent({
  terrain, routeArchetype = null, eventRows = [], challengeRows = [], usedIds = [],
  typeFilter = null,
}) {
  let rows = shapeReadEventRows(eventRows).filter((row) => row.terrain === terrain);
  if (typeFilter) rows = rows.filter((row) => row.type === typeFilter);
  if (rows.length === 0) return null;
  const defs = shapeReadChallenges(challengeRows);
  const defFor = (id) => defs.find((d) => d.id === id);
  // A challenge row whose def is missing is a content authoring error: decline
  // the roll loudly (console.error) rather than fire an event with no mechanics.
  const playable = rows.filter((row) => {
    if (row.type !== 'challenge') return true;
    const ok = !!defFor(row.challengeId);
    if (!ok) console.error(`[travelEventPool] challenge row "${row.id}" references missing challenge "${row.challengeId}" — roll declined`);
    return ok;
  });
  if (playable.length === 0) return null;

  const used = new Set(usedIds);
  // The dedupe filter: a legacy row is used when its ROW id is in the ledger;
  // a challenge row is used when its referenced DEF id is (the ledger records
  // the def id for challenges — the plan's "event/challenge ids" law — so the
  // same challenge never repeats across the rows/terrain that host it).
  const isUsed = (row) => used.has(row.id)
    || (row.type === 'challenge' && used.has(row.challengeId));
  const unused = playable.filter((row) => !isUsed(row));
  // THIN/EMPTY pool → re-skin mode (pick from ALL rows, then re-flavor);
  // otherwise the dedupe-filtered pristine pool.
  const reskinned = unused.length <= RESKIN_THIN_UNUSED;
  const source = reskinned ? applyArchetypeWeights(playable, routeArchetype) : applyArchetypeWeights(unused, routeArchetype);
  const row = pickWeighted(source);
  if (!row) return null;

  const instance = row.type === 'challenge'
    ? buildChallengeInstance(defFor(row.challengeId), { source: 'wander', terrain })
    : {
      id: row.id,
      type: row.type,
      title: row.title,
      description: row.description,
      terrain,
    };
  if (reskinned) applyReskin(instance, terrain, used.size);
  return { instance, reskinned };
}

// ── Journey set-piece slot (travel-route-choices plan §4 interlock) ─────────

/** The committed route's archetype for the event-bias lanes (shape-read): a
 *  missing travel-route key (journeyChoices off, file-resumed trip) answers
 *  null and the roll/display run exactly as before. Hoisted here (the pool's
 *  "read the committed route" family — journeySlotHex / promiseHookGranted)
 *  so the fire lane's file stays a pure consumer. */
export function routeArchetypeOf(travelRoute) {
  return travelRoute && typeof travelRoute === 'object' && travelRoute.archetype ? travelRoute.archetype : null;
}

/** The route's journeyChallenge slot hex, or null (shape-read). */
export function journeySlotHex(travelRoute) {
  const slot = travelRoute?.journeyChallenge;
  if (!slot || typeof slot !== 'object' || !slot.hex || typeof slot.hex !== 'object') return null;
  const { col, row } = slot.hex;
  return Number.isFinite(col) && Number.isFinite(row) ? { col, row } : null;
}

/**
 * The archetype-knowledge promise hook (plan §1, "honored where the slot
 * fires"): the committed route carries a knowledge hook marked
 * effect:'firstChallengeSuccess' (travel-route-knowledge.json) that the GM
 * rolled SUCCESS on ⇒ the slot's challenge starts with 1 success.
 */
export function promiseHookGranted(travelRoute) {
  const hooks = travelRoute?.knowledge;
  if (!Array.isArray(hooks)) return false;
  return hooks.some((h) => h && h.effect === 'firstChallengeSuccess' && h.success === true);
}

/**
 * The journeyChallenge slot's challenge: a set-piece for the slot hex's
 * terrain first, then any unused challenge the terrain hosts (the slot never
 * fires on exhausted content — the trip simply marches on). Deterministic:
 * pool order breaks ties, never the rng.
 */
export function pickJourneyChallenge({ terrain, challengeRows = [], usedIds = [] }) {
  const used = new Set(usedIds);
  // A def is spent when its exact id is in the ledger (a pristine fire) OR a
  // re-skinned instance naming it is (`<defId>@r<n>` — the re-skin base is the
  // def id), so the slot never re-fires a challenge the wander pool already ran.
  const isSpent = (c) => used.has(c.id) || usedIds.some((u) => u.startsWith(`${c.id}@r`));
  const available = shapeReadChallenges(challengeRows)
    .filter((c) => !isSpent(c) && c.terrains.includes(terrain));
  return available.find((c) => c.kind === 'setpiece') || available[0] || null;
}

/**
 * Build the shared-key challenge INSTANCE from a (shape-read) definition.
 * `startSuccesses` carries the promise hook's granted success; `source` is
 * 'wander' (event pool) or 'journey' (the route's set-piece slot). The
 * OPTIONAL onPartial content field is normalized HERE — the one builder — so
 * every instance carries the canonical three-block shape (no `?? []` branches
 * downstream). The camp night watch's owed legs (owner clarification 2027-01-02:
 * the encounter is a camp-night beat that fires AFTER the enforced foraging
 * phase, and the GM's force variant replaces the roll) are normalized HERE too
 * — every instance carries them, non-camp sources default both to false.
 */
export function buildChallengeInstance(def, { source = 'wander', terrain, startSuccesses = 0, nightWatch = false, nightForce = false } = {}) {
  return {
    // The event-pool discriminator: a challenge instance is ALWAYS type
    // 'challenge' (the fire lane routes on it; `kind` below is the challenge's
    // own skin — puzzle/chase/social/hazard/setpiece).
    type: 'challenge',
    id: def.id,
    title: def.title,
    description: def.description,
    kind: def.kind,
    terrain,
    source,
    // The camp night watch's owed beat (canonical legs — see the doc block).
    nightWatch,
    nightForce,
    approaches: def.approaches.map((a) => ({
      label: a.label,
      ability: a.ability,
      dc: a.dc,
      successText: a.successText,
      failureText: a.failureText,
    })),
    successesNeeded: def.successesNeeded,
    failuresAllowed: def.failuresAllowed,
    successes: startSuccesses,
    failures: 0,
    attempts: [],
    outcome: null,
    grantedSuccess: startSuccesses > 0,
    onSuccess: { effects: def.onSuccess.effects },
    onPartial: { effects: def.onPartial && Array.isArray(def.onPartial.effects) ? def.onPartial.effects : [] },
    onFail: { effects: def.onFail.effects },
  };
}

// ── Resolution ───────────────────────────────────────────────────────────────

/**
 * The determined outcome after an attempt (or null while the challenge waits):
 * success threshold first (a roll that both completes the roster and reaches
 * the success line is a SUCCESS), then the failure threshold, then all
 * (approach × character) pairs tried ⇒ partial. Event-driven only — the
 * challenge itself waits indefinitely (adjudication-prompt law).
 */
export function determineChallengeOutcome(instance, attemptsCount, rosterSize) {
  if (!instance) return null;
  if (instance.successes >= instance.successesNeeded) return 'success';
  if (instance.failures >= instance.failuresAllowed) return 'fail';
  if (rosterSize > 0 && attemptsCount >= instance.approaches.length * rosterSize) return 'partial';
  return null;
}

/** The outcome block for a resolved challenge (one canonical read). */
export function outcomeEffects(instance, outcome) {
  if (!instance) return [];
  if (outcome === 'success') return instance.onSuccess.effects;
  if (outcome === 'partial') return instance.onPartial.effects;
  return instance.onFail.effects;
}

/** Human summary of an effects list — the log row's authored message and the
 *  modal's outcome preview read this ONE builder. One tiny summarizer per
 *  effect kind (the complexity-ceiling law): the shape-read boundary already
 *  guaranteed every numeric field finite, so the builders read directly. */
function summarizeTimeLoss(e) {
  return `${e.cost} hex${e.cost === 1 ? '' : 'es'} of travel lost`;
}

function summarizeExhaustion(e) {
  return e.delta >= 0
    ? `${e.delta} exhaustion to all`
    : `${Math.abs(e.delta)} exhaustion eased from all`;
}

function summarizeHp(e) {
  return e.mode === 'heal' ? `${e.amount} healing each` : `${e.amount} damage each`;
}

function summarizeEventMod(e) {
  const pct = Math.round(Math.abs(e.shift) * 100);
  return `${e.shift >= 0 ? '+' : '-'}${pct}% encounter chance for ${e.hexes} hex${e.hexes === 1 ? '' : 'es'}`;
}

function summarizeReroll(e) {
  return `+${e.count} re-roll${e.count === 1 ? '' : 's'}`;
}

const EFFECT_SUMMARIZERS = {
  timeLoss: summarizeTimeLoss,
  exhaustion: summarizeExhaustion,
  hp: summarizeHp,
  eventMod: summarizeEventMod,
  reroll: summarizeReroll,
};

export function summarizeEffects(effects) {
  if (!Array.isArray(effects) || effects.length === 0) return 'no cost';
  const parts = effects.map((e) => {
    const summarize = e && EFFECT_SUMMARIZERS[e.kind];
    return summarize ? summarize(e) : null;
  }).filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'no cost';
}

// ── Encounter-mod shift (travel-eventModShift key) ───────────────────────────

/** Validated read of the shift key: { shift, hexes } when the stored byte is
 *  a live shift, null otherwise (corrupt/absent ⇒ no shift — one validator,
 *  every reader). */
export function readEventModShift(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Number.isFinite(raw.shift) || !Number.isFinite(raw.hexes) || raw.hexes <= 0) return null;
  return { shift: raw.shift, hexes: raw.hexes };
}

/** The numeric shift for the roll/display lanes (0 when no live shift). */
export function eventModShiftValue(raw) {
  return readEventModShift(raw)?.shift ?? 0;
}

// ── Approach rolls ───────────────────────────────────────────────────────────

/**
 * The roller's modifier for an approach's ability, read from the character's
 * computed PlayerStats (the canonical character data): the core ability's
 * bonus first, then any skill of that name under any ability (the app's
 * ability rows carry their skills' computed bonuses). null when the stats are
 * not hydrated — the roll lane REFUSES with a visible reason rather than
 * rolling a silent +0.
 */
export function abilityModifierFor(computedStats, abilityName) {
  const abilities = computedStats?.abilities;
  if (!Array.isArray(abilities)) return null;
  for (const ability of abilities) {
    if (ability?.name === abilityName && Number.isFinite(ability.bonus)) return ability.bonus;
  }
  for (const ability of abilities) {
    const skill = (ability.skills || []).find(
      (s) => s?.name === abilityName && Number.isFinite(s.bonus),
    );
    if (skill) return skill.bonus;
  }
  return null;
}
