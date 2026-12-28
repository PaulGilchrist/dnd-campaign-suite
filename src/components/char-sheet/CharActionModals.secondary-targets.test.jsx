// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:54:13
// Wiring lane for CharActionModals secondary-target modals: verifies that each
// modalState key routes to the correct handler prop with the correct payload (and
// correct skip behavior) when mounted deep through CharActionModals → SecondaryModals.
//
// Division of lanes across the CharActionModals family:
// - Handler implementations (heals, logging, store writes): useCharActionsModalHandlers.*.test.js
// - Multi-select confirmations for other modals (Celestial Resilience, Vitality, etc.):
//   CharActionModals.target-selection-handlers.test.jsx
// - Oceanic Gift variant toggle: modals/SecondaryTargetModals.oceanicVariant.test.jsx
// - Destructive Stride async confirm/skip popups: CharActionModals.async-confirm-handlers.test.jsx
// - AttackRiderManeuverPrompt component behavior: modals/AttackRiderManeuverPrompt.test.jsx
//   (this file is the canonical home for its wiring through CharActionModals).
// - BastionOfLawModal popup-HTML payload path: CharActionModals.inline-modals.test.jsx
//   (this file owns the apply-argument construction and the close-without-apply path).
//
// Single-target modals (Bardic Inspiration, Inspiring Movement) skip
// by delegating to the confirm handler with null; selection modals (Rally, Bulwark,
// Corona, Radiance, Mantle) skip by closing via setModalState — each test asserts its
// own lane's confirm AND skip path in a single render. Trickster Blessing's skip is
// ruleset-gated (owner ruling W4(A), E1 skip→self family — 2024 keeps the
// design-confirmed self-commit, 5e refuses self) and gets its own describe below.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';
// Hoisted vi.mock below replaces this module — the import yields the mock,
// which is the assertion surface for the Bastion of Law apply construction.
import { handleApply } from '../../services/automation/handlers/class-cleric-paladin/bastionOfLawHandler.js';
import { applyTelekineticMovement } from '../../services/automation/handlers/class-sorcerer/telekineticMovementHandler.js';

// ── Mocks ──
// Minimal surface: the runtime store the mounted tree touches, the Bastion
// handler exports the module graph links against, and interactive stubs for the
// modals whose confirm/skip wiring is asserted below. Every other modal
// CharActionModals can mount is conditional on a modalState key this file never
// sets, so it never renders and needs no stub.

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-cleric-paladin/bastionOfLawHandler.js', () => ({
  // handle/handleSpendDice: services/automation/index.js links against them;
  // handleApply: the export CharActionModals wires into BastionOfLawModal.
  handle: vi.fn().mockResolvedValue(undefined),
  handleSpendDice: vi.fn().mockResolvedValue(undefined),
  handleApply: vi.fn().mockResolvedValue(undefined),
}));

