import { useState, useEffect, useCallback } from 'react';
import useSSEEqualityGuard from '../../hooks/runtime/useSSEEqualityGuard.js';
import useEphemeralToast from '../map/hooks/useEphemeralToast.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { loadSettlements } from '../../services/campaign/settlementsService.js';
import { loadDungeons } from '../../services/campaign/dungeonsService.js';
import {
    FEET_PER_CELL_OPTIONS,
    DEFAULT_FEET_PER_CELL,
    DEFAULT_SETTLEMENT_GRID_SIZE,
    SETTLEMENT_GRID_MIN,
    SETTLEMENT_GRID_MAX,
} from '../../config/settlementConfig.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import GenerateDungeonModal from './GenerateDungeonModal.jsx';
import GenerateTerrainModal from './GenerateTerrainModal.jsx';
import GenerateSettlementMapModal from './GenerateSettlementMapModal.jsx';
import CarveWorldMapModal from './CarveWorldMapModal.jsx';
import AiDressButton from './AiDressButton.jsx';
import MapThumbnail from './MapThumbnail.jsx';
import { regenerateMapDocument, describeGenerationOpts } from '../../services/maps/regenerateMap.js';
import './MapsManager.css';
import DraftFlag from '../common/DraftFlag.jsx';
import GMCopilot from '../GMCopilot/GMCopilot.jsx';
import { getViewLabel } from '../../services/ui/sidebarNav.js';

// The settlement generator's modal dock (Phase 6), hoisted so the swap's
// branch + the intent's `||` defaults never inflate MapsManager's own
// complexity (the file's hoist precedent). Renders nothing while closed.
function SettlementGenModalDock({
    campaignName, createName, intent, open, isLocalhost, onClose, onMapCreated,
}) {
    if (!open) return null;
    return (
        <GenerateSettlementMapModal
            campaignName={campaignName}
            initialMapName={createName}
            initialSettlementId={intent?.settlementId || ''}
            initialSizeClass={intent?.sizeClass || 'village'}
            isLocalhost={isLocalhost}
            onClose={onClose}
            onMapCreated={onMapCreated}
        />
    );
}

const GENERATE_BUTTONS = {
    indoor: {
        icon: 'fa-solid fa-wand-magic-sparkles',
        label: 'Generate Dungeon',
        title: 'Generate a dungeon map with rooms, hallways, and doorways',
    },
    outdoor: {
        icon: 'fa-solid fa-mountain',
        label: 'Generate Terrain',
        title: 'Generate a terrain map with biomes',
    },
    settlement: {
        icon: 'fa-solid fa-city',
        label: 'Generate Settlement',
        title: 'Generate a town with roads, plots and named buildings',
    },
};

// The map-kind labels shared by the create radios and the list-row badges —
// one vocabulary, the doc `type` enum (settlement-maps plan §3.4 seam 8).
const MAP_TYPE_LABELS = {
    indoor: 'Indoor',
    outdoor: 'Outdoor',
    settlement: 'Settlement',
};

// Create-lane type radios (settlement-maps plan §3.4 seam 8): hoisted out of
// MapsManager to keep the component under its complexity ceiling — the active
// class ternaries and the radio wiring live here, the state lives above.
function MapTypeRadios({ mapType, setMapType }) {
    const radios = [
        { value: 'indoor', icon: 'fa-solid fa-dungeon', label: 'Indoor' },
        { value: 'outdoor', icon: 'fa-solid fa-tree', label: 'Outdoor' },
        { value: 'settlement', icon: 'fa-solid fa-city', label: 'Settlement' },
    ];
    return (
        <div className="map-type-selector">
            {radios.map(({ value, icon, label }) => (
                <label key={value} className={`map-type-option ${mapType === value ? 'active' : ''}`}>
                    <input type="radio" name="mapType" value={value} checked={mapType === value}
                        onChange={() => setMapType(value)} />
                    <i className={icon}></i> {label}
                </label>
            ))}
        </div>
    );
}

// Settlement create choices (settlement-maps plan §2.2): the per-doc board
// scale, the board size and the OPTIONAL 1:1 settlement link. Renders ONLY
// while the settlement type is armed; the dropdown rides the GM-only
// settlements lane (settlements.js refuseUnlessGm), so a visitor tab sees the
// scale/board choices and not the dropdown — its create is refused by the
// server's GM gate anyway.
function SettlementCreateOptions({
    mapType, isLocalhost, campaignName,
    feetPerCell, setFeetPerCell, gridSize, setGridSize, settlementLink, setSettlementLink,
}) {
    const [settlementOptions, setSettlementOptions] = useState([]);

    // The settlements lane is consulted ONLY while the type is armed on the
    // GM lane. The service owns the one service line per failed leg; the
    // empty face is the honest UI state for a campaign with no settlements.
    useEffect(() => {
        if (mapType !== 'settlement' || !isLocalhost) return;
        let cancelled = false;
        loadSettlements(campaignName)
            .then((data) => {
                if (!cancelled) setSettlementOptions(data.settlements || []);
            })
            .catch(() => {
                if (!cancelled) setSettlementOptions([]);
            });
        return () => { cancelled = true; };
    }, [mapType, isLocalhost, campaignName]);

    if (mapType !== 'settlement') return null;

    return (
        <div className="map-settlement-options">
            <label className="map-settlement-option">
                Scale
                <select
                    value={feetPerCell}
                    onChange={(e) => setFeetPerCell(Number(e.target.value))}
                    aria-label="Settlement board scale — feet per cell"
                >
                    {FEET_PER_CELL_OPTIONS.map((feet) => (
                        <option key={feet} value={feet}>{feet} ft/cell</option>
                    ))}
                </select>
            </label>
            <label className="map-settlement-option">
                Board
                <input
                    type="number"
                    min={SETTLEMENT_GRID_MIN}
                    max={SETTLEMENT_GRID_MAX}
                    value={gridSize}
                    onChange={(e) => setGridSize(e.target.value)}
                    aria-label="Settlement board size — cells per side"
                />
            </label>
            {isLocalhost && (
                <label className="map-settlement-option">
                    Settlement
                    <select
                        value={settlementLink}
                        onChange={(e) => setSettlementLink(e.target.value)}
                        aria-label="Link this map to a settlement"
                    >
                        <option value="">None</option>
                        {settlementOptions.map((s) => (
                            <option key={s.name} value={s.name}>{s.name}</option>
                        ))}
                    </select>
                </label>
            )}
        </div>
    );
}

