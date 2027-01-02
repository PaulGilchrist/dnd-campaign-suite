// Spoken narration (combat Phase 1, owner decision 2026-12-07; travel
// extension per the travel-narration plan, 2026-12-09 program) — the pure
// logic: SSE frames → event descriptors, deterministic template sentences,
// the AI-line sanitizer, and the serialized narration queue. Everything here
// is side-effect-free except the queue (which takes injected resolve/speak
// functions) — the hook (src/hooks/ui/useNarration.js) owns speechSynthesis,
// SSE, and the AI lane. Phrasing mirrors the Log view's describe* functions
// (logService.js) so a spoken line and its log row never contradict each
// other.

export const NARRATION_MODES = ['off', 'os', 'ai'];

// Mirrors server/services/ai/promptBuilder.js (NARRATION_MAX_CHARS +
// sanitizeNarrationLine) — the server cannot import from src/, so both copies
// are pinned to ONE shared assertion contract by tests on both sides
// (narrationService.test.js + server/services/ai/promptBuilder.test.js).
// The tests pin each copy to the contract; they do not diff the two files —
// keeping the copies in sync stays manual.
const NARRATION_MAX_CHARS = 220;
// Emoji belt: pictograph ranges + the variation selector as a standalone
// alternative (FE0F inside a character class trips no-misleading-character-class).
const NARRATION_EMOJI = /[\u{1F300}-\u{1FAFF}]|[\u{2600}-\u{27BF}]|\u{FE0F}/gu;

const DEATH_SAVE_RESULTS = new Set(['stable', 'dead', 'removed']);

