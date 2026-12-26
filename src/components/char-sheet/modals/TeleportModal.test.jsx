// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TeleportModal from './TeleportModal.jsx';

// ── Mocked modules ──
// Handler internals (movement, token relocation, extended-flag lifecycle) are
// covered by tempTeleportHandler.test.js and tempTeleportHandler.cla366-transposition.test.js.
// This file owns only the modal UI lane: view selection, copy, radios, exact
// payloads handed to confirmTeleport, and close handling.

vi.mock('../../../services/automation/handlers/class-warlock/tempTeleportHandler.js', () => ({
  confirmTeleport: vi.fn(),
  isExtendedAvailable: vi.fn(() => true),
}));

import * as tempTeleportHandler from '../../../services/automation/handlers/class-warlock/tempTeleportHandler.js';

// ── Test fixtures ──

const mockPlayerStats = { name: 'Paladin1', level: 5, hitPoints: 40 };
const mockCampaignName = 'test-campaign';

function makeProps(overrides) {
  return {
    playerStats: mockPlayerStats,
    campaignName: mockCampaignName,
    onClose: vi.fn(),
    ...(overrides || {}),
  };
}

function makeAction(overrides) {
  return {
    name: 'Misty Step',
    automation: {
      type: 'teleport',
      effect: 'teleport',
      ...(overrides?.automation || {}),
    },
    ...(overrides || {}),
  };
}

// ── Tests ──

