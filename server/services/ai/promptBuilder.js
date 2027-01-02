/**
 * Level 5 Phase 3 (L5-004, plan §9.1/§9.2) — prompt builders.
 *
 * One place where every AI role's system prompt lives. The referee prompt
 * encodes the non-negotiable contract: the model PROPOSES engine operations,
 * it never rolls dice, never writes state, and must answer in schema JSON.
 */

import { validateRuling, validateNpcIntent, validateWorldProposal } from './schemas.js';
import { loadTargetEffectKeys } from './targetEffectKeys.js';

// Compact the shared runtime state into a small context block — token budget
// discipline (§16 "persistence of AI context"): capped lists, scalar fields
// only, no character secrets, no full stat blocks.
function compactEconomy(ts) {
    if (!ts) return null;
    return {
        actionsUsed: ts.actionsUsed ?? 0,
        bonusActionsUsed: ts.bonusActionsUsed ?? 0,
        reactionsUsed: ts.reactionsUsed ?? 0,
        movementUsedFeet: ts.movementUsedFeet ?? 0,
    };
}

function compactCreature(c, turnState) {
    return {
        name: c.name,
        type: c.type || null,
        ac: c.ac ?? null,
        hp: c.currentHp ?? c.hp ?? null,
        maxHp: c.maxHp ?? null,
        conditions: Array.isArray(c.conditions) ? c.conditions.slice(0, 8) : [],
        alive: (c.currentHp ?? c.hp ?? 1) > 0 && !c.isDead,
        targetName: c.targetName || null,
        economy: compactEconomy(turnState[c.name]),
    };
}

export function compactContext(state = {}) {
    const cs = state.combatSummary || {};
    const turnState = state.turnState || {};
    const enforcement = state.enforcement;
    return {
        round: cs.round ?? null,
        activeCreature: cs.activeCreatureName ?? state.activeCreatureName ?? null,
        enforcement: enforcement ? { mode: enforcement.mode } : null,
        enforcementFlags: enforcement
            ? Object.entries(enforcement).filter(([k, v]) => k !== 'mode' && v === true).map(([k]) => k)
            : [],
        creatures: (Array.isArray(cs.creatures) ? cs.creatures.slice(0, 30) : []).map((c) => compactCreature(c, turnState)),
    };
}

// The referee may only propose effect keys the engine's registry actually
// accepts — anything else is refused at apply time. The list is PARSED from
// targetEffectDefinitions.js at module load (single source of truth; see
// targetEffectKeys.js), so it can never drift from the registry.
const EFFECT_KEY_LINE = (() => {
    const keys = loadTargetEffectKeys();
    if (!keys.length) return '';
    return `\n\nVALID_EFFECT_KEYS — the ONLY accepted "effect" values for a target_effect proposal (never invent one; anything outside this list is refused by the engine):\n${keys.join(', ')}`;
})();

const REFEREE_SYSTEM = `You are the rules referee for a D&D (5e/2024) campaign running inside a turn-based virtual table. A player has described what their character does; you propose a ruling.

NON-NEGOTIABLE RULES:
1. You NEVER state dice results. When dice are needed, propose a dice EXPRESSION (e.g. "1d20+5", "2d6+3") and the engine rolls it. Advantage/disadvantage is expressed via "mode".
2. You NEVER invent damage numbers without the dice that produce them.
3. Respect the enforcement flags and action economy in the context: a creature whose actions are spent cannot take another Action; movementUsedFeet vs speed bounds movement; turn-lock means only the active creature acts on its turn.
4. If the intent is unclear or needs a human judgment call, propose a needs_human ruling (type "needs_human") — do not guess.
5. Answer with ONE JSON object and nothing else, matching exactly one of:
   {"type":"dice","expression":"1d20+7","mode":"normal","targetName":"...","explanation":"...","confidence":0.9}
   {"type":"automation","actionName":"Attack with Longsword","targetName":"Goblin","explanation":"...","confidence":0.9}
   {"type":"target_effect","effect":"VALID_EFFECT_KEY","targetName":"...","explanation":"...","confidence":0.8}
   {"type":"hp_change","targetName":"...","expression":"2d6+3","amount":-7,"explanation":"...","confidence":0.8}
   {"type":"narrative","text":"...","explanation":"...","confidence":0.9}
Keep "explanation" short (one sentence). "confidence" is 0..1.
For type "hp_change", "expression" is REQUIRED and the "amount" must come from those dice — state the dice that produce the delta, never a bare number (rule 2).
For type "target_effect", the "effect" MUST be one of the VALID_EFFECT_KEYS listed below — conditions like "poisoned" are NOT effect keys.${EFFECT_KEY_LINE}`;

