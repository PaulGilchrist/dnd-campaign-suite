import { sendSavePrompt } from '../../combat/conditions/savePromptService.js';
import utils from '../../ui/utils.js';
import { getAbilityModifier } from '../../shared/abilityLookup.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { restoreBaseAttackAfterBash } from '../../combat/steps/features/shieldBashBaseAttack.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// Bucket write with drain-to-evict (backlog 2026-11-03 CJ: after a full sweep
// the two aggregate save-prompt keys persisted in change-data as
// `pendingSavePrompts:{}` / `pendingSaveListenerPrompts:[]` — honest rows
// until Admin Clear, but cosmetic dust that the concentration lane never
// leaves: there, the last answered prompt DELETEs its key outright). Every
// lane that can EMPTY one of these buckets writes through here: the last row
// evicts the key entirely (deleteRuntimeKey → server DELETE + null echo →
// applyStoreUpdate removes it on every mounted tab) instead of POSTing
// `{}` / `[]`. Buckets that still hold rows keep the exact broadcast-POST
// behaviour (per-promptId object / id array, 38382ce16).
const SAVE_PROMPT_BUCKETS = new Set(['pendingSavePrompts', 'pendingSaveListenerPrompts']);

export function setSavePromptBucket(campaignName, key, nextValue) {
    if (!SAVE_PROMPT_BUCKETS.has(key)) {
        console.error('[savePrompt] setSavePromptBucket called with a non-bucket key', { key });
        return;
    }
    const isEmpty = Array.isArray(nextValue)
        ? nextValue.length === 0
        : !nextValue || Object.keys(nextValue).length === 0;
    if (isEmpty) {
        deleteRuntimeKey('campaign', key, campaignName);
        return;
    }
    setRuntimeValue('campaign', key, nextValue, campaignName);
}

// No-fallback law (charter Class A — gated.md item 2 / ledger #479, the
// spell-save-DC formula family): PB is a corrupt-absence carrier (derived from
// level, +2..+6 — never 0, never absent). Validate the raw face at the ONE
// site that can see it; a corrupt/missing face is refused LOUDLY — never
// fabricated. Returns the validated PB, or null when the caller must refuse
// honestly. Owner ruling 2026-12-29 (A3): every player SHOULD have a PB, so
// a missing one is a DATA BUG — this loud log is the discoverability
// mechanism an exploration needs to find the corrupt row and fix it properly;
// the callers return the #481 honest NULL, never the retired sentinel-10.
function validatedProficiency(playerStats, label) {
    const prof = Number(playerStats.proficiency);
    if (Number.isInteger(prof) && prof > 0) return prof;
    console.error(`[buildSaveDc] ${label} has a missing or corrupt proficiency — refusing to fabricate a proficiency bonus (derived from level, +2..+6):`, playerStats.name, playerStats.proficiency);
    return null;
}

// The canonical 'spell_save_dc' face: the cached builder DC wins; else recompute
// 8 + spellcasting-mod + validated PB. The `?? CHA` ability face is the pinned
// contract (savePrompt.test.js:152-162 — "uses CHA ability modifier with
// proficiency"); the PB face is Class A-validated (ledger #479) — the retired
// `|| 0` tail is struck; a corrupt face refuses LOUDLY (validatedProficiency
// logs it) + honestly — owner ruling 2026-12-29 (A3): NULL, never the retired
// sentinel-10 (the #481 honest-absence shape).
function resolveSpellSaveDcFace(playerStats, autoType) {
    if (playerStats.spellAbilities?.saveDc != null) {
        return playerStats.spellAbilities.saveDc;
    }
    const prof = validatedProficiency(playerStats, `Spell "${autoType || 'unknown'}"`);
    if (prof == null) return null;
    const spellMod = playerStats.spellAbilities?.modifier ?? getAbilityModifier(playerStats.abilities, 'CHA');
    return 8 + spellMod + prof;
}

export function buildSaveDc(auto, playerStats) {
    // No-fallback law (charter Class A — Batch #481, #2-lane DC-face family):
    // the retired sentinel `return 10` baked a DC-10 no rule authorizes on a
    // missing/corrupt playerStats face. Loud refusal + honest NULL — the caller
    // receives the absence, never a fabricated number (sibling loud-gate idiom:
    // spellPreparationService concentration gate / saveAttackHandler
    // getEmanationRange).
    if (!playerStats) {
        console.error('[buildSaveDc] Refusing to fabricate a save DC — playerStats is null/undefined (corrupt input; no rule authorizes a default DC):', auto?.type);
        return null;
    }
    if (auto.saveDc === 'ability') {
        // No-fallback law (charter Class A — B5-13): the retired `|| 'CON'` tail
        // fabricated a Constitution face for any 'ability' row that named none —
        // silently rolling book-wrong DCs (5e Radiance of the Dawn: 8+CON+prof
        // against the book's 8+WIS+prof; #1233/#1238/#1242 census). Every live
        // producer now AUTHORIZES saveAbility — a typeless row is corrupt-only:
        // refuse LOUDLY with this function's own error-sentinel idiom (:68-69),
        // zero writes (pure computation — nothing to write).
        if (!auto.saveAbility) {
            console.error(`[buildSaveDc] automation "${auto.type || 'unknown'}" declares saveDc 'ability' but authors no saveAbility — refusing to fabricate a CON default.`);
            return 10;
        }
        let ability = auto.saveAbility;
        if (Array.isArray(ability)) ability = ability[0];
        const abilityBonus = getAbilityModifier(playerStats.abilities, ability);
        // No-fallback law (charter Class A — gated item 2 / ledger #479): the
        // retired `|| 0` tail FABRICATED a DC-0-PB term onto a corrupt/absent
        // proficiency — validate-first, loud refusal, never a fabricated
        // number. Owner ruling 2026-12-29 (A3): the refusal is the #481
        // honest-absence shape — validatedProficiency's loud log is the
        // discoverability mechanism; this face returns NULL, never the retired
        // sentinel-10.
        const prof = validatedProficiency(playerStats, `automation "${auto.type || 'unknown'}"`);
        if (prof == null) return null;
        return 8 + abilityBonus + prof;
     }
    if (auto.saveDc === 'spell_save_dc') {
        return resolveSpellSaveDcFace(playerStats, auto.type);
    }
    if (typeof auto.saveDc === 'number') return auto.saveDc;
    // No-fallback law (charter Class A — Batch #481, #2-lane DC-face family):
    // the retired sentinel `return 10` baked a DC-10 no rule authorizes on a
    // no-saveDc/corrupt-saveDc row. Loud refusal + honest NULL — the caller
    // receives the absence, never a fabricated number (sibling loud-gate idiom:
    // spellPreparationService concentration gate / saveAttackHandler
    // getEmanationRange).
    console.error(`[buildSaveDc] Spell "${auto.type || 'unknown'}" has no saveDc defined — refusing to fabricate a DC (expected 'spell_save_dc', 'ability', or a number; no rule authorizes a default DC):`, auto.saveDc);
    return null;
 }

