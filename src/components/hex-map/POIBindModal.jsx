import { useEffect, useState } from 'react';
import { loadSettlements } from '../../services/campaign/settlementsService.js';
import { loadDungeons } from '../../services/campaign/dungeonsService.js';
import { loadEncounters } from '../../services/encounters/encountersService.js';
import { loadQuests } from '../../services/campaign/questsService.js';
import { loadNPCs } from '../../services/npcs/npcsService.js';
import { loadFactions } from '../../services/campaign/factionsService.js';
import QuestStatusPill from '../common/QuestStatusPill.jsx';

/**
 * POI bind editor (map-campaign-weave plan §1; generalized for settlement
 * BUILDING rows in settlement-maps plan §4 item 5.4) — the GM-authored
 * binding surface opened from the POI context menu's Bind… row and the
 * settlement building inspector's bindings button. Staged-draft modal:
 * every toggle edits a local draft, Apply commits it through the caller's
 * row merge (`rowWithBindings` — the shared absence-is-unbound law),
 * Cancel/Escape discard with zero writes (the modal-family dismiss law).
 *
 * The entity is row-shaped: anything carrying { id, label?|name? } plus the
 * binding keys — a hex POI row or a settlement building row. The display
 * name resolves label-first, then name.
 *
 * WHY GM LANES, NOT BOARD LANES: this is a GM authoring surface — the picker
 * lists come from the full entity lanes (drafts included: the GM's choice to
 * pre-bind a draft is theirs; drafts stay invisible to players until
 * approved, so a draft binding simply resolves to nothing on the board until
 * then). The saved binding keys are the lanes' own ids: settlementId = the
 * settlement NAME (idField 'name'), npcIds = NPC names, questIds/factionTags
 * = row uuids, encounterId = the encounter NAME (the lane index key — the
 * dungeonId precedent, single encounter per row).
 *
 * Name-match assist (plan §1, the starter-campaign case): a settlement POI
 * whose label equals a settlement name offers one-click "Link to <name>".
 *
 * Chrome: the TravelChallengeModal precedent (role=dialog, dark, phone-legible
 * via max-width/max-height + internal scroll); styles in HexMap.css
 * `.poi-bind-*`. The sections are hoisted module components (the
 * complexity-ceiling law — the main export stays a composition of them).
 */

const emptyDraft = (entity) => ({
    settlementId: entity.settlementId || '',
    dungeonId: entity.dungeonId || '',
    encounterId: entity.encounterId || '',
    questIds: Array.isArray(entity.questIds) ? [...entity.questIds] : [],
    npcIds: Array.isArray(entity.npcIds) ? [...entity.npcIds] : [],
    factionTags: Array.isArray(entity.factionTags) ? [...entity.factionTags] : [],
});

// The display name of any bindable row (a POI carries `label`, a settlement
// building carries `name` — the generalized entity law).
const entityName = (entity) => entity.label || entity.name || '';

const unwrap = (body, key) => (Array.isArray(body) ? body : (Array.isArray(body?.[key]) ? body[key] : []));

const toggleId = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function BindSection({ title, testId, children }) {
    return (
        <div className="poi-bind-section" data-testid={testId}>
            <span className="poi-bind-section-title">{title}</span>
            {children}
        </div>
    );
}

function CheckRow({ testId, checked, onToggle, label, badge }) {
    return (
        <label className="poi-bind-check">
            <input
                type="checkbox"
                data-testid={testId}
                checked={checked}
                onChange={onToggle}
            />
            <span className="poi-bind-check-label">{label}</span>
            {badge}
        </label>
    );
}

