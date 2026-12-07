import { isLocalhostBrowser } from './isLocalhostBrowser.js';

/**
 * Who may do what to a PLAYER CHARACTER — the single seam every character
 * authoring door in the app asks, instead of reading the hostname itself
 * (owner ruling 2026-12-07).
 *
 * The law today (LAN trust model):
 *   - CREATE, EDIT and IMPORT a character belong to the PLAYER. "+ Add
 *     Character" is how someone joins a table with a sheet of their own, and
 *     "Edit" is the daily lane for levelling up, re-choosing prepared spells
 *     and buying or selling kit. Both doors render on every device, and the
 *     server lanes behind them (POST /api/campaigns/:c and PUT
 *     /api/campaigns/:c/<Name>.json) answer every origin.
 *   - DELETE stays the GM's alone (client gate here, `refuseUnlessGm` on the
 *     route): destroying a character file has no player use case.
 *
 * Why the hostname is not the interesting question: the shared runtime store
 * has always been origin-neutral, so any client at the table can already
 * write any character's HP, conditions and spell slots. Withholding the
 * wizard from players policed the UI, not the wire, and it blocked the actual
 * daily workflow — hence the capability read rather than an origin read.
 *
 * PLANNED LAYER 2 (per-character ownership, not built): a stable per-browser
 * identity plus a campaign `characterOwners` change-data map would make these
 * three bodies the ONLY code that changes — `canEditCharacter(name)` consults
 * the claim (claimed-by-here or unclaimed → yes, claimed-elsewhere → no; the
 * GM tab always wins) and unlocks a "My characters" roster group. Every door
 * already calls through here, so no component is re-swept for it.
 */

/** May this client create a character? Every client at the table may. */
export function canCreateCharacter() {
    return true;
}

/** May this client open the creation/edit wizard for a character? */
export function canEditCharacter() {
    return true;
}

/** May this client delete a character? The GM machine only. */
export function canDeleteCharacter({ isLocalhost = isLocalhostBrowser() } = {}) {
    return isLocalhost;
}