// Indoor create choices (dungeons-lane plan Phase 1): the OPTIONAL dungeon
// link (N maps → 1 dungeon — a multi-level dungeon names several boards).
// Renders ONLY while the indoor type is armed on the GM lane; the dropdown
// rides the GM-only dungeons lane (dungeons.js refuseUnlessGm), so a visitor
// tab sees no dropdown — its create is refused by the server's GM gate anyway.
// Mirrors SettlementCreateOptions (reuses the .map-settlement-options layout).
function IndoorCreateOptions({ mapType, isLocalhost, campaignName, dungeonLink, setDungeonLink }) {
    const [dungeonOptions, setDungeonOptions] = useState([]);

    // The dungeons lane is consulted ONLY while the indoor type is armed on the
    // GM lane. The service owns the one service line per failed leg; the empty
    // face is the honest UI state for a campaign with no dungeons.
    useEffect(() => {
        if (mapType !== 'indoor' || !isLocalhost) return;
        let cancelled = false;
        loadDungeons(campaignName)
            .then((data) => {
                if (!cancelled) setDungeonOptions(data.dungeons || []);
            })
            .catch(() => {
                if (!cancelled) setDungeonOptions([]);
            });
        return () => { cancelled = true; };
    }, [mapType, isLocalhost, campaignName]);

    if (mapType !== 'indoor') return null;

    return (
        <div className="map-settlement-options">
            {isLocalhost && (
                <label className="map-settlement-option">
                    Dungeon
                    <select
                        value={dungeonLink}
                        onChange={(e) => setDungeonLink(e.target.value)}
                        aria-label="Link this map to a dungeon"
                        data-testid="map-dungeon-link"
                    >
                        <option value="">None</option>
                        {dungeonOptions.map((d) => (
                            <option key={d.name} value={d.name}>{d.name}</option>
                        ))}
                    </select>
                </label>
            )}
        </div>
    );
}

// Named-delete copy wrapper over the shared DeleteConfirmModal (the dialog +
// focus-trap machinery was extracted from here VERBATIM so the indoor map
// editor's removal lanes ride the same role="dialog" tier — backlog 2026-11-01
// AZ2). Semantics unchanged: labelled "Delete Map" heading, initial focus on
// Cancel, Tab trap, Cancel / "Yes, Delete Permanently" (pinned by
// MapsManager.delete-a11y.test.jsx).
function DeleteMapModal({ maps, fileName, onCancel, onConfirm }) {
    const mapName = maps.find(m => m.fileName === fileName)?.name || fileName;
    return (
        <DeleteConfirmModal
            titleId="maps-manager-delete-title"
            title="Delete Map"
            confirmLabel="Yes, Delete Permanently"
            onCancel={onCancel}
            onConfirm={() => onConfirm(fileName)}
        >
            This will permanently delete the map &apos;<strong>{mapName}</strong>&apos; and all its
            contents (walls, items, creature positions). This <strong>cannot be undone</strong>.
        </DeleteConfirmModal>
    );
}

// Row Regenerate-button render gate (VG backlog 2026-11-12; list-envelope data
// VX 2026-11-12; render-only-when-stamped doctrine owner-ratified 2026-11-23).
// The server folds each doc's small generationOpts stamp into the /maps list row
// (no per-row whole-doc GET), so the face is known at list-render time: a stamped
// doc renders the enabled control with the read-only "Generated with: …" stamp
// tooltip (the row-tooltip pattern the Description button already rides); a doc
// WITHOUT the stamp (seeded dungeons, hand-authored maps) renders NO Regenerate
// control at all — the old permanently-disabled face was a dead button whose only
// message was why it was dead (ZB backlog 2026-11-23).

// Regenerate gate over the same shared DeleteConfirmModal a11y tier as the row's
// Delete (role="dialog", initial focus on Cancel, Tab trap); confirm label follows
// the starter lane's RegenerateAdventureModal precedent ("Yes, Regenerate"). Only
// ever opened from a row whose stamp was read back — the dialog names the recorded
// opts so the GM sees exactly what will be re-rolled before confirming.
function RegenerateMapModal({ maps, fileName, generationOpts, busy, onCancel, onConfirm }) {
    const mapName = maps.find(m => m.fileName === fileName)?.name || fileName;
    const optsLine = describeGenerationOpts(generationOpts);
    return (
        <DeleteConfirmModal
            titleId="maps-manager-regenerate-title"
            title="Regenerate Map"
            confirmLabel="Yes, Regenerate"
            confirmDisabled={busy}
            onCancel={onCancel}
            onConfirm={() => onConfirm(fileName)}
        >
            Re-roll{' '}<strong>{mapName}</strong>
            {optsLine ? <> from its recorded options (<em>{optsLine}</em>)</> : ' from its recorded options'}
            . Names, description and tokens stay &mdash; the generated layout (and any
            hand-edits to it) is replaced. This <strong>cannot be undone</strong>.
        </DeleteConfirmModal>
    );
}

