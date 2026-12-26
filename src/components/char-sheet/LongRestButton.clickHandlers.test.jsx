// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * LongRestButton.clickHandlers.test.jsx — owns the CLICK-DISPATCH seam.
 *
 * Lane ownership for LongRestButton tests:
 *  - This file: clicking the button dispatches through handleLongRest with
 *    exact args to applyLongRest, and branches correctly — falsy celestial
 *    payload completes the rest immediately (single zero-arg onLongRest, no
 *    modal, no game-state writes); truthy payload opens the Celestial
 *    Resilience modal with the FULL prop set (prose interpolated from the
 *    grant's own maxTargets/tempHp data, fix#164) and defers everything
 *    else. Also pins the in-flight double-click latch (run2#1976): a second
 *    click while a rest is in flight — or while the celestial picker defers
 *    the settle — is inert, and the button re-arms after a confirm settle
 *    (the skip settle's latch release + re-arm is pinned in modalInteractions).
 *  - LongRestButton.modalInteractions.test.jsx: everything AFTER the modal
 *    opens (confirm/skip flows, setTempHp per ally, log payloads, same-tick
 *    settle re-entry guards, skip-settle latch release + re-arm).
 *  - LongRestButton.rendering.test.jsx: DOM contract (button text, title,
 *    trance suffix).
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import LongRestButton from './LongRestButton.jsx';

// ── Mocks ──

vi.mock('../../services/rules/effects/tranceRules.js', () => ({
  hasTranceTrait: vi.fn(() => false),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
  applyLongRest: vi.fn(),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Capture the props LongRestButton passes at the modal seam so tests can
// assert the click handler's exact dispatch payload.
const captured = vi.hoisted(() => ({ props: null }));

vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: function MockModal(props) {
    captured.props = props;
    return <div data-testid="creature-selection-modal" />;
  },
}));

// ── Re-import mocks ──

import * as restRules from '../../services/rules/effects/restRules.js';
import * as tempHpService from '../../services/automation/handlers/buffs/tempHpService.js';
import * as logService from '../../services/ui/logService.js';

// ── Fixtures ──

const basePlayerStats = {
  name: 'TestCharacter',
  level: 5,
  hitPoints: 45,
  class: { name: 'Cleric' },
};

const mockCampaignName = 'test-campaign';

// The producer's ACTUAL falsy shape: applyLongRest always returns the key
// (restRules-longRest.js `return { celestialResilienceAllies }`), and
// grantCelestialResilienceOnLongRest yields null when there is no grant —
// so the no-grant payload is `{ celestialResilienceAllies: null }`, never a
// missing key. Every no-grant resolve in this file uses this shape so the
// mock stays faithful to the real dependency.
const NO_GRANT_RESULT = { celestialResilienceAllies: null };

const celestialData = {
  creatureTargets: [
    { name: 'Ally1', type: 'player' },
    { name: 'Ally2', type: 'npc' },
  ],
  allyTempHp: 10,
  selfTempHp: 5,
  maxTargets: 5,
};

function makeProps(overrides) {
  return {
    playerStats: basePlayerStats,
    campaignName: mockCampaignName,
    onLongRest: vi.fn(),
    ...(overrides || {}),
  };
}

// ── Tests ──

describe('LongRestButton - click dispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured.props = null;
    // Re-baseline every test: a plain long rest with no celestial allies
    // (the producer's real no-grant shape — see NO_GRANT_RESULT).
    restRules.applyLongRest.mockResolvedValue(NO_GRANT_RESULT);
  });

  // Single falsy arm: the real source is one truthy check
  // (`result?.celestialResilienceAllies`), and null vs a missing key ride the
  // SAME path through it — a second arm would re-execute identical code. The
  // fixture uses the producer's real no-grant shape (NO_GRANT_RESULT), so the
  // mock matches what applyLongRest actually resolves with in production.
  it('completes the rest directly without a modal or game-state writes', async () => {
    const onLongRest = vi.fn();

    render(<LongRestButton {...makeProps({ onLongRest })} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });

    // Exactly one dispatch with the exact args (the stats prop rides through
    // by value — a clone would be behaviorally identical to the rules layer).
    expect(restRules.applyLongRest.mock.calls).toEqual([[basePlayerStats, mockCampaignName]]);
    // Async act has already flushed the handler's continuation: the rest
    // completed exactly once, with zero arguments (no waitFor needed).
    expect(onLongRest.mock.calls).toEqual([[]]);
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    // Zero-silence negative legs: nothing was applied behind the scenes.
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  // Non-default data (maxTargets 3 ≠ the producer's default 5, distinct
  // self/ally temp HP) so hardcoded prose or swapped values cannot pass:
  // every number in the modal copy must be interpolated from this grant.
  it('opens the Celestial Resilience modal with the full payload and defers the rest', async () => {
    const grant = { ...celestialData, maxTargets: 3 };
    restRules.applyLongRest.mockResolvedValue({ celestialResilienceAllies: grant });
    const onLongRest = vi.fn();

    render(<LongRestButton {...makeProps({ onLongRest })} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });

    await screen.findByTestId('creature-selection-modal');

    // Full-shape census of every prop forwarded at the seam — extra or
    // missing props fail here, not just the ones we happened to list.
    expect(captured.props).toEqual({
      title: 'Celestial Resilience',
      icon: 'fa-shield-heart',
      targets: grant.creatureTargets,
      maxTargets: 3,
      description: 'Choose up to 3 allies to gain temporary hit points from your Celestial Resilience.',
      note: 'You gain 5 temporary hit points. Each selected ally gains 10 temporary hit points.',
      confirmLabel: 'Grant Resilience',
      confirmIcon: 'fa-shield-heart',
      onConfirm: expect.any(Function),
      onSkip: expect.any(Function),
    });

    // The rest is deferred until the player decides — nothing applied yet
    // (confirm/skip behaviour is covered in modalInteractions).
    expect(onLongRest).not.toHaveBeenCalled();
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  // Double-fire detector (run2#1976): the button carries an in-flight latch,
  // so a rapid second click while the first rest is still in flight is INERT
  // — exactly one dispatch, no second resource refund. The pin also asserts
  // the RE-ARM face: the settle itself releases the latch (never a timer), so
  // a fresh click afterwards dispatches a fresh rest. A permanent latch would
  // brick the button and fail the re-arm leg.
  it('dispatches exactly one rest when clicked again while the first is in flight, and re-arms after the settle', async () => {
    let resolveFirst;
    restRules.applyLongRest
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
    const onLongRest = vi.fn();

    render(<LongRestButton {...makeProps({ onLongRest })} />);

    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.click(button);

    // Only the first click dispatched, with full args; the in-flight second
    // click hit the latch and was inert.
    expect(restRules.applyLongRest.mock.calls).toEqual([[basePlayerStats, mockCampaignName]]);
    expect(onLongRest).not.toHaveBeenCalled();

    await act(async () => {
      resolveFirst(NO_GRANT_RESULT);
    });

    // The first rest completed exactly once with a zero-arg onLongRest.
    expect(onLongRest.mock.calls).toEqual([[]]);

    // Re-arm face: the settle released the latch, so a fresh click dispatches
    // a fresh rest (the beforeEach default mock resolves it immediately).
    await act(async () => {
      fireEvent.click(button);
    });

    expect(restRules.applyLongRest.mock.calls).toEqual([
      [basePlayerStats, mockCampaignName],
      [basePlayerStats, mockCampaignName],
    ]);
    expect(onLongRest.mock.calls).toEqual([[], []]);
  });

  // Celestial settle face (run2#1976): the grant defers the rest until the
  // picker settles, so the latch must stay HELD while the Celestial Resilience
  // modal is open — a click in that window is inert, exactly one rest — and
  // release when the modal's confirm completes the rest. A permanent latch
  // would brick the button and fail the re-arm leg. The dwell-inert leg is
  // settle-agnostic (the latch check runs at click time, before any settle),
  // so one arm covers it; the skip settle's latch release + re-arm is pinned
  // in modalInteractions' skip re-entry test — only the confirm settle is
  // pinned here.
  it('holds the latch while the Celestial Resilience modal is open and re-arms after the confirm settle', async () => {
    const grant = { ...celestialData, maxTargets: 3 };
    restRules.applyLongRest.mockResolvedValue({ celestialResilienceAllies: grant });
    const onLongRest = vi.fn();

    render(<LongRestButton {...makeProps({ onLongRest })} />);

    const button = screen.getByRole('button');
    await act(async () => {
      fireEvent.click(button);
    });
    await screen.findByTestId('creature-selection-modal');

    // The rest is deferred behind the picker: a click in that window must
    // not dispatch a second rest.
    fireEvent.click(button);
    expect(restRules.applyLongRest.mock.calls).toEqual([[basePlayerStats, mockCampaignName]]);
    expect(onLongRest).not.toHaveBeenCalled();

    // The confirm settle completes the rest exactly once, closes the modal,
    // and releases the latch (confirm's temp-HP/log payloads are owned by
    // modalInteractions — this seam pins latch + dispatch behavior only).
    await act(async () => {
      captured.props.onConfirm([celestialData.creatureTargets[0].name]);
    });
    expect(onLongRest.mock.calls).toEqual([[]]);
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();

    // Re-arm face: the settle released the latch, so a fresh click dispatches
    // a fresh rest (plain no-grant resolve).
    restRules.applyLongRest.mockResolvedValue(NO_GRANT_RESULT);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(restRules.applyLongRest.mock.calls).toEqual([
      [basePlayerStats, mockCampaignName],
      [basePlayerStats, mockCampaignName],
    ]);
    expect(onLongRest.mock.calls).toEqual([[], []]);
  });
});
