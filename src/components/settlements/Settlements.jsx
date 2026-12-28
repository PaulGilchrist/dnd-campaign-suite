import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useCrudList } from '../../hooks/useCrudList.js';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';
import { plainSaveError } from '../../services/ui/saveErrorCopy.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import { loadSettlements, saveSettlement, deleteSettlement } from '../../services/campaign/settlementsService.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { applyListFrame } from '../../services/ui/listFrameAdoption.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useDeleteRequest from '../common/useDeleteRequest.js';
import { generateSettlement } from '../../services/campaign/settlementGenerator.js';
import { SETTLEMENT_SIZE_CLASSES } from '../../config/settlementConfig.js';
import './Settlements.css';
import DraftFlag from '../common/DraftFlag.jsx';
import AiRefineButton from '../common/AiRefineButton.jsx';

// The size vocabulary is the generator's ONE source (settlement-maps Phase 6:
// the planner's size field, the generator modal's select, and the map
// generator's profiles all read this list); the display icons stay local.
const SIZE_OPTIONS = SETTLEMENT_SIZE_CLASSES.map((c) => ({ value: c.id, label: c.label }));

const SIZE_ICONS = {
  village: 'fa-house-chimney',
  town: 'fa-hotel',
  city: 'fa-city',
  metropolis: 'fa-landmark-dome',
};

const SIZE_COLORS = {
  village: { bg: '#2d5a27', color: '#a8d5a2', border: '#4a8c3f' },
  town: { bg: '#2b4570', color: '#a8c4e8', border: '#4a7fb8' },
  city: { bg: '#5c3d7a', color: '#d4b8f0', border: '#8a5fbf' },
  metropolis: { backgroundColor: '#7a5c2d', color: '#f0d4a8', borderColor: '#bf8a4c' },
};

const POPULATION_RANGES = {
  village: ['50-100 souls', '100-200 souls', '200-400 souls', '400-800 souls'],
  town: ['800-1,500 souls', '1,500-3,000 souls', '3,000-5,000 souls'],
  city: ['5,000-12,000 souls', '12,000-25,000 souls', '25,000-50,000 souls'],
  metropolis: ['50,000-100,000 souls', '100,000-250,000 souls', '250,000+ souls'],
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// A size-change refill only counts a field as unfilled when it holds no
// hand-written text (missing, null, or whitespace-only) — see handleFormChange.
const isBlankField = (value) => !value || !String(value).trim();

// Named-delete confirm over the shared DeleteConfirmModal role="dialog" tier
// (backlog 2026-11-16 XD: retires the native `Delete Settlement "X"?`
// window.confirm and mirrors the MapsManager row-delete chrome). Renders null
// while idle so the destructive copy can never linger behind the editor.
function DeleteSettlementModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="settlements-delete-title"
      title="Delete Settlement"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently delete the settlement &apos;<strong>{pending.label}</strong>&apos;
      from the campaign ledger. This <strong>cannot be undone</strong>.
    </DeleteConfirmModal>
  );
}

// Duplicate-name guard (ported from the Factions.jsx/Quests.jsx live-typing
// pattern, QA backlog 2026-12-02 run Q): derived state flags a collision WHILE
// TYPING — inline banner live, Save disabled, zero wire — instead of only at
// click time. Settlements are keyed by name, so the same-row exclusion compares
// the edited row's original name (matching hasDuplicateName(factions,
// editingId, name) semantics in the sibling planners).
const hasDuplicateName = (settlements, editingName, name) => settlements.some(s =>
  s.name !== editingName && (s.name || '').trim().toLowerCase() === name.trim().toLowerCase()
);

const DUPLICATE_NAME_ERROR = 'A settlement with that name already exists';