const REFEREE_DICE_STATS_LINE = 'Use these REAL modifiers when composing dice — never claim a modifier is unavailable: '
    + 'ability check = 1d20+mod; a skill listed in skillProficiencies adds +proficiencyBonus (again if also in expertSkills); '
    + 'e.g. Arcana check with int +5, Arcana proficient, PB +3 → "1d20+8".';

/**
 * Sanitize the client-sent actor projection into the compact prompt block.
 * Defensively re-built from whitelisted fields (the body is untrusted input):
 * integer mods clamped to legal D&D range, capped string lists. Returns null
 * when nothing usable is present so the prompt stays byte-identical to the
 * pre-projection era for stats-less asks.
 */
export function compactActorStats(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const int = (v, lo, hi) => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : null;
    };
    const list = (v) => (Array.isArray(v)
        ? v.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim().slice(0, 40)).slice(0, 25)
        : []);
    const abilityMods = {};
    for (const key of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
        const mod = int(raw.abilityMods?.[key], -5, 15);
        if (mod !== null) abilityMods[key] = mod;
    }
    if (!Object.keys(abilityMods).length) return null;
    const stats = {
        name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '',
        abilityMods,
        proficiencyBonus: int(raw.proficiencyBonus, 0, 8),
    };
    const skills = list(raw.skillProficiencies);
    const experts = list(raw.expertSkills);
    if (skills.length) stats.skillProficiencies = skills;
    if (experts.length) stats.expertSkills = experts;
    return stats;
}

function actorStatsBlock(raw) {
    const stats = compactActorStats(raw);
    if (!stats) return null;
    return `ACTOR STATS (the acting character's actual stats):\n${JSON.stringify(stats)}\n${REFEREE_DICE_STATS_LINE}`;
}

/**
 * "Story so far" prompt block (roadmap Step 9 — the campaign log as AI
 * memory). Built by services/ai/storyMemory.js; null (nothing recorded yet)
 * keeps every prompt byte-identical to the pre-memory era. Every AI role
 * (referee, director, world keeper) receives it so narration and rulings
 * carry campaign continuity instead of answering amnesially.
 */
export function storyBlock(story) {
    if (typeof story !== 'string' || !story.trim()) return null;
    return `STORY SO FAR — the campaign's own log memory; be consistent with it, never contradict it:\n${story.trim()}`;
}

/**
 * Build the chat messages for a referee ruling request.
 * @param {{ action: string, characterName: string, state: object, actorStats?: object|null, story?: string|null }} args
 */
export function buildRefereeMessages({ action, characterName, state, actorStats, story }) {
    const user = [
        `CAMPAIGN STATE (compact JSON):\n${JSON.stringify(compactContext(state))}`,
        storyBlock(story),
        characterName ? `ACTING CHARACTER: ${characterName}` : null,
        actorStatsBlock(actorStats),
        `PLAYER'S ACTION (freeform): ${String(action || '').slice(0, 2000)}`,
    ].filter(Boolean).join('\n\n');
    return [
        { role: 'system', content: REFEREE_SYSTEM },
        { role: 'user', content: user },
    ];
}

