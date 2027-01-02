import { useState, useCallback, useRef } from 'react';
import { useCrudList } from '../../hooks/useCrudList.js';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';
import { useCtModalDismiss } from '../../hooks/ui/useCtModalDismiss.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import useDeleteRequest from '../common/useDeleteRequest.js';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import { loadQuests, saveQuests, deleteQuest } from '../../services/campaign/questsService.js';
import { applyListFrame } from '../../services/ui/listFrameAdoption.js';
import { QUEST_STATUSES, questStatusLabel } from '../../services/campaign/questStatusDisplay.js';
import utils from '../../services/ui/utils.js';
import { playCue } from '../../services/ui/audioCues.js';
import PreviewToggle from '../common/PreviewToggle.jsx';
import MarkdownPreview from '../common/MarkdownPreview.jsx';
import QuestStatusPill from '../common/QuestStatusPill.jsx';
import Subscriber from '../common/Subscriber.jsx';
import './Quests.css';
import DraftFlag from '../common/DraftFlag.jsx';
import AiRefineButton from '../common/AiRefineButton.jsx';
import HandoutPreview from '../handouts/HandoutPreview.jsx';
import QuestBoardHandout from '../handouts/QuestBoardHandout.jsx';

const STATUS_OPTIONS = QUEST_STATUSES;

// Row-preview threshold (QA backlog 2026-12-02 run T): descriptions longer
// than this earn a Show more / Show less toggle, mirroring the player
// board's QuestBoardCard pattern. At/below it the row shows the full text.
const ROW_PREVIEW_CHARS = 100;

// Truncate description for the collapsed row preview (mirrors Notes.jsx;
// markdown is then rendered sanitized+clamped instead of printed raw).
// Breaks at the last word boundary before the limit (the bare
// `substring(0,100)` split words mid-letter); a single unbreakable run
// longer than the limit still hard-cuts so the preview never overruns.
// Boundary strip is anchored to a GENUINELY straddling word (QA backlog
// 2026-12-02 run U: `\s+\S*$` also dropped a word ending exactly ON the
// cap, stopping the preview one word short): only when the cut falls
// INSIDE a word — non-space on both sides of position `maxLength` — do we
// fall back to the last boundary; a completed word at/before the cap stays.
function truncateDescription(text, maxLength = ROW_PREVIEW_CHARS) {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  const head = text.substring(0, maxLength);
  const wordStraddlesCap = !/\s/.test(head[maxLength - 1]) && /\S/.test(text[maxLength]);
  const cut = wordStraddlesCap ? head.replace(/\s+\S*$/, '') : head.trimEnd();
  return (cut || head) + '…';
}

// Mirrors server/utils/nameUniqueness.js output for quests (byte-identical),
// so client- and server-surfaced duplicate errors clear the same way.
const DUPLICATE_NAME_ERROR = 'A quest with that name already exists';

// Duplicate-name guard + derived modal state (mirrors Factions.jsx verbatim):
// the banner and Save-disable are DERIVED on every render, so a duplicate
// blocks LIVE while typing, not just on the Save press.
const hasDuplicateName = (quests, editingId, name) => quests.some(q =>
  q.id !== editingId && (q.name || '').trim().toLowerCase() === name.trim().toLowerCase()
);

