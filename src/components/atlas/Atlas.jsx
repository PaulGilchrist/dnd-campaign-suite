import { useCallback, useEffect, useMemo, useState } from 'react';
import usePoiStoryData from '../hex-map/hooks/usePoiStoryData.js';
import { buildPoiStory } from '../../services/maps/poiStory.js';
import { loadMaps, loadMapBindings } from '../../services/maps/mapsService.js';
import { loadSessions } from '../../services/campaign/sessionsService.js';
import { loadNotes } from '../../services/campaign/notesService.js';
import { LINK_TYPES } from '../../services/campaign/sessionPlannerUtils.js';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import './Atlas.css';

// Story Atlas (visual-enhancement plan P3-01) — the GM relationship view:
// every story bind in the campaign in ONE navigable place, with click-through
// to the owning editor. Pure read + navigate; the view authors nothing.
//
// Inputs — each lane keeps its ONE read path (the plan's "extends what
// exists"):
//   • the six board lanes + their resolution: usePoiStoryData + buildPoiStory
//     (the SAME resolver the map popovers use — dangling ids resolve to
//     nothing and the chip is honestly omitted, never a ghost);
//   • the map-bind fold (POI/building rows INSIDE the map documents — the one
//     bind surface with no board lane): loadMapBindings, GM-gated server-side;
//   • encounter links: the encounters list rows already carry
//     dungeonId/questIds/roomId (the dungeons-lane list-row projection);
//   • sessions + note labels: loadSessions / loadNotes.
//
// Liveness: lane frames route through the shared SSE client to
// usePoiStoryData.handleLaneFrame (the QuestBoard precedent — one connection,
// never a second EventSource); maps-list / sessions-list frames refetch the
// fold + extras. A POI-bind edit inside a map document rides no frame (the
// maps-list publish is dungeonId-gated) — the view remounts on every entry,
// so re-entering the Atlas is the refresh.

// The navigation atom: an entity reference the GM can click through to.
function Chip({ icon, label, title, onClick }) {
    return (
        <button type="button" className="atlas-chip" onClick={onClick} title={title}>
            <i className={`fa-solid ${icon}`} aria-hidden="true"></i>
            <span>{label}</span>
        </button>
    );
}

// Section shell with the honest empty state.
function AtlasSection({ icon, title, empty, children }) {
    return (
        <section className="atlas-section">
            <h3 className="atlas-section-header">
                <i className={`fa-solid ${icon}`} aria-hidden="true"></i> {title}
            </h3>
            {empty ? <div className="atlas-empty">{empty}</div> : children}
        </section>
    );
}

// One bound POI/building row: label + the chips its binds resolve to.
// `resolved` is the buildPoiStory output for the row — the fold's bound-row
// law (server rowHasBinding) is an EXACT mirror of hasAnyBinding, so every
// fold row resolves (dangling targets come back null/[] and omit their chip).
function BindRow({ row, resolved, onNavigate }) {
    const label = row.label || row.name || row.id;
    return (
        <div className="atlas-bind-row">
            <span className="atlas-bind-label">
                <i className={`fa-solid ${row.kind === 'building' ? 'fa-building' : 'fa-location-dot'}`} aria-hidden="true"></i>
                {label}
            </span>
            <span className="atlas-chip-row">
                {resolved.quests.map((q) => <Chip key={q.id} icon="fa-scroll" label={q.name} onClick={() => onNavigate('quests')} />)}
                {resolved.npcs.map((n) => <Chip key={n.name} icon="fa-user" label={n.name} onClick={() => onNavigate('npcs')} />)}
                {resolved.factions.map((f) => <Chip key={f.id} icon="fa-handshake" label={f.name} onClick={() => onNavigate('factions')} />)}
                {resolved.settlement && <Chip icon="fa-city" label={resolved.settlement.name} onClick={() => onNavigate('settlements')} />}
                {resolved.dungeon && <Chip icon="fa-dungeon" label={resolved.dungeon.name} onClick={() => onNavigate('dungeons')} />}
                {resolved.encounter && <Chip icon="fa-dragon" label={resolved.encounter.name} onClick={() => onNavigate('encounter')} />}
            </span>
        </div>
    );
}

