// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Lane: EffectAdder MODAL CHROME (canonical owner) — heading exact-byte-once
// (targetName + display-only titleSuffix concatenation, EffectAdder.jsx:159),
// tab-bar census BY NAME in exact order, tab-switch panel seam (exactly one
// panel mounted after every switch, both directions, zero dispatch on tab
// churn), overlay + modal-content clicks never cancelling (dismissal was
// deliberately removed: git 15eb96d46).
// NOT owned here (cited): conditions tab face + payload → EffectAdder
// .conditions.test.jsx #856; concentration tab face + zero-write cancel →
// EffectAdder.concentration.test.jsx #855; creatures→source dropdown census →
// EffectAdder.creatures.test.jsx #857; browse/search/empty pane → EffectAdder
// .effects-browsing.test.jsx #859; config view header/Back/'Other…'/payload →
// EffectAdder.effects-config.test.jsx #860; invalid/default initialTab routing →
// EffectAdder.edge-cases.test.jsx #858; parent-side titleSuffix threading through
// the second-turn twin → Initiative.effectAdder-second-turn.test.jsx (mocked
// face only — the real concatenation is pinned here); dispatch landing →
// createEffectAdderHandlers.test.jsx #838/#839.
// This pass (5 its -> 4 its): the two heading tests were the same law — h3 is a
// pure passthrough of {targetName}{titleSuffix} — so the absent-suffix face
// (once: true) and the second-turn face merged into one exact-byte it.each.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

describe('EffectAdder - modal chrome', () => {
  let props;

  beforeEach(() => {
    props = {
      targetName: 'Goblin',
      initialTab: 'conditions',
      onCancel: vi.fn(),
      onApply: vi.fn(),
      creatures: [{ name: 'Alice' }],
    };
  });

  // Heading is a pure concatenation passthrough (EffectAdder.jsx:159): normal
  // opens (no titleSuffix) stay byte-identical to targetName; synthetic
  // (Second Turn) twin opens append the provenance hint. Exactly one h3.
  it.each`
    titleSuffix              | expected                 | face
    ${undefined}             | ${'Goblin'}              | ${'normal open: byte-identical to targetName'}
    ${' (second turn)'}      | ${'Goblin (second turn)'} | ${'second-turn twin: hint appended'}
  `('renders the heading exactly once as targetName + titleSuffix — $face', ({ titleSuffix, expected }) => {
    render(<EffectAdder {...props} titleSuffix={titleSuffix} />);
    expect(screen.getAllByRole('heading', { level: 3, name: expected })).toHaveLength(1);
  });

  it('renders exactly three tab buttons — Conditions, Effects, Concentration — in that order', () => {
    render(<EffectAdder {...props} />);
    const tabs = within(document.querySelector('.ea-tabs')).getAllByRole('button');
    expect(tabs.map(b => b.textContent)).toEqual(['Conditions', 'Effects', 'Concentration']);
  });

  it('never cancels and stays mounted when the overlay or modal content is clicked', () => {
    render(<EffectAdder {...props} />);
    // Overlay backdrop click — dismissal was removed on purpose; nothing happens.
    fireEvent.click(document.querySelector('.ea-overlay'));
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(document.querySelector('.ea-modal')).toBeInTheDocument();
    // Clicks bubbling from inside the modal content cancel nothing either.
    fireEvent.click(document.querySelector('.ea-modal'));
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(document.querySelector('.ea-modal')).toBeInTheDocument();
  });

  it('mounts exactly one panel at a time across a full tab cycle with zero dispatch', () => {
    render(<EffectAdder {...props} />);
    // initialTab='conditions': conditions marker live, other panels absent.
    expect(screen.getByRole('button', { name: 'Blinded' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Search effects…')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Spell Name')).not.toBeInTheDocument();
    // conditions -> effects: new panel live, previous panel unmounted.
    fireEvent.click(screen.getByRole('button', { name: 'Effects' }));
    expect(screen.getByPlaceholderText('Search effects…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Blinded' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Spell Name')).not.toBeInTheDocument();
    // effects -> concentration
    fireEvent.click(screen.getByRole('button', { name: 'Concentration' }));
    expect(screen.getByLabelText('Spell Name')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Search effects…')).not.toBeInTheDocument();
    // concentration -> conditions (backward leg)
    fireEvent.click(screen.getByRole('button', { name: 'Conditions' }));
    expect(screen.getByRole('button', { name: 'Blinded' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Spell Name')).not.toBeInTheDocument();
    // Pure UI navigation: no dispatch on tab churn.
    expect(props.onApply).not.toHaveBeenCalled();
  });
});
