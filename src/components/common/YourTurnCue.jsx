// Device-side turn cue (player-experience-polish P7): the "Your turn!" pill
// shown on a PLAYER's screen when the active combatant is one this device
// cares about — a creature they CONTROL (the delegation lane, shipped with
// combat Phase 1) or their OWN character (extracted to a shared component so
// the sheet-adjacent face can carry the same identity). The GM view never
// sees the pill: the tracker's gold spotlight IS its GM face.

export default function YourTurnCue({ isActive, isLocalhost, controlled, ownTurn }) {
    if (!isActive || isLocalhost || (!controlled && !ownTurn)) return null
    return (
        <div className='your-turn-cue' role='status'>
            <i className='fa-solid fa-clock'></i> Your turn!
        </div>
    )
}