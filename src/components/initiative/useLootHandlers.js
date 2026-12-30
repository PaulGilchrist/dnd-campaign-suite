import { useState, useCallback, useEffect, useRef } from 'react'
import { getRuntimeValue, setRuntimeValue, getStore, notify, addStorageChangeListener } from '../../hooks/runtime/useRuntimeState.js'
import { resolveLootCandidates, generateLootSuggestions, parseCurrencyFromLootText, parsePureCurrencyLine, filterNoLootSentinel, resolveLootEncounterName } from '../../services/items/lootGenerator.js'
import { adjustCurrency } from '../../services/campaign/inventoryService.js'
import * as logService from '../../services/ui/logService.js'

// Honest-refusal copy (improve 2026-12-30): the two DETERMINISTIC reasons
// Generate Loot can produce nothing — no defeated candidates at all, or
// candidates all inside the treasure tier 'none' (CR ≤ 1.5) — explain
// themselves through a Popup instead of a silently empty panel. The
// generator's own random treasure-frequency skip stays the honest sentinel
// lane (a real roll that happened to land nothing); only the pre-roll
// refusals become popups.
export const NO_MONSTERS_LOOT_NOTICE = 'There are no monsters to generate loot from. Generate Loot rolls treasure for monsters DEFEATED in combat — there are no defeated monsters with a bestiary stat block on the board right now. Join monsters with + Monster or the Encounter Builder, defeat them, then try again.'
export const LOW_DIFFICULTY_LOOT_NOTICE = 'None of the defeated monsters are difficult enough to carry treasure — monsters of CR 1.5 or lower drop no loot. Defeat higher-CR monsters and try again.'

// Improve 2026-10-29: the loot panel is GM scratch state — hand-typed drafts
// and generated loot must survive an Initiative → other view → Initiative
// switch. Persisted through the runtime store's campaign bucket (registered
// 'loot-draft' campaign key, sibling of the travel-* scratch keys). Shape:
// { text, lootEntries, totalEncounterXp }; an empty draft removes the key
// entirely via the per-key DELETE lane (a null-POST would only leave a
// `key: null` corpse in change-data — useTravelManagement.clearCompletedTripKeys
// doctrine).
export const LOOT_DRAFT_KEY = 'loot-draft'
const PERSIST_DEBOUNCE_MS = 400
const EMPTY_LOOT_DRAFT = { text: '', lootEntries: [], totalEncounterXp: 0 }

function draftJson(text, lootEntries, totalEncounterXp) {
    return JSON.stringify({ text, lootEntries, totalEncounterXp })
}

function readStoredLootDraft() {
    const draft = getRuntimeValue('campaign', LOOT_DRAFT_KEY)
    return {
        text: typeof draft?.text === 'string' ? draft.text : '',
        lootEntries: Array.isArray(draft?.lootEntries) ? draft.lootEntries : [],
        totalEncounterXp: typeof draft?.totalEncounterXp === 'number' ? draft.totalEncounterXp : 0,
    }
}

// JSON of the CURRENT store draft, normalising an absent/corrupt key to the
// empty-draft constant (the DELETE lane removes the key rather than storing
// null, so absence IS the persisted-empty representation).
function storedDraftJson() {
    const draft = readStoredLootDraft()
    return draftJson(draft.text, draft.lootEntries, draft.totalEncounterXp)
}

