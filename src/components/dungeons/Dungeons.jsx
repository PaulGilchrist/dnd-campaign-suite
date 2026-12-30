import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useCrudList } from '../../hooks/useCrudList.js';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';
import { plainSaveError } from '../../services/ui/saveErrorCopy.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import { loadDungeons, saveDungeon, deleteDungeon } from '../../services/campaign/dungeonsService.js';
import { loadEncounters } from '../../services/encounters/encountersService.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { applyListFrame } from '../../services/ui/listFrameAdoption.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useDeleteRequest from '../common/useDeleteRequest.js';
import './Dungeons.css';

// Named-delete confirm over the shared DeleteConfirmModal role="dialog" tier
// (mirrors Settlements.jsx DeleteSettlementModal). Renders null while idle so
// the destructive copy can never linger behind the editor.
function DeleteDungeonModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="dungeons-delete-title"
      title="Delete Dungeon"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently delete the dungeon &apos;<strong>{pending.label}</strong>&apos;
      from the campaign ledger. This <strong>cannot be undone</strong>.
    </DeleteConfirmModal>
  );
}

// Duplicate-name guard (ported from the Settlements.jsx live-typing pattern):
// derived state flags a collision WHILE TYPING — inline banner live, Save
// disabled, zero wire — instead of only at click time. Dungeons are keyed by
// name, so the same-row exclusion compares the edited row's original name.
const hasDuplicateName = (dungeons, editingName, name) => dungeons.some(d =>
  d.name !== editingName && (d.name || '').trim().toLowerCase() === name.trim().toLowerCase()
);

const DUPLICATE_NAME_ERROR = 'A dungeon with that name already exists';

// Client-generated room id (dungeons-lane plan Phase 3). crypto.randomUUID is
// the secure-context path; the timestamp+random fallback keeps room creation
// working in any context (jsdom tests included). The id rides the saved room
// row — the encounter's roomId link and the map-side anchor resolve against it.
const newRoomId = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

// A room anchor is DANGLING when it carries a map+marker pair that the
// SETTLED anchor-option set no longer offers — its POI was deleted, or its
// map is no longer linked to this dungeon. The select honestly offers only
// "No anchor" for a dead pair (never an invented option); the gate lets the
// row name what died instead (backlog 2026-12-29, dungeons-lane first
// descent). `ready` is the honest-unknown gate: while the option set is
// still in flight (maps lane loading / map documents pending) nothing is
// claimed dangling — unknown is not dead.
const roomAnchorDangling = (room, anchorOptions, ready) =>
  Boolean(room.mapName && room.poiId) && ready
  && !anchorOptions.some((opt) => opt.mapName === room.mapName && opt.poiId === room.poiId);

function getDuplicateState({ modalOpen, formData, dungeons, editingDungeon, saving, error, errorIsConflict }) {
  if (!formData) return { visibleError: error, saveDisabled: true, showErrorReload: false };
  const duplicateNameError = modalOpen && hasDuplicateName(dungeons, editingDungeon?.name, formData.name)
    ? DUPLICATE_NAME_ERROR
    : null;
  return {
    visibleError: duplicateNameError || error,
    saveDisabled: saving || !formData.name.trim() || !!duplicateNameError,
    // Only a genuine conflict (never a live duplicate-name banner layered over
    // a stale error) earns the one-click "Reload list" recovery action.
    showErrorReload: !duplicateNameError && errorIsConflict,
  };
}

