// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import OpenHandTechniqueModal from './OpenHandTechniqueModal.jsx';

// ── Mocked modules ──
// ONLY the rider-math handler is mocked (its own lane owns save prompts,
// condition writes and logging — pinned in
// services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.test.js).
// ChooserModalFooter and useOverlayEntranceFocus render REAL — their behavior
// is owned by shared/ChooserModalFooter.labels.test.jsx and
// hooks/ui/useOverlayEntranceFocus.test.jsx respectively (cite-don't-restate).
// sanitizeHtml also runs REAL — the allowlist bytes are owned by
// src/services/ui/sanitize.test.js; these tests pin only the modal-level
// integration (both dangerouslySetInnerHTML sinks route through it).

vi.mock('../../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js', () => ({
  applyOpenHandTechnique: vi.fn(),
}));

import * as openHandHandler from '../../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';

// ── Test fixtures ──

const mockPlayerStats = { name: 'Monk1', level: 5 };
const mockCampaignName = 'test-campaign';
// fixpass#1073 — ruling #34(i): the characters roster (CharActionModals prop,
// the #1064 AttackRiderModal threading shape) rides through the modal's
// self-dispatch into applyOpenHandTechnique's Topple→Prone immunity gate.
const mockCharacters = [{ name: 'Goblin', rules: '2024', immunities: ['Prone'] }];

const defaultAction = {
  name: 'Open Hand Technique',
  automation: {
    options: [
      { name: 'Knock Down', effect: 'push_15ft', value: 15 },
      { name: 'Disrupt Attack', effect: 'disadvantage_next_attack' },
      { name: 'Seal Fates', effect: 'no_reactions' },
    ],
    saveType: 'DEX',
  },
};

function makeProps(overrides) {
  return {
    action: defaultAction,
    playerStats: mockPlayerStats,
    campaignName: mockCampaignName,
    onClose: vi.fn(),
    targetName: 'Goblin',
    saveDc: 13,
    ...(overrides || {}),
  };
}

function renderModal(props) {
  return render(<OpenHandTechniqueModal {...makeProps(props)} />);
}

function singleOptionAction(effect) {
  return {
    name: 'Open Hand Technique',
    automation: { options: [{ name: 'Test Option', effect }] },
  };
}

// Exact singular label — the regex /Apply Effect/ would also bless the
// plural canon face 'Apply Effects' (Devious Strikes). This modal owes the
// singular byte from CHOOSER_FOOTER_LABELS.applyEffect.
const APPLY_BUTTON = { name: 'Apply Effect' };

// Select an option by its label and click Apply.
async function applyOption(optionName) {
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(optionName) }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', APPLY_BUTTON));
  });
}

// ── Tests ──

