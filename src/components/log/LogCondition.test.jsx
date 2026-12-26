// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// ConditionEntry render contract (#862 polarity oracle): condition log entries render
// exact bytes per entry shape. Producer payload bytes are owned/cited in their lanes
// (logConditionEvent producers: saveResultHandlers.js:44, createRollConditionSaveHandler.js:34,
// createAutoBreakConditionHandler.js:29 — action:'broken'; kept/maintained producers #876;
// save_result bytes #871). The per-action census below mirrors CONDITION_PRESENTATION in
// LogConditionEntry.jsx. Renders through the Log container via the family's shared
// consumer-retained useLog fake (zero-network, deterministic); dispatch/unknown-type legs
// live in LogEntryRendering.test.jsx.
import { beforeEach, vi } from 'vitest';
import { cond, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const TS = 1750000000000; // fixed timestamp — never Date.now() in assertions

describe('Log > ConditionEntry', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('applied entry renders full byte contract: icon, classes, actor, label, condition, DC, ability, time', () => {
    setup(Log, [cond({ timestamp: TS, action: 'applied', condition: 'charmed', dc: 15, ability: 'wisdom', sourceName: 'Aboleth' })]);
    expect(q('.log-entry')).toHaveClass('log-entry', 'log-condition', 'log-condition-applied');
    expect(q('.log-icon i')).toHaveClass('fa-circle-exclamation');
    expect(q('.log-character')).toHaveTextContent('Gollum');
    expect(q('.log-name')).toHaveTextContent('Condition Applied');
    expect(q('.log-condition-name')).toHaveTextContent('charmed');
    expect(q('.log-condition-dc')).toHaveTextContent('DC 15');
    expect(q('.log-condition-ability')).toHaveTextContent('WISDOM save');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    // source span is broken-leg-only, even when authored on an applied entry
    expect(q('.log-condition-source')).not.toBeInTheDocument();
  });

  it('broken entry renders check icon, broken label, and "by <source>"; DC/ability legs suppressed', () => {
    setup(Log, [cond({ timestamp: TS, action: 'broken', sourceName: 'Hero Potion', dc: 15, ability: 'wisdom' })]);
    expect(q('.log-entry')).toHaveClass('log-entry', 'log-condition', 'log-condition-broken');
    expect(q('.log-icon i')).toHaveClass('fa-circle-check');
    expect(q('.log-character')).toHaveTextContent('Gollum');
    expect(q('.log-name')).toHaveTextContent('Condition Broken');
    expect(q('.log-condition-name')).toHaveTextContent('charmed');
    expect(q('.log-condition-source')).toHaveTextContent('by Hero Potion');
    expect(q('.log-condition-dc')).not.toBeInTheDocument();
    expect(q('.log-condition-ability')).not.toBeInTheDocument();
  });

  it.each([
    ['applied', { dc: 0 }, '.log-condition-dc', '.log-condition-ability', 'WISDOM save'],
    ['applied', { ability: '' }, '.log-condition-ability', '.log-condition-dc', 'DC 13'],
    ['broken', { sourceName: '' }, '.log-condition-source', '.log-condition-name', 'charmed'],
  ])('%s with falsy field hides %s while sibling renders distinct byte "%s"', (action, override, hiddenSel, siblingSel, siblingText) => {
    setup(Log, [cond({ timestamp: TS, action, ...override })]);
    expect(q(hiddenSel)).not.toBeInTheDocument();
    expect(q(siblingSel)).toHaveTextContent(siblingText);
  });

  // Producer census (#876/#862, labels distinguishable per #1348): every action the
  // emit sites produce maps to its own honest presentation — kept never renders as
  // broken, 'removed' keeps the broken leg bytes, 'ended' has its own label. The
  // detail legs (DC/ability vs source) are the two shared showSaveDetails branches,
  // pinned by the applied/broken/falsy tests above.
  it.each([
    ['applied', 'Condition Applied', 'log-condition-applied', 'fa-circle-exclamation'],
    ['target-effect-applied', 'Effect Applied', 'log-condition-applied', 'fa-circle-exclamation'],
    ['concentration-started', 'Concentration Started', 'log-condition-applied', 'fa-link'],
    ['kept', 'Condition Maintained', 'log-condition-kept', 'fa-link'],
    ['maintained', 'Condition Maintained', 'log-condition-kept', 'fa-link'],
    ['broken', 'Condition Broken', 'log-condition-broken', 'fa-circle-check'],
    ['removed', 'Condition Broken', 'log-condition-broken', 'fa-circle-check'],
    ['ended', 'Condition Ended', 'log-condition-broken', 'fa-circle-check'],
    ['turn_start_behavior', 'Condition Behavior', 'log-condition-neutral', 'fa-circle-question'],
  ])('action "%s" renders its honest presentation — "%s" label, %s class, %s icon', (action, label, cls, icon) => {
    setup(Log, [cond({ timestamp: TS, action, condition: 'Bless', dc: 15, ability: 'wisdom' })]);
    expect(q('.log-entry')).toHaveClass('log-entry', 'log-condition', cls);
    expect(q('.log-icon i')).toHaveClass(icon);
    expect(q('.log-name').textContent).toBe(label);
    expect(q('.log-condition-name')).toHaveTextContent('Bless');
  });

  it('unknown action logs console.error and renders the neutral fallback — never a silent "Condition Broken"', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setup(Log, [cond({ timestamp: TS, action: 'quantum-tunneled' })]);
    expect(q('.log-entry')).toHaveClass('log-condition-neutral');
    expect(q('.log-entry')).not.toHaveClass('log-condition-broken');
    expect(q('.log-icon i')).toHaveClass('fa-circle-info');
    expect(q('.log-name')).toHaveTextContent('Condition Update');
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('quantum-tunneled'), expect.anything());
    errorSpy.mockRestore();
  });
});
