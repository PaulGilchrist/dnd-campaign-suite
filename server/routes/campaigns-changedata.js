import express from 'express';
import lodash from 'lodash';
import { publish, characterChangeData, markDirty, warnIfNewTopLevelKey } from '../utils/changeData.js';
import asyncHandler from '../utils/asyncHandler.js';
import { resolveOverrideTitles } from '../utils/resolveTrackTitles.js';
import { pruneUnreferencedAudio, LOCAL_TRACK_SRC_PATTERN, BUNDLED_TRACK_SRC_PATTERN } from '../utils/campaignAudio.js';
import { validateRuntimeWrite } from '../validation/keyValidators.js';
import { isInvalidCampaignName } from '../utils/campaignReadGuard.js';
import { characterFileDeletePointer } from '../utils/characterName.js';
import { addEntry as addLogEntry, validateLogEntryRequest } from './log.js';
// Built-in mood catalogue: same shared-module pattern as maps.js importing
// src/config/outdoorConfig.js — one source of truth, the server reads the
// client's MOODS keys directly (musicConfig.js is pure ESM, browser-free).
import { MOODS } from '../../src/services/ui/musicConfig.js';

const router = express.Router();

// Reject requests with invalid campaign names before any route handler.
// (On the full server the app-level missing-folder guard answers these
// FIRST with the identical 400 — this middleware keeps the face intact for
// this router in isolation, e.g. under its co-located supertest suites.)
router.use('/api/campaigns/:campaign', (req, res, next) => {
    const { campaign } = req.params;
    if (isInvalidCampaignName(campaign)) {
        console.error('Rejecting request for invalid campaign name', { campaign, url: req.originalUrl, ip: req.ip });
        return res.status(400).json({ error: 'Invalid campaign name' });
    }
    next();
});

// GET /api/campaigns/:campaign/change-data - Get full change data object for campaign
router.get('/api/campaigns/:campaign/change-data', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const data = characterChangeData.get(campaign);
    res.json(data || {});
}));

// GET /api/campaigns/:campaign/positioning - Get positioning data
router.get('/api/campaigns/:campaign/positioning', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const data = characterChangeData.get(campaign);
    res.json({ positioning: data?.positioning || {} });
}));

// POST /api/campaigns/:campaign/positioning - Save positioning data
router.post('/api/campaigns/:campaign/positioning', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const { positioning } = req.body;

    if (!characterChangeData.has(campaign)) {
        characterChangeData.set(campaign, {});
    }

    warnIfNewTopLevelKey(campaign, 'positioning');
    characterChangeData.get(campaign).positioning = positioning;
    markDirty(campaign);

    // Broadcast positioning change
    publish(`positioning-${campaign}`, positioning, campaign);

    res.json({ message: 'Positioning saved successfully' });
}));

/**
 * Shared copy for the deprecated "campaign" key guard (GET/POST :campaign/campaign).
 * When the POST body exposes top-level keys, name each offending key's real route
 * (mirror the .json trap's tone of citing a concrete route); bodies with no usable
 * keys keep the generic sentence so no face regresses to a worse message.
 */
function deprecatedCampaignKeyError(campaign, body) {
    const keys = (body && typeof body === 'object' && !Array.isArray(body))
        ? Object.keys(body).filter(k => k.length > 0)
        : [];
    if (keys.length === 0) {
        return 'Use /api/campaigns/:campaign/:key for campaign-level data';
    }
    return `Use ${keys.map(k => `/api/campaigns/${campaign}/${k}`).join(' or ')} for campaign-level data`;
}

// GET /api/campaigns/:campaign/:key - Generic GET from in-memory change data store
router.get('/api/campaigns/:campaign/:key', asyncHandler((req, res, next) => {
    const { campaign, key } = req.params;
    if (key === 'log') return next();
    if (key === 'campaign') {
        console.error(
            '[campaigns-changedata] Client read from deprecated "campaign" key. ' +
            `Campaign: "${campaign}", key: "${key}". Campaign-level keys should GET from /api/campaigns/:campaign/:key directly. ` +
            'Check useRuntimeState.js or storage.js for getRuntimeValue("campaign", ...) or storage.getProperty("campaign", ...).',
            { campaign, key, stack: new Error().stack }
        );
        // No body to name on GET — the two documented top-level families are
        // the honest static example, with the real campaign name interpolated.
        return res.status(400).json({
            error: `Use /api/campaigns/${campaign}/<key> for campaign-level data ` +
                `(e.g. /api/campaigns/${campaign}/enforcement or /api/campaigns/${campaign}/aiConfig)`,
        });
    }
    if (key === campaign) {
        console.error(
            '[campaigns-changedata] GET to :campaign/:campaign with key === campaign. ' +
            `Campaign: "${campaign}", key: "${key}". Campaign-level data should GET from :campaign/:key directly.`,
            { campaign, key, stack: new Error().stack }
        );
    }
    const data = characterChangeData.get(campaign);

    if (!data || !(key in data)) {
        return res.json({ value: null });
    }

    res.json({ [key]: data[key] });
}));

// Campaign-specific music categories (improve 2026-11-07): the shared 'music'
// key gains a customCategories map ({ [key]: {label, icon} }) alongside
// overrides. Keys must carry the `custom-` prefix the client slugger produces
// — this makes built-in mood shadowing impossible at the API boundary too —
// and entries need a short label. The map is replaced wholesale on every
// PATCH that carries it (create = entry added, delete = entry absent).
const CUSTOM_CATEGORY_KEY = /^custom-[a-z0-9-]+$/;
const MAX_CUSTOM_CATEGORIES = 20;

function validateCategoryEntry(key, entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return `music.customCategories.${key} must be an object`;
    }
    if (typeof entry.label !== 'string' || entry.label.trim() === '' || entry.label.length > 40) {
        return `music.customCategories.${key}.label must be a non-empty string (max 40 chars)`;
    }
    if ('icon' in entry && (typeof entry.icon !== 'string' || entry.icon.length > 40)) {
        return `music.customCategories.${key}.icon must be a string (max 40 chars)`;
    }
    return null;
}

function validateCustomCategories(customCategories) {
    if (!customCategories || typeof customCategories !== 'object' || Array.isArray(customCategories)) {
        return 'music.customCategories must be an object';
    }
    const keys = Object.keys(customCategories);
    if (keys.length > MAX_CUSTOM_CATEGORIES) {
        return `music.customCategories supports at most ${MAX_CUSTOM_CATEGORIES} categories`;
    }
    for (const key of keys) {
        if (!CUSTOM_CATEGORY_KEY.test(key)) {
            return `music.customCategories key "${key}" must match the custom-<slug> shape`;
        }
        const entryError = validateCategoryEntry(key, customCategories[key]);
        if (entryError) return entryError;
    }
    return null;
}

