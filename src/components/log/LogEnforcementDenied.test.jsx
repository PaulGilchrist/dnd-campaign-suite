// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:37:03
// ENFORCEMENT_DENIED lane (backlog 2026-11-21 GGG, row attribution): gameplay
// refusals (assertCanAct, lineOfSightGate, opportunityTrigger, usePlayerDragging)
// all stamp {type:'enforcement_denied', creature, target?, bucket, source,
// reason} — the LoS-gate shape below is copied from the producer test bytes.
// The row must render ONE attributed line (creature → target + reason), with
// the bare category label "Enforcement Denied" appearing AT MOST ONCE (the old
// GenericEntry lane triple-printed it with zero attribution). Routing + leaf
// bytes here (LogWriteRejected.test.jsx style): the row shape (label-once pin,
// bucket chip, time), the no-target attribution leg, and the honest
// degradation leg. NOT here: the enforcement_denied FILTER leg — owned by
// LogWriteRejected.test.jsx (refusal-family separation); the type-option
// derivation — LogFilters.test.jsx; dangerouslySetInnerHTML sinks —
// LogSinks.sanitize.test.jsx (this component renders plain text — React
// escaping, no sink to test).

import { beforeEach } from 'vitest';
import { q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const TS = 1700000000000; // fixed epoch — deterministic timestamps

// LoS-gate producer shape (denyBlockedShot in lineOfSightGate.js; the lane
// stamps no canonical text field, so logService stamps message = type label).
const losDenied = (o = {}) => ({
  id: 'ed', type: 'enforcement_denied', creature: 'FeyRanger', target: 'Goblin',
  bucket: 'lineOfSight', source: 'attack-row',
  reason: 'Goblin is behind a wall at (5,10) — no line of sight.',
  message: 'Enforcement Denied', timestamp: TS, ...o,
});

const countLabelLeaves = (root, label) =>
  [...root.querySelectorAll('*')].filter(el => el.textContent.trim() === label).length;

describe('enforcement_denied rows (gameplay-lane refusals)', () => {
  beforeEach(beforeEachSetup);

  it('renders one dedicated attributed row — label once, bucket chip, time, "creature → target: reason", never the generic fallback', () => {
    setup(Log, [losDenied()]);
    // Routing: the dedicated row, never the generic fallback that triple-printed
    // the label with zero attribution.
    expect(q('.log-entry.log-enforcement-denied')).toBeInTheDocument();
    expect(q('.log-entry.log-generic')).toBeNull();
    expect(q('.log-enforcement-denied .log-icon i.fa-ban')).toBeInTheDocument();
    expect(q('.log-enforcement-denied .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    // Leaf bytes: label, bucket chip, one verbatim attributed line.
    expect(q('.log-enforcement-denied-type').textContent).toBe('Enforcement Denied');
    expect(q('.log-enforcement-denied-bucket').textContent).toBe('lineOfSight');
    expect(q('.log-enforcement-denied-text').textContent)
      .toBe('FeyRanger → Goblin: Goblin is behind a wall at (5,10) — no line of sight.');
    // Regression pin: the bare label appears exactly ONCE in the row.
    expect(countLabelLeaves(q('.log-enforcement-denied'), 'Enforcement Denied')).toBe(1);
  });

  it('the no-target leg attributes to the actor alone — no arrow, verbatim reason', () => {
    setup(Log, [losDenied({
      id: 'ed2', target: undefined, bucket: 'bonusAction',
      source: 'useCharActionsAutomation', reason: 'No bonus action left this turn.',
    })]);
    // The assertCanAct leg: a containment pin that fails on any arrow-shaped
    // rendering ("FeyRanger → undefined: ..." / "FeyRanger → : ...").
    expect(q('.log-enforcement-denied').textContent)
      .toContain('FeyRanger: No bonus action left this turn.');
  });

  it('degrades honestly without reason, creature, target or bucket — never JSON, never "undefined"', () => {
    setup(Log, [losDenied({ reason: undefined, creature: undefined, target: undefined, bucket: undefined })]);
    const row = q('.log-enforcement-denied');
    expect(row.querySelector('.log-enforcement-denied-bucket')).toBeNull();
    expect(row.textContent).toContain('Action refused by enforcement.');
    expect(row.textContent).not.toMatch(/[{}]/);
    expect(row.textContent).not.toContain('undefined');
  });
});