function trimmedName(v) {
    return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

// ── Log entry → event descriptor ────────────────────────────────────────────

// Shared damage legs (source/threshold/hp/isPlayer/isUnconscious) — the
// descriptor shape both damage paths build on.
function damageLegs(entry, targetName) {
    const descriptor = { type: 'damage', targetName };
    const sourceName = trimmedName(entry.sourceName);
    if (sourceName) descriptor.sourceName = sourceName;
    if (entry.threshold === 'bloodied' || entry.threshold === 'dead') descriptor.threshold = entry.threshold;
    if (Number.isFinite(entry.currentHp)) descriptor.currentHp = entry.currentHp;
    if (Number.isFinite(entry.maxHp)) descriptor.maxHp = entry.maxHp;
    if (entry.isPlayer === true) descriptor.isPlayer = true;
    if (entry.isUnconscious === true) descriptor.isUnconscious = true;
    return descriptor;
}

function damageOrHealingDescriptor(entry) {
    const targetName = trimmedName(entry.targetName);
    if (!targetName) return null;
    const delta = Number.isFinite(entry.delta) ? entry.delta : null;
    if (delta === null) return null;
    const absorbed = Number.isFinite(entry.tempHpAbsorbed) && entry.tempHpAbsorbed > 0 ? entry.tempHpAbsorbed : 0;

    if (delta < 0) {
        // Temp-HP law (logService.js:161-175): `delta` carries only the real-HP
        // movement; absorption is disclosed separately.
        const descriptor = damageLegs(entry, targetName);
        descriptor.amount = -delta;
        if (absorbed > 0) descriptor.tempHpAbsorbed = absorbed;
        return descriptor;
    }
    if (delta > 0) {
        const heal = { type: 'healing', targetName, amount: delta };
        const sourceName = trimmedName(entry.sourceName);
        if (sourceName) heal.sourceName = sourceName;
        return heal;
    }
    // delta === 0: narratable ONLY when temp HP ate a hit — a fully absorbed
    // blow is still a blow (the Log view says so; narration agrees).
    if (absorbed > 0) {
        const descriptor = damageLegs(entry, targetName);
        descriptor.amount = absorbed;
        descriptor.tempHpAbsorbed = absorbed;
        descriptor.fullyAbsorbed = true;
        return descriptor;
    }
    return null; // "no HP change" — nothing to announce
}

function spellDescriptor(entry) {
    const casterName = trimmedName(entry.characterName);
    const spellName = trimmedName(entry.spellName);
    if (!casterName || !spellName) return null;
    const descriptor = { type: 'spell', casterName, spellName };
    const targetName = trimmedName(entry.targetName);
    if (targetName) descriptor.targetName = targetName;
    return descriptor;
}

function deathSaveDescriptor(entry) {
    const creatureName = trimmedName(entry.characterName);
    if (!creatureName) return null;
    const descriptor = { type: 'deathSave', creatureName };
    if (typeof entry.success === 'boolean') descriptor.success = entry.success;
    if (Number.isFinite(entry.roll)) descriptor.roll = entry.roll;
    if (entry.isNatural20 === true) descriptor.isNatural20 = true;
    if (entry.isNatural1 === true) descriptor.isNatural1 = true;
    if (DEATH_SAVE_RESULTS.has(entry.result)) descriptor.result = entry.result;
    if (descriptor.success === undefined && descriptor.result === undefined && descriptor.roll === undefined) return null;
    return descriptor;
}

function encounterDescriptor(entry) {
    if (entry.action !== 'started' && entry.action !== 'completed') return null;
    const descriptor = { type: 'encounter', action: entry.action };
    const encounterName = trimmedName(entry.encounterName);
    if (encounterName) descriptor.encounterName = encounterName;
    return descriptor;
}

/**
 * Is this log entry one of the board-wipe audit rows? All three producers
 * (createCreatureHandlers monster eviction, oncePerTurn latch sweep,
 * zoneDurationClock clock sweep) fire ONLY at board-wipe seams and share the
 * copy family `Combat board cleared: …` on an `automation` row — prefix-
 * matching all three honestly. The narration queue treats one as a retire
 * point: the initiative Clear ceremony re-bakes the 15-PC skeleton board, so
 * the combatSummary seam never presents a `creatures.length === 0` frame and
 * the audit row is the only cancel signal the log lane carries (run BT law).
 */
export function isBoardClearLogEntry(entry) {
    return !!entry && typeof entry === 'object'
        && entry.type === 'automation'
        && typeof entry.description === 'string'
        && entry.description.startsWith('Combat board cleared:');
}

/**
 * One campaign-log entry → the canonical narration event descriptor, or null
 * for entries outside the owner-chosen combat set (rolls, conditions, notes,
 * encounter 'joined'/'loot_awarded' plumbing legs — the chronicle doctrine's
 * seam list: only encounter started/completed are narrative seams).
 *
 * Travel rows (`type: 'travel'`) are NOT handled here — they ride
 * travelNarrationStep (the density law owns their gate), and the hook routes
 * them there before this function is ever called.
 */
export function narrateEventFromLogEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    switch (entry.type) {
        case 'hp_change':
            return damageOrHealingDescriptor(entry);
        case 'spell':
            return spellDescriptor(entry);
        case 'death_save':
            return deathSaveDescriptor(entry);
        case 'encounter':
            return encounterDescriptor(entry);
        default:
            return null;
    }
}

// ── combatSummary round/turn seams ──────────────────────────────────────────

/**
 * Diff two consecutive combatSummary docs into seam events (round first, then
 * turn — the order they happen on the board). The hook seeds `prev` silently
 * on the first frame after (re)subscribe; this function never decides that —
 * it only diffs. A round RESET (new initiative roll → round 1) is a seam too:
 * a new combat deserves its "Round 1." announcement.
 */
export function narrateSeamsFromCombatSummary(prev, next) {
    const events = [];
    if (!next || typeof next !== 'object') return events;
    const prevRound = prev && typeof prev.round === 'number' ? prev.round : null;
    const nextRound = typeof next.round === 'number' ? next.round : null;
    if (nextRound !== null && nextRound !== prevRound) {
        events.push({ type: 'round', round: nextRound });
    }
    const prevActive = prev && typeof prev.activeCreatureName === 'string' ? prev.activeCreatureName.trim() : '';
    const nextActive = typeof next.activeCreatureName === 'string' ? next.activeCreatureName.trim() : '';
    if (nextActive && nextActive !== prevActive) {
        // NO round leg on the turn event (owner listen 2026-12-07): the round
        // seam owns round announcements — a turn event carrying the round
        // number made the model weave "Round two begins" into EVERY turn line
        // of that round.
        events.push({ type: 'turn', creatureName: nextActive });
    }
    return events;
}

