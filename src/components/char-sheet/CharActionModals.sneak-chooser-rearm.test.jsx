// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Regression ledger — bug-sheet-nick-mastery-hit-drops-damage-stage: the
// second+ Devious Strikes cycle within one tab load silently dropped the
// chooser AND the damage stage. Machine cause: the cycle-1 close forwarded
// { attackRiderModal: null } into the spell-modal mirror (spellModalState),
// which merges last; the cycle-2 pipeline opens the chooser only in
// modalState, so a plain spread produced null, the chooser never mounted,
// and the pipeline stayed paused at cunningStrike (✓ HIT, zero damage, zero
// feedback, sneak latch unconsumed). Only a page reload (fresh mirror) recovered.
//
// This single test is the HOST-LEVEL pin for the fix: it is the only test in
// the suite that fails if CharActionModals stops routing through
// mergeModalStates (e.g. regresses to a plain spread) — the merge-rule unit
// tests pass regardless of host wiring, and the rendering tests' collision
// cases are plain-spread-compatible.
//
// Lane map (do not duplicate here):
// - Merge rule itself (incl. both-channels-null close, spell-open precedence)
//   → modalStateMerge.test.js
// - Open-collision precedence for NON-null payloads + empty-host render →
//   CharActionModals.rendering.test.jsx
// - Close → resume pipeline once + decline latch (channel provenance is
//   irrelevant once merged) → CharActionModals.cunningStrike-resume.test.jsx
// - Pipeline pause/resume damage math + latch stamps → useAttackDamageResolution.cunningStrikeResume.test.js
// - Cycle-1 → cycle-2 chooser re-offer + sneak latch honesty at the pipeline seam →
//   useAttackDamageResolution.sneak-cycle-rearm.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// Minimal mock set — only what the mount path touches (mirrors
// CharActionModals.rendering.test.jsx): the mounted modal stub (surfacing the
// payload it receives), the runtime store, and getCombatContext (fetched in
// the mount effect when no combat summary is cached).
vi.mock('./modals/shared/AttackRiderModal.jsx', () => ({
  default: function TestModal({ action, targetName, onClose }) {
    return (
      <div data-testid="attack-rider-modal">
        <span>{action?.name}</span>
        <span>{targetName}</span>
        <button data-testid="attack-rider-close" onClick={onClose}>Done</button>
      </div>
    );
  },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
}));

describe('CharActionModals — cycle-2 Devious Strikes chooser re-arms past a leaked close (sneak-cycle degradation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mounts the chooser with its attack-channel payload when only modalState carries it and the spell mirror holds the stale cycle-1 close-null', () => {
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{
        attackRiderModal: {
          action: { name: 'Devious Strikes' },
          playerStats: { name: 'EvasiveFighter' },
          campaignName: 'test-campaign',
          targetName: 'ElderPaladin',
        },
      }}
      spellModalState={{ attackRiderModal: null }}
    />);

    // The chooser mounts from the merged state — the stale spell-channel
    // close-null does not veto the live attack-channel open — and it receives
    // the cycle-2 payload (not a stale or empty one).
    const modal = screen.getByTestId('attack-rider-modal');
    expect(modal).toHaveTextContent('Devious Strikes');
    expect(modal).toHaveTextContent('ElderPaladin');
  });
});