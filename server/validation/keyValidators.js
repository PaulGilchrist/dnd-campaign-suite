/**
 * Level 5 (L5-001) — per-key validators for the generic change-data write
 * chokepoint (POST /api/campaigns/:campaign/:key).
 *
 * Today this route accepts ANY key/value blindly. L5 flips decision D2: keys
 * that carry enforcement state are validated server-side so the shared truth
 * cannot be silently forged by a buggy (or casual) client, and the Phase 3 AI
 * audit log becomes trustworthy.
 *
 * Contract: no validator registered ⇒ the write passes through EXACTLY as today
 * (the L1–4 guarantee — every existing suite exercises those keys). A validator
 * may additionally return a canonicalized `value` on success; the route persists
 * that instead of the raw payload (enforcement never stores key-subset shapes).
 */

const MODES = new Set(['off', 'on']);
const AI_MODES = ['off', 'suggest', 'autopilot']; // mirrors server/services/ai aiConfig modes

// D3 privacy contract — single implementation lives with the provider that
// would obey it; the validator enforces the same rule, not a copy of it.
import { isLocalEndpoint, PROVIDERS } from '../services/ai/providers/localProvider.js';

// Shared overlay model — the client board, the /spell-overlay transport guard
// and this wildcard guard all screen rows through the SAME validator so a doc
// that renders somewhere is a doc the server admits everywhere.
import { isValidOverlay } from '../../src/models/SpellOverlay.js';

// Token cosmetics palette (learnability Item 5) — the server polices stored
// rows against the CLIENT's one palette list (same server-imports-src-config
// precedent as maps.js reading outdoorConfig.js): one vocabulary, no drift.
import { TOKEN_PALETTE, isTokenRingId } from '../../src/config/tokenCosmetics.js';

// Mirrors client ENFORCEMENT_DEFAULTS (src/services/combat/canTakeAction.js).
// Keeping the list explicit here is the point: the server defines the contract.
const ENFORCEMENT_FLAGS = new Set([
    'mode', 'turnLock', 'actionEconomy', 'movementBudget',
    'lineOfSight', 'zones', 'opportunityAttacks', 'serverDice',
    // L5-003 §8.1: teleport automations write real token positions.
    'tokenMoving',
    // L5 Phase 4 §10.2: accepted travel combat events auto-start initiative.
    'autoEncounters',
    // L5 Phase 4 §10.3: combat close auto-awards loot + XP.
    'autoRewards',
]);

// Client turnState economy charges one slot per use; the generous caps here are
// sanity bounds (multi-attack/surge/multi-activity futures), not the rules —
// budget arithmetic stays client-side (turnState.js), fabrication stops here.
const SANITY_CAPS = {
    actionsUsed: 2,        // 1 + Action Surge-style double action
    bonusActionsUsed: 2,   // rare multi-bonus builds/monsters
    // §18 D1: features may RAISE a creature's reactionCap (client floors it
    // to 1..3) — reactionsUsed is legitimate up to that bound, not just 1.
    reactionsUsed: 3,
};

function isPlainObject(v) {
    return v && typeof v === 'object' && !Array.isArray(v);
}

