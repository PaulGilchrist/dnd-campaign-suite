// Loose Threads digest (visual-enhancement plan P3-02) — the GM's continuity
// aid: open quests, NPCs the party has not met yet, faction influence drift
// since the last played session, and leftovers from the previous session.
// PURE derivation over lanes Sessions already loads — it never fetches and
// never writes. Owner rulings 2026-12-31 settle the three semantics this
// module encodes:
//   1. "unseen NPC" = a NEW `met` flag on the NPC row (GM-toggled in the
//      editor); anything not explicitly `met === true` is unseen. Legacy rows
//      without the field are unseen — absence has ONE defined reading, never
//      a dual-shape branch.
//   2. "faction drift" = current influence vs the `factionSnapshot` stamped on
//      the most recent PLAYED session that carries one (stamped by Mark-as-
//      Played). No baseline yet is an honest empty state, never a fabricated
//      one.
//   3. "carried-over hooks" = leftovers from the previous session (played or
//      planned): unchecked CUSTOM checklist items + its notes. Auto checklist
//      items are link-derived prep, not the GM's own reminders.
// Fail-soft legs: a lane that failed to load arrives as null and is reported
// in `failedLegs` — the digest never reads a failed leg as an empty list
// (that would fabricate "no open quests").
import { normalizeQuestStatus } from './questStatusDisplay.js';

// Recency key for "the previous session": playedAt (ISO) when played, else
// the session date, else ''. Lexicographic on ISO-shaped strings is correct.
function sessionRecency(session) {
    return session.playedAt || session.date || '';
}

// The previous session = the most recent session that is NOT the one being
// planned, preferring playedAt over date. Ties keep list order (Array.sort is
// stable). Returns null when there is no other session at all.
export function findPreviousSession(sessions, planningSessionName) {
    const others = (sessions || []).filter(s => s && s.name !== planningSessionName);
    if (others.length === 0) return null;
    return [...others].sort((a, b) => sessionRecency(b).localeCompare(sessionRecency(a)))[0];
}

// The faction-drift baseline = the most recent PLAYED session whose
// factionSnapshot is a plain object. Returns { sessionName, snapshot } or null.
export function findDriftBaseline(sessions) {
    const played = (sessions || []).filter(s =>
        s && s.status === 'played'
        && s.factionSnapshot && typeof s.factionSnapshot === 'object' && !Array.isArray(s.factionSnapshot));
    if (played.length === 0) return null;
    const newest = [...played].sort((a, b) => sessionRecency(b).localeCompare(sessionRecency(a)))[0];
    return { sessionName: newest.name, snapshot: newest.factionSnapshot };
}

// Open quests — the lane's own status law: anything that normalizes to
// 'active' is open (questStatusDisplay owns that normalization).
function buildOpenQuests(quests) {
    if (!Array.isArray(quests)) return [];
    return quests.filter(q => q && normalizeQuestStatus(q.status) === 'active').map(q => q.name);
}

// Unseen NPCs — the owner's Met-flag ruling: unseen until the GM marks them
// met. A row without the field has never been marked, so it is unseen.
function buildUnseenNpcs(npcs) {
    if (!Array.isArray(npcs)) return [];
    return npcs.filter(n => n && n.met !== true).map(n => n.name);
}

// Faction drift — only factions present in BOTH the baseline snapshot and
// the current lane can drift; a faction added after the baseline has no
// prior value to compare (honest omission, not a fabricated delta).
function buildFactionDrift(sessions, factions) {
    const baseline = findDriftBaseline(sessions);
    const rows = [];
    if (baseline && Array.isArray(factions)) {
        for (const faction of factions) {
            if (!faction || !(faction.name in baseline.snapshot)) continue;
            const from = baseline.snapshot[faction.name];
            if (faction.influence !== from) {
                rows.push({ name: faction.name, from, to: faction.influence });
            }
        }
    }
    return { baselineSession: baseline ? baseline.sessionName : null, rows };
}

// Carried-over hooks — the previous session's own leftovers. null when
// there is no previous session; empty leftovers still render the session
// name so the GM sees the digest checked it.
function buildCarriedHooks(sessions, planningSessionName) {
    const previous = findPreviousSession(sessions, planningSessionName);
    if (!previous) return null;
    const checklist = Array.isArray(previous.checklist) ? previous.checklist : [];
    return {
        sessionName: previous.name,
        unchecked: checklist
            .filter(item => item && !item.auto && !item.done)
            .map(item => ({ id: item.id, label: item.label })),
        notes: typeof previous.notes === 'string' ? previous.notes.trim() : '',
    };
}

/**
 * Build the digest. `quests`/`npcs`/`factions` are raw lane rows or null when
 * that leg failed to load (fail-soft per leg — see module header).
 * Returns:
 *   { failedLegs: string[], openQuests: string[], unseenNpcs: string[],
 *     factionDrift: { baselineSession: string|null, rows: [{name, from, to}] },
 *     carriedHooks: { sessionName, unchecked: [{id, label}], notes } | null }
 */
export function buildLooseThreads({ sessions = [], quests = null, npcs = null, factions = null, planningSessionName = '' }) {
    const failedLegs = [];
    if (!Array.isArray(quests)) failedLegs.push('quests');
    if (!Array.isArray(npcs)) failedLegs.push('npcs');
    if (!Array.isArray(factions)) failedLegs.push('factions');

    return {
        failedLegs,
        openQuests: buildOpenQuests(quests),
        unseenNpcs: buildUnseenNpcs(npcs),
        factionDrift: buildFactionDrift(sessions, factions),
        carriedHooks: buildCarriedHooks(sessions, planningSessionName),
    };
}

/**
 * The factionSnapshot Mark-as-Played stamps onto the session row: the current
 * influence of every faction, keyed by NAME (the join key every other lane
 * uses — links, binds, and this digest all speak names). Rows without a
 * numeric influence are omitted (the server's influence validator owns that
 * shape; this never coerces).
 */
export function buildFactionSnapshot(factions) {
    const snapshot = {};
    for (const faction of factions || []) {
        if (faction && typeof faction.influence === 'number') {
            snapshot[faction.name] = faction.influence;
        }
    }
    return snapshot;
}