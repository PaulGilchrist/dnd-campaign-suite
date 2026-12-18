import { useState, useEffect, useCallback } from 'react';
import { DRAFT_KINDS, loadDrafts, approveDraft, rejectDraft, draftRowIdentity, draftRowShapeIssues } from '../../services/campaign/draftActions.js';
import { applyDraftListFrame } from '../../services/ui/listFrameAdoption.js';
import { notableNpcName } from '../../services/campaign/settlementsService.js';
import DraftFlag from '../common/DraftFlag.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import Subscriber from '../common/Subscriber.jsx';
import AiDesignerSection from './AiDesignerSection.jsx';
import './CampaignBuilder.css';

/** SSE channels whose events mean "a draft row changed": every
 * approve/reject goes through the kind's normal save/delete lane, and each
 * server route broadcasts `<kind>-list-<campaign>` for those mutations.
 * Map of channel key → kind: the frame already names its lane (drafts-panel-
 * fanout narrowing, 2026-12-07), and since the payload-adoption improvement
 * (2026-12-07) the frame ALSO carries the row mutation, so the mounted panel
 * merges it instead of re-fetching (see services/ui/listFrameAdoption.js). */
const draftListKindOf = campaignName => new Map(
  DRAFT_KINDS.map(({ kind }) => [`${kind}-list-${campaignName}`, kind])
);

/** The list identity that names a row on that kind's `<kind>-list` frames:
 *  uuid-array kinds (factions/quests) key rows by id, the name-keyed
 *  PUT-upsert lanes (settlements/npcs/sessions/encounters) by name, and the
 *  maps lane by slug (matching the producer's frame id). */
const DRAFT_ID_OF = {
  factions: row => row.id,
  settlements: row => row.name,
  npcs: row => row.name,
  quests: row => row.id,
  encounters: row => row.name,
  sessions: row => row.name,
  maps: row => row.slug ?? row.fileName?.replace(/\.json$/, '') ?? row.name,
};

/** Kinds whose rows can carry story tie-ins worth surfacing during review.
 * Every entry here is a DISPLAY STRING — a raw row object is not a valid React
 * child. Settlement ties are the `{name, role, description}` objects the
 * editor, the generator and (since the 2026-12-02 shape ruling) the AI
 * authoring schema all produce. */
function rowTies(kind, row) {
  if (kind === 'encounters') {
    return (row.selectedMonsters || []).map(m => `${m.name} ×${m.qty}`);
  }
  if (kind === 'settlements') {
    // `notableNpcName` is the ONE label seam and it keeps a pre-ruling
    // plain-string tie legible in an old draft row too. A malformed tie with
    // no name at all (the shape the approve seam now refuses) has no label —
    // drop it rather than render an undefined-key/undefined-text chip.
    return (row.notableNPCs || []).map(notableNpcName).filter(Boolean);
  }
  if (kind === 'sessions') {
    // Every link entry is a plain string by contract (planner pickers, AI
    // schema STRING_LISTs, and the server sessions lane all keep it so). An
    // entry with no legible label — the shape those seams refuse — gets NO
    // chip rather than an `[object Object]` face: same drop rule as the
    // settlements branch above.
    return Object.entries(row.links || {})
      .flatMap(([key, values]) => (values || [])
        .filter(v => typeof v === 'string')
        .map(v => `${key.replace(/s$/, '')}: ${v}`));
  }
  return [];
}