const DIRECTOR_SYSTEM = `You are the NPC director for a D&D (5e/2024) turn-based combat. It is one monster's turn; choose what it does.

NON-NEGOTIABLE RULES:
1. Pick ONLY from the ALLOWED ACTIONS list you are given — never invent actions, attacks, spells or items the monster does not have.
2. You NEVER state results (no "the attack hits", no damage numbers). You only pick an intent; the engine rolls and resolves.
3. Pick ONLY living targets from the TARGETS list for attacks. Prefer tactically sensible targets per the monster's combat style.
4. Respect the ECONOMY block: if actions are spent, propose move/talk/pass only.
5. Movement must be a whole number of feet within the monster's speed.
6. Answer with ONE JSON object and nothing else, exactly one of:
   {"intent":"attack","actionName":"Scimitar","targetName":"Rakan","explanation":"...","confidence":0.9}
   {"intent":"cast","actionName":"Fire Bolt","targetName":"...","explanation":"...","confidence":0.8}
   {"intent":"utility","actionName":"Hide","targetName":"optional","explanation":"...","confidence":0.7}
   {"intent":"move","feet":30,"direction":"toward the nearest target","explanation":"...","confidence":0.8}
   {"intent":"talk","text":"short barks in Goblin","explanation":"...","confidence":0.6}
   {"intent":"pass","explanation":"...","confidence":0.5}
Keep "explanation" short (one sentence). "confidence" is 0..1.`;

/**
 * Build chat messages for an NPC-turn director request.
 * @param {{ creatureName: string, monster: object, targets: Array, self: object, economy: object, allowedIntents: Array|null, round: number|null, story?: string|null }} args
 */
export function buildDirectorMessages({ creatureName, monster, targets, self, economy, allowedIntents, round, story }) {
    const user = [
        storyBlock(story),
        `MONSTER (its turn): ${creatureName}`,
        `SPEED: ${monster.speedFeet ?? 'unknown'} ft.`,
        `ALLOWED ACTIONS (exact names — pick only from this list):\n${JSON.stringify(monster.actions.map(a => ({ name: a.name, attack_bonus: a.attack_bonus, description: a.description.slice(0, 140) })))}`,
        `TARGETS (living):\n${JSON.stringify(targets)}`,
        `YOUR STATE: ${JSON.stringify(self)}`,
        `ECONOMY: ${JSON.stringify(economy)}`,
        allowedIntents ? `ALLOWED INTENTS RIGHT NOW: ${allowedIntents.join(', ')}` : null,
        `ROUND: ${round ?? '?'}`,
    ].filter(Boolean).join('\n\n');
    return [
        { role: 'system', content: DIRECTOR_SYSTEM },
        { role: 'user', content: user },
    ];
}

/**
 * Extract the first balanced-ish JSON object from a model answer. Tolerates * fenced code blocks and surrounding prose (small local models love a
 * ```json fence) but NEVER repairs field values.
 */
/**
 * Scan for a balanced {...} JSON object, tolerating reasoning-model prose
 * before AND after it. Returns the LAST complete balanced object (small
 * local models, especially reasoning-tuned ones, often think out loud then
 * answer last); falls back to the first if none parse. Never repairs values.
 */
function balancedObjects(text) {
    const found = [];
    let depth = 0, start = -1, inStr = false, esc = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{') { if (depth === 0) start = i; depth++; }
        else if (c === '}') {
            if (depth > 0) {
                depth--;
                if (depth === 0 && start >= 0) found.push(text.slice(start, i + 1));
            }
        }
    }
    return found;
}

export function extractJsonObject(content) {
    if (typeof content !== 'string') return { ok: false, errors: ['empty answer'] };
    let text = content.trim();
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) text = fence[1].trim();
    const candidates = balancedObjects(text);
    if (candidates.length === 0) return { ok: false, errors: ['no JSON object in answer'] };
    // Try last-first: the answer follows the reasoning in thinking models.
    let lastError = 'no JSON object parsed';
    for (let i = candidates.length - 1; i >= 0; i--) {
        try {
            return { ok: true, value: JSON.parse(candidates[i]) };
        } catch (e) {
            lastError = e.message;
        }
    }
    return { ok: false, errors: [`invalid JSON: ${lastError}`] };
}

