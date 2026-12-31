import { useEffect, useState } from 'react';
import AiRefineButton from '../common/AiRefineButton.jsx';
import LooseThreadsSection from './LooseThreadsSection.jsx';
import { useCtModalDismiss } from '../../hooks/ui/useCtModalDismiss.js';
import { getAiStatus } from '../../services/ai/aiClient.js';
import {
  LINK_TYPES,
  CONTINGENCY_BRANCHES,
  getBranchDef,
  checklistProgress,
  buildXpBudgetPrompt,
  buildRumorPrompt,
  copyTextToClipboard,
  projectSessionForRefine,
} from '../../services/campaign/sessionPlannerUtils.js';

function LinkPicker({ linkType, options, linked, otherSessions, onAdd, onRemove, onMove, onQuickAction }) {
  const available = (options || []).filter(opt => !linked.includes(opt.value));
  const labelFor = (value) => {
    const found = (options || []).find(o => o.value === value);
    return found ? found.label : value;
  };

  return (
    <div className="sessions-link-section">
      <div className="sessions-link-title">
        <i className={`fa-solid ${linkType.icon}`} /> {linkType.label}
        <span className="sessions-link-count">{linked.length}</span>
      </div>
      {available.length > 0 && (
        <select
          className="ct-select sessions-link-select"
          value=""
          onChange={(e) => e.target.value && onAdd(linkType.key, e.target.value)}
          aria-label={`Link ${linkType.label}`}
        >
          <option value="">+ Link {linkType.label.toLowerCase()}…</option>
          {available.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      )}
      {linked.map(name => {
        const opt = (options || []).find(o => o.value === name);
        // Mirror the NPCs-view .npcs-init-btn gate: block chips we know lack stats.
        const initBlocked = linkType.key === 'npcs' && opt && opt.combatReady === false;
        return (
          <div key={name} className="sessions-link-row">
            <span className="sessions-link-chip">{labelFor(name)}</span>
            {linkType.key === 'maps' && (
              <button
                className="ct-btn ct-btn-sm"
                onClick={() => onQuickAction(linkType.key, name)}
                title={`Activate ${name} as the active map`}
              >
                <i className="fa-solid fa-map-pin" /> Activate
              </button>
            )}
            {linkType.key === 'npcs' && (
              <button
                className="ct-btn ct-btn-sm"
                onClick={() => onQuickAction(linkType.key, name)}
                disabled={initBlocked}
                title={initBlocked
                  ? `Fill in ${name}'s AC and HP (Stats tab) before adding to Initiative`
                  : `Add ${name} to initiative`}
              >
                <i className="fa-solid fa-shield-halved" /> To Initiative
              </button>
            )}
            {otherSessions.length > 0 && (
              <select
                className="ct-select sessions-move-select"
                value=""
                onChange={(e) => e.target.value && onMove(linkType.key, name, e.target.value)}
                aria-label={`Move ${labelFor(name)} to another session`}
                title="Move to another session"
              >
                <option value="">Move to…</option>
                {otherSessions.map(s => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            )}
            <button
              className="ct-btn ct-btn-sm ct-btn-danger"
              onClick={() => onRemove(linkType.key, name)}
              title={`Unlink ${labelFor(name)}`}
            >
              <i className="fa-solid fa-link-slash" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ContingencySection({ contingencies, onAdd, onChange, onRemove, onTextChange, onTextRemove }) {
  return (
    <div className="sessions-contingency-section">
      <h4 className="sessions-section-title">
        <i className="fa-solid fa-code-branch" /> Contingencies
      </h4>
      {contingencies.map((c, i) => {
        // Two canonical shapes coexist here (playbook §5): the structured
        // {id,ifText,thenText,branch} rows the planner itself authors and the
        // plain strings the AI designer authors (STRING_LIST). Per the owner
        // ruling 2026-12-02 the planner EDITES and DELETES both. A string
        // carries no `.id`, so it can't ride the id-keyed change/remove
        // handlers (onChange(undefined,…) would rewrite EVERY string row);
        // instead a single controlled text input bound to the string itself
        // calls onTextChange(i, value)/onTextRemove(i), which Sessions.jsx
        // addresses by INDEX. The key is the index alone (`text-${i}`) so it
        // stays stable while the user types — a key carrying the live value
        // would remount the input on every keystroke and lose focus.
        if (typeof c === 'string') {
          return (
            <div key={`text-${i}`} className="sessions-contingency-row">
              <input
                type="text"
                className="ct-input sessions-contingency-if-input"
                value={c}
                onChange={(e) => onTextChange(i, e.target.value)}
                placeholder="If the players do X, then do Y…"
                aria-label={`Contingency ${i + 1} text`}
                title="A plain-text contingency authored outside the planner (e.g. by the AI designer) — edits save back as plain text"
              />
              <button
                className="ct-btn ct-btn-sm ct-btn-danger"
                onClick={() => onTextRemove(i)}
                title="Remove contingency"
              >
                <i className="fa-solid fa-trash-can" />
              </button>
            </div>
          );
        }
        const branch = getBranchDef(c.branch);
        return (
          <div key={c.id} className={`sessions-contingency-row ${branch.cls}`}>
            <span className="sessions-contingency-if">If</span>
            <input
              type="text"
              className="ct-input sessions-contingency-if-input"
              value={c.ifText}
              onChange={(e) => onChange(c.id, 'ifText', e.target.value)}
              placeholder="Players do X…"
              aria-label={`Contingency ${i + 1} trigger`}
            />
            <span className="sessions-contingency-arrow"><i className="fa-solid fa-arrow-right" /></span>
            <input
              type="text"
              className="ct-input sessions-contingency-then-input"
              value={c.thenText}
              onChange={(e) => onChange(c.id, 'thenText', e.target.value)}
              placeholder="Then Y happens…"
              aria-label={`Contingency ${i + 1} outcome`}
            />
            <select
              className="ct-select sessions-contingency-branch"
              value={c.branch}
              onChange={(e) => onChange(c.id, 'branch', e.target.value)}
              aria-label={`Contingency ${i + 1} branch`}
            >
              {CONTINGENCY_BRANCHES.map(b => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </select>
            <button
              className="ct-btn ct-btn-sm ct-btn-danger"
              onClick={() => onRemove(c.id)}
              title="Remove contingency"
            >
              <i className="fa-solid fa-trash-can" />
            </button>
          </div>
        );
      })}
      <button className="ct-btn ct-btn-sm" onClick={onAdd}>
        <i className="fa-solid fa-plus" /> Add Contingency
      </button>
    </div>
  );
}

function ChecklistSection({ checklist, onToggle, onAddItem, onRemoveItem }) {
  const [newItem, setNewItem] = useState('');
  const { done, total, pct } = checklistProgress(checklist);

  const handleAdd = () => {
    if (!newItem.trim()) return;
    onAddItem(newItem.trim());
    setNewItem('');
  };

  return (
    <div className="sessions-checklist-section">
      <h4 className="sessions-section-title">
        <i className="fa-solid fa-list-check" /> Session Checklist
      </h4>
      <div className="sessions-progress" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label={`Checklist ${done} of ${total} complete`}>
        <div className="sessions-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="sessions-progress-label">{done} of {total} ready</span>
      {checklist.map(item => (
        <label key={item.id} className={`sessions-checklist-item${item.done ? ' sessions-checklist-done' : ''}`}>
          <input
            type="checkbox"
            checked={!!item.done}
            onChange={() => onToggle(item.id)}
          />
          <span className="sessions-checklist-label">{item.label}</span>
          {item.auto && <span className="sessions-checklist-auto" title="Auto-generated from linked resources">auto</span>}
          {!item.auto && (
            <button
              className="ct-btn ct-btn-sm ct-btn-danger sessions-checklist-remove"
              onClick={() => onRemoveItem(item.id)}
              title="Remove checklist item"
            >
              <i className="fa-solid fa-trash-can" />
            </button>
          )}
        </label>
      ))}
      <div className="sessions-checklist-add-row">
        <input
          type="text"
          className="ct-input"
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          placeholder="Add your own checklist item…"
          aria-label="New checklist item"
        />
        <button className="ct-btn ct-btn-sm" onClick={handleAdd} disabled={!newItem.trim()}>
          <i className="fa-solid fa-plus" /> Add
        </button>
      </div>
    </div>
  );
}

// Active-session orchestration is GM-only (Sessions.jsx passes the handler on
// localhost alone; a visitor gets no button at all). The label keys off the
// LIVE form name so setting it straight from a just-typed name works without
// a save round-trip.
function ActiveSessionToggle({ editingSession, formData, activeSession, onSetActiveSession }) {
  if (!onSetActiveSession || !editingSession) return null;
  const isActive = Boolean(activeSession)
    && activeSession === (formData.name.trim() || editingSession.name);
  return (
    <button
      className="ct-btn sessions-active-btn"
      onClick={onSetActiveSession}
      title={isActive
        ? 'Clear the active session — log rows stop being stamped with it'
        : 'Make this the active session — campaign log rows are stamped with its name'}
    >
      <i className={`fa-solid ${isActive ? 'fa-toggle-on' : 'fa-toggle-off'}`} /> {isActive ? 'Active session — clear' : 'Set active session'}
    </button>
  );
}

// Session recap (roadmap Step 8) — GM-only by the same handler-injection gate
// as ActiveSessionToggle: a visitor gets no button. Row-only (like
// Delete/Mark-played): the recap mines the log rows stamped with this saved
// session's name, so an unsaved-new draft has nothing to recap yet.
//
// Backlog 2026-11-21 FFF: with AI off the server 403s POST /ai/recap, so the
// old face burned a click before the honest banner arrived. The button now
// pre-gates on the SAME truth that gate uses — GET /ai/status `configured`
// (the server's own aiConfigLive derivation, consumed, never mirrored here).
// While the probe is in flight (aiConfigured === null) or the status lane
// failed, the button keeps its NEUTRAL pre-change face (enabled): a slow
// probe must never flash a wrong disabled state, and a failed probe still
// lands on the server's honest refusal. The effect keys off primitives only
// so the parent's per-render handler identity never re-triggers the fetch.
function RecapButton({ campaignName, editingSession, formData, recapBusy, onWriteRecap }) {
  const visible = Boolean(onWriteRecap && editingSession);
  const savedName = editingSession?.name || '';
  const [aiConfigured, setAiConfigured] = useState(null);

  useEffect(() => {
    if (!visible || !campaignName || !savedName) return;
    let cancelled = false;
    getAiStatus(campaignName)
      .then((s) => { if (!cancelled) setAiConfigured(Boolean(s.configured)) })
      .catch((err) => console.error('Failed to check AI status for the recap button:', err));
    return () => { cancelled = true };
  }, [visible, campaignName, savedName]);

  if (!visible) return null;
  const name = formData.name.trim() || savedName;
  const aiOff = aiConfigured === false;
  let title = `Ask the AI to write ${name}'s story from its campaign log rows and post it to the log`;
  if (recapBusy) title = 'The AI is writing this session\'s story…';
  if (aiOff) title = 'Enable AI in Admin to write recaps';
  return (
    <button
      className="ct-btn sessions-recap-btn"
      onClick={onWriteRecap}
      disabled={recapBusy || !name || aiOff}
      title={title}
    >
      <i className={`fa-solid ${recapBusy ? 'fa-spinner fa-spin' : 'fa-scroll'}`} /> {recapBusy ? 'Writing recap…' : 'Write recap'}
    </button>
  );
}

function SessionModalFooter({
  editingSession, formData, setFormData, campaignName, saving, deleting,
  onClose, onSave, onDelete, onMarkPlayed,
  activeSession = null,
  onSetActiveSession = null,
  recapBusy = false,
  onWriteRecap = null,
}) {
  const canMarkPlayed = editingSession && editingSession.status !== 'played';
  return (
    <div className="ct-modal-footer no-print">
      <div className="ct-modal-actions">
        {editingSession && (
          <button
            className="ct-btn ct-btn-danger"
            onClick={onDelete}
            disabled={deleting}
          >
            <i className="fa-solid fa-trash-can" /> {deleting ? 'Deleting…' : 'Delete'}
          </button>
        )}
        {/* Ungated for unsaved-new sessions (backlog session-planner-refine-gate-confuses):
            the refine lane is proposal-only and never needs the disk row — the
            server preflight validates the ENTITY the footer projects from the
            LIVE form (projectSessionForRefine), so a brand-new session refines
            exactly like an existing one. A truly blank form fails the schema
            preflight (name minLength) in the modal's error strip, which is the
            honest hint to type a name first. Delete/played stay row-only. */}
        {campaignName && (
          <AiRefineButton
            campaignName={campaignName}
            kind="session"
            entity={projectSessionForRefine(formData)}
            onReplaced={(replacement) =>
              // Merge, never replace: the schema-clean proposal carries no
              // GM-owned lifecycle fields (playedAt/checklist) and its
              // contingencies are strings at best — a bare setFormData
              // would drop them and a later Save would wipe the planner's
              // structured contingency rows.
              setFormData((prev) => ({ ...prev, ...replacement, contingencies: prev.contingencies }))
            }
          />
        )}
        {canMarkPlayed && (
          <button className="ct-btn sessions-played-btn" onClick={onMarkPlayed}>
            <i className="fa-solid fa-circle-check" /> Mark as Played
          </button>
        )}
        <ActiveSessionToggle
          editingSession={editingSession}
          formData={formData}
          activeSession={activeSession}
          onSetActiveSession={onSetActiveSession}
        />
        <RecapButton
          campaignName={campaignName}
          editingSession={editingSession}
          formData={formData}
          recapBusy={recapBusy}
          onWriteRecap={onWriteRecap}
        />
      </div>
      <div className="ct-modal-buttons">
        <button className="ct-btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button
          className="ct-btn ct-btn-primary"
          onClick={onSave}
          disabled={saving || !formData.name.trim()}
        >
          <i className="fa-solid fa-floppy-disk" /> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

// The planner's single inline banner region (Sessions.jsx owns the one
// banner state): refusals print red, successes green, same box lifecycle.
// Extracted so the modal body stays under the complexity ceiling.
function BannerNotice({ banner, onReloadList }) {
  if (!banner) return null;
  return (
    <div className={banner.kind === 'success' ? 'sessions-form-success' : 'sessions-form-error'}>
      {banner.message}
      {/* 409 conflicts only: one-click sanctioned recovery (close +
          refetch) so the guided "reload the list" step needs no
          trial-and-error. Mirrors NPCs.jsx's stale-close path. */}
      {banner.kind === 'error' && banner.conflict && onReloadList && (
        <button
          className="ct-btn ct-btn-sm sessions-error-reload-btn"
          onClick={onReloadList}
        >
          <i className="fa-solid fa-rotate" /> Reload list
        </button>
      )}
    </div>
  );
}

function SessionPlannerModal({
  formData,
  setFormData,
  editingSession,
  otherSessions,
  resourceOptions,
  pickerLoadError,
  characters = [],
  campaignName,
  saving,
  deleting,
  banner,
  onClose,
  onReloadList,
  onSave,
  onDelete,
  onFormChange,
  onAddLink,
  onRemoveLink,
  onMoveLink,
  onQuickAction,
  onAddContingency,
  onContingencyChange,
  onRemoveContingency,
  onStringContingencyChange,
  onStringContingencyRemove,
  onToggleChecklist,
  onAddChecklistItem,
  onRemoveChecklistItem,
  onMarkPlayed,
  activeSession,
  onSetActiveSession,
  recapBusy,
  onWriteRecap,
  stackedDialogs,
  looseThreads = null,
  onAddThreadToChecklist = null,
}) {
  const [copied, setCopied] = useState('');

  // Escape + pure-backdrop close (2026-12-05 planner-dismiss backlog): PURE
  // ALIAS of the × lane via the shared planner dismiss hook. onClose is the
  // host's handleRequestClose, so a clean draft closes silently and a dirty
  // draft pays the SAME named discard toll ×/Cancel pay; the stacked tiers
  // (delete-confirm, discard toll, mark-played, unarmed-NPC confirm) silence
  // the editor lanes while any is open.
  const dismiss = useCtModalDismiss(onClose, {
    panelSelector: '.sessions-modal',
    stackedDialogs,
  });

  const handlePrompt = async (key, prompt) => {
    const ok = await copyTextToClipboard(prompt);
    if (ok) {
      setCopied(key);
      setTimeout(() => setCopied(''), 2500);
    }
  };

  const linked = (key) => formData.links?.[key] || [];

  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal sessions-modal">
        <div className="ct-modal-header no-print">
          <h3>{editingSession ? `Plan Session — ${editingSession.name}` : 'New Session'}</h3>
          <button className="ct-modal-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>

        <div className="ct-modal-body">
          {/* One banner region, two tones (backlog 2026-11-21 GGG): an action
              that succeeded is as visible from the open modal as one that
              refused — same spot, same lifecycle (reset by the next attempt,
              discarded on close). */}
          <BannerNotice banner={banner} onReloadList={onReloadList} />

          <div className="sessions-form-row">
            <div className="sessions-form-col">
              <label htmlFor="session-name" className="ct-label">
                Name <span className="ct-required">*</span>
              </label>
              <input
                id="session-name"
                type="text"
                className="ct-input"
                value={formData.name}
                onChange={(e) => onFormChange('name', e.target.value)}
                placeholder={'e.g., "Session 7: Smuggler’s Cave"'}
                autoFocus
              />
            </div>
            <div className="sessions-form-col sessions-form-col-date">
              <label htmlFor="session-date" className="ct-label">Date</label>
              <input
                id="session-date"
                type="date"
                className="ct-input"
                value={formData.date || ''}
                onChange={(e) => onFormChange('date', e.target.value)}
              />
            </div>
          </div>

          <div className="sessions-ai-row">
            <button
              className="ct-btn ct-btn-sm sessions-ai-btn"
              onClick={() => handlePrompt('xp', buildXpBudgetPrompt(formData, characters))}
              title="Copy an XP budget prompt for your AI assistant"
            >
              <i className="fa-solid fa-wand-magic-sparkles" />
              {copied === 'xp' ? 'Prompt copied' : 'Suggest XP Budget'}
            </button>
            <button
              className="ct-btn ct-btn-sm sessions-ai-btn"
              onClick={() => handlePrompt('rumors', buildRumorPrompt(formData, campaignName))}
              title="Copy a rumor generation prompt for your AI assistant"
            >
              <i className="fa-solid fa-wand-magic-sparkles" />
              {copied === 'rumors' ? 'Prompt copied' : 'Generate Rumors'}
            </button>
          </div>

          <h4 className="sessions-section-title">
            <i className="fa-solid fa-link" /> Linked Resources
          </h4>
          {/* One line for the WHOLE batch (never per-list): empty pickers are
              otherwise silent to the user. Failed batches are never cached, so
              closing and reopening IS the retry (Sessions.jsx loader). */}
          {pickerLoadError && (
            <div className="sessions-picker-load-notice">
              <i className="fa-solid fa-circle-exclamation" />
              Some picker lists failed to load — reopen the planner to retry.
            </div>
          )}
          {LINK_TYPES.map(linkType => (
            <LinkPicker
              key={linkType.key}
              linkType={linkType}
              options={resourceOptions[linkType.key] || []}
              linked={linked(linkType.key)}
              otherSessions={otherSessions}
              onAdd={onAddLink}
              onRemove={onRemoveLink}
              onMove={onMoveLink}
              onQuickAction={onQuickAction}
            />
          ))}

          <ContingencySection
            contingencies={formData.contingencies || []}
            onAdd={onAddContingency}
            onChange={onContingencyChange}
            onRemove={onRemoveContingency}
            onTextChange={onStringContingencyChange}
            onTextRemove={onStringContingencyRemove}
          />

          {/* Loose Threads digest (P3-02) — sits directly above the checklist
              because its one action is flowing a thread INTO the checklist. */}
          <LooseThreadsSection
            threads={looseThreads}
            onAddToChecklist={onAddThreadToChecklist}
          />

          <ChecklistSection
            checklist={formData.checklist || []}
            onToggle={onToggleChecklist}
            onAddItem={onAddChecklistItem}
            onRemoveItem={onRemoveChecklistItem}
          />

          <label htmlFor="session-summary" className="ct-label">Session Summary</label>
          <textarea
            id="session-summary"
            className="ct-textarea"
            rows={3}
            value={formData.summary || ''}
            onChange={(e) => onFormChange('summary', e.target.value)}
            placeholder="Storyline summary, recap, key beats…"
          />

          <label htmlFor="session-notes" className="ct-label">Notes</label>
          <textarea
            id="session-notes"
            className="ct-textarea"
            rows={3}
            value={formData.notes || ''}
            onChange={(e) => onFormChange('notes', e.target.value)}
            placeholder="GM-only reminders, loose threads…"
          />
        </div>

        <SessionModalFooter
          editingSession={editingSession}
          formData={formData}
          setFormData={setFormData}
          campaignName={campaignName}
          saving={saving}
          deleting={deleting}
          onClose={onClose}
          onSave={onSave}
          onDelete={onDelete}
          onMarkPlayed={onMarkPlayed}
          activeSession={activeSession}
          onSetActiveSession={onSetActiveSession}
          recapBusy={recapBusy}
          onWriteRecap={onWriteRecap}
        />
      </div>
    </div>
  );
}

export default SessionPlannerModal;
