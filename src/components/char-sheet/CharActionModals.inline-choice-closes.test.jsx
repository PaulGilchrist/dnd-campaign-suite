// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Host-dispatch tests for the inline choice modals InlineChoiceModals.jsx
// mounts directly under CharActionModals (no SecondaryTargetModal hop):
// - divineFuryChoice: fixed Necrotic/Radiant buttons + Skip dispatch the
//   divine-fury answer faces.
// - damageTypeChoice: 4-way routing on pendingDamage flags — the type button
//   and Skip dispatch to EXACTLY ONE handler family (generic |
//   enhancedUnarmed | damageTypeModifier | elementalStrikes); routing to the
//   wrong one silently swallows the roll.
// - featureChoice: renders the feature name/description, dispatches selection
//   and cancel.
// - flurryElementalChoice: per-strike Elemental Strikes chooser keyed on its
//   OWN modalState key (not a pipeline pause); honest strike+target copy;
//   dispatches the Flurry answer faces.
//
// Handler implementations (state clearing, dice rolling, modal close) are
// covered in useModalHandlers-damage.test.js; the CharReactions host's own
// data-driven choosers are covered in CharReactions.pauseSubclassHost.test.jsx.
// This file only verifies CharActionModals host dispatch.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// ── Minimal mocks — only what the inline choice modals need ──

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Tests ──

