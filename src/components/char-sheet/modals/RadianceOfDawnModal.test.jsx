// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:10:14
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
// row carries no half clause, so its no-damage face stays), the dynamic saveType
// description face, and the picker wiring forward (targets/onConfirm/onSkip — the
// CharActionModals suites mock this modal out, so nothing else catches a dropped
// forward). BulwarkOfForceModal.test.jsx idiom (mock the picker, assert the
// forwarded props by exact string).
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RadianceOfDawnModal from './RadianceOfDawnModal.jsx';

// Minimal stub: this lane pins copy faces and forwarded wiring, not picker behavior.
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
  it('5e rules — and undefined, which rulesFactory resolves to 5e — promise HALF damage on a successful save (the 5e disk-row canon)', () => {
    // WHY: rulesFactory.js resolves playerSummary.rules || '5e', and the handler's
    // dcSuccess idiom treats anything that is not '2024' as 'half' — an undefined
    // rules post-wiring can only mean the 5e face.
    const halfNote =
      'On a failed save, target takes 3d10 Radiant damage. On a successful save, target takes half damage.';
    render(<RadianceOfDawnModal {...makeProps({ rules: '5e' })} />);
    expect(childProps().note).toBe(halfNote);
    vi.mocked(CreatureSelectionModal).mockReset();
    render(<RadianceOfDawnModal {...makeProps()} />);
    expect(childProps().note).toBe(halfNote);
  });

  it('2024 rules: the success clause keeps the no-damage face (the 2024 row carries no half clause)', () => {
    render(<RadianceOfDawnModal {...makeProps({ rules: '2024' })} />);
    expect(childProps().note).toBe(
      'On a failed save, target takes 3d10 Radiant damage. On a successful save, target takes no damage.'
    );
  });

  it('renders the dynamic saveType description and forwards the picker wiring (targets, onConfirm, onSkip)', () => {
    const props = makeProps({ rules: '5e' });
    render(<RadianceOfDawnModal {...props} />);
    const forwarded = childProps();
    expect(forwarded.description).toBe(
      'Select creatures within 15 feet. Each must make a <strong>CON</strong> saving throw (DC 15).'
    );
    expect(forwarded.targets).toBe(props.creatureTargets);
    expect(forwarded.onConfirm).toBe(props.onConfirm);
    expect(forwarded.onSkip).toBe(props.onSkip);
  });
});