function buildPromptPayload(config) {
    return {
        targetName: config.targetName,
        attackerName: config.attackerName || null,
        saveType: config.saveType || 'CON',
        saveDc: config.saveDc,
        dcSuccess: config.dcSuccess,
        advantage: config.advantage || false,
        disadvantage: config.disadvantage || false,
        condition: config.condition || null,
        // CLA-034: the condition(s) this save is rolled against (e.g. ['frightened']
        // from a Fear Ray) — threaded so conditional_advantage passives can key on
        // the SAVE's own condition instead of unrelated active conditions.
        saveConditions: config.saveConditions || null,
        damageFormula: config.damageFormula || null,
        damageType: config.damageType || null,
        rawDamage: config.rawDamage || 0,
        sourceName: config.sourceName || null,
        secondaryFormula: config.secondaryFormula || null,
        secondaryDamageType: config.secondaryDamageType || null,
        secondaryRawDamage: config.secondaryRawDamage || 0,
        isSpellDamage: config.isSpellDamage === true,
        // Turn-END repeat-save lanes stamp their OWN attributed save_result
        // row; ride the flag into the stored prompt so the consumerless
        // resolution seam (post-reload, chain dead) can honor the opt-out too.
        suppressOutcomeLog: config.suppressOutcomeLog === true,
        // Escape-gate linkage (backlog 2026-12-01 run F): gates whose
        // adjudication RELEASES an owning targetEffect row (currently only
        // the Forcecage teleport-attempt gate — forcecageHandler.js) stamp
        // {effect, target, source} so the consumerless rescue lane can find
        // the te row the dead continuation would have removed and mark it
        // lapsed. Rides the stored prompt key so a REPLAYED prompt after a
        // reload keeps the linkage; lanes without a gate te stay null and
        // are byte-unchanged.
        gateEffect: config.gateEffect || null,
    };
}

function resolveSaveOutcome(promptData, detail) {
    const pd = promptData || {};
    const targetName = pd.targetName || detail.targetName || 'Unknown';
    return {
        // bug-save-result-rows-attribute-character-unknown (2026-11-16 TB): attacker-less
        // self-save lanes (Relentless Rage's CON save, counterSpell, saveOnly
        // refusals — prompts whose config carries attackerName: null) stamped the
        // generic save_result row's characterName with the literal 'Unknown' — a
        // phantom "Unknown" member in every ledger filter/grouping by character.
        // The row owner is now the acting attacker when known, else the save's
        // OWNER (the prompt's targetName — the creature who rolled; the sibling
        // condition-save lanes stamp a real name the same way). The 'Unknown'
        // literal survives only as the last resort when the prompt carries
        // NEITHER attacker nor target — the same token the targetName field
        // already reports for that malformed shape.
        characterName: pd.attackerName || detail.attackerName || targetName,
        targetName,
        saveType: pd.saveType || detail.saveType || 'CON',
        saveDc: pd.saveDc || detail.saveDc || 0,
        success: detail.success,
        roll: detail.roll ?? 0,
        saveBonus: detail.saveBonus ?? 0,
        total: detail.total ?? 0,
        advantage: pd.advantage,
        disadvantage: pd.disadvantage,
        dcSuccess: pd.dcSuccess,
        sourceName: pd.sourceName,
        condition: pd.condition,
        damageFormula: pd.damageFormula,
        damageType: pd.damageType,
        rawDamage: pd.rawDamage,
    };
}

function logSaveOutcome(campaignName, config, detail) {
    const fields = resolveSaveOutcome(config, detail);
    const rollDetail = describeSaveRoll({ roll: fields.roll, saveBonus: fields.saveBonus, total: fields.total, advantage: fields.advantage, disadvantage: fields.disadvantage, success: fields.success, dcSuccess: fields.dcSuccess });

    const description = `${fields.targetName} ${fields.success ? 'succeeded' : 'failed'} ${fields.saveType} save (DC ${fields.saveDc}, ${rollDetail})`;

    const entry = buildSaveResultEntry({
        characterName: fields.characterName,
        targetName: fields.targetName,
        saveDc: fields.saveDc,
        saveType: fields.saveType,
        success: fields.success,
        roll: fields.roll,
        total: fields.total,
        saveBonus: fields.saveBonus,
        description,
        sourceName: fields.sourceName,
        condition: fields.condition,
        damageFormula: fields.damageFormula,
        damageType: fields.damageType,
        rawDamage: fields.rawDamage,
    });

    return addEntry(campaignName, entry).catch((e) => { console.error('[savePrompt] Error logging save result:', e); });
}

// Page-local registry of promptIds whose createSaveListener consumer (the
// parked `.promise` continuation — the Shield Bash rider step, the
// attackRiderHandler feature-row save, poison/secondary-save pipeline
// steps, etc.) is ALIVE on this page. The continuation is a tab-local async
// frame: it cannot survive navigation, so a prompt replayed from the store
// after a reload has NO live consumer anywhere. The save-prompt modal's
// resolution seam consults this registry (resolveConsumerlessSavePrompt) to
// tell "a local chain will write the outcome rows" from "the chain died with
// the previous page — write honest rows here".
const liveSaveListenerIds = new Set();

