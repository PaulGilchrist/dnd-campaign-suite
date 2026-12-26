// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Dialog-semantics pin for HealingPoolModal: both top-level shells borrow
// .short-rest-modal for a NON-rest flow, so each must carry the ShortRestModal
// tier (bc409413d): role="dialog" + aria-modal="true" + aria-labelledby → its
// visible heading. This keeps a [role=dialog]-by-class probe honest on the
// .short-rest-modal lane. Button behavior (Done/Escape → onClose, zero writes)
// and picker Skip navigation are owned by the stronger close-plumbing /
// target-selection suites in HealingPoolModal.test.jsx — not re-pinned here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import HealingPoolModal from './HealingPoolModal.jsx';

// Mock set mirrors HealingPoolModal.test.jsx (BASE lane) for the loaded
// render graph (HealingPoolModal.jsx + the real SecondaryTargetModal).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  addStorageChangeListener: vi.fn(() => () => {}),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../hooks/runtime/useTrackedResource.js', () => ({
  default: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: vi.fn((n) => n?.toLowerCase().trim()) },
}));

vi.mock('../../../../services/combat/conditions/conditionUtils.js', () => ({
  CONDITIONS: [{ key: 'blinded', label: 'Blinded' }],
}));

import useTrackedResource from '../../../../hooks/runtime/useTrackedResource.js';

function setupPool(current = 15, max = 20) {
  useTrackedResource.mockReturnValue({
    current: current,
    max: max,
    update: vi.fn(),
  });
}

function makeProps(overrides = {}) {
  return {
    playerStats: { name: 'Paladin1', level: 3, hitPoints: 40, abilities: { CHA: 14 } },
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    ...overrides,
  };
}

// Exactly one dialog root exists, it IS the borrowed .short-rest-modal shell,
// and its accessible name resolves via aria-labelledby → a VISIBLE heading
// inside the shell (never a hidden or foreign node). Returns the heading so
// callers can pin what text labels the dialog.
function expectDialogTier(nameMatcher) {
  const dialogs = document.querySelectorAll('[role="dialog"]');
  expect(dialogs).toHaveLength(1);
  const shell = dialogs[0];
  expect(shell.classList.contains('short-rest-modal')).toBe(true);
  expect(shell.getAttribute('aria-modal')).toBe('true');
  const labelledBy = shell.getAttribute('aria-labelledby');
  expect(labelledBy).toBeTruthy();
  const heading = document.getElementById(labelledBy);
  expect(heading).not.toBeNull();
  expect(shell.contains(heading)).toBe(true);
  expect(heading).toBeVisible();
  expect(screen.getByRole('dialog', { name: nameMatcher })).toBe(shell);
  return heading;
}

describe('HealingPoolModal dialog semantics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupPool();
  });

  it('main surface: the borrowed shell is the live [role="dialog"] labelled by the visible feature heading', () => {
    render(<HealingPoolModal {...makeProps()} />);
    // No await needed: the shell + aria-labelledby heading render
    // unconditionally on first paint (the loading row swaps only the body),
    // so the tier contract is synchronous and deterministic.
    const heading = expectDialogTier(/Lay On Hands/);
    expect(heading).toHaveTextContent('Lay On Hands');
  });

  it('target-picker surface: the borrowed shell is the live [role="dialog"] labelled by the visible picker title', () => {
    render(
      <HealingPoolModal
        {...makeProps({
          creatureTargets: [
            { name: 'Paladin1', type: 'player', currentHp: 15, maxHp: 40 },
            { name: 'Orc Warrior', type: 'npc', currentHp: 15, maxHp: 30 },
          ],
        })}
      />
    );
    const heading = expectDialogTier(/Choose target for Lay On Hands/);
    expect(heading).toHaveTextContent('Choose target for Lay On Hands');
  });
});