function MapBindsSection({ bindings, bindingsError, bindGroups, onNavigate }) {
    return (
        <section className="atlas-section">
            <h3 className="atlas-section-header">
                <i className="fa-solid fa-link" aria-hidden="true"></i> Story binds on maps
            </h3>
            {bindingsError && (
                <div className="atlas-error">The bind graph could not be loaded — the failed leg is logged in the console.</div>
            )}
            {bindings === null && !bindingsError && <div className="atlas-loading">Reading the bind graph…</div>}
            {bindings && !bindingsError && bindings.length === 0 && (
                <div className="atlas-empty">No story bindings on any map yet — bind a POI (right-click) or a settlement building to weave it in.</div>
            )}
            {bindGroups.map(({ mapEntry, story }) => (
                <div key={mapEntry.fileName} className="atlas-map-group">
                    <div className="atlas-map-name">
                        <i className="fa-solid fa-map" aria-hidden="true"></i> {mapEntry.name}
                    </div>
                    {mapEntry.rows.map((row) => (
                        <BindRow key={row.id} row={row} resolved={story.byPoi.get(row.id)} onNavigate={onNavigate} />
                    ))}
                </div>
            ))}
        </section>
    );
}

// One encounter that carries ≥1 link: name + dungeon/room/quest chips.
// Dangling links omit their chip (the poiStory law) — the row still reads as
// linked because the GM authored it.
function EncounterLinkRow({ encounter, dungeons, quests, onNavigate }) {
    const dungeon = encounter.dungeonId
        ? dungeons.find((d) => d.name === encounter.dungeonId) || null
        : null;
    const room = dungeon && encounter.roomId
        ? (Array.isArray(dungeon.rooms) ? dungeon.rooms : []).find((r) => r.id === encounter.roomId) || null
        : null;
    const questChips = (Array.isArray(encounter.questIds) ? encounter.questIds : [])
        .map((id) => quests.find((q) => q.id === id))
        .filter(Boolean);
    return (
        <div className="atlas-bind-row">
            <span className="atlas-bind-label">
                <i className="fa-solid fa-dragon" aria-hidden="true"></i>
                {encounter.name}
            </span>
            <span className="atlas-chip-row">
                {dungeon && <Chip icon="fa-dungeon" label={dungeon.name} onClick={() => onNavigate('dungeons')} />}
                {room && <Chip icon="fa-door-open" label={room.name} title={`Room in ${dungeon.name}`} onClick={() => onNavigate('dungeons')} />}
                {questChips.map((q) => <Chip key={q.id} icon="fa-scroll" label={q.name} onClick={() => onNavigate('quests')} />)}
            </span>
        </div>
    );
}

// One dungeon ledger row: rooms (content, not navigation) + linked maps and
// encounters (the same derivations the Dungeons planner shows, cross-cut).
function DungeonLedgerRow({ dungeon, maps, encounters, onNavigate }) {
    const linkedMaps = maps.filter((m) => m.dungeonId === dungeon.name);
    const linkedEncounters = encounters.filter((e) => e.dungeonId === dungeon.name);
    const rooms = Array.isArray(dungeon.rooms) ? dungeon.rooms : [];
    return (
        <div className="atlas-bind-row">
            <span className="atlas-bind-label">
                <Chip icon="fa-dungeon" label={dungeon.name} onClick={() => onNavigate('dungeons')} />
            </span>
            <span className="atlas-chip-row">
                {rooms.map((room) => (
                    <span key={room.id} className="atlas-room-chip" title="Room — edited in the Dungeons planner">{room.name}</span>
                ))}
                {linkedMaps.map((m) => <Chip key={m.fileName} icon="fa-map" label={m.name} onClick={() => onNavigate('mapsManager')} />)}
                {linkedEncounters.map((e) => <Chip key={e.name} icon="fa-dragon" label={e.name} onClick={() => onNavigate('encounter')} />)}
            </span>
        </div>
    );
}

