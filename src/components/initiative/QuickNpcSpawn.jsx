import React from 'react'
import { loadNPCs } from '../../services/npcs/npcsService.js'
import { npcHasStatBlock, resolveNPCHitPoints } from '../../services/encounters/npcStatBlockUtils.js'
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js'
import Popup from '../common/popup.jsx'
// Reuse, never re-implement: the picker overlay/row/controls skin is the
// sibling QuickMonsterSpawn picker's qms-* tier (same Initiative host, same
// theme variables); this component's own unique rules live beside it.
import './QuickMonsterSpawn.css'
import './QuickNpcSpawn.css'

// Quick NPC join (improve 2026-12-30): "+ NPC" beside "+ Monster" on the
// initiative tracker, with the SAME picker shape as the sibling
// QuickMonsterSpawn — open, pick a row, confirm — but the list is the
// campaign's CUSTOM NPCs (npcs.json), narrowed to the ones the tracker can
// actually run: npcHasStatBlock (numeric AC + positive HP, dice-formatted
// "9 (2d8)" resolved by its leading total). With ZERO combat-ready NPCs the
// picker never renders a dropdown: the shared Popup explains the fact instead
// (owner ask 2026-12-30).
//
// The join itself rides the ESTABLISHED NPC-page lane
// (npcCombatService.addNPCToInitiative via the parent handler — initiative
// roll + bonus, sorted full-board write, pending-OA drop, `initiative-rolled`
// dispatch, audit log row); the parent owns the outcome toast and the
// attack-less 'needs-weapon' confirm (NpcUnarmedConfirmModal — the same modal
// the NPCs page arms). One Add press = one join = CLOSED dialog synchronously
// with the press (run BN law — the scrim can never swallow a footer click).
//
// The "+" hotkey (Initiative.jsx keydown lane) opens this picker through the
// imperative handle — React 19 ref-as-prop, no forwardRef ceremony.
//
// `creatures` is the host's LIVE board (combatSummary.creatures, threaded from
// Initiative.jsx) — it drives the already-in-initiative row cue (improve
// 2026-12-30): a joined NPC's row renders DISABLED with an "Already in
// initiative" flag instead of looking joinable, replacing the press-and-toast
// round trip with an honest pre-press cue. The service's own 'already'
// short-circuit (npcCombatService.addNPCToInitiative) stays as the backstop
// for the window where the board changes while the picker is open.
export default function QuickNpcSpawn({ onAddNpc, campaignName, creatures = [], ref }) {
    const [open, setOpen] = React.useState(false)
    // null = the open-fetch has not settled yet; [] after settle = the honest
    // "no combat-ready NPCs" face (the Popup, never a dropdown).
    const [npcs, setNpcs] = React.useState(null)
    const [loadError, setLoadError] = React.useState(null)
    const [selected, setSelected] = React.useState(null)
    const overlayRef = React.useRef(null)
    useOverlayEntranceFocus(overlayRef)

    React.useImperativeHandle(ref, () => ({ open: () => setOpen(true) }), [])

    const close = React.useCallback(() => {
        setOpen(false)
        setSelected(null)
    }, [])

    // Fetch on OPEN, not on mount: the GM may have just fit AC/HP on the NPC
    // page, and a stale mount-time list would hide the freshly combat-ready
    // row. loadNPCs owns the ONE console line per failed leg (npcsService).
    React.useEffect(() => {
        if (!open) return
        let live = true
        setNpcs(null)
        setLoadError(null)
        setSelected(null)
        loadNPCs(campaignName).then(response => {
            if (!live) return
            setNpcs((response?.npcs || []).filter(npcHasStatBlock))
        }, error => {
            if (!live) return
            setLoadError(error?.message || 'Failed to load NPCs')
        })
        return () => { live = false }
    }, [open, campaignName])

    // Escape closes from anywhere in the picker face (benign UI dismissal,
    // mirrors QuickMonsterSpawn; the Popup face answers Escape through its own
    // shared-modal-dismiss tier — close() is idempotent, so the document-level
    // listener racing it is harmless). Nothing has been written until Add.
    React.useEffect(() => {
        if (!open) return
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') close()
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [open, close])

    const handleAdd = () => {
        if (!selected) return
        onAddNpc(selected)
        close()
    }

    if (!open) {
        return (
            <button
                className='ct-btn'
                onClick={() => setOpen(true)}
                title='Add a campaign NPC to the initiative — only NPCs with combat stats (AC + HP) from your NPCs list appear here'
            >+ NPC</button>
        )
    }

    // ── Failed fetch: honest refusal, never a fake-empty list ─────────────
    if (loadError) {
        return (
            <div className='qms-overlay' ref={overlayRef} role='dialog' aria-modal='true' aria-labelledby='qns-title'>
                <div className='qms-modal'>
                    <h3 id='qns-title'>
                        <i className='fa-solid fa-user-shield' aria-hidden='true'></i> Add NPC to initiative
                    </h3>
                    <div className='qms-note' role='alert'>
                        <i className='fa-solid fa-triangle-exclamation' aria-hidden='true'></i> {loadError}
                    </div>
                    <div className='qms-controls'>
                        <button type='button' className='qms-cancel-btn' onClick={close}>Cancel</button>
                    </div>
                </div>
            </div>
        )
    }

    // ── Zero combat-ready NPCs: the Popup REPLACES the dropdown ──────────
    if (npcs && npcs.length === 0) {
        return (
            <Popup onClickOrKeyDown={close}>
                <div className='qms-npc-empty'>
                    <h3>
                        <i className='fa-solid fa-user-shield' aria-hidden='true'></i> No combat-ready NPCs
                    </h3>
                    <p>
                        No current NPCs have combat stats. Fill in an NPC&apos;s AC and HP on their
                        Stats tab (NPCs page) to make them available on the initiative tracker.
                    </p>
                </div>
            </Popup>
        )
    }

    // ── Loading, then the picker list ────────────────────────────────────
    return (
        <div className='qms-overlay' ref={overlayRef} role='dialog' aria-modal='true' aria-labelledby='qns-title'>
            <div className='qms-modal'>
                <h3 id='qns-title'>
                    <i className='fa-solid fa-user-shield' aria-hidden='true'></i> Add NPC to initiative
                </h3>
                {!npcs && (
                    <div className='qms-note'>
                        <i className='fa-solid fa-spinner fa-spin' aria-hidden='true'></i> Loading NPCs...
                    </div>
                )}
                {npcs && (
                    <>
                        <div className='qms-scroll'>
                            {npcs.map(npc => {
                                // Same board state + same predicate as the service's
                                // 'already' short-circuit (type==='npc' + name) — the cue
                                // can never disagree with the join verdict.
                                const joined = creatures.some(c => c.type === 'npc' && c.name === npc.name)
                                return (
                                    <button
                                        type='button'
                                        key={npc.name}
                                        className={`qms-row${selected?.name === npc.name ? ' qms-row--selected' : ''}${joined ? ' qms-row--joined' : ''}`}
                                        aria-pressed={selected?.name === npc.name}
                                        // Mirrors the sibling picker's row idiom: the accessible
                                        // name announces the action, not the glued visible spans.
                                        // A joined row's accessible name carries the state too.
                                        aria-label={joined ? `${npc.name} — already in initiative` : `Select ${npc.name}`}
                                        disabled={joined}
                                        onClick={() => setSelected(npc)}
                                    >
                                        <span className='qms-row-name'>{npc.name}</span>
                                        {joined && (
                                            <span className='qms-row-flag'>
                                                <i className='fa-solid fa-user-check' aria-hidden='true'></i>
                                                Already in initiative
                                            </span>
                                        )}
                                        <span className='qms-row-meta'>
                                            AC {npc.armorClass} · {resolveNPCHitPoints(npc.hitPoints)} HP
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                        <div className='qms-controls'>
                            <button
                                type='button'
                                className='qms-spawn-btn'
                                onClick={handleAdd}
                                disabled={!selected}
                            >
                                <i className='fa-solid fa-shield-alt' aria-hidden='true'></i>
                                {selected ? ` Add ${selected.name}` : ' Add'}
                            </button>
                            <button type='button' className='qms-cancel-btn' onClick={close}>Cancel</button>
                        </div>
                        <p className='qms-hint'>
                            Only NPCs with AC and HP filled in appear here — the join rolls
                            initiative with their real stats, exactly like the NPCs page.
                        </p>
                    </>
                )}
            </div>
        </div>
    )
}