// Whole-payload shape guard for the POST /music route (both PATCH intents).
// Transport fields (mood/playing/volume) are validated only WHEN PRESENT —
// their absence is the editor PATCH intent (see the route comment below).
// `customCategories` is the mood's validity map (the payload's own wholesale
// replacement when it carries one, else the stored doc's), so a custom mood
// may only name a `custom-<slug>` key that actually exists in the campaign.
const BUILTIN_MOOD_KEYS = new Set(MOODS.map(m => m.key));
const MOOD_ERROR = 'music.mood must be null or a mood key from the campaign catalogue (built-in or a stored custom-<slug> category)';

function validateVolume(volume) {
    if (typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) {
        return 'music.volume must be a number between 0 and 1';
    }
    return null;
}

function validateMood(mood, customCategories) {
    if (typeof mood !== 'string') return MOOD_ERROR;
    if (BUILTIN_MOOD_KEYS.has(mood)) return null;
    const knownCustom = customCategories && typeof customCategories === 'object'
        && Object.prototype.hasOwnProperty.call(customCategories, mood);
    return knownCustom ? null : MOOD_ERROR;
}

// Transport trio validated only WHEN PRESENT (absent keys are handled by the
// caller's `'x' in incoming` gates — that absence IS the editor PATCH intent).
function validateTransportFields(incoming, customCategories) {
    if ('volume' in incoming) {
        const error = validateVolume(incoming.volume);
        if (error) return error;
    }
    if ('mood' in incoming && incoming.mood !== null) {
        const error = validateMood(incoming.mood, customCategories);
        if (error) return error;
    }
    if ('playing' in incoming && typeof incoming.playing !== 'boolean') {
        return 'music.playing must be a boolean';
    }
    return null;
}

// Canonical track row (offline-ambience backlog Item 3 + Item 3b bundled beds):
// every override row is exactly { kind: 'youtube', src: <11-char video id>,
// title } or { kind: 'local', src: 'audio/<upload name>' | '/audio/<bundled
// bed>', title }. The discriminator is strict — one canonical shape, no legacy
// {videoId} leniency anywhere.
const YOUTUBE_SRC = /^[a-zA-Z0-9_-]{11}$/;
const MAX_TRACK_TITLE = 200;

function validateTrackRow(where, row) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
        return `${where} must be a track object ({ kind, src, title })`;
    }
    if (row.kind === 'youtube') {
        if (typeof row.src !== 'string' || !YOUTUBE_SRC.test(row.src)) {
            return `${where}.src must be an 11-character YouTube video id for kind "youtube"`;
        }
    } else if (row.kind === 'local') {
        if (typeof row.src !== 'string' || (!LOCAL_TRACK_SRC_PATTERN.test(row.src) && !BUNDLED_TRACK_SRC_PATTERN.test(row.src))) {
            return `${where}.src must be a campaign audio upload (audio/amb-…<mp3|ogg|oga|m4a|wav>) or a bundled app-audio bed (/audio/<name>.<mp3|m4a>) for kind "local" — upload the file first`;
        }
    } else {
        return `${where}.kind must be "youtube" or "local" (got ${JSON.stringify(row.kind)})`;
    }
    if (typeof row.title !== 'string' || row.title.trim() === '' || row.title.length > MAX_TRACK_TITLE) {
        return `${where}.title must be a non-empty string (max ${MAX_TRACK_TITLE} chars)`;
    }
    return null;
}

function validateOverrides(overrides) {
    for (const [mood, tracks] of Object.entries(overrides)) {
        if (!Array.isArray(tracks)) {
            return `music.overrides.${mood} must be an array of track rows`;
        }
        for (let i = 0; i < tracks.length; i += 1) {
            const error = validateTrackRow(`music.overrides.${mood}[${i}]`, tracks[i]);
            if (error) return error;
        }
    }
    return null;
}

function validateMusicPayload(incoming, customCategories) {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        return 'music payload must be an object';
    }
    if ('overrides' in incoming && (!incoming.overrides || typeof incoming.overrides !== 'object' || Array.isArray(incoming.overrides))) {
        return 'music.overrides must be an object';
    }
    if ('overrides' in incoming) {
        const overridesError = validateOverrides(incoming.overrides);
        if (overridesError) return overridesError;
    }
    if ('customCategories' in incoming) {
        const categoriesError = validateCustomCategories(incoming.customCategories);
        if (categoriesError) return categoriesError;
    }
    return validateTransportFields(incoming, customCategories);
}

// POST /api/campaigns/:campaign/music - Shared ambience state (GM or delegated
// player), intent-split merge.
// Transport writes (play/pause/stop/mood/volume via useSyncedState) POST the full
// music object and overwrite every field, exactly as the generic wildcard did before.
// The track EDITOR save/reset PATCH sends { overrides } only: playing/mood/volume are
// absent from that payload, so server truth survives the merge — saving a track list
// while stopped must never resurrect playing:true and surprise-autoplay other tabs
// (backlog 2026-10-24). Response echoes the merged object so the editor can pin its
// local store to server truth (skipSync).
//
// Unresolved track titles (editor stamps title = raw video ID) are enriched
// server-side via YouTube oEmbed before the merge — browser cannot CORS-hit
// oembed (backlog 2026-10-24). Bounded parallel fetches; any failure falls
// back to the raw ID and NEVER blocks the save. Transport writes echo back
// already-resolved overrides, so the stampede guard (reuse stored titles)
// keeps play/pause instant — only new/changed videos cost a lookup.
router.post('/api/campaigns/:campaign/music', asyncHandler(async (req, res) => {
    const { campaign } = req.params;
    let incoming = ('value' in req.body ? req.body.value : req.body);
    const current = characterChangeData.get(campaign)?.music;
    const base = (current && typeof current === 'object' && !Array.isArray(current))
        ? current
        : { mood: null, playing: false, volume: 0.6, overrides: {}, customCategories: {} };
    // Mood validity rides the SAME map the merge will land: the payload's own
    // wholesale customCategories replacement when it carries one, else stored truth.
    const payloadError = validateMusicPayload(
        incoming,
        'customCategories' in incoming ? incoming.customCategories : base.customCategories
    );
    if (payloadError) {
        return res.status(400).json({ error: payloadError });
    }
    if ('overrides' in incoming) {
        incoming = { ...incoming, overrides: await resolveOverrideTitles(incoming.overrides, base.overrides) };
    }
    const merged = { ...base, ...incoming };

    if (!characterChangeData.has(campaign)) {
        characterChangeData.set(campaign, {});
    }
    warnIfNewTopLevelKey(campaign, 'music');
    characterChangeData.get(campaign).music = merged;
    markDirty(campaign);

    // Broadcast merged truth
    publish(`change-${campaign}-music`, merged, campaign);

    // Superseded-audio prune (offline-ambience Item 3, token-art prune
    // discipline): local rows that VANISHED from the overrides map (editor
    // removed a track, Reset, category delete) have their uploads unlinked.
    // Runs after the write succeeded; never throws; never silent.
    if ('overrides' in incoming) {
        pruneUnreferencedAudio(campaign, base.overrides, merged.overrides);
    }

    res.json({ music: merged, message: 'Music saved successfully' });
}));

