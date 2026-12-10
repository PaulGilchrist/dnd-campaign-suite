// P5 phone mini-stat bar (player-experience-polish): the vital-stats face
// (AC / live HP / speed / condition count) that stays pinned while the sheet
// scrolls — the audit's cockpit finding was that scrolling lost AC/HP
// entirely (zero sticky elements measured). Pure render of stats the sheet
// already computes: the live HP read rides the same runtime key the sheet's
// HP lane writes (a change from another tab lands here through the SSE echo),
// and the speed is the sheet's OWN effective-speed figure from the summary
// context (conditions/exhaustion folded), never a raw engine field.
// CSS owns the phone-only fixed face (desktop keeps the full summary grid as
// the cockpit); the bar is rendered at the top of CharSummary's root so the
// speed figure shares one source with the SpeedSummary line it mirrors.

export default function SheetMiniStatBar({ playerStats, currentHp, conditions, speed }) {
    const conditionCount = Array.isArray(conditions) ? conditions.length : 0;
    return (
        <div className='sheet-mini-statbar' data-testid='sheet-mini-statbar'>
            <span className='mini-stat'><i className='fa-solid fa-shield-halved'></i> AC <strong>{playerStats.armorClass}</strong></span>
            <span className='mini-stat'><i className='fa-solid fa-heart'></i> HP <strong>{currentHp ?? playerStats.hitPoints}/{playerStats.hitPoints}</strong></span>
            <span className='mini-stat'><i className='fa-solid fa-shoe-prints'></i> Spd <strong>{speed}</strong></span>
            <span className='mini-stat'><i className='fa-solid fa-vial'></i> Cond <strong>{conditionCount}</strong></span>
        </div>
    );
}