// Modal-family arms (the AoE save-picker chains: SaveAttackAoeModal's PC
// prompts and the condition modals consuming issuePlayerSavePrompt) stamp
// their promptIds into the campaign's pendingSaveListenerPrompts book but do
// NOT run createSaveListener — their live consumer is a page-local
// `save-result`/`save-dismissed` React listener. Without registry membership
// the SavePromptModal Done/Dismiss seam could not see that chain and stamped
// a phantom "resolved after a page reload" save_lapsed pair beside the real
// damage application (bug-aoe-live-save-stamped-reload-lapse). These two
// exports let the listener-owning effects mark the prompts live for exactly
// as long as their listener is mounted — the same register-on-arm /
// clear-on-detach discipline as the registry maintenance inside
// createSaveListener, so resolveConsumerlessSavePrompt no-ops on a same-page
// live chain and keeps writing the honest lapse pair only after a reload
// (fresh page, empty registry) or a genuinely detached consumer.
//
// CROSS-TAB liveness (bug-save-lapsed-false-attribution-family item 1): the
// page-local registry above cannot be seen by a peer tab, and the modal family
// never books an armed pendingSavePrompts row — so the ownerTab marker the
// createSaveListener family projects has NO modal-family counterpart, and a
// cross-tab answer (the realistic flow: the GM casts, the PLAYER answers on
// their own device) stamped the consumerless lapse pair beside the peer
// modal's real application. The fix mirrors the ownerTab marker shape exactly:
// a per-page-load OWNER_TAB_TOKEN stamped onto a CAMPAIGN-level book at
// registerLiveSaveListener (the listener's mount seam), removed at
// unregisterLiveSaveListener (unmount/drain), and stripped for this page's
// entries by the SAME pagehide keepalive sweep that strips the ownerTab
// markers (evictOwnSaveListenerLivenessMarkers). resolveConsumerlessSavePrompt
// consults it via isForeignLiveSaveListener and stands down on a foreign live
// stamp — ONE event-driven liveness lane for both families, not a parallel
// architecture. The genuine reload-lapse leg is preserved: a closed/reloaded
// producer's pagehide sweep removes its stamps, so a later answer finds no
// foreign marker and still writes the honest reload-worded lapse pair.
export const SAVE_LISTENER_LIVENESS_KEY = 'pendingSaveListenerLiveness';

// promptId -> campaignName for the modal-listener liveness stamps THIS page
// holds (drives the unregister unstamp + the pagehide sweep's campaign list).
const modalListenerStamps = new Map();

// Liveness-book writer. Deliberately does NOT drain-to-evict (the
// setSavePromptBucket idiom the two aggregate save-prompt books use): for THIS
// book an empty `{}` IS the semantically correct state — isForeignLiveSaveListener
// reads `{}[promptId]` → undefined → false → "no live listener, do not stand
// down" — so an emptied book is honest, not stale dust (unlike the accumulating
// prompt-row `{}` the 2026-11-03 CJ drain-to-evict law addressed). It also keeps
// the hot unregister path off the store-lane eviction dependency (deleteRuntimeKey),
// which the broad modal-test useRuntimeState mock surface does not provide.
function writeListenerLivenessBook(campaignName, nextValue) {
    setRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, nextValue, campaignName);
}

export function registerLiveSaveListener(promptId, campaignName) {
    if (!promptId) return;
    liveSaveListenerIds.add(promptId);
    if (!campaignName) {
        console.error('[savePrompt] registerLiveSaveListener called without a campaignName — the cross-tab liveness marker cannot be stamped (this prompt is blind to peer-tab modal consumers):', promptId);
        return;
    }
    const book = { ...(getRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, campaignName) || {}) };
    book[promptId] = OWNER_TAB_TOKEN;
    writeListenerLivenessBook(campaignName, book);
    modalListenerStamps.set(promptId, campaignName);
    armSaveListenerLivenessEviction();
}

export function unregisterLiveSaveListener(promptId) {
    if (!promptId) return;
    liveSaveListenerIds.delete(promptId);
    const campaignName = modalListenerStamps.get(promptId);
    if (campaignName === undefined) return;
    modalListenerStamps.delete(promptId);
    const book = { ...(getRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, campaignName) || {}) };
    delete book[promptId];
    writeListenerLivenessBook(campaignName, book);
}

// Cross-tab liveness read for the modal family (bug-save-lapsed-false-
// attribution-family item 1): true when the campaign-level listener-liveness
// book holds a stamp for this promptId from a DIFFERENT page — a peer-tab
// modal listener owns the prompt and will consume the answer. Every
// consumerless consult runs AFTER the page-local registry check, so an own-
// page stamp never reaches this read as "foreign".
export function isForeignLiveSaveListener(promptId, campaignName) {
    if (!promptId || !campaignName) return false;
    const book = getRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, campaignName) || {};
    const token = book[promptId];
    return Boolean(token && token !== OWNER_TAB_TOKEN);
}

// Registry read for the durable replayed-save apply side
// (savePromptConsequence.js): true while a same-page consumer chain owns
// this promptId — the mounted lane applies its own outcome and the replayed
// apply side must not fire beside it.
export function hasLiveSaveListener(promptId) {
    return liveSaveListenerIds.has(promptId);
}

// Cross-tab liveness signal for the consumerless stand-down (backlog
// 2026-11-18 NB: the two-tab answer face must not claim "after a page
// reload" when nothing reloaded; bug-symbol-cross-tab-false-save-lapsed:
// it must not claim "effect not applied" when a live peer is about to apply
// it). liveSaveListenerIds above is PAGE-LOCAL — the resolving page cannot
// see a peer tab's registry. The truthful cross-tab projection: every
// createSaveListener arm stamps an owner-tab token onto its
// pendingSavePrompts row (a per-page-load random token — a reload/closed
// page can never re-present its dead token), and the owning page STRIPS its
// own markers via a keepalive POST on `pagehide` (unload/navigation/close —
// the only page-lifecycle event with no wall-clock component; no game
// timer). So at resolve time: a FOREIGN live token on the armed row ⇒ the
// producer chain is parked on a LIVE peer page ⇒ resolveConsumerlessSavePrompt
// STANDS DOWN (the peer's chain or mounted modal consumes the answer through
// the redispatch lane and writes the outcome rows — a lapse row stamped here
// would contradict them); no token (pagehide-stripped by a reload/close, or
// an older book producer that never stamps) ⇒ the chain genuinely died with
// its page ⇒ the honest reload-worded lapse pair rides. Residual edge: a
// hard crash/kill skips pagehide, leaving a stale marker — an accepted
// lean-signal limit (the marker is the ONLY event-driven death signal the
// architecture has; never a wall-clock guess), under which the lane stands
// down silently instead of stamping a claim the dead page cannot honor.
const OWNER_TAB_TOKEN = `tab-${Math.random().toString(36).slice(2, 10)}`;