// value may be the full store object { targetEffects: [...], hitPoints: 123, ... }
// or just the property value directly. Extract the property if value[key] exists.
function extractPropertyValue(key, value) {
    if (value && typeof value === 'object') {
        if (key in value) {
            return value[key];
        }
        if ('value' in value && Object.keys(value).length === 1 && typeof value.value === 'object') {
            // Client sent { value: fullStoreObject } — unwrap it directly
            return value.value;
        }
    }
    return value;
}

function warnDeprecatedLastAttack(campaign, key, value) {
    if (key !== 'combatSummary' || !value || typeof value !== 'object' || !('lastAttack' in value)) {
        return;
    }
    console.error(
        '[campaigns-changedata] Client wrote lastAttack to deprecated combatSummary.lastAttack. ' +
        `Campaign: "${campaign}". Use POST to /api/campaigns/:campaign/lastAttack directly. ` +
        'Check storage.setProperty(\'combatSummary\', \'lastAttack\', ...) or storage.set(\'combatSummary\', { ...lastAttack }).'
    );
}

/**
 * combatSummary concurrent-write guard (bug-initiative-concurrent-npc-spawn-lost-update):
 * the board is a full-replace store — a read-modify-write off a stale mirror used to
 * silently drop another GM tab's accepted mutation (last write wins, zero feedback).
 * Guarded writers (the +NPC lane, the EB-join/quick-spawn join lane, and the
 * encounter-load replace lane — bug-two-tab-quick-spawn-lost-update-audit-divergence)
 * POST a boardVersion stamp alongside the board: the version their copy was built
 * from. If the stored board has moved on, refuse with 409
 * (the .ct-* entity lanes' jsonEntityCrud doctrine) — the client re-reads, re-applies
 * its single mutation once, or surfaces an honest toast. Writers without baseVersion
 * (HP edits, Next/Prev, mount-merge authoring, scripted seeds) keep pass-through
 * behaviour, but the stamp itself CARRIES through their writes (see
 * carryCombatSummaryBoardVersion) so an unguarded write can never erase the chain and
 * quietly disarm this guard. The stamp rides inside the stored value, so the check
 * always compares the sender's base against the CURRENT stored truth.
 * Returns the live version when the sender's base is stale, null when the write is safe.
 */
function staleCombatSummaryBase(campaign, req) {
    if (req.params.key !== 'combatSummary' || !req.body || !('baseVersion' in req.body)) return null;
    const currentVersion = Number(characterChangeData.get(campaign)?.combatSummary?.boardVersion) || 0;
    return (Number(req.body.baseVersion) || 0) !== currentVersion ? currentVersion : null;
}

/**
 * boardVersion stamp carry (bug-two-tab-quick-spawn-lost-update-audit-divergence):
 * guarded writers stamp their own successor (baseVersion + 1) into the board value.
 * An unguarded full-board write that carries no numeric stamp (legacy 3-arg callers,
 * mount-merge authoring off an unversioned mirror, scripted seeds) used to STORE a
 * board with the stamp erased — witnessed `boardVersion: ABSENT` after two unguarded
 * join POSTs — which silently disarmed staleCombatSummaryBase for every later race
 * (both sides then read version 0). An incoming board without its own numeric stamp
 * inherits the CURRENT stamp so the chain survives every whole-board write; a board
 * that carries its own numeric stamp owns it (the value is mutated before store +
 * publish so the echo carries the same bytes that persist).
 */
function carryCombatSummaryBoardVersion(campaign, key, storedValue) {
    if (key !== 'combatSummary' || !storedValue || typeof storedValue !== 'object' || Array.isArray(storedValue)) return;
    if (typeof storedValue.boardVersion === 'number') return;
    const currentStamp = characterChangeData.get(campaign)?.combatSummary?.boardVersion;
    if (typeof currentStamp === 'number') storedValue.boardVersion = currentStamp;
}

/**
 * First-write-wins adjudication gate for the save-result lanes
 * (bug-two-tab-simultaneous-roll-race-double-adjudicates-one-prompt): the prompt
 * modals' double-roll guards (resolvedPromptIdsRef / rollingPromptIdsRef) are
 * page-local — two mounted tabs clicking Roll inside the SSE-echo window
 * (~3 ms dispatch gap vs the ~50–200 ms round trip) both pass them and each
 * client independently computes, commits and logs its own save for ONE
 * promptId: contradictory rows in the shared chronicle and permanently
 * divergent per-seat faces under an ambiguous DC. The close lives at the one
 * shared chokepoint: the POST handler claims each adjudication in this
 * process's per-campaign in-memory Sets BEFORE the debounced disk write — both racing POSTs
 * hit the same Express process and this handler runs synchronously, so the
 * check-and-set is atomic. A second POST for the same
 * campaign+key+promptId 409s with a distinguishable body (the combatSummary
 * baseVersion / jsonEntityCrud conflict doctrine): nothing stored, nothing
 * published — the losing client uses exactly that signal to drop its local
 * prompt entry silently, mirroring the stale-echo drop. The result key's
 * hygiene DELETE must NOT release the claim (the tombstone outlives the echo
 * cleanup), but re-ARMING the prompt (a POST to the matching
 * concentrationPrompt- / deathSavePrompt- / savePrompt- key with the same
 * promptId) does, so a replay/QA re-arm stays
 * answerable. FIFO cap mirrors the warnUnresolvedTeRow precedent; a server
 * restart clears claims while every racing client is long gone anyway.
 *
 * Campaign-scoped storage (backlog 2026-12-01 M): the tombstones live in a
 * Map of campaign -> FIFO-capped Set, NOT one global Set. A global cap let a
 * busy (or malicious) campaign's adjudication churn evict ANOTHER campaign's
 * fresh tombstones past 200 claims — an old prompt on the victim campaign
 * became answerable again, silently weakening the double-adjudication guard
 * across the campaign boundary. The cap is now 200 PER campaign, so eviction
 * on campaign A can never touch campaign B. Claim strings keep their
 * `campaign|key|promptId` shape (key-granular per-target semantics). Empty
 * per-campaign Sets are pruned on release so the Map cannot leak a tombstone
 * entry for a drained campaign. Exported for tests (log.js logCache lane).
 */
const MAX_ADJUDICATED_SAVE_CLAIMS = 200;
export const adjudicatedSaveClaims = new Map();

function adjudicationClaimIsHeld(campaign, claim) {
    return adjudicatedSaveClaims.get(campaign)?.has(claim) ?? false;
}

