import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useCrudList } from '../../hooks/useCrudList.js';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';
import { useCtModalDismiss } from '../../hooks/ui/useCtModalDismiss.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import { loadNotes, saveNotes, deleteNote } from '../../services/campaign/notesService.js';
import { applyListFrame } from '../../services/ui/listFrameAdoption.js';
import utils from '../../services/ui/utils.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import MarkdownPreview from '../common/MarkdownPreview.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useDeleteRequest from '../common/useDeleteRequest.js';
import './Notes.css';

// Format date for display
function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString();
}

// Truncate description for preview
function truncateDescription(text, maxLength) {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '…';
}

// Strip markdown syntax to plain text (notes render markdown in row previews,
// so a raw description makes a noisy confirm/dialog label).
function stripMarkdownSymbols(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Search fields for the "Search notes" filter (useCrudList) — shared with the
// post-save visibility check in handleSave so the two can never drift.
// partyLocation joins description (improve 2026-11-12 OP backlog): rows are
// TITLED by partyLocation (aria-label + delete confirm), so a filter that
// can't find the title it displays feels like a lost write.
const NOTE_SEARCH_FIELDS = ['description', 'partyLocation'];

// Display title for a note (row aria-label + delete confirm share this one
// derivation): notes have no name field, so use the party location, falling
// back to a plain-text shortened title derived from the description.
function noteDisplayName(note) {
  const location = (note.partyLocation || '').trim();
  if (location) return location;
  return truncateDescription(stripMarkdownSymbols(note.description || ''), 40);
}

// Named-delete confirm over the shared DeleteConfirmModal role="dialog" tier
// (QA backlog 2026-11-24: retires the native `Delete Note "X"?` window.confirm
// and mirrors the Settlements/EB-pool row-delete chrome). The label is the
// SAME noteDisplayName derivation the row aria-label uses (the shared-title
// law pinned by Notes.test.jsx). Renders null while idle so the destructive
// copy never lingers behind the editor.
function DeleteNoteModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="notes-delete-title"
      title="Delete Note"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently delete the note &apos;<strong>{pending.label}</strong>&apos;
      from the campaign notes. This <strong>cannot be undone</strong>.
    </DeleteConfirmModal>
  );
}

