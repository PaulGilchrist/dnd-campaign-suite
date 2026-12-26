// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// EffectAdder away-refusal notice lane (QA run CH 2026-12-09): the stale-modal
// race — modal opened while present, Split Party parks the creature away, GM
// presses Apply — refuses with ZERO writes (owner ruling 2026-11-10, pinned by
// createEffectAdderHandlers.test.jsx 'away target refusal') and now keeps the
// modal OPEN with a visible inline notice (CLA-019 "refusal must be visible"
// doctrine), instead of the old silent unmount. Re-presenting the target
// clears the notice and the apply lane works again.
// NOT owned here (cited, not cloned):
//   #839 createEffectAdderHandlers.test.jsx — zero-write dispatch + {awayRefusal}
//        return shape for all three tabs.
//   EffectAdder.suppression-notice.test.jsx — the immunity-notice pattern copied.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

const AWAY_NOTICE = 'Bo is away from the party — rejoin them before adding effects';
const AWAY_ROW = { name: 'Bo', type: 'player', away: true };
const PRESENT_ROW = { name: 'Bo', type: 'player' };
const AWAY_OUTCOME = { awayRefusal: true, targetName: 'Bo' };

describe('EffectAdder - away-refusal notice', () => {
  let props;

  const mount = (over = {}) => render(<EffectAdder {...props} {...over} />);

  beforeEach(() => {
    props = {
      targetName: 'Bo',
      initialTab: 'conditions',
      onCancel: vi.fn(),
      onApply: vi.fn(),
      creatures: [AWAY_ROW],
    };
  });

  const pressApplyAndExpectNotice = async ({ container }) => {
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent(AWAY_NOTICE);
    expect(notice).toHaveClass('ea-away-notice');
    // Modal stays open: overlay + target heading still mounted, nothing cancelled.
    expect(container.querySelector('.ea-overlay')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bo' })).toBeInTheDocument();
    expect(props.onCancel).not.toHaveBeenCalled();
  };

  it('conditions-tab Apply on an away target keeps the modal open with the inline notice', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    const view = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    await pressApplyAndExpectNotice(view);
    expect(props.onApply).toHaveBeenCalledWith('conditions', expect.objectContaining({ target: 'Bo', conditionKey: 'blinded' }));
  });

  it('effects-tab Apply on an away target keeps the modal open with the inline notice', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    const view = mount({ initialTab: 'effects' });
    fireEvent.click(screen.getByRole('button', { name: /Goad/ }));
    await pressApplyAndExpectNotice(view);
    expect(props.onApply).toHaveBeenCalledWith('effects', expect.objectContaining({ target: 'Bo', effectKey: 'goad' }));
  });

  it('concentration-tab Apply on an away target keeps the modal open with the inline notice', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    const view = mount({ initialTab: 'concentration' });
    fireEvent.change(screen.getByLabelText(/Spell Name/), { target: { value: 'Shield of Faith' } });
    await pressApplyAndExpectNotice(view);
    expect(props.onApply).toHaveBeenCalledWith('concentration', expect.objectContaining({ target: 'Bo', spellName: 'Shield of Faith' }));
  });

  it('successful add (modal-closing outcome) renders zero notice', async () => {
    props.onApply.mockResolvedValue(undefined); // handler closes the modal itself on success
    const { container } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => expect(props.onApply).toHaveBeenCalledTimes(1));
    await waitFor(() => undefined);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('.ea-away-notice')).toBeNull();
  });

  it('the notice survives a tab switch (the target is still away)', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(AWAY_NOTICE);

    fireEvent.click(screen.getByRole('button', { name: 'Effects' }));
    expect(screen.getByRole('alert')).toHaveTextContent(AWAY_NOTICE);
  });

  it('re-presenting the target clears the notice and the next Apply succeeds', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    const { rerender } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(AWAY_NOTICE);

    // The target rejoins (the mounted tab adopts the re-presented cs row): the
    // stale notice disappears without any new interaction.
    props.onApply.mockResolvedValue(undefined);
    rerender(<EffectAdder {...props} creatures={[PRESENT_ROW]} />);
    expect(screen.queryByRole('alert')).toBeNull();

    // Apply now flows through to the (present) handler.
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(props.onApply).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Cancel still closes a modal parked on the refusal notice', async () => {
    props.onApply.mockResolvedValue(AWAY_OUTCOME);
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Blinded' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(AWAY_NOTICE);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
