// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression pin for the 2026-10-30 overlay-targeted AoE picker bug: casting an
// area spell (repro: Fireball, sheet lane) while the caster's combatSummary
// target was armed to `overlay-<id>` opened the fully-generic picker with ZERO
// auto-selection, because SaveAttackAoeModal omitted campaignName/attackerName/
// rangeFt from its fallback <CreatureSelectionModal> — the effect that performs
// the overlay hit-test (getCurrentOverlayTarget → getCreaturesInsideOverlay)
// early-returns without them. The real cs resolution lives INSIDE that effect,
// so the product payload shape (playerStats WITHOUT a targetName field) must
// still auto-select: these tests never set playerStats.targetName.
//
// Owned here (not duplicated in siblings):
//   1. armed overlay → creatures inside are pre-selected, outside ones are not,
//      with the FULL prop-threading contract in one pin: the lookups are keyed
//      by the payload's campaignName + caster name and the spell range threads
//      in as rangeFt (the exact wiring the bug starved — all three props);
//   2. untargeted cast (getCurrentOverlayTarget → null) runs no inside lookup,
//      auto-selects nothing, and leaves the CTA disabled at (0).
// Owned elsewhere: badge rendering (status class + shape) →
// CreatureSelectionModal.test.jsx; distanceBadgeText copy →
// services/maps/spellOverlayService.test.js; the base-branch lane
// (isOverlayTargeted && activeOverlay) → SaveAttackAoeModal.overlay.test.jsx;
// the picker's branch-matrix fallback + chrome → overlay.test.jsx /
// creature-selection.test.jsx.

import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (data seams only — mirror overlay.test.jsx) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterEvasion: vi.fn(),
  computeDamageAfterResistancesWithDetails: vi.fn(),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Goblin B', type: 'npc', currentHp: 3, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// ── spellOverlayService: mock ONLY the three async lookups the picker effect
// performs; distanceBadgeText stays REAL (rendered row copy). ──

const mockGetCurrentOverlayTarget = vi.fn();
const mockGetCreaturesInsideOverlay = vi.fn();
const mockGetTargetMapStatuses = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getCurrentOverlayTarget: (...args) => mockGetCurrentOverlayTarget(...args),
    getCreaturesInsideOverlay: (...args) => mockGetCreaturesInsideOverlay(...args),
    getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
  };
});

// ── Fixtures ──

const coneOverlay = { id: 'cone-1', shape: 'cone', startGridX: 14, startGridY: 9, angle: 0, coneAngle: 53, distanceFt: 60 };

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  // Product payload shape (savePath.js / saveAttackHandler.js builders): the raw
  // sheet playerStats — NO targetName field. The picker effect must resolve the
  // armed cs target itself from campaignName + attacker name.
  playerStats: { name: 'Cleric1', level: 12 },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  activeOverlay: coneOverlay,
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...overrides };
}

// Every picker target name (the combatSummary roster above) — the argument the
// host's eligibleTargets hand the picker effect's lookups.
const ALL_NAMES = ['Goblin A', 'Goblin B', 'Player One'];

function rowFor(name) {
  return [...document.querySelectorAll('.secondary-target-row')]
    .find(row => row.textContent.includes(name));
}

function checkboxFor(name) {
  return rowFor(name).querySelector('input[type="checkbox"]');
}

// ── Tests ──

describe('SaveAttackAoeModal - overlay-aware fallback picker (auto-select wiring)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentOverlayTarget.mockResolvedValue(null);
    mockGetCreaturesInsideOverlay.mockResolvedValue([]);
    mockGetTargetMapStatuses.mockResolvedValue(null);
  });

  it('pre-selects creatures inside the armed overlay (outside unchecked) and threads campaignName + caster + rangeFt into the lookups', async () => {
    mockGetCurrentOverlayTarget.mockResolvedValue(coneOverlay);
    mockGetCreaturesInsideOverlay.mockResolvedValue(['Goblin A']);

    render(<SaveAttackAoeModal {...makeProps()} />);

    // The exact prop-threading the bug starved, pinned in ONE waitFor: the
    // effect keys the overlay lookup by the payload campaignName + caster name
    // over every picker target, and threads the spell range (range: 20) in as
    // rangeFt. Grouped because each call awaits the previous mock's resolution.
    await waitFor(() => {
      expect(mockGetCurrentOverlayTarget).toHaveBeenCalledWith('test-campaign', 'Cleric1');
      expect(mockGetCreaturesInsideOverlay).toHaveBeenCalledWith('test-campaign', coneOverlay, ALL_NAMES);
      expect(mockGetTargetMapStatuses).toHaveBeenCalledWith('test-campaign', 'Cleric1', ALL_NAMES, 20);
    });

    await waitFor(() => {
      expect(checkboxFor('Goblin A')).toBeChecked();
      expect(checkboxFor('Goblin B')).not.toBeChecked();
      expect(checkboxFor('Player One')).not.toBeChecked();
    });
    expect(screen.getByRole('button', { name: /Fireball \(1\)/ })).not.toBeDisabled();
  });

  it('untargeted cast (no overlay resolved) runs no inside lookup, auto-selects nothing, and disables the CTA', async () => {
    render(<SaveAttackAoeModal {...makeProps()} />);

    // getTargetMapStatuses is the effect's FINAL step: once it fires, the
    // overlay branch has fully evaluated, so the inside lookup's absence is
    // race-free — a "not called" checked mid-flight could pass a mutant that
    // calls it after the check.
    await waitFor(() => expect(mockGetTargetMapStatuses).toHaveBeenCalledWith('test-campaign', 'Cleric1', ALL_NAMES, 20));
    expect(mockGetCurrentOverlayTarget).toHaveBeenCalledWith('test-campaign', 'Cleric1');
    expect(mockGetCreaturesInsideOverlay).not.toHaveBeenCalled();
    for (const name of ALL_NAMES) {
      expect(checkboxFor(name)).not.toBeChecked();
    }
    expect(screen.getByRole('button', { name: /Fireball \(0\)/ })).toBeDisabled();
  });
});