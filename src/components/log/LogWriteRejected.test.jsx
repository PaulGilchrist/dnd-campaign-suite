// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// WRITE_REJECTED lane: the server's key-validator refusals
// (server/routes/campaigns-changedata.js) log their own row type so the
// gameplay-lane enforcement_denied filter never mixes in API-validation
// noise. Row shape copied from the producer:
// {type:'write_rejected', origin:'server-validator', key, reason, description}.
// Routing + leaf bytes here; the enforcement_denied sibling lane lives in
// LogEnforcementDenied.test.jsx; filter mechanics in LogFilters.test.jsx;
// dangerouslySetInnerHTML sinks in LogSinks.sanitize.test.jsx (this component
// renders plain text — React escaping, no sink to test).

import { screen, fireEvent } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { q, setup, note, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const TS = 1700000000000; // fixed epoch — deterministic timestamps

const rejected = (o = {}) => ({
  id: 'wr', type: 'write_rejected', origin: 'server-validator', key: 'sessionState',
  reason: 'phase must be one of exploration, encounter, travel, roleplay',
  description: 'Server rejected write to sessionState: phase must be one of exploration, encounter, travel, roleplay',
  timestamp: TS, ...o,
});

const laneDenied = (o = {}) => ({
  id: 'ed', type: 'enforcement_denied', creature: 'FeyRanger', bucket: 'bonusAction',
  source: 'useCharActionsAutomation', reason: 'No bonus action left this turn.',
  description: 'No bonus action left this turn.', timestamp: TS, ...o,
});

const renderedRows = () => document.querySelectorAll('.log-entries .log-entry');

describe('write_rejected rows (server-validator refusals)', () => {
  beforeEach(beforeEachSetup);

  it('routes to the dedicated row (never the generic fallback) with label, key chip, time and refusal sentence', () => {
    setup(Log, [rejected()]);
    expect(q('.log-entry.log-write-rejected')).toBeInTheDocument();
    expect(q('.log-entry.log-generic')).toBeNull();
    expect(q('.log-write-rejected .log-icon i.fa-ban')).toBeInTheDocument();
    expect(q('.log-write-rejected .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-write-rejected-type').textContent).toBe('Write Rejected');
    expect(q('.log-write-rejected-key').textContent).toBe('sessionState');
    expect(q('.log-write-rejected-text').textContent)
      .toBe('Server rejected write to sessionState: phase must be one of exploration, encounter, travel, roleplay');
  });

  it('degrades honestly without description or key — bare reason, never JSON, never "undefined"', () => {
    setup(Log, [rejected({ description: undefined, key: undefined })]);
    const row = q('.log-write-rejected');
    expect(row.textContent).toContain('phase must be one of');
    expect(row.querySelector('.log-write-rejected-key')).toBeNull();
    expect(row.textContent).not.toMatch(/[{}]/);
    expect(row.textContent).not.toContain('undefined');
  });

  it('type filter keeps the two refusal families separate — write_rejected rows never mix with enforcement_denied rows', () => {
    setup(Log, [
      note({ id: 'n', noteText: 'a plain note' }),
      rejected(),
      laneDenied(),
    ]);
    const typeSelect = screen.getByLabelText('Type');

    fireEvent.change(typeSelect, { target: { value: 'write_rejected' } });
    let rows = renderedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].className).toContain('log-write-rejected');
    expect(rows[0].textContent).toContain('Server rejected write');

    fireEvent.change(typeSelect, { target: { value: 'enforcement_denied' } });
    rows = renderedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].className).toContain('log-enforcement-denied');
    expect(rows[0].textContent).toContain('No bonus action left this turn.');
    expect(rows[0].textContent).not.toContain('Server rejected write');
  });
});