function nonNegNumber(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

// Canonical state = the full ENFORCEMENT_FLAGS set with absent keys defaulted
// (mode 'off', sub-flags false). This is the ONE canonicalizer: the authority
// comparison below reads state through it, and validateEnforcement returns its
// output so the route persists the full canonical blob — a valid key-subset
// write can never clobber the stored shape (backlog 2026-10-25 subset-clobber).
// MASTER-SWITCH LAW (owner ruling 2026-12-06): mode is decided FIRST, and with
// mode 'off' EVERY sub-flag canonicalizes to false — a write of
// {mode:'off', autoEncounters:true, …} is accepted but STORED fully-off, so
// disk truth always matches the master switch and consumers may gate on a
// sub-flag alone without re-reading mode. mode:'on' persists sub-flags exactly
// as written (absent ⇒ false).
function canonicalizeEnforcement(blob) {
    const mode = isPlainObject(blob) && blob.mode === 'on' ? 'on' : 'off';
    return Object.fromEntries([...ENFORCEMENT_FLAGS].map(flag => [
        flag,
        flag === 'mode'
            ? mode
            : mode === 'on' && !!(isPlainObject(blob) && blob[flag]),
    ]));
}

function validateEnforcement(value) {
    if (!isPlainObject(value)) return { ok: false, reason: 'enforcement must be an object' };
    if (!MODES.has(value.mode)) return { ok: false, reason: `enforcement.mode must be 'off' or 'on'` };
    for (const [flag, flagValue] of Object.entries(value)) {
        if (!ENFORCEMENT_FLAGS.has(flag)) return { ok: false, reason: `unknown enforcement flag: ${flag}` };
        if (flag !== 'mode' && typeof flagValue !== 'boolean') return { ok: false, reason: `enforcement.${flag} must be boolean` };
    }
    return { ok: true, value: canonicalizeEnforcement(value) };
}

const TURN_STATE_NUMBER_FIELDS = ['actionsUsed', 'bonusActionsUsed', 'reactionsUsed', 'movementUsedFeet'];

function validateTurnStateEntry(creatureName, entry) {
    for (const field of TURN_STATE_NUMBER_FIELDS) {
        if (!nonNegNumber(entry[field])) {
            return { ok: false, reason: `turnState.${creatureName}.${field} must be a non-negative number` };
        }
        const cap = SANITY_CAPS[field];
        if (cap !== undefined && entry[field] > cap) {
            return { ok: false, reason: `turnState.${creatureName}.${field} exceeds sanity cap ${cap}` };
        }
    }
    if (entry.movementUsedFeet > 1000) {
        return { ok: false, reason: `turnState.${creatureName}.movementUsedFeet exceeds sanity cap 1000` };
    }
    if (typeof entry.hasMoved !== 'boolean' || typeof entry.turnActive !== 'boolean') {
        return { ok: false, reason: `turnState.${creatureName}.hasMoved/turnActive must be boolean` };
    }
    return validateTurnStateOptionalProps(creatureName, entry);
}

// Optional §18 props — absent is fine, present must be well-formed.
function validateTurnStateOptionalProps(creatureName, entry) {
    // §18 D1: feature-granted reaction caps — 1..3 integers only.
    if (entry.reactionCap !== undefined && (!Number.isInteger(entry.reactionCap) || entry.reactionCap < 1 || entry.reactionCap > 3)) {
        return { ok: false, reason: `turnState.${creatureName}.reactionCap must be an integer 1..3` };
    }
    // §18 D2: companion ownership links — a non-empty string naming the owner.
    if (entry.companionOf !== undefined && entry.companionOf !== null && (typeof entry.companionOf !== 'string' || entry.companionOf.trim() === '')) {
        return { ok: false, reason: `turnState.${creatureName}.companionOf must be null or a non-empty string` };
    }
    return { ok: true };
}

function validateTurnState(value) {
    if (!isPlainObject(value)) return { ok: false, reason: 'turnState must be an object keyed by creature name' };
    for (const [creatureName, entry] of Object.entries(value)) {
        if (!isPlainObject(entry)) return { ok: false, reason: `turnState.${creatureName} must be an object` };
        const result = validateTurnStateEntry(creatureName, entry);
        if (!result.ok) return result;
    }
    return { ok: true };
}

/**
 * L5 §7.5 validateTurnTimer REMOVED (no-timers plan T1): the turnTimer key
 * no longer exists — real-time countdowns are banned (AGENTS.md "No Game
 * Timers"); initiative advances only on player/GM action.
 */

/**
 * Authority check for enforcement-scoped writes (D2): while enforcement is
 * engaged these may only come from localhost — the GM machine. There is no
 * assignable referee (removed 2026-10-13: the app runs on the GM's computer,
 * so localhost IS the referee; delegation via client ids was never wired to
 * a pairing mechanism). `engaged` may be overridden by the caller (e.g.
 * aiConfig engages on its own mode; the enforcement lane is always engaged —
 * see the keyValidators entry below).
 */
function validateAuthority(key, ctx, engaged) {
    const { req, current } = ctx;
    const enforcement = (current || {}).enforcement;
    const live = engaged !== undefined ? engaged
        : isPlainObject(enforcement) && enforcement.mode === 'on';
    if (!live) return { ok: true };
    if (isLocalhostReq(req)) return { ok: true };
    // The enforcement lane is GM-owned in EVERY mode (caller passes blob-changed
    // ⇒ engaged), so the literal engaged-mode suffix would be a lie on a
    // mode:'off'/'absent' enforcement refusal. Other always-engaged keys
    // (activeCreatureName, __map__) keep their byte-identical legacy copy.
    const enforcementEngaged = isPlainObject(enforcement) && enforcement.mode === 'on';
    const suffix = (key === 'enforcement' && !enforcementEngaged)
        ? ' — enforcement is GM-owned in every mode'
        : ' while it is engaged';
    return {
        ok: false,
        reason: `only localhost (the GM) may change ${key}${suffix}`,
    };
}

function isLocalhostReq(req) {
    return req.hostname === 'localhost' || req.hostname === '127.0.0.1';
}

// Canonical state = the full ENFORCEMENT_FLAGS set (absent keys read as their
// defaults: mode 'off', sub-flags false; mode 'off' can never carry a true
// sub-flag — the master-switch law above canonicalizes them away), so the
// comparison reports *state* changes, not key ordering or partial-shape noise:
// a byte-identical re-post is a no-op and stays open to every origin; ANY real
// change — the master toggle, or a sub-flag while mode stays 'on' — is an act
// of authority. Stale sub-flags riding a mode:'off' write canonicalize to the
// unchanged all-false state, so they are a no-op, not a staging lane.
function enforcementBlobChanged(value, current) {
    return JSON.stringify(canonicalizeEnforcement(value)) !== JSON.stringify(canonicalizeEnforcement(current));
}

// Strict-keys whitelist (backlog 2026-10-31 AR): the FULL known surface of the
// aiConfig blob — every key the client config row writes (AiConfigRow.jsx
// buildConfigPayload) or any server AI service reads back off the stored blob
// (designer.js/index.js/localProvider.js: timeoutMs). The API key deliberately
// is NOT here — it lives server-side via /api/ai/key, never in aiConfig.
// Unknown top-level keys are refused so the config surface stays honest and
// self-documenting as fields grow; nested keys inside known object fields are
// not scanned (no known field is an object today).
const AI_CONFIG_KEYS = new Set([
    'mode', 'endpoint', 'model', 'provider', 'temperature', 'jsonSchema', 'timeoutMs',
]);

/**
 * L5 Phase 3 (plan §5.3/§9.1, D3): aiConfig governs the local model. The
 * LOCALHOST-ENDPOINT guard is the privacy contract — campaign/world context
 * must never be POSTed to a remote URL by configuration drift. mode
 * non-'off' engages referee authority for changes (§12).
 */
function validateAiConfig(value) {
    if (value === null) return { ok: true }; // unset ⇒ AI off (today's behavior)
    if (!isPlainObject(value)) return { ok: false, reason: 'aiConfig must be null or an object' };
    const unknown = Object.keys(value).filter(key => !AI_CONFIG_KEYS.has(key));
    if (unknown.length) {
        return { ok: false, reason: `aiConfig has unknown key(s): ${unknown.join(', ')} — known keys are: ${[...AI_CONFIG_KEYS].join(', ')}` };
    }
    if (!AI_MODES.includes(value.mode)) return { ok: false, reason: "aiConfig.mode must be 'off'|'suggest'|'autopilot'" };
    if (value.mode !== 'off') {
        // Single source of truth for the local-endpoint contract (D3).
        if (!isLocalEndpoint(value.endpoint)) return { ok: false, reason: 'aiConfig.endpoint must be a LOCAL http(s) URL — campaign data never leaves this machine' };
        if (typeof value.model !== 'string' || value.model.trim() === '') return { ok: false, reason: 'aiConfig.model is required when AI is on' };
    }
    if (value.temperature !== undefined && !isTemperature(value.temperature)) return { ok: false, reason: 'aiConfig.temperature must be a number 0..2' };
    if (value.provider !== undefined && !PROVIDERS[value.provider]) return { ok: false, reason: `aiConfig.provider must be one of: ${Object.keys(PROVIDERS).join(', ')}` };
    // Constrained-decoding override (campaign-authoring residual item 3):
    // true forces response_format json_schema, false never sends it, absent
    // lets the provider probe. Only meaningful as an explicit boolean.
    if (value.jsonSchema !== undefined && typeof value.jsonSchema !== 'boolean') return { ok: false, reason: 'aiConfig.jsonSchema must be a boolean' };
    return { ok: true };
}

function isTemperature(t) {
    return typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= 2;
}

function validateLegendaryUsesProp(uses) {
    if (uses === undefined || uses === null) return { ok: true };
    if (!isPlainObject(uses)) return { ok: false, reason: 'monsterLegendaryUses must be {max, used} or null' };
    if (!Number.isInteger(uses.max) || uses.max < 1) return { ok: false, reason: 'monsterLegendaryUses.max must be a positive integer' };
    if (!Number.isInteger(uses.used) || uses.used < 0) return { ok: false, reason: 'monsterLegendaryUses.used must be a non-negative integer' };
    if (uses.used > uses.max) return { ok: false, reason: `monsterLegendaryUses.used ${uses.used} exceeds max ${uses.max}` };
    return { ok: true };
}

function validateLegendaryLatchProp(latch) {
    if (latch === undefined || latch === null) return { ok: true };
    if (!isPlainObject(latch)) return { ok: false, reason: '_legendaryUses_usedRound must be {round, activeCreature} or null' };
    if (!nonNegNumber(latch.round)) return { ok: false, reason: '_legendaryUses_usedRound.round must be a non-negative number' };
    return { ok: true };
}

function validateLegendaryCooldownsProp(cooldowns) {
    if (cooldowns === undefined || cooldowns === null) return { ok: true };
    if (!isPlainObject(cooldowns)) return { ok: false, reason: 'monsterLegendaryActionCooldowns must be an object keyed by action slug or null' };
    for (const [slug, entry] of Object.entries(cooldowns)) {
        if (!isPlainObject(entry) || !nonNegNumber(entry.round)) {
            return { ok: false, reason: `monsterLegendaryActionCooldowns.${slug} must be {round, usedBefore}` };
        }
    }
    return { ok: true };
}

function validateRechargeMapProp(recharge) {
    if (recharge === undefined || recharge === null) return { ok: true };
    if (!isPlainObject(recharge)) return { ok: false, reason: 'monsterRecharge must be an object keyed by action or null' };
    for (const [actionKey, entry] of Object.entries(recharge)) {
        if (!isPlainObject(entry)) return { ok: false, reason: `monsterRecharge.${actionKey} must be {recharged, threshold}` };
        if (typeof entry.recharged !== 'boolean') return { ok: false, reason: `monsterRecharge.${actionKey}.recharged must be boolean` };
        const t = entry.threshold;
        if (!(Number.isInteger(t) && t >= 1 && t <= 6)) {
            return { ok: false, reason: `monsterRecharge.${actionKey}.threshold must be an integer 1..6 (d6), got ${JSON.stringify(t)}` };
        }
    }
    return { ok: true };
}

function validateSessionState(value) {
    if (value === null) return { ok: true }; // unset ⇒ exploration default (today's behavior)
    if (!isPlainObject(value)) return { ok: false, reason: 'sessionState must be null or { phase, changedBy, changedAt, name }' };
    const phases = ['exploration', 'encounter', 'travel', 'roleplay'];
    if (!phases.includes(value.phase)) return { ok: false, reason: `sessionState.phase must be one of: ${phases.join(', ')}` };
    if (value.changedBy !== undefined && typeof value.changedBy !== 'string') return { ok: false, reason: 'sessionState.changedBy must be a string' };
    if (value.changedAt !== undefined && !Number.isFinite(Number(value.changedAt))) return { ok: false, reason: 'sessionState.changedAt must be a number' };
    // `name` is the active session (owner vision 2026-11-21 — the campaign log
    // stamps every row with it; log.js addEntry reads it server-side).
    if (value.name !== undefined && value.name !== null && typeof value.name !== 'string') return { ok: false, reason: 'sessionState.name must be a string or null' };
    return { ok: true };
}

// '__map__' is the active-map pointer every range gate consults. The server owns
// it (the activate route stamps it, campaigns routes clear it with the map); the
// client-side stamp in MapContextSync is a GM-tab heal-after-admin-wipe — every
// read-only tab force-posting it is the auto-write lane family of
// bug-player-clients-clobber-fog-reset. Always engaged: there is no state of the
// campaign in which a non-GM client legitimately moves the pointer.
function validateMapContext(value) {
    if (value === null) return { ok: true }; // honest clear (no active map)
    if (!isPlainObject(value)) return { ok: false, reason: '__map__ must be null or { activeMapName }' };
    if (value.activeMapName !== undefined && value.activeMapName !== null && typeof value.activeMapName !== 'string') {
        return { ok: false, reason: '__map__.activeMapName must be a string or null' };
    }
    return { ok: true };
}

/**
 * Reserved `spell-overlay` change-data key (backlog 2026-11-02 BE): the
 * generic wildcard used to store ANY junk under it ({campaign, overlays:
 * [x/y/radius rows]}, scalars, …), leaving the key in a shape no board could
 * ever render. The live writes ride the /spell-overlay transport (a separate
 * spellOverlayData store); the wildcard lane is legacy/operational, so it may
 * only carry what an overlay board could actually hold: null / [] (clear), an
 * array of rows passing the shared isValidOverlay, or the legacy dual-write
 * wrapper { campaign, overlays: […] } whose rows pass. Accepted payloads
 * persist byte-as-sent (no canonicalization) so every established writer's
 * exact shape keeps round-tripping.
 */
function describeJsonValue(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'an array';
    if (typeof value === 'object') return `an object with keys: ${Object.keys(value).join(', ') || 'none'}`;
    return `${typeof value} ${JSON.stringify(value)}`;
}

function overlayRowsProblem(rows) {
    const badRow = rows.findIndex((row) => !isValidOverlay(row));
    if (badRow === -1) return null;
    return 'every overlay needs an id, a known shape, finite startGridX/startGridY numbers, a positive size for its shape (e.g. radiusFt for a sphere), a color string and a mapName — '
        + `row ${badRow} does not match (${describeJsonValue(rows[badRow])})`;
}

function validateSpellOverlayKey(value) {
    if (value === null) return { ok: true }; // honest clear (key unset)
    const rows = Array.isArray(value)
        ? value
        : (isPlainObject(value) && Array.isArray(value.overlays) ? value.overlays : null);
    if (rows === null) {
        return {
            ok: false,
            reason: 'Overlay save rejected: the spell-overlay key is reserved for board geometry — '
                + `expected an array of overlay objects (or [] / null to clear), got ${describeJsonValue(value)}.`,
        };
    }
    const problem = overlayRowsProblem(rows);
    if (problem) return { ok: false, reason: `Overlay save rejected: ${problem}` };
    return { ok: true };
}

/**
 * Runtime `activeConditions` bucket (improvement 2026-11-10, GB incident): rows
 * must be BARE condition-key strings — a stray object/number entry used to
 * crash `key.charAt` in initiative/displayCreatureUtils.js and freeze the
 * ENTIRE Initiative view to zero cards in every tab. The client now renders a
 * sanitized label (defensive `String()`), and this guard stops malformed rows
 * from ever entering the shared store: null/absent is an honest clear;
 * otherwise the value must be an array whose every entry is a string.
 * Well-formed string-array writes persist byte-as-sent (no canonicalization).
 */
function validateActiveConditionsArray(value, label) {
    if (value === null || value === undefined) return { ok: true }; // honest clear
    if (!Array.isArray(value)) {
        return {
            ok: false,
            reason: `${label} must be an array of condition-key strings like ["poisoned","prone"] `
                + `(or null to clear) — got ${describeJsonValue(value)}.`,
        };
    }
    const badIndex = value.findIndex(entry => typeof entry !== 'string');
    if (badIndex !== -1) {
        return {
            ok: false,
            reason: `${label} must contain only condition-key strings like "poisoned" — `
                + `entry ${badIndex} is ${describeJsonValue(value[badIndex])}, not a string.`,
        };
    }
    return { ok: true };
}

/**
 * Token cosmetics row (learnability backlog Item 5) — scanned when present on
 * a creature-store bucket write (the character runtime bucket is where the
 * row canonically lives; see src/config/tokenCosmetics.js for the lane trace).
 * Shape validity only, never authority: honest players ride this lane from
 * ANY origin by design (players write their own character keys), so the
 * refusal copy names the offending value, mirroring the activeConditions and
 * music-row idiom. Absent/null is the honest unset (the canonical default
 * look); a present row must be a plain object carrying only the known
 * fields: ringColor null or a palette id, hideLabel null or boolean.
 */
const TOKEN_COSMETICS_KEYS = new Set(['ringColor', 'hideLabel']);

function validateTokenCosmeticsProp(cosmetics) {
    if (cosmetics === undefined || cosmetics === null) return { ok: true };
    if (!isPlainObject(cosmetics)) {
        return {
            ok: false,
            reason: 'tokenCosmetics must be an object like { ringColor: "ember", hideLabel: true } '
                + `(or null to clear) — got ${describeJsonValue(cosmetics)}.`,
        };
    }
    const unknown = Object.keys(cosmetics).filter(key => !TOKEN_COSMETICS_KEYS.has(key));
    if (unknown.length) {
        return {
            ok: false,
            reason: `tokenCosmetics has unknown key(s): ${unknown.join(', ')} — known keys are: ${[...TOKEN_COSMETICS_KEYS].join(', ')}`,
        };
    }
    const { ringColor, hideLabel } = cosmetics;
    if (ringColor !== undefined && ringColor !== null && !isTokenRingId(ringColor)) {
        return {
            ok: false,
            reason: `tokenCosmetics.ringColor must be null or one of the palette colours: `
                + `${TOKEN_PALETTE.map(p => p.id).join(', ')} — got ${describeJsonValue(ringColor)}.`,
        };
    }
    if (hideLabel !== undefined && hideLabel !== null && typeof hideLabel !== 'boolean') {
        return {
            ok: false,
            reason: `tokenCosmetics.hideLabel must be a boolean or null — got ${describeJsonValue(hideLabel)}.`,
        };
    }
    return { ok: true };
}

/**
 * H1 hardening (§17): monster-side economy shape validation inside creature
 * store writes (POST /:campaign/:storeName posts the full store). The MA
 * engines (monsterLegendaryUses/monsterRecharge) enforce the rules client-side
 * since forever — this cannot forge what the shape cannot express: a client
 * cannot self-heal exhausted legendary uses past max, invent fractional
 * spends, or smuggle a recharge entry that never d6s. Well-formed writes
 * (every honest client today) pass byte-identical; malformed shapes are
 * refused loudly at the chokepoint and the mirrored store keeps prior truth.
 */
function validateMonsterEconomyProps(value) {
    if (!isPlainObject(value)) return { ok: true }; // scalar store ⇒ nothing to scan
    for (const check of [
        [validateLegendaryUsesProp, value.monsterLegendaryUses],
        [validateLegendaryLatchProp, value._legendaryUses_usedRound],
        [validateLegendaryCooldownsProp, value.monsterLegendaryActionCooldowns],
        [validateRechargeMapProp, value.monsterRecharge],
        // Token cosmetics (Item 5): same optional-property doctrine — only
        // scanned when present, so buckets without the key round-trip
        // byte-identically.
        [validateTokenCosmeticsProp, value.tokenCosmetics],
    ]) {
        const result = check[0](check[1]);
        if (!result.ok) return result;
    }
    // activeConditions rides inside the same creature-store writes (improvement
    // 2026-11-10): only scanned when present, so stores without the key round-
    // trip byte-identically.
    if ('activeConditions' in value) {
        return validateActiveConditionsArray(value.activeConditions, 'activeConditions');
    }
    return { ok: true };
}

// Serial validators may refine the payload: a step returning { ok, value }
// hands its canonicalized value to the next step and up to the route (the
// enforcement lane persists the full canonical blob, never the raw subset).
function chain(...validators) {
    return (value, ctx) => {
        let current = value;
        for (const validator of validators) {
            const result = validator(current, ctx);
            if (!result.ok) return result;
            if ('value' in result) current = result.value;
        }
        return { ok: true, value: current };
    };
}

export const keyValidators = {
    // Enforcement engages GM authority on its OWN master mode (§12), mirroring
    // the aiConfig engage-guard below — and engaging counts: a WRITE that turns
    // enforcement on is itself an act of authority. Without this, a disengaged
    // campaign could be silently turn-locked table-wide by any LAN client with a
    // curl (the grief window: the engaged guard then 400s the same client trying
    // to stop it, so only the GM tab can un-ring what a player client rang).
    // 2026-10-25 (owner-approved): the residual LAN lane CLOSED — sub-flag
    // staging that never engages is authority too (see the guard comment below).
    // enforcement's mode enum stays 'off'|'on' (see MODES above).
    enforcement: chain(validateEnforcement, (v, ctx) => validateAuthority('enforcement', ctx,
        // GM-owned in EVERY mode (backlog 2026-10-25): a write that ENGAGES is
        // itself an act of authority (0b6492583), and since that fix the residual
        // was sub-flag staging with mode:'off' — accepted 200 from any origin, so
        // a LAN client could pre-seed flags that the GM's next engage rides into
        // (the panel posts its live draft blob, 161ee52c1 zeroes only on a GM
        // master-off click). Engaged is therefore TRUE whenever the write would
        // ALTER enforcement state; the only open LAN lane is the no-op re-post of
        // byte-identical state (0 change, 200 — guard shape preserved). Under the
        // master-switch law (2026-12-06) a mode:'off' write carrying stale true
        // sub-flags canonicalizes to the unchanged all-false state — the staging
        // lane is now unrepresentable in the stored blob, not just authority-gated.
        enforcementBlobChanged(v, ctx.current?.enforcement))),
    turnState: validateTurnState,
    // activeConditions direct top-level write (improvement 2026-11-10): must be
    // null (clear) or an array of condition-key STRINGS. This gate does NOT add
    // an authority lane — honest players/GMs write it from any origin — it only
    // refuses the malformed object/number shapes that crashed the whole
    // Initiative board client-side (GB 2026-11-10). The nested creature-store
    // lane is scanned by validateMonsterEconomyProps via the pass-through path.
    activeConditions: (v) => validateActiveConditionsArray(v, 'activeConditions'),
    // L5 Phase 4 (§10.1): session orchestration truth — shape only, phase
    // enum pinned; unset ⇒ 'exploration' (today's implicit default).
    sessionState: validateSessionState,
    // AI config engages GM authority on its OWN mode (§12), not the
    // enforcement master — and engaging counts: a WRITE that turns the AI on
    // is itself an act of authority, so an AI-off campaign cannot be
    // silently autopiloted by a random client.
    aiConfig: chain(validateAiConfig, (v, ctx) => validateAuthority('aiConfig', ctx,
        (isPlainObject(v) && v.mode && v.mode !== 'off')
        || (isPlainObject(ctx.current?.aiConfig) && ctx.current.aiConfig.mode !== 'off'))),
    // '__map__' is GM-owned (engaged always true): read-only clients must not
    // move the active-map pointer (auto-write lane of bug-player-clients-clobber-fog-reset).
    '__map__': chain(validateMapContext, (v, ctx) => validateAuthority('__map__', ctx, true)),
    // Turn-admin truth is GM-owned (engaged always true): the initiative pointer
    // and its turn-start stamp advance ONLY through the GM's Prev/Next/Clear/
    // End-Turn lane — no honest player tab ever posts these keys (the card lanes
    // ride combatSummary target writes instead). Server backstop of
    // bug-player-clients-can-hijack-initiative: a LAN client forging a turn
    // turnover is refused with the standard 400 + write_rejected audit log.
    'activeCreatureName': (v, ctx) => validateAuthority('activeCreatureName', ctx, true),
    'lastAppliedTurnStartCreature': (v, ctx) => validateAuthority('lastAppliedTurnStartCreature', ctx, true),
    // Reserved overlay key (backlog 2026-11-02 BE): shape-only guard — the
    // board is a party-collab space the client already opens to every tab, so
    // this closes the DATA-INTEGRITY hole (junk rows poison the shared key),
    // not an authority lane.
    'spell-overlay': validateSpellOverlayKey,
};

/**
 * Run the validator (if any) for a change-data key write.
 * @returns {{ ok: boolean, reason?: string, value?: any }} — `value` is the
 * canonicalized payload to persist when a validator normalizes (enforcement);
 * absent ⇒ the route stores the raw value exactly as before.
 */
export function validateRuntimeWrite(key, value, ctx) {
    const validator = keyValidators[key];
    if (!validator) {
        // Unregistered key ⇒ today's pass-through — plus the H1 monster-economy
        // property scan (§17): creature stores ride the same chokepoint, and the
        // scan only bites on shapes no honest client ever posts.
        return validateMonsterEconomyProps(value);
    }
    try {
        return validator(value, ctx);
    } catch (e) {
        // A defect in a validator must never brick the shared store — fail OPEN
        // with a loud error (writes keep working, humans get the alarm).
        console.error('[keyValidators] validator threw, failing open:', key, e);
        return { ok: true };
    }
}