// promptId -> campaignName for the arms THIS page owns and has not yet
// resolved/dismissed; drives the pagehide marker-strip sweep below.
const ownedListenerPromptIds = new Map();
let saveListenerLivenessEvictArmed = false;

function armSaveListenerLivenessEviction() {
    if (saveListenerLivenessEvictArmed) return;
    saveListenerLivenessEvictArmed = true;
    window.addEventListener('pagehide', evictOwnSaveListenerLivenessMarkers);
}

function evictOwnSaveListenerLivenessMarkers() {
    if (ownedListenerPromptIds.size === 0 && modalListenerStamps.size === 0) return;
    // The union covers BOTH marker families: createSaveListener arms (the
    // ownerTab markers on pendingSavePrompts rows) and modal-listener stamps
    // (the liveness book) — a dying page must strip every marker it placed.
    const campaigns = new Set([...ownedListenerPromptIds.values(), ...modalListenerStamps.values()]);
    for (const campaignName of campaigns) {
        const pending = getRuntimeValue('campaign', 'pendingSavePrompts') || {};
        const next = {};
        let stripped = false;
        for (const [id, entry] of Object.entries(pending)) {
            if (entry && entry.ownerTab === OWNER_TAB_TOKEN) {
                const clone = { ...entry };
                delete clone.ownerTab;
                next[id] = clone;
                stripped = true;
            } else {
                next[id] = entry;
            }
        }
        // Unload-resilient direct write: the page's store lane is dying with
        // it, so this mirrors setRuntimeValue's campaign-key wildcard POST
        // shape exactly (server cache update + SSE echo to every peer) but
        // with keepalive so the strip survives navigation — a peer must see
        // the marker GONE once this page is gone.
        if (stripped) {
            fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/pendingSavePrompts`, {
                method: 'POST',
                mode: 'cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ value: next }),
                keepalive: true,
            }).catch((e) => { console.error('[savePrompt] Error stripping save-listener liveness marker on unload:', e); });
        }
        // Modal-family liveness stamps: strip THIS page's entries (its token)
        // from the liveness book so a peer's consumerless lane no longer sees
        // a foreign live stamp from a page that is gone (the genuine
        // reload-lapse leg — bug-save-lapsed-false-attribution-family item 1).
        const liveness = getRuntimeValue('campaign', SAVE_LISTENER_LIVENESS_KEY, campaignName) || {};
        const nextLiveness = {};
        let livenessStripped = false;
        for (const [id, token] of Object.entries(liveness)) {
            if (token === OWNER_TAB_TOKEN) {
                livenessStripped = true;
            } else {
                nextLiveness[id] = token;
            }
        }
        if (livenessStripped) {
            fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${SAVE_LISTENER_LIVENESS_KEY}`, {
                method: 'POST',
                mode: 'cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ value: nextLiveness }),
                keepalive: true,
            }).catch((e) => { console.error('[savePrompt] Error stripping modal-listener liveness marker on unload:', e); });
        }
    }
}

export function createSaveListener(campaignName, config) {
    const promptId = utils.guid();
    liveSaveListenerIds.add(promptId);
    armSaveListenerLivenessEviction();
    ownedListenerPromptIds.set(promptId, campaignName);

    const payload = buildPromptPayload(config);

    const pendingSaves = getRuntimeValue('campaign', 'pendingSavePrompts') || {};
    pendingSaves[promptId] = { promptId, campaignName, ...payload, ownerTab: OWNER_TAB_TOKEN };
    setRuntimeValue('campaign', 'pendingSavePrompts', pendingSaves, campaignName);

    const listenerPrompts = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || []; // fix#339 (#1520-family): read/write symmetric channel vocabulary per fix#153/#198 — reader is arity-2 (useRuntimeState.js:63), scope = SSE-mirrored active-campaign store until #1520
    listenerPrompts.push(promptId);
    setRuntimeValue('campaign', 'pendingSaveListenerPrompts', listenerPrompts, campaignName);

    sendSavePrompt(campaignName, { promptId, ...payload });

    const promise = new Promise((resolve) => {
        const handler = (event) => {
            if (event.detail.promptId !== promptId) return;
            liveSaveListenerIds.delete(promptId);
            ownedListenerPromptIds.delete(promptId);
            window.removeEventListener('save-result', handler);
            window.removeEventListener('save-dismissed', onDismissed);
            // Spread before deleting (playbook §41): in-place mutation of the
            // stored reference made setRuntimeValue's valuesEqual(new===old)
            // skip the broadcast POST, leaving a stale row server-side.
            const saves = { ...(getRuntimeValue('campaign', 'pendingSavePrompts') || {}) };
            delete saves[promptId];
            setSavePromptBucket(campaignName, 'pendingSavePrompts', saves);
            resolve(event.detail);
         };
        window.addEventListener('save-result', handler);
        // Dismiss detaches the save-result listener WITHOUT resolving the
        // promise (dismiss-softlock family, 2026-11-05): before this, every
        // dismissed prompt leaked `handler` on window forever, and a stray
        // late echo for the swept promptId could resurrect a phantom
        // resolution. Fire-and-forget `.promise` consumers keep the original
        // never-resolves doctrine untouched.
        //
        // GT-d=B (lane GY, owner ruling 2026-11-30) — OPT-IN dismissal
        // channel: `config.resolveOnDismiss` arms an explicit dismissed
        // outcome ({ dismissed: true }) for the ONE lane that ruled dismissal
        // IS the answer (Forcecage teleport-attempt gate: declining the
        // adjudication abandons the attempt — an indefinite park is NOT the
        // accepted doctrine there). The channel does not exist without the
        // flag: every other createSaveListener consumer keeps the byte-
        // identical never-resolves doctrine (they read a falsy `success` as
        // "save failed → apply damage" — the modal comment in SavePromptModal
        // handleDismiss says so explicitly, ~80 census sites).
        const onDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            liveSaveListenerIds.delete(promptId);
            ownedListenerPromptIds.delete(promptId);
            window.removeEventListener('save-dismissed', onDismissed);
            window.removeEventListener('save-result', handler);
            if (config.resolveOnDismiss === true) {
                resolve({ dismissed: true, promptId });
            }
        };
        window.addEventListener('save-dismissed', onDismissed);
     });

    const saveResultPromise = promise.then(async (detail) => {
        // An opt-in dismissed resolution (resolveOnDismiss) is NOT a rolled
        // save: write ZERO generic save_result rows — the lane stamps its own
        // refusal row (GT-d=B; a fabricated roll byte for an un-rolled save
        // would corrupt the ledger).
        if (detail?.dismissed === true) return detail;
        // Lanes that stamp their OWN attributed save_result row (the turn-END
        // repeat-save family) opt out of the generic row here — one roll, one
        // save_result row (bug-save-result-rows-attribute-character-unknown:
        // the generic row + the lane's provenance row used to double-stamp).
        // Default undefined = every other lane's single-row behavior unchanged.
        if (config.suppressOutcomeLog !== true) {
            await logSaveOutcome(campaignName, config, detail);
        }
        return detail;
    });

    saveResultPromise.finally(() => {
        const saves = { ...(getRuntimeValue('campaign', 'pendingSavePrompts') || {}) };
        delete saves[promptId];
        setSavePromptBucket(campaignName, 'pendingSavePrompts', saves);
    });

    return { promptId, promise: saveResultPromise };
}

