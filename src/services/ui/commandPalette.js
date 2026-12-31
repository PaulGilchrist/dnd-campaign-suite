// Command palette sources + search (visual-enhancement plan P4-01). PURE —
// no DOM, no React: the component owns presentation and activation, this
// module owns WHAT is searchable and for WHOM.
//
// Owner rulings 2027-01-01 (the gating law, in one sentence): a source rides
// only when the client may both SEE its hits and OPEN its destination —
// players never look up monster details during combat (that would give away
// the monster's strengths and weaknesses), so monsters and every GM-owned
// entity lane are GM-only; maps ride for everyone (the Maps manager is a
// player-visible view and the maps lane GET is player-readable); characters
// and spells ride for everyone (the sheet is a player lane; players need
// spells to choose their attacks).
//
// Reuse, not duplication: the lane→view door mapping is the P3-03 Chronicle
// ENTITY_LINK_VIEWS (one canonical map — the palette's entity hits open the
// SAME view-level doors the prose links do, the Atlas v1 door law), and the
// lane batch rides loadEntityLaneRows with the palette's lane filter (a dead
// leg contributes no hits, never wrong ones — the P3-03 fail-soft law).

import { NAV_ITEMS, VIEW_LABELS } from './sidebarNav.js';
import { ENTITY_LINK_VIEWS, loadEntityLaneRows } from './chronicleEntityLinks.js';
import { loadMonsters, loadSpells } from './dataLoader.js';

// Display caps: a one-letter query must not flood the listbox. Per-group cap
// keeps every kind of hit represented; the total cap bounds the DOM. When the
// caps bite the component says so honestly ("keep typing") — a silently
// truncated list would hide hits.
export const PALETTE_GROUP_CAP = 8;
export const PALETTE_TOTAL_CAP = 64;

// The lanes a PLAYER client may load. Everything else in ENTITY_LINK_VIEWS is
// GM-only (its owning view is a GM-only view AND the lane GET refuses
// non-localhost readers). Maps is the one player-readable lane — the Maps
// manager carries a playerLabel and the lane GET answers every origin.
const PLAYER_LANES = ['maps'];

/**
 * View sources from the canonical nav registry. The filters mirror the
 * sidebar's own visibility law exactly: GM-only views never appear for a
 * player client, and an arena campaign drops the arenaHidden campaign views
 * (Sidebar.jsx's campaignType filter — one law, two surfaces). The help and
 * external "Rules" openers are not views (NAV_ITEMS marks them) and the
 * Story Atlas is deliberately absent (not in NAV_ITEMS — it lives behind the
 * GM-hub door per the P3-01 ruling).
 */
export function buildViewSources({ isLocalhost, campaignType }) {
    const sources = [];
    for (const item of NAV_ITEMS) {
        if (!item.view) continue;
        if (!isLocalhost && item.localhostOnly) continue;
        if (campaignType === 'arena' && item.arenaHidden) continue;
        const meta = VIEW_LABELS[item.view];
        sources.push({
            id: `view:${item.view}`,
            group: 'Views',
            label: meta.label,
            sublabel: '',
            icon: meta.icon,
            kind: 'view',
            payload: { view: item.view },
        });
    }
    return sources;
}

/** Character sources — the roster the App already holds. Activation selects
 *  the character and opens the sheet (handleCharacterClick's lane). */
export function buildCharacterSources(characters) {
    if (!Array.isArray(characters)) return [];
    return characters.map((character, i) => ({
        id: `character:${character.name}:${i}`,
        group: 'Characters',
        label: character.name,
        sublabel: 'Player character',
        icon: 'fa-user',
        kind: 'character',
        payload: { character },
    }));
}

/**
 * Campaign-entity sources — one hit per named lane row, opening the SAME
 * view-level door the Chronicle prose links open (P3-03 law). GM-only lanes
 * are skipped entirely for a player client; a dead lane leg (null rows)
 * contributes nothing.
 */
export function buildEntitySources(laneRows, { isLocalhost }) {
    const sources = [];
    for (const [lane, view] of Object.entries(ENTITY_LINK_VIEWS)) {
        if (!isLocalhost && !PLAYER_LANES.includes(lane)) continue;
        const rows = laneRows ? laneRows[lane] : null;
        if (!Array.isArray(rows)) continue;
        const group = VIEW_LABELS[view] ? VIEW_LABELS[view].label : view;
        for (const row of rows) {
            const name = row && typeof row.name === 'string' ? row.name.trim() : '';
            if (!name) continue;
            sources.push({
                id: `entity:${lane}:${name}`,
                group,
                label: name,
                sublabel: '',
                icon: VIEW_LABELS[view] ? VIEW_LABELS[view].icon : 'fa-bookmark',
                kind: 'entity',
                payload: { view, lane, row },
            });
        }
    }
    return sources;
}

