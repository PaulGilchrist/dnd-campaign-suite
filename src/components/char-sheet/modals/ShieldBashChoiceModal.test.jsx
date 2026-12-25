// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ShieldBashChoiceModal from './ShieldBashChoiceModal.jsx';

vi.mock('../../../services/combat/steps/features/shieldBash.js', () => ({
  applyShieldBashEffect: vi.fn(),
}));

import * as shieldBash from '../../../services/combat/steps/features/shieldBash.js';

// The component forwards `action` verbatim and renders its own hardcoded
// Push/Prone options — these seven props are read (fixpass#1075: `characters`
// is the #34(i) roster the modal threads into applyShieldBashEffect, the
// #1073 OpenHandTechniqueModal shape).
const ROSTER = [{ name: 'Orc', rules: '2024', immunities: ['prone'] }];
const baseProps = {
  action: { name: 'Shield Bash' },
  playerStats: { name: 'Fighter1', level: 5 },
  campaignName: 'test-campaign',
  targetName: 'Orc',
  saveDc: 13,
  characters: ROSTER,
  onClose: vi.fn(),
};

function makeProps(overrides = {}) {
  return { ...baseProps, ...overrides };
}

function expectedPayload(chosenOption) {
  return {
    action: baseProps.action,
    playerStats: baseProps.playerStats,
    campaignName: baseProps.campaignName,
    targetName: baseProps.targetName,
    chosenOption,
    saveDc: baseProps.saveDc,
    characters: ROSTER,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ShieldBashChoiceModal', () => {
  it('renders both options with target/DC context, "<Option> <target>" radio names (multi-word target), and an inert Apply', () => {
    // Rendered with a multi-word target so the accessible names prove the
    // aria-label interpolation ("Push Goblin 2"): without it the computed
    // name would be the mashed label text ("Push — Push target 5 feet...")
    // and these role queries would fail. RAW 5-foot fallback copy lives here
    // (the options-driven copy lane is pinned in the action.options test).
    render(<ShieldBashChoiceModal {...makeProps({ targetName: 'Goblin 2' })} />);

    expect(screen.getByText('Shield Bash')).toBeInTheDocument();
    expect(screen.getByText(/Choose an effect for/)).toBeInTheDocument();
    expect(screen.getByText('Goblin 2')).toBeInTheDocument();
    expect(screen.getByText(/DC 13/)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: 'Push Goblin 2' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Prone Goblin 2' })).not.toBeChecked();
    expect(screen.getByText(/Push target 5 feet away from you/)).toBeInTheDocument();
    expect(screen.getByText(/Target gains Prone condition/)).toBeInTheDocument();

    const apply = screen.getByRole('button', { name: /Apply Effect/ });
    expect(apply).toBeDisabled();
    fireEvent.click(apply);
    expect(shieldBash.applyShieldBashEffect).not.toHaveBeenCalled();
    expect(baseProps.onClose).not.toHaveBeenCalled();
  });

  it('selects an option on click, enforces single-choice until Apply, and keeps zero inline styles when the highlight moves', () => {
    const { container } = render(<ShieldBashChoiceModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Push Orc' }));
    expect(screen.getByRole('radio', { name: 'Push Orc' })).toBeChecked();
    expect(screen.getByRole('button', { name: /Apply Effect/ })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: 'Prone Orc' }));
    expect(screen.getByRole('radio', { name: 'Prone Orc' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Push Orc' })).not.toBeChecked();
    expect(shieldBash.applyShieldBashEffect).not.toHaveBeenCalled();
    // Selection highlight is class-driven (fix#313 no-inline-style recipe —
    // container query post-selection covers the whole rendered tree).
    expect(container.querySelector('[style]')).toBeNull();
  });

  it.each(['Push', 'Prone'])(
    'dispatches %s with the exact payload, shows the result view, and closes via Done',
    async (option) => {
      const description = `Shield Bash: Orc ${option === 'Push' ? 'pushed 5 ft' : 'is Prone'}`;
      shieldBash.applyShieldBashEffect.mockResolvedValue({ type: 'popup', payload: { description } });
      const onClose = vi.fn();
      render(<ShieldBashChoiceModal {...makeProps({ onClose })} />);

      fireEvent.click(screen.getByRole('radio', { name: `${option} Orc` }));
      fireEvent.click(screen.getByRole('button', { name: /Apply Effect/ }));

      expect(shieldBash.applyShieldBashEffect).toHaveBeenCalledWith(expectedPayload(option));

      await waitFor(() => {
        expect(screen.getByText(description)).toBeInTheDocument();
      });
      expect(screen.queryByText(/Choose an effect for/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    },
  );

  it('dispatches skip without a selection and closes immediately', () => {
    shieldBash.applyShieldBashEffect.mockResolvedValue(null);
    const onClose = vi.fn();
    render(<ShieldBashChoiceModal {...makeProps({ onClose })} />);

    fireEvent.click(screen.getByRole('button', { name: /Skip \(do not consume use\)/ }));

    expect(shieldBash.applyShieldBashEffect).toHaveBeenCalledWith(expectedPayload('skip'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays in the choice view when apply resolves with a null result', async () => {
    shieldBash.applyShieldBashEffect.mockResolvedValue(null);
    render(<ShieldBashChoiceModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Push Orc' }));
    fireEvent.click(screen.getByRole('button', { name: /Apply Effect/ }));
    await waitFor(() => {
      expect(shieldBash.applyShieldBashEffect).toHaveBeenCalled();
    });

    expect(screen.getByText(/Choose an effect for/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Failed to apply/)).not.toBeInTheDocument();
    // selection retained, so the player can retry
    expect(screen.getByRole('radio', { name: 'Push Orc' })).toBeChecked();
    expect(screen.getByRole('button', { name: /Apply Effect/ })).not.toBeDisabled();
    // The null face releases the committed latch (nothing was written — the
    // handler returns null only for the skip leg), so the committed-note is
    // gone with it and the retained selection flows through a fresh dispatch.
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps the selection retryable when apply rejects', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    shieldBash.applyShieldBashEffect.mockRejectedValue(new Error('Network error'));
    render(<ShieldBashChoiceModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Push Orc' }));
    fireEvent.click(screen.getByRole('button', { name: /Apply Effect/ }));

    await waitFor(() => {
      expect(screen.getByText('Failed to apply Shield Bash: Network error')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Push Orc' })).toBeChecked();
    expect(screen.getByRole('button', { name: /Apply Effect/ })).not.toBeDisabled();
    // The failed dispatch releases the committed latch — the error face stays
    // retryable, not wedged behind a committed footer.
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    consoleError.mockRestore();
  });

  // ── Committed latch during the pending apply (fixpass#481 sibling, the
  // third ChooserModalFooter consumer): applyShieldBashEffect writes the
  // effect rows + ability_use log before resolving. The STR save already
  // resolved UPSTREAM in the attack pipeline (the rider handler awaits it
  // before the modal opens — no indefinite save-listener wait here, contrast
  // Open Hand), so the exposure is the short apply await, where a double-click
  // double-dispatched (double effect rows + double log). Fleet idiom: the
  // AttackRiderModal committed latch — state drives the footer's disabled
  // faces, the ref guards same-tick re-entry. The null/error faces release the
  // latch (pinned above: nothing written ⇒ retryable). handleSkip keeps its
  // own idiom (fire-and-forget + immediate close, no shared await — and the
  // committed footer disables it for the whole pending window anyway).
  describe('Committed latch during the pending apply', () => {
    // Deferred applyShieldBashEffect: models the real pending window — the
    // effect/log writes have dispatched and the await has NOT resolved.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('pins times(1)-during-pending: re-clicks never double-write effect rows', async () => {
      const { promise, resolve } = deferred();
      shieldBash.applyShieldBashEffect.mockReturnValue(promise);
      render(<ShieldBashChoiceModal {...makeProps()} />);
      fireEvent.click(screen.getByRole('radio', { name: 'Push Orc' }));

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix: without
      // the ref guard the second click re-dispatches (times(2)).
      await act(async () => {
        const applyBtn = screen.getByRole('button', { name: /Apply Effect/ });
        applyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        applyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(shieldBash.applyShieldBashEffect).toHaveBeenCalledTimes(1);

      // committed latch: both footer faces inert for the whole pending window;
      // the family committed-note shows; the decline hatch explains itself
      // (exact title bytes are the shared footer's — pinned in
      // ChooserModalFooter.labels.test.jsx, cite-don't-restate).
      expect(screen.getByRole('button', { name: /Apply Effect/ })).toBeDisabled();
      const skip = screen.getByRole('button', { name: /Skip \(do not consume use\)/ });
      expect(skip).toBeDisabled();
      expect(skip.getAttribute('title')).not.toBeNull();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — still no second dispatch.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Apply Effect/ }));
      });
      expect(shieldBash.applyShieldBashEffect).toHaveBeenCalledTimes(1);

      // The wait ends on the handler result: the chooser flips to the result
      // view — still exactly one dispatch for the whole cycle.
      await act(async () => {
        resolve({ type: 'popup', payload: { description: 'Shield Bash: Orc pushed 5 ft.' } });
      });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
      expect(shieldBash.applyShieldBashEffect).toHaveBeenCalledTimes(1);
    });
  });

  it('is not dismissed by clicking the overlay backdrop or the modal body', () => {
    const onClose = vi.fn();
    const { container } = render(<ShieldBashChoiceModal {...makeProps({ onClose })} />);

    // Class-independent: root element is the backdrop, its child the modal.
    const backdrop = container.firstElementChild;
    fireEvent.click(backdrop);
    fireEvent.click(backdrop.firstElementChild);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Apply Effect/ })).toBeInTheDocument();
  });

  it('derives Push copy from caller action.options value, falling back to the RAW 5 feet', () => {
    // Copy-normalization lane: the RAW Shield Bash feat fixes the push at
    // 5 feet (public/data/2024/feats.json:2633 "push the target 5 feet from
    // you") and every current caller passes value: 5 (shieldBash.js:158), so
    // the hardcoded copy was RULE-CORRECT (refuted with RAW cite). This pin
    // guarantees the honest middle: options-driven copy when present, RAW
    // default otherwise. Base-props lane (no options → "5 feet") is pinned
    // by the first test above.
    render(<ShieldBashChoiceModal {...makeProps({
      action: {
        name: 'Shield Bash',
        options: [
          { name: 'Push', effect: 'push', value: 10 },
          { name: 'Prone', effect: 'prone' },
        ],
      },
    })} />);

    expect(screen.getByText(/Push target 10 feet away from you/)).toBeInTheDocument();
    expect(screen.queryByText(/Push target 5 feet away from you/)).not.toBeInTheDocument();
    expect(screen.getByText(/Target gains Prone condition/)).toBeInTheDocument();
  });

  // Escaped-render regression (injection-audit Wave C #19, 2026-12-15): the
  // result face renders the handler description as JSX text (the old
  // dangerouslySetInnerHTML sink is gone) — a markup-laden targetName (the
  // GM-authored-data face shieldBash.js interpolates) must render LITERALLY,
  // never as injected elements. Mutant-discriminating against a sink
  // regression: the raw literal copy fails getByText (text split across
  // injected elements) and the element census bites independently.
  it('result copy escapes markup in targetName — literal text, zero element injection', async () => {
    const hostile = 'Shield Bash: <b>Bolgor</b> pushed 5 ft.';
    shieldBash.applyShieldBashEffect.mockResolvedValue({ type: 'popup', payload: { description: hostile } });
    const { container } = render(<ShieldBashChoiceModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Push Orc' }));
    fireEvent.click(screen.getByRole('button', { name: /Apply Effect/ }));
    await screen.findByRole('button', { name: 'Done' });

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });
});