function addAdjudicationClaim(campaign, claim) {
    let claims = adjudicatedSaveClaims.get(campaign);
    if (!claims) {
        claims = new Set();
        adjudicatedSaveClaims.set(campaign, claims);
    }
    claims.add(claim);
    if (claims.size > MAX_ADJUDICATED_SAVE_CLAIMS) {
        // Set iterates in insertion order — drop this campaign's oldest tombstone.
        claims.delete(claims.values().next().value);
    }
}

function dropAdjudicationClaim(campaign, claim) {
    const claims = adjudicatedSaveClaims.get(campaign);
    if (!claims) return;
    claims.delete(claim);
    if (claims.size === 0) adjudicatedSaveClaims.delete(campaign);
}

// The result payload's promptId is the discriminator: the concentration and
// save lanes embed it in the key (concentrationResult-<Target>-<promptId>,
// saveResult-<Target>-<promptId>) and the target-wide death-save key carries it
// in the body. A result POST with no promptId is the legacy/staged target-wide
// lane — sequential by construction, never gated.
const SAVE_RESULT_KEY_PREFIXES = ['concentrationResult-', 'deathSaveResult-', 'saveResult-'];
// Re-arm release pairs: prompt-key prefix -> the result-key prefix of its claim
// (result keys mirror prompt keys byte-for-byte, savePromptService.js doctrine).
const SAVE_PROMPT_RESULT_PAIRS = [
    ['concentrationPrompt-', 'concentrationResult-'],
    ['deathSavePrompt-', 'deathSaveResult-'],
    ['savePrompt-', 'saveResult-'],
];

function payloadPromptId(propertyValue) {
    const promptId = propertyValue && typeof propertyValue === 'object' ? propertyValue.promptId : null;
    return typeof promptId === 'string' && promptId !== '' ? promptId : null;
}

function saveResultAdjudicationClaim(campaign, key, propertyValue) {
    if (!SAVE_RESULT_KEY_PREFIXES.some(prefix => key.startsWith(prefix))) return null;
    const promptId = payloadPromptId(propertyValue);
    return promptId ? `${campaign}|${key}|${promptId}` : null;
}

function releaseSaveAdjudicationClaim(campaign, key, propertyValue) {
    const pair = SAVE_PROMPT_RESULT_PAIRS.find(([promptPrefix]) => key.startsWith(promptPrefix));
    if (!pair) return;
    const promptId = payloadPromptId(propertyValue);
    if (promptId) {
        dropAdjudicationClaim(campaign, `${campaign}|${pair[1]}${key.slice(pair[0].length)}|${promptId}`);
    }
}

// Companion logEntries ceiling (join-trio lane, see the POST handler): the
// trio is bounded by the spawn quantity (≤50 monsters is generous for every
// authored join UI); a bigger body is a client defect or an attack, not a
// join. Refused whole, like every other malformed companion row.
export const MAX_COMPANION_LOG_ENTRIES = 50;

/**
 * Companion logEntries validation (bug-quick-spawn-preack-tear-board-commits-
 * with-zero-log-rows): the join lane must commit the board AND its audit trio
 * in ONE request, because a tab torn between the board ack and the client-side
 * row fan-out used to leave the board durable while the trio was never even
 * issued (keepalive can only carry POSTs that were already built). The client
 * therefore rides `{ value, logEntries: [ …stamped rows… ] }` on the board's
 * own POST. ALL rows are validated up-front through the one canonical /log
 * gate (log.js validateLogEntryRequest — shape + server-only/ai_* + manual-
 * author), and ANY refusal 400s the WHOLE request before the board is stored,
 * published, or logged: the join stays all-or-nothing and the post-ack law
 * (failure toasts never diverge from the durable log) holds untouched.
 * The companion is honored ONLY on combatSummary; on any other key it is
 * refused loudly (dotted-key-trap doctrine) so it can never ghost-bucket
 * another key nor be silently dropped.
 * Returns { status, error } on refusal, or the validated entry array.
 */
function validateCompanionLogEntries(campaign, key, req) {
    if (!Object.prototype.hasOwnProperty.call(req.body || {}, 'logEntries')) return [];
    if (key !== 'combatSummary') {
        return {
            status: 400,
            error: 'The logEntries companion field is only honored on POST to combatSummary ' +
                '(atomic board + audit-row commit) — it is not a stored field and will not be accepted on other keys.',
        };
    }
    const entries = req.body.logEntries;
    if (!Array.isArray(entries) || entries.length > MAX_COMPANION_LOG_ENTRIES) {
        return { status: 400, error: `logEntries must be an array of at most ${MAX_COMPANION_LOG_ENTRIES} log-entry objects` };
    }
    for (let i = 0; i < entries.length; i += 1) {
        const rejection = validateLogEntryRequest(campaign, req, entries[i]);
        if (rejection) {
            return {
                status: rejection.status,
                error: `logEntries[${i}] refused — the whole join write was rejected, nothing was committed: ${rejection.error}`,
            };
        }
    }
    return entries;
}

// Appends every validated companion row through the one canonical /log
// addEntry (it stamps id/timestamp/session and broadcasts `log-<c>`), in the
// same synchronous tick as the board store + publish above.
function commitCompanionLogEntries(campaign, entries) {
    for (const entry of entries) {
        addLogEntry(campaign, entry);
    }
}

/**
 * POST /api/campaigns/:campaign/batch-change-data — ONE request writing
 * several TOP-LEVEL change-data keys (improve 2026-12-05 run-AY, quiet travel
 * arming): the toolbar Travel press used to fire one wildcard POST per
 * travel-* byte — six change-data writes + six SSE frames fanned across the
 * table from a single click. The batch lane carries { value: { <key>:
 * <value>, … } } (the PATCH-style wrapper), validates EVERY key BEFORE any
 * byte lands (all-or-nothing, companion-trio doctrine), then stores and
 * publishes the exact per-key `change-<campaign>-<key>` frames the equivalent
 * POST sequence would have broadcast — the key set and the SSE law are
 * unchanged, only the request count drops.
 *
 * Lane-guarded keys are refused by NAME so a batch can never bypass a
 * key-specific transaction: positioning/music/spell-overlay/log have dedicated
 * transports, combatSummary carries the stale-base + companion + version-chain
 * ceremony, the adjudicated saveResult/prompt families answer only on their
 * own POST, and the deprecated `campaign` key + the .json-suffix trap 400
 * exactly as on the wildcard. Everything else pays the SAME L5 per-key
 * validator (with its denied-* SSE + write_rejected audit on refusal) before
 * the whole request commits.
 */
const BATCH_REFUSED_KEYS = new Set([
    'campaign', 'log', 'positioning', 'music', 'combatSummary', 'spell-overlay',
]);
const BATCH_REFUSED_PREFIXES = [
    ...SAVE_RESULT_KEY_PREFIXES,
    ...SAVE_PROMPT_RESULT_PAIRS.map(([promptPrefix]) => promptPrefix),
];