/**
 * Rule-data sources. MONSTERS ARE GM-ONLY (owner law 2027-01-01 — a player
 * looking up monster details mid-combat would read the monster's strengths
 * and weaknesses). Spells ride for EVERYONE. The spell roster is ONE canonical
 * ruleset (the active character's `rules`, default '5e') — the 320 overlapping
 * 5e/2024 indices carry different text, so merging both would be a dual-shape
 * reading; the caller resolves the ruleset before calling.
 */
export function buildRuleSources({ monsters, spells, isLocalhost }) {
    const sources = [];
    if (isLocalhost && Array.isArray(monsters)) {
        for (const row of monsters) {
            const name = row && typeof row.name === 'string' ? row.name.trim() : '';
            if (!name) continue;
            sources.push({
                id: `monster:${name}`,
                group: 'Monsters',
                label: name,
                sublabel: 'Monster',
                icon: 'fa-paw',
                kind: 'monster',
                payload: { row },
            });
        }
    }
    if (Array.isArray(spells)) {
        for (const row of spells) {
            const name = row && typeof row.name === 'string' ? row.name.trim() : '';
            if (!name) continue;
            sources.push({
                id: `spell:${row.index || name}`,
                group: 'Spells',
                label: name,
                sublabel: 'Spell',
                icon: 'fa-hat-wizard',
                kind: 'spell',
                payload: { row },
            });
        }
    }
    return sources;
}

/** Assemble the full source set in display order: Views, Characters, then the
 *  entity lanes in ENTITY_LINK_VIEWS order, then Monsters, then Spells. */
export function buildPaletteSources({ characters, laneRows, monsters, spells, isLocalhost, campaignType }) {
    return [
        ...buildViewSources({ isLocalhost, campaignType }),
        ...buildCharacterSources(characters),
        ...buildEntitySources(laneRows, { isLocalhost }),
        ...buildRuleSources({ monsters, spells, isLocalhost }),
    ];
}

/**
 * Search the sources. Case-insensitive; ranking: label prefix > label
 * substring > sublabel substring, then alphabetical by label. Empty/blank
 * query = the default digest: the GO-TO sources (views + characters) —
 * browsing an arbitrary slice of the 636-monster / 344-spell rosters would
 * be noise; the hint line under the list invites the search. Returns
 * { items, totalMatches } so the component can say "more — keep typing"
 * instead of silently truncating.
 */
export function searchPalette(sources, query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
        // The digest is NOT a search result set — it is inherently bounded
        // (the nav's views + the roster), so the search caps do NOT apply
        // (capping it would hide most views behind the first eight).
        const digest = sources.filter(s => s.kind === 'view' || s.kind === 'character');
        return { items: digest, totalMatches: digest.length };
    }
    const scored = [];
    for (const source of sources) {
        const label = source.label.toLowerCase();
        const sublabel = (source.sublabel || '').toLowerCase();
        let score = -1;
        if (label.startsWith(q)) score = 0;
        else if (label.includes(q)) score = 1;
        else if (sublabel.includes(q)) score = 2;
        if (score >= 0) scored.push({ source, score });
    }
    scored.sort((a, b) => a.score - b.score || a.source.label.localeCompare(b.source.label));
    const totalMatches = scored.length;
    const items = capSources(scored.map(entry => entry.source));
    return { items, totalMatches };
}

// Group-order-preserving cap: groups keep their first-appearance order, each
// group contributes at most PALETTE_GROUP_CAP, and the whole list never
// exceeds PALETTE_TOTAL_CAP.
function capSources(sources) {
    const perGroup = new Map();
    for (const source of sources) {
        if (!perGroup.has(source.group)) perGroup.set(source.group, []);
        perGroup.get(source.group).push(source);
    }
    const capped = [];
    for (const group of perGroup.values()) {
        capped.push(...group.slice(0, PALETTE_GROUP_CAP));
        if (capped.length >= PALETTE_TOTAL_CAP) break;
    }
    return capped.slice(0, PALETTE_TOTAL_CAP);
}

/**
 * Load everything the palette searches, fail-soft per leg. The lane batch
 * rides loadEntityLaneRows with the client's lane filter (a player client
 * fires ONLY the maps GET — never the GM-only 403s); monsters load ONLY for
 * a GM (the owner law is enforced at the fetch boundary, not just at render);
 * spells load for everyone from the ONE resolved ruleset. Both data loaders
 * cache and dedupe in-flight fetches (dataLoader), so repeated opens are
 * cheap; the campaign lanes fetch fresh on every open (the planner precedent —
 * honesty over cache staleness, and no SSE subscription is involved).
 */
export async function loadPaletteData({ campaignName, isLocalhost, ruleset }) {
    const lanes = isLocalhost ? Object.keys(ENTITY_LINK_VIEWS) : PLAYER_LANES;
    const [laneRows, monsters, spells] = await Promise.all([
        loadEntityLaneRows(campaignName, lanes),
        isLocalhost ? loadMonsters() : Promise.resolve([]),
        loadSpells(ruleset),
    ]);
    return { laneRows, monsters, spells };
}