// ── Section 1: settlement (search + name-match assist + unbind) ───────────
function SettlementBindSection({ settlements, poiLabel, draft, onDraft }) {
    const [search, setSearch] = useState('');
    const normalizedLabel = (poiLabel || '').trim().toLowerCase();
    // Name-match assist: the starter seed's settlement POI carries the
    // settlement's exact name — one click links it (plan §1).
    const nameMatch = settlements.find(
        (s) => s.name && s.name.trim().toLowerCase() === normalizedLabel,
    ) || null;
    const filtered = settlements.filter((s) => {
        if (!search.trim()) return true;
        return (s.name || '').toLowerCase().includes(search.trim().toLowerCase());
    });
    return (
        <BindSection title="Settlement" testId="poi-bind-settlement">
            {draft.settlementId && (
                <div className="poi-bind-current">
                    <span>Bound: <strong>{draft.settlementId}</strong></span>
                    <button
                        type="button"
                        className="poi-bind-unbind"
                        data-testid="poi-bind-settlement-unbind"
                        onClick={() => onDraft({ ...draft, settlementId: '' })}
                    >
                        Unbind
                    </button>
                </div>
            )}
            {nameMatch && nameMatch.name !== draft.settlementId && (
                <button
                    type="button"
                    className="poi-bind-name-match"
                    data-testid="poi-bind-name-match"
                    onClick={() => onDraft({ ...draft, settlementId: nameMatch.name })}
                    title={`This POI is named "${nameMatch.name}" — link it in one press`}
                >
                    <i className="fa-solid fa-wand-magic-sparkles"></i> Link to {nameMatch.name}
                </button>
            )}
            <input
                type="text"
                className="poi-bind-search"
                data-testid="poi-bind-settlement-search"
                placeholder="Search settlements by name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
            <div className="poi-bind-list">
                {filtered.length === 0 && (
                    <span className="poi-bind-empty">No settlements{search.trim() ? ' match' : ' yet'}.</span>
                )}
                {filtered.map((s) => (
                    <button
                        key={s.name}
                        type="button"
                        className={`poi-bind-pick${s.name === draft.settlementId ? ' selected' : ''}`}
                        onClick={() => onDraft({ ...draft, settlementId: s.name })}
                    >
                        {s.name}
                        {s.size ? <span className="poi-bind-pick-meta"> {s.size}</span> : null}
                    </button>
                ))}
            </div>
        </BindSection>
    );
}

// ── Section 1b: dungeon (single-select, search + unbind) — dungeons-lane plan
// Phase 2. The dungeons lane is GM-only (no board read), and this modal is
// already a GM-authoring surface (every lane it loads is GM-gated), so the
// picker lists the full dungeons lane. Single-select like the settlement
// section (dungeonId is a name, the settlements precedent).
function DungeonBindSection({ dungeons, draft, onDraft }) {
    const [search, setSearch] = useState('');
    const filtered = dungeons.filter((d) => {
        if (!search.trim()) return true;
        return (d.name || '').toLowerCase().includes(search.trim().toLowerCase());
    });
    return (
        <BindSection title="Dungeon" testId="poi-bind-dungeon">
            {draft.dungeonId && (
                <div className="poi-bind-current">
                    <span>Bound: <strong>{draft.dungeonId}</strong></span>
                    <button
                        type="button"
                        className="poi-bind-unbind"
                        data-testid="poi-bind-dungeon-unbind"
                        onClick={() => onDraft({ ...draft, dungeonId: '' })}
                    >
                        Unbind
                    </button>
                </div>
            )}
            <input
                type="text"
                className="poi-bind-search"
                data-testid="poi-bind-dungeon-search"
                placeholder="Search dungeons by name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
            <div className="poi-bind-list">
                {filtered.length === 0 && (
                    <span className="poi-bind-empty">No dungeons{search.trim() ? ' match' : ' yet'}.</span>
                )}
                {filtered.map((d) => (
                    <button
                        key={d.name}
                        type="button"
                        className={`poi-bind-pick${d.name === draft.dungeonId ? ' selected' : ''}`}
                        data-testid={`poi-bind-dungeon-${d.name}`}
                        onClick={() => onDraft({ ...draft, dungeonId: d.name })}
                    >
                        {d.name}
                        {d.tags ? <span className="poi-bind-pick-meta"> {d.tags}</span> : null}
                    </button>
                ))}
            </div>
        </BindSection>
    );
}

