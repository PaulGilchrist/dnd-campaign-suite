// Damage/heal "juice" for the initiative tracker (Phase 1 TV-mode plan).
// Pure display feedback: Initiative.jsx diffs creature HP across renders and
// passes the resulting event here. Timer-free by design — the floater removes
// itself via the CSS `animationend` event (no setTimeout, AGENTS "No Game
// Timers"), and both elements animate to opacity 0 with fill-mode forwards so
// a missed animationend (reduced motion / background tab) leaves them
// harmless and invisible until the next event replaces them.
//
// Roadmap Item 10: this render seam is also the heal cue's audio twin — a
// fresh event id with a positive delta plays "heal" on EVERY client (the
// HP diff above is SSE-driven), the floater's exact audible mirror. Owner
// pick 2027-01-02 (G2): a NEGATIVE delta now also voices "damage-taken" —
// the target-side acknowledgment the log seam never had (attack outcomes
// voice the ATTACKER's roll; this voices the wound). Lethal hits stay with
// the death knell (player-down/monster-death at the log seam): the floater
// skips the cue when the event's own currentHp reads 0, so the death moment
// is never double-voiced.

import { useEffect, useRef } from 'react'
import { playCue } from '../../services/ui/audioCues.js'

export default function HpFeedback({ creatureName, hpEvent, onDone }) {
    const delta = hpEvent?.delta ?? 0
    const eventId = hpEvent?.id
    // The lethality read rides a REF, not the dep list: the once-per-event-id
    // law below must survive a parent re-render that hands the SAME event a
    // fresh object identity (the re-render chimes-exactly-once pin).
    const currentHpRef = useRef(hpEvent?.currentHp)
    currentHpRef.current = hpEvent?.currentHp
    // Fires once per fresh event id (effect deps), never during render and
    // never again for the same id on re-renders.
    useEffect(() => {
        if (eventId === undefined) return
        if (delta > 0) playCue('heal')
        else if (delta < 0 && currentHpRef.current !== 0) playCue('damage-taken')
    }, [eventId, delta])
    if (!delta) return null
    const isDamage = delta < 0
    // Big-number class for hits that meaningfully hurt: EITHER ≥10 absolute
    // OR ≥25% of max (the min() lets the relative leg win on low-HP creatures).
    const max = hpEvent?.max || 1
    const isBig = Math.abs(delta) >= Math.min(10, Math.floor(max * 0.25))
    return (
        <span className="hp-feedback" aria-hidden="true">
            <span
                className={`hp-floater ${isDamage ? 'hp-floater-damage' : 'hp-floater-heal'}${isBig ? ' hp-floater-big' : ''}`}
                onAnimationEnd={() => onDone?.(creatureName)}
            >
                {isDamage ? `−${Math.abs(delta)}` : `+${delta}`}
            </span>
            <span className={`hp-hit-flash ${isDamage ? 'hp-hit-flash-damage' : 'hp-hit-flash-heal'}`}></span>
        </span>
    )
}
