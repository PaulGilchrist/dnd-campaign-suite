/**
 * Level 5 Phase 3 (L5-004, plan §9) — AI service entry point.
 *
 * The single funnel every AI task flows through: build prompt → call the
 * LOCAL provider (D3) → parse + schema-validate (fail → retry ONCE →
 * `needs_human` fallback) → audit-log the proposal. The AI PROPOSES; the
 * engine applies after referee confirmation (§9.5). This module never writes
 * game state — it returns a validated ruling + logs the proposal.
 *
 * Runs server-side so every client shares one model and no endpoint/key
 * leaks to the browser.
 */
import { chat, probe, isLocalEndpoint } from './providers/localProvider.js';
import { buildRefereeMessages, parseRulingAnswer, buildDirectorMessages, parseIntentAnswer, buildWorldMessages, parseWorldAnswer, buildRecapMessages, parseRecapAnswer, buildNarratorMessages, parseNarratorAnswer } from './promptBuilder.js';
import { needsHumanRuling } from './schemas.js';
import { lookupMonsterActions } from './monsterActions.js';
import { buildStorySoFar } from './storyMemory.js';
import { buildRecapTranscript } from './recapContext.js';
import { narrationTimeoutMs } from '../../../src/services/ai/narrationTimeout.js';

export const AI_MODES = new Set(['off', 'suggest', 'autopilot']);

export function aiConfigLive(aiConfig) {
    return !!(aiConfig && aiConfig.mode && aiConfig.mode !== 'off' && isLocalEndpoint(aiConfig.endpoint));
}

function chatOpts(cfg) {
    return {
        endpoint: cfg.endpoint,
        model: cfg.model,
        temperature: cfg.temperature,
        provider: cfg.provider,
        timeoutMs: cfg.timeoutMs,
    };
}

/**
 * Ask the AI referee to rule on a player's freeform action (§9.2).
 * Returns { ok, ruling, proposals? }:
 *  - ok:true  — validated ruling; mode 'suggest' ⇒ awaiting referee confirm,
 *               'autopilot' ⇒ the CALLER (referee-console automation in P3-c)
 *               routes it through the normal gated lanes. Nothing applied here.
 *  - ok:false — AI off / unreachable / twice-invalid; ruling is the
 *               needs_human fallback so the table never stalls on the model.
 */
export async function askReferee({ campaign, action, characterName, aiConfig, state, log, actorStats }) {
    if (!aiConfigLive(aiConfig)) {
        return { ok: false, code: 'AI_OFF', ruling: null };
    }
    const messages = buildRefereeMessages({ action, characterName, state, actorStats, story: buildStorySoFar(campaign) });

    let lastError = 'no attempt made';
    let attemptsMade = 0; // honest audit: how many model calls the loop actually consumed
    for (let attempt = 1; attempt <= 2; attempt++) { // one retry, then human (§9.1)
        attemptsMade++;
        let content;
        try {
            content = await chat({ ...chatOpts(aiConfig), messages });
        } catch (e) {
            lastError = `${e.code || 'ERROR'}: ${String(e.message || e).slice(0, 160)}`;
            continue;
        }
        const result = parseRulingAnswer(content);
        if (result.ok) {
            await auditLog(log, campaign, characterName, result.ruling, attempt);
            return { ok: true, ruling: result.ruling, mode: aiConfig.mode };
        }
        lastError = `invalid ruling: ${result.errors.join('; ')}`;
    }

    const fallback = needsHumanRuling(lastError);
    await auditLog(log, campaign, characterName, fallback, attemptsMade);
    return { ok: false, code: 'AI_NEEDS_HUMAN', ruling: fallback };
}

/**
 * §9.3 — ask the AI director to decide an NPC's turn. Same funnel as the
 * referee (retry once → needs_human, audit-logged) but EVERY proposal is
 * bounded by the monster's real stat block: action names, living targets and
 * speed are an allowlist enforced by validateNpcIntent, and the turn-lock +
 * action-economy truth in the shared state can REFUSE the request outright
 * (before any model call) — honest refusals, not guesses.
 * Returns { ok, intent, code? }. The intent is a PROPOSAL; execution routes
 * through the existing monster lanes only after referee confirmation.
 */