// ── Travel narration (travel-narration plan, 2026-12-09 program) ────────────
//
// Travel speech READS the travel log family (type:'travel' rows written by
// HexMap's logTravel + the challenge controls hook — advance/advance_with_event/
// arrived/camp/extreme_weather/event_accept/route_committed/challenge_opened/
// challenge_resolved) and NEVER writes new rows (ephemeral law). The `route`
// descriptor's log seam shipped with the route-choices plan (the
// `route_committed` row) and the `challenge` descriptor's seam shipped with the
// events-expansion plan (the `challenge_opened`/`challenge_resolved` rows speak
// through the pre-built stub — no reshape).

// Density law (plan §3, anti-chatter): advance/terrain lines fire on terrain
// change or every Nth hex. N counts SEAMS (log rows), never wall-clock — the
// no-timers law. The plan pins the default (3); a per-client preference is
// future work (GM-settable later), so this stays a named constant.
export const TRAVEL_ADVANCE_EVERY = 3;

// The density state bag the hook carries between travel rows — the hook owns
// it; every function below is pure. `lastTerrain` = the terrain the party
// last stood in; `sinceSpoken` = plain advances since the last spoken line.
export const FRESH_TRAVEL_DENSITY = Object.freeze({ lastTerrain: null, sinceSpoken: 0 });

// The accepted-event descriptor (bug fix 2027-01-02: travel events speak ONLY
// after the GM's Accept — the `advance_with_event` trigger row stays silent,
// so the table never hears the same event twice, the first time before the
// dialog is even resolved). The phase leg stays 'accepted' — the server
// validator, the template and the AI facts all read it.
function travelEventDescriptor(entry) {
    const descriptor = { type: 'event', phase: 'accepted' };
    const eventType = trimmedName(entry.eventType);
    if (eventType) descriptor.eventType = eventType;
    const eventTitle = trimmedName(entry.eventTitle);
    if (eventTitle) descriptor.eventTitle = eventTitle;
    const terrain = trimmedName(entry.terrain);
    if (terrain) descriptor.terrain = terrain;
    return descriptor;
}

function terrainLeg(entry) {
    const terrain = trimmedName(entry.terrain);
    return terrain ? { terrain } : null;
}

// The `advance` leg of the density law, extracted to keep the step under the
// complexity ceiling: terrain change ALWAYS speaks; plain advances speak every
// TRAVEL_ADVANCE_EVERY-th hex; everything else is held (the count advances).
function advanceDensityStep(state, terrain) {
    if (terrain && terrain.terrain !== state.lastTerrain) {
        const spoken = { type: 'terrain', terrain: terrain.terrain };
        if (state.lastTerrain) spoken.fromTerrain = state.lastTerrain;
        return { events: [spoken], state: { lastTerrain: terrain.terrain, sinceSpoken: 0 } };
    }
    const sinceSpoken = state.sinceSpoken + 1;
    if (sinceSpoken >= TRAVEL_ADVANCE_EVERY) {
        const spoken = { type: 'advance' };
        if (terrain) spoken.terrain = terrain.terrain;
        return { events: [spoken], state: { lastTerrain: state.lastTerrain, sinceSpoken: 0 } };
    }
    return { events: [], state: { lastTerrain: state.lastTerrain, sinceSpoken } };
}

// The route-commit seam's step (travel-route-choices plan): the commit row
// speaks through the `route` descriptor stub as built — no reshape. The
// density bag is untouched: the march continues, the route just changed
// name. Hoisted to keep travelNarrationStep under the complexity ceiling.
function routeCommittedStep(state, entry) {
    const routeName = trimmedName(entry.routeName);
    if (!routeName) return { events: [], state };
    return { events: [{ type: 'route', routeName }], state };
}

