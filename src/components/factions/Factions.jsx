import { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useCrudList } from '../../hooks/useCrudList.js';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';
import { useCtModalDismiss } from '../../hooks/ui/useCtModalDismiss.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import { loadFactions, saveFactions, deleteFaction } from '../../services/campaign/factionsService.js';
import { applyListFrame } from '../../services/ui/listFrameAdoption.js';
import utils from '../../services/ui/utils.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useDeleteRequest from '../common/useDeleteRequest.js';
import InfluenceBadge from '../common/InfluenceBadge.jsx';
import { influenceTierClass } from '../../services/campaign/influenceTierDisplay.js';
import './Factions.css';
import DraftFlag from '../common/DraftFlag.jsx';
import AiRefineButton from '../common/AiRefineButton.jsx';

function FactionsEmptyState({ searchQuery }) {
  return (
    <div className="ct-empty-state">
      {searchQuery ? (
        <>
          <i className="fa-solid fa-search" />
          No factions found matching &ldquo;{searchQuery}&rdquo;
        </>
      ) : (
        <>
          <i className="fa-solid fa-handshake" />
          No factions yet. Click &ldquo;New Faction&rdquo; to create one.
        </>
      )}
    </div>
  );
}

// Named-delete confirm over the shared DeleteConfirmModal role="dialog" tier
// (backlog 2026-11-16 XD: retires the native `Delete Faction "X"?` window.confirm
// and mirrors the MapsManager row-delete chrome). Renders null while idle so
// the destructive copy can never linger behind the editor.
function DeleteFactionModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="factions-delete-title"
      title="Delete Faction"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently delete the faction &apos;<strong>{pending.label}</strong>&apos;
      from the campaign ledger. This <strong>cannot be undone</strong>.
    </DeleteConfirmModal>
  );
}

// Duplicate-name guard (mirrors NPCs.jsx / MapsManager.handleCreate)
const hasDuplicateName = (factions, editingId, name) => factions.some(f =>
  f.id !== editingId && (f.name || '').trim().toLowerCase() === name.trim().toLowerCase()
);

const DUPLICATE_NAME_ERROR = 'A faction with that name already exists';

