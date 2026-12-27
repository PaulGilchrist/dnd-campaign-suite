// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:08:05
// End-to-end Escape-dismissal seam for the gated spell-picker host family:
// CharActionSpellPopups renders the REAL CreatureSelectionModal (the
// .creatureSelections sibling stubs it), so a keystroke on the mounted picker
// must route through the host's prop wiring into that spell's Skip handler —
// Escape === explicit Skip, zero confirm. Keyboard routing itself is pinned in
// modals/shared/CreatureSelectionModal.escape-dismiss.test.jsx and the
// pending→handler wiring of every gated spell in
// CharActionSpellPopups.creatureSelections.test.jsx; this file pins the
// host↔real-modal contract those two layers compose (one representative host
// — Wind Walk — since the per-spell rows are identical execution paths over
// the static ALLY_SELECTION_MODAL_SPECS map) and that Escape with no picker
// open is inert (no phantom listener lane). The zero-write nature of each
// Skip handler is owned by the gate/service lanes; here the ROUTING is pinned.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../common/popup.jsx', () => ({
  default: function TestPopup({ children }) {
    return <div data-testid="popup">{children}</div>;
  },
}));

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: function TestMetamagicPopup() {
    return <div data-testid="metamagic-popup" />;
  },
}));

// REAL CreatureSelectionModal (no vi.mock entry) — that is the point of this file.

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: function TestSpellDetailPopup() {
    return <div data-testid="spell-detail-popup" />;
  },
}));

vi.mock('./popups/MagicMissileTargetPopup.jsx', () => ({
  default: function TestMagicMissilePopup() {
    return <div data-testid="magic-missile-popup" />;
  },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

import CharActionSpellPopups from './CharActionSpellPopups.jsx';

function createBaseProps() {
  return {
    playerStats: { name: 'Test Character', level: 5 },
    campaignName: 'test-campaign',
    selectedActionSpell: null,
    setSelectedActionSpell: vi.fn(),
    buildUpcastLevels: vi.fn(() => []),
    handleActionSpellCast: vi.fn(),
  };
}

describe('CharActionSpellPopups gated picker — Escape === Skip (real modal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Escape on the mounted real picker dispatches the host Skip handler exactly once, zero confirm', () => {
    const confirmFn = vi.fn();
    const skipFn = vi.fn();
    render(
      <CharActionSpellPopups
        {...createBaseProps()}
        actionPendingWindWalk={{ creatureTargets: ['Ally1', 'Ally2'], maxTargets: 10 }}
        actionHandleWindWalkConfirm={confirmFn}
        actionHandleWindWalkSkip={skipFn}
      />
    );

    // The REAL gated picker is mounted on the .sp-overlay chrome.
    expect(document.querySelector('.sp-overlay')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(skipFn).toHaveBeenCalledTimes(1);
    expect(confirmFn).not.toHaveBeenCalled();
  });

  it('Escape with no gated picker open dispatches no Skip/Confirm handler (no phantom lane)', () => {
    const skipFn = vi.fn();
    const confirmFn = vi.fn();
    render(<CharActionSpellPopups
      {...createBaseProps()}
      actionHandlePassWithoutTraceSkip={skipFn}
      actionHandlePassWithoutTraceConfirm={confirmFn}
    />);
    expect(document.querySelector('.sp-overlay')).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(skipFn).not.toHaveBeenCalled();
    expect(confirmFn).not.toHaveBeenCalled();
  });
});