const aliveOf = (c) => !c.isDead && (c.currentHp ?? c.hp ?? 1) > 0
const livingPlayers = (cs) => (cs.creatures || [])
    .filter(c => c.type === 'player' && aliveOf(c))
    .slice(0, 12)
    .map(c => ({ name: c.name, ac: c.ac ?? null, hp: c.currentHp ?? c.hp ?? null }))

function turnLockRefused(creatureName, cs, enforcement) {
    if (enforcement.mode !== 'on' || !enforcement.turnLock) return false;
    return (cs.activeCreatureName ?? null) !== creatureName;
}

/** Turn/economy/target truth — refusals happen before any model call. */
function directorGate(creatureName, state) {
    const cs = state.combatSummary || {};
    const enforcement = state.enforcement || {};
    if (turnLockRefused(creatureName, cs, enforcement)) {
        return { code: 'NOT_THEIR_TURN' }; // turn-lock truth — no model call, no guessing
    }
    const self = (cs.creatures || []).find(c => c.name === creatureName) || {};
    if (!aliveOf(self)) {
        return { code: 'NPC_DOWN' };
    }
    const economy = (state.turnState || {})[creatureName] || {};
    const actionsSpent = enforcement.mode === 'on' && enforcement.actionEconomy && (economy.actionsUsed ?? 0) >= 1;
    return { self, economy, actionsSpent, targets: livingPlayers(cs), round: cs.round };
}

function directorPrompt(creatureName, monster, gate, story) {
    const allow = {
        actionNames: monster.actions.map(a => a.name),
        targetNames: gate.targets.map(t => t.name),
        speedFeet: monster.speedFeet,
        allowedIntents: gate.actionsSpent ? ['move', 'talk', 'pass'] : null,
    };
    const messages = buildDirectorMessages({
        creatureName,
        monster,
        targets: gate.targets,
        self: { hp: gate.self.currentHp ?? gate.self.hp ?? null, conditions: Array.isArray(gate.self.conditions) ? gate.self.conditions.slice(0, 8) : [] },
        economy: { actionsUsed: gate.economy.actionsUsed ?? 0, bonusActionsUsed: gate.economy.bonusActionsUsed ?? 0, movementUsedFeet: gate.economy.movementUsedFeet ?? 0, actionsSpent: gate.actionsSpent },
        allowedIntents: allow.allowedIntents,
        round: gate.round ?? null,
        story,
    });
    return { allow, messages };
}

export async function askNpcDirector({ campaign, creatureName, aiConfig, state = {}, log }) {
    if (!aiConfigLive(aiConfig)) return { ok: false, code: 'AI_OFF' };

    const monster = lookupMonsterActions(creatureName);
    if (!monster || monster.actions.length === 0) {
        return await directorFail(log, campaign, creatureName, `no stat-block actions on file for '${creatureName}' — the GM directs this one`, 0); // pre-loop refusal — zero model calls
    }
    const gate = directorGate(creatureName, state);
    if (gate.code) return { ok: false, code: gate.code };
    if (gate.targets.length === 0 && !gate.actionsSpent) {
        return await directorFail(log, campaign, creatureName, 'no living targets in combat — the GM decides what this monster does', 0); // pre-loop refusal — zero model calls
    }
    const { allow, messages } = directorPrompt(creatureName, monster, gate, buildStorySoFar(campaign));

    let lastError = 'no attempt made';
    let attemptsMade = 0; // honest audit: how many model calls the loop actually consumed
    for (let attempt = 1; attempt <= 2; attempt++) { // one retry, then human (§9.1)
        attemptsMade++;
        let content;
        try {
            content = await chat({ ...chatOpts(aiConfig), messages });
        } catch (e) {
            lastError = `${e.code || 'ERROR'}: ${String(e.message || e).slice(0, 160)}`;
            continue;
        }
        const result = parseIntentAnswer(content, allow);
        if (result.ok) {
            const intent = { ...result.intent, creatureName };
            await directorAudit(log, campaign, intent, attempt);
            return { ok: true, intent, mode: aiConfig.mode };
        }
        lastError = `invalid intent: ${result.errors.join('; ')}`;
    }
    return await directorFail(log, campaign, creatureName, lastError, attemptsMade);
}