function batchKeyRefusal(key, campaign) {
    if (key.endsWith('.json')) {
        // Character files are NOT change-data keys. A POST to /:campaign/<Name>.json
        // rides the generic wildcard and persists a readerless ghost bucket, so the
        // copy names the real character-file lanes: create + update.
        return `batch-change-data refuses "${key}" — character files are not change-data keys: ` +
            `create with POST /api/campaigns/${campaign} with a {character:{…}} body, ` +
            `update with PUT /api/campaigns/${campaign}/${key}`;
    }
    if (
        BATCH_REFUSED_KEYS.has(key) ||
        key === campaign ||
        BATCH_REFUSED_PREFIXES.some((prefix) => key.startsWith(prefix))
    ) {
        return `batch-change-data refuses "${key}" — lane-guarded key, route it on its own endpoint ` +
            `(POST /api/campaigns/${campaign}/${key})`;
    }
    return null;
}

router.post('/api/campaigns/:campaign/batch-change-data', asyncHandler((req, res) => {
    const { campaign } = req.params;
    const partial = ('value' in (req.body || {})) ? req.body.value : req.body;
    if (!isPlainRecord(partial) || Object.keys(partial).length === 0) {
        return res.status(400).json({
            error: 'batch-change-data expects { value: { <key>: <value>, … } } with at least one key',
        });
    }
    const entries = Object.entries(partial);

    // Gate pass: refusals + validators run over ALL keys before ANY store or
    // publish, so a half-applied batch is structurally impossible.
    const accepted = [];
    for (const [key, value] of entries) {
        const refusal = batchKeyRefusal(key, campaign);
        if (refusal) return res.status(400).json({ error: refusal });
        const validation = validateRuntimeWrite(key, value, { req, campaign, current: characterChangeData.get(campaign) });
        if (!validation.ok) {
            console.log(`[batch-change-data] BLOCKED ${campaign} — ${key}: ${validation.reason}`);
            publish(`denied-${campaign}-${key}`, { key, reason: validation.reason }, campaign);
            addLogEntry(campaign, {
                type: 'write_rejected',
                origin: 'server-validator',
                key,
                reason: validation.reason,
                description: `Server rejected write to ${key}: ${validation.reason}`,
            });
            return res.status(400).json({ error: validation.reason });
        }
        // Validators may canonicalize the accepted payload (the wildcard
        // stores validation.value when present) — keep that face per key.
        accepted.push([key, 'value' in validation ? validation.value : value]);
    }

    if (!characterChangeData.has(campaign)) {
        characterChangeData.set(campaign, {});
    }
    const data = characterChangeData.get(campaign);
    for (const [key, value] of accepted) {
        warnIfNewTopLevelKey(campaign, key);
        data[key] = value;
        publish(`change-${campaign}-${key}`, value, campaign);
    }
    markDirty(campaign);
    res.json({ applied: accepted.map(([key]) => key), message: 'Batched change-data write applied' });
}));

// POST /api/campaigns/:campaign/:key - Generic POST to in-memory change data store
router.post('/api/campaigns/:campaign/:key', asyncHandler((req, res, next) => {
    const { campaign, key } = req.params;
    if (key === 'log') return next();
    if (key === 'campaign') {
        console.error(
            '[campaigns-changedata] Client wrote to deprecated "campaign" key. ' +
            `Campaign: "${campaign}", key: "${key}". Campaign-level keys should POST to /api/campaigns/:campaign/:key directly. ` +
            'Check useRuntimeState.js or storage.js for setRuntimeValue("campaign", ...) or storage.setProperty("campaign", ...).',
            { campaign, key, body: req.body, stack: new Error().stack }
        );
        return res.status(400).json({ error: deprecatedCampaignKeyError(campaign, req.body) });
    }

    if (key === campaign) {
        console.error(
            '[campaigns-changedata] POST to :campaign/:campaign with key === campaign. ' +
            `Campaign: "${campaign}", key: "${key}". Campaign-level data should POST to :campaign/:key directly.`,
            { campaign, key, stack: new Error().stack }
        );
    }

    // Dotted-key wildcard trap (backlog 2026-10-24): character routes (mounted
    // BEFORE this router) own every ".json" path — they consume GET/PUT/PATCH/
    // DELETE but never POST, so POST /:campaign/<anything>.json used to fall
    // through here and persist an undeletable junk key (the same URL GET/DELETE
    // routes to campaigns-character → 404). Runtime store keys are never
    // file-suffixed — refuse the write loudly instead of poisoning the store.
    if (key.endsWith('.json')) {
        console.error(
            '[campaigns-changedata] Rejected POST to file-suffixed change-data key. ' +
            `Campaign: "${campaign}", key: "${key}". ` +
            `Character files are written via PUT /api/campaigns/${campaign}/<file>.json.`,
            { campaign, key, stack: new Error().stack }
        );
        return res.status(400).json({
            error: `Change-data keys cannot end in .json — "${key}" looks like a character file. ` +
                `Save character files with PUT /api/campaigns/${campaign}/<file>.json.`,
        });
    }

    const value = 'value' in req.body ? req.body.value : req.body;

    const staleBase = staleCombatSummaryBase(campaign, req);
    if (staleBase !== null) {
        console.warn(`[campaigns-changedata] Concurrent-edit conflict on combatSummary (${campaign}): base version ${req.body.baseVersion} vs current ${staleBase}`);
        return res.status(409).json({
            error: 'Initiative board was modified in another tab or session since you loaded it — re-read the board and retry.',
            conflict: true,
            boardVersion: staleBase,
        });
    }

    // Companion-row gate up-front (see validateCompanionLogEntries): a
    // malformed trio 400s BEFORE the board is touched — the join commits
    // board + audit rows together or not at all.
    const companionEntries = validateCompanionLogEntries(campaign, key, req);
    if (!Array.isArray(companionEntries)) {
        console.log(`[${key}] BLOCKED POST ${campaign} — companion logEntries refused: ${companionEntries.error}`);
        return res.status(companionEntries.status).json({ error: companionEntries.error });
    }

    warnDeprecatedLastAttack(campaign, key, value);

    if (!characterChangeData.has(campaign)) {
        characterChangeData.set(campaign, {});
    }

    const propertyValue = extractPropertyValue(key, value);

    // First-write-wins adjudication claim (see the adjudicatedSaveClaims
    // doctrine above): refuse a save-result POST for a promptId another client
    // already adjudicated BEFORE storing, validating or broadcasting anything.
    const adjudicationClaim = saveResultAdjudicationClaim(campaign, key, propertyValue);
    if (adjudicationClaim && adjudicationClaimIsHeld(campaign, adjudicationClaim)) {
        console.warn(
            `[campaigns-changedata] Refused duplicate adjudication on ${key} (${campaign}) ` +
            `promptId ${propertyValue.promptId} — the first result POST already adjudicated ` +
            `this save (409; the losing client drops its local prompt entry silently).`
        );
        return res.status(409).json({
            error: 'This save was already adjudicated in another tab.',
            staleAdjudication: true,
        });
    }

    // L5-001 (D2): per-key validators guard enforcement truth. No validator
    // registered for this key ⇒ the write passes through exactly as today.
    const validation = validateRuntimeWrite(key, propertyValue, { req, campaign, current: characterChangeData.get(campaign) });
    if (!validation.ok) {
        // Mirror the [maps] BLOCKED write-seam pattern (d3e1658c9): every
        // wildcard refusal leaves a named server-log line beside its
        // write_rejected audit entry.
        console.log(`[${key}] BLOCKED POST ${campaign} — ${validation.reason}`);
        // Broadcast the rejection so every client can surface the denied write.
        publish(`denied-${campaign}-${key}`, { key, reason: validation.reason }, campaign);
        // §10.4: denials are PERSISTENT audit — the audit ledger must show
        // what the server refused even after the SSE moment has passed.
        // GC improve 2026-11-10: API-validation refusals get their OWN type
        // (write_rejected) so a log-view filter on the gameplay-lane
        // enforcement_denied rows (creature/bucket/source) never mixes in
        // server-validator noise. 400 body and denied-* SSE stay byte-identical.
        addLogEntry(campaign, {
            type: 'write_rejected',
            origin: 'server-validator',
            key,
            reason: validation.reason,
            description: `Server rejected write to ${key}: ${validation.reason}`,
        });
        return res.status(400).json({ error: validation.reason });
    }

    // Validators may canonicalize the accepted payload (enforcement writes
    // persist the full flag blob, backlog 2026-10-25 subset-clobber); keys
    // without a normalized value store the raw payload exactly as before.
    const storedValue = 'value' in validation ? validation.value : propertyValue;

    // Unguarded full-board writes must never erase the combatSummary version
    // chain (see carryCombatSummaryBoardVersion).
    carryCombatSummaryBoardVersion(campaign, key, storedValue);

    warnIfNewTopLevelKey(campaign, key);
    characterChangeData.get(campaign)[key] = storedValue;
    markDirty(campaign);

    // Broadcast change
    publish(`change-${campaign}-${key}`, storedValue, campaign);

    // Atomic commit half 2 (companion logEntries, see validateCompanionLogEntries):
    // the board is stored + published, so every validated row now lands in the
    // same synchronous tick, before the ack the client resumes on. A torn tab
    // can no longer split board from audit: the ONE POST either reaches the
    // server (board + trio commit together) or is aborted in flight (nothing
    // commits).
    commitCompanionLogEntries(campaign, companionEntries);

    if (adjudicationClaim) {
        addAdjudicationClaim(campaign, adjudicationClaim);
    } else {
        releaseSaveAdjudicationClaim(campaign, key, propertyValue);
    }

    res.json(
        companionEntries.length > 0
            ? { message: 'Data saved successfully', logEntriesWritten: companionEntries.length }
            : { message: 'Data saved successfully' }
    );
}));

