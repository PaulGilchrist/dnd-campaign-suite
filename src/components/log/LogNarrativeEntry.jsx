import { formatTimestamp, getEntryText } from './log-utils.js';
import { renderMarkdown } from '../../services/ui/sanitize.js';
// P4-02: the ONE honest-match name-link engine (P3-03 Chronicle module).
import { linkEntityNames } from '../../services/ui/chronicleEntityLinks.js';

// P4-02 structured door: a session field (the stamp / the recap subject) is
// an exact field, not a prose match — it doors straight to the Sessions
// planner whenever the handler is wired, and stays plain ink otherwise.
function SessionDoor({ name, entityLinks }) {
  if (!entityLinks?.onNavigate || !name) return null;
  return (
    <button
      type="button"
      className="log-entity-door"
      onClick={() => entityLinks.onNavigate('sessions')}
      title="Open the Sessions planner"
    >
      {name}
    </button>
  );
}

// Narrative rows — GM/referee prose posted from the Log composer or the AI
// world-console confirm lane (always authored `GM`, see the manual-author gate
// in server/routes/log.js). Prose is first-class memory for the session-recap
// vision, so it renders as readable markdown (marked + DOMPurify via
// services/ui/sanitize.js), not the generic one-line fallback.
// Canonical text field: `description` (read through getEntryText, the one
// documented text accessor). `name` is the optional in-world speaker label
// the world keeper stamps on npc_dialogue rows.
// P4-02: entity-name mentions in the prose are wrapped into fragment links
// BEFORE the sink (the Chronicle transform) — the row wrapper (Log.jsx)
// intercepts the click; no handler = no links, plain ink.
export function NarrativeEntry({ entry, entityLinks = null }) {
  const markdown = entityLinks?.map
    ? linkEntityNames(getEntryText(entry) || '', entityLinks.map)
    : (getEntryText(entry) || '');
  const html = renderMarkdown(markdown);
  return (
    <div className="log-entry log-narrative">
      <div className="log-entry-header">
        <span className="log-icon"><i className="fas fa-feather-pointed"></i></span>
        <span className="log-character">{entry.characterName}</span>
        {entry.name && <span className="log-narrative-speaker">{entry.name}</span>}
        {entry.session && (entityLinks?.onNavigate
          ? <SessionDoor name={entry.session} entityLinks={entityLinks} />
          : <span className="log-entry-session" title="Campaign session">{entry.session}</span>)}
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-narrative-text" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

// Session recap rows (roadmap Step 8) — the AI's enthralling story of one
// played session, posted server-side by the recap endpoint as `GM`. Same
// sanitized-markdown body as NarrativeEntry, plus a title naming the session
// it describes. Stamping law (pinned in server recap tests): `session` is the
// server-controlled stamp of WHEN the row was written; `recapSession` is the
// explicit subject — which session this recap tells the story of. The title
// and the AI's hierarchical memory key off `recapSession`, never the stamp.
export function RecapEntry({ entry, entityLinks = null }) {
  const markdown = entityLinks?.map
    ? linkEntityNames(getEntryText(entry) || '', entityLinks.map)
    : (getEntryText(entry) || '');
  const html = renderMarkdown(markdown);
  return (
    <div className="log-entry log-narrative log-recap">
      <div className="log-entry-header">
        <span className="log-icon"><i className="fas fa-scroll"></i></span>
        <span className="log-character">{entry.characterName}</span>
        <span className="log-recap-title">
          Session Recap{entry.recapSession ? ' — ' : ''}
          {entry.recapSession && (entityLinks?.onNavigate
            ? <SessionDoor name={entry.recapSession} entityLinks={entityLinks} />
            : entry.recapSession)}
        </span>
        {entry.session && (entityLinks?.onNavigate
          ? <SessionDoor name={entry.session} entityLinks={entityLinks} />
          : <span className="log-entry-session" title="Session active when this recap was written">
              {entry.session}
            </span>)}
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-narrative-text" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