// Interactive stubs — the assertion surface for the wiring under test.
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: function TestModal({ targets, onTargetSelected, onSkip }) {
    return (
      <div data-testid="secondary-target-modal">
        {targets.map((target, i) => {
          const key = target.value || target.name;
          return (
            <label key={i} data-testid={`secondary-target-${key}`} onClick={() => onTargetSelected(key)}>
              {target.label || target.name}
            </label>
          );
        })}
        <button data-testid="secondary-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/BulwarkOfForceModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm, maxTargets }) {
    return (
      <div data-testid="bulwark-of-force-modal" data-max-targets={maxTargets}>
        <button data-testid="bulwark-skip" onClick={onSkip}>Skip</button>
        <button data-testid="bulwark-confirm" onClick={() => onConfirm(['Goblin'])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/CoronaEnemySelectionModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm, creatureTargets }) {
    return (
      <div data-testid="corona-enemy-selection-modal" data-target-count={creatureTargets?.length ?? 0}>
        <button data-testid="corona-skip" onClick={onSkip}>Skip</button>
        <button data-testid="corona-confirm" onClick={() => onConfirm('Dragon')}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/RadianceOfDawnModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm, saveDc }) {
    return (
      <div data-testid="radiance-of-dawn-modal" data-save-dc={saveDc}>
        <button data-testid="radiance-skip" onClick={onSkip}>Skip</button>
        <button data-testid="radiance-confirm" onClick={() => onConfirm(['Goblin'])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/MantleOfInspirationModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm, tempHp }) {
    return (
      <div data-testid="mantle-of-inspiration-modal" data-temp-hp={tempHp}>
        <button data-testid="mantle-skip" onClick={onSkip}>Skip</button>
        <button data-testid="mantle-confirm" onClick={() => onConfirm(['Ally1'])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/CombatSuperiorityModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="combat-superiority-modal">
        <button data-testid="combat-superiority-close" onClick={onClose}>Close</button>
        <button data-testid="combat-superiority-confirm" onClick={() => onConfirm('test-superiority')}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/AttackRiderManeuverPrompt.jsx', () => ({
  default: function TestModal({ onSkip, onUse }) {
    return (
      <div data-testid="attack-rider-maneuver-prompt">
        <button data-testid="maneuver-skip" onClick={onSkip}>Skip</button>
        <button data-testid="maneuver-use" onClick={() => onUse('test-maneuver')}>Use</button>
      </div>
    );
  },
}));
vi.mock('./modals/divine/BastionOfLawModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="bastion-of-law-modal">
        <button data-testid="bastion-close" onClick={onClose}>Close</button>
        {onConfirm && <button data-testid="bastion-apply" onClick={() => onConfirm(5, 'target')}>Apply</button>}
      </div>
    );
  },
}));
vi.mock('./modals/shared/SleepShakeModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return (
      <div data-testid="sleep-shake-modal">
        <button data-testid="sleep-shake-close" onClick={onClose}>Close</button>
      </div>
    );
  },
}));
// CreatureSelectionModal stub — the assertion surface for the selection-modal
// wiring (Telekinetic Movement's target-name lane below). The two confirm
// buttons drive onConfirm with the lane's canonical entry shape (a name
// string) and the corrupt face (a nameless target object).
vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: function TestModal({ onConfirm }) {
    return (
      <div data-testid="creature-selection-modal">
        <button data-testid="creature-confirm-named" onClick={() => onConfirm(['Hero A'])}>Confirm Named</button>
        <button data-testid="creature-confirm-nameless" onClick={() => onConfirm([{ type: 'creature' }])}>Confirm Nameless</button>
      </div>
    );
  },
}));
vi.mock('../../services/automation/handlers/class-sorcerer/telekineticMovementHandler.js', () => ({
  // handle: services/automation/index.js links against it; applyTelekineticMovement:
  // the export SecondaryModals' Telekinetic Movement onConfirm wires into.
  handle: vi.fn().mockResolvedValue(undefined),
  applyTelekineticMovement: vi.fn().mockResolvedValue(undefined),
}));

// ── Tests ──

describe('CharActionModals — single-target SecondaryTargetModal wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // These modals skip by delegating to their confirm handler with null
  // (no setModalState close on skip). Trickster Blessing is NOT here —
  // its skip is ruleset-gated (owner ruling W4(A)) and pinned in its own
  // describe below.
  const cases = [
    {
      name: 'Bardic Inspiration',
      modalKey: 'bardicInspirationTargetModal',
      handlerKey: 'handleBardicInspirationConfirm',
      modalData: { creatureTargets: [{ name: 'Ally1' }, { name: 'Ally2' }], dieSize: 8 },
    },
    {
      name: 'Inspiring Movement',
      modalKey: 'inspiringMovementAllyModal',
      handlerKey: 'handleInspiringMovementConfirm',
      modalData: { creatureTargets: [{ name: 'Ally1' }, { name: 'Ally2' }] },
    },
  ];

  for (const { name, modalKey, handlerKey, modalData } of cases) {
    it(`${name}: target click invokes ${handlerKey} with the target name; skip invokes it with null`, () => {
      const handler = vi.fn();
      const setModalState = vi.fn();
      render(<CharActionModals
        {...createBaseProps({ [handlerKey]: handler })}
        modalState={{ [modalKey]: modalData }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('secondary-target-Ally2'));
      expect(handler).toHaveBeenCalledWith('Ally2');

      fireEvent.click(screen.getByTestId('secondary-skip'));
      expect(handler).toHaveBeenNthCalledWith(2, null);
      expect(handler).toHaveBeenCalledTimes(2);
      expect(setModalState).not.toHaveBeenCalled();
    });
  }
});