// NPC auto-resolve lane (cast-time producer-rolled saves — Animal Friendship,
// banishment, compulsion, crown of madness, dominate, imprisonment and the
// charm lane): mirrors the shipped Blindness/Deafness handleApplyOverride
// isNpc law (run AG witness: the NPC branch resolves SYNCHRONOUSLY with NO
// save prompt at all). The previous createSaveListener + immediate local
// `save-result` dispatch pairing armed the full prompt state (savePrompt
// arrival key, pendingSavePrompts/pendingSaveListenerPrompts books,
// saveResult booking) for a save the handler had ALREADY adjudicated: the
// SSE echo mounted SavePromptModal ~300 ms after the producer's page-local
// dispatch had resolved the chain, so an adjudicated save dwelled fully
// interactive with Roll Save/Dismiss — inviting a second, contradictory
// adjudication contradicting the applied state (bug-animal-friendship-npc-
// saveroll-prompt-mounts-stale-after-auto-resolve) — and the book's
// arm→evict→self-echo-reseed interleave raced a DELETE against a vanished
// key (the per-cast 404 console line). Nothing is armed here: no arrival
// key, no books, no result booking (every shared state of a prompt is for
// coordinating a pending answer — this save has none). Only the generic
// save_result outcome row rides, byte-identical to the one the live chain's
// saveResultPromise writes. The returned shape matches createSaveListener
// ({ promptId, promise }) so producers keep one awaited flow.
export function createAutoResolvedSave(campaignName, config, saveResult) {
    const detail = {
        promptId: null,
        targetName: config.targetName,
        saveType: config.saveType || 'CON',
        saveDc: config.saveDc,
        success: saveResult.success,
        roll: saveResult.roll,
        total: saveResult.total,
        saveBonus: saveResult.bonus,
        rawRolls: saveResult.rawRolls,
    };
    // Resolves on a microtask, and the outcome row logs BEFORE the promise
    // settles — the same ordering the live chain had: arm-time rows issued
    // synchronously after createSaveListener (the ability_use cast row) land
    // BEFORE the generic save_result row, and the consumer's post-await
    // lane rows land after it.
    const promise = Promise.resolve().then(async () => {
        if (config.suppressOutcomeLog !== true) {
            await logSaveOutcome(campaignName, config, detail);
        }
        return detail;
    });
    return { promptId: null, promise };
}

// Dismiss hygiene (backlog 2026-11-03 save-prompt-queue-dismiss-orphan):
// createSaveListener registers the promptId in the campaign pendingSavePrompts
// bucket (and pendingSaveListenerPrompts). Those rows are only pruned by the
// save-result resolution path — a DISMISSED save never resolves its `.promise`
// (the queue's un-rolled Dismiss broadcasts a separate `save-dismissed` event
// instead, 2026-11-05, which only detaches listeners and lets modal
// producers opt into a refusal outcome — resolving with a falsy success
// would read as "save failed → damage" to the fire-and-forget consumers),
// so nothing else swept them and every ghost prompt leaked an orphan row
// the Admin clear had to keep absorbing. Dismiss drops the prompt from both
// buckets itself — surviving rows write through the broadcast-POST, the FINAL
// row evicts its bucket key outright (drain-to-evict, setSavePromptBucket) — so
// peers and server truth match the drained UI and no `{}` / `[]` dust
// outlives the queue. Idempotent: absent ids write nothing (no pointless
// POST/DELETE churn).
export function dropPendingSavePrompt(campaignName, promptId) {
    if (!promptId) return;
    const saves = getRuntimeValue('campaign', 'pendingSavePrompts') || {}; // fix#339 (#1520-family): read/write symmetric channel vocabulary per fix#153/#198
    if (Object.prototype.hasOwnProperty.call(saves, promptId)) {
        const nextSaves = { ...saves };
        delete nextSaves[promptId];
        setSavePromptBucket(campaignName, 'pendingSavePrompts', nextSaves);
    }
    const listenerIds = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || []; // fix#339 sibling read
    if (Array.isArray(listenerIds) && listenerIds.includes(promptId)) {
        setSavePromptBucket(campaignName, 'pendingSaveListenerPrompts', listenerIds.filter(id => id !== promptId));
    }
}