// ── Section 1c: encounter (single-select, search + unbind) — encounter-map-
// bindings Phase 2. Mirrors the dungeon section exactly: single-select on the
// encounter NAME (the lane index key — the dungeonId/settlementId precedent,
// one encounter per row). The list row is the server's listRowOf projection
// ({ name, savedAt, effectiveXP, … }); the XP readout is the cheap meta the
// row carries (the dungeon section's tags slot).
function EncounterBindSection({ encounters, draft, onDraft }) {
    const [search, setSearch] = useState('');
    const filtered = encounters.filter((e) => {
        if (!search.trim()) return true;
        return (e.name || '').toLowerCase().includes(search.trim().toLowerCase());
    });
    return (
        <BindSection title="Encounter" testId="poi-bind-encounter">
            {draft.encounterId && (
                <div className="poi-bind-current">
                    <span>Bound: <strong>{draft.encounterId}</strong></span>
                    <button
                        type="button"
                        className="poi-bind-unbind"
                        data-testid="poi-bind-encounter-unbind"
                        onClick={() => onDraft({ ...draft, encounterId: '' })}
                    >
                        Unbind
                    </button>
                </div>
            )}
            <input
                type="text"
                className="poi-bind-search"
                data-testid="poi-bind-encounter-search"
                placeholder="Search encounters by name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
            <div className="poi-bind-list">
                {filtered.length === 0 && (
                    <span className="poi-bind-empty">No encounters{search.trim() ? ' match' : ' yet'}.</span>
                )}
                {filtered.map((e) => (
                    <button
                        key={e.name}
                        type="button"
                        className={`poi-bind-pick${e.name === draft.encounterId ? ' selected' : ''}`}
                        data-testid={`poi-bind-encounter-${e.name}`}
                        onClick={() => onDraft({ ...draft, encounterId: e.name })}
                    >
                        {e.name}
                        {e.effectiveXP ? <span className="poi-bind-pick-meta"> {e.effectiveXP} XP</span> : null}
                    </button>
                ))}
            </div>
        </BindSection>
    );
}

// ── Section 2: quests (checkbox list, status pills) ───────────────────────
function QuestBindSection({ quests, draft, onDraft }) {
    return (
        <BindSection title="Quests anchored here" testId="poi-bind-quests">
            <div className="poi-bind-list">
                {quests.length === 0 && <span className="poi-bind-empty">No quests yet.</span>}
                {quests.map((quest) => (
                    <CheckRow
                        key={quest.id}
                        testId={`poi-bind-quest-${quest.id}`}
                        checked={draft.questIds.includes(quest.id)}
                        onToggle={() => onDraft({ ...draft, questIds: toggleId(draft.questIds, quest.id) })}
                        label={quest.name}
                        badge={<QuestStatusPill status={quest.status} />}
                    />
                ))}
            </div>
        </BindSection>
    );
}

// ── Section 3: NPCs present here (checkbox list, attitude meta) ───────────
function NpcBindSection({ npcs, draft, onDraft }) {
    return (
        <BindSection title="NPCs present here" testId="poi-bind-npcs">
            <div className="poi-bind-list">
                {npcs.length === 0 && <span className="poi-bind-empty">No NPCs yet.</span>}
                {npcs.map((npc) => (
                    <CheckRow
                        key={npc.name}
                        testId={`poi-bind-npc-${npc.name}`}
                        checked={draft.npcIds.includes(npc.name)}
                        onToggle={() => onDraft({ ...draft, npcIds: toggleId(draft.npcIds, npc.name) })}
                        label={npc.name}
                        badge={npc.attitude ? <span className="poi-bind-pick-meta">{npc.attitude}</span> : null}
                    />
                ))}
            </div>
        </BindSection>
    );
}

// ── Section 4: faction interest (checkbox list) ───────────────────────────
function FactionBindSection({ factions, draft, onDraft }) {
    return (
        <BindSection title="Faction interest" testId="poi-bind-factions">
            <div className="poi-bind-list">
                {factions.length === 0 && <span className="poi-bind-empty">No factions yet.</span>}
                {factions.map((faction) => (
                    <CheckRow
                        key={faction.id}
                        testId={`poi-bind-faction-${faction.id}`}
                        checked={draft.factionTags.includes(faction.id)}
                        onToggle={() => onDraft({ ...draft, factionTags: toggleId(draft.factionTags, faction.id) })}
                        label={faction.name}
                    />
                ))}
            </div>
        </BindSection>
    );
}