// The challenge lifecycle seam's step (travel-events-expansion plan): the
// opened row speaks the challenge TITLE through the `challenge` stub's
// template; the resolved row speaks the stub's resolved line. The resolved
// row's OUTCOME leg rides the descriptor (owner ask 2027-01-02: a forage
// success must NOT speak the same sentence as a forage failure — the enum is
// validated HERE so a corrupt row can never send junk to the AI lane). The
// density bag is untouched (the march continues — only the interrupt changed).
// challenge_roll / event_provoke stay SILENT (the descriptor table is the
// contract; the log rows still tell the table the truth). Hoisted to keep
// travelNarrationStep under the complexity ceiling.
const CHALLENGE_OUTCOMES = new Set(['success', 'partial', 'fail']);

function challengeStep(state, entry) {
    const descriptor = {
        type: 'challenge',
        phase: entry.action === 'challenge_opened' ? 'opened' : 'resolved',
    };
    const title = trimmedName(entry.title);
    if (title) descriptor.title = title;
    const outcome = trimmedName(entry.outcome);
    if (outcome && CHALLENGE_OUTCOMES.has(outcome)) descriptor.outcome = outcome;
    return { events: [descriptor], state };
}

// The camp seam's step (camp always speaks and restarts the march count — a
// camped day ends the every-Nth law). Hoisted to keep travelNarrationStep
// under the complexity ceiling.
function campStep(state, entry, terrain) {
    const descriptor = { type: 'camp' };
    if (terrain) descriptor.terrain = terrain.terrain;
    const weather = trimmedName(entry.weather);
    if (weather) descriptor.weather = weather;
    return { events: [descriptor], state: { lastTerrain: state.lastTerrain, sinceSpoken: 0 } };
}

/**
 * One travel log row → the spoken descriptors it earns + the next density
 * state. PURE — the hook (useNarration.js) owns the state bag and the queue.
 *  - `advance` rows pass the density gate (advanceDensityStep): a terrain
 *    change under the party marker ALWAYS speaks (a `terrain` descriptor
 *    carrying from→to); plain advances speak every TRAVEL_ADVANCE_EVERY-th hex.
 *  - `advance_with_event` rows are SILENT on the event (bug fix 2027-01-02:
 *    the event's narration belongs to the Accept press — the `event_accept`
 *    row speaks it once, after the adjudication — never before AND after).
 *    The hex still updates the terrain memory so the NEXT plain advance diffs
 *    against the hex the party actually stands on.
 *  - `camp` always speaks and restarts the march count (a camped day ends the
 *    every-Nth law); `arrived` always speaks and resets the bag FRESH (the
 *    next trip seeds its own terrain memory); `extreme_weather`/`event_accept`
 *    always speak and leave the bag alone; `route_committed` speaks the route
 *    NAME through the `route` descriptor and leaves the bag alone (the march
 *    continues — only the road changed name).
 *  - Every other travel row (forced_march, event_skip, event_reroll,
 *    camp_encounter, day_exhausted, enter_refused, knowledge_check,
 *    route_refused, challenge_roll, event_provoke) is silence — the plan's
 *    descriptor table is the contract, and the log row still tells the table
 *    the truth. (camp_encounter: the fired night encounter rides the SAME
 *    accept-only narration law as every other event — its adjudication row
 *    speaks, the trigger row does not.)
 */
export function travelNarrationStep(state, entry) {
    if (!entry || typeof entry !== 'object') return { events: [], state };
    const terrain = terrainLeg(entry);
    switch (entry.action) {
        case 'advance':
            return advanceDensityStep(state, terrain);
        case 'advance_with_event': {
            // SILENT on the event itself (the Accept press owns the line) —
            // but the terrain memory moves: the next plain advance diffs
            // against the event hex.
            const next = terrain ? { ...state, lastTerrain: terrain.terrain } : { ...state };
            return { events: [], state: next };
        }
        case 'event_accept':
            return { events: [travelEventDescriptor(entry)], state };
        case 'camp':
            return campStep(state, entry, terrain);
        case 'arrived': {
            const descriptor = { type: 'arrival' };
            if (terrain) descriptor.terrain = terrain.terrain;
            return { events: [descriptor], state: FRESH_TRAVEL_DENSITY };
        }
        case 'extreme_weather': {
            const descriptor = { type: 'weather' };
            const weather = trimmedName(entry.weather);
            if (weather) descriptor.weather = weather;
            return { events: [descriptor], state };
        }
        case 'route_committed':
            return routeCommittedStep(state, entry);
        case 'challenge_opened':
        case 'challenge_resolved':
            return challengeStep(state, entry);
        default:
            return { events: [], state };
    }
}

