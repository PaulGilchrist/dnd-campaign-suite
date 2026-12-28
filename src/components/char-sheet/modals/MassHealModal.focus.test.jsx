// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:02:06
// Component-face adoption pin for MassHealModal's useOverlayEntranceFocus
// wiring (backlog 2026-11-17 sp-overlay census adoption — the named
// representative of the mass-heal/Prayer-of-Healing chooser family): opening
// pulls the first focusable (the first target checkbox) INSIDE the
// .sp-overlay — never BODY — and the Skip dismissal restores focus out of
// BODY onto the pre-open anchor. The hook mechanics themselves (never-fight,
// fallback-anchor, ready gating, deferred restore) are unit-pinned in
// src/hooks/ui/useOverlayEntranceFocus.test.jsx — do not duplicate them
// here; call-presence on this component is census-pinned in
// common/sp-overlay-entrance-focus-census.test.js.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import MassHealModal from './MassHealModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: () => undefined,
}));

const baseProps = {
  creatureTargets: [
    { name: 'Ally1', type: 'player', currentHp: 15, maxHp: 30 },
    { name: 'Ally2', type: 'player', currentHp: 30, maxHp: 30 },
  ],
  maxTargets: 2,
  pool: 20,
  campaignName: 'test-campaign',
  combatSummary: null,
};

// Parent-flag mount law (HealingModals.jsx `{massHealModal && <MassHealModal/>}`):
// the opener button is the anchor a real click focuses before state flips.
function Host({ onSkip }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sheet">
      <button type="button" onClick={() => setOpen(true)}>Mass Heal:</button>
      {open && (
        <MassHealModal
          {...baseProps}
          onConfirm={vi.fn()}
          onSkip={() => { setOpen(false); onSkip(); }}
        />
      )}
    </div>
  );
}

// Settle past the close-restore microtask + React 19's deferred unmount tick
// (benign test-only timer; same settle bound as the hook unit file).
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

describe('MassHealModal entrance focus tier', () => {
  it('opens with focus on the first target checkbox and Skip-close restores the opener anchor', async () => {
    const onSkip = vi.fn();
    render(<Host onSkip={onSkip} />);
    const opener = screen.getByText('Mass Heal:');
    opener.focus();
    fireEvent.click(opener);

    const overlay = document.querySelector('.sp-overlay');
    expect(overlay).toBeTruthy();
    // Entrance pull lands on the first focusable in DOM order — the first
    // target checkbox (header/body chrome carries none) — never BODY.
    expect(document.activeElement).toBe(overlay.querySelector('input[type="checkbox"]'));

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.sp-overlay')).toBeNull();
    await flush();
    // Stranded-close: focus is back on the pre-open anchor, never BODY.
    expect(document.activeElement).toBe(opener);
  });
});