// Session link values: maps/encounters/npcs/quests/settlements store NAMES
// (the planner picker stores value: name); notes store the note id. The note
// label mirrors the Sessions picker law (first 60 markdown-stripped chars of
// the description, id as fallback) so the chip is readable, never a ghost id.
const SESSION_LINK_VIEWS = {
    maps: 'mapsManager', encounters: 'encounter', npcs: 'npcs',
    quests: 'quests', settlements: 'settlements', notes: 'notes',
};

function sessionLinkLabel(linkTypeKey, value, notes) {
    if (linkTypeKey !== 'notes') return value;
    const note = notes.find((n) => n.id === value);
    if (!note) return value;
    const stripped = (note.description || '').replace(/[#*_>`]/g, '').trim();
    return stripped.substring(0, 60) || value;
}

function SessionRow({ session, notes, onNavigate }) {
    const links = session.links || {};
    return (
        <div className="atlas-bind-row">
            <span className="atlas-bind-label">
                <Chip icon="fa-calendar-check" label={session.name} onClick={() => onNavigate('sessions')} />
                {session.status && <span className="atlas-session-status">{session.status}</span>}
            </span>
            <span className="atlas-chip-row">
                {LINK_TYPES.map((linkType) => (links[linkType.key] || []).map((value) => (
                    <Chip
                        key={`${linkType.key}-${value}`}
                        icon={linkType.icon}
                        label={sessionLinkLabel(linkType.key, value, notes)}
                        onClick={() => onNavigate(SESSION_LINK_VIEWS[linkType.key])}
                    />
                )))}
            </span>
        </div>
    );
}

export default function Atlas({ campaignName, onNavigate }) {
    const { lanes, handleLaneFrame } = usePoiStoryData(campaignName);
    const [bindings, setBindings] = useState(null); // null = loading, [] = empty
    const [bindingsError, setBindingsError] = useState(false);
    const [sessions, setSessions] = useState([]);
    const [notes, setNotes] = useState([]);
    const [maps, setMaps] = useState([]);

    const loadBindings = useCallback(() => {
        setBindings(null);
        setBindingsError(false);
        loadMapBindings(campaignName)
            .then((data) => setBindings(Array.isArray(data.maps) ? data.maps : []))
            .catch(() => setBindingsError(true)); // the service owns the one console line
    }, [campaignName]);

    const loadExtras = useCallback(() => {
        // Fail-soft per leg (the usePoiStoryData idiom): a failed leg stays
        // empty — its section honestly shows the empty state; each service
        // owns the one console line per failure.
        Promise.allSettled([loadSessions(campaignName), loadNotes(campaignName), loadMaps(campaignName)])
            .then(([sessionsRes, notesRes, mapsRes]) => {
                setSessions(sessionsRes.status === 'fulfilled' ? (sessionsRes.value.sessions || []) : []);
                setNotes(notesRes.status === 'fulfilled' ? (notesRes.value.notes || []) : []);
                setMaps(mapsRes.status === 'fulfilled' ? mapsRes.value.maps : []);
            });
    }, [campaignName]);

    useEffect(() => {
        loadBindings();
        loadExtras();
    }, [campaignName, loadBindings, loadExtras]);

    // ONE funnel (the useSettlementWeave precedent): lane frames keep the six
    // resolution lanes live; maps-list / sessions-list frames refetch the fold
    // + extras. The shared SSE client is the only connection.
    const handleAtlasEvent = useCallback((event) => {
        handleLaneFrame(event);
        const key = event?.key;
        if (!key) return;
        if (key === `maps-list-${campaignName}`) {
            loadBindings();
            loadExtras();
        }
        if (key === `sessions-list-${campaignName}`) {
            loadExtras();
        }
    }, [campaignName, handleLaneFrame, loadBindings, loadExtras]);

    useEffect(() => {
        if (!campaignName) return undefined;
        return subscribeToSSE(campaignName, handleAtlasEvent);
    }, [campaignName, handleAtlasEvent]);

    // Places: settlements + maps carrying a settlement/dungeon stamp.
    const placeMaps = useMemo(() => maps.filter((m) => m.settlementId || m.dungeonId), [maps]);

    // The fold resolved per map group through the EXISTING resolver — POI ids
    // are per-map ("poi-0" repeats across maps), so the groups stay separate.
    const bindGroups = useMemo(() => {
        if (!bindings) return [];
        return bindings.map((mapEntry) => ({ mapEntry, story: buildPoiStory(mapEntry.rows, lanes) }));
    }, [bindings, lanes]);

    const linkedEncounters = useMemo(
        () => lanes.encounters.filter((e) => e.dungeonId
            || (Array.isArray(e.questIds) && e.questIds.length > 0)
            || e.roomId),
        [lanes.encounters],
    );

    const placesEmpty = lanes.settlements.length === 0 && placeMaps.length === 0;

    return (
        <div className="campaign-tool atlas-view ct-container" data-testid="atlas-view">
            <div className="atlas-toolbar">
                {/* The Atlas is reached ONLY through the GM Screen's door (owner
                    ruling 2026-12-31: the GM hub, not the sidebar) — so the
                    hub is the only honest way back. */}
                <button
                    type="button"
                    className="ct-btn atlas-back"
                    onClick={() => onNavigate('gmScreen')}
                    title="Back to the GM Screen"
                >
                    <i className="fa-solid fa-arrow-left" aria-hidden="true"></i> GM Screen
                </button>
                <h2><i className="fas fa-circle-nodes"></i> Atlas</h2>
                <span className="atlas-subtitle">The campaign's story binds in one view — click a name to open its editor.</span>
            </div>

            <AtlasSection
                icon="fa-map-location-dot"
                title="Places"
                empty={placesEmpty && 'No settlements or tied maps yet — the Settlements planner and the map stamps feed this view.'}
            >
                <div className="atlas-chip-row">
                    {lanes.settlements.map((s) => <Chip key={s.name} icon="fa-city" label={s.name} onClick={() => onNavigate('settlements')} />)}
                    {placeMaps.map((m) => (
                        <Chip
                            key={m.fileName}
                            icon="fa-map"
                            label={m.name}
                            title={`Tied to ${m.settlementId || m.dungeonId}`}
                            onClick={() => onNavigate('mapsManager')}
                        />
                    ))}
                </div>
            </AtlasSection>

            <MapBindsSection bindings={bindings} bindingsError={bindingsError} bindGroups={bindGroups} onNavigate={onNavigate} />

            <AtlasSection
                icon="fa-dragon"
                title="Encounters & links"
                empty={linkedEncounters.length === 0 && 'No encounter carries a dungeon, room or quest link yet.'}
            >
                {linkedEncounters.map((encounter) => (
                    <EncounterLinkRow
                        key={encounter.name}
                        encounter={encounter}
                        dungeons={lanes.dungeons}
                        quests={lanes.quests}
                        onNavigate={onNavigate}
                    />
                ))}
            </AtlasSection>

            <AtlasSection
                icon="fa-dungeon"
                title="Dungeon ledger"
                empty={lanes.dungeons.length === 0 && 'No dungeons yet — the Dungeons planner feeds this ledger.'}
            >
                {lanes.dungeons.map((dungeon) => (
                    <DungeonLedgerRow
                        key={dungeon.name}
                        dungeon={dungeon}
                        maps={maps}
                        encounters={lanes.encounters}
                        onNavigate={onNavigate}
                    />
                ))}
            </AtlasSection>

            <AtlasSection
                icon="fa-calendar-check"
                title="Sessions"
                empty={sessions.length === 0 && 'No sessions yet — the Sessions planner feeds this view.'}
            >
                {sessions.map((session) => (
                    <SessionRow key={session.name} session={session} notes={notes} onNavigate={onNavigate} />
                ))}
            </AtlasSection>
        </div>
    );
}
