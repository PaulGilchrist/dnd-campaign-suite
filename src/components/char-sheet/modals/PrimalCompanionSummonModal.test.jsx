// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PrimalCompanionSummonModal from './PrimalCompanionSummonModal.jsx';

vi.mock('../../../services/automation/handlers/class-ranger/primalCompanionHandler.js', () => ({
  confirmPrimalCompanionSummon: vi.fn(),
}));

import * as primalCompanionHandler from '../../../services/automation/handlers/class-ranger/primalCompanionHandler.js';

const baseProps = {
  action: {
    name: 'Summon Primal Companion',
    automation: {
      companionTypes: [
        {
          name: 'Beast of the Land',
          size: 'Medium',
          acFormula: '13 + WIS modifier',
          hpBase: 7,
          hpPerLevel: 5,
          speed: '40 ft',
          attacks: [{ name: 'Bite', damageDice: '1d6 + WIS modifier', damageFlat: '', damageType: 'Slashing' }],
        },
        {
          name: 'Beast of the Sea',
          size: 'Medium',
          acFormula: '13 + WIS modifier',
          hpBase: 7,
          hpPerLevel: 5,
          speed: '30 ft',
          specialSpeed: 'Swim 30 ft',
          attacks: [{ name: 'Bite', damageDice: '1d6 + WIS modifier', damageFlat: '', damageType: 'Piercing' }],
        },
        {
          name: 'Beast of the Sky',
          size: 'Small',
          acFormula: '13 + WIS modifier',
          hpBase: 5,
          hpPerLevel: 4,
          speed: '20 ft',
          specialSpeed: 'Fly 40 ft',
          attacks: [{ name: 'Beak', damageDice: '1d4 + WIS modifier', damageFlat: '', damageType: 'Piercing' }],
        },
      ],
    },
  },
  playerStats: { name: 'Ranger1', level: 5 },
  campaignName: 'test-campaign',
  onClose: vi.fn(),
};

function renderModal(overrides) {
  return render(<PrimalCompanionSummonModal {...baseProps} {...(overrides || {})} />);
}

async function summonSelected() {
  fireEvent.click(screen.getByRole('radio', { name: /Beast of the Sea/ }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Summon Primal Companion/ }));
  });
}