/**
 * PATCH /api/campaigns/:campaign/:key — scoped field write into an object
 * change-data bucket (backlog 2026-11-04 CR: arming an initiative target
 * re-POSTed the ENTIRE combatSummary — {value:{round,creatures[14…]}} — for a
 * one-field change, and a stale-mirror snapshot carried the known
 * full-store-snapshot clobber family). Mirrors the campaigns-character.js
 * PATCH doctrine (:227): the client ships ONLY the changed slice (wrapped in
 * {value:{…}} like the POST lane), the SERVER merges it into its own current
 * truth, and the SSE echo carries the FULL merged bucket on the normal
 * change-<campaign>-<key> channel — cross-tab adoption bytes stay identical
 * to a full POST, and the full-replace law for snapshot writers is untouched.
 *
 * Merge semantics (general, not key-specific):
 *   • object + object ⇒ recursive field merge;
 *   • array + array where BOTH sides are string-named records (the
 *     combatSummary.creatures convention) ⇒ per-record field merge keyed by
 *     name: a patch record overwrites its present fields on the stored
 *     record, every other record survives untouched. A patch record whose
 *     name has no stored match is warned + SKIPPED — structural writes
 *     (join/remove/clear) keep riding the full POST;
 *   • anything else ⇒ the patch field replaces the stored field.
 *
 * Response honesty (backlog 2026-11-04 CS, amended 2026-11-21 JII): alongside
 * the existing `message`, the 200 body reports `applied` (count of named
 * records that merged — combatSummary-rows-lane semantics ONLY),
 * `appliedFields` (count of top-level patch fields actually WRITTEN into the
 * merged bucket — see mergePatchFields) and `skipped` (names with no stored
 * match). A char-bucket field patch answers `applied: 0, appliedFields: n` —
 * the record counter no longer reads as a lie where no records exist.
 */
function isPlainRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Non-empty array whose every element is a record with a string name.
function namedRecords(value) {
    return Array.isArray(value) && value.length > 0 &&
        value.every(r => isPlainRecord(r) && typeof r.name === 'string');
}

function mergeNamedRecords(stored, patchRecords, stats) {
    const byName = new Map(stored.map(r => [r.name, r]));
    for (const record of patchRecords) {
        const match = byName.get(record.name);
        if (match) {
            stats.applied += 1;
            mergePatchFields(match, record, stats);
        } else {
            stats.skipped.push(record.name);
        }
    }
}

// Merges `patch`'s fields into `target` and RETURNS the number of fields
// WRITTEN at this object's level (write counts, not diff counts: a field
// written with an identical value still counts). Each key counts once at the
// shallowest level it is written — a recursive object merge counts its key
// ONCE (never per leaf), and only when something inside was actually written;
// a named-records merge counts its key once if at least one record matched.
// The root call's return value is the response's `appliedFields`.
function mergePatchFields(target, patch, stats) {
    let written = 0;
    for (const [key, value] of Object.entries(patch)) {
        if (isPlainRecord(target[key]) && isPlainRecord(value)) {
            if (mergePatchFields(target[key], value, stats) > 0) written += 1;
        } else if (namedRecords(target[key]) && namedRecords(value)) {
            const appliedBefore = stats.applied;
            mergeNamedRecords(target[key], value, stats);
            if (stats.applied > appliedBefore) written += 1;
        } else {
            target[key] = value;
            written += 1;
        }
    }
    return written;
}