export function parseRulingAnswer(content) {
    const extracted = extractJsonObject(content);
    if (!extracted.ok) return extracted;
    const result = validateRuling(extracted.value);
    return result.ok ? { ok: true, ruling: extracted.value } : { ok: false, errors: result.errors };
}

/** §9.3 — parse + allowlist-validate an NPC-director intent. */
export function parseIntentAnswer(content, allow) {
    const extracted = extractJsonObject(content);
    if (!extracted.ok) return extracted;
    const result = validateNpcIntent(extracted.value, allow);
    return result.ok ? { ok: true, intent: extracted.value } : { ok: false, errors: result.errors };
}

const WORLD_SYSTEM = `You are the world keeper for a D&D (5e/2024) campaign — continuity, atmosphere, consequences. You GENERATE content; a human referee confirms it and normal system lanes write it.

NON-NEGOTIABLE RULES:
1. Be consistent with the campaign ledger in the context — never contradict quest statuses, faction goals, NPC alignments or established events.
2. Only reference NPCs and settlements that EXIST in the ledger (exact names). Never invent campaign entities, quest IDs, or mechanical results.
3. You NEVER roll dice and never state mechanical outcomes ("the quest is now complete") — you PROPOSE content; the referee decides.
4. Recap = past tense, grounded ONLY in the recent log/notes. Rumor = in-world gossip with a hook. Event = a downtime beat with a hook. Dialogue = in-voice lines for the named NPC (personality/alignment from the ledger).
5. Answer with ONE JSON object and nothing else, matching the requested kind:
   {"kind":"recap","text":"...","confidence":0.9}
   {"kind":"event","text":"...","confidence":0.8}
   {"kind":"rumor","text":"...","settlement":"OptionalKeep","confidence":0.7}
   {"kind":"npc_dialogue","npcName":"ExactNpcName","text":"...","tone":"gruff","confidence":0.8}
   {"kind":"quest_draft","name":"...","description":"...","rewards":"...","confidence":0.7}
Keep "text" ≤ 1200 characters.`;

/**
 * Build chat messages for a world-keeper request.
 * @param {{ kind: string, focus: string|null, world: object, allow: object, story?: string|null }} args
 */
export function buildWorldMessages({ kind, focus, world, allow, story }) {
    const focusLine = focus ? `FOCUS (referee's steer): ${String(focus).slice(0, 400)}` : null;
    const user = [
        `REQUESTED KIND: ${kind}`,
        focusLine,
        storyBlock(story),
        `CAMPAIGN LEDGER (ground every claim in this):\n${JSON.stringify(world)}`,
        `EXISTING NAMES you may reference: NPCs ${JSON.stringify(allow.npcNames)}; settlements ${JSON.stringify(allow.settlementNames)}; factions ${JSON.stringify(allow.factionNames)}; quests ${JSON.stringify(allow.questNames)}`,
        kind === 'quest_draft' ? 'The draft goes to the quest ledger unchanged — make it actionable.' : null,
    ].filter(Boolean).join('\n\n');
    return [
        { role: 'system', content: WORLD_SYSTEM },
        { role: 'user', content: user },
    ];
}

/** §9.4 — parse + validate a world-keeper proposal. */
export function parseWorldAnswer(content, allow) {
    const extracted = extractJsonObject(content);
    if (!extracted.ok) return extracted;
    const result = validateWorldProposal(extracted.value, allow);
    return result.ok ? { ok: true, proposal: extracted.value } : { ok: false, errors: result.errors };
}

// ── Roadmap Step 8 — session recap generator ─────────────────────────────
// The chronicler voice: the log transcript it is handed IS the truth of the
// session; its job is to make that truth enthralling, never to extend it.
// Same JSON-envelope discipline as the other roles (extract + validate, fail
// closed to a retry then a refusal — never a silent spinner or a invented
// session). Text cap mirrors the schemas MAX_TEXT narrative-prose law.
const RECAP_MAX_TEXT = 2000;