function getDuplicateState({ modalOpen, formData, factions, editingFaction, saving, error, errorIsConflict }) {
  if (!formData) return { visibleError: error, saveDisabled: true, showErrorReload: false };
  const duplicateNameError = modalOpen && hasDuplicateName(factions, editingFaction?.id, formData.name)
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

// Truncate text for preview
function truncateText(text, maxLength) {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '…';
}

function Factions({ campaignName }) {
  // logError: false — factionsService logs every failed leg once itself with
  // lane-honest copy ("Error saving Factions:" / 409 warn / "Error loading
  // Factions:" / "Error deleting Faction:"), so the shared funnel stays silent
  // here (planner delete-lane console-convergence family, fixpass#75
  // follow-on, 2026-12-14, mirrors the quests/notes lanes: a failed delete
  // used to log THREE lines — service + funnel + component duplicate — the
  // service now owns the one line). Census:
  // Factions.delete-error-single-log.test.jsx.
  const { items: factions, loading, loadItems: loadFactionsList, updateItems, saveItems: saveFactionsList, deleteItem: deleteFactionAction } =
    useEntityManagement(campaignName, { load: loadFactions, save: saveFactions, delete: deleteFaction }, { responseKey: 'factions', loadOnMount: false, logError: false });

  const {
    searchQuery, setSearchQuery, filteredItems: filteredFactions,
    modalOpen, editingItem: editingFaction, formData, setFormData,
    saving, setSaving,
    openNew, openEdit, closeModal, updateFormField,
  } = useCrudList(factions, ['name']);
  const [deleting, setDeleting] = useState(false);
  // Shared pendingDelete staging for the role="dialog" delete tier (row chip
  // AND the form footer button arm the same dialog; cancel is fully inert).
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
  const [error, setError] = useState(null);
  // True when the visible banner error is a 409 concurrent-edit conflict
  // (server body { conflict: true }) — gates the "Reload list" action button.
  const [errorIsConflict, setErrorIsConflict] = useState(false);
  // Delete-leg failure carried by the row it belongs to ({ id, message }) —
  // the delete sibling of the item-5 click-site law (adjudication 2026-12-27,
  // #473 post-reboot follow-on; proven shape: Settlements.jsx rowDeleteError):
  // the row chip arms the delete with the editor CLOSED and the confirm tier
  // closes on confirm, so showError's editor banner (gated on modalOpen &&
  // formData) rendered NOWHERE in this lane — zero user-visible feedback.
  // Cleared at the next delete arm (mirrors the showError(null) lane-open
  // idiom); set by the requestFactionDelete confirm catch ONLY on the
  // closed-editor face — the open-editor face keeps the modal banner.
  // Faction rows are keyed by id (the delete leg rides faction.id), so the
  // row-scoped key is the id, not the name.
  const [rowDeleteError, setRowDeleteError] = useState(null);
  // Skipped-while-editing SSE list broadcasts and rejected (409) saves prove
  // the on-screen list is stale; consumed in handleCloseModal so a reopen
  // re-seeds a fresh row instead of repeating the same 409. Mirrors NPCs.jsx.
  const missedListBroadcast = useRef(false);
  // Draft snapshot powering the reload-discard guard — shared with the NPC
  // lane (useReloadGuard, improve 2026-10-28-T backlog).
  const { seedDraft, clearDraft, confirmDiscardDraft, discardDialog } = useReloadGuard({
    modalOpen,
    formData,
    confirmMessage: 'Reload the faction list and discard your unsaved edits?',
  });

  // Single choke point for the banner: every message carries whether it was a
  // conflict, so the "Reload list" action can never outlive its error copy.
  const showError = (message, conflict = false) => {
    setError(message);
    setErrorIsConflict(conflict);
  };

  // Load factions on mount
  useEffect(() => {
    if (campaignName) {
      loadFactionsList();
    }
  }, [campaignName, loadFactionsList]);

  // SSE handler — merge the factions-list frame PAYLOAD into the mounted list
  // instead of re-fetching (listFrameAdoption contract). Skipped while the
  // edit modal is open so an in-progress draft is never squashed mid-edit; the
  // miss is applied on close (see handleCloseModal). Mirrors NPCs.jsx.
  const handleSSEEvent = useCallback((event) => {
    if (!event || event.key !== `factions-list-${campaignName}`) return;
    if (modalOpen) {
      missedListBroadcast.current = true;
      return;
    }
    updateItems(prev => applyListFrame(prev, event.data, { idOf: f => f.id }));
  }, [campaignName, modalOpen, updateItems]);

  // Open modal for new faction
  const handleNewFaction = () => {
    showError(null);
    const seed = {
      id: utils.safeUuid(),
      name: '',
      description: '',
      goals: '',
      influence: 1,
      notes: '',
    };
    seedDraft(seed);
    openNew(seed);
  };

  // Open modal for editing a faction
  const handleEditFaction = (faction) => {
    showError(null);
    openEdit(faction);
    seedDraft(faction);
  };

  // Close modal and reset
  const handleCloseModal = () => {
    showError(null);
    closeModal();
    clearDraft();
    // A broadcast skipped while editing, or a rejected save, means the rows
    // are stale — refresh so the next reopen seeds fresh (mirrors NPCs.jsx).
    if (missedListBroadcast.current) {
      missedListBroadcast.current = false;
      loadFactionsList();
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
  // naming the faction the editor shows (typed name, else the row's
  // original); an unnamed new draft falls back to the wizard's generic
  // new-draft copy. A clean draft closes silently exactly as before. Kept
  // OUT of handleCloseModal so internal closes (save/delete/reload) never
  // double-confirm; dismiss is fully inert (banner, editor, draft).
  const handleRequestClose = async () => {
    const name = (formData?.name || '').trim() || editingFaction?.name;
    if (!await confirmDiscardDraft(
      name ? `Discard changes to "${name}"?` : 'Discard this new faction draft?'
    )) return;
    handleCloseModal();
  };

  // Escape + pure-backdrop close (2026-12-05 planner-dismiss backlog): PURE
  // ALIAS of the × lane via the shared planner dismiss hook. This modal
  // renders INLINE in the persistent Factions host, so `modalOpen` gates the
  // window Escape-rescue while the panel is unmounted, and the delete-
  // confirm/discard toll silence the lanes while stacked above the editor.
  const dismiss = useCtModalDismiss(handleRequestClose, {
    panelSelector: '.factions-modal',
    modalOpen,
    stackedDialogs: [pendingDelete, discardDialog],
  });

  // Handle form field changes. Name edits also clear a sticky duplicate-name
  // error surfaced by a server 400 (the derived guard above only re-evaluates
  // against the locally-loaded list); unrelated errors stay until Save/Close.
  const handleFormChange = (field, value) => {
    updateFormField(field, value);
    if (field === 'name' && error === DUPLICATE_NAME_ERROR) showError(null);
  };

  // Derived duplicate-name error: shown while typing, cleared as soon as the name changes
  const { visibleError, saveDisabled, showErrorReload } = getDuplicateState({
    modalOpen, formData, factions, editingFaction, saving, error, errorIsConflict,
  });

  // Save faction (create or update); duplicate-name guard mirrors NPCs.jsx
  const handleSave = async () => {
    if (!formData || !formData.name.trim()) return;
    if (hasDuplicateName(factions, editingFaction?.id, formData.name)) {
      showError(DUPLICATE_NAME_ERROR);
      return;
    }

    setSaving(true);
    try {
      const updated = { ...formData };
      const updatedFactions = editingFaction
        ? factions.map((f) => (f.id === editingFaction.id ? updated : f))
        : [...factions, updated];

      await saveFactionsList(updatedFactions);
      showError(null);
      missedListBroadcast.current = false;
      flushSync(handleCloseModal);
    } catch (err) {
      // Zero console lines here (one-line-per-failure canon, improve
      // 2026-12-05 — save leg converged 2026-12-14, planner delete-lane
      // console-convergence family, fixpass#95 follow-on): factionsService
      // owns the ONE log per failed save ('Error saving Factions:' / 409
      // warn), the funnel is silenced via logError:false, and the banner
      // below owns user feedback — the funnel's plainSaveError swap rides
      // OUTSIDE the logError gate, so the banner copy is untouched. Census:
      // Factions.save-error-single-log.test.jsx.
      missedListBroadcast.current = true;
      showError(err.message || 'Failed to save factions', err.conflict === true);
    } finally {
      setSaving(false);
    }
  };

  // Delete faction — armed from EITHER the row chip or the form footer button
  // (backlog 2026-11-16 XD). requestDelete stages the descriptor; the shared
  // DeleteConfirmModal is the only writer, so Cancel/Escape/backdrop fire zero
  // requests. The editor closes on success only (mirrors the old flow), and
  // only when it was open on the very faction being deleted.
  const requestFactionDelete = (faction) => {
    if (!faction) return;
    setRowDeleteError(null);
    requestDelete({
      label: faction.name,
      confirm: () => {
        setDeleting(true);
        deleteFactionAction(faction.id)
          .then(() => {
            missedListBroadcast.current = false;
            if (editingFaction?.id === faction.id) handleCloseModal();
          })
          .catch((err) => {
            // Zero console lines here (one-line-per-failure canon, improve
            // 2026-12-05 — delete leg converged 2026-12-14, planner delete-
            // lane console-convergence family, fixpass#75 follow-on):
            // factionsService owns the ONE log per failed delete ('Error
            // deleting Faction:'), the funnel is silenced via logError:false,
            // and the banner owns user feedback (owner ruling 2026-12-14 —
            // silent-delete-banner family: this catch used to raise none).
            // plainDeleteError rides the funnel OUTSIDE the logError gate —
            // transport failures render the family's plain-English copy,
            // server errors verbatim. The failure face is unchanged (editor
            // stays open, row survives, Delete re-armed). Census:
            // Factions.delete-error-single-log.test.jsx.
            // Surface law (item-5 sibling, adjudication 2026-12-27; proven
            // shape: Settlements.jsx): the modal banner only mounts with the
            // editor OPEN on this faction — the row-chip arm (editor closed,
            // confirm tier closed on confirm) gets the row-level alert at the
            // click site instead of showError's unreachable banner. The
            // captured modalOpen/editingFaction are the arm-time values; the
            // stacked confirm tier blocks every lane that could move them
            // before the confirm fires (same capture the .then() leg rides).
            const message = err.message || 'Failed to delete faction';
            if (modalOpen && editingFaction?.id === faction.id) {
              showError(message);
            } else {
              setRowDeleteError({ id: faction.id, message });
            }
          })
          .finally(() => setDeleting(false));
      },
    });
  };

  return (
    <div className="ct-container">
      <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

      {/* Header */}
      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-handshake" /> Factions
        </h2>
        <button className="ct-new-btn" onClick={handleNewFaction}>
          <i className="fa-solid fa-plus" /> New Faction
        </button>
      </div>

      {/* Search bar */}
      <div className="ct-search-row">
        <i className="fa-solid fa-magnifying-glass ct-search-icon" />
        <input
          type="text"
          className="ct-search-input"
          placeholder="Search factions…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search factions"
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

      {/* Loading state */}
      {loading && (
        <div className="ct-empty-state">
          <i className="fa-solid fa-spinner fa-spin" /> Loading factions…
        </div>
      )}

      {/* Factions list */}
      {!loading && filteredFactions.length === 0 && (
        <FactionsEmptyState searchQuery={searchQuery} />
      )}

      {!loading && filteredFactions.length > 0 && (
        <ul className="ct-list">
          {filteredFactions.map((faction) => (
            <li
              key={faction.id}
              className="ct-list-item"
              onClick={() => handleEditFaction(faction)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handleEditFaction(faction);
                }
              }}
              aria-label={`Edit faction: ${faction.name}`}
            >
              <div className="ct-list-item-header">
                <span className="ct-list-name">{faction.name}</span>
                <DraftFlag row={faction} />
                <div className="ct-list-meta">
                  {faction.influence != null && (
                    <InfluenceBadge influence={faction.influence} />
                  )}
                  {/* Row-level delete affordance (mirrors the MapsManager
                      "Delete" chip): stopPropagation keeps the click from
                      bubbling to the row's open-editor handler. */}
                  <button
                    className="ct-btn ct-btn-sm ct-btn-danger factions-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      requestFactionDelete(faction);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-label={`Delete "${faction.name}"`}
                  >
                    <i className="fa-solid fa-trash-can" />
                  </button>
                </div>
              </div>
              <div className="ct-list-details">
                {faction.description && (
                  <span className="factions-list-preview">
                    {truncateText(faction.description, 60)}
                  </span>
                )}
              </div>
              {/* Delete-leg failure at the click site (adjudication 2026-12-27
                  item-5 sibling — delete leg; proven shape: Settlements.jsx
                  RowErrorAlerts delete lane): the row chip arms the delete with
                  the editor CLOSED and the confirm tier closes on confirm, so
                  the editor-scoped banner (.factions-form-error) never mounts
                  in this lane — the alert renders INSIDE the row it belongs to.
                  Factions carries a single failure lane (no deep-link lane), so
                  the alert rides the row inline instead of a RowErrorAlerts
                  component. */}
              {rowDeleteError && rowDeleteError.id === faction.id && (
                <div className="factions-row-error" role="alert">{rowDeleteError.message}</div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Create/Edit Modal */}
      {modalOpen && formData && (
        <div
          className="ct-modal-overlay"
          onKeyDown={dismiss.handleKeyDown}
          onMouseDown={dismiss.handleOverlayMouseDown}
          onClick={dismiss.handleOverlayClick}
        >
          <div className="ct-modal factions-modal">
            <div className="ct-modal-header no-print">
              <h3>{editingFaction ? 'Edit Faction' : 'New Faction'}</h3>
              <button
                className="ct-modal-close"
                onClick={handleRequestClose}
                aria-label="Close"
              >
                &times;
              </button>
            </div>

            <div className="ct-modal-body">
              {visibleError && (
                <div className="factions-form-error">
                  {visibleError}
                  {showErrorReload && (
                    <button
                      className="ct-btn factions-error-reload-btn"
                      onClick={handleReloadList}
                    >
                      <i className="fa-solid fa-rotate" /> Reload list
                    </button>
                  )}
                </div>
              )}
              {/* Name (required) */}
              <label htmlFor="faction-name" className="ct-label">
                Faction Name <span className="ct-required">*</span>
              </label>
              <input
                id="faction-name"
                type="text"
                className="ct-input"
                value={formData.name}
                onChange={(e) => handleFormChange('name', e.target.value)}
                placeholder="Faction name"
                autoFocus
              />

              {/* Description */}
              <PreviewToggle
                id="faction-description"
                value={formData.description}
                onChange={(value) => handleFormChange('description', value)}
                placeholder="What is this faction about?"
                label="Description"
              />

              {/* Goals */}
              <PreviewToggle
                id="faction-goals"
                value={formData.goals}
                onChange={(value) => handleFormChange('goals', value)}
                placeholder="What does this faction want to achieve?"
                label="Goals"
              />

              {/* Influence Level */}
              <label htmlFor="faction-influence" className="ct-label">
                Influence Level
              </label>
              <div className="factions-influence-row">
                <input
                  id="faction-influence"
                  type="range"
                  min="1"
                  max="10"
                  value={formData.influence}
                  onChange={(e) => handleFormChange('influence', parseInt(e.target.value))}
                />
                <span
                  className={`factions-influence-value ${influenceTierClass(formData.influence)}`}
                >
                  {formData.influence}
                </span>
              </div>

              {/* Notes */}
              <PreviewToggle
                id="faction-notes"
                value={formData.notes}
                onChange={(value) => handleFormChange('notes', value)}
                placeholder="Additional notes…"
                label="Notes"
              />
            </div>

            <div className="ct-modal-footer no-print">
              <div className="ct-modal-actions">
                {editingFaction && (
                  <>
                    <button
                      className="ct-btn ct-btn-danger"
                      onClick={() => requestFactionDelete(editingFaction)}
                      disabled={deleting}
                    >
                      <i className="fa-solid fa-trash-can" />{' '}
                      {deleting ? 'Deleting…' : 'Delete'}
                    </button>
                    <AiRefineButton
                      campaignName={campaignName}
                      kind="faction"
                      entity={formData}
                      onReplaced={setFormData}
                    />
                  </>
                )}
              </div>
              <div className="ct-modal-buttons">
                <button
                  className="ct-btn"
                  onClick={handleRequestClose}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  className="ct-btn ct-btn-primary"
                  onClick={handleSave}
                  disabled={saveDisabled}
                >
                  <i className="fa-solid fa-floppy-disk" />{' '}
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rendered after the editor so the dialog stacks over the ct-modal
          overlay (same z-index tier, later sibling wins). */}
      <DeleteFactionModal pending={pendingDelete} onCancel={cancelDelete} onConfirm={confirmDelete} />

      {/* Dirty-draft toll (QA backlog 2026-11-24): SIBLING mount above the
          editor — its backdrop/Escape answer only the toll. */}
      {discardDialog}
    </div>
  );
}

export default Factions;
