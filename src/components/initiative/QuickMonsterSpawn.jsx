import React from 'react'
import { useMonstersData } from '../../hooks/ui/useMonstersData.js'
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js'
import * as mapsService from '../../services/maps/mapsService.js'
// Reuse, never re-implement (roadmap Item 4): the tracker picker narrows the
// bestiary through the SAME pure helpers the Encounter Builder uses —
// name/type/subtype search, inclusive CR parsing and the bounded un-narrowed
// render cap all live in services/encounters/monsterBestiarySearch.js.
import { filterMonsters, isBestiaryNarrowed, capBestiaryRows, compareMonsters } from '../../services/encounters/monsterBestiarySearch.js'
import { isWholeQuantity } from '../../services/shared/quantityUtils.js'
import './QuickMonsterSpawn.css'

// The item-qty-gate family's whole-number check now rides the shared util
// (services/shared/quantityUtils.js — owner-ruled tidy 2026-12-29, item 6b;
// this file's former local mirror is retired).

// Quick mob spawn (roadmap Item 4, 2026-11-19): "+ Monster" next to "+ NPC" on
// the initiative tracker. Type a published monster's name, pick the row, set a
// quantity, Spawn — N initiative-ready cards with the monster's REAL stat block
// and art arrive through the encounter→initiative join lane (parent handler →
// quickMonsterSpawn → addMonstersToInitiative). "5 goblins at the door" is two
// clicks after opening (row + Spawn; the query and the qty field are typed).
// Zero writes to npcs.json (bestiary-name invariant), and the whole flow works
// with NO active map — the cards arm targets through the tracker's own Target
// select and run their full stat block via the avatar modal.
//
// The open flag is per-client presentation (showModal category — local state
// law), never the runtime store. Escape closes (EffectAdder convention). A
// VALID Spawn press also closes — one press = one join = closed dialog
// (owner ruling 2026-12-07, run BN): the overlay unmounts as part of the
// press itself so its scrim can never linger over the Initiative footer.
//
// Map-token opt-in (2026-11-20 CCC backlog): when an INDOOR map is ACTIVE
// (`mapName`, the App activeMapName prop the Initiative host already threads),
// the picker offers "Place a token near the party on the map" — default OFF
// (opt-in, mirroring the qty field's conservative default). With no active map
// the affordance never renders and the flow is byte-identical to before. The
// stamp itself is owned by services/encounters/quickMonsterSpawn.js.
//
// Outdoor gate (2026-11-21 DDD backlog): placedItems tokens only exist on
// indoor grid maps, so with an ACTIVE OUTDOOR map the checkbox is ABSENT too
// (same face as the no-map law) — the producer-side skip is loud but
// console-only, and a checkbox that silently no-ops is a lie. The type comes
// from the maps LIST lane (it carries `type` precisely so metadata renders
// never fetch whole documents — server maps.js list comment); any unresolved
// or failed type fetch fails CLOSED to absent (the producer's defensive
// outdoor guard stays the backstop lane).
// Pending face (2026-11-21 EEE backlog): while the LIST lane is still in
// flight the hook reports `pending`, and the picker paints a labelled spinner
// placeholder (below) so "still loading" is distinguishable from the
// outdoor/hidden face on a slow network. Resolve/reject ends the pending face
// immediately: indoor swaps in the real checkbox; outdoor/untyped/failure
// leave nothing (fail-CLOSED preserved — the placeholder never becomes a
// permissive face, and `Error loading maps:` stays logged by mapsService).
function useActiveMapType(campaignName, mapName) {
    const [mapType, setMapType] = React.useState(null)
    const [pending, setPending] = React.useState(Boolean(mapName))
    React.useEffect(() => {
        if (!mapName) {
            setMapType(null)
            setPending(false)
            return
        }
        let live = true
        setPending(true)
        mapsService.loadMaps(campaignName).then(
            (data) => {
                if (!live) return
                const entry = (data.maps || []).find(m => m.slug === mapName || m.name === mapName)
                setMapType(entry?.type || null)
                setPending(false)
            },
            () => { if (live) { setMapType(null); setPending(false) } },
        )
        return () => { live = false }
    }, [campaignName, mapName])
    return { mapType, pending }
}

