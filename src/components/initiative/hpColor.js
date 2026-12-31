// P2-06: the ONE threshold palette for HP state color — the bar fill AND the
// TV row's big number ride it (single source, no second copy of the hexes).
// Its own module so mocking HpBar.jsx (CreatureHp.test's bisect) never strips
// the palette from the TV lane.
export function hpStateColor(pct) {
    return pct > 50 ? '#2ecc71' : pct > 25 ? '#f1c40f' : '#e74c3c';
}
