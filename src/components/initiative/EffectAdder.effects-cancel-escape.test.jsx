// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:10:40
// Lane: EFFECTS-TAB EXIT AFFORDANCES (2026-10-29-Y "effect-adder-effects-tab-no-cancel").
// The Effects tab used to render no Cancel on either of its two views — the only
// exit was switching to a sibling tab (exit trap). Owns: browse-pane + config-view
// Cancel buttons closing through the parent unmount with zero onApply dispatch,
// Escape closing the modal from every tab, and the keydown listener being removed
// on unmount (DiceTray convention).
// NOT owned here (cited): Conditions/Concentration Cancel legs → EffectAdder
// .conditions.test.jsx / EffectAdder.concentration.test.jsx; overlay/modal clicks
// never cancelling → EffectAdder.rendering.test.jsx; browse/search pane →
// EffectAdder.effects-browsing.test.jsx; config fields + Apply payload →
// EffectAdder.effects-config.test.jsx; suppression notice →
// EffectAdder.suppression-notice.test.jsx.
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

// Harness mirrors Initiative.jsx: the parent's onCancel clears its local
// effectAdderTarget state, so a real close UNMOUNTS the overlay (no network).
// Both spies are props so every test asserts its own lane's full claims.
function CloseOnCancelHarness({ onCancelSpy, onApplySpy = vi.fn(), initialTab = 'effects' }) {
  const [open, setOpen] = React.useState(true)
  return open ? (
    <EffectAdder
      targetName='Goblin'
      initialTab={initialTab}
      onCancel={() => { onCancelSpy(); setOpen(false) }}
      onApply={onApplySpy}
      creatures={[{ name: 'Alice' }]}
    />
  ) : null
}

describe('EffectAdder - effects-tab Cancel + Escape exit affordances', () => {
  it('Cancel in the effects browse pane closes through the parent with zero apply dispatch', () => {
    const onCancelSpy = vi.fn();
    const onApplySpy = vi.fn();
    render(<CloseOnCancelHarness onCancelSpy={onCancelSpy} onApplySpy={onApplySpy} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancelSpy).toHaveBeenCalledTimes(1);
    expect(onApplySpy).not.toHaveBeenCalled();
    expect(document.querySelector('.ea-overlay')).toBeNull();
  });

  it('config view keeps Back/Apply and adds a Cancel that closes through the parent without dispatching', () => {
    const onCancelSpy = vi.fn();
    const onApplySpy = vi.fn();
    render(<CloseOnCancelHarness onCancelSpy={onCancelSpy} onApplySpy={onApplySpy} />);
    fireEvent.click(screen.getByRole('button', { name: 'Goad' }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancelSpy).toHaveBeenCalledTimes(1);
    expect(onApplySpy).not.toHaveBeenCalled();
    expect(document.querySelector('.ea-overlay')).toBeNull();
  });

  it.each(['conditions', 'effects', 'concentration'])(
    'Escape on the %s tab closes through the parent exactly once with zero apply dispatch',
    tab => {
      const onCancelSpy = vi.fn();
      const onApplySpy = vi.fn();
      render(<CloseOnCancelHarness onCancelSpy={onCancelSpy} onApplySpy={onApplySpy} initialTab={tab} />);

      fireEvent.keyDown(document, { key: 'Escape' });

      expect(onCancelSpy).toHaveBeenCalledTimes(1);
      expect(onApplySpy).not.toHaveBeenCalled();
      expect(document.querySelector('.ea-overlay')).toBeNull();
    }
  );

  it('removes its Escape listener on unmount', () => {
    const onCancelSpy = vi.fn();
    const { unmount } = render(
      <EffectAdder
        targetName='Goblin'
        initialTab='effects'
        onCancel={onCancelSpy}
        onApply={vi.fn()}
        creatures={[{ name: 'Alice' }]}
      />
    );
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancelSpy).not.toHaveBeenCalled();
  });
});