// Remove the key from the local campaign store (so an immediate remount
// hydrates empty, not the wiped draft) and DELETE it server-side. The null
// SSE echo mirrors the removal to every other client (App.jsx clear-key lane).
function removeLootDraftKey(campaignName) {
    const campaignStore = getStore('campaign')
    if (campaignStore.delete(LOOT_DRAFT_KEY)) notify('campaign')
    if (!campaignName) return
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(LOOT_DRAFT_KEY)}`, { method: 'DELETE' })
        .catch((e) => console.error('[useLootHandlers] Failed to delete loot draft key:', e))
}

/**
 * Hook for loot generation and awarding in the initiative component.
 */
export function useLootHandlers(campaignName, characters, combatSummary) {
    // Hydrate from the persisted draft so a view-switch remount re-displays
    // the panel exactly as the GM left it (criteria 1/2).
    const [lootData, setLootData] = useState(() => {
        const draft = readStoredLootDraft()
        return { lootEntries: draft.lootEntries, totalEncounterXp: draft.totalEncounterXp }
    })
    const [generatingLoot, setGeneratingLoot] = useState(false)
    const [lootTextValue, setLootTextValue] = useState(() => readStoredLootDraft().text)
    const [showAwardLoot, setShowAwardLoot] = useState(false)
    const [awardingLoot, setAwardingLoot] = useState(false)
    // Honest-refusal popup (improve 2026-12-30): set when Generate Loot is
    // refused pre-roll (no defeated candidates / all too low-difficulty) —
    // UI-LOCAL ephemeral state, dismissed by the popup's Done button.
    const [lootNotice, setLootNotice] = useState(null)
    const dismissLootNotice = useCallback(() => setLootNotice(null), [])
    // Loot reveal (engagement plan Phase 6): a fresh GENERATION celebrates —
    // staged modal over the raw table. Pure per-client presentation: the
    // draft/award lanes underneath are untouched, and zero-loot generations
    // stay honest (no entries → no celebration).
    const [showLootReveal, setShowLootReveal] = useState(false)

    // draftRef mirrors the latest on-screen draft; lastWrittenRef is the last
    // draft committed to the store/DELETE lane. Their inequality means an
    // un-flushed edit is pending. Plain 3-field drafts — stringify compare.
    const initialDraftJson = draftJson(lootTextValue, lootData.lootEntries, lootData.totalEncounterXp)
    const draftRef = useRef(initialDraftJson)
    const lastWrittenRef = useRef(initialDraftJson)

    const commitDraft = useCallback((text, entries, totalXp) => {
        const json = draftJson(text, entries, totalXp)
        if (json === lastWrittenRef.current) return
        lastWrittenRef.current = json
        if (json === JSON.stringify(EMPTY_LOOT_DRAFT)) {
            removeLootDraftKey(campaignName)
            return
        }
        // Campaign-bucket write: setRuntimeValue dedupes equal values against
        // the local store, and the change-<campaign>-loot-draft SSE echo lands
        // in the store only (no listener re-POSTs it) — no ping-pong.
        setRuntimeValue('campaign', LOOT_DRAFT_KEY, { text, lootEntries: entries, totalEncounterXp: totalXp }, campaignName)
    }, [campaignName])

    // Write-through with a light save debounce (the textarea POSTs per pause,
    // not per keystroke). Timers here are network/save debounce only — they
    // never advance game state.
    useEffect(() => {
        const json = draftJson(lootTextValue, lootData.lootEntries, lootData.totalEncounterXp)
        draftRef.current = json
        if (json === lastWrittenRef.current) return
        const debounceTimer = setTimeout(() => {
            commitDraft(lootTextValue, lootData.lootEntries, lootData.totalEncounterXp)
        }, PERSIST_DEBOUNCE_MS)
        return () => clearTimeout(debounceTimer)
    }, [lootTextValue, lootData, commitDraft])

    // View-switch unmount must not drop an in-flight debounce window: flush
    // the pending draft synchronously (the store set lands before the next
    // mount hydrates from it). commitDraft no-ops when nothing is pending.
    useEffect(() => () => {
        const pending = draftRef.current
        if (!pending || pending === lastWrittenRef.current) return
        const draft = JSON.parse(pending)
        commitDraft(draft.text, draft.lootEntries, draft.totalEncounterXp)
    }, [commitDraft])

    // Cross-tab staleness guard (bug-loot-panel-stale-cross-tab-double-award):
    // the App.jsx clear-key lane already mirrors a remote key DELETE / POST-null
    // into the local campaign store (key remove + notify), but this panel only
    // hydrated at mount — a passive tab kept a fully-armed award stage after
    // another client cleared/awarded the draft and could grant XP/loot/log rows
    // a SECOND time with no server key behind it. Adopt external store changes
    // (mirroring the concentration-prompt null-echo close, 6b1800fa2): removal
    // retires the panel; a remote draft write live-mirrors it. Guards:
    //  • storeJson === lastWrittenRef → our own commit/DELETE echo, ignore;
    //  • draftRef !== lastWrittenRef → an un-flushed local edit wins (same
    //    skip-while-editing doctrine as the .ct-* lanes) and the write-through
    //    debounce re-commits it.
    useEffect(() => addStorageChangeListener('campaign', () => {
        const storeJson = storedDraftJson()
        if (storeJson === lastWrittenRef.current) return
        if (draftRef.current !== lastWrittenRef.current) return
        const draft = readStoredLootDraft()
        lastWrittenRef.current = storeJson
        draftRef.current = storeJson
        setLootData({ lootEntries: draft.lootEntries, totalEncounterXp: draft.totalEncounterXp })
        setLootTextValue(draft.text)
        setShowAwardLoot(false)
        // Remote clear/award while our reveal is open → retire the celebration
        // with the panel it celebrates.
        setShowLootReveal(false)
    }), [])

    const handleGenerateLoot = useCallback(async () => {
        setGeneratingLoot(true)
        // A fresh attempt supersedes any prior refusal popup — the stale
        // notice never outlives the press that invoked it.
        setLootNotice(null)
        try {
            // Honest-refusal pre-check (improve 2026-12-30): the two
            // deterministic empty-roll causes — no defeated candidates at all,
            // or candidates all inside the treasure tier 'none' (CR ≤ 1.5) —
            // explain themselves via a Popup instead of silently rendering an
            // empty panel. The census IS the one generateLootSuggestions would
            // roll over (resolveLootCandidates is the shared owner), so the
            // popup can never describe a set the roll does not use.
            const { candidates, allBelowLootThreshold } = await resolveLootCandidates(combatSummary, characters)
            if (candidates.length === 0) {
                setLootNotice(NO_MONSTERS_LOOT_NOTICE)
                return
            }
            if (allBelowLootThreshold) {
                setLootNotice(LOW_DIFFICULTY_LOOT_NOTICE)
                return
            }
            const lootResult = await generateLootSuggestions(candidates)
            // One guard, both readers (kills the old :24-/:25 asymmetry): the
            // producer contract always resolves { lootEntries, totalEncounterXp }
            // (lootGenerator.js:335/:361/:380) — [] and 0 are its own honest
            // zero-loot values, not fabrication (autoRewardService.js:48 idiom).
            // Consumers deref lootData.lootEntries unguarded (InitiativeLoot.jsx:16/:44),
            // so normalize once and store the complete shape.
            const lootEntries = lootResult?.lootEntries || []
            const totalEncounterXp = lootResult?.totalEncounterXp || 0
            setLootData({ lootEntries, totalEncounterXp })
            setLootTextValue(lootEntries.join('\n'))
            // Reveal law: only a haul with at least one REAL line earns the
            // "Spoils of battle" ceremony — an honest empty roll (the shared
            // no-loot sentinel) or a pure-XP seam keeps the plain panel.
            if (filterNoLootSentinel(lootEntries).length > 0) setShowLootReveal(true)
        } catch (error) {
            // Lawful entry now means generator rejection only — null/partial
            // results resolve to honest zero-loot state instead of landing
            // here accidentally via an unguarded deref.
            console.error('Failed to generate loot:', error)
        } finally {
            setGeneratingLoot(false)
        }
    }, [characters, combatSummary])

    const handleAwardLoot = useCallback(async () => {
        if (awardingLoot) return
        setAwardingLoot(true)
        try {
            const numChars = characters && characters.length > 0 ? characters.length : 1
            const xpPerChar = Math.floor(lootData.totalEncounterXp / numChars)

            // Raw split lines minus the sentinel (never persisted anywhere —
            // 2026-10-29-AC criterion 3).
            const realLootItems = filterNoLootSentinel(lootTextValue
                .split('\n')
                .map(line => line.trim())
                .filter(line => line.length > 0))

            // Loot-ledger name law (backlog 2026-12-06 BK): the board the
            // award pays out over carries the saved-encounter stamp when an
            // Encounter Builder join populated it; an un-stamped board (quick
            // spawn, rebuilt/cleared board) keeps the generic 'Combat' label.
            const awardEncounterName = resolveLootEncounterName(combatSummary)

            // Producer-side suppression (2026-10-29-AC): the 'loot' row owns the
            // per-line reward record; when it is written the paired loot_awarded
            // row drops its duplicate lootItems list and keeps only the xp
            // fields, so a currency award no longer triple-counts in the Log.
            // Currency-only awards skip the 'loot' row entirely — the currency
            // is owned by the inventory_transfer deposit below (criteria 2/6);
            // only a real item line earns the row.
            const lootRowWritten = realLootItems.some(line => !parsePureCurrencyLine(line))
            if (lootRowWritten) {
                await logService.addEntry(campaignName, {
                    type: 'loot',
                    encounterName: awardEncounterName,
                    lootItems: realLootItems,
                    xpPerChar,
                    totalEncounterXp: lootData.totalEncounterXp,
                })
            }

            const logEntry = async (entry) => {
                try { await logService.addEntry(campaignName, entry) } catch { /* ignore */ }
            }
            // Zero-item / no-loot-row awards still land here, so the Log keeps a
            // rewards record via xpPerChar/totalEncounterXp (criterion 2).
            await logEntry({
                type: 'encounter',
                action: 'loot_awarded',
                encounterName: awardEncounterName,
                xpPerChar,
                totalEncounterXp: lootData.totalEncounterXp,
            })

            for (const charData of (characters || [])) {
                const currentXp = getRuntimeValue(charData.name, 'xp') || 0
                setRuntimeValue(charData.name, 'xp', currentXp + xpPerChar, campaignName)
            }

            // Credit pure-currency loot lines (e.g. "70 platinum pieces") to the
            // party ledger via the atomic server adjust route — server re-reads
            // the ledger so a stale client snapshot can never wipe items/balances.
            // Kept out of the award's main try/catch: a failed deposit must not
            // block XP/log completion, but is logged loudly for the GM to retry.
            const deposit = parseCurrencyFromLootText(lootTextValue)
            const depositParts = Object.entries(deposit).filter(([, amount]) => amount > 0)
            if (depositParts.length > 0) {
                try {
                    await adjustCurrency(campaignName, deposit)
                    await logEntry({
                        type: 'inventory_transfer',
                        message: `Loot currency deposited to party inventory: ${depositParts.map(([key, amount]) => `${amount} ${key}`).join(', ')}`,
                        timestamp: Date.now(),
                    })
                } catch (error) {
                    console.error('Failed to deposit loot currency to party inventory:', error)
                }
            }

            setShowAwardLoot(false)
            setLootTextValue('')
            setLootData({ lootEntries: [], totalEncounterXp: 0 })
            // Award-complete wipes the persisted draft (criterion 4) — the durable
            // side effects landed, so the scratch key must not resurrect the panel.
            commitDraft('', [], 0)
        } catch (error) {
            console.error('Failed to award loot:', error)
        } finally {
            setAwardingLoot(false)
        }
    }, [awardingLoot, lootData, lootTextValue, campaignName, characters, combatSummary, commitDraft])

    const handleClearLoot = useCallback(() => {
        setLootData({ lootEntries: [], totalEncounterXp: 0 })
        setLootTextValue('')
        setShowAwardLoot(false)
        setShowLootReveal(false)
        // Clear-× fully wipes the persisted draft (criterion 4), synchronously
        // so a fast view-switch cannot remount-hydrate the just-cleared draft.
        commitDraft('', [], 0)
    }, [commitDraft])

    return {
        lootData,
        setLootData,
        generatingLoot,
        lootTextValue,
        setLootTextValue,
        showAwardLoot,
        setShowAwardLoot,
        awardingLoot,
        handleGenerateLoot,
        handleAwardLoot,
        handleClearLoot,
        showLootReveal,
        setShowLootReveal,
        lootNotice,
        dismissLootNotice,
    }
}