// True when the armed row's owner-tab marker belongs to a DIFFERENT page —
// the producer chain is parked on a LIVE peer page (the marker equals this
// page's token only when THIS page armed the prompt; a reloaded/closed
// producer stripped its marker on pagehide, so no marker means a dead chain).
function isProducerParkedOnLivePeer(armedRow) {
    return Boolean(armedRow && armedRow.ownerTab && armedRow.ownerTab !== OWNER_TAB_TOKEN);
}

// True when the armed row's owner-tab marker is THIS page's OWN live token —
// THIS page armed the prompt and its consumer was closed on a live page (the
// registry is empty by the time the consumerless lane runs). The lapse copy
// must attribute the closure to this page, never to a reload (item 2).
function isOwnLiveProducer(armedRow) {
    return Boolean(armedRow && armedRow.ownerTab === OWNER_TAB_TOKEN);
}

// Consumerless resolution (bug-shieldbash-save-resolved-after-reload-is-a-dead-end):
// a save prompt REPLAYS after a tab reload (SSE snapshot law — savePrompt-*
// keys remount as overlays by design) and the modal answers it honestly, but
// the createSaveListener continuation that normally consumes the local
// `save-result` dispatch — the Shield Bash rider chain, the attackRiderHandler
// feature-row save, the poison/secondary post-damage steps, the turn-END
// repeat-save roller — is a page-local async frame that died with the previous
// page. Without this lane the resolution was a silent dead end: no
// `save_result` row, no outcome row (the "must make a STR saving throw" row
// dangled as the last trace), no chooser could ever mount, and the FT-082
// `_shieldBashBaseAttack` stash + campaign `lastAttack` clobber stayed
// unrestored. When the resolved prompt is still a listener-family row (in
// pendingSaveListenerPrompts — stamped by BOTH createSaveListener and the
// modal family's issuePlayerSavePrompt) AND no live consumer exists on this
// page, write the honest pair — the generic `save_result` row (unless the
// lane opted out via suppressOutcomeLog) plus a `save_lapsed` audit row naming
// the lapsed effect — and run the FT-082 stash restore store-side (self-
// guarded: byte-inert no-op unless the attacker's Shield Bash stash dangles).
// The stand-down signals differ per family: the createSaveListener family
// carries an armed pendingSavePrompts row with the ownerTab marker; the modal
// family has NO armed row and projects liveness through the campaign-level
// listener-liveness book (isForeignLiveSaveListener).
// The rules outcome genuinely cannot be applied (no chain to mount the
// chooser) so the copy says LAPSED, never "applied". Called by the modal
// BEFORE its `save-result`/`save-dismissed` dispatch so the live-consumer read
// races nothing; on a same-page live chain the registry check no-ops it,
// keeping every live lane byte-unchanged. The same stand-down extends
// CROSS-TAB (bug-symbol-cross-tab-false-save-lapsed): a foreign live
// owner-tab marker on the armed row — the producer chain parked on a LIVE
// peer page — no-ops the lane too, because the peer's chain/modal consumes
// the answer and writes the outcome rows; a lapse row beside that
// application would contradict it.
export function resolveConsumerlessSavePrompt(campaignName, prompt, detail) {
    const promptId = prompt?.promptId;
    if (!promptId) return;
    if (liveSaveListenerIds.has(promptId)) return;
    const listenerIds = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || [];
    if (!Array.isArray(listenerIds) || !listenerIds.includes(promptId)) return;
    // Cross-tab liveness read (bug-symbol-cross-tab-false-save-lapsed): the
    // armed row's owner-tab marker (createSaveListener stamp, stripped by the
    // owner's pagehide) says whether the producer chain is parked on a LIVE
    // peer page or died with its navigation. A FOREIGN live marker is the
    // same "a live consumer owns this prompt" proof the page-local registry
    // early-return above gives for the same-page case — the peer's parked
    // chain (or its mounted modal, e.g. SymbolTriggerModal) consumes the
    // answer through the redispatch lane and writes the outcome rows itself.
    // This lane is the CONSUMERLESS rescue, so it stands down here exactly
    // as the registry check does: stamping the lapse pair beside a live
    // peer's real application wrote a row asserting the opposite of what
    // happened ("effect not applied, no chooser available" next to the
    // verdict + damage). Read BEFORE any dropPendingSavePrompt sweep (both
    // modal call sites resolve first, drop after).
    const pendingSaves = getRuntimeValue('campaign', 'pendingSavePrompts', campaignName) || {};
    const armedRow = pendingSaves[promptId];
    if (isProducerParkedOnLivePeer(armedRow)) return;
    // Modal-family cross-tab stand-down (bug-save-lapsed-false-attribution-
    // family item 1): the modal family (issuePlayerSavePrompt) books into
    // pendingSaveListenerPrompts but NEVER an armed pendingSavePrompts row, so
    // the ownerTab check above cannot fire for it. The campaign-level
    // listener-liveness book (the SAME marker shape — stamped at
    // registerLiveSaveListener, stripped by the same pagehide sweep) is its
    // stand-down signal: a foreign live stamp means a peer-tab modal listener
    // owns the prompt and will consume the answer + write the outcome rows —
    // stamping the lapse pair here would contradict them.
    if (isForeignLiveSaveListener(promptId, campaignName)) return;
    // Own-page consumer-closed attribution (item 2): an OWN live ownerTab
    // marker with an empty registry means THIS page armed the prompt and its
    // consumer (e.g. the SymbolTriggerModal) was CLOSED on a live page — not
    // lost to a reload. The lapse copy must tell that truth; the "page reload"
    // attribution would be false (no reload occurred).
    const ownLiveProducer = isOwnLiveProducer(armedRow);
    if (detail && prompt.suppressOutcomeLog !== true) {
        logSaveOutcome(campaignName, prompt, detail);
    }
    logSaveLapsed(campaignName, prompt, detail != null, ownLiveProducer);
    // Lapsed-gate advisory (backlog 2026-12-01 run F): when the resolved
    // roll WON the escape but the continuation that would have released the
    // owning te row died with the page, the badge must not keep reading as
    // "awaiting adjudication" — stamp a purely informational advisory on the
    // gate te row the linkage points at. Rolled-SUCCESS branch only: a lost
    // save (or an un-rolled Dismiss) leaves the effect correctly armed, so
    // nothing is stamped there. No log rows, no timers, no sweep marker —
    // the advisory rides the te row and is cleared only when that row is
    // removed or replaced (class-5 manual-GM doctrine). A live same-page
    // chain never reaches here (registry early-return above), so the normal
    // adjudication face stamps nothing.
    if (detail && detail.success === true) {
        stampLapsedGateAdvisory(campaignName, prompt);
    }
    if (prompt.attackerName) {
        restoreBaseAttackAfterBash({ name: prompt.attackerName }, campaignName)
            .catch((e) => { console.error('[savePrompt] Error restoring lapsed-rider base attack:', e); });
    }
}

