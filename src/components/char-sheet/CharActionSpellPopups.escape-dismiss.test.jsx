// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
// Host-tier Escape pin for the gated spell-picker family (acceptance: Escape
// on a gated .sp-overlay picker behaves exactly like its explicit Skip —
// same zero-write dismissal, no slot/spend). CharActionSpellPopups is the
// Wind Walk / Pass Without Trace / Aid host; this lane renders the REAL
// CreatureSelectionModal (the creatureSelections sibling stubs it) so the
// keyboard→handler dispatch through the pending trio is locked end-to-end.
// The zero-write nature of each Skip handler is owned by the gate/service
// lanes (e.g. handleWindWalkSkip); here the ROUTING Escape === Skip is what
// is pinned.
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

function createBaseProps(overrides) {
  return {
    playerStats: { name: 'Test Character', level: 5 },
    campaignName: 'test-campaign',
    selectedActionSpell: null,
    setSelectedActionSpell: vi.fn(),
    buildUpcastLevels: vi.fn(() => []),
    handleActionSpellCast: vi.fn(),
    actionPendingMetamagic: null,
    actionHandleConfirm: vi.fn(),
    actionHandleSkip: vi.fn(),
    actionPendingAid: null,
    actionHandleAidConfirm: vi.fn(),
    actionHandleAidSkip: vi.fn(),
    actionPendingBane: null,
    actionHandleBaneConfirm: vi.fn(),
    actionHandleBaneSkip: vi.fn(),
    actionPendingBless: null,
    actionHandleBlessConfirm: vi.fn(),
    actionHandleBlessSkip: vi.fn(),
    actionPendingFaerieFire: null,
    actionHandleFaerieFireConfirm: vi.fn(),
    actionHandleFaerieFireSkip: vi.fn(),
    actionPendingBeaconOfHope: null,
    actionHandleBeaconOfHopeConfirm: vi.fn(),
    actionHandleBeaconOfHopeSkip: vi.fn(),
    actionPendingPassWithoutTrace: null,
    actionHandlePassWithoutTraceConfirm: vi.fn(),
    actionHandlePassWithoutTraceSkip: vi.fn(),
    actionPendingWindWalk: null,
    actionHandleWindWalkConfirm: vi.fn(),
    actionHandleWindWalkSkip: vi.fn(),
    pendingActionMetamagic: null,
    handleActionMetamagicConfirm: vi.fn(),
    handleActionMetamagicSkip: vi.fn(),
    ...overrides,
  };
}

// One row per gated picker exercised in the acceptance run.
const gatedPickers = [
  { name: 'Pass Without Trace', pending: 'actionPendingPassWithoutTrace', confirm: 'actionHandlePassWithoutTraceConfirm', skip: 'actionHandlePassWithoutTraceSkip' },
  { name: 'Wind Walk', pending: 'actionPendingWindWalk', confirm: 'actionHandleWindWalkConfirm', skip: 'actionHandleWindWalkSkip' },
  { name: 'Aid', pending: 'actionPendingAid', confirm: 'actionHandleAidConfirm', skip: 'actionHandleAidSkip' },
];

describe('CharActionSpellPopups gated picker — Escape === Skip (real modal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(gatedPickers)(
    '$name: Escape closes the open .sp-overlay picker through its Skip handler with zero confirm',
    ({ pending, confirm, skip }) => {
      const confirmFn = vi.fn();
      const skipFn = vi.fn();
      render(
        <CharActionSpellPopups
          {...createBaseProps({ [confirm]: confirmFn, [skip]: skipFn })}
          {...{ [pending]: { creatureTargets: ['Ally1', 'Ally2'], maxTargets: 3 } }}
        />
      );

      // The REAL gated picker is mounted on the .sp-overlay chrome.
      expect(document.querySelector('.sp-overlay')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(skipFn).toHaveBeenCalledTimes(1);
      expect(confirmFn).not.toHaveBeenCalled();
    }
  );

  it('Escape with no gated picker open dispatches no Skip/Confirm handler (no phantom lane)', () => {
    const skipFn = vi.fn();
    const confirmFn = vi.fn();
    render(<CharActionSpellPopups
      {...createBaseProps({
        actionHandlePassWithoutTraceSkip: skipFn,
        actionHandlePassWithoutTraceConfirm: confirmFn,
      })}
    />);
    expect(document.querySelector('.sp-overlay')).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(skipFn).not.toHaveBeenCalled();
    expect(confirmFn).not.toHaveBeenCalled();
  });
});
