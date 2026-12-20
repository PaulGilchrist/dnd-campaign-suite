// @maintained-by-ai 2026-11-27
/**
 * ClairvoyantCombatantModal — BASE lane (info-screen / mount contract only; closes the family).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .confirm.jsx    — 10 tests (fixpass#456 added the unmount-drain pin; 9 re-verified
 *                     2026-11-27, sweep #1951): button gating it.each,
 *                     full-dispatch census on EMPTY stores (exact te write + ONE merged write,
 *                     same-object identity), confirm-latch, createSaveListener args,
 *                     ability_use payload, listener lifecycle, unmount listener drain,
 *                     Pact Magic expenditure writes, addEntry rejection
 * - .edgeCases.jsx  — 3 tests (re-verified 2026-11-27, sweep #1952): NON-EMPTY stores, foreign
 *                     te/buff preservation at arm, triple-specific te filtering on success,
 *                     malformed non-array activeBuffs
 * - .expiration.jsx — 6 tests (re-verified 2026-11-27, sweep #1953: it.each 2 cases + 4 its):
 *                     armed-clock queue byte shape (rounds=10, anchorless, trio), cancel-to-empty,
 *                     foreign-target clock trim (flagged), non-array queue
 * - .result.jsx     — 3 tests (re-verified 2026-11-27, sweep #1954): result-screen copy, exact
 *                     save_result log payload, Done/close contract
 * - .save-dismissed.jsx — dismissed result view (jsx:256-257) + save_dismissed row
 * This lane owns ONLY the info screen: exact full-line description copy (target / save /
 * failed-save paragraphs, props flowing through), the four note branches' exact copy — uses
 * line (:220), Pact Magic cost line (:230), and BOTH "no uses" variants (:241/:242; sole home
 * of the 'No Pact Magic slots available.' copy), header featureName resolution (custom vs
 * fallback, :17), Cancel → onClose, and the mount purity contract: a fresh mount fires ZERO
 * service calls and arms NO window listener.
 *
 * Defect faces (run2#1951 ×4 — fixpass#456 adjudications; honest pins, never laundered —
 * #1920 no forced clicks, #1912 no nicer fixture shapes):
 * - jsx:300-317 (was :238-244) — the exhausted info screen rendered NO buttons at all: no
 *   roll affordance AND no Cancel escape hatch (user trapped until tab close). FIXED
 *   fixpass#456: the else-branch now offers the file's own dismiss idiom (Cancel →
 *   onClose); this lane's no-uses pin flipped from the honest ABSENCE to presence exactly
 *   as its pre-fix comment directed (handoff #1954 assigned the pin here; the confirm lane
 *   pins gating by button query, never a forced click).
 * - jsx:239 (run2#1951 era) inline style on the "no uses" note — FIXED at 970a9a7ea
 *   (replaced by the sp-note-danger class; the component now carries zero inline styles).
 *   Never style-probed: a presence-pin locks a defect, an absence-pin launders it, and no
 *   behavior reads the color.
 * - save listeners uncleaned on unmount (was jsx:202-203, now armed at jsx:263/:265) —
 *   FIXED fixpass#456 via the StepsOfTheFeyTauntModal fix#145 ledger idiom (unmount
 *   drain; DivineSparkModal #449 F4 template). This lane never arms a listener
 *   (mount-purity addSpy census proves it) and never dispatches, so the drain pin lives
 *   in the confirm lane's lifecycle section by construction.
 *
 * Trimmed since last maintenance (2026-11-27):
 * - description-copy it.each 2→1 test: the three paragraphs are pure prop templates
 *   (targetName/saveType/saveDc); the default-props case was a same-branch duplicate of the
 *   distinct-props case, which additionally proves flow-through. Default props stay witnessed
 *   by the mount-purity and actionable-note renders.
 * - Phantom mock keys getCombatSummary/loadCombatSummary (combatData) and clearRuntimeState
 *   (useRuntimeState) purged — component imports (jsx:2-7) are exactly createSaveListener,
 *   logSaveDismissed, addEntry, KEY, getCurrentCombatRound, getRuntimeValue, setRuntimeValue,
 *   setRuntimeObject; useOverlayEntranceFocus is React-only, unmocked family-wide.
 * - Stale sibling test-count cites fixed (confirm 12→9, edgeCases 5→3, expiration 6 re-verified,
 *   result 6→3).
 * - Mount-purity census widened to all eight imported service functions and BOTH listener
 *   event types the component can arm ('save-result' + 'save-dismissed').
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// ── Mocked modules (keys = exactly what the component imports, jsx:2-7) ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): the component imports the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  // Constant promptId is inert here: this lane pins that createSaveListener is NEVER called
  // and never dispatches, so the unique-id anti-hijack idiom has no surface in this file.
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
// the default implementations the component needs to function.
afterEach(() => {
  createSaveListener.mockReset().mockReturnValue({ promptId: 'factory-default' });
  logSaveDismissed.mockReset().mockResolvedValue(undefined);
  addEntry.mockReset().mockResolvedValue(undefined);
  getCurrentCombatRound.mockReset().mockReturnValue(1);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// Assert NONE of the eight imported service outlets fired (mount/cancel are inert).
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
    // mint, or log, and neither listener the component can arm (:202-203) is ever added.
    expectZeroServiceCalls();
    expect(
      addSpy.mock.calls.filter(([type]) => type === 'save-result' || type === 'save-dismissed')
    ).toHaveLength(0);
    addSpy.mockRestore();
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

  // ── Note branches: exact copy of every actionable-screen note ──

  it.each([
    { label: 'uses available', props: { currentUses: 1, maxUses: 3 }, note: 'Uses available: 2 / 3 (Short or Long Rest).' },
    {
      label: 'Pact Magic slot cost',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 2, pactSlotsAvailable: true },
      note: 'Cost: Expend a Pact Magic spell slot (level 2) to use Clairvoyant Combatant.',
    },
  ])('shows the exact $label note with an actionable roll + Cancel pair', (t) => {
    renderModal(t.props);

    expect(getParagraph(t.note)).toBeInTheDocument();
    expect(getRollButton()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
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
    // fixpass#456 face 3 (trapped-user fix): the pre-fix pin recorded the honest
    // ABSENCE (an action set of ZERO — user trapped until tab close) and directed
    // this flip; the exhausted branch now offers the file's own dismiss idiom. The
    // roll affordance stays absent (gating is the confirm lane's pin, never a forced
    // click here).
    expect(screen.queryByRole('button', { name: 'Clairvoyant Combatant' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith();
    // Cancel fires nothing but onClose: zero confirm-lane fire on this screen.
    expectZeroServiceCalls();
  });

  // ── Header featureName resolution ──

  it.each([
    { label: 'custom action name', action: { name: 'Awakened Mind' }, expected: 'Awakened Mind' },
    { label: 'missing action name falls back to default', action: {}, expected: FEATURE },
  ])('header shows $label', (t) => {
    renderModal({ action: t.action });

    expect(screen.getByText(t.expected, { selector: '.sp-header' })).toBeInTheDocument();
  });

  // ── Roll-button featureName resolution (#636/#654 naming law) ──
  // The roll button reads the single-source featureName, so a renamed action shows
  // ITS name on the button — never the factory default. Mutant-discriminating:
  // reverting the button to the hardcoded literal fails the custom case (the
  // button reads "Clairvoyant Combatant" while the custom name is expected).
  it.each([
    { label: 'the custom action name', action: { name: 'Spectral Sight' }, expected: 'Spectral Sight' },
    { label: 'the default on a missing action name', action: {}, expected: FEATURE },
  ])('roll button shows $label', (t) => {
    renderModal({ action: t.action });

    expect(screen.getByRole('button', { name: t.expected })).toBeInTheDocument();
  });

  // ── Close behavior ──

  it('Cancel calls onClose exactly once with no args and triggers no confirm-side effects', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith();
    expectZeroServiceCalls();
  });
});