/**
 * Swap-law race guard for the combatSummary arm lane
 * (bug-race-arm-patch-beats-swap-clear-post): the owner law "a direct
 * controller→controller swap (or release) never leaves an armed target behind"
 * lives in the CLIENT swap handler, which deletes `targetName` on the same
 * full-board POST that flips `controller`. But the arm lane writes a scoped,
 * client-coalesced (~120 ms) PATCH — cross-tab, that PATCH can arrive AFTER
 * the swap's POST and the by-name merge happily re-arms the already-swapped
 * row, silently defeating the law and falsifying the control_arm_cleared
 * audit row (live-confirmed 2026-11-12 run NN, wire stamps +17 ms POST /
 * +124 ms PATCH).
 *
 * The arm lane now declares the delegated controller its write was issued
 * against (`seenController` — a wire-only field, stripped here and never
 * stored). When the stored row answers to a DIFFERENT controller at merge
 * time, the arm was issued against a pre-swap world and its `targetName` is
 * dropped from the patch: the swap/release wins, the row stays exactly as
 * the swap POST left it, and the audit stays honest. The full-board echo
 * then re-derives every client's arm select from the merged truth.
 *
 * Null/absent seen context is DELIBERATELY permissive: GM/PC rows carry no
 * delegated controller, and the blessed first-time-assign law ("an existing
 * arm SURVIVES the first assign — the new controller's device sees it")
 * must keep holding even when an arm races an assign. Legacy unstamped
 * writers merge byte-identically to today. Returns the names of records
 * whose stale arm write was dropped (for response honesty + the named
 * server-log line beside it, per the skipped/unmatched doctrine above).
 */
function dropStaleArmWrites(campaign, key, patch, stored) {
    if (key !== 'combatSummary' || !namedRecords(patch.creatures)) return [];
    const storedRecords = Array.isArray(stored?.creatures) ? stored.creatures : [];
    const dropped = [];
    for (const record of patch.creatures) {
        if (!('seenController' in record)) continue;
        const seen = record.seenController ?? null;
        delete record.seenController; // wire-only field — never persists on a row
        if (seen === null || !('targetName' in record)) continue;
        const current = storedRecords.find((r) => r.name === record.name)?.controller ?? null;
        if (seen !== current) {
            delete record.targetName;
            dropped.push(record.name);
        }
    }
    if (dropped.length) {
        console.error(
            `[campaigns-changedata] PATCH ${key} (${campaign}) dropped stale arm write(s) for: ` +
            `${dropped.join(', ')} — the row's controller changed since the arm was issued ` +
            `(the new controller starts unarmed).`
        );
    }
    return dropped;
}

/**
 * Once-per-round latch guard for the scoped PATCH lane
 * (bug-aov-free-recast-latch-toctou-double-free-heal): `<name>_usedRound` stamp
 * fields carrying the markOncePerTurn record shape { round, activeCreature }
 * (Aura of Vitality free recast, Fortified Health) are a same-field
 * check-then-act ACROSS clients — the 2bdd32eab field-merge protects DIFFERENT
 * fields from clobbering, but two tabs whose mirrors both still read "unlatched"
 * both PATCH the SAME same-round stamp and both commits ride (live: two free
 * 2d6 heals in one round for zero slots, one surviving stamp, zero feedback).
 * The close lives at this shared chokepoint, first-write-wins, exactly like the
 * adjudication-claim and combatSummary baseVersion gates: a record-shaped latch
 * stamp is refused with 409 when the stored stamp already covers its round
 * (`round <= stored.round` — the client gates' own re-arm law is
 * `currentRound > storedRound`, so a fresh legitimate stamp can never trip
 * this), BEFORE storing or publishing anything — the losing client reads the
 * 409 and falls back to its paid lane. Eviction writes (null values, board
 * Clear / rest sweeps) pass; scalar numeric latch fields (the MA-0013
 * monster-reaction `usedRound === round` shape) pass — the guard fires ONLY
 * on the record shape its claim writers produce. The wildcard whole-bucket
 * REPLACE POST stays governed by the owner-accepted last-writer-wins mirror
 * law; only the slice lane the stamp commits ride needs this gate.
 */
function staleRoundLatchStamp(patch, stored) {
    for (const [field, value] of Object.entries(patch)) {
        if (!field.endsWith('_usedRound') || !isPlainRecord(value) || typeof value.round !== 'number') continue;
        const held = isPlainRecord(stored?.[field]) ? stored[field] : null;
        if (held && typeof held.round === 'number' && value.round <= held.round) {
            return { field, round: value.round, heldRound: held.round };
        }
    }
    return null;
}

// PATCH /api/campaigns/:campaign/:key — see the merge doctrine above.
router.patch('/api/campaigns/:campaign/:key', asyncHandler((req, res, next) => {
    const { campaign, key } = req.params;
    if (key === 'log' || key.endsWith('.json')) return next();

    const patch = ('value' in (req.body || {})) ? req.body.value : req.body;
    if (!isPlainRecord(patch)) {
        return res.status(400).json({ error: `PATCH to "${key}" must wrap an object patch in {value:{…}}` });
    }

    const data = characterChangeData.get(campaign);
    if (!isPlainRecord(data?.[key])) {
        return res.status(404).json({
            error: `Cannot PATCH "${key}" — no object stored under this key. ` +
                `Structural writes create the bucket via POST /api/campaigns/${campaign}/${key}.`,
        });
    }

    const staleLatch = staleRoundLatchStamp(patch, data[key]);
    if (staleLatch) {
        console.warn(
            `[campaigns-changedata] Refused stale once-per-round latch stamp on ${key}.${staleLatch.field} (${campaign}): ` +
            `round ${staleLatch.round} vs held round ${staleLatch.heldRound} — the first same-round write already spent ` +
            `the latch (409; the losing client falls back to its paid lane).`
        );
        return res.status(409).json({
            error: 'This once-per-turn benefit was already spent this round in another tab.',
            staleLatch: true,
            field: staleLatch.field,
            heldRound: staleLatch.heldRound,
        });
    }

    // Merge accounting (backlog 2026-11-04 CS, amended 2026-11-21 JII): the
    // old reply said "Data patched successfully" even when EVERY record was
    // skipped — the truth lived only in the server console, so a silently-
    // dropped arming arm was undetectable client-side. The response reports
    // how many named records actually merged (`applied` — a ROWS-lane count:
    // it stays byte-identical for combatSummary and is honest record-merge
    // truth = 0 for a char bucket with no record arrays) and which had no
    // stored match (`skipped`). The JII fix adds `appliedFields`: how many
    // TOP-LEVEL patch fields were actually WRITTEN into the merged bucket
    // (write counts, not diff counts — a field written with an identical
    // value counts; a recursive object merge and a named-records merge each
    // count their top-level key ONCE, never per leaf/record). So a char-
    // bucket PATCH like {value:{currentHitPoints:8}} answers
    // {applied: 0, appliedFields: 1} — the field landed, nothing reads as a
    // lie. Drop detection stays `skipped.length > 0`.
    // Stale arm writes lost to a controller swap/release (dropStaleArmWrites)
    // are named in `staleArmDropped` — same never-silent-success doctrine.
    const staleArmDropped = dropStaleArmWrites(campaign, key, patch, data[key]);
    const merged = lodash.cloneDeep(data[key]);
    const stats = { applied: 0, skipped: [] };
    const appliedFields = mergePatchFields(merged, patch, stats);
    const { skipped } = stats;
    if (skipped.length) {
        console.error(
            `[campaigns-changedata] PATCH ${key} (${campaign}) skipped unmatched record(s): ` +
            `${skipped.join(', ')} — structural writes ride the full POST.`
        );
    }

    // Validators run on the MERGED truth — the same chokepoint the POST lane
    // pays (unregistered keys keep today's passive property scan).
    const validation = validateRuntimeWrite(key, merged, { req, campaign, current: data });
    if (!validation.ok) {
        // Mirror the POST wildcard refusal branch above (cf8c33d7c): every
        // validator refusal on EVERY write lane leaves a named server-log line
        // beside its denied-* SSE moment and persistent write_rejected audit
        // row — denials are PERSISTENT audit, not console-only. 400 body and
        // log payload stay byte-identical to the POST lane.
        console.log(`[${key}] BLOCKED PATCH ${campaign} — ${validation.reason}`);
        // Broadcast the rejection so every client can surface the denied write.
        publish(`denied-${campaign}-${key}`, { key, reason: validation.reason }, campaign);
        // §10.4: denials are PERSISTENT audit — the audit ledger must show
        // what the server refused even after the SSE moment has passed.
        addLogEntry(campaign, {
            type: 'write_rejected',
            origin: 'server-validator',
            key,
            reason: validation.reason,
            description: `Server rejected write to ${key}: ${validation.reason}`,
        });
        return res.status(400).json({ error: validation.reason });
    }
    const storedValue = 'value' in validation ? validation.value : merged;

    characterChangeData.get(campaign)[key] = storedValue;
    markDirty(campaign);

    // Broadcast the FULL merged bucket — adopters never learn a patch lane
    // exists (byte-identical to a full POST echo).
    publish(`change-${campaign}-${key}`, storedValue, campaign);

    res.json({
        message: 'Data patched successfully',
        applied: stats.applied,
        appliedFields,
        skipped,
        staleArmDropped,
    });
}));