// ── Template sentences (OS TTS mode + every AI fallback) ───────────────────

// The 0-HP callout is TYPE-SPLIT exactly like hpThresholdClause (ZA
// 2026-11-23): monsters are Defeated, players fall unconscious — never mixed.
function damageSentence(event) {
    const down = event.threshold === 'dead' || event.currentHp === 0 || event.isUnconscious === true;
    if (down) {
        return event.isPlayer ? `${event.targetName} falls unconscious!` : `${event.targetName} is Defeated!`;
    }
    let line = `${event.targetName} takes ${event.amount} damage`;
    if (event.sourceName) line += ` from ${event.sourceName}`;
    if (event.fullyAbsorbed) return `${line} — all absorbed by temp HP.`;
    if (event.tempHpAbsorbed > 0) line += ` — ${event.tempHpAbsorbed} absorbed by temp HP`;
    if (event.threshold === 'bloodied') line += '. Bloodied';
    return `${line}.`;
}

function deathSaveSentence(event) {
    if (event.result === 'stable') return `${event.creatureName} is Stabilized.`;
    if (event.result === 'dead') return `${event.creatureName} has Perished!`;
    if (event.result === 'removed') return `${event.creatureName} is no longer dying.`;
    if (event.isNatural20) return `${event.creatureName} rolls a natural 20 — Stabilized!`;
    if (event.isNatural1) return `${event.creatureName} rolls a natural 1 — double failure!`;
    return event.success
        ? `${event.creatureName} passes the death saving throw.`
        : `${event.creatureName} fails the death saving throw.`;
}

// The travel template family (travel-narration plan) — honest mirrors of the
// travel log rows. The AI lane colors them; the template never invents.
// "prefix: title." when the row carries a title, else the bare "prefix."
function titled(prefix, title) {
    return title ? `${prefix}: ${title}.` : `${prefix}.`;
}

// The challenge line's builder (hoisted — the complexity-ceiling law, the
// damageSentence/deathSaveSentence pattern): the opened seam speaks the title;
// the RESOLVED seam is OUTCOME-DIFFERENTIATED (owner ask 2027-01-02: a forage
// success and a forage failure must NOT speak the same sentence). The leg-less
// neutral stem keeps the historical line for a descriptor that carries no
// outcome (the "You press on." idiom — an honest face for an absent leg,
// never a fabricated one).
function challengeSentence(event) {
    if (event.phase !== 'resolved') {
        return titled('A challenge stands before the party', event.title);
    }
    if (event.outcome === 'success') return 'The challenge is resolved — the party prevails.';
    if (event.outcome === 'partial') return 'The challenge is resolved — a partial success.';
    if (event.outcome === 'fail') return 'The challenge is resolved — the party fails.';
    return 'The challenge is resolved.';
}

function travelTemplateSentence(event) {
    switch (event.type) {
        case 'advance':
            return event.terrain ? `You press on across the ${event.terrain}.` : 'You press on.';
        case 'terrain':
            return event.fromTerrain
                ? `The ${event.fromTerrain} gives way to ${event.terrain}.`
                : `You cross into the ${event.terrain}.`;
        case 'weather':
            return event.weather ? `${event.weather} weather halts the journey.` : 'The weather halts the journey.';
        case 'event':
            // Only the ACCEPTED phase reaches the lane (bug fix 2027-01-02 —
            // the trigger seam is silent; the party has committed by now).
            return titled('The party rises to meet it', event.eventTitle);
        case 'route':
            return `The party takes the ${event.routeName}.`;
        case 'challenge':
            return challengeSentence(event);
        case 'camp':
            return 'You make camp.';
        case 'arrival':
            return 'You reach your destination.';
        default:
            return null;
    }
}

/**
 * The deterministic spoken line for an event descriptor. Phrasing mirrors
 * logService.describe* so the table hears consistent vocabulary. Combat lines
 * stay byte-identical to Phase 1 (no-legacy law); travel types ride
 * travelTemplateSentence (the travel-narration plan's family).
 */
