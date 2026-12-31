// P3-03 prose name cross-links — the Chronicle's real scale is PROSE: the
// narrative markdown the GM and players write, where most entity names live.
// This module makes those names doors WITHOUT touching the compose model or
// the export: it transforms the markdown handed to the ONE sanitizer sink
// (renderMarkdown), wrapping exact lane-name mentions in fragment links the
// view intercepts on click (a fragment href survives DOMPurify's default URI
// law; see sanitize.js). PURE — no fetches, no DOM.
//
// Honest-match rules (owner question 2027-01-01: "won't the chronicle usually
// hold many more things?" — the answer is exact matches only, never fuzz):
//   • EXACT, case-sensitive, word-boundary mentions of a lane's `name` —
//     "Grixxa" inside "Grixxanth" is NOT a mention;
//   • a name owned by TWO lanes (ambiguous) links NOTHING — plain ink beats a
//     coin-flip door;
//   • code spans and existing markdown links/images are protected bytes —
//     never rewritten;
//   • a failed lane leg contributes no names (fewer links, never wrong ones);
//   • every occurrence links (first-only would read as a bug).
// The export markdown is built from the compose model, NOT this transform —
// paper and .md files carry plain names by law.

import { loadQuests } from '../campaign/questsService.js';
import { loadNPCs } from '../npcs/npcsService.js';
import { loadFactions } from '../campaign/factionsService.js';
import { loadSettlements } from '../campaign/settlementsService.js';
import { loadDungeons } from '../campaign/dungeonsService.js';
import { loadEncounters } from '../encounters/encountersService.js';
import { loadMaps } from '../maps/mapsService.js';
import { loadSessions } from '../campaign/sessionsService.js';

// Lane -> the view that owns the entity (view-level doors, the Atlas v1 door
// law). The owner's enumeration (2027-01-01): "most anything can be in the
// chronicle like a quest, npc, settlement, dungeon, faction, etc." — every
// lane with a NAMED story entity and a destination view rides here.
// Deliberate exclusions, each with a reason:
//   • notes — the lane key is an id and the label is a derived description;
//   • characters — the sheet is a per-selected-character surface, no door;
//   • monsters / loot items / travel events — they appear in the story but
//     have NO destination view; a door there would be a false promise;
//   • inventory items — loot-scale nouns, not story entities.
export const ENTITY_LINK_VIEWS = {
    quests: 'quests',
    npcs: 'npcs',
    factions: 'factions',
    settlements: 'settlements',
    dungeons: 'dungeons',
    encounters: 'encounter',
    maps: 'mapsManager',
    sessions: 'sessions',
};

const LANE_LOADERS = [
    ['quests', loadQuests, 'quests'],
    ['npcs', loadNPCs, 'npcs'],
    ['factions', loadFactions, 'factions'],
    ['settlements', loadSettlements, 'settlements'],
    ['dungeons', loadDungeons, 'dungeons'],
    ['encounters', loadEncounters, 'encounters'],
    ['maps', loadMaps, 'maps'],
    ['sessions', loadSessions, 'sessions'],
];

/**
 * Load every lane the digest-of-names reads, fail-soft per leg: a rejected
 * leg arrives as null (contributes no names). The services own their one
 * console line per failure; this wrapper logs nothing.
 *
 * `lanes` optionally narrows the batch to a subset of lane keys (the command
 * palette loads only the lanes its client may read — a player client must
 * never fire the GM-only GETs). Default null = every lane.
 */
export async function loadEntityLaneRows(campaignName, lanes = null) {
    const wanted = lanes ? LANE_LOADERS.filter(([key]) => lanes.includes(key)) : LANE_LOADERS;
    const settled = await Promise.allSettled(wanted.map(([, fn]) => fn(campaignName)));
    const rows = {};
    settled.forEach((result, i) => {
        const [key, , responseKey] = wanted[i];
        if (result.status !== 'fulfilled') {
            rows[key] = null;
            return;
        }
        const value = result.value;
        rows[key] = Array.isArray(value) ? value : (value?.[responseKey] || []);
    });
    return rows;
}

/**
 * name -> view for every lane name owned by EXACTLY ONE lane. Ambiguous
 * names (same name in two lanes) are dropped — plain ink, never a coin-flip
 * door. Rows without a usable `name` are skipped.
 */
export function buildEntityLinkMap(laneRows) {
    const owners = new Map();
    for (const [lane, view] of Object.entries(ENTITY_LINK_VIEWS)) {
        const rows = laneRows[lane];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
            const name = row && typeof row.name === 'string' ? row.name.trim() : '';
            if (!name) continue;
            if (!owners.has(name)) owners.set(name, new Set());
            owners.get(name).add(view);
        }
    }
    const map = new Map();
    for (const [name, views] of owners) {
        if (views.size === 1) map.set(name, [...views][0]);
    }
    return map;
}

// Fragment separator is '/' — '|' would be percent-encoded by the URL
// serializer (%7C), breaking prefix matching on getAttribute('href'); '/'
// survives verbatim inside a fragment.
export const ENTITY_LINK_PREFIX = '#chronicle-entity/';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeLinkText = (text) => text.replace(/(\[|\])/g, '\\$1');

// Protected bytes: code spans and existing inline links/images — never
// rewritten (a name inside a code span is code; a name inside an existing
// link already has a door of its own).
const PROTECTED = /(`+[^`]*`+|!?\[[^\]]*\]\([^)]*\))/g;

/**
 * Wrap exact lane-name mentions in markdown fragment links the view intercepts
 * on click. Single pass over a combined longest-first alternation so a shorter
 * name can never match inside an earlier replacement's output.
 */
export function linkEntityNames(markdown, map) {
    if (typeof markdown !== 'string' || markdown === '') return markdown;
    if (!(map instanceof Map) || map.size === 0) return markdown;
    const names = [...map.keys()].sort((a, b) => b.length - a.length);
    const combined = new RegExp(
        `(?<![A-Za-z0-9])(${names.map(escapeRegExp).join('|')})(?![A-Za-z0-9])`,
        'g',
    );
    const wrap = (segment) => segment.replace(combined,
        (match) => `[${escapeLinkText(match)}](${ENTITY_LINK_PREFIX}${map.get(match)})`);

    let out = '';
    let cursor = 0;
    PROTECTED.lastIndex = 0;
    let match = PROTECTED.exec(markdown);
    while (match !== null) {
        out += wrap(markdown.slice(cursor, match.index));
        out += match[0];
        cursor = match.index + match[0].length;
        match = PROTECTED.exec(markdown);
    }
    out += wrap(markdown.slice(cursor));
    return out;
}

/** Parse an intercepted href back to its view; null for anything else. */
export function parseEntityLinkHref(href) {
    if (typeof href !== 'string' || !href.startsWith(ENTITY_LINK_PREFIX)) return null;
    const view = href.slice(ENTITY_LINK_PREFIX.length);
    return Object.values(ENTITY_LINK_VIEWS).includes(view) ? { view } : null;
}