function NoteListItem({ note, onEdit }) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      onEdit(note);
    }
  };

  return (
    <li
      className="ct-list-item"
      onClick={() => onEdit(note)}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Edit note: ${noteDisplayName(note)}`}
    >
      <div className="ct-list-item-header">
        <span className="notes-list-location">
          <i className="fa-solid fa-location-dot" />{' '}
          {note.partyLocation}
        </span>
        <div className="notes-list-meta">
          <span className="notes-list-date">
            <i className="fa-solid fa-clock" /> {formatDate(note.dateModified)}
          </span>
          {note.isPrivate && (
            <span className="notes-list-private" title="Private note">
              <i className="fa-solid fa-lock" />
            </span>
          )}
        </div>
      </div>
      <div className="notes-list-description">
        <MarkdownPreview text={truncateDescription(note.description, 150)} />
      </div>
    </li>
  );
}

function NoteModal({
  formData, editingNote, partyLevel, isLocalhost, saving, deleting, error,
  errorConflict, onClose, onFieldChange, onReloadList, onSave, onDelete,
  stackedDialogs,
}) {
  // Escape + pure-backdrop close (2026-12-05 planner-dismiss backlog): PURE
  // ALIAS of the × lane via the shared planner dismiss hook. onClose is the
  // host's handleRequestClose, so a clean draft closes silently and a dirty
  // draft pays the SAME named discard toll ×/Cancel pay; the stacked tiers
  // (delete-confirm, discard toll) silence the editor lanes while open.
  // Hook runs before the null-guard so it stays unconditional.
  const dismiss = useCtModalDismiss(onClose, {
    panelSelector: '.notes-modal',
    stackedDialogs,
  });
  if (!formData) return null;

  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal notes-modal">
        <div className="ct-modal-header no-print">
          <h3>{editingNote ? 'Edit Note' : 'New Note'}</h3>
          <button
            className="ct-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="ct-modal-body">
          {/* Inline error message (e.g. server 409 "changed elsewhere") —
              mirrors .npcs-form-error / .factions-form-error usage. Conflicts
              get the one-click "Reload list" recovery (see Notes.jsx). */}
          {error && (
            <div className="notes-form-error">
              {error}
              {errorConflict && onReloadList && (
                <button
                  className="ct-btn notes-error-reload-btn"
                  onClick={onReloadList}
                >
                  <i className="fa-solid fa-rotate" /> Reload list
                </button>
              )}
            </div>
          )}

          {/* Description (largest input). autofocus: the Notes editor has no
              name input like the sibling planner lanes — without a field that
              takes focus on open, Escape aimed at the toolbar button behind
              the overlay reaches neither useModalDismiss lane (the 2026-12-05
              planner-dismiss live leg caught this). */}
          <PreviewToggle
            id="note-description"
            value={formData.description}
            onChange={(value) => onFieldChange('description', value)}
            placeholder="Write your note here…"
            label="Description"
            minHeight="200px"
            autoFocus
          />

          {/* Party Location */}
          <label htmlFor="note-location" className="ct-label">
            Party Location
          </label>
          <input
            id="note-location"
            type="text"
            className="ct-input"
            value={formData.partyLocation}
            onChange={(e) => onFieldChange('partyLocation', e.target.value)}
            placeholder="e.g., Skull Creek Cave"
          />

          {/* Party Level (auto-calculated, read-only) */}
          <div className="notes-field-group">
            <label className="ct-label">Party Level</label>
            <span className="notes-readonly">{partyLevel}</span>
          </div>

          {/* Date Created (auto-set, read-only) */}
          <div className="notes-field-group">
            <label className="ct-label">Date Created</label>
            <span className="notes-readonly">{formatDate(formData.dateCreated)}</span>
          </div>

          {/* Date Modified (auto-set, read-only) */}
          <div className="notes-field-group">
            <label className="ct-label">Date Modified</label>
            <span className="notes-readonly">{formatDate(formData.dateModified)}</span>
          </div>

          {/* Is Private (localhost only) */}
          {isLocalhost && (
            <div className="notes-checkbox-row">
              <input
                id="note-private"
                type="checkbox"
                className="notes-checkbox"
                checked={formData.isPrivate}
                onChange={(e) => onFieldChange('isPrivate', e.target.checked)}
              />
              <label htmlFor="note-private" className="notes-checkbox-label">
                <i className="fa-solid fa-lock" /> Private Note
              </label>
            </div>
          )}
        </div>

        <div className="ct-modal-footer no-print">
          <div className="ct-modal-actions">
            {editingNote && (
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
              className="ct-btn ct-btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={onSave}
              // Validation-by-disable, harmonized with the Sessions planner
              // (SessionPlannerModal Save gate, improve 2026-11-12 NN backlog):
              // an empty Party Location keeps Save inert so a saved row can
              // never silently relabel itself "No location". The existing
              // description gate stays; the list face renders partyLocation
              // bare — no "No location" fallback label exists anywhere for
              // older rows (server stays permissive — only the client save
              // path is gated).
              disabled={
                saving ||
                !formData.description.trim() ||
                !(formData.partyLocation || '').trim()
              }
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

function Notes({ campaignName, characters, isLocalhost }) {
  // logError: false — notesService logs every failed leg once itself with
  // lane-honest copy ("Error saving notes:" / 409 warn / "Error loading
  // notes:" / "Error deleting note:"), so the shared funnel stays silent
  // here (improve 2026-12-05, mirrors the quests lane e27e96aaa: a failed
  // save used to log three lines, the funnel one with near-duplicate copy).
  const { items: notes, loading, loadItems: loadNotesList, updateItems, saveItems: saveNotesList, deleteItem: deleteNoteAction } =
    useEntityManagement(campaignName, { load: loadNotes, save: saveNotes, delete: deleteNote }, { responseKey: 'notes', loadOnMount: false, logError: false });

  const {
    searchQuery, setSearchQuery, filteredItems: filteredNotes,
    modalOpen, editingItem: editingNote, formData,
    saving, setSaving,
    openNew, openEdit, closeModal, updateFormField,
  } = useCrudList(notes, NOTE_SEARCH_FIELDS);
  const [deleting, setDeleting] = useState(false);
  // Shared pendingDelete staging for the role="dialog" delete tier (QA backlog
  // 2026-11-24, mirrors Settlements.jsx): the DeleteConfirmModal's confirm is
  // the ONLY writer, so Cancel/Escape/backdrop fire zero requests.
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
  // Server-surfaced save/delete errors (e.g. 409 concurrent-edit conflict) —
  // mirrors the error state in NPCs.jsx / Factions.jsx.
  const [error, setError] = useState(null);
  // True when the visible banner error is a 409 concurrent-edit conflict
  // (server body { conflict: true }) — gates the "Reload list" action button.
  const [errorIsConflict, setErrorIsConflict] = useState(false);
  // Skipped-while-editing SSE list broadcasts and rejected (409) saves prove
  // the on-screen list is stale; consumed in handleCloseModal so a reopen
  // re-seeds a fresh row instead of repeating the same 409. Mirrors NPCs.jsx.
  const missedListBroadcast = useRef(false);
  // Draft snapshot powering the reload-discard guard — shared with the NPC
  // lane (useReloadGuard, improve 2026-10-28-T backlog).
  const { seedDraft, clearDraft, confirmDiscardDraft, discardDialog } = useReloadGuard({
    modalOpen,
    formData,
    confirmMessage: 'Reload the note list and discard your unsaved edits?',
  });

  // Single choke point for the banner: every message carries whether it was a
  // conflict, so the "Reload list" action can never outlive its error copy.
  const showError = (message, conflict = false) => {
    setError(message);
    setErrorIsConflict(conflict);
  };

  // Load notes on mount
  useEffect(() => {
    if (campaignName) {
      loadNotesList();
    }
  }, [campaignName, loadNotesList]);

  // SSE handler — merge the notes-list frame PAYLOAD into the mounted list
  // instead of re-fetching (listFrameAdoption contract). Skipped while the
  // edit modal is open so an in-progress draft is never squashed mid-edit; the
  // miss is applied on close (see handleCloseModal). Mirrors NPCs.jsx.
  const handleSSEEvent = useCallback((event) => {
    if (!event || event.key !== `notes-list-${campaignName}`) return;
    if (modalOpen) {
      missedListBroadcast.current = true;
      return;
    }
    updateItems(prev => applyListFrame(prev, event.data, { idOf: n => n.id }));
  }, [campaignName, modalOpen, updateItems]);

  // Auto-calculated party level
  const partyLevel = useMemo(() => {
    if (!characters || characters.length === 0) return 1;
    const total = characters.reduce((sum, c) => sum + (c.level || 1), 0);
    return Math.round(total / characters.length);
  }, [characters]);

  // Open modal for new note
  const handleNewNote = () => {
    showError(null);
    const seed = {
      id: utils.safeUuid(),
      description: '',
      isPrivate: false,
      dateCreated: new Date().toISOString(),
      dateModified: new Date().toISOString(),
      partyLevel,
      partyLocation: '',
    };
    seedDraft(seed);
    openNew(seed);
  };

  // Open modal for editing a note
  const handleEditNote = (note) => {
    showError(null);
    openEdit(note);
    seedDraft(note);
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
      loadNotesList();
    }
  };

  // ×/Cancel close path (improve 2026-10-29-V backlog): a dirty draft pays
  // the house NAMED confirm — wizard precedent `Discard changes to "X"?` —
  // naming the note the same way rows/delete-confirm do (noteDisplayName:
  // party location, else a plain-text excerpt of the description); a brand-
  // new draft with neither falls back to the wizard's generic new-draft copy.
  // A clean draft closes silently exactly as before. Kept OUT of
  // handleCloseModal so internal closes (save/delete/reload) never double-
  // confirm; dismiss is fully inert (banner, editor, draft, zero network).
  const handleRequestClose = async () => {
    const name = noteDisplayName(formData || {}) ||
      (editingNote ? noteDisplayName(editingNote) : '');
    if (!await confirmDiscardDraft(
      name ? `Discard changes to "${name}"?` : 'Discard this new note draft?'
    )) return;
    handleCloseModal();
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

  // Handle form field changes
  const handleFormChange = updateFormField;

  // Save note (create or update)
  const handleSave = async () => {
    // Handler guard mirrors the Save button's disabled gate (Sessions'
    // empty-Name law): a whitespace-only location never reaches the server.
    if (
      !formData ||
      !formData.description.trim() ||
      !(formData.partyLocation || '').trim()
    ) return;

    setSaving(true);
    try {
      const updated = {
        ...formData,
        dateModified: new Date().toISOString(),
      };
      const updatedNotes = editingNote
        ? notes.map((n) => (n.id === editingNote.id ? updated : n))
        : [...notes, updated];

      await saveNotesList(updatedNotes);
      showError(null);
      // Post-save visibility guarantee (improve 2026-11-12 NN backlog): a row
      // saved while the "Search notes" filter is armed can land OUTSIDE the
      // filter and look like a lost write. When the saved row no longer
      // matches the active query, drop the filter so the row is immediately
      // visible with no extra interaction; a still-matching save leaves the
      // user's filter untouched.
      const activeQuery = searchQuery.trim().toLowerCase();
      if (
        activeQuery &&
        !NOTE_SEARCH_FIELDS.some((field) =>
          String(updated[field] || '').toLowerCase().includes(activeQuery)
        )
      ) {
        setSearchQuery('');
      }
      missedListBroadcast.current = false;
      handleCloseModal();
    } catch (error) {
      // Zero console lines here (improve 2026-12-05, mirrors the quests lane
      // e27e96aaa): notesService owns the ONE log per failed save —
      // console.error for genuine failures, console.warn for handled 409
      // conflicts (improve 2026-10-27-J) — and the funnel is silenced via
      // logError:false. The banner below owns user feedback.
      // Server-side conflicts (409 "changed elsewhere") and failures surface
      // verbatim in the modal so a stale tab never silently loses its edit.
      missedListBroadcast.current = true;
      showError(error.message || 'Failed to save note', error.conflict === true);
    } finally {
      setSaving(false);
    }
  };

  // Delete note — the footer button arms the shared DeleteConfirmModal tier
  // (role="dialog", focus lands Cancel, Escape/backdrop zero-write); the
  // staged descriptor's confirm is the only writer (Settlements precedent).
  const handleDelete = () => {
    if (!editingNote) return;
    requestDelete({
      label: noteDisplayName(editingNote),
      confirm: async () => {
        setDeleting(true);
        try {
          await deleteNoteAction(editingNote.id);
          missedListBroadcast.current = false;
          showError(null);
          handleCloseModal();
        } catch (error) {
          // Zero console lines here (one-line-per-failure canon, improve
          // 2026-12-05 — delete leg converged 2026-12-14, planner delete-lane
          // console-convergence family, fixpass#75 follow-on): notesService
          // owns the ONE log per failed delete ('Error deleting note:'), the
          // funnel was already silenced via logError:false, and the banner
          // below owns user feedback. Census:
          // Notes.save-error-single-log.test.jsx.
          showError(error.message || 'Failed to delete note');
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  const hasNotes = filteredNotes.length > 0;

  return (
    <div className="ct-container notes-container">
      <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

      {/* Header */}
      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-book-open" /> Notes
        </h2>
        <button className="ct-new-btn" onClick={handleNewNote}>
          <i className="fa-solid fa-plus" /> New Note
        </button>
      </div>

      {/* Search bar */}
      <div className="ct-search-row">
        <i className="fa-solid fa-magnifying-glass ct-search-icon" />
        <input
          type="text"
          className="ct-search-input"
          placeholder="Search notes…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search notes"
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

      {loading ? (
        /* Loading state */
        <div className="ct-empty-state">
          <i className="fa-solid fa-spinner fa-spin" /> Loading notes…
        </div>
      ) : hasNotes ? (
        /* Notes list */
        <ul className="ct-list">
          {filteredNotes.map((note) => (
            <NoteListItem key={note.id} note={note} onEdit={handleEditNote} />
          ))}
        </ul>
      ) : (
        /* Empty state */
        <div className="ct-empty-state">
          {searchQuery ? (
            <>
              <i className="fa-solid fa-search" />
              No notes found matching &ldquo;{searchQuery}&rdquo;
            </>
          ) : (
            <>
              <i className="fa-solid fa-book-open" />
              No notes yet. Click &ldquo;New Note&rdquo; to create one.
            </>
          )}
        </div>
      )}

      {/* Create/Edit Modal */}
      {modalOpen && (
        <NoteModal
          formData={formData}
          editingNote={editingNote}
          partyLevel={partyLevel}
          isLocalhost={isLocalhost}
          saving={saving}
          deleting={deleting}
          error={error}
          errorConflict={errorIsConflict}
          onClose={handleRequestClose}
          onFieldChange={handleFormChange}
          onReloadList={handleReloadList}
          onSave={handleSave}
          onDelete={handleDelete}
          stackedDialogs={[pendingDelete, discardDialog]}
        />
      )}
      {/* Delete Confirm — shared role="dialog" tier riding ABOVE the editor as
          a fragment sibling (EB/MapsManager law: its own backdrop never
          touches the modal underneath). */}
      <DeleteNoteModal pending={pendingDelete} onCancel={cancelDelete} onConfirm={confirmDelete} />

      {/* Dirty-draft toll (QA backlog 2026-11-24): SIBLING mount above the
          editor — its backdrop/Escape answer only the toll. */}
      {discardDialog}
    </div>
  );
}

export default Notes;