async function directorFail(log, campaign, creatureName, reason, attempts) {
    const intent = { intent: 'needs_human', creatureName, text: `AI director: ${String(reason).slice(0, 200)}` };
    await directorAudit(log, campaign, intent, attempts);
    return { ok: false, code: 'AI_NEEDS_HUMAN', intent };
}

/**
 * §9.4 — ask the AI world keeper for campaign-consistent content (recap,
 * rumor, downtime event, NPC dialogue, quest draft). Same fail-closed funnel
 * as the referee/director: retry once → needs_human, audit `ai_world`.
 * The proposal GENERATES payloads only — confirmed content rides the normal
 * lanes (log / quests CRUD), the model never writes (§9.5).
 */
export async function askWorldKeeper({ campaign, kind, focus, world, allow, aiConfig, log }) {
    if (!aiConfigLive(aiConfig)) return { ok: false, code: 'AI_OFF' };
    const messages = buildWorldMessages({ kind, focus, world, allow, story: buildStorySoFar(campaign) });

    let lastError = 'no attempt made';
    let attemptsMade = 0; // honest audit: how many model calls the loop actually consumed
    for (let attempt = 1; attempt <= 2; attempt++) { // one retry, then human (§9.1)
        attemptsMade++;
        let content;
        try {
            content = await chat({ ...chatOpts(aiConfig), messages });
        } catch (e) {
            lastError = `${e.code || 'ERROR'}: ${String(e.message || e).slice(0, 160)}`;
            continue;
        }
        const result = parseWorldAnswer(content, allow);
        if (result.ok) {
            await worldAudit(log, campaign, result.proposal, attempt);
            return { ok: true, proposal: result.proposal, mode: aiConfig.mode };
        }
        lastError = `invalid proposal: ${result.errors.join('; ')}`;
    }
    const proposal = { kind: 'needs_human', text: `AI world keeper unavailable — the GM supplies this. (${String(lastError).slice(0, 160)})` };
    await worldAudit(log, campaign, proposal, attemptsMade);
    return { ok: false, code: 'AI_NEEDS_HUMAN', proposal };
}

/**
 * Roadmap Step 8 — write the story of one played session. Same funnel shape
 * as the other roles (retry once, fail closed) but the OUTPUT is a finished
 * artifact, not a proposal: the CALLER posts it as a `session_recap` row.
 * Refusals carry plain-English copy for the Sessions planner button.
 * Returns { ok, text?, code?, error? }.
 */
export async function askSessionRecap({ campaign, session, aiConfig }) {
    if (!aiConfigLive(aiConfig)) return { ok: false, code: 'AI_OFF' };

    const { totalRows, included, transcript } = buildRecapTranscript(campaign, session);
    if (totalRows === 0) {
        return {
            ok: false,
            code: 'RECAP_NO_ROWS',
            error: `The campaign log holds no rows for session “${session}” — set it as the active session while you play, or check its name`,
        };
    }
    if (included === 0) {
        return {
            ok: false,
            code: 'RECAP_EMPTY_TRANSCRIPT',
            error: `Session “${session}” has ${totalRows} log rows but none carry readable text to recap`,
        };
    }

    const messages = buildRecapMessages({ session, transcript });
    let lastError = 'no attempt made';
    for (let attempt = 1; attempt <= 2; attempt++) { // one retry, then honest refusal (§9.1)
        let content;
        try {
            content = await chat({ ...chatOpts(aiConfig), messages });
        } catch (e) {
            lastError = `${e.code || 'ERROR'}: ${String(e.message || e).slice(0, 160)}`;
            continue;
        }
        const result = parseRecapAnswer(content);
        if (result.ok) return { ok: true, text: result.text };
        lastError = `invalid recap: ${result.errors.join('; ')}`;
    }
    return {
        ok: false,
        code: 'AI_NEEDS_HUMAN',
        error: `The recap model never answered with a usable story (${lastError}) — nothing was posted`,
    };
}