export function buildTemplateSentence(event) {
    switch (event?.type) {
        case 'round':
            return `Round ${event.round}.`;
        case 'turn':
            return `${event.creatureName}'s turn.`;
        case 'damage':
            return damageSentence(event);
        case 'healing':
            return event.temporary
                ? `${event.targetName} gains ${event.amount} temporary HP.`
                : `${event.targetName} recovers ${event.amount} hit points.`;
        case 'spell':
            return event.targetName
                ? `${event.casterName} casts ${event.spellName} on ${event.targetName}.`
                : `${event.casterName} casts ${event.spellName}.`;
        case 'deathSave':
            return deathSaveSentence(event);
        case 'encounter':
            return event.action === 'started' ? 'The encounter begins.' : 'The encounter is over.';
        default:
            return event ? travelTemplateSentence(event) : null;
    }
}

// ── AI-line sanitizer (client half of the two-sided law) ────────────────────

/**
 * Clean a raw AI line into one speakable sentence, or null when unusable
 * (empty, fence-only, emoji-laden, or a ramble past the cap — the template
 * speaks instead). Mirror of sanitizeNarrationLine in
 * server/services/ai/promptBuilder.js — keep both copies in sync; the shared
 * cases are pinned here and in server/services/ai/promptBuilder.test.js.
 */
export function sanitizeAiLine(raw) {
    if (typeof raw !== 'string') return null;
    const text = raw
        .replace(/```[a-zA-Z0-9_-]*\n?/g, ' ')   // code-fence markers (inner prose stays)
        .replace(/[*_`#>]/g, ' ')                 // markdown emphasis/heading/quote markers
        .replace(NARRATION_EMOJI, '')             // emoji belt
        .replace(/\s+/g, ' ')
        .trim()
        // Anchored strips run AFTER the collapse — a fence/markdown replacement
        // leaves leading whitespace that would otherwise defeat the ^ anchors.
        .replace(/^narrator\s*:\s*/i, '')         // preamble label
        .replace(/^["'“”]+|["'“”]+$/g, '')        // wrapping quotes
        .trim();
    if (!text) return null;
    if (text.length > NARRATION_MAX_CHARS) return null; // fail closed to the template, never a truncated ramble
    return text;
}

// ── The serialized narration queue ──────────────────────────────────────────

/**
 * One slot at a time: resolveLine(event) → text, then speakLine(text), then
 * the next slot — spoken order always matches board order, and a slow AI call
 * delays only the lines behind it (never reorders them).
 *  - depth cap: on overflow the OLDEST pending slot is dropped — in a burst,
 *    freshness beats completeness (the board has already moved on).
 *  - cancelAll(): drops pending slots AND voids the in-flight one via a
 *    generation token (no timers — the stale loop exits at its next await
 *    boundary and touches nothing).
 * resolveLine/speakLine are injected so the hook owns speechSynthesis + the
 * AI lane; a throwing resolveLine skips its line (logged), a throwing
 * speakLine moves on (logged) — one bad line never stalls the queue.
 */
export function createNarrationQueue({ resolveLine, speakLine, depthCap = 8 }) {
    let pending = [];
    let running = false;
    let generation = 0;

    async function drain(myGeneration) {
        if (running) return;
        running = true;
        try {
            while (pending.length > 0) {
                if (myGeneration !== generation) return; // cancelled mid-resolve
                const event = pending.shift();
                let text = null;
                try {
                    text = await resolveLine(event);
                } catch (e) {
                    console.error('[narration] line resolution failed — skipped:', e);
                }
                if (myGeneration !== generation) return; // cancelled while speaking the last line
                if (text) {
                    try {
                        await speakLine(text);
                    } catch (e) {
                        console.error('[narration] speech failed — skipped:', e);
                    }
                }
            }
        } finally {
            if (myGeneration === generation) running = false;
        }
    }

    return {
        push(event) {
            pending.push(event);
            while (pending.length > depthCap) pending.shift(); // drop OLDEST
            drain(generation);
        },
        cancelAll() {
            generation += 1;
            pending = [];
            running = false;
        },
    };
}
