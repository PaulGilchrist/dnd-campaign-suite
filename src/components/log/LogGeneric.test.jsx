// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// GENERIC fallback lane — leaf content for LogGenericEntry.jsx (bug-log-api-ghost-entries).
// Unregistered entry types (or raw API posts) must render an honest row: type
// label + readable text excerpt, never a silently invisible ghost.
// Ownership: routing (type → this component) is pinned by LogEntryRendering.test.jsx
// (unknown-type leg) and LogAiAudit.test.jsx (non-family types unaffected); the
// accessor/label functions themselves — getEntryText precedence, formatEntryTypeLabel,
// formatTimestamp bytes — live in log-utils.test.js. This lane pins ONLY the
// component-level wiring and leaf bytes: label/text/time/icon of a generic row,
// the honest no-readable-text sentence (owner log law 2027-01-01: human English
// in every casing — a raw JSON excerpt is code, never prose), the session-family
// `text` field resolution, summary-via-accessor resolution, and
// the type-less → 'Unknown' label. Gameplay-lane enforcement_denied rows live in
// LogEnforcementDenied.test.jsx; the ai_* family in LogAiAudit.test.jsx.

import { within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

describe('Log generic fallback entries', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('renders an unknown type with its label, message excerpt, author-less header, and time', () => {
    setup(Log, [
      { id: 'g1', type: 'gm-note', message: 'RUNQ SSE PROBE NOTE', timestamp: 1700000000000 },
    ]);
    expect(q('.log-entry.log-generic')).toBeInTheDocument();
    expect(q('.log-generic-type').textContent).toBe('GM Note');
    expect(q('.log-generic-text').textContent).toBe('RUNQ SSE PROBE NOTE');
    expect(q('.log-generic .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-generic i.fa-circle-info')).toBeInTheDocument();
    // Header honesty: no characterName stamped → empty author slot, never fabricated.
    expect(q('.log-generic .log-character').textContent).toBe('');
  });

  it('renders the honest no-readable-text sentence for a bare payload — never a JSON excerpt', () => {
    // Owner log law 2027-01-01: human English in every casing. The old JSON-
    // excerpt fallback painted a raw code blob onto the human face (the
    // session-played incident); a row with no readable text now says so in
    // plain words while staying visible.
    setup(Log, [
      { id: 'g3', type: 'weird', foo: 'bar', timestamp: 1700000000000 },
    ]);
    const text = q('.log-generic-text').textContent;
    expect(text).toBe('No readable description stored for this entry.');
    expect(text).not.toContain('{');
    expect(text).not.toContain('foo');
    expect(text).not.toContain('g3');
  });

  it('resolves the session family text field (the session-played incident row)', () => {
    // session-played rows canonically carry their human line in `text`
    // (chronicleService.js); the generic row must read it through the same
    // accessor instead of dumping the payload.
    setup(Log, [
      { id: 'g5', type: 'session-played', text: 'Session “QA Loose Threads” marked as played', timestamp: 1700000000000 },
    ]);
    expect(q('.log-generic-text').textContent).toBe('Session “QA Loose Threads” marked as played');
    expect(q('.log-generic-text').textContent).not.toContain('{');
  });

  it('resolves summary-only rows through the canonical getEntryText accessor', () => {
    // The generic text line is the shared accessor (message → description →
    // noteText → summary), so a summary-carrying row reads as prose, not a
    // JSON dump — pins that the component does not bypass the accessor
    // (backlog 2026-11-20 AAA).
    setup(Log, [
      { id: 'g4', type: 'gm-note', summary: 'Restored 5 hp', timestamp: 1700000000000 },
    ]);
    expect(q('.log-generic-text').textContent).toBe('Restored 5 hp');
  });

  it('labels a type-less entry Unknown and still renders its message text', () => {
    // Registered-type routing (note et al.) is owned by LogEntryRendering/
    // LogAiAudit — only the type-less label leg is unique to this lane.
    setup(Log, [
      { message: 'no type at all', timestamp: 1700000000000 },
    ]);
    const generic = q('.log-entry.log-generic');
    expect(within(generic).getByText('Unknown')).toBeInTheDocument();
    expect(within(generic).getByText('no type at all')).toBeInTheDocument();
  });
});