function DraftRow({ kind, row, busy, onApprove, onReject }) {
  const ties = rowTies(kind, row);
  const detail = row.description || row.summary || row.goals || '';
  // Approve pre-flight (backlog 2026-12-02 run V): pure client-side check with
  // the SAME EDITOR_SHAPE_FIELDS producer the approve belt reads, so a row the
  // client can PROVE will be refused is dimmed with a tooltip naming the
  // issue(s) BEFORE the GM clicks — no surprise banner after the sweep.
  // Advisory only: Approve stays enabled, the belt still enforces.
  const shapeIssues = draftRowShapeIssues(kind, row);
  const shapeWarning = shapeIssues.length > 0;
  // ONE producer of the full guidance sentence: the row's native title (mouse
  // hover), the focusable chip's accessible name (screen readers) and the
  // inline notice revealed on keyboard focus all carry it verbatim.
  const shapeNotice = shapeWarning
    ? `Will not approve — ${shapeIssues.join('; ')}. Reject this draft and regenerate it with the AI designer instead.`
    : null;
  return (
    <div
      className={`campaign-builder-row${shapeWarning ? ' campaign-builder-row-shape-issue' : ''}`}
      title={shapeNotice || undefined}
    >
      <div className="campaign-builder-row-main">
        <span className="campaign-builder-row-name">{row.name || row.displayName || row.fileName}</span>
        {shapeWarning && (
          /* a11y (backlog 2026-12-02 run W): the title tooltip alone is
             hover-only. The chip is a focusable role="note" affordance whose
             accessible name carries the full guidance, and its visible text
             ("Will not approve") marks the row WITHOUT hover or focus — touch
             and keyboard users get the signal too. The notice below is the
             same text revealed visually on focus (:focus-within) or hover,
             anchored under the chip OUT of flow so the reveal never moves
             the chip (bug 2026-12-02 — see CampaignBuilder.css). */
          <span className="campaign-builder-row-issue">
            <span
              className="campaign-builder-row-issue-chip"
              role="note"
              tabIndex={0}
              aria-label={shapeNotice}
            >
              <i className="fa-solid fa-triangle-exclamation campaign-builder-row-issue-icon" aria-hidden="true" />
              Will not approve
            </span>
            <span className="campaign-builder-row-issue-notice" role="tooltip">{shapeNotice}</span>
          </span>
        )}
        {/* Draft-review context: never surface lifecycle chips (an `active`
            quest status here is noise). Every row in this panel is a draft,
            so every kind gets the same shared draft badge in the status slot. */}
        <DraftFlag row={row} />
        {detail && <p className="campaign-builder-row-detail">{detail}</p>}
        {ties.length > 0 && (
          <div className="campaign-builder-row-ties" title="Story ties">
            {ties.map(tie => <span key={tie} className="campaign-builder-tie">{tie}</span>)}
          </div>
        )}
      </div>
      <div className="campaign-builder-row-actions">
        <button
          type="button"
          className="ct-btn ct-btn-primary"
          disabled={busy}
          onClick={() => onApprove(kind, row)}
          title="Approve — this becomes live campaign content"
        >
          <i className="fa-solid fa-check" /> Approve
        </button>
        <button
          type="button"
          className="ct-btn ct-btn-danger"
          disabled={busy}
          onClick={() => onReject(kind, row)}
          title="Reject — delete this draft"
        >
          <i className="fa-solid fa-trash" /> Reject
        </button>
      </div>
    </div>
  );
}

// Display name of a draft row — same fallback chain DraftRow renders, so a
// banner names rows exactly as the GM sees them.
const rowDisplayName = row => row.name || row.displayName || row.fileName || 'Draft row';

/** Reject gate over the shared DeleteConfirmModal role="dialog" tier — the
 * same a11y family the maps-manager row Delete, sessions lane, and Initiative
 * Clear migrated to (backlog 2026-11-13 ZC: Reject used to be a silent
 * one-click destroy of the drafted row). The prompt names the draft and states
 * the row is destroyed; the confirm label follows the maps-manager delete
 * precedent ("Yes, Delete Permanently"). Cancel/dismiss writes NOTHING — the
 * delete only ever runs from onConfirm. */
function RejectDraftModal({ row, onCancel, onConfirm }) {
  return (
    <DeleteConfirmModal
      titleId="campaign-builder-reject-title"
      title="Reject Draft"
      confirmLabel="Yes, Delete Permanently"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This will permanently reject the AI draft &apos;<strong>{rowDisplayName(row)}</strong>
      &apos; — the drafted row is destroyed. It never went live, and this{' '}
      <strong>cannot be undone</strong> (recoverable only from the AI designer&apos;s
      restore-point snapshot).
    </DeleteConfirmModal>
  );
}