describe('CharActionModals — Trickster Blessing skip routing (owner ruling W4(A), E1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // The raw skip→self face is no longer raw (W4(A): DESIGN confirmed + riders).
  // The ruleset gate decides the door: 2024 keeps the design-confirmed
  // self-commit (the confirm handler with null — the HoH-idiom relabeled
  // `Grant to self` door; the face itself is pinned in
  // modals/SecondaryTargetModals.tricksterSkip.test.jsx); 5e refuses self ("a
  // willing creature other than yourself") — the door degrades to the
  // zero-write close. This wiring lane pins the routing through the def; the
  // fixture WITHOUT playerStats is the fail-closed 5e default (is2024 reads
  // '5e' when the rules field is absent).
  const renderTrickster = (modalData) => {
    const handler = vi.fn();
    const setModalState = vi.fn();
    render(<CharActionModals
      {...createBaseProps({ handleTricksterBlessingConfirm: handler })}
      modalState={{ tricksterBlessingModal: modalData }}
      setModalState={setModalState}
    />);
    return { handler, setModalState };
  };

  it('5e (no playerStats — fail-closed default): skip closes zero-write; the self-commit never runs', () => {
    const { handler, setModalState } = renderTrickster({ creatureTargets: [{ name: 'Ally1' }, { name: 'Ally2' }] });

    fireEvent.click(screen.getByTestId('secondary-target-Ally2'));
    expect(handler).toHaveBeenCalledWith('Ally2');

    fireEvent.click(screen.getByTestId('secondary-skip'));
    expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('2024: skip routes the design-confirmed self-commit — the handler with null', () => {
    const { handler, setModalState } = renderTrickster({
      creatureTargets: [{ name: 'Ally1' }, { name: 'Ally2' }],
      playerStats: { name: 'Test Character', rules: '2024' },
    });

    fireEvent.click(screen.getByTestId('secondary-target-Ally2'));
    expect(handler).toHaveBeenCalledWith('Ally2');

    fireEvent.click(screen.getByTestId('secondary-skip'));
    expect(handler).toHaveBeenNthCalledWith(2, null);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(setModalState).not.toHaveBeenCalled();
  });
});

describe('CharActionModals — selection modal confirm and skip wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Confirm routes to the feature handler with the modal payload;
  // skip closes the modal via setModalState without invoking the handler.
  // passThrough (when set) pins that the feature-critical modalState field
  // reaches the modal component — the other half of the wiring contract.
  const cases = [
    {
      name: 'Rally',
      modalKey: 'rallyChoiceModal',
      handlerKey: 'handleRallyChoiceConfirm',
      modalData: { allyOptions: [{ name: 'Ally1' }], description: 'Test' },
      confirmTestId: 'secondary-target-Ally1',
      skipTestId: 'secondary-skip',
      expectedConfirmArgs: ['Ally1', expect.objectContaining({ allyOptions: [{ name: 'Ally1' }], description: 'Test' })],
      // Rally's payload pass-through is asserted by expectedConfirmArgs above.
    },
    {
      name: 'Bulwark of Force',
      modalKey: 'bulwarkOfForceModal',
      handlerKey: 'handleBulwarkOfForceConfirm',
      modalData: { creatureTargets: [{ name: 'Goblin' }], maxTargets: 3 },
      confirmTestId: 'bulwark-confirm',
      skipTestId: 'bulwark-skip',
      expectedConfirmArgs: [['Goblin']],
      passThrough: ['bulwark-of-force-modal', 'data-max-targets', '3'],
    },
    {
      name: 'Corona of Enemies',
      modalKey: 'coronaEnemySelectionModal',
      handlerKey: 'handleCoronaEnemySelectionConfirm',
      modalData: { creatureTargets: [{ name: 'Dragon' }] },
      confirmTestId: 'corona-confirm',
      skipTestId: 'corona-skip',
      expectedConfirmArgs: ['Dragon'],
      passThrough: ['corona-enemy-selection-modal', 'data-target-count', '1'],
    },
    {
      name: 'Radiance of Dawn',
      modalKey: 'radianceOfDawnModal',
      handlerKey: 'handleRadianceOfDawnConfirm',
      modalData: { creatureTargets: [{ name: 'Goblin' }], saveType: 'Dex', saveDc: 15, damageExpression: '3d10', damageType: 'Radiant', rangeFeet: 15 },
      confirmTestId: 'radiance-confirm',
      skipTestId: 'radiance-skip',
      expectedConfirmArgs: [['Goblin']],
      passThrough: ['radiance-of-dawn-modal', 'data-save-dc', '15'],
    },
    {
      name: 'Mantle of Inspiration',
      modalKey: 'mantleOfInspirationTarget',
      handlerKey: 'handleMantleOfInspirationConfirm',
      modalData: { creatureTargets: [{ name: 'Ally1' }], tempHp: 5, dieRoll: 4, bardicDieSize: 6, maxTargets: 3 },
      confirmTestId: 'mantle-confirm',
      skipTestId: 'mantle-skip',
      expectedConfirmArgs: [['Ally1']],
      passThrough: ['mantle-of-inspiration-modal', 'data-temp-hp', '5'],
    },
  ];

  for (const { name, modalKey, handlerKey, modalData, confirmTestId, skipTestId, expectedConfirmArgs, passThrough } of cases) {
    it(`${name}: confirm invokes ${handlerKey} with the payload; skip closes without invoking it`, () => {
      const handler = vi.fn();
      const setModalState = vi.fn();
      render(<CharActionModals
        {...createBaseProps({ [handlerKey]: handler })}
        modalState={{ [modalKey]: modalData }}
        setModalState={setModalState}
      />);

      if (passThrough) {
        const [modalTestId, attr, value] = passThrough;
        expect(screen.getByTestId(modalTestId)).toHaveAttribute(attr, value);
      }

      fireEvent.click(screen.getByTestId(confirmTestId));
      expect(handler).toHaveBeenCalledWith(...expectedConfirmArgs);

      fireEvent.click(screen.getByTestId(skipTestId));
      expect(setModalState).toHaveBeenCalledWith({ [modalKey]: null });
      expect(handler).toHaveBeenCalledTimes(1);
    });
  }
});

