// @maintained-by-ai 2026-12-02
// Canonical lane for BonusActionChoiceModal UI: selection gating, handler seam args,
// applied-state swap, close paths (Cancel/Done only), the modal's own CLA-067
// per-option log suffixes (sole ability_use writer — one-row-per-use), and its
// internal-skill-check dispatch for Sleight of Hand / Thieves' Tools. Handler-side
// grants and the ZERO-log-row handler pin are owned by
// bonusActionChoiceHandler.test.js; event CONSUMER routing is owned by
// CharAbilities.event-context.test.jsx — not duplicated here.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BonusActionChoiceModal from './BonusActionChoiceModal.jsx';

vi.mock('../../../../services/automation/handlers/combat/bonusActionChoiceHandler.js', () => ({
  applyBonusActionChoice: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import * as bonusActionHandler from '../../../../services/automation/handlers/combat/bonusActionChoiceHandler.js';
import * as logService from '../../../../services/ui/logService.js';

const baseAction = {
  name: 'Cunning Action',
  automation: {
    oncePerTurn: true,
    options: [
      { name: 'Dash', description: 'Double movement speed until end of turn.' },
      { name: 'Disengage', description: 'Movement doesn\'t provoke opportunity attacks.' },
      { name: 'Hide', description: 'Make a Dexterity (Stealth) check to hide.' },
    ],
  },
};

const fastHandsAction = {
  name: 'Fast Hands',
  automation: {
    oncePerTurn: true,
    options: [
      { name: 'Sleight of Hand', description: 'Make a Sleight of Hand check.' },
      { name: "Thieves' Tools", description: 'Use thieves\' tools.' },
    ],
  },
};

const baseProps = {
  action: baseAction,
  playerStats: { name: 'Rogue1', level: 3 },
  campaignName: 'test-campaign',
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...(overrides || {}) };
}

function popupResult(description, name = 'Cunning Action') {
  return {
    type: 'popup',
    payload: { type: 'automation_info', name, description, automation: baseAction.automation },
  };
}

function selectOption(index) {
  fireEvent.click(document.querySelectorAll('input[type="radio"]')[index]);
}

async function applyBonusAction(index) {
  selectOption(index);
  fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });
}