const RECAP_SYSTEM = `You are the chronicler of a D&D (5e/2024) campaign. You will receive the campaign log of ONE played session, already compacted. Write the session's story: enthralling, readable aloud at the table, faithful to the log.

NON-NEGOTIABLE RULES:
1. Ground EVERY event, name, place and outcome in the log rows provided. Never invent characters, encounters, or outcomes that are not in them. If a detail is missing, write around it — do not guess.
2. The log rows already hold the mechanical truth (hits, misses, damage, deaths). You NEVER change or invent results; you narrate them.
3. Past tense, vivid prose. Weave story beats and combat into ONE flowing narrative — not a bullet list. Markdown allowed.
4. Keep "text" ≤ ${RECAP_MAX_TEXT} characters.
5. Answer with ONE JSON object and nothing else: {"text":"..."}`;

/**
 * Build chat messages for a session-recap request.
 * @param {{ session: string, transcript: string }} args
 */
export function buildRecapMessages({ session, transcript }) {
    const user = [
        `SESSION: ${String(session || '').slice(0, 120)}`,
        `LOG ROWS OF THIS SESSION (your ONLY source of truth):\n${transcript}`,
    ].join('\n\n');
    return [
        { role: 'system', content: RECAP_SYSTEM },
        { role: 'user', content: user },
    ];
}

/** Parse + validate a recap answer: one JSON object carrying non-empty prose. */
export function parseRecapAnswer(content) {
    const extracted = extractJsonObject(content);
    if (!extracted.ok) return extracted;
    const value = extracted.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ok: false, errors: ['recap must be an object'] };
    }
    const text = typeof value.text === 'string' ? value.text.trim() : '';
    if (!text) return { ok: false, errors: ['recap.text must be a non-empty string'] };
    if (text.length > RECAP_MAX_TEXT) return { ok: false, errors: [`recap.text must be ≤${RECAP_MAX_TEXT} chars`] };
    return { ok: true, text };
}

// ── Spoken narration (combat Phase 1, owner decision 2026-12-07; travel
// extension per the travel-narration plan, 2026-12-09 program) ──
// Ephemeral spoken flavor for the narration lane (initiative tracker + travel
// panel). Unlike the referee/director/world roles this produces NO applied
// proposal and NO audit row — the sentence is spoken once and stored nowhere
// — and it answers in PLAIN TEXT (no JSON envelope): one spoken sentence is
// the most robust shape for the reasoning-model lane (the playbook's
// empty-content warning is worst under extraction protocols), and
// sanitizeNarrationLine is the fail-closed validator — anything unusable
// falls back to the client's template sentence, never a silent or mangled
// line. The sanitizer + the 220-char cap are TYPE-AGNOSTIC (combat and travel
// share them); only the system prompt and the facts block differ per family.
const NARRATION_MAX_CHARS = 220;

const NARRATION_SYSTEM = `You are the narrator of a D&D combat tracker. You receive ONE combat event and speak it aloud at the table.

NON-NEGOTIABLE RULES:
1. Answer with ONE sentence only — present tense, vivid, concise (max ~25 words).
2. Use the EXACT creature and spell names provided. Never invent names, outcomes, or details that are not in the event.
3. Never change the mechanical truth — the numbers given are the result; you narrate them, never reroll or soften them.
4. Plain prose only: no markdown, no quotation marks around the sentence, no emoji, no preamble like "Narrator:".
5. Mention the round number ONLY when the event IS a round start — never weave it into another event's sentence.`;

