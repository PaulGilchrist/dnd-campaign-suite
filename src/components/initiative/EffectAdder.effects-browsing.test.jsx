// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Lane: EFFECTS-TAB BROWSING — search input mount byte + autofocus, group-heading
// + badge tooltip census derived ONCE from registry data, the four searchable
// faces of the single-token filter (label/description/group/effect-key,
// case-insensitive), zero-match empty-pane exact byte, and the
// search-change clears-selection contract.
// NOT owned here (cited): multi-token AND / word-order semantics →
// EffectAdder.effects-search-order.test.jsx; selection→config form + 'Other…' +
// apply payload → EffectAdder.effects-config.test.jsx; dispatch payloads (#839);
// tab-bar census + panel seam → EffectAdder.rendering.test.jsx (maintained
// today); registry completeness golden-once → targetEffectDefinitions tests
// (#820); concentration face (#855); conditions face (#856); source-dropdown
// creature census (#857); default/invalid tab routing →
// EffectAdder.edge-cases.test.jsx.
// This pass (4 blocks / 8 cases, unchanged): filter rows gain a pre-search
// baseline so every negative arm is proven excluded BY the filter, not by
// absence from the registry (non-vacuity guard); redundant per-render
// initialTab prop dropped (beforeEach already seeds it).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';
import { TARGET_EFFECT_DEFINITIONS } from '../../services/combat/conditions/targetEffectDefinitions.js';

const openEffectsTab = () => fireEvent.click(screen.getByRole('button', { name: 'Effects' }));

const searchEffects = query =>
  fireEvent.change(screen.getByPlaceholderText('Search effects…'), { target: { value: query } });

describe('EffectAdder - effects browsing', () => {
  let props;

  beforeEach(() => {
    props = {
      targetName: 'Goblin',
      initialTab: 'conditions',
      onCancel: vi.fn(),
      onApply: vi.fn(),
      creatures: [
        { name: 'Alice' },
        { name: 'Bob' },
        { name: 'Dragon' },
      ],
    };
  });

  it('mounts the browse pane via tab click: focused search input, every group heading, every badge with its description tooltip', () => {
    render(<EffectAdder {...props} />);
    openEffectsTab();

    expect(screen.getByPlaceholderText('Search effects…')).toHaveFocus();

    // Group headings: exact census derived once from registry data — no
    // hand-typed list, so new authored groups surface here.
    const groups = [...new Set(TARGET_EFFECT_DEFINITIONS.map(d => d.group))].sort();
    const headings = [...document.querySelectorAll('.ea-group-label')].map(el => el.textContent);
    expect(headings).toHaveLength(groups.length);
    expect([...headings].sort()).toEqual(groups);

    // Badge census: every definition renders as a clickable button whose title
    // is the description byte-for-byte.
    TARGET_EFFECT_DEFINITIONS.forEach(def => {
      expect(screen.getByRole('button', { name: def.label })).toHaveAttribute('title', def.description);
    });
    expect(document.querySelectorAll('.ea-badge')).toHaveLength(TARGET_EFFECT_DEFINITIONS.length);
  });

  it.each`
    query                             | shouldContain     | shouldNotContain     | face
    ${'Goad'}                         | ${'Goad'}         | ${'Escape the Horde'} | ${'label'}
    ${'GOAD'}                         | ${'Goad'}         | ${'Escape the Horde'} | ${'uppercase query, mixed-case data'}
    ${'step'}                         | ${'Taunted'}       | ${'Goad'}            | ${'effect key (taunting_step)'}
    ${'Disadvantage on attack rolls'} | ${'Slasher Crit: Attacks Disadv'} | ${'Goad'} | ${'description'}
    ${'Movement'}                     | ${'Movement'}      | ${'Attack'}          | ${'group heading survival'}
  `('filters by $face ("$query"): matching face survives, others are filtered out', ({ query, shouldContain, shouldNotContain }) => {
    render(<EffectAdder {...props} />);
    openEffectsTab();
    // Non-vacuity: the excluded entry is live BEFORE the query, so its absence
    // below is proven to be the filter's doing, not registry drift.
    expect(screen.getByText(shouldNotContain)).toBeInTheDocument();
    searchEffects(query);
    expect(screen.getByText(shouldContain)).toBeInTheDocument();
    expect(screen.queryByText(shouldNotContain)).not.toBeInTheDocument();
  });

  it('shows the exact empty-pane byte and no groups or badges when nothing matches', () => {
    render(<EffectAdder {...props} />);
    openEffectsTab();
    searchEffects('zzzznotfound');
    expect(screen.getByText('No effects match "zzzznotfound"')).toBeInTheDocument();
    expect(document.querySelectorAll('.ea-group-label')).toHaveLength(0);
    expect(document.querySelectorAll('.ea-badge')).toHaveLength(0);
  });

  it('drops a selected effect back to the live browse list when the search text changes', () => {
    render(<EffectAdder {...props} />);
    openEffectsTab();
    // Selection mounts the config view (contract owned by effects-config tests;
    // used here only as the observable "selected" state before the search edit).
    fireEvent.click(screen.getByRole('button', { name: 'Goad' }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();

    searchEffects('a');
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search effects…')).toHaveValue('a');
    expect(screen.getByRole('button', { name: 'Goad' })).toBeInTheDocument();
  });
});