describe('CharActionModals — inline choice modals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('divineFuryChoice dispatches each damage type once and Skip without a type', () => {
    const handleDivineFuryDamageType = vi.fn();
    const handleDivineFurySkip = vi.fn();
    render(
      <CharActionModals
        {...createBaseProps({ handleDivineFuryDamageType, handleDivineFurySkip })}
        modalState={{ divineFuryChoice: {} }}
        setModalState={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('Necrotic'));
    fireEvent.click(screen.getByText('Radiant'));
    expect(handleDivineFuryDamageType).toHaveBeenCalledTimes(2);
    expect(handleDivineFuryDamageType).toHaveBeenNthCalledWith(1, 'Necrotic');
    expect(handleDivineFuryDamageType).toHaveBeenNthCalledWith(2, 'Radiant');

    fireEvent.click(screen.getByText('Skip'));
    expect(handleDivineFurySkip).toHaveBeenCalledTimes(1);
    // Skip must not re-dispatch a damage type.
    expect(handleDivineFuryDamageType).toHaveBeenCalledTimes(2);
  });

  // damageTypeChoice dispatches on pendingDamage flags: _attackRider → enhancedUnarmed,
  // _damageTypeModifier → damageTypeModifier, _elementalStrikes → elementalStrikes,
  // otherwise → generic. Each case pins one source branch (InlineChoiceModals.jsx);
  // only the routed-to family may fire — routing to the wrong one silently
  // swallows the roll, and a double-dispatch would double-roll. Skip routes the
  // same way and must not re-dispatch a type; the producer-supplied title
  // renders as the header (data-driven, never hardcoded).
  const dispatchCases = [
    {
      name: 'routes to generic handlers when no pendingDamage flag is set',
      pendingDamage: null,
      choice: 'handleGenericDamageTypeChoice',
      skip: 'handleGenericDamageTypeSkip',
    },
    {
      name: 'routes to enhancedUnarmed handlers when pendingDamage._attackRider is set',
      pendingDamage: { _attackRider: true },
      choice: 'handleEnhancedUnarmedChoice',
      skip: 'handleEnhancedUnarmedSkip',
    },
    {
      name: 'routes to damageTypeModifier handlers when pendingDamage._damageTypeModifier is set',
      pendingDamage: { _damageTypeModifier: { name: 'Empowered Strikes' } },
      choice: 'handleDamageTypeModifierChoice',
      skip: 'handleDamageTypeModifierSkip',
    },
    {
      // B3 (fixpass#1137): the Elemental Strikes pause carries the _elementalStrikes token.
      name: 'routes to elementalStrikes handlers when pendingDamage._elementalStrikes is set',
      pendingDamage: { _elementalStrikes: { featureName: 'Elemental Attunement', saveType: 'STR', saveDc: 15, targetName: 'Goblin' } },
      choice: 'handleElementalStrikesChoice',
      skip: 'handleElementalStrikesSkip',
    },
  ];
  const allDispatchHandlers = dispatchCases.flatMap(({ choice, skip }) => [choice, skip]);

  for (const { name, pendingDamage, choice, skip } of dispatchCases) {
    it(`damageTypeChoice ${name}`, () => {
      const handlers = Object.fromEntries(allDispatchHandlers.map((h) => [h, vi.fn()]));
      render(
        <CharActionModals
          {...createBaseProps({ ...handlers, pendingDamage })}
          modalState={{ damageTypeChoice: { title: 'Choose Damage Type', types: ['Fire', 'Cold'] } }}
          setModalState={vi.fn()}
        />
      );

      // The producer's title flows into the header — data-driven, not hardcoded.
      expect(screen.getByText('Choose Damage Type')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Fire'));
      fireEvent.click(screen.getByText('Cold'));
      expect(handlers[choice]).toHaveBeenCalledTimes(2);
      expect(handlers[choice]).toHaveBeenNthCalledWith(1, 'Fire');
      expect(handlers[choice]).toHaveBeenNthCalledWith(2, 'Cold');

      fireEvent.click(screen.getByText('Skip'));
      expect(handlers[skip]).toHaveBeenCalledTimes(1);
      // Skip must not re-dispatch a damage type.
      expect(handlers[choice]).toHaveBeenCalledTimes(2);

      for (const other of allDispatchHandlers.filter((h) => h !== choice && h !== skip)) {
        expect(handlers[other]).not.toHaveBeenCalled();
      }
    });
  }

  it('featureChoice renders the feature name and description, dispatches selection and cancel', () => {
    const handleFeatureChoiceConfirm = vi.fn();
    const handleFeatureChoiceSkip = vi.fn();
    render(
      <CharActionModals
        {...createBaseProps({ handleFeatureChoiceConfirm, handleFeatureChoiceSkip })}
        modalState={{ featureChoice: { action: { name: 'Test Feature', description: 'Test desc' }, options: ['Option A', 'Option B'] } }}
        setModalState={vi.fn()}
      />
    );

    expect(screen.getByText('Test Feature')).toBeInTheDocument();
    // Description flows through sanitizeHtml → dangerouslySetInnerHTML.
    expect(screen.getByText('Test desc')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Option B'));
    expect(handleFeatureChoiceConfirm).toHaveBeenCalledTimes(1);
    expect(handleFeatureChoiceConfirm).toHaveBeenCalledWith('Option B');

    fireEvent.click(screen.getByText('Cancel'));
    expect(handleFeatureChoiceSkip).toHaveBeenCalledTimes(1);
    // Cancel must not confirm.
    expect(handleFeatureChoiceConfirm).toHaveBeenCalledTimes(1);
  });

  // S288 (fixpass — Flurry of Blows EA per-strike extension): the Flurry
  // lane's per-strike Elemental Strikes chooser — keyed on its OWN modalState
  // key (NOT the pendingDamage-routed damageTypeChoice face: the Flurry pause
  // is not a pipeline pause). The copy names the strike + target honestly;
  // the type buttons + Skip dispatch the Flurry answer faces (the strike loop
  // awaits the answer before the strike's damage lands).
  it('flurryElementalChoice renders the per-strike EA chooser and dispatches the Flurry answer faces', () => {
    const handleFlurryElementalStrikesChoice = vi.fn();
    const handleFlurryElementalStrikesSkip = vi.fn();
    render(
      <CharActionModals
        {...createBaseProps({ handleFlurryElementalStrikesChoice, handleFlurryElementalStrikesSkip })}
        modalState={{ flurryElementalChoice: { targetName: 'Goblin', attackNumber: 2, numAttacks: 3, types: ['Fire', 'Cold'] } }}
        setModalState={vi.fn()}
      />
    );

    // The honest strike + target naming.
    expect(screen.getByText(/Strike 2 of 3 — Goblin/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fire'));
    fireEvent.click(screen.getByText('Cold'));
    expect(handleFlurryElementalStrikesChoice).toHaveBeenCalledTimes(2);
    expect(handleFlurryElementalStrikesChoice).toHaveBeenNthCalledWith(1, 'Fire');
    expect(handleFlurryElementalStrikesChoice).toHaveBeenNthCalledWith(2, 'Cold');

    fireEvent.click(screen.getByText('Skip'));
    expect(handleFlurryElementalStrikesSkip).toHaveBeenCalledTimes(1);
    // Skip must not re-dispatch a type.
    expect(handleFlurryElementalStrikesChoice).toHaveBeenCalledTimes(2);
  });
});