describe('CharActionModals — Combat Superiority & Attack Rider Maneuver wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Combat Superiority: confirm routes to handleCombatSuperiorityConfirm; close clears the modal', () => {
    const handleCombatSuperiorityConfirm = vi.fn();
    const setCombatSuperiorityModal = vi.fn();
    render(<CharActionModals
      {...createBaseProps({ handleCombatSuperiorityConfirm })}
      combatSuperiorityModal={{ name: 'Trip Attack' }}
      setCombatSuperiorityModal={setCombatSuperiorityModal}
    />);

    fireEvent.click(screen.getByTestId('combat-superiority-confirm'));
    expect(handleCombatSuperiorityConfirm).toHaveBeenCalledWith('test-superiority');
    expect(setCombatSuperiorityModal).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('combat-superiority-close'));
    expect(setCombatSuperiorityModal).toHaveBeenCalledWith(null);
    expect(handleCombatSuperiorityConfirm).toHaveBeenCalledTimes(1);
  });

  it('Attack Rider Maneuver Prompt: use and skip route to their own handlers', () => {
    const handleAttackRiderManeuverUse = vi.fn();
    const handleAttackRiderManeuverSkip = vi.fn();
    render(<CharActionModals
      {...createBaseProps({ handleAttackRiderManeuverUse, handleAttackRiderManeuverSkip })}
      modalState={{ attackRiderManeuverPrompt: { maneuvers: [{ name: 'Parry' }], attack: {}, isMiss: false } }}
      setModalState={vi.fn()}
    />);

    fireEvent.click(screen.getByTestId('maneuver-use'));
    expect(handleAttackRiderManeuverUse).toHaveBeenCalledWith('test-maneuver');
    expect(handleAttackRiderManeuverSkip).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('maneuver-skip'));
    expect(handleAttackRiderManeuverSkip).toHaveBeenCalledTimes(1);
  });
});