describe('TeleportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tempTeleportHandler.isExtendedAvailable.mockReturnValue(true);
  });

  it('renders the standard modal with default distance selected and closes on Cancel', () => {
    const props = makeProps();
    render(<TeleportModal action={makeAction({ automation: { distance: '30 ft', extendedDistance: '60 ft' } })} {...props} />);

    expect(screen.getByText('Misty Step')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '30 ft— Standard teleport' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '60 ft— Once per Rage' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: /Teleport/ })).toBeInTheDocument();
    // No result state before confirming
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('falls back to 60 ft / 150 ft radios when automation omits distances', () => {
    render(<TeleportModal action={makeAction()} {...makeProps()} />);

    expect(screen.getByRole('radio', { name: '60 ft— Standard teleport' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '150 ft— Once per Rage' })).toBeInTheDocument();
  });

  // fixpass#1061 (ledger #34(i) deferred lane): the `characters` roster prop
  // (carried by the teleport-modal payload from the handler through both modal
  // hosts) rides through to confirmTeleport as the 6th arg — the shadow-step
  // leg consults the 2024 Blinded-immunity oracle with it at the save seam
  // (tempTeleportHandler applyImprovedShadowStep). This modal never spends
  // slots — consumedSlotLevel stays explicitly empty.
  it('submits the selected distance and roster through to confirmTeleport and shows the handler result', async () => {
    // Standard (default) leg with the roster threaded — payload must carry
    // useExtended=false and the roster as the 6th arg.
    const onClose = vi.fn();
    const roster = [{ name: 'Goblin', rules: '2024', immunities: ['blinded'] }];
    tempTeleportHandler.confirmTeleport.mockResolvedValue({
      type: 'popup',
      payload: { description: 'Teleported 60 ft' },
    });
    const action = makeAction({ automation: { distance: '30 ft', extendedDistance: '60 ft' } });
    const { unmount } = render(<TeleportModal action={action} {...makeProps({ onClose, characters: roster })} />);
    fireEvent.click(screen.getByRole('button', { name: /Teleport/ }));

    await waitFor(() => {
      expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledWith(
        action, mockPlayerStats, mockCampaignName, false, undefined, roster
      );
    });
    // findBy (waitFor-based): the waitFor above passes the instant the mock is
    // CALLED (synchronous with the click), but the result text only renders
    // after the mocked promise resolves and setResult/setApplied flush — a
    // bare getByText here races that microtask/scheduler window (load-sensitive
    // flake signature: committed-state DOM dump, result text absent).
    expect(await screen.findByText('Teleported 60 ft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    // Extended leg, no roster prop — selecting the extended radio must flip
    // the payload flag, and the absent roster must not be fabricated (the 6th
    // arg stays undefined).
    const props = makeProps();
    render(<TeleportModal action={action} {...props} />);
    const extendedRadio = screen.getByRole('radio', { name: '60 ft— Once per Rage' });
    fireEvent.click(extendedRadio);
    expect(extendedRadio).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Teleport/ }));

    await waitFor(() => {
      expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledWith(
        action, mockPlayerStats, mockCampaignName, true, undefined, undefined
      );
    });
  });

  it('disables the extended radio and blocks selection when unavailable', () => {
    tempTeleportHandler.isExtendedAvailable.mockReturnValue(false);
    const action = makeAction({ automation: { distance: '30 ft', extendedDistance: '60 ft' } });
    render(<TeleportModal action={action} {...makeProps()} />);

    expect(tempTeleportHandler.isExtendedAvailable).toHaveBeenCalledWith(mockPlayerStats.name, mockCampaignName);
    const extendedRadio = screen.getByRole('radio', { name: '60 ft— Already used this Rage' });
    expect(extendedRadio.disabled).toBe(true);
    fireEvent.click(extendedRadio);
    expect(extendedRadio).not.toBeChecked();
    expect(screen.getByRole('radio', { name: '30 ft— Standard teleport' })).toBeChecked();
    expect(tempTeleportHandler.confirmTeleport).not.toHaveBeenCalled();
  });

  it('moonlight step shows advantage copy instead of distance radios', () => {
    render(<TeleportModal action={makeAction({ name: 'Shadow Step' })} {...makeProps({ isMoonlightStep: true })} />);

    expect(screen.getByText('Gains Advantage on next attack roll.')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('shows the bring-allies note with ally count and destination range, hidden when flag is off', () => {
    const withAllies = makeAction({
      automation: { distance: '30 ft', bringAllies: true, allyCount: 3, teleportRange: '30 ft' },
    });
    const { unmount } = render(<TeleportModal action={withAllies} {...makeProps()} />);
    expect(screen.getByText(/bring up to 3 willing creatures/)).toBeInTheDocument();
    expect(screen.getByText(/within 30 ft of your destination/)).toBeInTheDocument();
    unmount();

    const withoutAllies = makeAction({ automation: { distance: '30 ft', bringAllies: false, allyCount: 0 } });
    render(<TeleportModal action={withoutAllies} {...makeProps()} />);
    expect(screen.queryByText(/bring up to/)).not.toBeInTheDocument();
  });

  it('swap modal shows fallback and custom distances, swaps with useExtended=false, Done closes', async () => {
    // Fallback leg: automation omits distance → copy must read "up to 30 ft"
    const fallbackAction = makeAction({ automation: { effect: 'teleport_swap_with_illusion' } });
    const { unmount } = render(<TeleportModal action={fallbackAction} {...makeProps()} />);
    expect(screen.getByText(/Swap places with your illusion \(up to 30 ft\)/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    unmount();

    // Custom distance + confirm flow
    const onClose = vi.fn();
    tempTeleportHandler.confirmTeleport.mockResolvedValue({
      type: 'popup',
      payload: { description: 'Swapped places with your illusion.' },
    });
    const action = makeAction({ automation: { effect: 'teleport_swap_with_illusion', distance: '45 ft' } });
    render(<TeleportModal action={action} {...makeProps({ onClose })} />);
    expect(screen.getByText(/up to 45 ft/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Swap/ }));
    await waitFor(() => {
      expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledWith(
        action, mockPlayerStats, mockCampaignName, false, undefined, undefined
      );
    });
    // findBy — same racing pattern as the standard leg above: mock-called
    // waitFor passes before the resolved result renders.
    expect(await screen.findByText('Swapped places with your illusion.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('elemental stride uses modal-built result and bypasses confirmTeleport', async () => {
    // Fallback leg: no teleport option in automation → "up to 30 ft"
    const fallbackAction = makeAction();
    const { unmount } = render(
      <TeleportModal action={fallbackAction} {...makeProps({ triggeredByElementalStride: true })} />
    );
    expect(screen.getByText(/Thunder/)).toBeInTheDocument();
    expect(screen.getByText(/Teleport up to 30 ft/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    unmount();

    // Custom distance + confirm
    const onClose = vi.fn();
    const action = makeAction({ automation: { options: [{ effect: 'teleport', teleportDistance: '60 ft' }] } });
    render(
      <TeleportModal action={action} {...makeProps({ triggeredByElementalStride: true, onClose })} />
    );
    expect(screen.getByText(/Teleport up to 60 ft/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Teleport/ }));
    await waitFor(() => {
      expect(screen.getByText(/Teleported 60 ft/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(tempTeleportHandler.confirmTeleport).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Escaped-render regression (injection-audit Wave C #15, 2026-12-15): the
  // applied-result face renders the handler description as JSX text (the old
  // dangerouslySetInnerHTML sink is gone) — a markup-laden targetName (the
  // GM-authored-data face interpolated by tempTeleportHandler's
  // Improved-Shadow-Step/Shared-Moonlight suffixes) must render LITERALLY,
  // never as injected elements. Mutant-discriminating against a sink
  // regression: the raw literal copy fails getByText (text split across
  // injected elements) and the element census bites independently.
  it('result copy escapes markup in targetName — literal text, zero element injection', async () => {
    const hostile = 'Misty Step: Teleported 60 ft to an unoccupied space you can see. Improved Shadow Step: <b>Bolgor</b> has perception disadvantage and must make a WIS save (DC 13) or be Blinded.';
    tempTeleportHandler.confirmTeleport.mockResolvedValue({
      type: 'popup',
      payload: { description: hostile },
    });
    const { container } = render(
      <TeleportModal action={makeAction({ automation: { distance: '30 ft' } })} {...makeProps()} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Teleport/ }));

    await screen.findByRole('button', { name: 'Done' });
    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
  // FLEET; ShieldBash #481 family idiom): ONE handleConfirm serves both
  // legs. The async leg is the discriminating one — raw-dispatchEvent
  // same-tick shape (#511/#521 mutant-discriminating): jsdom fires onClick
  // on programmatically disabled buttons, so the ref latch is the only guard
  // in the window — WITHOUT it the second dispatch re-fires confirmTeleport
  // (times(2): double token move + double log rows). HOLD verdict (#519
  // discipline): confirmTeleport cannot reject (sync setRuntimeValue mirror +
  // applyTeleportTokenMove internal catch + floating addEntry .catch) and no
  // retry face exists — the latch holds through the settle; the applied view
  // is the terminal truth. The elemental-stride sync leg is value-idempotent
  // (pure setResult/setApplied, no service/log axis) — the same ref closes
  // its window uniformly with no separately observable diff.
  it('same-tick double-press teleports once, commits both footer faces inert, and holds through the settle', async () => {
    let resolveTeleport;
    tempTeleportHandler.confirmTeleport.mockReturnValueOnce(
      new Promise(r => { resolveTeleport = r; })
    );
    const action = makeAction({ automation: { distance: '30 ft' } });
    render(<TeleportModal action={action} {...makeProps()} />);

    act(() => {
      const teleportBtn = screen.getByRole('button', { name: /Teleport/ });
      teleportBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      teleportBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Teleport/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Teleport/ }));
    expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledTimes(1);

    // The wait ends on the handler result: the applied view replaces the
    // chooser — one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveTeleport({ type: 'popup', payload: { description: 'Teleported 30 ft' } });
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(tempTeleportHandler.confirmTeleport).toHaveBeenCalledTimes(1);
  });
});