describe('PrimalCompanionSummonModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists every companion type with its AC, HP, speed, and attack stats, with Cancel and a disabled Summon button', () => {
    const { container } = renderModal();
    expect(screen.getByText('Choose a primal beast to bond with:')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Summon Primal Companion/ })).toBeDisabled();
    // one selectable radio per companion type
    expect(screen.getAllByRole('radio')).toHaveLength(3);

    const body = container.querySelector('.sp-body');
    expect(body.textContent).toContain('Beast of the Land');
    expect(body.textContent).toContain('Medium');
    expect(body.textContent).toContain('AC 13 + WIS modifier, HP 7+5xRanger level');
    expect(body.textContent).toContain('Speed: 40 ft');
    expect(body.textContent).toContain('Bite: 1d6 + WIS modifier Slashing');
    // specialSpeed and per-type variant stats render too
    expect(body.textContent).toContain('Speed: 30 ft, Swim 30 ft');
    expect(body.textContent).toContain('HP 5+4xRanger level');
    expect(body.textContent).toContain('Beak: 1d4 + WIS modifier Piercing');
  });

  it('omits stat lines for missing fields rather than rendering "undefined" (ledger :194)', () => {
    const { container } = renderModal({
      action: {
        name: 'Summon Primal Companion',
        automation: {
          companionTypes: [
            { name: 'Peaceful Beast', size: 'Medium', hpBase: 10, hpPerLevel: 3, attacks: [] },
          ],
        },
      },
    });
    const body = container.querySelector('.sp-body');
    expect(body.textContent).toContain('Peaceful Beast');
    expect(body.textContent).toContain('HP 10+3xRanger level');
    expect(body.textContent).not.toContain('undefined');
    expect(body.textContent).not.toContain('AC');
    expect(body.textContent).not.toContain('Speed');
    expect(body.textContent).not.toContain('Attack');
    expect(body.textContent).not.toContain('Bite');
  });

  it('gates Summon on a selection, submits the newest pick, and stays on the selection screen when the handler returns no result', async () => {
    primalCompanionHandler.confirmPrimalCompanionSummon.mockResolvedValue(null);
    const onClose = vi.fn();
    renderModal({ onClose });
    const summonBtn = screen.getByRole('button', { name: /Summon Primal Companion/ });

    fireEvent.click(summonBtn);
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: /Beast of the Land/ }));
    expect(summonBtn).toBeEnabled();

    // switching selection stays enabled, marks only the newest pick, and submits it
    fireEvent.click(screen.getByRole('radio', { name: /Beast of the Sea/ }));
    expect(summonBtn).toBeEnabled();
    expect(screen.getByRole('radio', { name: /Beast of the Sea/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Beast of the Land/ })).not.toBeChecked();

    await act(async () => {
      fireEvent.click(summonBtn);
    });
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledTimes(1);
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Summon Primal Companion' }),
      expect.objectContaining({ name: 'Ranger1' }),
      'test-campaign',
      'Beast of the Sea',
    );

    // a null result keeps the selection UI in place — no result screen, no close
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByText('Choose a primal beast to bond with:')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // Latch holds through the null settle (#519 HOLD): the selection UI stays
    // but BOTH footer faces are inert + the committed-note up — the committed
    // dispatch is terminal truth; no re-arm behind a null anomaly.
    expect(screen.getByRole('button', { name: /Summon Primal Companion/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
  });

  it('replaces the selection UI with the plain-text result description and closes via Done after a successful summon', async () => {
    // Producer-shape plain copy — mirrors primalCompanionHandler.js:353
    // (`${casterName} summons a Primal Companion (${selectedType}). It acts on…`).
    primalCompanionHandler.confirmPrimalCompanionSummon.mockResolvedValue({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Summon Primal Companion',
        description: 'Ranger1 summons a Primal Companion (Beast of the Sea). It acts on your turn, right after you.',
      },
    });
    const onClose = vi.fn();
    const { container } = renderModal({ onClose });
    await summonSelected();

    const copy = 'Ranger1 summons a Primal Companion (Beast of the Sea). It acts on your turn, right after you.';
    await waitFor(() => expect(screen.getByText(copy)).toBeInTheDocument());
    const body = container.querySelector('.sp-body');
    expect(body.textContent).toContain(copy);
    expect(screen.queryByText('Choose a primal beast to bond with:')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Beast of the Sea/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #27, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (caster name + companion type, rules-data face
  // via primalCompanionHandler.js confirmPrimalCompanionSummon) must render
  // LITERALLY, never as injected elements. The old dangerouslySetInnerHTML
  // sink (:29) parsed description markup as raw HTML. Both legs are
  // mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
  it('result copy escapes markup — literal text, zero element injection', async () => {
    primalCompanionHandler.confirmPrimalCompanionSummon.mockResolvedValue({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Summon Primal Companion',
        description: '<b>Bolgor</b> summons a Primal Companion (<img src=x>). It acts on your turn, right after you.',
      },
    });
    const { container } = renderModal();
    await summonSelected();

    const hostile = '<b>Bolgor</b> summons a Primal Companion (<img src=x>). It acts on your turn, right after you.';
    await waitFor(() => expect(screen.getByText(hostile)).toBeInTheDocument());
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  it('closes on Cancel but not on overlay click', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByText('Choose a primal beast to bond with:').closest('.sp-overlay'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders an empty, disabled selection screen when the action data is missing', () => {
    // action?.automation?.companionTypes || [] — the null action exercises every optional link
    renderModal({ action: null });
    expect(screen.getByText('Primal Companion')).toBeInTheDocument();
    expect(screen.getByText('Choose a primal beast to bond with:')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Summon Primal Companion/ })).toBeDisabled();
  });

  // ── Committed latch (fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A;
  // ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom) ──
  // handleConfirm awaits confirmPrimalCompanionSummon INLINE (self-apply — the
  // result face swaps the view only post-resolve), so a same-tick double-press
  // re-fires the summon over the window: the creature push + sort + storage.set
  // re-run against the sync-mirror summary — a SECOND same-named Primal
  // Companion row on the board (the unconditional creatures.push duplicates it;
  // the targetEffects dedupe does not guard the creatures array). Raw-dispatchEvent
  // shape (#511/#521 mutant-discriminating): jsdom fires onClick on
  // programmatically disabled buttons, so the ref latch is the only guard in the
  // window — WITHOUT it the second press re-enters the handler. The hanging
  // first settle holds the await window open so the committed face is observable
  // mid-window; the post-flush re-click leg proves the held latch survives.
  it('same-tick double-press summons ONCE — the second press stands down on the latch (committed face inert)', async () => {
    let resolveConfirm;
    primalCompanionHandler.confirmPrimalCompanionSummon.mockReturnValueOnce(
      new Promise(r => { resolveConfirm = r; })
    );
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByRole('radio', { name: /Beast of the Sea/ }));

    act(() => {
      const summon = screen.getByRole('button', { name: /Summon Primal Companion/ });
      summon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      summon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch with the exact args.
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledTimes(1);
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Summon Primal Companion' }),
      expect.objectContaining({ name: 'Ranger1' }),
      'test-campaign',
      'Beast of the Sea',
    );

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Summon Primal Companion/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Summon Primal Companion/ }));
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledTimes(1);

    // The wait ends: the summon completes EXACTLY ONCE — result screen, one
    // dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveConfirm({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Summon Primal Companion',
          description: 'Ranger1 summons a Primal Companion (Beast of the Sea). It acts on your turn, right after you.',
        },
      });
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(primalCompanionHandler.confirmPrimalCompanionSummon).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
