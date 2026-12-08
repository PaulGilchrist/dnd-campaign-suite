/**
 * Combat narration lane (combat-narration Phase 1, owner decision 2026-12-07).
 *
 * POST /api/campaigns/:campaign/ai/narrate { event }
 *   One validated combat event → ONE spoken sentence from the local model,
 *   for the initiative tracker's per-client narration. EPHEMERAL: nothing is
 *   logged, applied, or stored (contrast: referee/director/world propose
 *   actions that ride gated lanes and audit rows). The client falls back to
 *   its deterministic template sentence on ANY failure — the table never
 *   stalls on the model.
 *
 * AUTHORITY EXCEPTION — this route answers EVERY origin, unlike its sibling
 * AI lanes (campaigns-ai.js §12: localhost/the-GM only). Narration is a
 * per-client listening choice: the owner is not always the GM at the table,
 * so any connected client may opt in (owner decision 2026-12-07; precedent:
 * the visitor-writable /spell-overlay shared-table lane, owner 2026-11-08).
 * The HARD gate is aiConfigLive — a campaign with AI off answers 403 to
 * everyone, and the model endpoint stays localhost-validated by the provider
 * contract (isLocalEndpoint), so no client can aim narration at the internet.
 */
import express from 'express';
import { characterChangeData } from '../utils/changeData.js';
import { aiConfigLive, askNarrator } from '../services/ai/index.js';

const router = express.Router();

const NARRATE_NAME_MAX = 120;
const NARRATE_TYPES = ['round', 'turn', 'damage', 'healing', 'spell', 'deathSave', 'encounter'];
const DEATH_SAVE_RESULTS = new Set(['stable', 'dead', 'removed']);

function nameField(v) {
    return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= NARRATE_NAME_MAX ? v.trim() : null;
}

function numberField(v) {
    return Number.isFinite(v) ? v : null;
}

// Per-type validators — one small function each (complexity-ceiling law);
// every one returns the canonical event shape or null. Names over the cap are
// REFUSED (400), never silently truncated — an invented/truncated name in
// spoken narration misidentifies the actor.
function roundEvent(raw) {
    const round = numberField(raw.round);
    return round !== null && round > 0 ? { type: 'round', round } : null;
}

function turnEvent(raw) {
    // NO round leg (owner listen 2026-12-07): the round seam owns round
    // announcements — a turn event carrying the round number made the model
    // weave "Round two begins" into every turn line of that round. A round
    // field on an incoming event is dropped by normalization, never echoed.
    const creatureName = nameField(raw.creatureName);
    return creatureName ? { type: 'turn', creatureName } : null;
}

function damageEvent(raw) {
    const targetName = nameField(raw.targetName);
    const amount = numberField(raw.amount);
    if (!targetName || amount === null || amount < 0) return null;
    const event = { type: 'damage', targetName, amount };
    const sourceName = nameField(raw.sourceName);
    if (sourceName) event.sourceName = sourceName;
    if (raw.threshold === 'bloodied' || raw.threshold === 'dead') event.threshold = raw.threshold;
    const currentHp = numberField(raw.currentHp);
    if (currentHp !== null) event.currentHp = currentHp;
    const maxHp = numberField(raw.maxHp);
    if (maxHp !== null) event.maxHp = maxHp;
    const tempHpAbsorbed = numberField(raw.tempHpAbsorbed);
    if (tempHpAbsorbed !== null && tempHpAbsorbed > 0) event.tempHpAbsorbed = tempHpAbsorbed;
    if (raw.isPlayer === true) event.isPlayer = true;
    if (raw.isUnconscious === true) event.isUnconscious = true;
    if (raw.fullyAbsorbed === true) event.fullyAbsorbed = true;
    return event;
}

function healingEvent(raw) {
    const targetName = nameField(raw.targetName);
    const amount = numberField(raw.amount);
    if (!targetName || amount === null || amount < 0) return null;
    const event = { type: 'healing', targetName, amount };
    const sourceName = nameField(raw.sourceName);
    if (sourceName) event.sourceName = sourceName;
    if (raw.temporary === true) event.temporary = true;
    return event;
}

function spellEvent(raw) {
    const casterName = nameField(raw.casterName);
    const spellName = nameField(raw.spellName);
    if (!casterName || !spellName) return null;
    const event = { type: 'spell', casterName, spellName };
    const targetName = nameField(raw.targetName);
    if (targetName) event.targetName = targetName;
    return event;
}

function deathSaveEvent(raw) {
    const creatureName = nameField(raw.creatureName);
    if (!creatureName) return null;
    const event = { type: 'deathSave', creatureName };
    if (typeof raw.success === 'boolean') event.success = raw.success;
    const roll = numberField(raw.roll);
    if (roll !== null) event.roll = roll;
    if (raw.isNatural20 === true) event.isNatural20 = true;
    if (raw.isNatural1 === true) event.isNatural1 = true;
    if (DEATH_SAVE_RESULTS.has(raw.result)) event.result = raw.result;
    // A death save event must say SOMETHING about the outcome.
    if (event.success === undefined && event.result === undefined && event.roll === undefined) return null;
    return event;
}

function encounterEvent(raw) {
    if (raw.action !== 'started' && raw.action !== 'completed') return null;
    const event = { type: 'encounter', action: raw.action };
    const encounterName = nameField(raw.encounterName);
    if (encounterName) event.encounterName = encounterName;
    return event;
}

/**
 * Validate + normalize the client's event descriptor into the ONE canonical
 * shape (unknown fields dropped — no-legacy law) or null on any violation.
 */
export function validateNarrateEvent(body) {
    const raw = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    if (!raw) return null;
    switch (raw.type) {
        case 'round': return roundEvent(raw);
        case 'turn': return turnEvent(raw);
        case 'damage': return damageEvent(raw);
        case 'healing': return healingEvent(raw);
        case 'spell': return spellEvent(raw);
        case 'deathSave': return deathSaveEvent(raw);
        case 'encounter': return encounterEvent(raw);
        default: return null;
    }
}

router.post('/api/campaigns/:campaign/ai/narrate', async (req, res) => {
    try {
        const { campaign } = req.params;
        const cd = characterChangeData.get(campaign) || {};
        const cfg = cd.aiConfig;
        if (!aiConfigLive(cfg)) {
            return res.status(403).json({ error: 'AI is not enabled for this campaign' });
        }
        const event = validateNarrateEvent(req.body?.event);
        if (!event) {
            return res.status(400).json({
                error: `event must be one of: ${NARRATE_TYPES.join(', ')} — with its required fields (names ≤ ${NARRATE_NAME_MAX} chars)`,
            });
        }
        const result = await askNarrator({ event, aiConfig: cfg });
        res.status(200).json(result);
    } catch (e) {
        console.error('[campaigns-ai:narrate]', e);
        res.status(500).json({ error: 'ai narration request failed' });
    }
});

export default router;
