// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-17
// RadianceOfDawnModal — thin wrapper over shared/CreatureSelectionModal.jsx.
// Caller/mount: CharActionModals.SecondaryModals.jsx (EnemySelectionModals) renders
// it from modalState.radianceOfDawnModal, forwarding rules={playerStats.rules}.
// Seam owners (not exercised here):
//   - confirm handler: useCharActionsModalHandlers.js handleRadianceOfDawnConfirm →
//     services/automation/handlers/class-cleric-paladin/radianceOfDawnHandler.js
//     (own tests: radianceOfDawnHandler.test.js,
//     useCharActionsModalHandlers.areaEffects.test.js)
//   - selection toggles, confirm gating, skip: shared/CreatureSelectionModal.test.jsx
// This file pins only the wrapper contract: the ruleset-dependent success-save note
// (fixpass#407 — the 5e disk row promises HALF damage on a successful save; the 2024
// row carries no half clause, so its no-damage face stays) and the dynamic saveType
// description face. BulwarkOfForceModal.test.jsx idiom (mock the picker, assert the
// forwarded props by exact string).
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RadianceOfDawnModal from './RadianceOfDawnModal.jsx';

// Minimal stub: this lane pins copy faces, not picker behavior.
vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
  default: vi.fn(function CreatureSelectionModalStub(props) {
    return <div data-testid="creature-selection-modal">{props.title}</div>;
  }),
}));

import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';

function makeProps(overrides) {
  return {
    creatureTargets: [{ name: 'Goblin', type: 'monster', currentHp: 7, maxHp: 7 }],
    saveType: 'CON',
    saveDc: 15,
    damageExpression: '3d10',
    damageType: 'Radiant',
    rangeFeet: 15,
    onConfirm: vi.fn(),
    onSkip: vi.fn(),
    ...(overrides || {}),
  };
}

function childProps() {
  const calls = vi.mocked(CreatureSelectionModal).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][0];
}

afterEach(() => {
  vi.mocked(CreatureSelectionModal).mockReset();
});

describe('RadianceOfDawnModal', () => {
  it('5e rules: the success clause promises HALF damage (the 5e disk-row canon), failed-save clause unchanged', () => {
    render(<RadianceOfDawnModal {...makeProps({ rules: '5e' })} />);
    expect(childProps().note).toBe(
      'On a failed save, target takes 3d10 Radiant damage. On a successful save, target takes half damage.'
    );
  });

  it('2024 rules: the success clause keeps the no-damage face (the 2024 row carries no half clause)', () => {
    render(<RadianceOfDawnModal {...makeProps({ rules: '2024' })} />);
    expect(childProps().note).toBe(
      'On a failed save, target takes 3d10 Radiant damage. On a successful save, target takes no damage.'
    );
  });

  it('undefined rules: renders the half clause — rulesFactory defaults a missing rules field to 5e, so undefined MEANS 5e here', () => {
    // WHY: rulesFactory.js resolves playerSummary.rules || '5e', and the handler's
    // dcSuccess idiom treats anything that is not '2024' as 'half' — an undefined
    // rules post-wiring can only mean the 5e face.
    render(<RadianceOfDawnModal {...makeProps()} />);
    expect(childProps().note).toBe(
      'On a failed save, target takes 3d10 Radiant damage. On a successful save, target takes half damage.'
    );
  });

  it('renders the dynamic saveType verbatim inside the description label (the #405-adjacent face)', () => {
    render(<RadianceOfDawnModal {...makeProps({ rules: '5e', saveType: 'CON' })} />);
    expect(childProps().description).toBe(
      'Select creatures within 15 feet. Each must make a <strong>CON</strong> saving throw (DC 15).'
    );
  });
});