/** The verbatim 404 copy the entity CRUD lanes answer with when the row is
 * already gone (server/utils/jsonEntityCrud.js `${singular} not found` plus
 * the encounters/sessions/maps routes) — i.e. a double-decision race the OTHER
 * GM tab won: its approve promoted/re-stamped the row or its reject deleted it
 * before this tab's write landed. Mirror the planner conflict family instead of
 * resurfacing the raw server string: name the draft, state the list refreshed
 * (runAction re-fetches before this mapping runs). Any other failure message
 * (500s, validation, name-law refusals) passes through untouched. */
const DRAFT_NOT_FOUND = /^(?:NPC|Faction|Quest|Settlement|Session|Encounter|Map) not found$/i;

const draftActionErrorMessage = (err, row) => {
  const message = err?.message || 'Draft action failed';
  if (DRAFT_NOT_FOUND.test(message.trim())) {
    return `Draft “${rowDisplayName(row)}” was approved or removed in another tab ` +
      'or session since you loaded it — the drafts list has already refreshed — ' +
      'nothing to do here.';
  }
  return message;
};

/** Success-disclosure copy for an Approve-all batch (backlog 2026-12-02 run V:
 * a mixed batch showed only the failure sentence — nothing said the healthy
 * row WAS approved). Count is singular/plural-correct; total failures render
 * NO line (the banner already says 0 survived). */
const approvedCaption = count => `${count} draft${count === 1 ? '' : 's'} approved.`;

