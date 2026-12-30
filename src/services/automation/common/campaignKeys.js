/**
 * Set of static campaign-level runtime keys.
 * These keys are stored at the campaign level (characterKey = 'campaign')
 * rather than under a character name or the campaign name.
 */
// Canonical name of the playtest session stamp (its CAMPAIGN_KEYS entry is
// the registration law below; the constant lives here so every reader —
// banner, loot gates, autoReward guard — shares ONE key string without
// pulling the playtest service's import graph).
export const PLAYTEST_KEY = 'playtest';

export const CAMPAIGN_KEYS = new Set([
    'targetEffects',
    // CLA-044: top-level activeCreatureName is truth (initiative Next writes it
    // via storage.set; SSE lands it in the campaign store — the cs mirror lags).
    'activeCreatureName',
    'pendingSavePrompts',
    'coverRefresh',
    'warCasterReactions',
    'quivering_palm',
    'pendingSaveListenerPrompts',
    // bug-save-lapsed-false-attribution-family item 1: the campaign-level
    // mirror of the page-local modal-listener registry — { [promptId]:
    // OWNER_TAB_TOKEN } stamped by registerLiveSaveListener (the modal family's
    // mount seam), removed by unregisterLiveSaveListener and stripped by the
    // pagehide keepalive sweep. resolveConsumerlessSavePrompt reads it to stand
    // down on a FOREIGN live stamp (a peer-tab modal owns the prompt). Written
    // campaign-level by savePrompt.js and read campaign-level by the consumerless
    // consult; unregistered, its OBJECT echo would fail isCampaignKey in
    // applyStoreUpdate and misroute to a ghost CHARACTER store (the
    // bug-victory-stamp-not-sse-adopted-missing-campaign-key family).
    'pendingSaveListenerLiveness',
    // NOTE: the *-viewingMonster modal-open keys were removed 2026-11-07 —
    // the MonsterCardModal is GM-private per-tab presentation state now
    // (useState in Initiative/Map/EncounterBuilder). Synced, it broadcast the
    // GM's opened stat block to every player tab and TV screen.
    'cleavePending',
    'cleaveSecondTargets',
    'pipeline-pause',
    'travel-mode',
    'travel-pace',
    'travel-destination',
    'travel-accruedCost',
    'travel-dailyBudget',
    'travel-dayExhausted',
    'travel-forcedMarchHours',
    'travel-lastMessage',
    'travel-pendingEvent',
    'travel-eventFrequency',
    'travel-rerollsRemaining',
    'travel-horseback',
    // Boat toggle (hex-crawl-travel-rework R4) — registered AT BIRTH (the
    // travel-route drift-fix law below): an unregistered campaign key's OBJECT/
    // bool echo fails isCampaignKey in applyStoreUpdate and misroutes to a
    // ghost CHARACTER store.
    'travel-boat',
    // Believed position (hex-crawl-travel-rework Phase 2, owner ruling R5):
    // where the party THINKS it stands while lost — registered AT BIRTH (the
    // travel-route drift-fix law): an unregistered campaign key's OBJECT echo
    // fails isCampaignKey in applyStoreUpdate and misroutes to a ghost
    // CHARACTER store. The map-doc travelState copy (publish snapshot) is the
    // reload-resume lane; this key is the live multi-device lane.
    'travel-believedPosition',
    // Encounter-pressure counter (hex-crawl-travel-rework R6): the quiet-hex
    // climb the frequency die rides — (quiet+1)/dieSize per quiet hex, reset
    // on any encounter fire or camp. Registered AT BIRTH (the travel-route
    // drift-fix law): an unregistered campaign key's NUMBER echo fails
    // isCampaignKey in applyStoreUpdate and misroutes to a ghost store.
    'travel-pressureCounter',
    // Party rations pool (hex-crawl-travel-rework R8): the campaign-level
    // ration counter the camp seam consumes (1 per PC) and the forage challenge
    // refills — registered AT BIRTH (the travel-route drift-fix law).
    'travel-partyRations',
    // Consumed one-shot placement ids (hex-crawl-travel-rework R7): the live
    // consume marks for the map document's GM-authored `placedEncounters`
    // entries — change-data (all-tabs lane) so a visitor step that fires a
    // placement can mark it consumed without widening the GM-only map-doc
    // guard. Registered AT BIRTH (the travel-route drift-fix law).
    'travel-consumedPlacements',
    // bug-hex-trip-clobbered-by-second-client: per-tab provenance stamp for
    // the live trip — the client that pressed Travel claims it, and a second
    // viewer's toggle interactions may never reset/cancel a trip it does not
    // own. UI-ownership byte (session token), lives beside the travel keys.
    'travel-started-by',
    // The committed route identity (travel-route-choices plan §4) — written
    // campaign-level by commitRoute (setRuntimeObject('campaign', …)) and read
    // campaign-level by the route card + the event-bias lanes. Registered here
    // as a DRIFT FIX (travel-events-expansion 2026-12-10): the route-choices
    // plan shipped it unregistered, so its OBJECT echo failed isCampaignKey in
    // applyStoreUpdate and misrouted to a ghost CHARACTER store (the same
    // family as bug-victory-stamp-not-sse-adopted-missing-campaign-key) —
    // cross-device route-card sync only ever landed on reload hydration. The
    // events-expansion journeyChallenge slot reads/writes this key, so the
    // registration is load-bearing for the slot interlock.
    'travel-route',
    // Travel-events-expansion plan keys — all written campaign-level by
    // useTravelChallengeLanes and read campaign-level by the challenge modal /
    // TravelPanel. UNREGISTERED, their SSE echoes misroute to ghost CHARACTER
    // stores (the family above): travel-eventsUsed is an ARRAY (the char-bucket
    // replace path rejects arrays outright — a live console error on every
    // ledger write) and travel-activeChallenge / travel-eventModShift are
    // OBJECTs (misrouted to ghost stores, so a visitor's challenge modal never
    // rendered). Registered so applyStoreUpdate's campaign branch adopts them.
    'travel-activeChallenge',
    'travel-eventsUsed',
    'travel-eventModShift',
    // Improve 2026-10-29: GM loot-draft scratch state (panel text + generated
    // lootData) — survives Initiative view-switches like the travel keys.
    'loot-draft',
    'music',
    // Level 5 (L5-001): enforcement foundation — off-by-default flags and the
    // per-creature turn economy (see src/services/combat/turnState.js +
    // canTakeAction.js). (The assignable 'referee' key was removed
    // 2026-10-13 — localhost hosting means the GM machine is the referee.)
    'enforcement',
    'turnState',
    // L5 §7.5 'turnTimer' REMOVED (no-timers plan T1): real-time countdowns
    // are banned — the game advances only on player/GM action (AGENTS.md).
    // L5 Phase 4 (§10.1): session orchestration { phase, changedBy,
    // changedAt } — moves ONLY on action, never on wall-clock.
    'sessionState',
    // L5 Phase 3 (§9): AI service config { endpoint, model, temperature,
    // mode:'off'|'suggest'|'autopilot', provider } — LOCAL endpoint only,
    // server-validated; null/off ⇒ zero AI traffic (L1–4 parity).
    'aiConfig',
    // Victory/TV banner stamp (Phase 1): handleClear stamps it at the
    // combat-clear seam with characterKey='campaign' and useTvPresentation
    // reads it campaign-level. Unregistered, its OBJECT echo failed
    // isCampaignKey in applyStoreUpdate and was dispatched to a ghost
    // CHARACTER store named "lastCombatResult" — every already-mounted client
    // silently never showed the banner (only a reload hydrated it, since
    // hydrateCampaignRuntimeData adopts all top-level keys unfiltered).
    // bug-victory-stamp-not-sse-adopted-missing-campaign-key.
    'lastCombatResult',
    // Starry Chalice post-cast ally-heal handoff (sibling-key audit 2026-11-02,
    // same misroute family as the victory stamp): producer
    // (postCastHealService.triggerPostCastAllyHeals) stamps it campaign-level
    // and both readers (postCastHealService.applyStarryChaliceHeal,
    // spellCastService runGenericHealPath) read it campaign-level. Today's
    // lane runs producer+consumer on the SAME client, but unregistered, its
    // OBJECT echo failed isCampaignKey in applyStoreUpdate and was dispatched
    // to a ghost CHARACTER store named "pendingStarryChaliceHeal" on every
    // mounted client, with the null-clear echo dropped and stale nulls
    // lingering.
    // bug-victory-stamp-not-sse-adopted-missing-campaign-key (sibling verdict).
    'pendingStarryChaliceHeal',
    // Pending Opportunity-Attack trigger markers (bug-pending-oas-key-not-
    // registered-echo-misroutes — same misroute family as the two above):
    // the trigger seam writes campaign-level (pendingOpportunityAttacks.js
    // PENDING_OA_KEY via setRuntimeValue('campaign', …)) and both readers
    // subscribe campaign-level (CharReactions.jsx, useMonsterPendingOa.js).
    // Unregistered, the `change-<c>-pendingOAs` OBJECT echo failed
    // isCampaignKey in applyStoreUpdate and was dispatched to a ghost
    // CHARACTER store named "pendingOAs" no consumer reads — cross-client/
    // curl marker writes never live-updated a mounted tab (sheet press fell
    // to the legacy free-press lane; monster-card affordance never appeared
    // until a reload hydrated via the unfiltered seed pass), and the drain-
    // to-evict null DELETE echo was dropped too, so evictions never cleared
    // a settled tab's mirror either. Live-witnessed 2026-11-09: curl-seeded
    // marker stayed invisible on a settled Initiative tab (server GET showed
    // the row) and only a reload mounted the "Opportunity Attack on <mover>"
    // affordance.
    'pendingOAs',
    // GM Copilot settled tips (learnability plan Phase 1): written campaign-
    // level (useGmCopilot → setRuntimeValue('campaign','gmCopilot')); unreg-
    // istered, a dismissal on one GM browser would echo to a ghost CHARACTER
    // store (bug-victory-stamp-not-sse-adopted-missing-campaign-key family)
    // and only land on reload.
    'gmCopilot',
    // Sound-screen role (learnability plan Phase 5): claim writes campaign-
    // level (soundOwner.js); every other tab's mute chip and cue gate must
    // follow the claim live, not on reload (same misroute family as above).
    'soundOwner',
    // bug-lastattack-not-a-campaign-key-celebrates-clears-silently (same
    // misroute family as the victory stamp above): `lastAttack` is written
    // campaign-level by every roll lane (attackPostProcessing.js,
    // saveProcessing.js, useLoggedDiceRollAttack.js, handlePlainDamage.js,
    // executeActionManeuvers.js, …) and read campaign-level by 10+ consumers —
    // the Clear-seam victory bank (createCreatureHandlers.js `attackEvidence`),
    // Stunning Strike attribution, save-prompt origin, monster split/reaction
    // resolvers, Tactical Master. Unregistered, the `change-<c>-lastAttack`
    // OBJECT echo failed isCampaignKey in applyStoreUpdate and landed in a
    // ghost CHARACTER store named "lastAttack" — a mounted non-attacking tab
    // (tracker/TV) silently cleared with attackEvidence:null and never
    // celebrated. Live-witnessed 2026-11-24.
    'lastAttack',
    // PP169/#398 Wave 19 (a) — cast-event source: the lastSpellCast record
    // {casterName, spellName, round, timestamp} is stamped campaign-level by
    // the central PC cast seam (spellCastService/execution/index.js
    // executeSpellCast) for EVERY cast that proceeds, and read campaign-level
    // by the creature_within_5ft_casts_spell trigger gate
    // (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face).
    // Same misroute family as lastAttack above: unregistered, the
    // `change-<c>-lastSpellCast` OBJECT echo failed isCampaignKey in
    // applyStoreUpdate and landed in a ghost CHARACTER store — the casting
    // PC's tab writes, but the holder's tab (where the reaction is pressed)
    // never adopts the cast live (reload hydration only), so the utility-cast
    // blind spot this key closes would persist cross-device.
    'lastSpellCast',
    // PP173/#402 Wave 19 — disengage-action event source: the
    // lastDisengageAction record {creatureName, sourceName, round, timestamp}
    // is stamped campaign-level by EVERY producer lane that grants the
    // Disengage action (base-action seam + the bonus-action lanes; common/
    // disengageEvent.js stampDisengageActionEvent) and read campaign-level by
    // the 2024 Sentinel Guardian disjunct gate (reactionDamageHandler.js
    // gateGuardianAllyDefense — creature_disengages_or_hits_other_within_5ft).
    // Same misroute family as lastSpellCast above: unregistered, the
    // `change-<c>-lastDisengageAction` OBJECT echo failed isCampaignKey in
    // applyStoreUpdate and landed in a ghost CHARACTER store — the
    // disengaging creature's tab writes, but the Guardian holder's tab (where
    // the reaction is pressed) never adopts the event live (reload hydration
    // only), so the disengage blind spot this key closes would persist
    // cross-device.
    'lastDisengageAction',
    // Same-family audit additions (2026-11-24, diffed against every
    // setRuntimeValue('campaign', …) / useSyncedState('campaign', …) producer):
    // Tactical Master modal scratch (CharActions.jsx setter writes it,
    // useCharActionsCleave.js reads campaign-level) — sibling of the
    // registered cleavePending/cleaveSecondTargets pair.
    'tacticalMasterPending',
    // Leading Evasion chooser stamps (evasionUtils.js LEADING_EVASION_KEY =
    // { [promptId]: [targetName] }); SavePromptModal subscribes it
    // campaign-level via useRuntimeValue.
    'leadingEvasionSelections',
    // Cover-shot round stamp {attacker, target, round} (coverService.js
    // COVER_SHOT_KEY), read campaign-level during target-AC computation.
    '_cover_shot',
    // Encounter playtest session stamp (playtest plan 2026-11-25):
    // { active: true, snapshot, encounterName } written by the Encounter
    // Builder's Playtest lane before the test starts and read campaign-level
    // by the PlaytestBanner / loot-panel gates; the rollback at End restores
    // the campaign to the pre-stamp snapshot, so the key never needs a
    // manual clear on the success lane (only on a failed start — abort
    // evicts it via deleteRuntimeKey). Unregistered, its OBJECT echo would
    // misroute to a ghost CHARACTER store
    // (bug-victory-stamp-not-sse-adopted-missing-campaign-key family).
    'playtest',
    // The combat board itself (round / creatures / activeCreatureName) — the
    // board's ONLY campaign-level READER arrived 2026-12-10 (player-experience-
    // polish P7: CharSummary's useOwnActiveTurn subscribes it campaign-level
    // so a player device's sheet cue flips on a turn advance without a reload).
    // Until that reader the key had no campaign-level consumer, so its OBJECT
    // echo was free to land in a ghost bucket; registered now per the
    // CAMPAIGN_KEYS law so the echo reaches the campaign store and the sheet
    // hook re-renders (the combatData module cache keeps tracking every lane
    // via App.jsx syncCombatSummaryCache, unchanged).
    'combatSummary',
]);