function POIBindModal({ campaignName, entity, onClose, onApply }) {
    const [loading, setLoading] = useState(true);
    const [lanes, setLanes] = useState({ settlements: [], dungeons: [], encounters: [], quests: [], npcs: [], factions: [] });
    const [draft, setDraft] = useState(() => emptyDraft(entity));

    // Lane load on open (the modal is transient — zero cost when unused). The
    // dungeons + encounters lanes are GM-only like every other lane this modal
    // loads (the modal itself is a GM-authoring surface), so a plain load is
    // correct.
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        Promise.allSettled([
            loadSettlements(campaignName),
            loadDungeons(campaignName),
            loadEncounters(campaignName),
            loadQuests(campaignName),
            loadNPCs(campaignName),
            loadFactions(campaignName),
        ]).then(([settlements, dungeons, encounters, quests, npcs, factions]) => {
            if (cancelled) return;
            setLanes({
                settlements: settlements.status === 'fulfilled' ? unwrap(settlements.value, 'settlements') : [],
                dungeons: dungeons.status === 'fulfilled' ? unwrap(dungeons.value, 'dungeons') : [],
                encounters: encounters.status === 'fulfilled' ? unwrap(encounters.value, 'encounters') : [],
                quests: quests.status === 'fulfilled' ? unwrap(quests.value, 'quests') : [],
                npcs: npcs.status === 'fulfilled' ? unwrap(npcs.value, 'npcs') : [],
                factions: factions.status === 'fulfilled' ? unwrap(factions.value, 'factions') : [],
            });
            setLoading(false);
        });
        return () => { cancelled = true; };
    }, [campaignName]);

    // Escape = dismiss-zero-write (the modal-family law).
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    return (
        <div className="poi-bind-overlay no-print">
            <div
                className="poi-bind-modal"
                data-testid="poi-bind-modal"
                role="dialog"
                aria-modal="true"
                aria-label={`Bind story links to ${entityName(entity) || 'POI'}`}
            >
                <div className="poi-bind-header">
                    <div className="poi-bind-title-group">
                        <span className="poi-bind-kind">
                            <i className="fa-solid fa-link"></i> Story bindings · GM only
                        </span>
                        <span className="poi-bind-title">{entityName(entity)}</span>
                    </div>
                    <button
                        type="button"
                        className="poi-bind-close"
                        onClick={onClose}
                        title="Close"
                        aria-label="Close"
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div className="poi-bind-body">
                    {loading && <p className="poi-bind-loading">Loading campaign lanes…</p>}
                    {!loading && (
                        <SettlementBindSection
                            settlements={lanes.settlements}
                            poiLabel={entityName(entity)}
                            draft={draft}
                            onDraft={setDraft}
                        />
                    )}
                    {!loading && (
                        <DungeonBindSection
                            dungeons={lanes.dungeons}
                            draft={draft}
                            onDraft={setDraft}
                        />
                    )}
                    {!loading && (
                        <EncounterBindSection
                            encounters={lanes.encounters}
                            draft={draft}
                            onDraft={setDraft}
                        />
                    )}
                    {!loading && (
                        <QuestBindSection quests={lanes.quests} draft={draft} onDraft={setDraft} />
                    )}
                    {!loading && (
                        <NpcBindSection npcs={lanes.npcs} draft={draft} onDraft={setDraft} />
                    )}
                    {!loading && (
                        <FactionBindSection factions={lanes.factions} draft={draft} onDraft={setDraft} />
                    )}
                </div>

                <div className="poi-bind-footer">
                    <button type="button" className="poi-bind-cancel" data-testid="poi-bind-cancel" onClick={onClose}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="poi-bind-apply"
                        data-testid="poi-bind-apply"
                        onClick={() => onApply(entity.id, draft)}
                        title="Write the bindings to the map (one autosave)"
                    >
                        Apply bindings
                    </button>
                </div>
            </div>
        </div>
    );
}

export default POIBindModal;