/**
 * Combat narration (combat-narration Phase 1, owner decision 2026-12-07) —
 * one spoken sentence for one combat event. Deliberately leaner than the
 * referee/director/world funnels:
 *  - NO audit row — narration is ephemeral (spoken once, stored nowhere);
 *    the other roles log because their proposals ride applied lanes.
 *  - NO retry — the client aborts on the SHARED narration budget (derived
 *    from this same campaign aiConfig — src/services/ai/narrationTimeout.js)
 *    and speaks its template sentence, so a second server-side attempt would
 *    only orphan generation.
 *  - Bounded server timeout (the client's abort is the primary bound; this
 *    prevents a hung model outliving the moment it was asked for).
 * Returns { ok, text? } or { ok:false, code: 'AI_OFF'|'AI_ERROR'|'AI_EMPTY', error? }.
 */
export async function askNarrator({ event, aiConfig }) {
    if (!aiConfigLive(aiConfig)) return { ok: false, code: 'AI_OFF' };
    const messages = buildNarratorMessages({ event });
    // One canonical budget shared with the client's fetch abort (run BU
    // 2026-12-08: the old split — server min(cfg, 20 s) vs the client's blind
    // 4 s — made a cold-but-healthy model abort client-side).
    const cfgTimeout = narrationTimeoutMs(aiConfig);
    let content;
    try {
        // jsonMode:false — narration is plain prose, never a JSON envelope
        // (matters on the ollama dialect, which would force format:'json').
        content = await chat({ ...chatOpts(aiConfig), jsonMode: false, timeoutMs: cfgTimeout, messages });
    } catch (e) {
        return { ok: false, code: 'AI_ERROR', error: `${e.code || 'ERROR'}: ${String(e.message || e).slice(0, 160)}` };
    }
    const result = parseNarratorAnswer(content);
    if (result.ok) return { ok: true, text: result.text };
    return { ok: false, code: 'AI_EMPTY', error: result.errors.join('; ') };
}

async function worldAudit(log, campaign, proposal, attempts) {
    if (typeof log !== 'function') return;
    try {
        await log(campaign, {
            type: 'ai_world',
            characterName: 'AI world keeper',
            proposal,
            attempts,
            description: `AI world keeper proposed ${proposal.kind}: ${String(proposal.text || proposal.name || '').slice(0, 220)}`,
        });
    } catch (e) {
        console.error('[aiService:world-audit]', e);
    }
}

async function directorAudit(log, campaign, intent, attempts) {    if (typeof log !== 'function') return;
    try {
        await log(campaign, {
            type: 'ai_director',
            characterName: intent.creatureName,
            intent,
            attempts,
            description: `AI director proposed ${intent.intent}${intent.actionName ? `: ${intent.actionName}` : ''}${intent.targetName ? ` → ${intent.targetName}` : ''}${intent.intent === 'move' ? ` (${intent.feet} ft.)` : ''}${intent.explanation ? ` — ${intent.explanation}` : ''}`.slice(0, 300),
        });
    } catch (e) {
        console.error('[aiService:director-audit]', e);
    }
}

async function auditLog(log, campaign, characterName, ruling, attempts) {    if (typeof log !== 'function') return;
    try {
        await log(campaign, {
            type: 'ai_ruling',
            characterName: characterName || null,
            ruling,
            attempts,
            description: `AI referee proposed ${ruling.type}: ${String(ruling.text || ruling.expression || ruling.actionName || ruling.effect || '').slice(0, 160)}${ruling.explanation ? ` — ${ruling.explanation}` : ''}`.slice(0, 300),
        });
    } catch (e) {
        console.error('[aiService:audit-log]', e);
    }
}

export { probe, isLocalEndpoint };
