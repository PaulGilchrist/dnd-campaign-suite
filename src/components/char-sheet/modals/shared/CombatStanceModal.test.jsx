// @maintained-by-ai 2026-11-27
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CombatStanceModal from './CombatStanceModal.jsx';

vi.mock('../../../../services/automation/handlers/combat/combatStanceHandler.js', () => ({
  applyStanceOption: vi.fn(),
}));

import * as combatStanceHandler from '../../../../services/automation/handlers/combat/combatStanceHandler.js';

const mockPlayerStats = { name: 'Throg', level: 12, class: { name: 'Barbarian' } };
const mockCampaignName = 'test-campaign';

const RAGE_OPTIONS = [
  { name: 'Bear', resistanceTypes: ['all_except_force_necrotic_psychic_radiant'] },
  { name: 'Eagle' },
  { name: 'Wolf' },
  { name: 'Falcon', flySpeed: 40, noArmor: true },
  { name: 'Lion' },
  { name: 'Ram' },
];

function makeProps(overrides = {}) {
  return {
    action: { name: 'Rage', automation: { type: 'stance', options: RAGE_OPTIONS } },
    playerStats: mockPlayerStats,
    campaignName: mockCampaignName,
    onClose: vi.fn(),
    ...overrides,
  };
}

describe('CombatStanceModal', () => {
  beforeEach(() => {
    combatStanceHandler.applyStanceOption.mockReset();
  });
  const radios = () => screen.queryAllByRole('radio');

  it('renders action name, instruction, and one radio per option with its effect text', () => {
    render(<CombatStanceModal {...makeProps()} />);

    expect(screen.getByText('Rage')).toBeInTheDocument();
    expect(screen.getByText(/Choose a primal aspect of your Rage/)).toBeInTheDocument();
    expect(radios()).toHaveLength(6);

    // Each stance shows the rules text players need to choose between them.
    expect(screen.getByText(/Resistance to all damage except Force, Necrotic, Psychic, Radiant/)).toBeInTheDocument();
    expect(screen.getByText(/Disengage and Dash as part of the bonus action/)).toBeInTheDocument();
    expect(screen.getByText(/Allies have Advantage on attack rolls against enemies within 5 ft/)).toBeInTheDocument();
    expect(screen.getByText(/Fly Speed equal to your Speed while raging/)).toBeInTheDocument();
    expect(screen.getByText(/Enemies within 5 ft have Disadvantage on attacks against targets other than you/)).toBeInTheDocument();
    expect(screen.getByText(/Melee hits cause Large or smaller creatures to have the Prone condition/)).toBeInTheDocument();
  });

  it('lists a custom stance option without effect text', () => {
    render(<CombatStanceModal {...makeProps({
      action: { name: 'Rage', automation: { type: 'stance', options: [{ name: 'Custom' }] } },
    })} />);

    expect(radios()).toHaveLength(1);
    expect(screen.getByText('Custom')).toBeInTheDocument();
    // Unknown stances render no effect line rather than a stale/bogus one.
    expect(screen.queryByText(/—/)).not.toBeInTheDocument();
  });

  it('uses elemental wording and activate label for non-Rage actions', () => {
    render(<CombatStanceModal {...makeProps({
      action: { name: 'ElementalStride', automation: { type: 'stance', options: [{ name: 'Cold' }] } },
    })} />);

    expect(screen.getByText(/Choose an elemental movement type/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activate ElementalStride/ })).toBeInTheDocument();
    expect(screen.getByText(/Ice Walk: Walk across icy\/water surfaces without checks; ignore ice\/snow difficult terrain/)).toBeInTheDocument();
  });

  it('computes dynamic effect text from option overrides and defaults', () => {
    render(<CombatStanceModal {...makeProps({
      action: {
        name: 'ElementalStride',
        automation: {
          type: 'stance',
          options: [
            { name: 'Fire', speedBonus: 15 },
            { name: 'Fire' },
            { name: 'Thunder', teleportDistance: '60 ft' },
            { name: 'Thunder' },
            { name: 'Lightning' },
          ],
        },
      },
    })} />);

    expect(screen.getByText(/Speed Boost: \+15 feet to Speed/)).toBeInTheDocument();
    expect(screen.getByText(/Speed Boost: \+10 feet to Speed/)).toBeInTheDocument();
    expect(screen.getByText(/Teleport up to 60 ft to an unoccupied space you can see/)).toBeInTheDocument();
    expect(screen.getByText(/Teleport up to 30 ft to an unoccupied space you can see/)).toBeInTheDocument();
    expect(screen.getByText(/Fly Speed equal to your Speed for 1 round/)).toBeInTheDocument();
  });

  it('keeps the modal usable but has nothing to select when automation is missing', () => {
    render(<CombatStanceModal {...makeProps({ action: { name: 'Rage' } })} />);

    expect(screen.getByText('Rage')).toBeInTheDocument();
    expect(radios()).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('enables Activate only after a selection, enforces single selection, and never applies without one', () => {
    render(<CombatStanceModal {...makeProps()} />);
    const activate = screen.getByRole('button', { name: /Activate Rage/ });
    expect(activate).toBeDisabled();

    fireEvent.click(activate);
    expect(combatStanceHandler.applyStanceOption).not.toHaveBeenCalled();

    fireEvent.click(radios()[0]);
    expect(activate).toBeEnabled();
    expect(radios()[0]).toBeChecked();

    fireEvent.click(radios()[1]);
    expect(radios()[0]).not.toBeChecked();
    expect(radios()[1]).toBeChecked();
  });

  it('submits the selection, replaces the picker with the plain-text result screen, and Done closes', async () => {
    const onClose = vi.fn();
    // Real producer copy: combatStanceHandler.describeChosenOption (:476-487)
    // emits `${option.name} chosen. ${effects} (${rage} Rage use(s) remaining)`
    // — plain text, no markup (Wave D2 #39).
    combatStanceHandler.applyStanceOption.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Rage', description: 'Bear chosen. Resistance to Acid, Bludgeoning, Cold, Fire, Lightning, Piercing, Poison, Slashing, Thunder (0 Rage use(s) remaining)' },
    });

    render(<CombatStanceModal {...makeProps({ onClose })} />);
    fireEvent.click(radios()[0]);
    fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));

    await waitFor(() => {
      expect(screen.getByText('Done')).toBeInTheDocument();
    });
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Rage' }),
      mockPlayerStats,
      mockCampaignName,
      'Bear'
    );

    // Result screen: selection UI and Cancel are gone, description is rendered
    // as JSX text (Wave D2 #39 PLAIN-ESCAPE — migrated from the old fixture-markup
    // pin that mocked `<strong>Bear</strong>` and asserted the injected element).
    expect(screen.queryByText(/Choose a primal aspect/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Activate Rage/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    const body = document.querySelector('.sp-body');
    expect(body.textContent).toContain('Bear chosen. Resistance to Acid');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D2 #39, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (option name + effect text, rules-data face via
  // combatStanceHandler.js buildStanceDescription :148-162 / describeChosenOption
  // :476-487) must render LITERALLY, never as injected elements. The old
  // dangerouslySetInnerHTML sink parsed description markup as raw HTML. Both
  // legs are mutant-discriminating against a sink regression: under the old
  // sink getByText(full literal copy) fails (text split across injected
  // elements) AND the element census bites independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = '<strong>Bear</strong> chosen. Resistance to <em>Acid</em> <img src=x> (0 Rage use(s) remaining)';
    combatStanceHandler.applyStanceOption.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Rage', description: hostile },
    });

    const { container } = render(<CombatStanceModal {...makeProps()} />);
    fireEvent.click(radios()[0]);
    fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));

    await waitFor(() => {
      expect(screen.getByText('Done')).toBeInTheDocument();
    });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });

  // Two contracts under the committed latch (fixpass#SUB-BATCH-C B4-FAMILY
  // SELF-APPLY FLEET — the fleet's CATCH-RELEASE member, FiendishLegacyModal
  // shape): a REJECT releases the latch (the try/catch → setError face IS the
  // retry face — #510-#512 law), so the user retries from the same modal; a
  // description-less RESOLVE holds (terminal truth — the catch leg is the only
  // release path), leaving the chooser COMMITTED-INERT.
  it('a rejection releases the latch for retry, while a no-description resolve leaves the selection view committed-inert', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    combatStanceHandler.applyStanceOption.mockRejectedValue(new Error('Failed to apply stance'));

    render(<CombatStanceModal {...makeProps()} />);
    fireEvent.click(radios()[0]);
    fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));

    await waitFor(() => {
      expect(screen.getByText('Failed to apply Rage: Failed to apply stance')).toBeInTheDocument();
    });
    // No success screen; the user can retry from the same modal.
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeEnabled();

    // A handler result without a description must not render a blank success
    // screen — and under the held latch the chooser is committed-inert.
    combatStanceHandler.applyStanceOption.mockResolvedValue(null);
    fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));

    await waitFor(() => {
      expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // Committed-inert contract: the resolved settle holds the latch — both
    // footer faces disabled + the family committed-note.
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    consoleError.mockRestore();
  });

  // ── Latch / committed-face legs (fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY
  // FLEET — ShieldBash #481 / #510 / #511 / #519 / #521 / #524 / #528 / #551
  // idiom) ──
  // Raw-dispatchEvent same-tick shape (#511/#521 mutant-discriminating): jsdom
  // fires onClick on programmatically disabled buttons, so the ref latch is the
  // only guard in the window; WITHOUT it the second dispatch re-fires
  // applyStanceOption (times(2): double resource spend + double activeBuffs
  // write + double log rows).
  it('same-tick double-press on Activate Rage applies once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveStamp;
    combatStanceHandler.applyStanceOption.mockReturnValueOnce(new Promise(r => { resolveStamp = r; }));
    render(<CombatStanceModal {...makeProps()} />);
    fireEvent.click(radios()[0]);

    act(() => {
      const btn = screen.getByRole('button', { name: /Activate Rage/ });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(1);

    // The wait ends on the activation result: the result view replaces the
    // chooser — one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveStamp({
        type: 'popup',
        payload: { type: 'automation_info', name: 'Rage', description: 'Bear chosen. (0 Rage use(s) remaining)' },
      });
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(1);
  });

  // Catch-release window pin (the #510-#512 law made concrete — the batch's one
  // mandated release): a REJECTED dispatch releases the latch mid-window — the
  // committed face lifts, the error face is the retry face, and the retained
  // selection retries instead of wedging behind a committed dead-end.
  // Mutant-discriminating against a hold-leg regression: a held latch would
  // leave both footer faces inert with the note after the reject flush.
  it('a rejection during the pending window RELEASES the latch — the error face is the retry face, never a wedge', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    let rejectStamp;
    combatStanceHandler.applyStanceOption.mockReturnValueOnce(new Promise((_r, rej) => { rejectStamp = rej; }));
    render(<CombatStanceModal {...makeProps()} />);
    fireEvent.click(radios()[0]);

    act(() => {
      const btn = screen.getByRole('button', { name: /Activate Rage/ });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    // The double-press stands down on the latch DURING the pending window…
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // …the reject flushes: catch-release lifts the latch, the error paragraph
    // is the retry face, the committed note is gone.
    await act(async () => {
      rejectStamp(new Error('Failed to apply stance'));
    });
    expect(consoleError).toHaveBeenCalledWith('Rage failed', expect.any(Error));
    expect(screen.getByText('Failed to apply Rage: Failed to apply stance')).toBeInTheDocument();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activate Rage/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(radios()[0]).toBeChecked();

    // The released face is live: a retry reaches the seam again and swaps to
    // the result view.
    combatStanceHandler.applyStanceOption.mockResolvedValueOnce({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Rage', description: 'Bear chosen. (0 Rage use(s) remaining)' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Activate Rage/ }));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(combatStanceHandler.applyStanceOption).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('closes only via Cancel — overlay and modal shell clicks are ignored', () => {
    const onClose = vi.fn();
    render(<CombatStanceModal {...makeProps({ onClose })} />);

    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