function getDuplicateState({ modalOpen, formData, settlements, editingSettlement, saving, error, errorIsConflict }) {
  if (!formData) return { visibleError: error, saveDisabled: true, showErrorReload: false };
  const duplicateNameError = modalOpen && hasDuplicateName(settlements, editingSettlement?.name, formData.name)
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

const SERVICE_TYPE_LABELS = {
  inn: 'Inn',
  tavern: 'Tavern',
  blacksmith: 'Blacksmith',
  general_store: 'General Store',
  magic_shop: 'Magic Shop',
  temple: 'Temple',
  guild: 'Guild',
  alchemist: 'Alchemist',
  bakery: 'Bakery',
  butcher: 'Butcher',
  tailor: 'Tailor',
  stable: 'Stable',
  bank: 'Bank',
};

// The >1-hit picker (settlement-maps plan §4 item 5.3): a settlement may
// carry several settlement maps (the 1:1 link is per MAP → settlement; two
// boards may name the same settlement). Clicking a row activates + opens it;
// Cancel/backdrop/Escape dismiss with zero wire (the modal-family law via
// useModalDismiss).
function SettlementMapPickerModal({ entry, onPick, onCancel }) {
    const dismiss = useModalDismiss(onCancel, { panelSelector: '.settlements-map-picker' });
    if (!entry) return null;
    return (
        <div
            className="ct-modal-overlay settlements-map-picker-overlay"
            onKeyDown={dismiss.handleKeyDown}
            onMouseDown={dismiss.handleOverlayMouseDown}
            onClick={dismiss.handleOverlayClick}
        >
            <div
                className="ct-modal settlements-map-picker"
                role="dialog"
                aria-modal="true"
                aria-label={`Settlement maps for ${entry.settlement.name}`}
                data-testid="settlement-map-picker"
            >
                <div className="ct-modal-header no-print">
                    <h3>{entry.settlement.name} — {entry.matches.length} settlement maps</h3>
                    <button className="ct-modal-close" onClick={onCancel} aria-label="Close">&times;</button>
                </div>
                <div className="settlements-map-picker-list">
                    {entry.matches.map((mapRow) => (
                        <button
                            key={mapRow.slug}
                            type="button"
                            className="ct-btn settlements-map-picker-row"
                            data-testid={`settlement-map-pick-${mapRow.slug}`}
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

// Click-site failure alerts (adjudication 2026-12-27 item 5 + its delete-leg
// sibling, #473 post-reboot follow-on): each failure lane renders its message
// INSIDE the row it belongs to — the editor banner (.settlements-form-error in
// SettlementModal) never mounts in these lanes: the chips arm with the editor
// CLOSED and the delete confirm tier closes on confirm.
function RowErrorAlerts({ linkError, deleteError }) {
  return (
    <>
      {/* Deep-link failure at the click site (fleet honest-feedback law): the
          Open Map chip is clicked from the row with the editor CLOSED. */}
      {linkError && (
        <div className="settlements-row-error" role="alert">{linkError}</div>
      )}
      {/* Delete-leg failure at the click site: the row chip arms the delete
          with the editor CLOSED and the confirm tier closes on confirm — the
          open-editor face keeps the modal banner instead. */}
      {deleteError && (
        <div className="settlements-row-error" role="alert">{deleteError}</div>
      )}
    </>
  );
}

function SettlementListItem({ settlement, onEdit, onDelete, onOpenMap, linkError, deleteError }) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      onEdit(settlement);
    }
  };
  const preview = settlement.description
    ? (settlement.description.length > 120 ? settlement.description.substring(0, 120) + '…' : settlement.description)
    : null;

  return (
    <li
      className="ct-list-item"
      onClick={() => onEdit(settlement)}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Edit settlement: ${settlement.name}`}
    >
      <div className="settlements-list-header">
        <div className="settlements-list-name-row">
          <span className="ct-list-name">{settlement.name}</span>
          <DraftFlag row={settlement} />
        </div>
        <div className="ct-list-meta">
          {settlement.size && (
            <span
              className="settlements-size-badge"
              style={getSizeStyle(settlement.size)}
              title={settlement.size}
            >
              <i className={`fa-solid ${SIZE_ICONS[settlement.size] || 'fa-house'}`} />
              {settlement.size}
            </span>
          )}
          {/* Row-level actions: the settlement→map deep link (settlement-maps
              plan §4 item 5.3 — 1 hit activates + opens, >1 opens the picker,
              0 offers the pre-filled Create lane) and the delete affordance
              (mirrors the MapsManager "Delete" chip). stopPropagation keeps
              both clicks off the row's open-editor handler. */}
          <div className="settlements-list-actions">
            {onOpenMap && (
              <button
                className="ct-btn ct-btn-sm settlements-openmap-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMap(settlement);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label={`Open map for "${settlement.name}"`}
                data-testid={`settlement-open-map-${settlement.name}`}
              >
                <i className="fa-solid fa-map" /> Open Map
              </button>
            )}
            <button
              className="ct-btn ct-btn-sm ct-btn-danger settlements-delete-btn"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(settlement);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label={`Delete "${settlement.name}"`}
            >
              <i className="fa-solid fa-trash-can" />
            </button>
          </div>
        </div>
      </div>
      <div className="ct-list-details">
        {(settlement.population || settlement.size) && (
          <span className="settlements-list-subtitle">
            {settlement.population && <span>{settlement.population}</span>}
          </span>
        )}
        <div className="settlements-list-actions-row">
          {settlement.tags && (
            <span className="settlements-list-tags">
              <i className="fa-solid fa-tags" /> {settlement.tags}
            </span>
          )}
          {settlement.services && settlement.services.length > 0 && (
            <span className="settlements-list-services">
              <i className="fa-solid fa-shop" /> {settlement.services.length} service{settlement.services.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        {preview && <p className="settlements-list-preview">{preview}</p>}
      </div>
      <RowErrorAlerts linkError={linkError} deleteError={deleteError} />
    </li>
  );
}

function SettlementModal({
  formData, setFormData, campaignName, editingSettlement, saving, deleting,
  visibleError, showErrorReload, saveDisabled,
  onClose, onReloadList, onSave, onDelete, onFormChange,
  onAddService, onServiceChange, onRemoveService,
  onAddNPC, onNPCChange, onRemoveNPC,
  onAddRumor, onRumorChange, onRemoveRumor,
  stackedDialogOpen,
}) {
  // Escape is a PURE ALIAS of the × lane (QA backlog 2026-12-02 run Q): the
  // shared hook's listeners route it to the SAME onClose → handleRequestClose
  // (clean draft silent close, dirty draft the named discard toll). The
  // PURE-BACKDROP lanes joined (2026-12-05 planner-dismiss backlog): a
  // mousedown+click fully on the overlay closes the clean editor the same
  // way — the family now honors the full useModalDismiss convention (the
  // drag guard keeps a selection released over the backdrop from dismissing),
  // matching quick-create/.pi-modal. `stackedDialogOpen` rides the hook's
  // disabled gate: while a role="dialog" tier (delete-confirm or the
  // discard toll itself) sits above the editor, dismiss answers ONLY that
  // dialog — the editor's lanes go inert. Mid-save is NOT gated: Escape
  // mirrors the live × button exactly, which routes through the toll and lets
  // clearDraft answer a still-armed ask KEEP.
  const dismiss = useModalDismiss(onClose, {
    disabled: stackedDialogOpen,
    panelSelector: '.settlements-modal',
  });
  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal settlements-modal">
        <div className="ct-modal-header no-print">
          <h3>{editingSettlement ? 'Edit Settlement' : 'New Settlement'}</h3>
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
            <div className="settlements-form-error">
              {visibleError}
              {/* 409 conflicts only (showErrorReload gates out any live
                  duplicate-name banner): one-click sanctioned recovery (close
                  + refetch) so the guided "reload the list" step needs no
                  trial-and-error. Mirrors NPCs.jsx's stale-close path. */}
              {showErrorReload && onReloadList && (
                <button
                  className="ct-btn settlements-error-reload-btn"
                  onClick={onReloadList}
                >
                  <i className="fa-solid fa-rotate" /> Reload list
                </button>
              )}
            </div>
          )}
          <label htmlFor="settlement-name" className="ct-label">
            Name <span className="ct-required">*</span>
          </label>
          <input
            id="settlement-name"
            type="text"
            className="ct-input"
            value={formData.name}
            onChange={(e) => onFormChange('name', e.target.value)}
            placeholder="Settlement name"
            autoFocus
          />

          <div className="settlements-form-row">
            <div className="settlements-form-col">
              <label htmlFor="settlement-size" className="ct-label">Size</label>
              <select
                id="settlement-size"
                className="ct-select"
                value={formData.size}
                onChange={(e) => onFormChange('size', e.target.value)}
              >
                {SIZE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div className="settlements-form-col">
              <label htmlFor="settlement-population" className="ct-label">Population</label>
              <input
                id="settlement-population"
                type="text"
                className="ct-input"
                value={formData.population}
                onChange={(e) => onFormChange('population', e.target.value)}
                placeholder="e.g., 2,500 souls"
              />
            </div>
          </div>

          <PreviewToggle
            id="settlement-government"
            value={formData.government}
            onChange={(value) => onFormChange('government', value)}
            placeholder="How is this settlement governed?"
            label="Government"
          />

          <PreviewToggle
            id="settlement-description"
            value={formData.description}
            onChange={(value) => onFormChange('description', value)}
            placeholder="Describe what the settlement looks and feels like…"
            label="Description"
          />

          {/* Player description (map-campaign-weave, owner ruling 2026-12-10):
              the AUTHORED player-facing line — the map's POI popover shows it
              (falling back to Atmosphere when blank) and nothing else of this
              row ever reaches a player face. description/notes/threat are GM
              planning text: the /settlements/board lane whitelists them out
              server-side. Owner ruling: no bulk backfill from description —
              promotion to the player face is always an explicit GM act. */}
          <PreviewToggle
            id="settlement-player-description"
            value={formData.playerDescription}
            onChange={(value) => onFormChange('playerDescription', value)}
            placeholder="What players see when they discover this settlement on the map…"
            label="Player Description"
          />

          <PreviewToggle
            id="settlement-atmosphere"
            value={formData.atmosphere}
            onChange={(value) => onFormChange('atmosphere', value)}
            placeholder="What is the mood and ambiance?"
            label="Atmosphere"
          />

          {formData.threat && (
            <PreviewToggle
              id="settlement-threat"
              value={formData.threat}
              onChange={(value) => onFormChange('threat', value)}
              placeholder="Current dangers or tensions…"
              label="Threats"
            />
          )}

          <h4 className="settlements-section-title">Services</h4>
          <div className="settlements-services-section">
            {(formData.services || []).map((svc, i) => (
              <div key={i} className="settlements-service-row">
                <div className="settlements-service-fields-row">
                  <select
                    className="ct-select settlements-svc-type"
                    value={svc.type}
                    onChange={(e) => onServiceChange(i, 'type', e.target.value)}
                  >
                    {Object.entries(SERVICE_TYPE_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                    {/* Out-of-vocabulary type (a pre-ruling string row like
                      "innkeep" that no authored label covers): render the raw
                      value verbatim so the select never lies about what is
                      stored, and an untouched row re-saves it unchanged. */}
                    {svc.type && !SERVICE_TYPE_LABELS[svc.type] && (
                      <option value={svc.type}>{svc.type}</option>
                    )}
                  </select>
                  <input
                    type="text"
                    className="ct-input settlements-svc-name"
                    value={svc.name}
                    onChange={(e) => onServiceChange(i, 'name', e.target.value)}
                    placeholder="Business name"
                  />
                  <button
                    className="ct-btn ct-btn-sm ct-btn-danger"
                    onClick={() => onRemoveService(i)}
                    title="Remove service"
                  >
                    <i className="fa-solid fa-trash-can" />
                  </button>
                </div>
                <textarea
                  className="ct-textarea settlements-svc-desc"
                  value={svc.description}
                  onChange={(e) => onServiceChange(i, 'description', e.target.value)}
                  placeholder="Description…"
                  rows={2}
                />
              </div>
            ))}
            <button className="ct-btn ct-btn-sm" onClick={onAddService}>
              <i className="fa-solid fa-plus" /> Add Service
            </button>
          </div>

          <h4 className="settlements-section-title">Notable NPCs</h4>
          <div className="settlements-npcs-section">
            {(formData.notableNPCs || []).map((npc, i) => (
              <div key={i} className="settlements-npc-row">
                <div className="settlements-npc-fields-row">
                  <input
                    type="text"
                    className="ct-input settlements-npc-name"
                    value={npc.name}
                    onChange={(e) => onNPCChange(i, 'name', e.target.value)}
                    placeholder="NPC name"
                  />
                  <input
                    type="text"
                    className="ct-input settlements-npc-role"
                    value={npc.role}
                    onChange={(e) => onNPCChange(i, 'role', e.target.value)}
                    placeholder="Role (e.g., Innkeeper)"
                  />
                  <button
                    className="ct-btn ct-btn-sm ct-btn-danger"
                    onClick={() => onRemoveNPC(i)}
                    title="Remove NPC"
                  >
                    <i className="fa-solid fa-trash-can" />
                  </button>
                </div>
                <textarea
                  className="ct-textarea settlements-npc-desc"
                  value={npc.description}
                  onChange={(e) => onNPCChange(i, 'description', e.target.value)}
                  placeholder="Description…"
                  rows={2}
                />
              </div>
            ))}
            <button className="ct-btn ct-btn-sm" onClick={onAddNPC}>
              <i className="fa-solid fa-plus" /> Add NPC
            </button>
          </div>

          <h4 className="settlements-section-title">Rumors &amp; News</h4>
          <div className="settlements-rumors-section">
            {(formData.rumors || []).map((rumor, i) => (
              <div key={i} className="settlements-rumor-row">
                <PreviewToggle
                  id={`settlement-rumor-${i}`}
                  value={rumor}
                  onChange={(value) => onRumorChange(i, value)}
                  placeholder="A rumor or piece of news…"
                  rows={2}
                />
                <button
                  className="ct-btn ct-btn-sm ct-btn-danger"
                  onClick={() => onRemoveRumor(i)}
                  title="Remove rumor"
                >
                  <i className="fa-solid fa-trash-can" />
                </button>
              </div>
            ))}
            <button className="ct-btn ct-btn-sm" onClick={onAddRumor}>
              <i className="fa-solid fa-plus" /> Add Rumor
            </button>
          </div>

          <label htmlFor="settlement-tags" className="ct-label">Tags (comma separated)</label>
          <input
            id="settlement-tags"
            type="text"
            className="ct-input"
            value={formData.tags}
            onChange={(e) => onFormChange('tags', e.target.value)}
            placeholder="e.g., coastal, trade-hub, dwarven"
          />

          <PreviewToggle
            id="settlement-notes"
            value={formData.notes}
            onChange={(value) => onFormChange('notes', value)}
            placeholder="Additional GM notes…"
            label="Notes"
          />
        </div>

        <div className="ct-modal-footer no-print">
          <div className="ct-modal-actions">
            {editingSettlement && (
              <button
                className="ct-btn ct-btn-danger"
                onClick={onDelete}
                disabled={deleting}
              >
                <i className="fa-solid fa-trash-can" />{' '}
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            )}
            {editingSettlement && campaignName && (
              <AiRefineButton
                campaignName={campaignName}
                kind="settlement"
                entity={formData}
                onReplaced={setFormData}
              />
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

function getSizeStyle(size) {
  const colors = SIZE_COLORS[size] || SIZE_COLORS.village;
  return {
    backgroundColor: colors.bg,
    color: colors.color,
    borderColor: colors.border,
  };
}

function Settlements({
  campaignName,
  // The map deep-link lane (settlement-maps plan §4 item 5.3): the row chip
  // advertises ONLY when both handlers ride in (the App wires activate +
  // navigate and the pre-filled Create lane) — a bare mount (tests) keeps
  // the pre-Phase-4 face.
  onOpenSettlementMap,
  onCreateSettlementMap,
}) {
  // logError: false — settlementsService logs every failed leg once itself
  // with lane-honest copy ("Error loading settlements:" / "Error deleting
  // settlement:"; the per-row save leg's "Error saving settlement:" / 409 warn
  // rides the service directly), so the shared funnel stays silent here
  // (planner delete-lane console-convergence family, fixpass#75 follow-on,
  // 2026-12-14, mirrors the quests/notes lanes: a failed delete used to log
  // THREE lines — service + funnel + component duplicate — the service now
  // owns the one line). Census: Settlements.save-error-single-log.test.jsx.
  const { items: settlements, loading, loadItems, updateItems, deleteItem: deleteSettlementAction } =
    useEntityManagement(campaignName, { load: loadSettlements, save: saveSettlement, delete: deleteSettlement }, { responseKey: 'settlements', loadOnMount: false, logError: false });

  const {
    searchQuery, setSearchQuery, filteredItems,
    modalOpen, editingItem: editingSettlement, formData, setFormData,
    saving, setSaving,
    openNew, openEdit, closeModal,
  } = useCrudList(settlements, ['name', 'tags', 'description']);
  const [sizeFilter, setSizeFilter] = useState('');
  const [deleting, setDeleting] = useState(false);
  // Shared pendingDelete staging for the role="dialog" delete tier (row chip
  // AND the form footer button arm the same dialog; cancel is fully inert).
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  // True when the visible banner error is a 409 concurrent-edit conflict
  // (server body { conflict: true }) — gates the "Reload list" action button.
  const [errorIsConflict, setErrorIsConflict] = useState(false);
  // Skipped-while-editing SSE list broadcasts and rejected (409) saves prove
  // the on-screen list is stale; consumed in handleCloseModal so a reopen
  // re-seeds a fresh row instead of repeating the same 409. Mirrors NPCs.jsx
  // (9cee7bfa2) / Notes.jsx (broadcast wired server-side in routes/
  // settlements.js, improve settlements-sessions-no-list-sse).
  const missedListBroadcast = useRef(false);
  const descDataRef = useRef(null);
  // Draft snapshot powering the reload-discard guard — shared with the NPC
  // lane (useReloadGuard, improve 2026-10-28-T backlog).
  const { seedDraft, clearDraft, confirmDiscardDraft, discardDialog } = useReloadGuard({
    modalOpen,
    formData,
    confirmMessage: 'Reload the settlement list and discard your unsaved edits?',
  });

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

  useEffect(() => {
    fetch('/data/settlement-descriptions.json')
      .then(r => r.json())
      .then(d => { descDataRef.current = d; });
  }, []);

  // SSE handler — merge the settlements-list frame PAYLOAD into the mounted
  // list (another GM tab created/updated/renamed/deleted a settlement — the
  // Drafts panel's Approve promotes a draft row live). No whole-list re-fetch
  // (listFrameAdoption contract). Skipped while the edit modal is open so an
  // in-progress draft is never squashed mid-edit; the miss is applied on close
  // (see handleCloseModal). Mirrors Notes.jsx/NPCs.jsx.
  const handleSSEEvent = useCallback((event) => {
    if (!event || event.key !== `settlements-list-${campaignName}`) return;
    if (modalOpen) {
      missedListBroadcast.current = true;
      return;
    }
    updateItems(prev => applyListFrame(prev, event.data, { idOf: s => s.name }));
  }, [campaignName, modalOpen, updateItems]);

  const filteredSettlements = useMemo(() => {
    let result = filteredItems;
    if (sizeFilter) {
      result = result.filter(s => s.size === sizeFilter);
    }
    return result;
  }, [filteredItems, sizeFilter]);

  const getDefaultFormData = (overrides = {}) => ({
    name: '',
    size: 'village',
    description: '',
    playerDescription: '',
    atmosphere: '',
    government: '',
    population: '',
    services: [],
    notableNPCs: [],
    rumors: [],
    tags: '',
    notes: '',
    threat: '',
    ...overrides,
  });

  const handleNewSettlement = () => {
    showError(null);
    const seed = getDefaultFormData();
    seedDraft(seed);
    openNew(seed);
  };

  // Generate fills a NEW draft (openNew), so the toolbar button can only be
  // clicked while the editor is CLOSED — the ct-modal overlay intercepts every
  // pointer press on it otherwise (live-proved 2026-12-02, QA backlog run Q:
  // the old dirty-form replace toll + its confirm dialog could never fire
  // from the live UI and were retired with it).
  const handleGenerateSettlement = async () => {
    setGenerating(true);
    try {
      const generated = await generateSettlement(settlements);
      showError(null);
      const seed = getDefaultFormData(generated);
      seedDraft(seed);
      openNew(seed);
    } catch (error) {
      console.error('Failed to generate settlement:', error);
    } finally {
      setGenerating(false);
    }
  };

  const handleEditSettlement = (settlement) => {
    showError(null);
    openEdit(settlement);
    const seed = getDefaultFormData(settlement);
    seedDraft(seed);
    setFormData(seed);
  };

  // Close modal and reset
  const handleCloseModal = () => {
    showError(null);
    closeModal();
    clearDraft();
    // A save the server rejected means the rows are stale — refresh so the
    // next reopen seeds fresh (mirrors NPCs.jsx handleCloseModal).
    if (missedListBroadcast.current) {
      missedListBroadcast.current = false;
      loadItems();
    }
  };

  // One-click guided recovery for the 409 banner: force the sanctioned stale
  // close path (close the editor + consume the list refresh) so the reopen
  // immediately seeds the fresh row — no trial-and-error. That recovery
  // throws away the open draft, so with unsaved edits the loss is NAMED up
  // front and Cancel keeps the banner, editor, and draft fully inert
  // (mirrors NPCs.jsx via shared useReloadGuard).
  const handleReloadList = async () => {
    if (!await confirmDiscardDraft()) return;
    missedListBroadcast.current = true;
    handleCloseModal();
  };

  // ×/Cancel close path (improve 2026-10-29-V backlog): a dirty draft pays
  // the house NAMED confirm — wizard precedent `Discard changes to "X"?` —
  // naming the settlement the editor shows (typed name, else the row's
  // original); an unnamed new draft falls back to the wizard's generic
  // new-draft copy. A clean draft closes silently exactly as before. Kept
  // OUT of handleCloseModal so internal closes (save/delete/reload) never
  // double-confirm; dismiss is fully inert (banner, editor, draft).
  const handleRequestClose = async () => {
    const name = (formData?.name || '').trim() || editingSettlement?.name;
    if (!await confirmDiscardDraft(
      name ? `Discard changes to "${name}"?` : 'Discard this new settlement draft?'
    )) return;
    handleCloseModal();
  };

  // Handle form field changes. Name edits also clear a sticky duplicate-name
  // error surfaced by a server 400 (the derived guard below only re-evaluates
  // against the locally-loaded list); unrelated errors stay until Save/Close.
  //
  // A size change only REFILLS BLANK fields with procedural picks (backlog run
  // AV 2026-12-05): hand-written GM prose in population/description/atmosphere/
  // government/threat is kept byte-identical, so toggling town↔city never
  // silently overwrites lore. Fields the GM has cleared count as blank and are
  // re-filled (this keeps the new-draft and Generate paths, which open with
  // empty fields, landing full procedural content).
  const handleFormChange = (field, value) => {
    if (field === 'name' && error === DUPLICATE_NAME_ERROR) showError(null);
    if (field === 'size') {
      const descs = descDataRef.current;
      const sizeDescs = (descs && descs[value]) || {};
      const procedural = {
        population: pick(POPULATION_RANGES[value] || POPULATION_RANGES.village),
        description: pick(sizeDescs.descriptions || []),
        atmosphere: pick(sizeDescs.atmospheres || []),
        government: pick(sizeDescs.governments || []),
        threat: pick(sizeDescs.threats || []),
      };
      setFormData((prev) => {
        const next = { ...prev, size: value };
        for (const key of Object.keys(procedural)) {
          if (isBlankField(prev[key])) {
            next[key] = procedural[key];
          }
        }
        return next;
      });
    } else {
      setFormData((prev) => ({ ...prev, [field]: value }));
    }
  };

  const handleAddService = () => {
    setFormData((prev) => ({
      ...prev,
      services: [...(prev.services || []), { type: 'tavern', name: '', description: '' }],
    }));
  };

  const handleServiceChange = (index, field, value) => {
    setFormData((prev) => {
      const services = [...(prev.services || [])];
      services[index] = { ...services[index], [field]: value };
      return { ...prev, services };
    });
  };

  const handleRemoveService = (index) => {
    setFormData((prev) => ({
      ...prev,
      services: (prev.services || []).filter((_, i) => i !== index),
    }));
  };

  const handleAddNPC = () => {
    setFormData((prev) => ({
      ...prev,
      notableNPCs: [...(prev.notableNPCs || []), { name: '', role: '', description: '' }],
    }));
  };

  const handleNPCChange = (index, field, value) => {
    setFormData((prev) => {
      const npcs = [...(prev.notableNPCs || [])];
      npcs[index] = { ...npcs[index], [field]: value };
      return { ...prev, notableNPCs: npcs };
    });
  };

  const handleRemoveNPC = (index) => {
    setFormData((prev) => ({
      ...prev,
      notableNPCs: (prev.notableNPCs || []).filter((_, i) => i !== index),
    }));
  };

  const handleAddRumor = () => {
    setFormData((prev) => ({
      ...prev,
      rumors: [...(prev.rumors || []), ''],
    }));
  };

  const handleRumorChange = (index, value) => {
    setFormData((prev) => {
      const rumors = [...(prev.rumors || [])];
      rumors[index] = value;
      return { ...prev, rumors };
    });
  };

  const handleRemoveRumor = (index) => {
    setFormData((prev) => ({
      ...prev,
      rumors: (prev.rumors || []).filter((_, i) => i !== index),
    }));
  };

  // Escape exclusivity for the editor's dismiss lane (QA backlog 2026-12-02
  // run Q): any open role="dialog" tier above the editor — delete-confirm or
  // the discard toll itself — owns Escape.
  const stackedDialogOpen = Boolean(pendingDelete) || Boolean(discardDialog);

  // ── The map deep-link lane (settlement-maps plan §4 item 5.3) ───────────
  // The lookup resolves from the maps list ALONE — the list row carries
  // settlementId (the server stamp), so no per-row whole-doc GET. 1 hit:
  // activate + open; >1: the picker; 0: offer the pre-filled Create lane.
  const [mapPickerEntry, setMapPickerEntry] = useState(null);
  // Deep-link failure carried by the row it belongs to ({ name, message }) —
  // the click-site feedback lane (adjudication 2026-12-27 item 5): the editor
  // banner only mounts with the editor OPEN (modalOpen && formData), so a chip
  // clicked from the closed list had ZERO user-visible feedback (console only).
  // Cleared at the next chip click (mirrors the showError(null) lane-open
  // idiom); set on either deep-link catch below.
  const [mapLinkError, setMapLinkError] = useState(null);
  // Delete-leg failure carried by the row it belongs to ({ name, message }) —
  // the delete sibling of the item-5 click-site law (adjudication 2026-12-27,
  // #473 post-reboot follow-on): the row chip arms the delete with the editor
  // CLOSED and the confirm tier closes on confirm, so showError's editor
  // banner (gated on modalOpen && formData) rendered NOWHERE in this lane —
  // zero user-visible feedback. Cleared at the next delete arm (mirrors the
  // handleOpenMap chip-click idiom); set by the requestSettlementDelete
  // confirm catch ONLY on the closed-editor face — the open-editor face keeps
  // the modal banner.
  const [rowDeleteError, setRowDeleteError] = useState(null);

  // settlementName rides in so the failure attaches to the clicked ROW: the
  // 1-hit caller has the record in hand, the picker resolves through
  // entry.settlement — the explicit parameter keeps both callers honest.
  const openSettlementMap = async (mapRow, settlementName) => {
    try {
      await mapsService.activateMap(campaignName, mapRow.slug);
      setMapPickerEntry(null);
      onOpenSettlementMap(mapRow);
    } catch (err) {
      console.error('Error activating settlement map:', err);
      // Click-site feedback: close the picker FIRST — an open picker overlay
      // (z-index 1200) would hide the row alert behind it, re-creating the
      // zero-feedback defect; closing returns the user to the clicked row
      // where the alert now renders (retry = one more chip click).
      setMapPickerEntry(null);
      setMapLinkError({ name: settlementName, message: err.message || 'Failed to open the settlement map' });
    }
  };

  const handleOpenMap = async (settlement) => {
    setMapLinkError(null);
    try {
      const result = await mapsService.loadMaps(campaignName);
      const matches = (result.maps || []).filter(
        (m) => m.type === 'settlement' && m.settlementId === settlement.name);
      if (matches.length === 1) {
        await openSettlementMap(matches[0], settlement.name);
      } else if (matches.length > 1) {
        setMapPickerEntry({ settlement, matches });
      } else {
        // The 0-hit offer pre-fills the generator's size class from the record
        // (the Phase-6 pre-fill contract — the size class is a generator knob).
        onCreateSettlementMap(settlement.name, settlement.size);
      }
    } catch (err) {
      console.error('Error loading campaign maps:', err);
      setMapLinkError({ name: settlement.name, message: err.message || 'Failed to load campaign maps' });
    }
  };

  // Derived duplicate-name error: shown while typing, cleared as soon as the
  // name changes (mirrors Factions.jsx/Quests.jsx).
  const { visibleError, saveDisabled, showErrorReload } = getDuplicateState({
    modalOpen, formData, settlements, editingSettlement, saving, error, errorIsConflict,
  });

  // Save settlement (create or update); duplicate-name guard kept as the
  // click-time backstop under the live-typing gate above.
  const handleSave = async () => {
    if (!formData || !formData.name.trim()) return;
    if (hasDuplicateName(settlements, editingSettlement?.name, formData.name)) {
      showError(DUPLICATE_NAME_ERROR);
      return;
    }
    setSaving(true);
    try {
      await saveSettlement(campaignName, formData, editingSettlement?.name);
      await loadItems();
      showError(null);
      missedListBroadcast.current = false;
      handleCloseModal();
    } catch (err) {
      // Zero console lines here (improve 2026-12-05 run AV, mirrors the
      // quests/notes lanes e27e96aaa/7e7e872ac): settlementsService owns the
      // ONE log per failed save leg — console.error for genuine failures
      // ("Error saving settlement:"), console.warn for handled 409 conflicts
      // (improve 2026-10-27-J). This save leg calls the service directly (it
      // bypasses the saveItems funnel); the hook's logError:false (wired
      // above) silences the funnel for the DELETE leg, where settlementsService
      // owns the line. The banner below owns user feedback.
      // A rejected save means the server row moved on without us — the list
      // is stale; closing refreshes it (see handleCloseModal).
      missedListBroadcast.current = true;
      // Per-row save lane (bypasses the useEntityManagement saveItems
      // funnel): swap a raw transport string for the shared plain-English
      // copy; the original error stays console-side, at the service (AR/AV).
      showError(plainSaveError(err).message || 'Failed to save settlement', err.conflict === true);
    } finally {
      setSaving(false);
    }
  };

  // Delete settlement — armed from EITHER the row chip or the form footer
  // button (backlog 2026-11-16 XD). requestDelete stages the descriptor; the
  // shared DeleteConfirmModal is the only writer, so Cancel/Escape/backdrop
  // fire zero requests. Settlements are keyed by name. The editor closes on
  // success only (mirrors the old flow), and only when it was open on the
  // very settlement being deleted.
  const requestSettlementDelete = (settlement) => {
    if (!settlement) return;
    setRowDeleteError(null);
    requestDelete({
      label: settlement.name,
      confirm: () => {
        setDeleting(true);
        deleteSettlementAction(settlement.name)
          .then(() => {
            missedListBroadcast.current = false;
            if (editingSettlement?.name === settlement.name) handleCloseModal();
          })
          .catch((err) => {
            // Zero console lines here (one-line-per-failure canon, improve
            // 2026-12-05 run AV — delete leg converged 2026-12-14, planner
            // delete-lane console-convergence family, fixpass#75 follow-on):
            // settlementsService owns the ONE log per failed delete ('Error
            // deleting settlement:'), the funnel is silenced via logError:false,
            // and the banner owns user feedback (owner ruling 2026-12-14 —
            // silent-delete-banner family: this catch used to raise none).
            // plainDeleteError rides the funnel OUTSIDE the logError gate —
            // transport failures render the family's plain-English copy,
            // server errors verbatim. The failure face is unchanged (editor
            // state unchanged, row survives, Delete re-armed). Census:
            // Settlements.save-error-single-log.test.jsx.
            // Surface law (item-5 sibling, adjudication 2026-12-27): the modal
            // banner only mounts with the editor OPEN on this settlement — the
            // row-chip arm (editor closed, confirm tier closed on confirm) gets
            // the row-level alert at the click site instead of showError's
            // unreachable banner. The captured modalOpen/editingSettlement are
            // the arm-time values; the stacked confirm tier blocks every lane
            // that could move them before the confirm fires (same capture the
            // .then() leg already rides).
            const message = err.message || 'Failed to delete settlement';
            if (modalOpen && editingSettlement?.name === settlement.name) {
              showError(message);
            } else {
              setRowDeleteError({ name: settlement.name, message });
            }
          })
          .finally(() => setDeleting(false));
      },
    });
  };

  return (
    <div className="ct-container">
      <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-city" /> Settlements
        </h2>
        <button className="ct-new-btn" onClick={handleNewSettlement}>
          <i className="fa-solid fa-plus" /> New Settlement
        </button>
        <button className="ct-generate-btn" onClick={handleGenerateSettlement} disabled={generating}>
          <i className="fa-solid fa-wand-magic-sparkles" /> {generating ? 'Generating…' : 'Generate Settlement'}
        </button>
      </div>

      <div className="ct-search-row">
        <i className="fa-solid fa-magnifying-glass ct-search-icon" />
        <input
          type="text"
          className="ct-search-input"
          placeholder="Search settlements…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search settlements"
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

      {SIZE_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          className={`settlements-size-btn${sizeFilter === opt.value ? ' settlements-size-btn-active' : ''}`}
          style={sizeFilter === opt.value ? getSizeStyle(opt.value) : {}}
          onClick={() => setSizeFilter(sizeFilter === opt.value ? '' : opt.value)}
          title={`Filter: ${opt.label}`}
        >
          <i className={`fa-solid ${SIZE_ICONS[opt.value]}`} /> {opt.label}
        </button>
      ))}

      {loading && (
        <div className="ct-empty-state">
          <i className="fa-solid fa-spinner fa-spin" /> Loading settlements…
        </div>
      )}

      {!loading && filteredSettlements.length === 0 && (
        <div className="ct-empty-state">
          {searchQuery || sizeFilter ? (
            <>
              <i className="fa-solid fa-search" />
              No settlements found matching your filters.
            </>
          ) : (
            <>
              <i className="fa-solid fa-city" />
              No settlements yet. Click &ldquo;New Settlement&rdquo; to create one.
            </>
          )}
        </div>
      )}

      {!loading && filteredSettlements.length > 0 && (
        <ul className="ct-list">
          {filteredSettlements.map((settlement) => (
            <SettlementListItem
              key={settlement.name}
              settlement={settlement}
              onEdit={handleEditSettlement}
              onDelete={requestSettlementDelete}
              onOpenMap={onOpenSettlementMap && onCreateSettlementMap
                ? handleOpenMap
                : null}
              linkError={mapLinkError && mapLinkError.name === settlement.name
                ? mapLinkError.message
                : null}
              deleteError={rowDeleteError && rowDeleteError.name === settlement.name
                ? rowDeleteError.message
                : null}
            />
          ))}
        </ul>
      )}

      {modalOpen && formData && (
        <SettlementModal
          formData={formData}
          setFormData={setFormData}
          campaignName={campaignName}
          editingSettlement={editingSettlement}
          saving={saving}
          deleting={deleting}
          visibleError={visibleError}
          showErrorReload={showErrorReload}
          saveDisabled={saveDisabled}
          onClose={handleRequestClose}
          onReloadList={handleReloadList}
          onSave={handleSave}
          onDelete={() => requestSettlementDelete(editingSettlement)}
          onFormChange={handleFormChange}
          onAddService={handleAddService}
          onServiceChange={handleServiceChange}
          onRemoveService={handleRemoveService}
          onAddNPC={handleAddNPC}
          onNPCChange={handleNPCChange}
          onRemoveNPC={handleRemoveNPC}
          onAddRumor={handleAddRumor}
          onRumorChange={handleRumorChange}
          onRemoveRumor={handleRemoveRumor}
          stackedDialogOpen={stackedDialogOpen}
        />
      )}

      {/* Rendered after the editor so the dialog stacks over the ct-modal
          overlay (same z-index tier, later sibling wins). */}
      <DeleteSettlementModal pending={pendingDelete} onCancel={cancelDelete} onConfirm={confirmDelete} />

      {/* Dirty-draft toll (QA backlog 2026-11-24): SIBLING mount above the
          editor — its backdrop/Escape answer only the toll. */}
      {discardDialog}

      {/* The >1-hit settlement-map picker (sibling tier above the editor). */}
      <SettlementMapPickerModal
        entry={mapPickerEntry}
        onPick={(mapRow) => openSettlementMap(mapRow, mapPickerEntry.settlement.name)}
        onCancel={() => setMapPickerEntry(null)}
      />
    </div>
  );
}

export default Settlements;