function getDuplicateState({ modalOpen, formData, quests, editingQuest, saving, error, errorIsConflict }) {
  if (!formData) return { visibleError: error, saveDisabled: true, showErrorReload: false };
  const duplicateNameError = modalOpen && hasDuplicateName(quests, editingQuest?.id, formData.name)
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

function QuestEmptyState({ searchQuery }) {
  return (
    <div className="ct-empty-state">
      {searchQuery ? (
        <>
          <i className="fa-solid fa-search" />
          No quests found matching &ldquo;{searchQuery}&rdquo;
        </>
      ) : (
        <>
          <i className="fa-solid fa-scroll" />
          No quests yet. Click &ldquo;New Quest&rdquo; to create one.
        </>
      )}
    </div>
  );
}

function QuestFormModal({ editingQuest, formData, setFormData, campaignName, saving, deleting, error, errorConflict, saveDisabled, onChange, onClose, onReloadList, onSave, onDelete, stackedDialogs }) {
  // Escape + pure-backdrop close (2026-12-05 planner-dismiss backlog): PURE
  // ALIAS of the × lane via the shared planner dismiss hook (useModalDismiss
  // lanes + stacked-dialog gate). onClose is the host's handleRequestClose,
  // so a clean draft closes silently and a dirty draft pays the SAME named
  // discard toll ×/Cancel pay.
  const dismiss = useCtModalDismiss(onClose, {
    panelSelector: '.quests-modal',
    stackedDialogs,
  });
  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal quests-modal">
        <div className="ct-modal-header no-print">
          <h3>{editingQuest ? 'Edit Quest' : 'New Quest'}</h3>
          <button
            className="ct-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="ct-modal-body">
          {error && (
            <div className="quests-form-error">
              {error}
              {errorConflict && onReloadList && (
                <button
                  className="ct-btn ct-btn-sm quests-error-reload-btn"
                  onClick={onReloadList}
                >
                  <i className="fa-solid fa-rotate" /> Reload list
                </button>
              )}
            </div>
          )}
          <label htmlFor="quest-name" className="ct-label">
            Name <span className="ct-required">*</span>
          </label>
          <input
            id="quest-name"
            type="text"
            className="ct-input"
            value={formData.name}
            onChange={(e) => onChange('name', e.target.value)}
            placeholder="Quest name"
            autoFocus
          />

          <label htmlFor="quest-status" className="ct-label">
            Status
          </label>
          <select
            id="quest-status"
            aria-label="Quest status"
            className="ct-select"
            value={formData.status}
            onChange={(e) => onChange('status', e.target.value)}
          >
            {STATUS_OPTIONS.map(status => (
              <option key={status} value={status}>{questStatusLabel(status)}</option>
            ))}
          </select>

          <PreviewToggle
            id="quest-description"
            value={formData.description}
            onChange={(value) => onChange('description', value)}
            placeholder="Describe the quest…"
            label="Description"
          />

          <PreviewToggle
            id="quest-rewards"
            value={formData.rewards}
            onChange={(value) => onChange('rewards', value)}
            placeholder="Describe rewards…"
            label="Rewards"
          />

          <PreviewToggle
            id="quest-notes"
            value={formData.notes}
            onChange={(value) => onChange('notes', value)}
            placeholder="Additional notes…"
            label="Notes"
          />
        </div>

        <div className="ct-modal-footer no-print">
          <div className="ct-modal-actions">
            {editingQuest && (
              <button
                className="ct-btn ct-btn-danger"
                onClick={() => onDelete(editingQuest)}
                disabled={deleting}
              >
                <i className="fa-solid fa-trash-can" />{' '}
                {deleting ? 'Deleting\u2026' : 'Delete'}
              </button>
            )}
            {editingQuest && campaignName && (
              <AiRefineButton
                campaignName={campaignName}
                kind="quest"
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
              {saving ? 'Saving\u2026' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Named-delete confirm over the shared DeleteConfirmModal role="dialog" tier
// (QA backlog 2026-11-24: retires the native `Delete quest "X"?` window.confirm
// and mirrors the Sessions/Notes/Settlements row-delete chrome). Renders null
// while idle so the destructive copy never lingers behind the planner.
function DeleteQuestModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="quests-delete-title"
      title="Delete Quest"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently delete the quest &apos;<strong>{pending.label}</strong>&apos;
      from the campaign. This <strong>cannot be undone</strong>.
    </DeleteConfirmModal>
  );
}

// One planner list row. Owns its per-row Show more / Show less expansion
// (a per-client UI flag, mirroring QuestBoardCard's toggle); the row click
// and Enter/Space still open the editor unchanged.
function QuestListRow({ quest, onEdit }) {
  const [expanded, setExpanded] = useState(false);
  const description = quest.description || '';
  const collapsible = description.length > ROW_PREVIEW_CHARS;

  return (
    <li
      className="ct-list-item"
      onClick={() => onEdit(quest)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          onEdit(quest);
        }
      }}
      aria-label={`Edit quest: ${quest.name}`}
    >
      <div className="ct-list-item-header">
        <span className="ct-list-name">{quest.name}</span>
        <DraftFlag row={quest} />
        <div className="ct-list-meta">
          <QuestStatusPill status={quest.status} />
        </div>
      </div>
      {description && (
        <div className="ct-list-details">
          <MarkdownPreview
            className={`quests-list-subtitle${expanded ? ' quests-list-subtitle--expanded' : ''}`}
            text={expanded ? description : truncateDescription(description)}
          />
          {collapsible && (
            <button
              type="button"
              className="ct-btn ct-btn-sm quests-row-toggle"
              aria-expanded={expanded}
              // Nested in the clickable row (Settlements delete-chip law):
              // stopPropagation keeps the toggle off the open-editor handler.
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(prev => !prev);
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Quests({ campaignName, isLocalhost }) {
  // logError: false — questsService logs every failed leg once itself with
  // lane-honest copy ("Error saving quests:" / 409 warn), so the shared
  // funnel stays silent here (improve 2026-12-05 run AS: a failed save used
  // to log three lines, the funnel one mislabeled "items"). responseKey is
  // NOT usable as the single-site lever: loadQuests unwraps the envelope to
  // a bare array, which the funnel would re-unwrap to [].
  const { items: quests, loading, loadItems: loadQuestsList, updateItems, saveItems: saveQuestsList, deleteItem: deleteQuestAction } = useEntityManagement(campaignName, { load: loadQuests, save: saveQuests, delete: deleteQuest }, { logError: false });
  const {
    searchQuery, setSearchQuery, filteredItems: filteredQuests,
    modalOpen, editingItem: editingQuest, formData, setFormData,
    saving, setSaving,
    openNew, openEdit, closeModal, updateFormField,
  } = useCrudList(quests, ['name']);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState(null);
  // Item 4 handout preview open flag (display-only). The sheet itself reads
  // player-facing fields only — GM `notes` never reach paper even from these
  // raw planner rows (whitelist + pin in QuestBoardHandout).
  const [printBoardOpen, setPrintBoardOpen] = useState(false);
  // Shared pendingDelete staging for the role="dialog" delete tier (QA backlog
  // 2026-11-24, mirrors Notes/Sessions.jsx): the DeleteConfirmModal's confirm
  // is the ONLY writer, so Cancel/Escape/backdrop fire zero requests.
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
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
    confirmMessage: 'Reload the quest list and discard your unsaved edits?',
  });

  // Single choke point for the banner: every message carries whether it was a
  // conflict, so the "Reload list" action can never outlive its error copy.
  const showError = (message, conflict = false) => {
    setError(message);
    setErrorIsConflict(conflict);
  };

  // SSE handler — merge the quests-list frame PAYLOAD into the mounted list
  // instead of re-fetching (listFrameAdoption contract). Skipped while the
  // edit modal is open so an in-progress draft is never squashed mid-edit; the
  // miss is applied on close (see handleCloseModal). Mirrors NPCs.jsx.
  const handleSSEEvent = useCallback((event) => {
    if (!event || event.key !== `quests-list-${campaignName}`) return;
    if (modalOpen) {
      missedListBroadcast.current = true;
      return;
    }
    updateItems(prev => applyListFrame(prev, event.data, { idOf: q => q.id }));
  }, [campaignName, modalOpen, updateItems]);

  if (!isLocalhost) return null;

  const handleNewQuest = () => {
    showError(null);
    const seed = { name: '', status: 'active', description: '', rewards: '', notes: '' };
    seedDraft(seed);
    openNew(seed);
  };

  const handleEditQuest = (quest) => {
    showError(null);
    openEdit(quest);
    seedDraft(quest);
  };

  const handleCloseModal = () => {
    showError(null);
    closeModal();
    clearDraft();
    setFormData({ name: '', status: 'active', description: '', rewards: '', notes: '' });
    // A broadcast skipped while editing, or a rejected save, means the rows
    // are stale — refresh so the next reopen seeds fresh (mirrors NPCs.jsx).
    if (missedListBroadcast.current) {
      missedListBroadcast.current = false;
      loadQuestsList();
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
  // naming the quest the editor shows (typed name, else the row's original);
  // an unnamed new draft falls back to the wizard's generic new-draft copy.
  // A clean draft closes silently exactly as before. Kept OUT of
  // handleCloseModal so internal closes (save/delete/reload) never double-
  // confirm; dismiss is fully inert (banner, editor, draft, zero network).
  const handleRequestClose = async () => {
    const name = (formData?.name || '').trim() || editingQuest?.name;
    if (!await confirmDiscardDraft(
      name ? `Discard changes to "${name}"?` : 'Discard this new quest draft?'
    )) return;
    handleCloseModal();
  };

  // Name edits clear a sticky duplicate-name banner surfaced by a server 400
  // (the derived guard below re-evaluates live while typing); unrelated
  // save/delete errors stay until Save/Close. Mirrors Factions.jsx.
  const handleFormChange = (field, value) => {
    updateFormField(field, value);
    if (field === 'name' && error === DUPLICATE_NAME_ERROR) showError(null);
  };

  // Derived duplicate-name error: shown live while typing, cleared as soon as
  // the name is unique again; Save stays disabled while it persists.
  const { visibleError, saveDisabled, showErrorReload } = getDuplicateState({
    modalOpen, formData, quests, editingQuest, saving, error, errorIsConflict,
  });

  // Save quest (create or update); duplicate-name guard remains as backstop
  // for programmatic/edge paths (server check is the final authority).
  const handleSave = async () => {
    if (!formData.name?.trim()) return;
    if (hasDuplicateName(quests, editingQuest?.id, formData.name)) {
      showError(DUPLICATE_NAME_ERROR);
      return;
    }
    // Owner pick 2027-01-02 (G9): the milestone cue rides the save seam —
    // a quest crossing INTO 'completed' (edit or create) voices once after
    // the write lands.
    const completing = formData.status === 'completed'
      && (editingQuest ? editingQuest.status !== 'completed' : true);
    setSaving(true);
    try {
      const questsArray = editingQuest
        ? quests.map(q => q.id === editingQuest.id ? { ...formData } : q)
        : [...quests, { id: utils.safeUuid(), ...formData }];
      await saveQuestsList(questsArray);
      if (completing) playCue('quest-complete');
      showError(null);
      missedListBroadcast.current = false;
      handleCloseModal();
    } catch (err) {
      // Zero console lines here (improve 2026-12-05 run AS): questsService
      // owns the ONE log per failed save — console.error for genuine
      // failures, console.warn for handled 409 conflicts (improve
      // 2026-10-27-J) — and the funnel is silenced via logError:false. The
      // banner below owns user feedback.
      missedListBroadcast.current = true;
      showError(err.message || 'Failed to save quests', err.conflict === true);
    } finally {
      setSaving(false);
    }
  };

  // Delete quest — the footer button arms the shared DeleteConfirmModal tier
  // (role="dialog", focus lands Cancel, Escape/backdrop zero-write); the
  // staged descriptor's confirm is the only writer (Notes/Sessions precedent),
  // so the SSE fan-out and success-close ladder run exactly as before.
  const handleDelete = (quest) => {
    if (!quest) return;
    requestDelete({
      label: quest.name,
      confirm: () => runDelete(quest),
    });
  };

  const runDelete = async (quest) => {
    setDeleting(quest.id);
    try {
      await deleteQuestAction(quest.id);
      showError(null);
      missedListBroadcast.current = false;
      // Close the modal on success — mirrors NPCs/Notes/Factions/Sessions deletes.
      handleCloseModal();
    } catch (error) {
      // Zero console lines here (one-line-per-failure canon, improve
      // 2026-12-05 run AS — delete leg converged 2026-12-14): questsService
      // owns the ONE log per failed delete ('Error deleting quest:'), the
      // funnel is silenced via logError:false, and the banner below owns
      // user feedback. Census: Quests.save-error-single-log.test.jsx.
      showError(error.message || 'Failed to delete quest');
    } finally {
      setDeleting(null);
    }
  };

  // Quests printable on paper (Item 4): draft rows are the GM's unpublished
  // work — the same filter the /quests/board lane applies server-side. The
  // handout component whitelists the fields; this owns the honest CTA gate.
  const printableQuests = quests.filter(q => q && q.draft !== true);

  return (
    <div className="ct-container">
      <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />

      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-scroll" /> Quests
        </h2>
        <button className="ct-new-btn" onClick={handleNewQuest}>
          <i className="fa-solid fa-plus" /> New Quest
        </button>
        {/* Item 4 handout (F12: labeled, never icon-only). Honest disabled
            face names the cause when there is nothing player-facing to print. */}
        <button
          className="ct-btn quests-print-btn"
          onClick={() => setPrintBoardOpen(true)}
          disabled={printableQuests.length === 0}
          title={printableQuests.length === 0
            ? 'No player-facing quests to print yet'
            : 'Print the player-facing quest board (GM notes never print)'}
        >
          <i className="fa-solid fa-print" /> Print Quest Board
        </button>
      </div>

      <div className="ct-search-row">
        <i className="fa-solid fa-magnifying-glass ct-search-icon" />
        <input
          type="text"
          className="ct-search-input"
          placeholder="Search Quests…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search Quests"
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
          <i className="fa-solid fa-spinner fa-spin" /> Loading quests…
        </div>
      )}

      {!loading && filteredQuests.length === 0 && (
        <QuestEmptyState searchQuery={searchQuery} />
      )}

      {!loading && filteredQuests.length > 0 && (
        <ul className="ct-list">
          {filteredQuests.map(quest => (
            <QuestListRow key={quest.id} quest={quest} onEdit={handleEditQuest} />
          ))}
        </ul>
      )}

      {modalOpen && formData && (
        <QuestFormModal
          editingQuest={editingQuest}
          formData={formData}
          setFormData={setFormData}
          campaignName={campaignName}
          saving={saving}
          deleting={deleting}
          error={visibleError}
          errorConflict={showErrorReload}
          saveDisabled={saveDisabled}
          onChange={handleFormChange}
          onClose={handleRequestClose}
          onReloadList={handleReloadList}
          onSave={handleSave}
          onDelete={handleDelete}
          stackedDialogs={[pendingDelete, discardDialog]}
        />
      )}

      {/* SIBLING mounts (EncounterModal.delete-confirm-modal law): the delete
          tier and the dirty-draft toll ride .modal-shell-overlay above the
          editor; their backdrops dismiss only themselves. */}
      <DeleteQuestModal pending={pendingDelete} onCancel={cancelDelete} onConfirm={confirmDelete} />
      {discardDialog}

      {printBoardOpen && (
        <HandoutPreview
          label="Quest Board"
          campaignName={campaignName}
          onClose={() => setPrintBoardOpen(false)}
        >
          <QuestBoardHandout quests={quests} />
        </HandoutPreview>
      )}
    </div>
  );
}

export default Quests;