describe('BonusActionChoiceModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Explicit default every test: clearAllMocks clears calls but not
    // implementations, so per-test overrides must not leak sideways.
    bonusActionHandler.applyBonusActionChoice.mockResolvedValue(popupResult('Selected.'));
  });

  describe('selection and apply flow', () => {
    it('renders options and enables Apply only once a radio is selected', () => {
      render(<BonusActionChoiceModal {...makeProps()} />);
      expect(screen.getByText('Cunning Action')).toBeInTheDocument();
      expect(screen.getByText('Choose a Bonus Action:')).toBeInTheDocument();
      ['Dash', 'Disengage', 'Hide'].forEach((name) => {
        expect(screen.getByText(name)).toBeInTheDocument();
      });
      const apply = screen.getByRole('button', { name: /Use Bonus Action/ });
      expect(apply).toBeDisabled();

      selectOption(0);
      expect(document.querySelectorAll('input[type="radio"]')[0].checked).toBe(true);
      expect(apply).toBeEnabled();
    });

    it.each([
      { option: 'Dash', index: 0 },
      { option: 'Disengage', index: 1 },
    ])('sends selected option ($option) to the handler, swaps to result view, and Done closes', async ({ option, index }) => {
      const onClose = vi.fn();
      bonusActionHandler.applyBonusActionChoice.mockResolvedValue(popupResult(`${option} selected.`));
      render(<BonusActionChoiceModal {...makeProps({ onClose })} />);
      await applyBonusAction(index);

      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledWith(
        baseAction, baseProps.playerStats, 'test-campaign', option
      );
      expect(document.querySelector('.sp-body').textContent).toContain(`${option} selected`);
      expect(screen.queryByText('Choose a Bonus Action:')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Use Bonus Action/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    // Null-result settle under the committed latch (fixpass#SUB-BATCH-C
    // B4-FAMILY SELF-APPLY FLEET): the null arm is unreachable from this face
    // (every applyBonusActionChoice leg returns a popup object) and a no-result
    // settle is a RESOLVED settle — terminal truth, not a reject. The chooser
    // stays but COMMITTED-INERT: both footer faces disabled + the family
    // committed-note (no re-click invitation).
    it('stays on the selection view — committed-inert under the held latch — when the handler returns no result', async () => {
      bonusActionHandler.applyBonusActionChoice.mockResolvedValue(null);
      render(<BonusActionChoiceModal {...makeProps()} />);
      selectOption(0);
      fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
      await waitFor(() => {
        expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalled();
      });
      expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
      expect(screen.getByText('Choose a Bonus Action:')).toBeInTheDocument();
      // Committed-inert contract: the held latch disables both footer faces
      // and shows the family committed-note.
      expect(screen.getByRole('button', { name: /Use Bonus Action/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledTimes(1);
    });

    // ── Latch / committed-face legs (fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY
    // FLEET — ShieldBash #481 / #510 / #511 / #519 / #521 / #524 / #528 / #551
    // idiom) ──
    // Raw-dispatchEvent same-tick shape (#511/#521 mutant-discriminating): jsdom
    // fires onClick on programmatically disabled buttons, so the ref latch is
    // the only guard in the window; WITHOUT it the second dispatch re-fires the
    // whole commit (times(2): double grant write + double ability_use row +
    // double bonusAction charge). The latch HOLDS (#519 release assessment):
    // the chain cannot reject and no retry face exists — the result view
    // replaces the chooser on settle.
    it('same-tick double-press on Use Bonus Action commits once, charges once, commits both footer faces inert, and swaps to the result view', async () => {
      let resolveApply;
      bonusActionHandler.applyBonusActionChoice.mockReturnValueOnce(
        new Promise(r => { resolveApply = r; })
      );
      render(<BonusActionChoiceModal {...makeProps()} />);
      selectOption(0);

      act(() => {
        const btn = screen.getByRole('button', { name: /Use Bonus Action/ });
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledTimes(1);

      // Committed face: both footer faces inert for the whole pending window
      // plus the family committed-note.
      expect(screen.getByRole('button', { name: /Use Bonus Action/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — still no second dispatch.
      fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledTimes(1);

      // The wait ends on the commit result: the result view replaces the
      // chooser — one dispatch for the whole cycle, latch still held.
      await act(async () => {
        resolveApply(popupResult('Dash selected: You take the Dash bonus action.'));
      });
      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledTimes(1);
      // ONE ability_use row for the whole commit (one-row-per-use invariant).
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
    });

    it('renders an empty result body when the result has no payload', async () => {
      bonusActionHandler.applyBonusActionChoice.mockResolvedValue({ type: 'popup' });
      render(<BonusActionChoiceModal {...makeProps()} />);
      await applyBonusAction(0);
      expect(document.querySelector('.sp-body').textContent).toBe('');
    });

    // ── Escaped-render regression (Wave D2 #41, injection-audit PLAIN-ESCAPE):
    // the result face renders result.payload.description as JSX text — a
    // markup-laden description (chosen option + grant detail, rules-data face
    // via bonusActionChoiceHandler.js:171 ← grant() legs :37/:53/:80/:82 +
    // option.description data plain both disks) must render LITERALLY, never
    // as injected elements. The old dangerouslySetInnerHTML sink parsed
    // description markup as raw HTML. Both legs are mutant-discriminating
    // against a sink regression: under the old sink getByText(full literal
    // copy) fails (text split across injected elements) AND the element
    // census bites independently.
    it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
      const hostile = 'Dash selected: You take the Dash bonus action. Speed doubled <strong>30</strong> → <em>60</em> ft <img src=x>.';
      bonusActionHandler.applyBonusActionChoice.mockResolvedValueOnce(popupResult(hostile));
      const { container } = render(<BonusActionChoiceModal {...makeProps()} />);
      await applyBonusAction(0);
      // Literal render: the RAW markup string is one text node's content.
      expect(screen.getByText(hostile)).toBeInTheDocument();
      // Escaped bytes present, and NO element was injected into the body.
      const body = container.querySelector('.sp-body');
      expect(body.innerHTML).toContain('&lt;');
      expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
    });

    it('closes only via Cancel — overlay and inner-modal clicks never close', () => {
      const onClose = vi.fn();
      render(<BonusActionChoiceModal {...makeProps({ onClose })} />);
      fireEvent.click(document.querySelector('.sp-overlay'));
      fireEvent.click(document.querySelector('.sp-modal'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('option sources', () => {
    it.each([
      { label: 'no automation', action: { name: 'Empty Action' } },
      { label: 'null automation', action: { name: 'Null Automation', automation: null } },
      { label: 'empty options array', action: { name: 'Empty Options', automation: { options: [] } } },
    ])('renders disabled Apply with no radios when $label', ({ action }) => {
      render(<BonusActionChoiceModal {...makeProps({ action })} />);
      expect(screen.getByText(action.name)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Use Bonus Action/ })).toBeDisabled();
      expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    });

    it('uses options prop when provided, ignoring action.automation.options', () => {
      render(
        <BonusActionChoiceModal
          {...makeProps({ action: baseAction, options: [{ name: 'Hide', description: 'Hide desc' }] })}
        />
      );
      expect(screen.getByText('Hide')).toBeInTheDocument();
      expect(screen.queryByText('Dash')).not.toBeInTheDocument();
      expect(screen.queryByText('Disengage')).not.toBeInTheDocument();
    });
  });

  describe('campaign logging and skill-check events', () => {
    // CLA-067: the old fallback mislabeled every Cunning Action option as "Object use".
    // One-row-per-use (backlog 2026-12-02 run AB): the modal confirm row is the SOLE
    // ability_use writer — cross-lane total == 1 is pinned end-to-end by
    // BonusActionChoiceModal.one-row-per-use.test.jsx.
    it.each([
      { index: 0, option: 'Dash', suffix: 'Speed doubled until the end of the turn' },
      { index: 1, option: 'Disengage', suffix: 'No Opportunity Attacks until the end of the turn' },
      { index: 2, option: 'Hide', suffix: 'Dexterity (Stealth) check initiated' },
    ])('logs exactly one per-option suffix row for $option', async ({ index, option, suffix }) => {
      bonusActionHandler.applyBonusActionChoice.mockResolvedValue(popupResult(`${option} selected.`));
      render(<BonusActionChoiceModal {...makeProps()} />);
      await applyBonusAction(index);
      await waitFor(() => {
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
      });
      expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'ability_use',
        characterName: 'Rogue1',
        abilityName: 'Cunning Action',
        description: `${option} selected — ${suffix}`,
      });
    });

    it.each([
      { index: 0, option: 'Sleight of Hand', suffix: 'Dexterity (Sleight of Hand) check initiated', detail: { skillName: 'Sleight of Hand', checkType: 'skill' } },
      { index: 1, option: "Thieves' Tools", suffix: "Thieves' Tools check initiated", detail: { skillName: "Thieves' Tools", checkType: 'check' } },
    ])('logs and dispatches internal-skill-check for $option', async ({ index, option, suffix, detail }) => {
      const events = [];
      const listener = (e) => events.push(e.detail);
      window.addEventListener('internal-skill-check', listener);
      try {
        bonusActionHandler.applyBonusActionChoice.mockResolvedValue(popupResult(`${option} selected.`, 'Fast Hands'));
        render(<BonusActionChoiceModal {...makeProps({ action: fastHandsAction })} />);
        await applyBonusAction(index);
        await waitFor(() => {
          expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'Rogue1',
            abilityName: 'Fast Hands',
            description: `${option} selected — ${suffix}`,
          });
        });
        expect(events).toEqual([detail]);
      } finally {
        window.removeEventListener('internal-skill-check', listener);
      }
    });

    it('falls back to a generic suffix for custom options and dispatches no skill-check event', async () => {
      const events = [];
      const listener = (e) => events.push(e.detail);
      window.addEventListener('internal-skill-check', listener);
      try {
        const action = {
          name: 'Misty Step',
          automation: { options: [{ name: 'Cast Misty Step', description: 'Teleport up to 30 feet.' }] },
        };
        bonusActionHandler.applyBonusActionChoice.mockResolvedValue(popupResult('Cast.', 'Misty Step'));
        render(<BonusActionChoiceModal {...makeProps({ action })} />);
        await applyBonusAction(0);
        await waitFor(() => {
          expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'Rogue1',
            abilityName: 'Misty Step',
            description: 'Cast Misty Step selected — Bonus action used',
          });
        });
        expect(events).toEqual([]);
      } finally {
        window.removeEventListener('internal-skill-check', listener);
      }
    });
  });
});