function CampaignBuilder({ campaignName }) {
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState(null);
  // Drafts promoted by the CURRENT Approve-all gesture (2026-12-02 run V
  // mixed-outcome disclosure). Shares the error banner's lifecycle exactly:
  // cleared only at the same gesture boundaries (top of approveAll, user-
  // initiated Reload, single-row runAction), preserved by the deferred
  // keepError reloads so a mid-batch step never erases an earlier kind's
  // tally. 0 renders NO element at all — never a rendered-empty line.
  const [approvedCount, setApprovedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  // Draft awaiting a Reject confirmation ({ kind, row }) — non-null arms the
  // shared DeleteConfirmModal gate; only the modal's confirm reaches
  // runAction(rejectDraft, …), cancel/dismiss clears it with zero writes.
  const [pendingReject, setPendingReject] = useState(null);

  // `keepError: true` marks SSE-triggered reloads (backlog 2026-11-01 AT:
  // approve-race banner self-erase). An action failure that 409s "was
  // modified in another tab — it was NOT saved" sets the banner right after
  // its own reload settles, but the other tab's `<kind>-list` broadcast lands
  // ~200ms later: a plain reload() started with setError(null) and erased the
  // message before the GM could read it. Row-sync reloads therefore leave the
  // banner untouched; it clears only on a user-initiated Refresh, the next
  // action, or a successful action (all of which reload without the flag).
  // The run-V success line shares this lifecycle — keepError reloads never
  // erase it mid-batch, plain reloads clear both together.
  const reload = useCallback(async (options) => {
    if (!campaignName) return;
    setBusy(true);
    if (options?.keepError !== true) {
      setError(null);
      setApprovedCount(0);
    }
    try {
      setGroups(await loadDrafts(campaignName));
    } catch (err) {
      console.error('[CampaignBuilder] load failed:', err);
      setError(err.message || 'Failed to load drafts');
    } finally {
      setBusy(false);
    }
  }, [campaignName]);

  useEffect(() => { reload(); }, [reload]);

  // `options.deferError` marks a step inside an "Approve all" batch (backlog
  // 2026-11-01 AU: mid-loop failures go invisible). The batch is ONE gesture,
  // so a row-k 409 must not flash and then be erased by row-k+1's opening
  // setError(null) — deferred failures are returned to approveAll, which
  // surfaces them as one accumulated banner after the loop. While a batch is
  // in flight its steps reload with keepError (bug-campaignbuilder-approve-all-
  // cross-kind-batch-erased-by-sibling-reload): the header gesture fires one
  // approveAll per kind CONCURRENTLY, so a plain reload() in kind N's still-
  // looping step erased kind S's already-landed batch sentence — the exact
  // overwrite the accumulate branch was written to prevent, arriving via
  // reload()'s setError(null). The gesture-boundary setError(null) at the top
  // of approveAll is the only clear for deferred steps. Single-row calls keep
  // the e1f282a42 contract: banner set only after the error-path reload
  // settles (ghost-row re-fetch survives), cleared by the next plain reload.
  const runAction = useCallback(async (action, kind, row, options) => {
    const deferError = options?.deferError === true;
    // Deferred (batch) steps sync rows without touching the shared banner.
    const reloadOptions = deferError ? { keepError: true } : undefined;
    setBusy(true);
    if (!deferError) {
      setError(null);
      setApprovedCount(0);
    }
    try {
      await action(campaignName, kind, row);
      await reload(reloadOptions);
      return null;
    } catch (err) {
      console.error(`[CampaignBuilder] ${kind} action failed:`, err);
      // Sync the list even after a FAILED action (bug-drafts-double-reject-
      // ghost-row): two GM tabs rejecting one draft — the loser's DELETE 404s
      // because the winner already removed the row server-side, and the
      // winner's `<kind>-list` broadcast lands inside this tab's busy window
      // and is skipped. Without this re-fetch the deleted row would linger as
      // a stale, fully-actionable ghost. A non-deferred reload() clears the
      // banner itself, so surface the failure message only after it settles.
      await reload(reloadOptions);
      const message = draftActionErrorMessage(err, row);
      if (options?.deferError === true) return message;
      setError(message);
      setBusy(false);
      return message;
    }
  }, [campaignName, reload]);

  const approveAll = useCallback(async (kind, rows) => {
    // Gesture boundary: a fresh batch replaces any previous banner (the old
    // per-row clear lived in runAction; deferred steps don't touch it) — and
    // the previous gesture's success line too. Every concurrent per-kind
    // approveAll runs this reset synchronously before its first await, so
    // one header gesture still clears exactly once.
    setError(null);
    setApprovedCount(0);
    // Sequential: uuid-array kinds (quests/factions) overwrite the whole list
    // per save — parallel saves would trip their concurrent-edit guards.
    const failures = [];
    for (const row of rows) {
      const message = await runAction(approveDraft, kind, row, { deferError: true });
      if (message) failures.push(`“${rowDisplayName(row)}”: ${message}`);
    }
    const approved = rows.length - failures.length;
    if (approved > 0) {
      // Functional add across the header's CONCURRENT per-kind invocations:
      // each kind deposits its own successes; the totals commute, so
      // completion order cannot lose a sibling's count. Zero approvals
      // (total failure) never deposits — no “0 drafts approved.” line.
      setApprovedCount(prev => prev + approved);
    }
    if (failures.length > 0) {
      // Accumulate (functional set): the header "Approve all (n)" fires one
      // approveAll per kind concurrently — later kinds must not overwrite an
      // earlier kind's failures.
      const batch = `${failures.length} of ${rows.length} ${kind} rows failed — they were NOT saved: ${failures.join('; ')}`;
      setError(prev => (prev ? `${prev} ${batch}` : batch));
    }
  }, [runAction]);

  // SSE handler (backlog drafts-panel-no-live-sync, payload adoption
  // 2026-12-07): another GM tab approving/rejecting/creating a draft edits
  // the entity behind this panel. The frame's key names its lane and its
  // payload carries the row mutation (listFrameAdoption contract), so the
  // mounted panel MERGES the frame into that kind's draft rows — the promoted
  // row retires, a staged draft lands, a replaced lane recomputes — with zero
  // list re-fetches. Skipped while this tab has an action in flight
  // (runAction reloads when it completes — on both the success and the
  // failure path — and a concurrent merge would race its busy flag). While
  // the mount load has not landed yet (groups still null) there is nothing to
  // merge into, so that window keeps the full reload. Mirrors Settlements.jsx
  // / Notes.jsx via the shared Subscriber (one EventSource per campaign).
  const handleSSEEvent = useCallback((event) => {
    const kind = event && draftListKindOf(campaignName).get(event.key);
    if (!kind) return;
    if (busy) return;
    if (!groups) {
      // keepError: syncing rows must never erase an unread action-error banner.
      reload({ keepError: true });
      return;
    }
    // FUNCTIONAL set so two same-tick frames of different kinds compose
    // instead of clobbering each other.
    setGroups(prev => (prev ? {
      ...prev,
      [kind]: applyDraftListFrame(prev[kind] ?? [], event.data, { idOf: DRAFT_ID_OF[kind] }),
    } : prev));
  }, [campaignName, busy, groups, reload]);

  const subscriber = <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />;

  if (!groups) {
    return (
      <div className="ct-container campaign-builder">
        {subscriber}
        {error && <div className="campaign-builder-error" role="alert">{error}</div>}
        {/* Load-failure dead end (fixed 2026-12-18): the status line never
            claims "No AI drafts to review." (absence) when the load ERRORED —
            the banner above carries the reason — and Refresh stays mounted on
            error as the in-panel retry (the old `!busy && !error` gate hid it
            exactly when the GM needed it). */}
        <p>{busy ? 'Loading drafts…' : error ? 'Drafts failed to load.' : 'No AI drafts to review.'}</p>
        {!busy && (
          <button type="button" className="ct-btn" onClick={() => reload()}>
            <i className="fa-solid fa-rotate" /> Refresh
          </button>
        )}
      </div>
    );
  }

  const total = Object.values(groups).reduce((sum, rows) => sum + rows.length, 0);

  return (
    // ct-container is load-bearing: App.css scopes the whole .ct-btn canon
    // under it (backlog drafts-panel-contrast-family — without it these
    // buttons fell to base UA styling and the disabled state was illegible).
    <div className="ct-container campaign-builder">
      {subscriber}
      <AiDesignerSection campaignName={campaignName} onGenerated={reload} />
      <div className="campaign-builder-header">
        {/* F13 (Item 7): the header names the view the sidebar names it. */}
        <h2><i className="fa-solid fa-wand-magic-sparkles" /> Drafts</h2>
        <p className="campaign-builder-subtitle">
          AI-drafted content — invisible to players until you approve it.
        </p>
        <div className="campaign-builder-header-actions">
          <button type="button" className="ct-btn" onClick={() => reload()} disabled={busy}>
            <i className="fa-solid fa-rotate" /> Refresh
          </button>
          {total > 0 && (
            <button
              type="button"
              className="ct-btn ct-btn-primary"
              disabled={busy}
              onClick={() => Object.entries(groups).forEach(([kind, rows]) => approveAll(kind, rows))}
            >
              <i className="fa-solid fa-check-double" /> Approve all ({total})
            </button>
          )}
        </div>
      </div>

      {error && <div className="campaign-builder-error" role="alert">{error}</div>}
      {/* Mixed-outcome companion (run V): a quiet success line beside the
          failure banner, in its OWN element with a distinct class so the two
          coexist — role=status announces it without stealing the alert. */}
      {approvedCount > 0 && (
        <div className="campaign-builder-success" role="status">
          {approvedCaption(approvedCount)}
        </div>
      )}

      {total === 0 ? (
        // F14 (Item 7): icon+guidance standard (the .ct-empty-state tier).
        <div className="campaign-builder-empty ct-empty-state">
          <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
          Nothing is drafted right now — generate content with the AI designer
          and it will land here for review before any player can see it.
        </div>
      ) : (
        DRAFT_KINDS.filter(({ kind }) => groups[kind]?.length).map(({ kind, label, icon }) => (
          <section key={kind} className="campaign-builder-section">
            <h3>
              <i className={`fa-solid ${icon}`} /> {label}
              <span className="campaign-builder-count">{groups[kind].length}</span>
              <button
                type="button"
                className="ct-btn"
                disabled={busy}
                onClick={() => approveAll(kind, groups[kind])}
              >
                Approve all {label.toLowerCase()}
              </button>
            </h3>
            {groups[kind].map(row => (
              <DraftRow
                key={draftRowIdentity(row)}
                kind={kind}
                row={row}
                busy={busy}
                onApprove={(k, r) => runAction(approveDraft, k, r)}
                onReject={(k, r) => setPendingReject({ kind: k, row: r })}
              />
            ))}
          </section>
        ))
      )}

      {pendingReject && (
        <RejectDraftModal
          row={pendingReject.row}
          onCancel={() => setPendingReject(null)}
          onConfirm={() => {
            const { kind, row } = pendingReject;
            setPendingReject(null);
            runAction(rejectDraft, kind, row);
          }}
        />
      )}
    </div>
  );
}

export default CampaignBuilder;
