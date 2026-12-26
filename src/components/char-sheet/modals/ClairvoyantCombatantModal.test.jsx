// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * ClairvoyantCombatantModal — BASE lane (info screen / mount contract).
 *
 * Family ownership map (siblings — do not duplicate here):
 * - .confirm.jsx        — confirm dispatch: gating on unusable props, the EMPTY-store
 *                         full-dispatch census, confirm latch, prop flow-through into the
 *                         outlets, Pact Magic spend + B5-12 fence, listener lifecycle +
 *                         unmount drain, addEntry rejection resilience.
 * - .edgeCases.jsx      — non-empty/malformed stores: foreign-entry preservation at arm,
 *                         triple-specific removal on save-success, non-array guards.
 * - .expiration.jsx     — armed-clock queue byte shape, trim clauses, save-failure clock
 *                         survival, null-queue key omission.
 * - .result.jsx         — result-screen copy, escaped render, Done/close contract,
 *                         save_result log payload.
 * - .save-dismissed.jsx — dismissed result view, save_dismissed row, mismatch + trailing
 *                         inertness.
 *
 * This lane owns ONLY the info screen + the mount contract:
 * - mount purity: a fresh mount fires ZERO mocked service outlets and arms NEITHER
 *   window listener type the component can arm ('save-result' / 'save-dismissed');
 * - exact description-paragraph copy (target / save / failed-save) with props flowing
 *   through — distinct props prove template AND flow-through in one render;
 * - every actionable note branch's exact copy (uses-available, Pact slot cost) with the
 *   roll + Cancel pair, and Cancel closing exactly once with no confirm-side effects;
 * - BOTH "no uses" variants — sole home of the 'No Pact Magic slots available.' copy —
 *   with the fixpass#456 trapped-user escape (roll absent, Cancel present, exactly one
 *   button) and its Cancel click;
 * - single-source featureName (#636/#654 naming law): the header AND the roll button
 *   render the custom action name, or the factory default when the action has no name.
 *
 * Mock graph: keys = exactly what the component imports from the mocked modules, plus
 * setRuntimeValue — the store outlet of the real (unmocked) writeTargetEffectsBucket
 * module the component imports. Unmocked on purpose: sweepClassForRounds (pure
 * durationLadder leaf), writeTargetEffectsBucket (real seam — never reached here, this
 * lane never clicks confirm), useOverlayEntranceFocus (React-only, unmocked family-wide).
 *
 * Defect faces (run2#1951 ×4 — fixpass#456 adjudications; honest pins, never laundered):
 * - the exhausted info branch once rendered an action set of ZERO — no roll affordance
 *   AND no Cancel escape (user trapped until tab close). FIXED fixpass#456: the branch
 *   now offers the file's own dismiss idiom (Cancel → onClose); this lane's no-uses pin
 *   flipped from the honest ABSENCE to presence exactly as its pre-fix comment directed.
 *   Gating (roll absent) is additionally pinned by the confirm lane by button query —
 *   never a forced click.
 * - the "no uses" note once carried an inline style — FIXED at 970a9a7ea (sp-note-danger
 *   class; the component now carries zero inline styles). Never style-probed: a
 *   presence-pin locks a defect, an absence-pin launders it, and no behavior reads the
 *   color.
 * - the save listeners were once never removed on unmount — FIXED fixpass#456 via the
 *   ledger drain idiom. This lane never arms a listener (the mount-purity census proves
 *   it) and never dispatches, so the drain pin lives in the confirm lane's lifecycle
 *   section by construction.
 *
 * Re-audit (2026-12-26): 8 → 8 test runs — every run re-verified strong, behavior-level,
 * and uniquely owned after a sibling-lane scan (the slot-level-0 gating face stays in the
 * confirm lane; its note copy is compositionally pinned here because the exhausted branch
 * renders the identical long note). One hygiene strengthen: the shared afterEach now runs
 * vi.restoreAllMocks() so the mount-purity addEventListener spy cannot leak past a failed
 * assertion (vitest config sets no restoreMocks).
 *
 * Trimmed since last maintenance (2026-11-27 → 2026-12-24): 11 → 8 test runs.
 * - the header + roll-button featureName it.eachs (4 runs) consolidated into ONE it.each
 *   (2 runs): both faces read the same single-source featureName, so one custom-name
 *   case and one fallback-name case now pin header AND button together. Mutant
 *   discrimination unchanged — a hardcoded face fails the custom case on whichever
 *   outlet it broke.
 * - the standalone Cancel test folded into the note-branch it.each: the actionable
 *   screen's Cancel is the same handleCancel the no-uses block already clicks, but it
 *   sits beside the roll affordance. Each note-branch case now clicks its own Cancel
 *   (closes once, no args, zero service calls) — strictly stronger than the old
 *   standalone pin (one screen, one click) and one test fewer.
 * - stale line-number cites and the wrong import-list claim replaced: the component
 *   also imports sweepClassForRounds/writeTargetEffectsBucket/useOverlayEntranceFocus
 *   and does NOT import setRuntimeValue directly.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// ── Mocked modules ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): the component imports the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  // Constant promptId is inert here: this lane pins that createSaveListener is NEVER
  // called and never dispatches, so the unique-id anti-hijack idiom has no surface.
  createSaveListener: vi.fn(() => ({ promptId: 'factory-default' })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  KEY: 'pendingExpirations',
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  // Not imported by the component itself — it is the store outlet of the real
  // (unmocked) writeTargetEffectsBucket module the component imports.
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  setRuntimeObject: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getCurrentCombatRound } from '../../../services/encounters/combatData.js';

// ── Fixtures ──

const PLAYER = 'Paladin1';
const TARGET = 'Goblin1';
const CAMPAIGN = 'test-campaign';
const FEATURE = 'Clairvoyant Combatant';

// Fresh onClose per call (house rule: no shared module-level vi.fn).
function makeProps(overrides = {}) {
  return {
    action: { name: FEATURE },
    playerStats: { name: PLAYER, level: 5 },
    campaignName: CAMPAIGN,
    targetName: TARGET,
    saveType: 'Wisdom',
    saveDc: 13,
    currentUses: 1,
    maxUses: 3,
    pactSlotLevel: 0,
    pactSlotsAvailable: false,
    pactMagicRecharge: false,
    onClose: vi.fn(),
    ...overrides,
  };
}

function renderModal(props = {}) {
  return render(<ClairvoyantCombatantModal {...makeProps(props)} />);
}

// Exact full-line match for paragraphs containing <b>/<strong> spans: compare the paragraph's
// full textContent (spans included), never a regex fragment of it.
function getParagraph(text) {
  return screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === text);
}

function getRollButton() {
  return screen.getByRole('button', { name: 'Clairvoyant Combatant' });
}

// House rule: mockReset (not clearAllMocks — it keeps mockResolvedValue/impl), then re-arm
// the default implementations the component needs to function. restoreAllMocks first so the
// mount-purity test's window.addEventListener spy cannot leak past a FAILED assertion (the
// vitest config sets no restoreMocks) — it only touches vi.spyOn spies, never the vi.fn()
// module mocks re-armed below.
afterEach(() => {
  vi.restoreAllMocks();
  createSaveListener.mockReset().mockReturnValue({ promptId: 'factory-default' });
  logSaveDismissed.mockReset().mockResolvedValue(undefined);
  addEntry.mockReset().mockResolvedValue(undefined);
  getCurrentCombatRound.mockReset().mockReturnValue(1);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// Assert NONE of the mocked service outlets fired (mount and Cancel are inert).
function expectZeroServiceCalls() {
  expect(runtime.getRuntimeValue).not.toHaveBeenCalled();
  expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
  expect(runtime.setRuntimeObject).not.toHaveBeenCalled();
  expect(createSaveListener).not.toHaveBeenCalled();
  expect(logSaveDismissed).not.toHaveBeenCalled();
  expect(addEntry).not.toHaveBeenCalled();
  expect(getCurrentCombatRound).not.toHaveBeenCalled();
}

// ── Mount purity: info screen is inert until confirm ──

describe('ClairvoyantCombatantModal - base (info-screen / mount contract)', () => {
  it('mounts pure: renders the info screen with zero service calls and no window listener armed', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderModal();

    expect(getRollButton()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // Nothing of the confirm lane fires before the user clicks: no reads, writes, prompt
    // mint, or log, and neither listener the component can arm is ever added.
    expectZeroServiceCalls();
    expect(
      addSpy.mock.calls.filter(([type]) => type === 'save-result' || type === 'save-dismissed')
    ).toHaveLength(0);
    // The spy's restore is owned by the shared afterEach (runs on failure too).
  });

  // ── Info-screen description copy: exact full lines, props flow through ──

  it('renders the exact target/save/failed-save copy with props flowing through', () => {
    // Distinct props (not the fixture defaults): one render proves both the exact template
    // and that targetName/saveType/saveDc flow into every paragraph (spans included).
    renderModal({ targetName: 'Ogre Chieftain', saveType: 'Constitution', saveDc: 17 });

    expect(getParagraph('Target: Ogre Chieftain (via Awakened Mind)')).toBeInTheDocument();
    expect(getParagraph('Save: Ogre Chieftain must make a Constitution saving throw (DC 17).')).toBeInTheDocument();
    expect(getParagraph(
      'On a Failed Save: Ogre Chieftain has Disadvantage on attack rolls against you, ' +
      'and you have Advantage on attack rolls against Ogre Chieftain for the duration.'
    )).toBeInTheDocument();
  });

  // ── Note branches: exact copy of every actionable-screen note + its Cancel contract ──

  it.each([
    { label: 'uses available', props: { currentUses: 1, maxUses: 3 }, note: 'Uses available: 2 / 3 (Short or Long Rest).' },
    {
      label: 'Pact Magic slot cost',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 2, pactSlotsAvailable: true },
      note: 'Cost: Expend a Pact Magic spell slot (level 2) to use Clairvoyant Combatant.',
    },
  ])('shows the exact $label note with a roll + Cancel pair; Cancel closes once and dispatches nothing', (t) => {
    const onClose = vi.fn();
    renderModal({ ...t.props, onClose });

    expect(getParagraph(t.note)).toBeInTheDocument();
    expect(getRollButton()).toBeInTheDocument();

    // The actionable screen's Cancel is the same handleCancel the no-uses block clicks,
    // but here it sits beside the roll affordance: it must close exactly once with no
    // args and fire no confirm-lane service call (a Cancel→confirm mis-wire would fail
    // both the onClose and the zero-calls pins).
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith();
    expectZeroServiceCalls();
  });

  // ── Note branches: BOTH unusable "no uses" variants + the trapped-user escape ──

  it.each([
    {
      label: 'no Pact Magic recharge',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: false },
      note: 'No uses remaining. Recharges on a Short or Long Rest.',
    },
    {
      label: 'recharge on but no slots — sole home of the no-slots copy',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 2, pactSlotsAvailable: false },
      note: 'No uses remaining. Recharges on a Short or Long Rest, or expend a Pact Magic spell slot to use Clairvoyant Combatant. No Pact Magic slots available.',
    },
  ])('shows the exact no-uses note and offers the Cancel escape when unusable ($label)', (t) => {
    const onClose = vi.fn();
    renderModal({ ...t.props, onClose });

    expect(getParagraph(t.note)).toBeInTheDocument();
    // fixpass#456 trapped-user fix: the pre-fix pin recorded the honest ABSENCE (an
    // action set of ZERO — user trapped until tab close) and directed this flip; the
    // exhausted branch now offers the file's own dismiss idiom. The roll affordance
    // stays absent (gating is the confirm lane's pin, never a forced click here).
    expect(screen.queryByRole('button', { name: 'Clairvoyant Combatant' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith();
    // Cancel fires nothing but onClose: zero confirm-lane fire on this screen.
    expectZeroServiceCalls();
  });

  // ── Single-source featureName (#636/#654 naming law): header + roll button ──
  // Both faces read the one derived featureName, so one case per face-resolution pins
  // them together. Mutant-discriminating: reverting EITHER face to the hardcoded
  // literal fails the custom case (that outlet shows the factory default while the
  // custom name is expected); dropping the `|| default` fallback fails the second case.

  it.each([
    { label: 'the custom action name', action: { name: 'Spectral Sight' }, expected: 'Spectral Sight' },
    { label: 'the factory default on a missing action name', action: {}, expected: FEATURE },
  ])('header and roll button both show $label', (t) => {
    renderModal({ action: t.action });

    expect(screen.getByText(t.expected, { selector: '.sp-header' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.expected })).toBeInTheDocument();
  });
});