// Advisory flag value stamped onto an owning te row (canonical hint copy
// lives with the te registry: targetEffectDefinitions.js
// getEffectAdvisoryCopy). Absent/unknown te row (already released by a peer
// resuming its chain, or GM-removed) ⇒ no write — the advisory never
// resurrects a row.
const TE_ADVISORY_SAVE_LAPSED = 'save_lapsed';

function stampLapsedGateAdvisory(campaignName, prompt) {
    const gate = prompt.gateEffect;
    if (!gate || !gate.effect || !gate.target) return;
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (!Array.isArray(stored) || stored.length === 0) return;
    let stamped = false;
    const next = stored.map(te => {
        if (!te || te.effect !== gate.effect || te.source !== gate.source) return te;
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        if (teTarget !== gate.target || te.advisory === TE_ADVISORY_SAVE_LAPSED) return te;
        stamped = true;
        return { ...te, advisory: TE_ADVISORY_SAVE_LAPSED };
    });
    if (stamped) writeTargetEffectsBucket(next, campaignName);
}

// Lapsed-resolution audit row (save_dismissed idiom, b0f315161 family): the
// un-rolled branch mirrors the dismissal refusal copy; the rolled branch says
// the roll was recorded (its `save_result` row rides above) but the waiting
// effect lapsed — never a silent void. Attribution branches on the liveness
// read resolveConsumerlessSavePrompt already made:
//  • ownLiveProducer (the armed row carries THIS page's live ownerTab marker
//    and the registry is empty): the consumer was CLOSED on a live page — the
//    copy says so and asserts NO reload (bug-save-lapsed-false-attribution-
//    family item 2 — the old reload-worded copy was a false attribution here);
//  • otherwise (no marker — pagehide-stripped by a reload/close, or a
//    never-stamping older producer): the chain genuinely died with its page
//    and the reload-worded copy rides byte-identical.
// The foreign-live cases never reach this row — both stand down upstream
// (bug-symbol-cross-tab-false-save-lapsed + the modal-family liveness book).
function logSaveLapsed(campaignName, prompt, rolled, ownLiveProducer) {
    const targetName = prompt.targetName || 'Unknown';
    const saveType = prompt.saveType || 'CON';
    const saveDc = prompt.saveDc ?? 0;
    const against = prompt.sourceName ? ` against ${prompt.sourceName}` : '';
    const awaiting = prompt.sourceName || 'pending effect';
    const description = ownLiveProducer
        ? (rolled
            ? `${targetName}'s ${saveType} save (DC ${saveDc})${against} was resolved after the ${awaiting} awaiting it was closed on this page — the effect chain lapsed without a reload (effect not applied, no chooser available).`
            : `${targetName}'s ${saveType} save (DC ${saveDc})${against} was dismissed after the ${awaiting} awaiting it was closed on this page — the effect chain lapsed without a reload (no effect).`)
        : (rolled
            ? `${targetName}'s ${saveType} save (DC ${saveDc})${against} was resolved after a page reload — the ${awaiting} awaiting it lapsed with the lost page (effect not applied, no chooser available).`
            : `${targetName}'s ${saveType} save (DC ${saveDc})${against} was dismissed after a page reload before rolling — the ${awaiting} lapsed with the lost page (no effect).`);
    return addEntry(campaignName, {
        type: 'automation',
        automationType: 'save_lapsed',
        automationDetail: 'save_lapsed',
        characterName: prompt.attackerName || targetName,
        abilityName: prompt.sourceName || 'Saving throw',
        targetName,
        saveDc,
        saveType,
        reason: ownLiveProducer
            ? (rolled
                ? 'save resolved after its chooser was closed on this page — awaiting effect chain lapsed (no reload)'
                : 'save dismissed after its chooser was closed on this page — awaiting effect chain lapsed (no reload)')
            : (rolled
                ? 'save resolved after page reload — awaiting effect chain lost'
                : 'save dismissed after page reload before rolling — awaiting effect chain lost'),
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[savePrompt] Error logging lapsed save:', e); });
}

// Dismiss-hygiene log row (save-dismissed sweep family, 2026-11-05): every
// modal-parking producer that opts into `save-dismissed` must leave an honest
// campaign-log trace when the GM abandons an un-rolled prompt — same row
// vocabulary as saveOnlyHandler/CharReactions (`automation` +
// automationDetail 'save_dismissed', zero fabricated roll rows). Sites with
// their own refusal helper (DivineSparkModal's refuse(), saveOnlyRefusal)
// keep logging through it; this is the shared home for the sites that have
// none.
export function logSaveDismissed(campaignName, { casterName, abilityName, targetName, saveDc, saveType, logPrefix }) {
    return addEntry(campaignName, {
        type: 'automation',
        automationType: 'save_dismissed',
        automationDetail: 'save_dismissed',
        characterName: casterName,
        abilityName,
        targetName,
        saveDc,
        saveType,
        reason: 'save was dismissed — no effect',
        description: `${targetName}'s ${saveType} save (DC ${saveDc}) against ${abilityName} was dismissed before rolling — no effect.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`${logPrefix || '[savePrompt]'} Error logging dismissed save:`, e); });
}

// ─────────────────────────────────────────────────────────────────────────
// fixpass#871 (owner ruling :1127 BATCH 4 — external-stranding fleet): the
// shared DETECTOR seam of the fixpass#816 retire-echo honest-exit idiom.
//
// The defect class: the admin-clear / campaign-DELETE lanes null-echo every
// live savePrompt-* key BEFORE the wipe (campaigns-admin.js
// publishPromptRetireEchoes), and SavePromptModal retires its queued prompt
// on that echo SILENTLY (handleEvent's cleared branch — no save-result /
// save-dismissed dispatch reaches the producer). Every modal that parks a
// pendingPrompts row on the result lane therefore stranded on
// "Waiting for save roll..." with NO exit (the #816/#744 stranding face).
//
// The landed #816 shape detects the echo per producer and exits honestly
// through the FILE'S OWN refusal path: refuse-drain (refusal row + per-prompt
// log row) + the clearedExternally terminal Cancel-only face (the
// zero-progress doctrine gates Retry off) + the once-per-face synchronous
// claim gate. The parse + match below is the shared half of that shape — one
// canonical detector for the fleet; each producer keeps its own exit
// vocabulary. The ORIGINAL #816 site is no longer a reference for it: #816
// first landed as ElementalAttunementModal's LOCAL copy, but fixpass#1058
// rewrote that modal into the book-true self-imbue activation (no save
// prompt, no retire lane — the local copy is gone), so this shared seam and
// its live producers ARE the fleet's canonical shape.
//
// Falsifier law (the #816 pin): a NORMAL resolve/dismiss can never
// false-positive here. SavePromptModal's submitResultAndClear dispatches
// save-result/save-dismissed SYNCHRONOUSLY (:375) BEFORE its clearPrompt
// DELETE (:393) publishes the cleared-key echo — the pending row is already
// drained (and the detecting handler re-rendered against the drained queue)
// when the echo arrives, so the membership check misses. The bare-target
// legacy key shape never matches: the producer fleet emits ONLY the
// per-promptId '<Target>-<promptId>' shape (savePromptService.js
// savePromptKey), and matching it is the one canonical shape (no-legacy).
// ─────────────────────────────────────────────────────────────────────────

// Parses the SSE cleared-key echo shape `change-<campaign>-savePrompt-<suffix>`
// with data null. Returns the key suffix, or null for ANY other event: value
// echoes (an arm/resolve — never a retire), other key families (concentration/
// deathSave/savePromptCleared), foreign campaigns, malformed shapes.
export function parseRetiredSavePromptEcho(event, campaignName) {
    if (!event || event.data !== null || typeof event.key !== 'string') return null;
    const prefix = `change-${campaignName}-savePrompt-`;
    if (!event.key.startsWith(prefix)) return null;
    return event.key.slice(prefix.length) || null;
}

// The pending match: the parked prompt whose '<targetName>-<promptId>' key
// the retired suffix names (the ONLY key shape the save-prompt producer fleet
// emits), or null. The membership check IS the falsifier — a prompt already
// drained by a normal resolve/dismiss never matches.
export function findPendingSavePromptByKeySuffix(pendingPrompts, keySuffix) {
    if (!Array.isArray(pendingPrompts) || !keySuffix) return null;
    return pendingPrompts.find(p => p && `${p.targetName}-${p.promptId}` === keySuffix) || null;
}

// Neutral result row for a save REFUSED by an external campaign clear/delete
// — the fleet twin of the shared dismissedNoEffectResult drain shape
// (AreaEffectSaveFlow.utils.js) with a `refused` flag: each face renders an
// honest "Save refused — no effect" line (checking `refused` ahead of
// `dismissed`/`success`) and the row counts toward the all-resolved gate so
// the modal drains instead of stranding. The #816 row shape, now the fleet's
// canonical factory: ElementalAttunementModal's original local copy was
// deleted with its fabricated save lane (fixpass#1058) — the queue-draining
// faces import this shared export instead of keeping local twins.
export function refusedNoEffectResult(targetName) {
    return { targetName, success: true, refused: true, roll: null, total: 0, saveBonus: 0 };
}

// External-clear refusal log row (the save_refused sibling of the
// save_dismissed row above): a prompt retired by the GM's clear/delete was
// NEVER rolled and NEVER adjudicated — zero fabricated roll rows, zero
// fabricated outcomes. The per-prompt durable record of the refuse-drain;
// the once-per-face aggregate disclosure row rides with each producer (its
// feature-specific tail).
export function logSaveRefusedExternally(campaignName, { casterName, abilityName, targetName, saveDc, saveType, logPrefix }) {
    return addEntry(campaignName, {
        type: 'automation',
        automationType: 'save_refused',
        automationDetail: 'save_refused',
        characterName: casterName,
        abilityName,
        targetName,
        saveDc,
        saveType,
        reason: 'save prompt retired by an external campaign clear/delete — no effect',
        description: `${targetName}'s ${saveType} save (DC ${saveDc}) against ${abilityName} was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied — no damage written.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`${logPrefix || '[savePrompt]'} Error logging refused save:`, e); });
}

function describeSaveRoll({ roll, saveBonus, total, advantage, disadvantage, success, dcSuccess }) {
    let rollDetail = `rolled ${roll}${saveBonus !== 0 ? ' +' + saveBonus : ''} = ${total}`;
    if (advantage && disadvantage) {
        rollDetail += ' (advantage & disadvantage cancel)';
    } else if (advantage) {
        rollDetail += ' (advantage)';
    } else if (disadvantage) {
        rollDetail += ' (disadvantage)';
    }
    if (success && dcSuccess !== undefined && dcSuccess !== null) {
        const successLabel = dcSuccess === 0 ? 'none' : (dcSuccess === 0.5 ? 'half' : 'full');
        rollDetail += ` — ${successLabel} success`;
    }
    return rollDetail;
}

function buildSaveResultEntry({ characterName, targetName, saveDc, saveType, success, roll, total, saveBonus, description, sourceName, condition, damageFormula, damageType, rawDamage }) {
    const entry = {
        type: 'save_result',
        characterName,
        targetName,
        saveDc,
        saveType,
        success,
        roll,
        total,
        saveBonus,
        description,
    };

    if (sourceName && sourceName !== characterName) {
        entry.sourceName = sourceName;
    }
    if (condition) {
        entry.condition = condition;
    }
    if (damageFormula) {
        entry.damageFormula = damageFormula;
    }
    if (damageType) {
        entry.damageType = damageType;
    }
    if (rawDamage) {
        entry.rawDamage = rawDamage;
    }

    return entry;
}