function DescriptionEditModal({ map, description, onDescriptionChange, loading, saving, onCancel, onSave }) {
    if (!map) return null;
    return (
        <div className="maps-manager-modal-overlay">
            <div className="maps-manager-modal">
                <div className="ct-modal-header">
                    <h3>Edit Description — {map.name}</h3>
                    <button className="ct-modal-close" onClick={onCancel} aria-label="Close">
                        &times;
                    </button>
                </div>

                <div className="ct-modal-body">
                    {loading ? (
                        <div className="maps-manager-loading">Loading map data…</div>
                    ) : (
                        <PreviewToggle
                            id="map-description"
                            value={description}
                            onChange={onDescriptionChange}
                            placeholder="Describe this map… (supports Markdown)"
                            label="Map Description"
                            minHeight="200px"
                        />
                    )}
                </div>

                <div className="ct-modal-footer">
                    <div className="ct-modal-buttons">
                        <button
                            className="ct-btn ct-btn-secondary"
                            onClick={onCancel}
                            disabled={saving}
                        >
                            Cancel
                        </button>
                        <button
                            className="ct-btn ct-btn-primary"
                            onClick={onSave}
                            disabled={saving}
                        >
                            <i className="fa-solid fa-floppy-disk" />{' '}
                            {saving ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// Sibling-row lock while a rename editor is armed (backlog 2026-11-25 BC):
// every OTHER row kept rendering an identical enabled `Rename "<map>"` button
// next to the pending editor — the BC scare (a stray cross-row click closed
// the armed editor and armed a different row). Sibling action buttons now
// render disabled with this cause-naming title (the NPC-list idiom: a dead
// button names WHY via title, cf. `.npcs-init-btn`). The lock is purely a
// render-time derivation of `renamingMap`: when the editor closes through
// ANY lane (Confirm-commit, Cancel, Escape, blur-revert) `renamingMap` goes
// null and every row re-renders with its normal live buttons. (Live caveat:
// the disabled attribute ALONE was not enough — see renameLockPointerDown,
// which cancels the sibling press before it can blur the armed input.)
const RENAME_LOCK_TITLE = 'Rename editor open on another row — confirm or cancel that rename first';

function isRenameLockedFor(renamingMap, fileName) {
    return renamingMap !== null && renamingMap !== fileName;
}

// Row state tokens: `active` (server-active badge lane), `renaming` (this row
// owns the armed editor — highlighted) and `rename-locked` (a sibling row of
// an armed editor — dimmed, its action buttons disabled). Kept out of the JSX
// map callback so the row renderer stays inside the complexity cap.
function rowStateClasses(renamingMap, map) {
    const classes = ['maps-manager-item'];
    if (map.isActive) classes.push('active');
    if (renamingMap === map.fileName) classes.push('renaming');
    else if (renamingMap !== null) classes.push('rename-locked');
    return classes.join(' ');
}

// Props spread onto a row's action buttons: locked (disabled + cause title)
// while another row's editor is armed; otherwise the button's own default
// title (omitted entirely when it has none) so nothing changes when idle.
function renameLockProps(renamingMap, fileName, defaultTitle) {
    if (isRenameLockedFor(renamingMap, fileName)) {
        return { disabled: true, title: RENAME_LOCK_TITLE };
    }
    return defaultTitle === undefined ? {} : { title: defaultTitle };
}

// Gesture blocker for a locked sibling row (live-proved necessary): a REAL
// mouse click on a disabled button still fires BLUR on the armed input in
// Chrome — the revert closes the editor, React re-renders the sibling's
// buttons ENABLED mid-gesture, and the click's tail re-arms that row (zero
// writes, but a stray close-and-rearm survived the disabled attribute alone).
// POINTER events are not subject to the disabled suppression, so capturing
// pointerdown on the locked row and preventDefault-ing it — the same trick
// the Confirm/Cancel pair rides (734565d2d) to keep the input focused —
// cancels the whole gesture before the blur can start it.
function renameLockPointerDown(renamingMap, fileName) {
    return isRenameLockedFor(renamingMap, fileName) ? (e) => e.preventDefault() : undefined;
}

// Row activate/deactivate notice — display-only ephemeral sink mirroring the
// shared useEphemeralToast lane's null-when-idle contract (CampaignSelection's
// DeleteNotice / MapNoticeToast.jsx). Backlog 2026-11-16 WK: toggling active
// status was feedback-silent — the only confirmation was the row button
// flipping Activate↔Deactivate, which once lagged a beat behind the server.
// The producer fires show() ONLY after the server PUT resolves, so the notice
// reflects server truth, never local optimism.
function MapToggleNotice({ message }) {
    if (!message) return null;
    return (
        <div className="maps-manager-notice" role="status">
            <i className="fa-solid fa-circle-check" aria-hidden="true" /> {message}
        </div>
    );
}

function MapsManager({ campaignName, onOpenMap, onMapDeleted, isLocalhost = true, createIntent, onCreateIntentConsumed, dungeonCreateIntent, onDungeonIntentConsumed }) {
    const [maps, setMaps] = useState([]);
    const setMapsGuarded = useSSEEqualityGuard(setMaps);
    const [loading, setLoading] = useState(true);
    const [createName, setCreateName] = useState('');
    const [renamingMap, setRenamingMap] = useState(null);
    const [renameValue, setRenameValue] = useState('');
    const [deletingMap, setDeletingMap] = useState(null);
    const [error, setError] = useState(null);
    const [mapType, setMapType] = useState('indoor'); // 'indoor' | 'outdoor' | 'settlement'
    // Settlement create-lane choices (settlement-maps plan §2.2): the board
    // scale is a per-doc field the GM picks at creation (the miPerHex
    // precedent), the grid defaults to the 60-cell town core, and the
    // settlement dropdown stamps the OPTIONAL 1:1 settlementId link (the
    // settlements lane is GM-only, so the options load only on localhost).
    const [settlementFeetPerCell, setSettlementFeetPerCell] = useState(DEFAULT_FEET_PER_CELL);
    const [settlementGridSize, setSettlementGridSize] = useState(String(DEFAULT_SETTLEMENT_GRID_SIZE));
    const [settlementLink, setSettlementLink] = useState('');
    // The indoor→dungeon link (dungeons-lane plan Phase 1): the OPTIONAL
    // dungeonId the indoor create stamps (the dungeons lane is GM-only, so the
    // dropdown loads only on localhost).
    const [dungeonLink, setDungeonLink] = useState('');
    const [showGenerateModal, setShowGenerateModal] = useState(false);
    const [showTerrainModal, setShowTerrainModal] = useState(false);
    const [showSettlementModal, setShowSettlementModal] = useState(false);
    // The Settlements deep link's pre-fill (size class + 1:1 link) — read once
    // when the intent opens the generator modal (see the intent effect).
    const [settlementGenIntent, setSettlementGenIntent] = useState(null);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [editingMap, setEditingMap] = useState(null);
    const [editDescription, setEditDescription] = useState('');
    const [loadingMapData, setLoadingMapData] = useState(false);
    const [savingDescription, setSavingDescription] = useState(false);
    const [regeneratingMap, setRegeneratingMap] = useState(null);
    const [regenerating, setRegenerating] = useState(false);
    // Shared ephemeral-toast lane (display-only auto-hide, benign-UI timer):
    // fires the activate/deactivate confirmations (MapToggleNotice sink).
    // 4000ms mirrors CampaignSelection's post-delete notice duration.
    const { message: toggleNotice, show: showToggleNotice } = useEphemeralToast(4000);
    // P2-02: per-slug thumbnail epochs — the editor's map-data-<campaign>-<slug>
    // broadcast bumps the edited map's epoch so its row thumbnail refetches
    // (no server-side cache, no extra SSE connection: the row's existing
    // Subscriber fans every event through handleSSEEvent).
    const [thumbEpochs, setThumbEpochs] = useState({});
    // GM Copilot (Phase 1): arms the one-time "the map is live" explainer
    // after a successful activation. Per-tab trigger; the settled state is
    // the shared gmCopilot campaign key, so it never repeats on any device.
    const [justActivated, setJustActivated] = useState(false);

    // The Settlements "no map yet" deep link (settlement-maps plan §4 item
    // 5.3 + Phase 6): a create intent opens the GENERATOR modal pre-filled
    // (settlementId + the record's size class — the plan's pre-fill contract;
    // the size class is a generator knob, so the generator is the landing).
    // The intent is consumed ONCE (a later manual flip is the GM's own); the
    // empty-map create form stays one radio click away behind the modal.
    useEffect(() => {
        if (!createIntent || createIntent.type !== 'settlement') return;
        setSettlementGenIntent({
            settlementId: createIntent.settlementId || '',
            sizeClass: createIntent.sizeClass || 'village',
        });
        setShowSettlementModal(true);
        if (onCreateIntentConsumed) onCreateIntentConsumed();
    }, [createIntent, onCreateIntentConsumed]);

    // The Dungeons "no map yet" deep link (dungeons-lane plan Phase 1): the
    // intent pre-arms the INDOOR create lane (type + the dungeon link stamped
    // into the dropdown) — the create form is always visible, so the intent
    // just sets the two fields and retires. Consumed ONCE (a later manual flip
    // is the GM's own).
    useEffect(() => {
        if (!dungeonCreateIntent || dungeonCreateIntent.type !== 'dungeon') return;
        setMapType('indoor');
        setDungeonLink(dungeonCreateIntent.dungeonId || '');
        if (onDungeonIntentConsumed) onDungeonIntentConsumed();
    }, [dungeonCreateIntent, onDungeonIntentConsumed]);

    const generateModalOpeners = {
        indoor: setShowGenerateModal,
        outdoor: setShowTerrainModal,
        settlement: setShowSettlementModal,
    };

    const loadMapsList = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const data = await mapsService.loadMaps(campaignName);
            const sorted = (data.maps || []).sort((a, b) => a.name.localeCompare(b.name));
            setMaps(sorted);
        } catch (err) {
            setError(err.message || 'Failed to load maps');
        } finally {
            setLoading(false);
        }
    }, [campaignName]);

    useEffect(() => {
        loadMapsList();
    }, [loadMapsList]);

    // Whether a row renders its Regenerate control derives straight from the list
    // row's generationOpts — the server folds the small (≤10-key) stamp into the
    // /maps list envelope (server/routes/maps.js list builder), so mounting this
    // view fires ZERO whole-doc
    // GETs (the old lazy per-row stamp-probe fetched every full map document,
    // 1800-cell terrain docs included, just to render a tooltip — VX backlog
    // 2026-11-12). A campaign switch simply re-fetches the list.

    // SSE handler — re-fetch maps list on maps-list event, update active map directly on activate event
    // WARNING: SSE re-render loop risk — guarded setters via useSSEEqualityGuard
    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.key) return;
        const mapsListKey = `maps-list-${campaignName}`;
        const activateKey = `map-activate-${campaignName}`;
        if (event.key === mapsListKey) {
            loadMapsList();
          } else if (event.key === activateKey) {
              // Update active map directly without re-fetching the list
            const { activeMap } = event.data || {};
            if (activeMap) {
                setMapsGuarded(prev => prev.map(m => ({
                      ...m,
                      isActive: m.fileName.replace(/\.json$/, '') === activeMap
                   })));
            } else if (activeMap === null) {
                // Deactivate echo ({ activeMap: null }): no row is active any
                // more — drop the badge and flip every row's button back to
                // Activate with zero re-fetch (mirrors the direct-update
                // contract of the activate face above).
                setMapsGuarded(prev => prev.map(m => (m.isActive ? { ...m, isActive: false } : m)));
            }
          } else if (event.key.startsWith(`map-data-${campaignName}-`)) {
            // P2-02: the edited map's slug — bump its thumbnail epoch so the
            // row's canvas refetches (see thumbEpochs above).
            const slug = event.key.slice(`map-data-${campaignName}-`.length);
            setThumbEpochs(prev => ({ ...prev, [slug]: (prev[slug] || 0) + 1 }));
          }
      }, [campaignName, loadMapsList, setMapsGuarded]);

    const handleCreate = async () => {
        const name = createName.trim();
        if (!name) {
            setError('Map name cannot be empty');
            return;
        }
        // Check for duplicate names
        if (maps.some(m => m.name.toLowerCase() === name.toLowerCase())) {
            setError('A map with that name already exists');
            return;
        }
        // Names with no letters/digits kebab to an empty file handle — the
        // server create gate refuses them with this same message (an inline
        // `.json` dotfile would be undeletable; bug-map-name-empty-kebab).
        if (!mapsService.toKebabCase(name)) {
            setError('Map name must contain letters or numbers');
            return;
        }
        try {
            setError(null);
            // Settlement creates carry the per-doc board scale + the optional
            // 1:1 settlement link (owner rulings 2/4 — feetPerCell is stored
            // per-doc like miPerHex; settlementId stays ABSENT when unbound).
            const options = { type: mapType };
            if (mapType === 'settlement') {
                options.feetPerCell = settlementFeetPerCell;
                const parsedGrid = Number.parseInt(settlementGridSize, 10);
                if (Number.isFinite(parsedGrid)) options.gridSize = parsedGrid;
                if (settlementLink) options.settlementId = settlementLink;
            }
            // Indoor creates carry the OPTIONAL dungeon link (dungeons-lane plan
            // Phase 1 — N maps → 1 dungeon; dungeonId stays ABSENT when unbound,
            // the canonical unbound shape).
            if (mapType === 'indoor' && dungeonLink) options.dungeonId = dungeonLink;
            const result = await mapsService.createMap(campaignName, name, options);
            if (result?.alreadyExists) {
                // Kebab collision the display-name dup-check above missed
                // (e.g. '??' when '!!!' exists) — surface the server message
                // instead of silently swallowing it.
                setError(result.error || 'A map with that name already exists');
                return;
            }
            setCreateName('');
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to create map');
        }
    };

    // Confirmation rides the shared ephemeral-toast lane and fires only AFTER
    // the awaited server response (never optimistic) — backlog 2026-11-16 WK.
    // Failures keep the persistent `.maps-manager-error` banner with the
    // server's verbatim refusal copy (an honest error notice, not silence).
    const handleActivate = async (fileName, mapName) => {
        try {
            setError(null);
            await mapsService.activateMap(campaignName, fileName);
            showToggleNotice(`Map "${mapName || fileName}" activated`);
            setJustActivated(true);
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to activate map');
        }
    };

    // Deactivate twin of handleActivate (backlog 2026-11-04 CQ): clears the
    // server's active map (memory + '__map__' + SSE). The awaited list reload
    // renders the flip immediately (SSE covers other tabs without a reload).
    const handleDeactivate = async (fileName, mapName) => {
        try {
            setError(null);
            await mapsService.deactivateMap(campaignName, fileName);
            showToggleNotice(`Map "${mapName || fileName}" deactivated`);
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to deactivate map');
        }
    };

    // A fresh rename must not inherit a stale banner (e.g. the dup-rename
    // "already exists" left hovering after an earlier cancel) — mirrors the
    // setError(null)-on-action pattern of the activate/create lanes
    // (backlog 2026-11-12 RS).
    const handleStartRename = (fileName, currentName) => {
        setError(null);
        setRenamingMap(fileName);
        setRenameValue(currentName);
    };

    // Single close lane for the armed rename editor (backlog 2026-11-25 BC):
    // closes ONLY while `fileName` still owns the arm, so a late-resolving
    // commit can never swallow an editor that a later click just armed.
    const closeRenameEditor = (fileName) => {
        setRenamingMap(prev => (prev === fileName ? null : prev));
    };

    // COMMIT LANES ARE ENTER AND THE CONFIRM BUTTON ONLY (backlog 2026-11-25
    // BC): blur is no longer a commit — see handleCancelRename's onBlur ride.
    // Gates: empty/same-name commits are silent closes; kebab + duplicate
    // commits are REFUSED with an inline banner and the editor stays armed
    // (backlog 2026-11-26) so the pending text can be fixed in place.
    const handleRenameSave = async (oldFileName) => {
        const newName = renameValue.trim();
        if (!newName) {
            // Empty/whitespace commit is a silent cancel — a cancel also drops
            // any stale banner it superseded (backlog 2026-11-12 RS).
            setError(null);
            closeRenameEditor(oldFileName);
            return;
        }
        const existingMap = maps.find(m => m.fileName === oldFileName);
        if (existingMap && existingMap.name === newName) {
            closeRenameEditor(oldFileName);
            return;
        }
        // REFUSED COMMITS KEEP THE EDITOR ARMED (backlog 2026-11-26, mirroring
        // the hex POI rename lane's `return false` idiom): the banner names the
        // problem while the pending text, focus and caret stay in the input so
        // the user fixes it in place instead of losing the typed value to a
        // close-and-revert.
        // Same empty-kebab gate as create/rename-server — an empty handle
        // would move the file onto the undeletable `.json` dotfile slug.
        if (!mapsService.toKebabCase(newName)) {
            setError('Map name must contain letters or numbers');
            return;
        }
        // Check for duplicates (compare display names directly)
        const newKebab = newName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        if (maps.some(m => m.fileName !== oldFileName && m.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') === newKebab)) {
            setError('A map with that name already exists');
            return;
        }
        try {
            setError(null);
            await mapsService.renameMap(campaignName, oldFileName, newName);
            closeRenameEditor(oldFileName);
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to rename map');
            closeRenameEditor(oldFileName);
        }
    };

    // Cancel/REVERT leg of the armed rename: drop any banner the edit
    // superseded and close the editor — zero writes. It rides three lanes
    // (backlog 2026-11-25 BC sharpened the third): the explicit Cancel button,
    // Escape, and BLUR. Blur is a REVERT, never a commit: a cross-row click
    // (or any focus departure without Enter/Confirm) must not silently PUT a
    // rename the user never confirmed.
    const handleCancelRename = (fileName) => {
        setError(null);
        closeRenameEditor(fileName);
    };

    const handleRenameKeyDown = (e, fileName) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleRenameSave(fileName);
        } else if (e.key === 'Escape') {
            handleCancelRename(fileName);
        }
    };

    const handleDelete = async (fileName) => {
        try {
            setError(null);
            await mapsService.deleteMap(campaignName, fileName);
            // Tell the app the slug (the naming convention activeMapName and
            // the server '__map__' key both use) so it can drop a stale active
            // map from its roller-lane context after an ACTIVE-map deletion.
            onMapDeleted?.(fileName.replace(/\.json$/, ''));
            setDeletingMap(null);
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to delete map');
            setDeletingMap(null);
        }
    };

    // Confirm leg of the row Regenerate lane: re-derive the doc's stamped opts through
    // the client generators and PUT back onto the same doc (service owns the single
    // map_regenerated audit row). Cancel never reaches here — zero writes. The opts
    // ride the list row itself (folded from the doc by the server list builder).
    const handleRegenerate = async (fileName) => {
        const generationOpts = maps.find(m => m.fileName === fileName)?.generationOpts;
        if (!generationOpts) {
            setRegeneratingMap(null);
            return;
        }
        setRegenerating(true);
        try {
            setError(null);
            await regenerateMapDocument(campaignName, fileName, generationOpts);
            setRegeneratingMap(null);
            await loadMapsList();
        } catch (err) {
            setError(err.message || 'Failed to regenerate map');
            setRegeneratingMap(null);
        } finally {
            setRegenerating(false);
        }
    };

    const handleMapCreated = useCallback(async () => {
        setError(null);
        await loadMapsList();
    }, [loadMapsList]);

    const handleEditDescription = async (map) => {
        try {
            setLoadingMapData(true);
            const mapData = await mapsService.loadMapData(campaignName, map.fileName);
            setEditDescription(mapData.description || '');
            setEditingMap(map);
            setEditModalOpen(true);
        } catch (err) {
            setError(err.message || 'Failed to load map data');
        } finally {
            setLoadingMapData(false);
        }
    };

    const handleSaveDescription = async () => {
        if (!editingMap) return;

        setSavingDescription(true);
        try {
            await mapsService.updateMapDescription(campaignName, editingMap.fileName, editDescription);
            // The dedicated description route broadcasts map-data-<campaign>-<slug>,
            // never maps-list — re-fetch so row tooltips show the new description.
            await loadMapsList();
            setEditModalOpen(false);
            setEditingMap(null);
            setEditDescription('');
        } catch (err) {
            setError(err.message || 'Failed to save map description');
        } finally {
            setSavingDescription(false);
        }
    };

    const handleCancelDescription = () => {
        setEditModalOpen(false);
        setEditingMap(null);
        setEditDescription('');
    };

    return (
        <div className="maps-manager">
            <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

            <div className="maps-manager-header">
                {/* F13 (Item 7): header names the view the visitor's nav names
                    it — "Map" on network origins, "Maps" for the GM. */}
                <h2>{getViewLabel('mapsManager', isLocalhost)}</h2>
            </div>

            <GMCopilot
                campaignName={campaignName}
                tipId="map-activate"
                when={justActivated}
                onAction={() => setJustActivated(false)}
                actionLabel="Got it"
            />

            <div className="maps-manager-create">
                <input
                    type="text"
                    placeholder="New map name..."
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCreate();
                        }
                    }}
                />
                <MapTypeRadios mapType={mapType} setMapType={setMapType} />
                <SettlementCreateOptions
                    mapType={mapType}
                    isLocalhost={isLocalhost}
                    campaignName={campaignName}
                    feetPerCell={settlementFeetPerCell}
                    setFeetPerCell={setSettlementFeetPerCell}
                    gridSize={settlementGridSize}
                    setGridSize={setSettlementGridSize}
                    settlementLink={settlementLink}
                    setSettlementLink={setSettlementLink}
                />
                <IndoorCreateOptions
                    mapType={mapType}
                    isLocalhost={isLocalhost}
                    campaignName={campaignName}
                    dungeonLink={dungeonLink}
                    setDungeonLink={setDungeonLink}
                />
                <button onClick={handleCreate} disabled={!createName.trim()} aria-label="Create Map">
                    Create Map
                </button>
                {/* The generator button renders ONLY for kinds with a generator
                    (settlement generation lands in Phase 5 — the type honestly
                    has no door until then). */}
                {generateModalOpeners[mapType] && (
                    <button
                        className="generate-dungeon-btn"
                        onClick={() => generateModalOpeners[mapType](true)}
                        title={GENERATE_BUTTONS[mapType].title}
                        aria-label={GENERATE_BUTTONS[mapType].label}
                    >
                        <i className={GENERATE_BUTTONS[mapType].icon}></i> {GENERATE_BUTTONS[mapType].label}
                    </button>
                )}
                {/* Carve lane is a GM editor lane server-side (refuseUnlessGm on
                    the carve POST); the control gates its own door on isLocalhost
                    and owns its modal (position:fixed overlay). */}
                <CarveWorldMapModal
                    campaignName={campaignName}
                    onCarved={handleMapCreated}
                    isLocalhost={isLocalhost}
                />
            </div>

            {error && <div className="maps-manager-error" role="status">{error}</div>}

            <MapToggleNotice message={toggleNotice} />

            {loading && <div className="maps-manager-loading">Loading maps...</div>}

            {!loading && maps.length === 0 && (
                // P5-03 (visual-enhancement plan): the honest empty face names
                // the next action — the create form sits directly ABOVE this
                // face, so the copy points at it by its field label instead of
                // the old vague "Create one to get started". Tier-matched
                // column styling (the view root is not a .ct-container, so the
                // global empty tier cannot reach here; scoped CSS matches it).
                <div className="maps-manager-empty" role="status">
                    <i className="fa-solid fa-map" aria-hidden="true"></i>
                    <span>No maps yet. Use the “New map name” field above to create the first one.</span>
                </div>
            )}

            {maps.length > 0 && (
                <ul className="maps-manager-list">
                    {maps.map(map => (
                        <li
                            key={map.fileName}
                            className={rowStateClasses(renamingMap, map)}
                            onPointerDown={renameLockPointerDown(renamingMap, map.fileName)}
                            title={map.description || undefined}
                        >
                            {/* P2-02: the mini canvas render of this map's doc —
                                lazy (viewport-gated fetch), epoch-invalidated by
                                the editor's map-data SSE broadcast. */}
                            <MapThumbnail
                                campaignName={campaignName}
                                map={map}
                                epoch={thumbEpochs[map.slug] || 0}
                            />
                            <div className="maps-manager-item-info">
                                {renamingMap === map.fileName ? (
                                <input
                                    type="text"
                                    /* Keyed by the armed file (backlog 2026-11-25 BC):
                                       a loadMapsList refresh that keeps this row (same
                                       fileName) reconciles onto the SAME input, so the
                                       armed editor, its pending value and focus survive
                                       the re-render. */
                                    key={`rename-${map.fileName}`}
                                    value={renameValue}
                                        /* Accessible name mirrors the row-control idiom
                                           (`Rename "<map>"`, `Open "<map>"`) so automation
                                           can key the live input by name the same way it
                                           keys every sibling button (backlog GK 2026-11-17:
                                           `input[value=…]` attribute locators raced the
                                           controlled property on `.press()`). */
                                        aria-label={`New name for "${map.name}"`}
                                        /* Distinct placeholder so the armed row can never be
                                           mistaken for the toolbar's `New map name...` create
                                           field (both commit on Enter with DIFFERENT semantics —
                                           the live self-trap behind backlog 2026-11-24 BA). */
                                        placeholder="Rename to…"
                                        autoFocus
                                        onChange={(e) => setRenameValue(e.target.value)}
                                        onBlur={() => handleCancelRename(map.fileName)}
                                        onKeyDown={(e) => handleRenameKeyDown(e, map.fileName)}
                                    />
                                ) : (
                                    <span className="maps-manager-item-name">
                                        {map.name}
                                        <DraftFlag row={map} />
                                    </span>
                                )}
                                {' '}
                                {/* Type badge is a sibling of the name (same flex lane as the
                                    Active badge) so the row's existing 10px gap separates them
                                    visually, and the {' '} text node keeps the text layer reading
                                    "Test Map Indoor" instead of "Test MapIndoor" for innerText
                                    scans and screen readers (backlog 2026-11-03 CK: badge chrome
                                    was nested in the name span and ran together). Hidden during
                                    rename, as the badge used to be while the input replaces it. */}
                                {map.type && renamingMap !== map.fileName && (
                                    <span
                                        className={`map-type-badge ${map.type}`}
                                        aria-label={`Map type: ${MAP_TYPE_LABELS[map.type]}`}
                                    >
                                        {MAP_TYPE_LABELS[map.type]}
                                    </span>
                                )}
                                {/* The dungeon tie (dungeons-lane plan Phase 1):
                                    an indoor row bound to a dungeon names it, so
                                    the GM sees at a glance which boards belong to
                                    which dungeon (the server folds dungeonId into
                                    the list row). */}
                                {map.type === 'indoor' && map.dungeonId && renamingMap !== map.fileName && (
                                    <span
                                        className="map-dungeon-badge"
                                        aria-label={`Part of dungeon: ${map.dungeonId}`}
                                        data-testid={`map-dungeon-part-of-${map.dungeonId}`}
                                    >
                                        <i className="fa-solid fa-dungeon" /> {map.dungeonId}
                                    </span>
                                )}
                                {map.isActive && <span className="maps-manager-active-badge">Active</span>}
                            </div>
                            <div className="maps-manager-item-actions">
                                {/* Strip the .json suffix at this seam: the server publishes
                                    map-data-<campaign>-<name> suffix-free (server/routes/maps.js:169),
                                    so the editor's SSE expectedKey only matches a suffix-free mapName
                                    (same normalization as App.jsx loadActiveMapAndOpen). The row's
                                    display name rides along as the 2nd arg so a rejected document load
                                    can name the map the way the user just saw it (backlog
                                    map-load-notice-slug-naming) — the slug stays the storage key. */}
                                <button {...renameLockProps(renamingMap, map.fileName)} onClick={() => onOpenMap(map.fileName.replace(/\.json$/, ''), map.name)} aria-label={`Open "${map.name}"`}>Open</button>
                                {/* Row-level activation toggle (backlog 2026-11-04 CQ):
                                    active rows get Deactivate (the server route nulls
                                    activeMaps + '__map__' and broadcasts activeMap:null),
                                    inactive rows keep Activate — one toggle button per row,
                                    same class/aria conventions as every sibling action. */}
                                {map.isActive ? (
                                    <button {...renameLockProps(renamingMap, map.fileName)} onClick={() => handleDeactivate(map.fileName, map.name)} aria-label={`Deactivate "${map.name}"`}>Deactivate</button>
                                ) : (
                                    <button {...renameLockProps(renamingMap, map.fileName)} onClick={() => handleActivate(map.fileName, map.name)} aria-label={`Activate "${map.name}"`}>Activate</button>
                                )}
                                {/* While a row's rename is armed, its Rename button swaps to a
                                    Confirm/Cancel pair (backlog 2026-11-24 BA) so the editor has
                                    an always-visible affordance distinct from the toolbar create
                                    field. Commit lanes are Enter and Confirm ONLY (blur became a
                                    REVERT — backlog 2026-11-25 BC). onMouseDown preventDefault
                                    keeps focus on the input so the editor is never torn down
                                    under the click: without it the button press BLURS first and
                                    the revert closes the editor before onClick lands, so neither
                                    Confirm nor Cancel would fire.
                                    - Confirm = exactly the Enter lane (handleRenameSave).
                                    - Cancel = exactly the Escape/blur revert lane (zero writes). */}
                                {renamingMap === map.fileName ? (
                                    <>
                                        <button
                                            className="rename-confirm-btn"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => handleRenameSave(map.fileName)}
                                            aria-label={`Confirm rename for "${map.name}"`}
                                        >
                                            Confirm
                                        </button>
                                        <button
                                            className="rename-cancel-btn"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => handleCancelRename(map.fileName)}
                                            aria-label={`Cancel rename for "${map.name}"`}>
                                            Cancel
                                        </button>
                                    </>
                                ) : (
                                    <button {...renameLockProps(renamingMap, map.fileName)} onClick={() => handleStartRename(map.fileName, map.name)} aria-label={`Rename "${map.name}"`}>Rename</button>
                                )}
                                <button className="edit-desc-btn" {...renameLockProps(renamingMap, map.fileName, 'Edit description')} onClick={() => handleEditDescription(map)} aria-label={`Edit description for "${map.name}"`}><i className="fa-solid fa-pen"></i> Description</button>
                                {/* AI Dress (campaign-authoring residual item 2): in-place op
                                    proposal on the live document — preview first, GM Apply is
                                    the only write, through the normal map save lane. */}
                                <AiDressButton campaignName={campaignName} map={map} locked={isRenameLockedFor(renamingMap, map.fileName)} lockedTitle={RENAME_LOCK_TITLE} />
                                {/* Row Regenerate renders ONLY on docs carrying the
                                    generationOpts stamp, read off the list row itself
                                    (VG backlog 2026-11-12, VX list-envelope fold;
                                    render-only-when-stamped owner-ratified 2026-11-23):
                                    enabled with a read-only "Generated with: …" tooltip.
                                    Unstamped docs (seeded dungeons, hand-authored maps)
                                    render no control at all. */}
                                {map.generationOpts && (
                                    <button
                                        className="regenerate-btn"
                                        {...renameLockProps(renamingMap, map.fileName, describeGenerationOpts(map.generationOpts))}
                                        onClick={() => setRegeneratingMap(map.fileName)}
                                        aria-label={`Regenerate "${map.name}"`}
                                    >
                                        <i className="fa-solid fa-rotate"></i> Regenerate
                                    </button>
                                )}
                                <button className="delete-btn" {...renameLockProps(renamingMap, map.fileName)} onClick={() => setDeletingMap(map.fileName)} aria-label={`Delete "${map.name}"`}>Delete</button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {deletingMap && (
                <DeleteMapModal
                    maps={maps}
                    fileName={deletingMap}
                    onCancel={() => setDeletingMap(null)}
                    onConfirm={handleDelete}
                />
            )}

            {regeneratingMap && (
                <RegenerateMapModal
                    maps={maps}
                    fileName={regeneratingMap}
                    generationOpts={maps.find(m => m.fileName === regeneratingMap)?.generationOpts}
                    busy={regenerating}
                    onCancel={() => setRegeneratingMap(null)}
                    onConfirm={handleRegenerate}
                />
            )}

            {showGenerateModal && (
                <GenerateDungeonModal
                    campaignName={campaignName}
                    initialMapName={createName}
                    initialDungeonId={dungeonLink}
                    isLocalhost={isLocalhost}
                    onClose={() => setShowGenerateModal(false)}
                    onMapCreated={handleMapCreated}
                />
            )}

            {showTerrainModal && (
                <GenerateTerrainModal
                    campaignName={campaignName}
                    initialMapName={createName}
                    onClose={() => setShowTerrainModal(false)}
                    onMapCreated={handleMapCreated}
                />
            )}

            {/* Settlement generator dock. Dismiss hygiene: the one-shot
                deep-link intent (:420-421, :443-444) retires with the modal —
                a later manual reopen opens unbound at the dock's defaults,
                no stale pre-fill. */}
            <SettlementGenModalDock
                campaignName={campaignName}
                createName={createName}
                intent={settlementGenIntent}
                open={showSettlementModal}
                isLocalhost={isLocalhost}
                onClose={() => { setShowSettlementModal(false); setSettlementGenIntent(null); }}
                onMapCreated={handleMapCreated}
            />

            {editModalOpen && (
                <DescriptionEditModal
                    map={editingMap}
                    description={editDescription}
                    onDescriptionChange={setEditDescription}
                    loading={loadingMapData}
                    saving={savingDescription}
                    onCancel={handleCancelDescription}
                    onSave={handleSaveDescription}
                />
            )}
        </div>
    );
}

export default MapsManager;