describe('OpenHandTechniqueModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Spy hygiene: a console.error spy must not leak into later tests when a
  // test fails mid-assertion (a manual mockRestore at test end only runs on
  // the success path). restoreAllMocks touches only vi.spyOn spies — the
  // vi.mock handler factory is unaffected.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders header, target instruction, all options, and gates Apply on selection', () => {
    renderModal();
    expect(screen.getByText('Open Hand Technique')).toBeInTheDocument();
    expect(screen.getByText(/Choose an effect against/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Knock Down/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Disrupt Attack/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Seal Fates/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /Knock Down/ }));
    // Selection invariant (checked stays on the chosen option, nothing else).
    expect(screen.getByRole('radio', { name: /Knock Down/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Disrupt Attack/ })).not.toBeChecked();
    expect(screen.getByRole('button', APPLY_BUTTON)).toBeEnabled();
  });

  it('omits the target reference when targetName is null', () => {
    renderModal({ targetName: null });
    expect(screen.getByText('Choose an effect.')).toBeInTheDocument();
    expect(screen.queryByText(/against/i)).not.toBeInTheDocument();
  });

  it('renders no options and a disabled Apply when the action carries none', () => {
    renderModal({ action: { name: 'Open Hand Technique' } });
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();
  });

  it('renders options from the action.options fallback when automation has none', () => {
    // Component reads `action.automation?.options || action.options || []`.
    renderModal({
      action: {
        name: 'Open Hand Technique',
        options: [{ name: 'Fallback Option', effect: 'prone' }],
      },
    });
    expect(screen.getByRole('radio', { name: /Fallback Option/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Fallback Option/ }));
    expect(screen.getByRole('button', APPLY_BUTTON)).toBeEnabled();
  });

  it.each([
    ['push_15ft', /Push 15 ft away/],
    ['prone', /Gain Prone condition/],
    // fixpass#1230 (S196): default props carry NO rules field → the canonical
    // 5e face (rulesFactory.js:27) — the Addle label is the 5e reaction-denial
    // copy the lane grants (#1026's registered no_reactions te row), not the
    // old hardcoded 2024 OA copy. The rules: "2024" control face is pinned
    // below; an unmapped effect falls through to the same name-only face as
    // the no_reactions row (identical code path — one row pins both).
    ['addled', /Cannot take Reactions until the end of your next turn/],
    ['disadvantage_next_attack', /Disadvantage on next attack roll/],
    // fixpass#1230 (S196): the standalone no_reactions label branch was DEAD —
    // no source writes a no_reactions OPTION for this lane (the 5e reaction
    // denial rides the ADDLED option's aligned label) — and is deleted. Honest
    // absence pinned: the option renders name-only, no em-dash description.
    ['no_reactions', null],
  ])('maps effect "%s" to its description (null = none)', (effect, expectedText) => {
    renderModal({ action: singleOptionAction(effect) });
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByText('Test Option')).toBeInTheDocument();
    if (expectedText) {
      expect(screen.getByText(expectedText)).toBeInTheDocument();
      // The mapped copy is part of the radio's accessible name too.
      expect(screen.getByRole('radio', { name: expectedText })).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/—/)).not.toBeInTheDocument();
    }
  });

  // fixpass#1230 (S196) — Addle chooser-label ruleset alignment: the label is
  // ruleset-aligned with the handler's strict-check idiom (grantsNoReactions =
  // rules !== '2024'; falsy resolves to the 5e face per the canonical
  // rulesFactory.js:27 default — the falsy→5e face is pinned by the effect-
  // mapping table's addled row above). This pins the 2024 OA control face:
  // byte-identical OA copy, zero reaction copy.
  it('rules: "2024" shows the OA face with zero reaction copy', () => {
    renderModal({ action: singleOptionAction('addled'), playerStats: { ...mockPlayerStats, rules: '2024' } });
    expect(screen.getByText('— Cannot make Opportunity Attacks')).toBeInTheDocument();
    expect(screen.queryByText(/Reactions/)).not.toBeInTheDocument();
  });

  it('closes via Cancel with a zero-action witness (no handler dispatch)', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openHandHandler.applyOpenHandTechnique).not.toHaveBeenCalled();
  });

  it('applies the selected option, shows the result, and closes via Done', async () => {
    const onClose = vi.fn();
    const result = { payload: { description: 'Goblin failed the save. Disrupt Attack applied.' } };
    openHandHandler.applyOpenHandTechnique.mockResolvedValue(result);

    renderModal({ onClose, characters: mockCharacters });
    await applyOption('Disrupt Attack');

    // Full-shape forward — the modal passes its props through untouched,
    // including the characters roster the handler's Topple→Prone immunity
    // gate reads (fixpass#1073 ruling #34(i)).
    expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(1);
    expect(openHandHandler.applyOpenHandTechnique.mock.calls[0][0]).toEqual({
      action: defaultAction,
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      targetName: 'Goblin',
      selectedOptionName: 'Disrupt Attack',
      saveDc: 13,
      characters: mockCharacters,
    });

    await waitFor(() => {
      expect(screen.getByText(/Goblin failed the save/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.queryByRole('button', APPLY_BUTTON)).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose an effect/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // Done must not re-dispatch the handler (double-commit detector).
    expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(1);
  });

  it('logs a loud error, stays in selection mode, and re-applies a fresh choice when the handler returns null', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    openHandHandler.applyOpenHandTechnique.mockResolvedValue(null);

    renderModal();
    await applyOption('Knock Down');

    expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Knock Down'));
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(screen.getByText(/Choose an effect/)).toBeInTheDocument();
    expect(screen.getByRole('button', APPLY_BUTTON)).toBeEnabled();

    // Contract breach is recoverable: the error branch releases the committed
    // latch — a re-selection flows through with the NEW option (no stale
    // selection).
    await applyOption('Seal Fates');
    expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(2);
    expect(openHandHandler.applyOpenHandTechnique.mock.calls[1][0].selectedOptionName).toBe('Seal Fates');
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
  });

  // ── Committed latch during the pending save wait (fixpass#481 / run2#1983):
  // applyOpenHandTechnique arms the save listener and awaits it INDEFINITELY
  // (adjudication law — no timers, no auto-resolve) behind the still-open
  // chooser. Before the latch, Apply stayed clickable through that window and
  // a re-click double-dispatched (double save-prompt + double log). Fleet
  // idiom: the AttackRiderModal committed latch — state drives the footer's
  // disabled faces, the ref guards same-tick re-entry. The null contract-breach
  // face is the one honest unlatch (its own recovery test above — the handler
  // returns null BEFORE any write/log, so nothing was committed).
  // fixpass#488R Face 1: the SAME idiom covers the onConfirm host path
  // (open-hand-from-flurry), scoped per target by a render-phase reset — the
  // host re-renders this instance in place as the queue advances, and a latch
  // for target N must not freeze target N+1 (#481's report).
  describe('Committed latch during the pending save wait', () => {
    // Deferred applyOpenHandTechnique: models the real pending window — the
    // save listener is armed and the await has NOT resolved.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('pins times(1)-during-pending: a same-tick double-press never arms a second save listener', async () => {
      const { promise, resolve } = deferred();
      openHandHandler.applyOpenHandTechnique.mockReturnValue(promise);
      renderModal();
      fireEvent.click(screen.getByRole('radio', { name: /Knock Down/ }));

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix: without
      // the ref guard the second click re-dispatches (times(2)).
      await act(async () => {
        const applyBtn = screen.getByRole('button', APPLY_BUTTON);
        applyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        applyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(1);

      // committed latch: both footer faces inert for the whole pending window;
      // the family committed-note shows; the decline hatch explains itself
      // (exact title bytes are the shared footer's — pinned in
      // ChooserModalFooter.labels.test.jsx, cite-don't-restate).
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();
      const cancel = screen.getByRole('button', { name: 'Cancel' });
      expect(cancel).toBeDisabled();
      expect(cancel.getAttribute('title')).not.toBeNull();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // The wait ends on the save result: the chooser flips to the result
      // overlay — still exactly one dispatch for the whole cycle.
      await act(async () => {
        resolve({ payload: { description: 'Goblin failed the save. Knock Down applied.' } });
      });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
      expect(openHandHandler.applyOpenHandTechnique).toHaveBeenCalledTimes(1);
    });

    // fixpass#488R Face 1 — the onConfirm leg (open-hand-from-flurry)
    // previously returned BEFORE the latch: the host enforced one-dispatch but
    // the modal showed an ACTIVE Apply over its indefinite save-listener wait.
    // The latch is committed BEFORE the leg branch, so this leg gets the same
    // committed face. The ref-guard double-press window itself is pinned by the
    // self-dispatch latch test above (shared guard code — one pin).
    it('onConfirm path: routes the selection to the host, skips the handler and the close, and commits the latch', async () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });
      await applyOption('Seal Fates');

      // One dispatch per press cycle, with the selected option; the self-
      // dispatch handler is skipped and the confirm-routing branch must not
      // also close the modal (progression is the host's on this leg).
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('Seal Fates');
      expect(openHandHandler.applyOpenHandTechnique).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      // The visual truth during the host's wait: committed note + both footer
      // faces inert (exact title bytes are the shared footer's — pinned in
      // ChooserModalFooter.labels.test.jsx, cite-don't-restate).
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });

    // fixpass#488R Face 1 — the render-phase reset: the host re-renders this
    // instance in place with the next target's props as the queue advances,
    // and a latch for target N must not freeze target N+1 (#481's report —
    // the reason the HOST latch exists at all).
    it('onConfirm path: the host advancing to the next target unlatches the chooser (#481 freeze guard)', async () => {
      const onConfirm = vi.fn();
      const { rerender } = renderModal({ onConfirm, targetName: 'Goblin' });
      fireEvent.click(screen.getByRole('radio', { name: /Knock Down/ }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', APPLY_BUTTON));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();

      // The host wrote the advanced lane: the SAME instance re-renders with
      // the next target's props (no key — React reuses the component).
      rerender(<OpenHandTechniqueModal {...makeProps({ onConfirm, targetName: 'Orc' })} />);

      // The latch was scoped to Goblin — Orc gets a fresh, ACTIVE chooser and
      // the retained selection re-arms (a frozen target-2 Apply was #481's report).
      const instruction = screen.getByText(/Choose an effect against/);
      expect(instruction).toHaveTextContent('Orc');
      expect(instruction).not.toHaveTextContent('Goblin');
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /Knock Down/ })).toBeChecked();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', APPLY_BUTTON));
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(onConfirm).toHaveBeenLastCalledWith('Knock Down');
    });

    // ── fixpass#510 REJECT-WEDGE: the committed-before-dispatch latch had NO
    // release signal on the error path. The host handler propagates an
    // applyOpenHandTechnique REJECT (useModalHandlers try/finally releases the
    // HOST latch and lets the reject ride — pinned in
    // useModalHandlers-flurry.test.js), and the CharActionModals wrapper now
    // returns that promise instead of discarding it. ONE try/catch wraps BOTH
    // dispatch legs, so the catch-release is pinned once, through the onConfirm
    // leg (the leg whose `await onConfirm` is the regression-prone part); the
    // standalone leg's dispatch + await is pinned by the happy-path and null-
    // breach tests above. The modal's catch (ShieldBashChoiceModal :66-73
    // idiom) releases the VISUAL latch, the chooser re-arms on the same target
    // (the host's honest unlatch doctrine), never a dead-end committed face
    // with both buttons disabled.
    it('onConfirm path: a host-side REJECT releases the committed face — the chooser re-arms on the same target', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectHostDispatch;
      const onConfirm = vi.fn(() => new Promise((resolve, reject) => { rejectHostDispatch = reject; }));
      renderModal({ onConfirm });
      fireEvent.click(screen.getByRole('radio', { name: /Knock Down/ }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', APPLY_BUTTON));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // The host dispatch is still in flight: the committed face HOLDS (the
      // #488R Face 1 pin — the reject has not landed yet, and the release must
      // not fire early).
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // The host-side REJECT lands: the catch releases the latch — both footer
      // faces return to actionable state, the selection is retained, and the
      // failure is honest (loud log + inline error face, family shape).
      await act(async () => {
        rejectHostDispatch(new Error('handler error'));
      });

      expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', APPLY_BUTTON)).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      expect(screen.getByRole('radio', { name: /Knock Down/ })).toBeChecked();
      expect(errorSpy).toHaveBeenCalledWith('Open Hand Technique failed', expect.any(Error));
      expect(screen.getByText(/Failed to apply Open Hand Technique: handler error/)).toBeInTheDocument();

      // The same target stays retryable: a re-click re-dispatches with the
      // retained selection (the host latch released in its finally — one
      // dispatch per confirm cycle, no double-fire).
      await act(async () => {
        fireEvent.click(screen.getByRole('button', APPLY_BUTTON));
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(onConfirm).toHaveBeenLastCalledWith('Knock Down');
    });
  });

  // ── Cat-1 injection faces (fixpass⚠#11 Wave A #6/#7): TWO intentional
  // dangerouslySetInnerHTML surfaces — the chooser instruction (labelText's
  // `against <b>${targetName}</b>`, GM-authored targetName prop) and the
  // result body (the handler payload interpolates the GM-authored targetName).
  // Both sinks route through the real sanitizeHtml (src/services/ui/sanitize.js);
  // sanitize.js runs UNMOCKED here. The allowlist contract itself is owned by
  // sanitize.test.js (cite-don't-restate) — each test pins the modal-level
  // integration with a MIXED payload: hostile tags strip with their content,
  // and the intentional markup survives as elements (never escaped to literal
  // text — mutant-discriminating against a whole-body plain-escape "fix").
  describe('hostile markup sanitization — both dangerouslySetInnerHTML sinks', () => {
    it('chooser instruction: hostile tags strip, the intentional wrapper markup survives as elements', () => {
      const { container } = renderModal({
        targetName: '<i>Bolgor</i> <script>alert(1)</script><img src=x onerror=alert(1)>',
      });
      const body = container.querySelector('.sp-body');
      expect(body).not.toBeNull();
      // Census: neither hostile tag becomes an element, and no raw bytes survive.
      expect(body.querySelector('script')).toBeNull();
      expect(body.querySelector('img')).toBeNull();
      expect(body.innerHTML).not.toContain('<script');
      expect(body.innerHTML).not.toContain('<img');
      // The intentional wrapper survives as an element (not escaped), and the
      // allowlisted <i> inside it passes through inertly.
      const wrapper = body.querySelector('p b');
      expect(wrapper).not.toBeNull();
      expect(wrapper.querySelector('i')).toHaveTextContent('Bolgor');
      expect(body.innerHTML).not.toContain('&lt;b&gt;');
      expect(body.innerHTML).not.toContain('&lt;i&gt;');
      expect(body.querySelector('p')).toHaveTextContent('Choose an effect against');
    });

    it('result body: hostile tags strip, the handler <i> markup survives as an element', async () => {
      openHandHandler.applyOpenHandTechnique.mockResolvedValue({
        payload: {
          description: 'Knock Down — <i>No target selected — effect noted for manual application.</i> <script>alert(1)</script><img src=x onerror=alert(1)> cannot make Opportunity Attacks until the start of its next turn.',
        },
      });
      const { container } = renderModal();
      await applyOption('Knock Down');
      await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
      const body = container.querySelector('.sp-body');
      expect(body).not.toBeNull();
      // Census: neither hostile tag becomes an element, and no raw bytes survive.
      expect(body.querySelector('script')).toBeNull();
      expect(body.querySelector('img')).toBeNull();
      expect(body.innerHTML).not.toContain('<script');
      expect(body.innerHTML).not.toContain('<img');
      // The intentional <i> survives as an element (not escaped), and the
      // outcome copy still renders inertly.
      expect(body.querySelector('i')).toHaveTextContent('No target selected');
      expect(body.innerHTML).not.toContain('&lt;i&gt;');
      expect(body).toHaveTextContent('cannot make Opportunity Attacks');
    });
  });
});