// The >1-hit picker: a dungeon may carry several indoor maps (N maps → 1
// dungeon — a multi-level dungeon names several boards). Clicking a row
// activates + opens it; Cancel/backdrop/Escape dismiss with zero wire (the
// modal-family law via useModalDismiss). Mirrors Settlements.jsx
// SettlementMapPickerModal.
function DungeonMapPickerModal({ entry, onPick, onCancel }) {
  const dismiss = useModalDismiss(onCancel, { panelSelector: '.dungeons-map-picker' });
  if (!entry) return null;
  return (
    <div
      className="ct-modal-overlay dungeons-map-picker-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div
        className="ct-modal dungeons-map-picker"
        role="dialog"
        aria-modal="true"
        aria-label={`Maps for ${entry.dungeon.name}`}
        data-testid="dungeon-map-picker"
      >
        <div className="ct-modal-header no-print">
          <h3>{entry.dungeon.name} — {entry.matches.length} maps</h3>
          <button className="ct-modal-close" onClick={onCancel} aria-label="Close">&times;</button>
        </div>
        <div className="dungeons-map-picker-list">
          {entry.matches.map((mapRow) => (
            <button
              key={mapRow.slug}
              type="button"
              className="ct-btn dungeons-map-picker-row"
              data-testid={`dungeon-map-pick-${mapRow.slug}`}
              onClick={() => onPick(mapRow)}
            >
              <i className="fa-solid fa-map" /> {mapRow.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function DungeonListItem({ dungeon, onEdit, onDelete, onOpenMap, linkError, deleteError }) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      onEdit(dungeon);
    }
  };
  const preview = dungeon.description
    ? (dungeon.description.length > 120 ? dungeon.description.substring(0, 120) + '…' : dungeon.description)
    : null;

  return (
    <li
      className="ct-list-item"
      onClick={() => onEdit(dungeon)}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Edit dungeon: ${dungeon.name}`}
    >
      <div className="dungeons-list-header">
        <div className="dungeons-list-name-row">
          <span className="ct-list-name">{dungeon.name}</span>
        </div>
        <div className="ct-list-meta">
          {/* Row-level actions: the dungeon→map deep link (1 hit activates +
              opens, >1 opens the picker, 0 offers the pre-filled Create lane)
              and the delete affordance. stopPropagation keeps both clicks off
              the row's open-editor handler. */}
          <div className="dungeons-list-actions">
            {onOpenMap && (
              <button
                className="ct-btn ct-btn-sm dungeons-openmap-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMap(dungeon);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label={`Open map for "${dungeon.name}"`}
                data-testid={`dungeon-open-map-${dungeon.name}`}
              >
                <i className="fa-solid fa-map" /> Open Map
              </button>
            )}
            <button
              className="ct-btn ct-btn-sm ct-btn-danger dungeons-delete-btn"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(dungeon);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label={`Delete "${dungeon.name}"`}
            >
              <i className="fa-solid fa-trash-can" />
            </button>
          </div>
        </div>
      </div>
      <div className="ct-list-details">
        <div className="dungeons-list-actions-row">
          {dungeon.tags && (
            <span className="dungeons-list-tags">
              <i className="fa-solid fa-tags" /> {dungeon.tags}
            </span>
          )}
        </div>
        {preview && <p className="dungeons-list-preview">{preview}</p>}
      </div>
      {/* Click-site failure alerts (adjudication 2026-12-27 item 5 + its
          delete-leg sibling, #473 post-reboot follow-on; proven shape:
          Settlements.jsx RowErrorAlerts lanes, inline per the Factions.jsx
          idiom): each failure lane renders its message INSIDE the row it
          belongs to — the editor banner (.dungeons-form-error in DungeonModal)
          never mounts in these lanes: the chips arm with the editor CLOSED and
          the delete confirm tier closes on confirm. */}
      {linkError && (
        <div className="dungeons-row-error" role="alert">{linkError}</div>
      )}
      {deleteError && (
        <div className="dungeons-row-error" role="alert">{deleteError}</div>
      )}
    </li>
  );
}

function DungeonModal({
  formData, editingDungeon, saving, deleting,
  visibleError, showErrorReload, saveDisabled,
  linkedMaps, linkedEncounters,
  anchorOptions, anchorOptionsReady,
  onClose, onReloadList, onSave, onDelete, onFormChange,
  onOpenMap, onCreateMap,
  onAddRoom, onRoomChange, onRoomAnchor, onRemoveRoom,
  stackedDialogOpen,
}) {
  // Escape is a PURE ALIAS of the × lane (the Settlements.jsx convention): the
  // shared hook's listeners route it to the SAME onClose → handleRequestClose.
  // `stackedDialogOpen` rides the hook's disabled gate: while a role="dialog"
  // tier (delete-confirm or the discard toll) sits above the editor, dismiss
  // answers ONLY that dialog — the editor's lanes go inert.
  const dismiss = useModalDismiss(onClose, {
    disabled: stackedDialogOpen,
    panelSelector: '.dungeons-modal',
  });
  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal dungeons-modal">
        <div className="ct-modal-header no-print">
          <h3>{editingDungeon ? 'Edit Dungeon' : 'New Dungeon'}</h3>
          <button
            className="ct-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="ct-modal-body">
          {visibleError && (
            <div className="dungeons-form-error">
              {visibleError}
              {/* 409 conflicts only (showErrorReload gates out any live
                  duplicate-name banner): one-click sanctioned recovery (close
                  + refetch). Mirrors Settlements.jsx's stale-close path. */}
              {showErrorReload && onReloadList && (
                <button
                  className="ct-btn dungeons-error-reload-btn"
                  onClick={onReloadList}
                >
                  <i className="fa-solid fa-rotate" /> Reload list
                </button>
              )}
            </div>
          )}
          <label htmlFor="dungeon-name" className="ct-label">
            Name <span className="ct-required">*</span>
          </label>
          <input
            id="dungeon-name"
            type="text"
            className="ct-input"
            value={formData.name}
            onChange={(e) => onFormChange('name', e.target.value)}
            placeholder="Dungeon name"
            autoFocus
          />

          <PreviewToggle
            id="dungeon-description"
            value={formData.description}
            onChange={(value) => onFormChange('description', value)}
            placeholder="Describe the dungeon — history, factions, what lies ahead…"
            label="Description"
          />

          <PreviewToggle
            id="dungeon-atmosphere"
            value={formData.atmosphere}
            onChange={(value) => onFormChange('atmosphere', value)}
            placeholder="What is the mood and ambiance?"
            label="Atmosphere"
          />

          <label htmlFor="dungeon-tags" className="ct-label">Tags (comma separated)</label>
          <input
            id="dungeon-tags"
            type="text"
            className="ct-input"
            value={formData.tags}
            onChange={(e) => onFormChange('tags', e.target.value)}
            placeholder="e.g., underdark, undead, trapped"
          />

          <PreviewToggle
            id="dungeon-notes"
            value={formData.notes}
            onChange={(value) => onFormChange('notes', value)}
            placeholder="Additional GM notes…"
            label="Notes"
          />

          {/* Rooms (dungeons-lane plan Phase 3) — an adventure-module-style
              area list. Each room carries a name + description and optionally
              anchors to a marker on one of the dungeon's linked maps (the
              indoor popover resolves the anchor). The anchor picker lists the
              markers loaded when the editor opened (empty until the GM places
              markers on a linked map). */}
          <h4 className="dungeons-section-title">Rooms</h4>
          <div className="dungeons-rooms-section">
            {(formData.rooms || []).map((room, i) => (
              <div key={room.id || i} className="dungeons-room-row" data-testid={`dungeon-room-row-${i}`}>
                <div className="dungeons-room-fields-row">
                  <input
                    type="text"
                    className="ct-input dungeons-room-name"
                    value={room.name}
                    onChange={(e) => onRoomChange(i, 'name', e.target.value)}
                    placeholder="Room name"
                    aria-label={`Room ${i + 1} name`}
                  />
                  <button
                    className="ct-btn ct-btn-sm ct-btn-danger"
                    onClick={() => onRemoveRoom(i)}
                    title="Remove room"
                    aria-label={`Remove room ${i + 1}`}
                  >
                    <i className="fa-solid fa-trash-can" />
                  </button>
                </div>
                <textarea
                  className="ct-textarea dungeons-room-desc"
                  value={room.description}
                  onChange={(e) => onRoomChange(i, 'description', e.target.value)}
                  placeholder="Room description — what the party sees, traps, loot…"
                  aria-label={`Room ${i + 1} description`}
                  rows={2}
                />
                <select
                  className="ct-select dungeons-room-anchor"
                  value={room.mapName && room.poiId ? `${room.mapName}::${room.poiId}` : ''}
                  onChange={(e) => {
                    const [mapName, poiId] = e.target.value ? e.target.value.split('::') : ['', ''];
                    onRoomAnchor(i, mapName, poiId);
                  }}
                  aria-label={`Room ${i + 1} map anchor`}
                  data-testid={`dungeon-room-anchor-${i}`}
                >
                  <option value="">No anchor</option>
                  {anchorOptions.map((opt) => (
                    <option key={`${opt.mapName}::${opt.poiId}`} value={`${opt.mapName}::${opt.poiId}`}>
                      {opt.mapLabel} / {opt.label}
                    </option>
                  ))}
                </select>
                {/* Dangling anchor (backlog 2026-12-29): the select honestly
                    offers only "No anchor" for a dead pair, so the row names
                    what died (identity + that it resolves to nothing) and
                    that the bytes stay until the anchor is explicitly
                    changed — an unrelated save never drops them silently. */}
                {roomAnchorDangling(room, anchorOptions, anchorOptionsReady) && (
                  <div
                    className="dungeons-room-anchor-dangling"
                    role="note"
                    data-testid={`dungeon-room-anchor-dangling-${i}`}
                  >
                    <i className="fa-solid fa-triangle-exclamation" />{' '}
                    Anchor doesn&apos;t resolve — &ldquo;{room.mapName} / {room.poiId}&rdquo;
                    doesn&apos;t match any marker on the dungeon&apos;s linked maps.
                    Kept until you change the anchor.
                  </div>
                )}
              </div>
            ))}
            <button className="ct-btn ct-btn-sm" onClick={onAddRoom} data-testid="dungeon-add-room">
              <i className="fa-solid fa-plus" /> Add Room
            </button>
          </div>

          {/* Read-only weave overview (editing an existing dungeon only): the
              maps + encounters that already point at this dungeon. The maps
              rows carry their own Open/Create actions; the encounters list is
              read-only (the link is authored in the Encounter builder). */}
          {editingDungeon && (
            <>
              <h4 className="dungeons-section-title">Linked Maps</h4>
              <div className="dungeons-linked-section">
                {linkedMaps.length === 0 ? (
                  <div className="dungeons-linked-empty">
                    <span>No maps linked yet.</span>
                    {onCreateMap && (
                      <button className="ct-btn ct-btn-sm" onClick={() => onCreateMap(editingDungeon.name)}>
                        <i className="fa-solid fa-plus" /> Create Map
                      </button>
                    )}
                  </div>
                ) : (
                  linkedMaps.map((mapRow) => (
                    <div key={mapRow.slug} className="dungeons-linked-row">
                      <i className="fa-solid fa-map" /> {mapRow.name}
                      <button
                        className="ct-btn ct-btn-sm"
                        onClick={() => onOpenMap(mapRow)}
                        data-testid={`dungeon-linked-map-${mapRow.slug}`}
                      >
                        Open
                      </button>
                    </div>
                  ))
                )}
              </div>

              <h4 className="dungeons-section-title">Linked Encounters</h4>
              <div className="dungeons-linked-section">
                {linkedEncounters.length === 0 ? (
                  <div className="dungeons-linked-empty">
                    <span>No encounters linked yet.</span>
                  </div>
                ) : (
                  linkedEncounters.map((enc) => (
                    <div key={enc.name} className="dungeons-linked-row" data-testid={`dungeon-linked-encounter-${enc.name}`}>
                      <i className="fa-solid fa-dragon" /> {enc.name}
                      {typeof enc.effectiveXP === 'number' && (
                        <span className="dungeons-linked-xp">{enc.effectiveXP} XP</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>

        <div className="ct-modal-footer no-print">
          <div className="ct-modal-actions">
            {editingDungeon && (
              <button
                className="ct-btn ct-btn-danger"
                onClick={onDelete}
                disabled={deleting}
              >
                <i className="fa-solid fa-trash-can" />{' '}
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            )}
          </div>
          <div className="ct-modal-buttons">
            <button
              className="ct-btn"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={onSave}
              disabled={saveDisabled}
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

function Dungeons({
  campaignName,
  // The map deep-link lane (dungeons-lane plan Phase 1): the row chip + editor
  // sections advertise ONLY when both handlers ride in (the App wires activate
  // + navigate and the pre-filled Create lane) — a bare mount (tests) keeps the
  // list-only face. Mirrors the Settlements.jsx contract.
  onOpenDungeonMap,
  onCreateDungeonMap,
}) {
  // logError: false — dungeonsService logs every failed leg once itself with
  // lane-honest copy, so the shared funnel stays silent here (the planner
  // delete-lane console-convergence family, mirrors the settlements lane).
  const { items: dungeons, loading, loadItems, updateItems, deleteItem: deleteDungeonAction } =
    useEntityManagement(campaignName, { load: loadDungeons, save: saveDungeon, delete: deleteDungeon }, { responseKey: 'dungeons', loadOnMount: false, logError: false });

  const {
    searchQuery, setSearchQuery, filteredItems,
    modalOpen, editingItem: editingDungeon, formData, setFormData,
    saving, setSaving,
    openNew, openEdit, closeModal,
  } = useCrudList(dungeons, ['name', 'tags', 'description']);
  const [deleting, setDeleting] = useState(false);
  // Shared pendingDelete staging for the role="dialog" delete tier (row chip
  // AND the form footer button arm the same dialog; cancel is fully inert).
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
  const [error, setError] = useState(null);
  // True when the visible banner error is a 409 concurrent-edit conflict
  // (server body { conflict: true }) — gates the "Reload list" action button.
  const [errorIsConflict, setErrorIsConflict] = useState(false);
  // Delete-leg failure carried by the row it belongs to ({ name, message }) —
  // the delete sibling of the item-5 click-site law (adjudication 2026-12-27,
  // #473 post-reboot follow-on; proven shape: Settlements.jsx/Factions.jsx
  // rowDeleteError): the row chip arms the delete with the editor CLOSED and
  // the confirm tier closes on confirm, so showError's editor banner (gated
  // on modalOpen && formData) rendered NOWHERE in this lane — zero
  // user-visible feedback. Cleared at the next delete arm (mirrors the
  // showError(null) lane-open idiom); set by the requestDungeonDelete confirm
  // catch ONLY on the closed-editor face — the open-editor face keeps the
  // modal banner. Dungeons are keyed by name (the delete leg rides
  // dungeon.name), so the row-scoped key is the name.
  const [rowDeleteError, setRowDeleteError] = useState(null);
  // Skipped-while-editing SSE list broadcasts and rejected (409) saves prove
  // the on-screen list is stale; consumed in handleCloseModal so a reopen
  // re-seeds a fresh row instead of repeating the same 409. Mirrors Settlements.jsx.
  const missedListBroadcast = useRef(false);
  // Draft snapshot powering the reload-discard guard (shared with the planner
  // family, useReloadGuard).
  const { seedDraft, clearDraft, confirmDiscardDraft, discardDialog } = useReloadGuard({
    modalOpen,
    formData,
    confirmMessage: 'Reload the dungeon list and discard your unsaved edits?',
  });
  // The weave overview (editing an existing dungeon): the campaign's maps +
  // encounters, loaded on mount and filtered per dungeon in render. The
  // maps list also backs the row's "Open Map" deep link (the server folds
  // dungeonId into the list row, so no per-doc GET).
  const [maps, setMaps] = useState([]);
  // The maps lane's settlement flag (backlog 2026-12-29): TRUE only when
  // loadMaps SUCCEEDED — a failed lane leaves it false, so the anchor-option
  // set stays UNKNOWN (never claimed dangling on missing data). Reset on every
  // campaignName change so a switch never serves the previous campaign's
  // "settled" flag against in-flight loads.
  const [mapsLoaded, setMapsLoaded] = useState(false);
  // Bumped by every maps-list SSE event (create/delete/rename/activate from
  // any client, plus the map PUT lane's delta-gated dungeonId publish) so the
  // weave-overview maps lane refreshes WHILE MOUNTED — the HexMap.jsx
  // mapsListVersion idiom. Without it the lane was a load-once snapshot keyed
  // on [campaignName]: a remote map-lane change (a dungeonId stamped from the
  // map lane above all) stayed invisible until a full page reload (backlog
  // 2026-12-30, Dungeons maps snapshot).
  const [mapsListVersion, setMapsListVersion] = useState(0);
  const [encounters, setEncounters] = useState([]);
  const [mapPickerEntry, setMapPickerEntry] = useState(null);
  // Room anchor options (dungeons-lane plan Phase 3): the markers across the
  // dungeon's linked indoor maps, loaded when the editor opens so a room can
  // anchor to a specific marker ({ mapName, poiId }). Empty for a new dungeon
  // (no maps yet) or a dungeon whose maps carry no markers.
  const [anchorOptions, setAnchorOptions] = useState([]);
  // Ready flag for the option set (backlog 2026-12-29): TRUE only when the
  // set is DEFINITIVE for the open editor — maps lane settled AND every linked
  // map's document load resolved (allSettled). While false, no anchor may be
  // claimed dangling (honest unknown, not dead).
  const [anchorOptionsReady, setAnchorOptionsReady] = useState(false);

  // Single choke point for the banner: every message carries whether it was a
  // conflict, so the "Reload list" action can never outlive its error copy.
  const showError = (message, conflict = false) => {
    setError(message);
    setErrorIsConflict(conflict);
  };

  useEffect(() => {
    if (campaignName) {
      loadItems();
    }
  }, [campaignName, loadItems]);

  // The weave overview's maps lane, loaded alongside the dungeon list and
  // re-fetched on every maps-list frame (mapsListVersion). A failure here is
  // non-fatal (the Linked Maps section renders empty); the service already
  // logged the one line. mapsLoaded rides ONLY the success leg — a failed
  // maps lane leaves the anchor-option set unknown (the dangling-anchor hint
  // never claims dead on missing data) — and resets on every re-run
  // (campaign switch OR frame invalidation) so a switch never serves the
  // previous campaign's "settled" flag against in-flight loads.
  useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    setMapsLoaded(false);
    mapsService.loadMaps(campaignName)
      .then((data) => {
        if (cancelled) return;
        setMaps(data.maps || []);
        setMapsLoaded(true);
      })
      .catch(() => { if (!cancelled) setMaps([]); });
    return () => { cancelled = true; };
  }, [campaignName, mapsListVersion]);

  // The weave overview's encounters lane — campaign-scoped only; maps-list
  // frames never touch it. Same non-fatal failure semantics.
  useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    loadEncounters(campaignName)
      .then((data) => { if (!cancelled) setEncounters(data.encounters || []); })
      .catch(() => { if (!cancelled) setEncounters([]); });
    return () => { cancelled = true; };
  }, [campaignName]);

  // Room anchor options (dungeons-lane plan Phase 3): load the markers across
  // the dungeon's linked indoor maps when the editor opens, so a room can be
  // anchored to a specific marker ({ mapName, poiId }). A new dungeon (no maps
  // yet) or maps carrying no markers honestly yield an empty list. The ready
  // flag (backlog 2026-12-29) marks the set DEFINITIVE for the dangling hint;
  // each option carries `mapLabel` — the linked-map LIST ROW's name, the same
  // display-name resolution the Linked Maps section renders (the server list
  // route folds displayName, falling back to the slug) — while the committed
  // `mapName` VALUE stays the map slug (doc.name) for anchor resolution.
  useEffect(() => {
    if (!editingDungeon || !campaignName) {
      setAnchorOptions([]);
      setAnchorOptionsReady(false);
      return undefined;
    }
    if (!mapsLoaded) {
      // Maps lane in flight (or a failed/switched load): the option set is
      // UNKNOWN, not empty — stay not-ready so nothing is claimed dangling.
      setAnchorOptionsReady(false);
      return undefined;
    }
    let cancelled = false;
    const linked = maps.filter((m) => m.type === 'indoor' && m.dungeonId === editingDungeon.name);
    if (linked.length === 0) {
      // Settled with zero linked indoor maps: the option set is definitively
      // empty — any anchor the rooms carry resolves to nothing (dangling).
      setAnchorOptions([]);
      setAnchorOptionsReady(true);
      return undefined;
    }
    setAnchorOptionsReady(false);
    Promise.allSettled(
      linked.map((m) => mapsService.loadMapData(campaignName, m.slug))
    ).then((results) => {
      if (cancelled) return;
      const options = [];
      // results[i] pairs with linked[i] (allSettled keeps order + length) —
      // the list row is the display-name source for that document's options.
      for (let i = 0; i < results.length; i += 1) {
        const r = results[i];
        if (r.status !== 'fulfilled' || !r.value) continue;
        const doc = r.value;
        const mapName = doc.name || '';
        const mapLabel = linked[i].name;
        for (const poi of doc.pois || []) {
          if (poi && poi.id) options.push({ mapName, mapLabel, poiId: poi.id, label: poi.label || poi.id });
        }
      }
      setAnchorOptions(options);
      setAnchorOptionsReady(true);
    });
    return () => { cancelled = true; };
  }, [editingDungeon, campaignName, maps, mapsLoaded]);

  // SSE handler — merge the dungeons-list frame PAYLOAD into the mounted list
  // (another GM tab created/updated/renamed/deleted a dungeon). No whole-list
  // re-fetch (listFrameAdoption contract). Skipped while the edit modal is open
  // so an in-progress draft is never squashed mid-edit; the miss is applied on
  // close (see handleCloseModal). Mirrors Settlements.jsx. The maps-list branch
  // below re-fetches the weave-overview maps lane instead (the maps-lane frames
  // carry minimal rows — no type/dungeonId — so signal+refresh is the
  // established maps-lane idiom: HexMap's mapsListVersion bump, MapsManager's
  // loadMapsList).
  const handleSSEEvent = useCallback((event) => {
    if (!event || !event.key) return;
    if (event.key === `dungeons-list-${campaignName}`) {
      if (modalOpen) {
        missedListBroadcast.current = true;
        return;
      }
      updateItems(prev => applyListFrame(prev, event.data, { idOf: d => d.name }));
      return;
    }
    // Maps-list frames (another tab created/deleted/renamed/activated a map,
    // or the map lane stamped/rebound/unbound a dungeonId) invalidate the
    // maps lane — the refetch rides mapsListVersion. Deliberately NOT skipped
    // while the editor is open (unlike the dungeons-list branch above): the
    // maps lane is read-only input to the open editor (Linked Maps + anchor
    // options derive from it; formData is separate state) — refreshing
    // converges the open editor live and can never squash a draft.
    if (event.key === `maps-list-${campaignName}`) {
      setMapsListVersion((v) => v + 1);
    }
  }, [campaignName, modalOpen, updateItems]);

  const getDefaultFormData = (overrides = {}) => ({
    name: '',
    description: '',
    atmosphere: '',
    tags: '',
    notes: '',
    rooms: [],
    ...overrides,
  });

  const handleNewDungeon = () => {
    showError(null);
    const seed = getDefaultFormData();
    seedDraft(seed);
    openNew(seed);
  };

  const handleEditDungeon = (dungeon) => {
    showError(null);
    openEdit(dungeon);
    const seed = getDefaultFormData(dungeon);
    seedDraft(seed);
    setFormData(seed);
  };

  // Close modal and reset
  const handleCloseModal = () => {
    showError(null);
    closeModal();
    clearDraft();
    // A save the server rejected means the rows are stale — refresh so the
    // next reopen seeds fresh (mirrors Settlements.jsx handleCloseModal).
    if (missedListBroadcast.current) {
      missedListBroadcast.current = false;
      loadItems();
    }
  };

  // One-click guided recovery for the 409 banner: force the sanctioned stale
  // close path (close the editor + consume the list refresh) so the reopen
  // immediately seeds the fresh row. That recovery throws away the open draft,
  // so with unsaved edits the loss is NAMED up front (shared useReloadGuard).
  const handleReloadList = async () => {
    if (!await confirmDiscardDraft()) return;
    missedListBroadcast.current = true;
    handleCloseModal();
  };

  // ×/Cancel close path: a dirty draft pays the house NAMED confirm; an unnamed
  // new draft falls back to the generic new-draft copy. A clean draft closes
  // silently. Kept OUT of handleCloseModal so internal closes never
  // double-confirm; dismiss is fully inert (banner, editor, draft).
  const handleRequestClose = async () => {
    const name = (formData?.name || '').trim() || editingDungeon?.name;
    if (!await confirmDiscardDraft(
      name ? `Discard changes to "${name}"?` : 'Discard this new dungeon draft?'
    )) return;
    handleCloseModal();
  };

  // Handle form field changes. Name edits also clear a sticky duplicate-name
  // error surfaced by a server 400 (the derived guard only re-evaluates against
  // the locally-loaded list); unrelated errors stay until Save/Close.
  const handleFormChange = (field, value) => {
    if (field === 'name' && error === DUPLICATE_NAME_ERROR) showError(null);
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // ── Room editor handlers (dungeons-lane plan Phase 3) ────────────────────
  // Rooms ride formData.rooms (saved via saveDungeon; the server's rooms guard
  // validates the shape). A new room carries a client-generated uuid; the
  // anchor is all-or-nothing (mapName + poiId together, or both absent — the
  // canonical unanchored shape).
  const handleAddRoom = () => {
    setFormData((prev) => ({
      ...prev,
      rooms: [...(prev.rooms || []), { id: newRoomId(), name: '', description: '' }],
    }));
  };

  const handleRoomChange = (index, field, value) => {
    setFormData((prev) => {
      const rooms = [...(prev.rooms || [])];
      rooms[index] = { ...rooms[index], [field]: value };
      return { ...prev, rooms };
    });
  };

  const handleRoomAnchor = (index, mapName, poiId) => {
    setFormData((prev) => {
      const rooms = [...(prev.rooms || [])];
      const next = { ...rooms[index] };
      if (mapName && poiId) {
        next.mapName = mapName;
        next.poiId = poiId;
      } else {
        delete next.mapName;
        delete next.poiId;
      }
      rooms[index] = next;
      return { ...prev, rooms };
    });
  };

  const handleRemoveRoom = (index) => {
    setFormData((prev) => ({
      ...prev,
      rooms: (prev.rooms || []).filter((_, i) => i !== index),
    }));
  };

  // Escape exclusivity for the editor's dismiss lane: any open role="dialog"
  // tier above the editor — delete-confirm or the discard toll itself — owns
  // Escape.
  const stackedDialogOpen = Boolean(pendingDelete) || Boolean(discardDialog);

  // ── The map deep-link lane (dungeons-lane plan Phase 1) ─────────────────
  // The lookup resolves from the maps list ALONE — the list row carries
  // dungeonId (the server fold), so no per-row whole-doc GET. 1 hit: activate +
  // open; >1: the picker; 0: offer the pre-filled Create lane. N maps → 1
  // dungeon (a multi-level dungeon names several boards).
  const dungeonMaps = useMemo(
    () => (name) => maps.filter((m) => m.type === 'indoor' && m.dungeonId === name),
    [maps],
  );

  // Deep-link failure carried by the row it belongs to ({ name, message }) —
  // the click-site feedback lane (adjudication 2026-12-27 item 5; proven
  // shape: Settlements.jsx mapLinkError): the editor banner only mounts with
  // the editor OPEN (modalOpen && formData), so a chip clicked from the
  // closed list had ZERO user-visible feedback (console only). Cleared at the
  // next chip click (mirrors the showError(null) lane-open idiom); set by the
  // deep-link catches below on the closed-editor face — the editor-open face
  // (the Linked Maps "Open" button) keeps the modal banner.
  const [mapLinkError, setMapLinkError] = useState(null);

  // dungeonName rides in so the failure attaches to the clicked ROW: the
  // 1-hit caller has the record in hand, the picker resolves through
  // entry.dungeon, the editor's Linked Maps row is the dungeon being edited
  // — the explicit parameter keeps every caller honest.
  const openDungeonMap = async (mapRow, dungeonName) => {
    try {
      await mapsService.activateMap(campaignName, mapRow.slug);
      setMapPickerEntry(null);
      onOpenDungeonMap(mapRow);
    } catch (err) {
      console.error('Error activating dungeon map:', err);
      // Surface law (item 5, adjudication 2026-12-27; proven shape:
      // Settlements.jsx): the modal banner only mounts with the editor OPEN
      // on this dungeon — the row-chip/picker arm (editor closed, picker
      // closed on failure) gets the row-level alert at the click site
      // instead of showError's unreachable banner. The captured modalOpen/
      // editingDungeon are the call-time values.
      const message = err.message || 'Failed to open the dungeon map';
      if (modalOpen && editingDungeon?.name === dungeonName) {
        showError(message);
      } else {
        // Close the picker FIRST — an open picker overlay (z-index 1200)
        // would hide the row alert behind it, re-creating the zero-feedback
        // defect; closing returns the user to the clicked row where the
        // alert now renders (retry = one more chip click).
        setMapPickerEntry(null);
        setMapLinkError({ name: dungeonName, message });
      }
    }
  };

  const handleOpenMap = async (dungeon) => {
    setMapLinkError(null);
    try {
      const result = await mapsService.loadMaps(campaignName);
      const matches = (result.maps || []).filter(
        (m) => m.type === 'indoor' && m.dungeonId === dungeon.name);
      if (matches.length === 1) {
        await openDungeonMap(matches[0], dungeon.name);
      } else if (matches.length > 1) {
        setMapPickerEntry({ dungeon, matches });
      } else {
        onCreateDungeonMap(dungeon.name);
      }
    } catch (err) {
      console.error('Error loading campaign maps:', err);
      // Click-site feedback (item 5): this lane is armed ONLY from the row
      // chip with the editor CLOSED — the row alert is the only visible face.
      setMapLinkError({ name: dungeon.name, message: err.message || 'Failed to load campaign maps' });
    }
  };

  // Derived duplicate-name error: shown while typing, cleared as soon as the
  // name changes (mirrors Settlements.jsx).
  const { visibleError, saveDisabled, showErrorReload } = getDuplicateState({
    modalOpen, formData, dungeons, editingDungeon, saving, error, errorIsConflict,
  });

  // Save dungeon (create or update); duplicate-name guard kept as the
  // click-time backstop under the live-typing gate above.
  const handleSave = async () => {
    if (!formData || !formData.name.trim()) return;
    if (hasDuplicateName(dungeons, editingDungeon?.name, formData.name)) {
      showError(DUPLICATE_NAME_ERROR);
      return;
    }
    setSaving(true);
    try {
      await saveDungeon(campaignName, formData, editingDungeon?.name);
      await loadItems();
      showError(null);
      missedListBroadcast.current = false;
      handleCloseModal();
    } catch (err) {
      // Zero console lines here: dungeonsService owns the ONE log per failed
      // save leg — console.error for genuine failures, console.warn for handled
      // 409 conflicts. This save leg calls the service directly (it bypasses
      // the saveItems funnel); the hook's logError:false silences the funnel
      // for the DELETE leg. The banner below owns user feedback. A rejected
      // save means the server row moved on without us — the list is stale;
      // closing refreshes it (see handleCloseModal).
      missedListBroadcast.current = true;
      showError(plainSaveError(err).message || 'Failed to save dungeon', err.conflict === true);
    } finally {
      setSaving(false);
    }
  };

  // Delete dungeon — armed from EITHER the row chip or the form footer button.
  // requestDelete stages the descriptor; the shared DeleteConfirmModal is the
  // only writer, so Cancel/Escape/backdrop fire zero requests. Dungeons are
  // keyed by name. The editor closes on success only (and only when it was open
  // on the very dungeon being deleted).
  const requestDungeonDelete = (dungeon) => {
    if (!dungeon) return;
    setRowDeleteError(null);
    requestDelete({
      label: dungeon.name,
      confirm: () => {
        setDeleting(true);
        deleteDungeonAction(dungeon.name)
          .then(() => {
            missedListBroadcast.current = false;
            if (editingDungeon?.name === dungeon.name) handleCloseModal();
          })
          .catch((err) => {
            // Zero console lines here (one-line-per-failure canon):
            // dungeonsService owns the ONE log per failed delete, the funnel is
            // silenced via logError:false, and the banner owns user feedback.
            // Surface law (item-5 sibling, adjudication 2026-12-27; proven
            // shape: Settlements.jsx/Factions.jsx): the modal banner only
            // mounts with the editor OPEN on this dungeon — the row-chip arm
            // (editor closed, confirm tier closed on confirm) gets the
            // row-level alert at the click site instead of showError's
            // unreachable banner. The captured modalOpen/editingDungeon are
            // the arm-time values; the stacked confirm tier blocks every lane
            // that could move them before the confirm fires (same capture the
            // .then() leg rides).
            const message = err.message || 'Failed to delete dungeon';
            if (modalOpen && editingDungeon?.name === dungeon.name) {
              showError(message);
            } else {
              setRowDeleteError({ name: dungeon.name, message });
            }
          })
          .finally(() => setDeleting(false));
      },
    });
  };

  const editingLinkedMaps = editingDungeon ? dungeonMaps(editingDungeon.name) : [];
  const editingLinkedEncounters = editingDungeon
    ? encounters.filter((enc) => enc.dungeonId === editingDungeon.name)
    : [];

  return (
    <div className="ct-container">
      <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-dungeon" /> Dungeons
        </h2>
        <button className="ct-new-btn" onClick={handleNewDungeon}>
          <i className="fa-solid fa-plus" /> New Dungeon
        </button>
      </div>

      <div className="ct-search-row">
        <i className="fa-solid fa-magnifying-glass ct-search-icon" />
        <input
          type="text"
          className="ct-search-input"
          placeholder="Search dungeons…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search dungeons"
        />
        {searchQuery && (
          <button
            className="ct-search-clear"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        )}
      </div>

      {loading && (
        <div className="ct-empty-state">
          <i className="fa-solid fa-spinner fa-spin" /> Loading dungeons…
        </div>
      )}

      {!loading && filteredItems.length === 0 && (
        <div className="ct-empty-state">
          {searchQuery ? (
            <>
              <i className="fa-solid fa-search" />
              No dungeons found matching your filters.
            </>
          ) : (
            <>
              <i className="fa-solid fa-dungeon" />
              No dungeons yet. Click &ldquo;New Dungeon&rdquo; to create one.
            </>
          )}
        </div>
      )}

      {!loading && filteredItems.length > 0 && (
        <ul className="ct-list">
          {filteredItems.map((dungeon) => (
            <DungeonListItem
              key={dungeon.name}
              dungeon={dungeon}
              onEdit={handleEditDungeon}
              onDelete={requestDungeonDelete}
              onOpenMap={onOpenDungeonMap && onCreateDungeonMap
                ? handleOpenMap
                : null}
              linkError={mapLinkError && mapLinkError.name === dungeon.name
                ? mapLinkError.message
                : null}
              deleteError={rowDeleteError && rowDeleteError.name === dungeon.name
                ? rowDeleteError.message
                : null}
            />
          ))}
        </ul>
      )}

      {modalOpen && formData && (
        <DungeonModal
          formData={formData}
          editingDungeon={editingDungeon}
          saving={saving}
          deleting={deleting}
          visibleError={visibleError}
          showErrorReload={showErrorReload}
          saveDisabled={saveDisabled}
          linkedMaps={editingLinkedMaps}
          linkedEncounters={editingLinkedEncounters}
          anchorOptions={anchorOptions}
          anchorOptionsReady={anchorOptionsReady}
          onClose={handleRequestClose}
          onReloadList={handleReloadList}
          onSave={handleSave}
          onDelete={() => requestDungeonDelete(editingDungeon)}
          onFormChange={handleFormChange}
          onOpenMap={(mapRow) => openDungeonMap(mapRow, editingDungeon.name)}
          onCreateMap={onCreateDungeonMap}
          onAddRoom={handleAddRoom}
          onRoomChange={handleRoomChange}
          onRoomAnchor={handleRoomAnchor}
          onRemoveRoom={handleRemoveRoom}
          stackedDialogOpen={stackedDialogOpen}
        />
      )}

      {/* Rendered after the editor so the dialog stacks over the ct-modal
          overlay (same z-index tier, later sibling wins). */}
      <DeleteDungeonModal pending={pendingDelete} onCancel={cancelDelete} onConfirm={confirmDelete} />

      {/* Dirty-draft toll: SIBLING mount above the editor — its backdrop/Escape
          answer only the toll. */}
      {discardDialog}

      {/* The >1-hit map picker (sibling tier above the editor). */}
      <DungeonMapPickerModal
        entry={mapPickerEntry}
        onPick={(mapRow) => openDungeonMap(mapRow, mapPickerEntry.dungeon.name)}
        onCancel={() => setMapPickerEntry(null)}
      />
    </div>
  );
}

export default Dungeons;