describe('CharActionModals — Bastion of Law routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('apply routes to handleApply then dismisses; close dismisses without applying', async () => {
    const setModalState = vi.fn();
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{ bastionOfLawModal: { featureName: 'Bastion of Law', auto: {} } }}
      setModalState={setModalState}
    />);

    fireEvent.click(screen.getByTestId('bastion-apply'));
    // The action is CONSTRUCTED from the payload: { name: featureName, automation: auto }.
    expect(handleApply).toHaveBeenCalledWith(
      { name: 'Bastion of Law', automation: {} },
      expect.objectContaining({ name: 'Test Character' }),
      'test-campaign',
      5,
      'target',
    );
    // Apply dismisses asynchronously once handleApply resolves.
    await waitFor(() => expect(setModalState).toHaveBeenCalledWith({ bastionOfLawModal: null }));

    fireEvent.click(screen.getByTestId('bastion-close'));
    expect(setModalState).toHaveBeenCalledTimes(2);
    expect(setModalState).toHaveBeenLastCalledWith({ bastionOfLawModal: null });
    // Close never invokes the apply handler.
    expect(handleApply).toHaveBeenCalledTimes(1);
  });
});

describe('CharActionModals — Sleep shake door mount (Q5-C, 2026-11-29)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('modalState.sleepShakeModal mounts SleepShakeModal and its close nulls exactly that key', () => {
    const setModalState = vi.fn();
    const payload = {
      attackerName: 'Test Character',
      campaignName: 'test-campaign',
      targets: ['Goblin'],
      rangeFeet: 5,
      featureName: 'Shake Awake',
    };
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{ sleepShakeModal: payload }}
      setModalState={setModalState}
    />);

    // The key routes through SecondaryModals to the mount (CLA-384/MN-016 class:
    // an unregistered chooser silently drops — here the modal must be present).
    expect(screen.getByTestId('sleep-shake-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('sleep-shake-close'));
    expect(setModalState).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledWith({ sleepShakeModal: null });
  });
});

// Object-leak family (Class C family-extension — #2's proven shape): the
// Telekinetic Movement target identity lane keys every runtime write by
// targetName, and the selection lane's canonical entry IS the name string.
// The old `selected[0]?.name || selected[0]` fallback leaked a nameless
// target's raw object as the target name (the truthiness guard never caught
// it — objects are truthy).
describe('CharActionModals — Telekinetic Movement target-name wiring (object-leak family)', () => {
  const telekineticModalState = {
    telekineticMovementModal: {
      action: {},
      playerStats: { name: 'Test Character' },
      campaignName: 'test-campaign',
      creatureTargets: [{ name: 'Hero A' }],
      rangeFt: 30,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('a named selection dispatches applyTelekineticMovement with the name string', async () => {
    render(<CharActionModals {...createBaseProps()} modalState={telekineticModalState} />);

    fireEvent.click(screen.getByTestId('creature-confirm-named'));
    await waitFor(() => expect(applyTelekineticMovement)
      .toHaveBeenCalledWith({}, { name: 'Test Character' }, 'test-campaign', 'Hero A'));
  });

  it('a selection without a usable name is loudly refused — the move never fires under a fabricated identity', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<CharActionModals {...createBaseProps()} modalState={telekineticModalState} />);

    fireEvent.click(screen.getByTestId('creature-confirm-nameless'));
    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Telekinetic Movement refused'),
      { type: 'creature' },
    ));
    expect(applyTelekineticMovement).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