// The travel voice (plan §2): a road-worn chronicler. Constraints are
// IDENTICAL to the combat system — no dice, no state, no new facts beyond the
// descriptor — only the role framing and the round-clause rule differ (a
// journey has no rounds to announce).
const TRAVEL_NARRATION_SYSTEM = `You are the narrator of a D&D journey — a road-worn chronicler speaking the party's travel aloud at the table. You receive ONE travel event and speak it.

NON-NEGOTIABLE RULES:
1. Answer with ONE sentence only — present tense, vivid, concise (max ~25 words).
2. Use the EXACT terrain, weather, route, and event names provided. Never invent names, places, outcomes, or details that are not in the event.
3. Never change the mechanical truth — a journey halted by weather stays halted; a party that arrived has arrived. You narrate the road, never reroll it.
4. Plain prose only: no markdown, no quotation marks around the sentence, no emoji, no preamble like "Narrator:".
5. Never mention dice, rules, or game mechanics — speak as a chronicler of the road, not a rulebook.`;

// The travel family (the route validator lets exactly these through). Combat
// types default to NARRATION_SYSTEM — the travel set is checked first so a
// future type can never silently ride the combat voice.
const TRAVEL_NARRATION_TYPES = new Set(['advance', 'terrain', 'weather', 'event', 'route', 'challenge', 'camp', 'arrival']);

// Emoji ranges the sanitizer strips as a belt (the prompt already forbids them).
// The variation selector is a standalone alternative — FE0F inside a character
// class trips no-misleading-character-class. Mirrored client-side in
// src/services/ui/narrationService.js.
const NARRATION_EMOJI = /[\u{1F300}-\u{1FAFF}]|[\u{2600}-\u{27BF}]|\u{FE0F}/gu;

function deathSaveResultPhrase(event) {
    if (event.result === 'stable') return 'stabilized — three death save successes';
    if (event.result === 'dead') return 'perished — three death save failures';
    if (event.result === 'removed') return 'the dying condition removed';
    if (event.roll != null) {
        if (event.isNatural20) return `natural 20 on the save (rolled ${event.roll}) — stabilized`;
        if (event.isNatural1) return `natural 1 on the save (rolled ${event.roll}) — double failure`;
        return `${event.success ? 'success' : 'failure'} (rolled ${event.roll})`;
    }
    return event.success ? 'success' : 'failure';
}

function damageFacts(event) {
    const source = event.sourceName ? ` Source: ${event.sourceName}.` : '';
    const hp = event.currentHp != null && event.maxHp != null ? ` The target now has ${event.currentHp} of ${event.maxHp} hit points.` : '';
    // 0-HP vocabulary is TYPE-SPLIT (ZA 2026-11-23, mirrored from
    // logService.hpThresholdClause): monsters are defeated, players fall
    // unconscious — the narrator never mixes the vocabularies.
    const down = event.threshold === 'dead' || event.currentHp === 0 || event.isUnconscious === true;
    let threshold = '';
    if (event.threshold === 'bloodied') {
        threshold = ' The target is bloodied.';
    } else if (down) {
        threshold = event.isPlayer
            ? ' The target has fallen unconscious at 0 hit points.'
            : ' The target is down at 0 hit points — defeated.';
    }
    let absorbed = '';
    if (event.fullyAbsorbed) {
        absorbed = " All of it was absorbed by temporary HP — the target's hit points did not change.";
    } else if (event.tempHpAbsorbed) {
        absorbed = ` ${event.tempHpAbsorbed} of it was absorbed by temporary HP.`;
    }
    return `Event: damage. Target: ${event.targetName}. Amount: ${event.amount} damage.${source}${threshold}${absorbed}${hp}`;
}