// Delayed paint for the pending placeholder (2026-11-21 EEE backlog): the warm
// local fetch resolves in a few ms and the fast-network face must stay exactly
// as EEE lived it (checkbox present/absent immediately, no extra chrome), so
// the placeholder only paints once the fetch has been in flight longer than
// this window. Benign UI timer (no-timers policy, animation/display tier): it
// delays a display-only placeholder and NEVER touches game state — the spawn
// lane never reads it.
const PENDING_PLACEHOLDER_PAINT_MS = 300

function usePlaceholderPaintDelay(active) {
    const [placeholderPainted, setPlaceholderPainted] = React.useState(false)
    React.useEffect(() => {
        if (!active) {
            setPlaceholderPainted(false)
            return
        }
        const placeholderTimer = setTimeout(() => setPlaceholderPainted(true), PENDING_PLACEHOLDER_PAINT_MS)
        return () => clearTimeout(placeholderTimer)
    }, [active])
    return placeholderPainted
}

function MonsterPickerModal({ onClose, onSpawn, mapName, campaignName }) {
    const { monsters, loading } = useMonstersData()
    const [searchQuery, setSearchQuery] = React.useState('')
    const [selected, setSelected] = React.useState(null)
    const [qty, setQty] = React.useState('1')
    const [placeToken, setPlaceToken] = React.useState(false)
    const { mapType: activeMapType, pending: mapTypePending } = useActiveMapType(campaignName, mapName)
    const paintMapTypePending = usePlaceholderPaintDelay(Boolean(mapName) && mapTypePending)
    // Entrance focus + stranded-close restore (shared overlay hook).
    const overlayRef = React.useRef(null)
    useOverlayEntranceFocus(overlayRef)

    // Escape closes from anywhere in the modal (benign UI dismissal, mirrors
    // EffectAdder; nothing has been written until the Spawn press).
    React.useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [onClose])

    const narrowed = isBestiaryNarrowed({ searchQuery })

    const visibleMonsters = React.useMemo(() => {
        const filtered = filterMonsters(monsters, { searchQuery })
        filtered.sort((a, b) => compareMonsters(a, b, 'name', 'asc', selected ? [selected] : []))
        const capped = capBestiaryRows(filtered, selected ? [selected] : [], narrowed)
        return { capped, hiddenCount: filtered.length - capped.length }
    }, [monsters, searchQuery, selected, narrowed])

    // Item-qty-gate family (owner ruling 2026-12-29, RUN8 triage A1 idiom): the
    // typed qty is a VERBATIM draft (no typing snapback) and the Spawn CTA is
    // gated on the whole-quantity ≥ 1 check — the retired
    // `Math.max(1, parseInt(qty, 10) || 1)` fabricated a count of 1 from
    // blank/0/1.5/-3 straight into the join lane.
    const qtyValid = isWholeQuantity(qty)

    const handleSelect = (monster) => setSelected(monster)

    // Owner ruling 2026-12-07 (run BN): ONE press = ONE join = CLOSED dialog.
    // The overlay unmounts as part of the press itself — the join's network
    // chain (queued board write, active-creature stamp, per-row art) runs in
    // the parent handler, so the scrim can NEVER linger over the Initiative
    // footer and silently swallow a Generate Loot click (the old lingering
    // posture did exactly that). The handler owns the outcome report: green
    // `N× <name> joined initiative` / red `Failed to spawn` toast. A press
    // with nothing selected stays validation-blocked (CTA disabled + guard).
    // An invalid qty draft joins the same validation-blocked face; the count
    // handed to onSpawn is Number() of the VALIDATED draft — never a
    // fabricated fallback.
    const handleSpawn = () => {
        if (!selected || !qtyValid) return
        onSpawn(selected, Number(qty), { placeToken })
        onClose()
    }

    return (
        <div className='qms-overlay' ref={overlayRef} role='dialog' aria-modal='true' aria-labelledby='qms-title'>
            <div className='qms-modal'>
                <h3 id='qms-title'>
                    <i className='fa-solid fa-dragon' aria-hidden='true'></i> Spawn monsters
                </h3>
                {loading && (
                    <div className='qms-note'>
                        <i className='fa-solid fa-spinner fa-spin' aria-hidden='true'></i> Loading bestiary...
                    </div>
                )}
                {!loading && (
                    <>
                        <input
                            type='text'
                            className='qms-search'
                            placeholder='Search by name, type, or subtype...'
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            aria-label='Search monsters'
                        />
                        <div className='qms-scroll'>
                            {visibleMonsters.capped.map(monster => (
                                <button
                                    type='button'
                                    key={monster.index}
                                    className={`qms-row${selected?.index === monster.index ? ' qms-row--selected' : ''}`}
                                    aria-pressed={selected?.index === monster.index}
                                    // Mirrors the EB bestiary lane (EncounterMonsterTable
                                    // checkbox `Select ${name}`): the row's accessible name
                                    // announces the action instead of the glued visible spans.
                                    aria-label={`Select ${monster.name}`}
                                    onClick={() => handleSelect(monster)}
                                >
                                    <span className='qms-row-name'>{monster.name}</span>
                                    <span className='qms-row-meta'>
                                        CR {monster.challenge_rating ?? 'None'} · {monster.type}
                                    </span>
                                </button>
                            ))}
                            {visibleMonsters.capped.length === 0 && (
                                <div className='qms-note'>
                                    <i className='fa-solid fa-search' aria-hidden='true'></i> No monsters found
                                </div>
                            )}
                            {visibleMonsters.hiddenCount > 0 && (
                                <div className='qms-note qms-cap-notice' data-testid='qms-cap-notice'>
                                    Showing first {visibleMonsters.capped.length} of {visibleMonsters.capped.length + visibleMonsters.hiddenCount} — type to narrow
                                </div>
                            )}
                        </div>
                        <div className='qms-controls'>
                            <label className='qms-qty-label' htmlFor='qms-qty'>
                                Qty&nbsp;
                                <input
                                    id='qms-qty'
                                    className='qms-qty'
                                    type='number'
                                    min='1'
                                    step='1'
                                    value={qty}
                                    onChange={(e) => setQty(e.target.value)}
                                    disabled={!selected}
                                />
                            </label>
                            <button
                                type='button'
                                className='qms-spawn-btn'
                                onClick={handleSpawn}
                                disabled={!selected || !qtyValid}
                            >
                                <i className='fa-solid fa-skull' aria-hidden='true'></i>
                                {/* Verbatim draft, never a fabricated count: an invalid qty
                                    shows exactly what was typed and the gate refuses it.
                                    A BLANK draft has nothing to show verbatim, so it falls
                                    back to the bare Spawn face — never a dangling `×` with
                                    no number (QMS qty-gating verify 2026-12-29). */}
                                {selected && qty.trim() !== '' ? ` Spawn ${qty}× ${selected.name}` : ' Spawn'}
                            </button>
                            <button type='button' className='qms-cancel-btn' onClick={onClose}>Cancel</button>
                        </div>
                        {mapName && activeMapType === 'indoor' && (
                            <label className='qms-token-label' htmlFor='qms-place-token'>
                                <input
                                    id='qms-place-token'
                                    type='checkbox'
                                    checked={placeToken}
                                    onChange={(e) => setPlaceToken(e.target.checked)}
                                />
                                Place a token near the party on the map
                            </label>
                        )}
                        {mapName && mapTypePending && paintMapTypePending && (
                            <div className='qms-note' role='status' data-testid='qms-token-pending'>
                                <i className='fa-solid fa-spinner fa-spin' aria-hidden='true'></i>
                                {' '}Checking the active map for token placement...
                            </div>
                        )}
                        <p className='qms-hint'>
                            Real stat block and art from the bestiary — nothing is saved to the
                            NPCs list, and combat runs entirely in the tracker: no map required.
                        </p>
                    </>
                )}
            </div>
        </div>
    )
}

export default function QuickMonsterSpawn({ onSpawn, mapName, campaignName }) {
    const [open, setOpen] = React.useState(false)
    return (
        <>
            <button
                className='ct-btn'
                onClick={() => setOpen(true)}
                title='Search the bestiary and spawn N instances with real stats and initiative rolled — works without a map; nothing is written to the NPCs list'
            >+ Monster</button>
            {open && <MonsterPickerModal onClose={() => setOpen(false)} onSpawn={onSpawn} mapName={mapName} campaignName={campaignName} />}
        </>
    )
}
