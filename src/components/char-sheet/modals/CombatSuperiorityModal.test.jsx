// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CombatSuperiorityModal — BASE lane. Owns the selection-mode initial-render
// contract (Select header + unknown-seed instruction + counter + fresh-unchecked
// full set + disabled confirm), the known-seed instruction/Clear-reveal, the
// canonical toggle/cap/re-open cycle, Clear-re-emits-empty on a fresh instance,
// Cancel→onClose in the Select view, and the committed-latch family
// (fixpass#511) on both dispatch legs.
//
// Ownership map (siblings own the rest — do NOT re-test here):
// .runtime.test.jsx ... dice gating (runtime value / _trackedResources fallback /
//                       anonymous short-circuit / live-store rerender), no-dice
//                       notice + its Close, selectionMode never gated by dice,
//                       USE_PROMPT copy ('Choose a maneuver to use:').
// .triggers.test.jsx .. trigger predicates & prompt filtering, availableManeuvers
//                       override, prompt headers WITH attackContext / skillContext,
//                       lastAttack fallback, onReopenSelection legs, use-reject
//                       half, MN-014 labels/hints, descriptions present.
// .edge-cases ......... payload null/undefined, overlay containment, maxOptions
//                       0/1 + over-cap seed dance, exact group headings/ORDER,
//                       description omission, duplicates, knownManeuvers seeding +
//                       untouched-seed confirm tuple (array identity), known ∩ all
//                       intersection, applied-result swap + markup escape.
// .mn003UseMode ....... use-mode reachability (header, exact radio set, no
//                       checkboxes, Grant Attack group), Use disabled-at-zero →
//                       enabled → onConfirm(null, name) tuple, null-resolve half.
//
// Trimmed in the 2026-12-24 audit (coverage verified present in siblings):
//  - exact group-headings array test → edge-cases owns the ACTION_TYPE_ORDER
//    headings array; checkbox presence is asserted by the full-set loop below.
//  - primary-action gate it.each (Confirm/Use disabled-at-zero, click-never-fires,
//    lifts-on-pick) → Confirm-disabled rides the initial-render contract below;
//    the Use-side disabled→enabled→tuple path is mn003's single-use test;
//    clicking a disabled button never dispatching is browser-guaranteed.
//  - "confirm submits the selection tuple" → edge-cases pins the untouched-seed
//    tuple (+ identity); the latch selection-leg below pins the toggled tuple.
//  - use-mode describe (header/prompt/exact radios, radio exclusivity,
//    onConfirm(null, name) + flush survival) → mn003 (reachability + tuple +
//    null-resolve), runtime (USE_PROMPT), edge-cases (known ∩ all), and the latch
//    use-leg below (undefined-resolve survival). Radio exclusivity is native
//    input[name=radio] semantics, not app behavior.
//  - maxOptions 5 it.each instance → same code path as maxOptions 3; edge-cases'
//    maxOptions 1 case pins the counter/instruction parameterization.
//
// Conventions: fresh vi.fn per renderModal call; hoisted module mock with afterEach
// mockReset().mockReturnValue() (never spies on the real module, impls never leak);
// exact full-line strings over fixture-echo regexes; role-scoped queries; findBy flush
// after the async use-confirm seam; no setTimeout; no style-attribute selectors.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CombatSuperiorityModal from './CombatSuperiorityModal.jsx';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// Dice pin lives in the mocked module so this lane never touches the real runtime
// store; dice VALUE semantics are owned by .runtime.test.jsx.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
}));

afterEach(() => {
  vi.mocked(getRuntimeValue).mockReset().mockReturnValue(3);
});

// ── Fixtures / pinned copy ──

const BASE_MANEUVERS = [
  { name: 'Trip Attack', actionType: 'attack_rider' },
  { name: 'Pushing Attack', actionType: 'movement' },
  { name: 'Disarming Attack', actionType: 'attack_rider' },
  { name: 'Ki-Fueled Attack', actionType: 'bonus_action' },
  { name: 'Evasive Footwork', actionType: 'reaction' },
  { name: 'Kicking Attack', actionType: 'skill_check' },
  { name: 'Rally', actionType: 'movement' },
  { name: 'Grasping Vine', actionType: 'grant_attack' },
];

