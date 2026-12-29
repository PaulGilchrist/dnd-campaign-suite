// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:13:17
// AreaEffectTargetModalBase — save-dismissed forwarding (save-dismissed sweep
// family, 2026-11-05). The base registers its save buses only while
// `processing`; the handleSaveDismissedOverride companion must mirror the
// handleSaveResultOverride contract EXACTLY: same lifetime (arm on processing,
// tear down on unmount), same (event, live-ctx) signature, and inert (never
// even called) without an override so non-opted consumers keep identical
// behavior. Every assertion is dispatch-observable — broadcast the event in,
// count the override's calls — no window-listener spy counting. Consumer-side
// drains are pinned per-modal in each consumer's own .save-dismissed.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AreaEffectTargetModalBase from './AreaEffectTargetModalBase.jsx';

vi.mock('./areaEffectModalInstances.js', () => ({
  isApplyBusy: vi.fn(() => false),
  setApplyBusy: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';

const baseProps = {
  combatSummary: { creatures: [{ name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30 }] },
  attackerName: 'Wizard1',
  attackerPos: null,
  saveDc: 14,
  campaignName,
  mapData: null,
  monsters: [],
  featureName: 'Test Effect',
  saveType: 'CHA',
  rangeFeet: 30,
  onClose: vi.fn(),
  characters: [],
  includeCaster: false,
};

function renderBase(props) {
  let ctx = null;
  const renderActions = (c) => {
    ctx = c;
    return (
      <div>
        <button onClick={() => { c.setProcessing(true); c.setPendingPrompts([{ promptId: 'base-dismiss-1', targetName: 'PlayerAlly' }]); }}>Start</button>
      </div>
    );
  };
  const view = render(<AreaEffectTargetModalBase {...baseProps} {...props} renderActions={renderActions} renderBody={() => null} />);
  return { view, getCtx: () => ctx };
}

// The queue's un-rolled Dismiss broadcast, exactly as the prompt owner fires it.
function dismissBroadcast() {
  window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId: 'base-dismiss-1', targetName: 'PlayerAlly' } }));
}

beforeEach(() => {
  vi.resetAllMocks();
  getRuntimeValue.mockReturnValue([]);
});

describe('AreaEffectTargetModalBase — save-dismissed forwarding', () => {
  it('arms only while processing, forwards (event, live ctx) to the override, and stops forwarding on unmount', () => {
    const handleSaveDismissedOverride = vi.fn();
    const { view } = renderBase({ handleSaveDismissedOverride });

    // Not processing: the bus is not armed — the broadcast lands nowhere.
    dismissBroadcast();
    expect(handleSaveDismissedOverride).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    dismissBroadcast();
    expect(handleSaveDismissedOverride).toHaveBeenCalledTimes(1);

    // Same (event, live-ctx) signature as handleSaveResultOverride: the event
    // rides through verbatim and the ctx is the LIVE one — the consumer sees
    // the current pending queue and the real setters to drain it.
    const [event, ctx] = handleSaveDismissedOverride.mock.calls[0];
    expect(event.detail.promptId).toBe('base-dismiss-1');
    expect(ctx.pendingPrompts).toEqual([{ promptId: 'base-dismiss-1', targetName: 'PlayerAlly' }]);
    expect(typeof ctx.setPendingPrompts).toBe('function');
    expect(typeof ctx.setResults).toBe('function');

    // Drain the way a consumer override would, then unmount: the bus is torn
    // down — a late broadcast lands nowhere (a leaked listener would call the
    // override a second time).
    act(() => {
      ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== 'base-dismiss-1'));
      ctx.setResults(prev => [...prev, { targetName: 'PlayerAlly', success: true, dismissed: true }]);
    });
    view.unmount();
    dismissBroadcast();
    expect(handleSaveDismissedOverride).toHaveBeenCalledTimes(1);
  });

  it('stays inert without an override: the broadcast lands nowhere and the ctx seam stays the no-op default', () => {
    const { view, getCtx } = renderBase({});
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));

    // Dispatch-observable: the broadcast is swallowed by the inert default.
    dismissBroadcast();

    // Non-vacuous pin on the `|| (() => {})` default: jsdom swallows listener
    // exceptions, so only a DIRECT call of the ctx seam surfaces a missing
    // fallback (TypeError instead of a no-op).
    expect(() => {
      getCtx().handleSaveDismissed(new CustomEvent('save-dismissed', { detail: { promptId: 'base-dismiss-1' } }));
    }).not.toThrow();

    view.unmount();
  });
});