/**
 * Check if a key is a campaign-level key (static or dynamic).
 * @param {string} key - The runtime key to check
 * @returns {boolean}
 */
export function isCampaignKey(key) {
    if (CAMPAIGN_KEYS.has(key)) return true;
    if (key.startsWith('_activeInvisibility_')) return true;
    if (key.startsWith('_activeFriends_')) return true;
    if (/^_.*_appliedTarget$/.test(key)) return true;
    // Dynamic campaign-scoped automation flags written per-instance via
    // setRuntimeValue('campaign', key, …) and read back campaign-level —
    // same adoption law as the static keys above (audit 2026-11-24,
    // bug-lastattack-not-a-campaign-key family). Greater Invisibility is the
    // twin of the _activeInvisibility_ line (restRules/invisibilityService/
    // buffHandler write it, concentrationService's INVISIBILITY_FLAG_PREFIXES
    // sweep reads it); _fleshToStone_/_prismaticSpray*_ per-target save
    // tracking rides CreatureCard badges + the concentration/clearAll sweeps.
    // NOTE: the *_prompt-* families (savePrompt-/deathSavePrompt-/
    // concentrationPrompt-/fleshToStonePrompt-) are NOT store-lane keys — each
    // prompt modal subscribes its own change-<c>-<prefix> SSE family directly,
    // so they intentionally stay OUT of this dispatch.
    if (key.startsWith('_activeGreaterInvisibility_')) return true;
    if (key.startsWith('_fleshToStone_')) return true;
    if (key.startsWith('_prismaticSprayIndigo_')) return true;
    if (key.startsWith('_prismaticSprayViolet_')) return true;
    return false;
}