// BASE_MANEUVERS as they appear in the DOM (ACTION_TYPE_ORDER grouping order).
const NAMES_IN_DOM_ORDER = [
  'Trip Attack', 'Disarming Attack', // Attack Riders (on hit — no miss triggers)
  'Ki-Fueled Attack',                // Bonus Actions
  'Evasive Footwork',                // Reactions
  'Kicking Attack',                  // Skill Checks
  'Pushing Attack', 'Rally',         // Movement
  'Grasping Vine',                   // Grant Attack
];

// Copies of the component's exact rendering sentences.
const SELECT_HEADER = 'Combat Superiority — Select Maneuvers';
const UNKNOWN_SUFFIX = '. You learn 3 at level 3, and gain more at levels 7, 10, and 15.';

function makeProps(payloadOverrides = {}, propsOverrides = {}) {
  return {
    payload: { allManeuvers: BASE_MANEUVERS, maxOptions: 3, knownManeuvers: [], ...payloadOverrides },
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...propsOverrides,
  };
}

function renderModal(payloadOverrides = {}, propsOverrides = {}) {
  return render(<CombatSuperiorityModal {...makeProps(payloadOverrides, propsOverrides)} />);
}

// ── Selection mode: initial render contract ──

describe('CombatSuperiorityModal - selection mode initial render', () => {
  it('renders the Select header, unknown-maneuver instruction, and counter; the fresh seed leaves the full set unchecked, enabled, and confirm disabled', () => {
    renderModal({ selectionMode: true });
    expect(screen.getByText(SELECT_HEADER)).toBeInTheDocument();
    expect(screen.getByText(`Choose up to 3 maneuvers${UNKNOWN_SUFFIX}`)).toBeInTheDocument();
    expect(screen.getByText('0/3 selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear Selection' })).not.toBeInTheDocument();
    // Fresh unknown seed: nothing checked, nothing blocked, confirm disabled.
    NAMES_IN_DOM_ORDER.forEach(name => {
      const cb = screen.getByRole('checkbox', { name });
      expect(cb).not.toBeChecked();
      expect(cb).toBeEnabled();
    });
    expect(screen.getAllByRole('checkbox')).toHaveLength(NAMES_IN_DOM_ORDER.length);
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeDisabled();
  });

  it('shows the known-count instruction sentence and reveals the Clear button once maneuvers are known', () => {
    renderModal({ selectionMode: true, knownManeuvers: ['Ki-Fueled Attack', 'Pushing Attack'] });
    expect(screen.getByText(/Your known maneuvers: 2\. You can know up to 3\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear Selection' })).toBeInTheDocument();
    expect(screen.getByText('2/3 selected')).toBeInTheDocument();
  });
});

// ── Selection mode: toggling and invokers ──

describe('CombatSuperiorityModal - selection behavior and invokers', () => {
  it('toggles maneuvers through the counter and blocks every unselected row at cap', () => {
    renderModal({ selectionMode: true });
    const trip = screen.getByRole('checkbox', { name: 'Trip Attack' });

    fireEvent.click(trip);
    expect(trip).toBeChecked();
    expect(screen.getByText('1/3 selected')).toBeInTheDocument();

    fireEvent.click(trip);
    expect(trip).not.toBeChecked();
    expect(screen.getByText('0/3 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trip Attack' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Disarming Attack' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ki-Fueled Attack' }));
    expect(screen.getByText('3/3 selected')).toBeInTheDocument();
    // Exact full-set guard at cap (edge-cases owns the over-cap and 0/1 dances).
    NAMES_IN_DOM_ORDER.filter(n => !['Trip Attack', 'Disarming Attack', 'Ki-Fueled Attack'].includes(n)).forEach(name => {
      expect(screen.getByRole('checkbox', { name })).toBeDisabled();
    });

    // Deselecting a selected row at cap stays possible and re-opens the gate.
    fireEvent.click(trip);
    expect(screen.getByText('2/3 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Evasive Footwork' })).toBeEnabled();
  });

  // Flipped by the fixpass#511 committed latch: the old pin pressed Confirm
  // then Clear on ONE instance and expected two dispatches — the unlatched
  // shape. Clear re-emits empty on a FRESH instance; on a committed instance
  // the latch keeps it inert (pinned in the latch lane below).
  it('clear re-emits the selection empty on a fresh instance', () => {
    const onConfirm = vi.fn();
    renderModal({ selectionMode: true, knownManeuvers: ['Ki-Fueled Attack'] }, { onConfirm });
    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith([], null);
  });

  it('Cancel fires onClose exactly once in the Select view', () => {
    const onClose = vi.fn();
    renderModal({ selectionMode: true, knownManeuvers: ['Ki-Fueled Attack'] }, { onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ── Committed latch during dispatch (fixpass#511 consistency family, the
// ShieldBashChoiceModal fixpass#481 idiom): every onConfirm leg dispatches to
// the host (handleCombatSuperiorityConfirm), which writes and closes the lane
// — no indefinite save-listener wait behind the prop, so the exposure is the
// same-tick double-press window ShieldBash carried pre-#481. ONE latch guards
// all dispatch legs: state drives the views' disabled faces, the ref guards
// same-tick re-entry. Resolved legs HOLD (the host's resolve value is not a
// contract — undefined on every real success path); the use leg releases on
// reject (that half is owned by .triggers.test.jsx). The selection leg also
// pins the toggled-seed confirm tuple; the use leg pins the undefined-resolve
// survival half (mn003 owns null-resolve, edge-cases the truthy swap).
describe('CombatSuperiorityModal - committed latch during dispatch', () => {
  // Deferred onConfirm: models the real pending window — the host's execute +
  // log writes have dispatched and the await has NOT resolved.
  function deferred() {
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    return { promise, resolve };
  }

  it('selection leg: same-tick double-press dispatches once and keeps every face inert after commit', async () => {
    const onConfirm = vi.fn();
    renderModal({ selectionMode: true, knownManeuvers: ['Ki-Fueled Attack'] }, { onConfirm });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Evasive Footwork' }));

    // Same-tick double-press: both clicks dispatch BEFORE React can re-render
    // the committed state — the ref latch is the only guard in this window.
    // Mutant-discriminating against a disabled-attribute-only fix: without
    // the ref guard the second click re-dispatches (times(2)).
    await act(async () => {
      const confirmBtn = screen.getByRole('button', { name: 'Confirm Selection' });
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(['Ki-Fueled Attack', 'Evasive Footwork'], null);

    // Committed face: every footer face inert + the family committed-note.
    expect(screen.getByRole('button', { name: 'Confirm Selection' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear Selection' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // The flipped unlatched pin's evidence: Clear on the committed instance
    // stays inert — one dispatch for the whole cycle.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('use leg: pins times(1)-during-pending and holds the latch through an undefined resolve', async () => {
    const { promise, resolve } = deferred();
    const onConfirm = vi.fn().mockReturnValue(promise);
    renderModal({ selectionMode: false, knownManeuvers: ['Ki-Fueled Attack'] }, { onConfirm });
    fireEvent.click(screen.getByRole('radio', { name: /Ki-Fueled Attack/ }));

    await act(async () => {
      const useBtn = screen.getByRole('button', { name: 'Use Maneuver' });
      useBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      useBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(null, 'Ki-Fueled Attack');

    // Committed face: every footer face inert + the family committed-note.
    expect(screen.getByRole('button', { name: 'Use Maneuver' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Manage Maneuvers' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Maneuver' }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // The real host resolves undefined on success paths — the latch HOLDS (a
    // resolved dispatch is committed, never an honest unlatch); the UseView
    // survives the flush (null-resolve law, mn003 lane) with faces inert.
    await act(async () => {
      resolve(undefined);
    });
    expect(await screen.findByRole('radio', { name: /Ki-Fueled Attack/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Use Maneuver' })).toBeDisabled();
  });
});
