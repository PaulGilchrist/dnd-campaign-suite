// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Rendering tests for CharActionModals.jsx — the host that merges two modal
// state sources (modalState + spellModalState) and wires derived props into
// the modals it mounts.
//
// Scope — behaviors unique to this file:
// - Empty fragment when no modals are active (host smoke test; the
//   sneak-chooser-rearm lane map assigns "empty-host render" here).
// - mergedModalState: modals supplied only via spellModalState must mount,
//   and spellModalState must win collisions with modalState. Nothing else in
//   the suite seeds spellModalState with a LIVE payload (modal-closes-3
//   closes one seeded via modalState), so without these tests a merge that
//   dropped spellModalState entirely — or inverted the precedence — would
//   leave every sibling test green. The merge RULE itself lives in
//   modalStateMerge.js: unit rules → modalStateMerge.test.js; the
//   stale-close-null re-arm routing → sneak-chooser-rearm.test.jsx (the
//   collision cases here are plain-spread-compatible by design).
// - isMoonlightStepTeleport derivation on the TeleportModal host wiring
//   (TeleportModal.test.jsx covers the flag inside the modal, not this
//   host's derivation from the action payload; the positive case rides on
//   the collision test below since the winning spell-side payload is the
//   moonlight one, and the negative case is its own test — an always-true
//   derivation would pass the collision test alone).
// - Flurry-of-Blows props mapping (F32, fixpass#978): the host's
//   numAttacks → totalAttacks pass-through into FlurryOfBlowsTargetPopup
//   (mounted from CharActionModals.SecondaryModals.jsx), plus the
//   creatureTargets/currentTargetName routes. fixpass#975/F31 deleted the
//   old `|| 3` fabrication tail, so the mapping is total; the mocked popup
//   echoes all three routed props to pin it (a mis-keyed creatureTargets —
//   the popup's target list — is pinned nowhere else). The popup's own
//   "2 Attacks" pluralization is covered by FlurryOfBlowsTargetPopup.test.jsx.
//
// Close, handler, selection, and resume behaviors are covered by the other
// CharActionModals.*.test.jsx files (see their headers for the coverage map).
//
// NOTE: vi.mock() is hoisted to the top of the file by Vitest, so all mock
// factories must be defined inline (no references to top-level variables).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// ── Mocks (only components mounted by these tests + infrastructure) ──

vi.mock('./modals/WildMagicSurgeModal.jsx', () => ({
  default: function TestModal() {
    return <div data-testid="wild-magic-surge-modal" />;
  },
}));
vi.mock('./modals/TeleportModal.jsx', () => ({
  default: function TestModal({ isMoonlightStep }) {
    return <div data-testid="teleport-modal">isMoonlightStep={String(isMoonlightStep)}</div>;
  },
}));
// Flurry popup: default-export-only module (sibling idiom:
// CharActionModals.target-selection-handlers.test.jsx /
// CharActionModals.async-confirm-handlers.test.jsx) — this echo factory
// renders the host's props-mapping face only.
vi.mock('./popups/FlurryOfBlowsTargetPopup.jsx', () => ({
  default: function TestModal({ totalAttacks, creatureTargets, currentTargetName }) {
    return (
      <div data-testid="flurry-of-blows-popup">
        <span>totalAttacks={String(totalAttacks)}</span>
        <span>creatureTargets={JSON.stringify(creatureTargets)}</span>
        <span>currentTargetName={String(currentTargetName)}</span>
      </div>
    );
  },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue(null),
}));

// ── Fixtures ──

const plainTeleport = { action: { name: 'Teleport', automation: { type: 'teleport' } } };
const moonlightTeleport = {
  action: { name: 'Moonlight Step', automation: { type: 'teleport', effect: 'moonlight_step_teleport' } },
};
const surgePayload = { surgeTable: [], mode: 'roll' };
// Real producer shape (bonusAttacksHandler.handle — the SOLE writer of this
// modal payload): positive-integer numAttacks + the target list.
const flurryPayload = { numAttacks: 2, creatureTargets: ['Goblin'], currentTargetName: 'Goblin' };

// ── Tests ──

describe('CharActionModals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty fragment when no modal props are set', () => {
    const { container } = render(<CharActionModals {...createBaseProps()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('mounts modals supplied only via spellModalState, and spell state wins collisions with modalState', () => {
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{ teleportModal: plainTeleport }}
      spellModalState={{ teleportModal: moonlightTeleport, wildMagicSurgeModal: surgePayload }}
      setSpellModalState={vi.fn()}
    />);

    // spell-only modal mounts via the merge
    expect(screen.getByTestId('wild-magic-surge-modal')).toBeInTheDocument();
    // collision: spell-side payload wins (moonlight flag proves it is the
    // spellModalState teleport, not the plain modalState one), mounted once
    const teleports = screen.getAllByTestId('teleport-modal');
    expect(teleports).toHaveLength(1);
    expect(teleports[0]).toHaveTextContent('isMoonlightStep=true');
  });

  it('renders a plain modalState teleport without the moonlight flag', () => {
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{ teleportModal: plainTeleport }}
    />);

    expect(screen.getByTestId('teleport-modal')).toHaveTextContent('isMoonlightStep=false');
  });

  it('maps the full flurryOfBlowsModal payload through to the Flurry popup props', () => {
    render(<CharActionModals
      {...createBaseProps()}
      modalState={{ flurryOfBlowsModal: flurryPayload }}
    />);

    const popup = screen.getByTestId('flurry-of-blows-popup');
    // F32 pin: the `|| 3` fabrication tail is gone (fixpass#975/F31, behind
    // #973's validate-first guard) — numAttacks: 2 must arrive at the popup
    // as totalAttacks=2; a re-fabricated or mis-keyed mapping would echo a
    // different value (or undefined).
    expect(popup).toHaveTextContent('totalAttacks=2');
    // The other two routed props are total pass-throughs (SecondaryModals
    // :900-902); a mis-keyed creatureTargets would silently empty the
    // popup's target list and is pinned nowhere else.
    expect(popup).toHaveTextContent('creatureTargets=["Goblin"]');
    expect(popup).toHaveTextContent('currentTargetName=Goblin');
  });
});