// PUT /api/campaigns/:campaign/:key — reserved-key guard only.
// No key has a PUT write lane here (change-data writes ride POST; ".json"
// PUTs are consumed by campaigns-character before this router mounts), so a
// PUT to an unreserved key keeps today's honest 404 byte-identically. The
// reserved spell-overlay key, though, must never shrug at malformed docs with
// an HTML 404 — it gets the same "Overlay save rejected: …" 400 + BLOCKED
// log the POST lane pays (backlog 2026-11-02 BE). A well-formed PUT still
// 404s: nothing persists through this verb, so nothing dishonest is written.
router.put('/api/campaigns/:campaign/:key', asyncHandler((req, res, next) => {
    const { campaign, key } = req.params;
    if (key !== 'spell-overlay') return next();
    const value = 'value' in req.body ? req.body.value : req.body;
    const validation = validateRuntimeWrite(key, value, { req, campaign, current: characterChangeData.get(campaign) });
    if (!validation.ok) {
        console.log(`[${key}] BLOCKED PUT ${campaign} — ${validation.reason}`);
        return res.status(400).json({ error: validation.reason });
    }
    return next();
}));

// GM-only ceremony keys on the wildcard DELETE lane (backlog 2026-12-07 BN,
// owner ruling 2026-12-07): `loot-draft` is the GM loot panel's scratch state —
// its sole eviction writer is useLootHandlers.removeLootDraftKey, mounted only
// under isLocalhost (Initiative.jsx gates the whole InitiativeLoot panel). The
// origin-neutral wildcard DELETE let a LAN visitor silently retire it: the null
// SSE echo lands as a REMOVE on the GM's mounted tab (App.jsx clear-key lane),
// live-wiping the loot editor with zero toast. Reads stay open to every origin
// (the key is shared change-data; only the eviction is GM-gated). Widen this
// set ONLY for keys whose ENTIRE eviction lane is GM-only ceremony state —
// player/GM-shared lanes (own-character buckets, targetEffects, the prompt
// families, travel-*, overlay-adjacent keys, soundOwner's all-tab presence
// lane) must stay open per the shared-table posture.
// Authority check mirrors maps.js isLocalhost (follows the Host header; the
// Vite proxy keeps the real one). Refusals audit through the same
// write_rejected addEntry seam as the maps gm-guard legs.
const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';
const GM_ONLY_DELETE_KEYS = new Set(['loot-draft']);

function refuseGmKeyEviction(req, res, campaign, key) {
    const reason = `Access denied: GM-only feature — "${key}" is GM ceremony state ` +
        'and only the GM may clear it';
    console.log(`[campaigns-changedata] BLOCKED non-localhost DELETE ${req.originalUrl} — GM-only ceremony key "${key}"`);
    // ONE persistent write_rejected row per refusal (maps.js auditWriteRejected
    // doctrine: gm-guard origin, key + verbatim refusal reason, never thrown).
    try {
        addLogEntry(campaign, {
            type: 'write_rejected',
            origin: 'gm-guard',
            key,
            reason,
            description: `Server rejected eviction of ${key}: ${reason}`,
        });
    } catch (e) {
        console.error(`[campaigns-changedata] write_rejected audit append failed for "${key}":`, e);
    }
    res.status(403).json({ error: reason });
}

// DELETE /api/campaigns/:campaign/:key - Remove a key from the change data store
// Honesty fix (backlog 2026-10-30-AO changedata-wildcard-false-success-on-missing-key):
// a key that never existed no longer gets a blanket 200 "deleted successfully" —
// 404 { error } matches every sibling DELETE route (npcs/maps/character/admin).
// Side effects stay byte-identical: the null SSE echo is unconditional (it
// honestly reports the post-request state — key absent — and lets stale local
// copies on other tabs self-heal), and markDirty still fires for a live
// campaign entry exactly as before.
router.delete('/api/campaigns/:campaign/:key', asyncHandler((req, res, next) => {
    const { campaign, key } = req.params;
    if (key === 'log') return next();
    // GM-only ceremony keys refuse non-localhost evictions BEFORE any store
    // touch — nothing is deleted, no null echo is published (a refusal must
    // never fan a REMOVE the write never happened), one audit row names it.
    if (GM_ONLY_DELETE_KEYS.has(key) && !isLocalhost(req)) {
        return refuseGmKeyEviction(req, res, campaign, key);
    }
    let existed = false;
    if (characterChangeData.has(campaign)) {
        const store = characterChangeData.get(campaign);
        existed = Object.prototype.hasOwnProperty.call(store, key);
        delete store[key];
        markDirty(campaign);
    }
    publish(`change-${campaign}-${key}`, null, campaign);

    if (!existed) {
        // A space-bearing key is a character display name that fell through the
        // character wildcard (files live underscored, run BS backlog 2026-12-07)
        // — point at the real filename; unlike keys keep the bare honest copy.
        return res.status(404).json({
            error: `Change-data key not found: ${key}` + characterFileDeletePointer(campaign, key),
        });
    }
    res.json({ message: 'Data deleted successfully' });
}));

export default router;