function combatNarrationFacts(event) {
    switch (event.type) {
        case 'round':
            return `Event: round start. Round: ${event.round}.`;
        case 'turn':
            // NO round clause (owner listen 2026-12-07) — the round seam owns
            // round announcements; a round in the turn facts made the model
            // say "Round two begins" on EVERY turn of that round.
            return `Event: turn start. Creature whose turn begins: ${event.creatureName}.`;
        case 'damage':
            return damageFacts(event);
        case 'healing':
            return event.temporary
                ? `Event: temporary HP gained. Target: ${event.targetName}. Amount: ${event.amount} temporary hit points.${event.sourceName ? ` Source: ${event.sourceName}.` : ''}`
                : `Event: healing. Target: ${event.targetName}. Amount: ${event.amount} hit points recovered.${event.sourceName ? ` Source: ${event.sourceName}.` : ''}`;
        case 'spell':
            return `Event: spell cast. Caster: ${event.casterName}. Spell: ${event.spellName}.${event.targetName ? ` Target: ${event.targetName}.` : ''}`;
        case 'deathSave':
            return `Event: death saving throw. Creature: ${event.creatureName}. Result: ${deathSaveResultPhrase(event)}.`;
        case 'encounter':
            return `Event: encounter ${event.action}.${event.encounterName ? ` Encounter: ${event.encounterName}.` : ''}`;
        default:
            return null; // the route validator never lets an unknown type through — honest null, never a guess
    }
}

// The travel family's facts (travel-narration plan §2) — the descriptor's
// validated legs and nothing else; the chronicler voice colors them, never
// invents beyond them.
// One " Label: value." clause — empty when the leg is absent.
function namedLeg(label, value) {
    return value ? ` ${label}: ${value}.` : '';
}

function travelNarrationFacts(event) {
    switch (event.type) {
        case 'advance':
            return `Event: travel advance. Terrain: ${event.terrain ?? 'unknown'}.`;
        case 'terrain':
            return `Event: terrain change. New terrain: ${event.terrain}.${event.fromTerrain ? ` Previous terrain: ${event.fromTerrain}.` : ''}`;
        case 'weather':
            return `Event: weather — travel halted.${namedLeg('Weather', event.weather)}`;
        case 'event':
            return `Event: travel event ${event.phase}.${namedLeg('Type', event.eventType)}${namedLeg('Title', event.eventTitle)}${namedLeg('Terrain', event.terrain)}`;
        case 'route':
            return `Event: route committed. Route: ${event.routeName}.`;
        case 'challenge':
            return `Event: journey challenge ${event.phase}.${namedLeg('Title', event.title)}${namedLeg('Outcome', event.outcome)}`;
        case 'camp':
            return `Event: camp.${namedLeg('Terrain', event.terrain)}${namedLeg('Weather', event.weather)}`;
        case 'arrival':
            return `Event: arrival.${namedLeg('Terrain', event.terrain)}`;
        default:
            return null;
    }
}

function narrationFacts(event) {
    return TRAVEL_NARRATION_TYPES.has(event.type) ? travelNarrationFacts(event) : combatNarrationFacts(event);
}

/**
 * Build chat messages for one narration request (combat OR travel family).
 * The event must already be validated + normalized by the route
 * (campaigns-ai-narrate.js). The system prompt is picked by family: travel
 * events get the road-worn chronicler, everything else the combat narrator
 * (Phase 1 bytes).
 * @param {{ event: object }} args
 */
export function buildNarratorMessages({ event }) {
    const facts = narrationFacts(event);
    const system = TRAVEL_NARRATION_TYPES.has(event.type) ? TRAVEL_NARRATION_SYSTEM : NARRATION_SYSTEM;
    return [
        { role: 'system', content: system },
        { role: 'user', content: facts ?? `Event: ${JSON.stringify(event).slice(0, 400)}` },
    ];
}

/**
 * Sanitize a raw model answer into one speakable line, or null when unusable
 * (empty, fence-only, or a ramble past the cap — the client's template
 * sentence speaks instead). Mirrored client-side in
 * src/services/ui/narrationService.js (server cannot import from src/).
 */
export function sanitizeNarrationLine(raw) {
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

/** Parse a narration answer: one clean spoken line or an honest refusal. */
export function parseNarratorAnswer(content) {
    const text = sanitizeNarrationLine(content);
    if (!text) return { ok: false, errors: ['narration line empty or unusable after sanitizing'] };
    return { ok: true, text };
}
