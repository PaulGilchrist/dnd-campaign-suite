// @maintained-by-ai 2026-11-27
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AreaEffectTargetModalBase from './AreaEffectTargetModalBase.jsx';
import { isApplyBusy, setApplyBusy as setApplyBusyInstance } from './areaEffectModalInstances.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('./areaEffectModalInstances.js', () => ({
  isApplyBusy: vi.fn(),
  setApplyBusy: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

const campaignName = 'test-campaign';

const baseCombatSummary = {
  creatures: [
    { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { cha: 0 } },
    { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { cha: 2 } },
    { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
  ],
};

const baseProps = {
  combatSummary: baseCombatSummary,
  attackerName: 'Wizard1',
  attackerPos: { gridX: 10, gridY: 10 },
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

beforeEach(() => {
  vi.resetAllMocks();
  getRuntimeValue.mockReturnValue([]);
});

// The base rebuilds its context object on every render, so capture the
// ctx passed to renderActions and assert against the freshest one.
function renderWithButtons(buttons, props = {}) {
  let ctx = null;
  const renderActions = (c) => {
    ctx = c;
    return <div>{buttons.map(({ label, onClick }) => (
      <button key={label} onClick={() => onClick(ctx)}>{label}</button>
    ))}</div>;
  };
  render(<AreaEffectTargetModalBase {...baseProps} {...props} renderActions={renderActions} />);
  return () => ctx;
}

describe('AreaEffectTargetModalBase - Interactions', () => {
  it('Apply click re-arms the busy flag and delegates to handleApplyOverride with live context', () => {
    isApplyBusy.mockReturnValue(false);
    const handleApplyOverride = vi.fn();
    renderWithButtons([
      { label: 'Select Orc', onClick: (c) => c.toggleTarget('Orc') },
      { label: 'Apply', onClick: (c) => c.handleApply() },
    ], { handleApplyOverride });

    // Select after mount so the applied context must be the live one.
    fireEvent.click(screen.getByRole('button', { name: 'Select Orc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(handleApplyOverride).toHaveBeenCalledTimes(1);
    // Full context shape is pinned in .rendering.test.jsx; here only prove
    // props travel and the freshest state is handed to the consumer.
    expect(handleApplyOverride).toHaveBeenCalledWith(expect.objectContaining({
      saveType: 'CHA',
      saveDc: 14,
      featureName: 'Test Effect',
      selected: new Set(['Orc']),
      results: [],
      processing: false,
    }));
    // Mount released the busy flag; the click must re-arm it (last call is true).
    expect(setApplyBusyInstance).toHaveBeenLastCalledWith(true);
  });

  it('Apply click is ignored while another apply is busy and is a safe no-op without an override', () => {
    isApplyBusy.mockReturnValue(true);
    renderWithButtons([{ label: 'Apply', onClick: (c) => c.handleApply() }]);
    expect(setApplyBusyInstance).toHaveBeenCalledTimes(1); // mount release only

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(setApplyBusyInstance).toHaveBeenCalledTimes(1); // guard: never marked busy

    // Once free, applying with no override must complete without throwing.
    isApplyBusy.mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(setApplyBusyInstance).toHaveBeenCalledTimes(2); // mount release + re-arm
    expect(setApplyBusyInstance).toHaveBeenLastCalledWith(true);
  });

  // fixpass#538 — the base-lane twin of fixpass#527's picker-lane catch: the
  // override's rejection used to escape un-caught (the base discards the
  // returned promise), leaving the page-wide applyBusy flag armed forever —
  // its processing-keyed release effect can never fire once processing sticks
  // — which blocked EVERY base-mounted consumer's apply until reload.
  it('a rejected apply override releases the busy flag and processing, logs loud, and leaves the lane retryable (fixpass#538)', async () => {
    isApplyBusy.mockReturnValue(false);
    const boom = new Error('pipeline boom');
    const handleApplyOverride = vi.fn((c) => {
      c.setProcessing(true); // the real consumers arm processing before their await
      return Promise.reject(boom);
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const getCtx = renderWithButtons([{ label: 'Apply', onClick: (c) => c.handleApply() }], { handleApplyOverride });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });

    expect(handleApplyOverride).toHaveBeenCalledTimes(1);
    // Latch released after the re-arm — the page-wide busy flag must not stay
    // stuck after a reject (nothing was committed: consumers commit only after
    // their await resolves).
    expect(setApplyBusyInstance).toHaveBeenLastCalledWith(false);
    // Processing released: the consumer action faces stay hidden while it holds.
    expect(getCtx().processing).toBe(false);
    // The loud log is this lane's error surface (no consumer draws a UI face).
    expect(errorSpy).toHaveBeenCalledWith('[AreaEffectTargetModalBase] apply rejected:', boom);
    errorSpy.mockRestore();
  });

  it('a synchronously THROWN apply override releases the busy flag too — even before the consumer arms processing (fixpass#538)', () => {
    isApplyBusy.mockReturnValue(false);
    const boom = new Error('combatSummary vanished');
    // Throws BEFORE setProcessing(true): the processing-keyed release effect
    // can never fire (processing never toggles), so ONLY the catch's explicit
    // latch release can free the flag — the strongest shape of the wedge.
    const handleApplyOverride = vi.fn(() => { throw boom; });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithButtons([{ label: 'Apply', onClick: (c) => c.handleApply() }], { handleApplyOverride });

    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Apply' }))).not.toThrow();
    expect(setApplyBusyInstance).toHaveBeenLastCalledWith(false);
    expect(errorSpy).toHaveBeenCalledWith('[AreaEffectTargetModalBase] apply rejected:', boom);
    errorSpy.mockRestore();
  });

  it('routes save-result window events to handleSaveResultOverride only while processing, releasing apply-busy when done', () => {
    isApplyBusy.mockReturnValue(false);
    const handleSaveResultOverride = vi.fn();
    renderWithButtons([
      { label: 'Start', onClick: (c) => c.setProcessing(true) },
      { label: 'Stop', onClick: (c) => c.setProcessing(false) },
    ], { handleSaveResultOverride });

    const dispatchSaveResult = () =>
      fireEvent(window, new CustomEvent('save-result', { detail: { success: true } }));

    dispatchSaveResult();
    expect(handleSaveResultOverride).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    dispatchSaveResult();
    expect(handleSaveResultOverride).toHaveBeenCalledTimes(1);
    expect(handleSaveResultOverride).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { success: true } }),
      expect.objectContaining({
        saveType: 'CHA',
        saveDc: 14,
        rangeFeet: 30,
        featureName: 'Test Effect',
        processing: true,
      })
    );
    // Busy flag stays armed while processing (only the mount release so far).
    expect(setApplyBusyInstance).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(setApplyBusyInstance).toHaveBeenCalledTimes(2);
    expect(setApplyBusyInstance).toHaveBeenLastCalledWith(false);

    dispatchSaveResult();
    expect(handleSaveResultOverride).toHaveBeenCalledTimes(1); // listener detached
  });

  it('toggleTarget adds and removes selections and honours the maxTargets cap', () => {
    const getCtx = renderWithButtons([
      { label: 'Toggle Goblin', onClick: (c) => c.toggleTarget('Goblin') },
      { label: 'Toggle Orc', onClick: (c) => c.toggleTarget('Orc') },
    ], { maxTargets: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Toggle Goblin' }));
    expect(getCtx().selected).toEqual(new Set(['Goblin']));

    // maxTargets=1: a second selection is refused...
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Orc' }));
    expect(getCtx().selected).toEqual(new Set(['Goblin']));

    // ...while deselecting still works.
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Goblin' }));
    expect(getCtx().selected).toEqual(new Set());
  });

  it('onAllResolved fires only while processing, with no pending prompts, and once results cover every selection', () => {
    const onAllResolved = vi.fn();
    let ctx;
    const renderActions = (c) => {
      ctx = c;
      return null;
    };
    render(<AreaEffectTargetModalBase {...baseProps} renderActions={renderActions} onAllResolved={onAllResolved} />);

    act(() => { ctx.setSelected(new Set(['Goblin'])); });
    expect(onAllResolved).not.toHaveBeenCalled(); // not processing yet

    act(() => { ctx.setProcessing(true); });
    expect(onAllResolved).not.toHaveBeenCalled(); // 0 results < 1 selected

    act(() => { ctx.setPendingPrompts([{ promptId: 'p1', targetName: 'Goblin' }]); });
    act(() => { ctx.setResults([{ targetName: 'Goblin', success: true }]); });
    // Results fully cover the selection, but an open prompt must hold resolution.
    expect(onAllResolved).not.toHaveBeenCalled();

    act(() => { ctx.setPendingPrompts([]); });
    expect(onAllResolved).toHaveBeenCalledTimes(1);
    expect(onAllResolved).toHaveBeenCalledWith(expect.objectContaining({
      results: [{ targetName: 'Goblin', success: true }],
      selected: new Set(['Goblin']),
      pendingPrompts: [],
    }));
  });

  it('allResolved consults the overlay-shadowed effective selection (#226 race): setProcessing alone never commits onAllResolved with empty results, and the payload carries the extraState selected set', () => {
    // SaveAttackAoeModal's overlay lane shadows base `selected` with the
    // parent's Set via extraState (spread onto ctx at :214). The base predicate
    // must read that same merged value: with base's own Set left empty,
    // `results.length >= selected.size` was trivially true and allResolved
    // flipped on the setProcessing(true) flush — one microtask before
    // setResults landed — committing an empty results summary.
    const onAllResolved = vi.fn();
    const overlaySelected = new Set(['Goblin', 'Orc']);
    let ctx;
    const renderActions = (c) => {
      ctx = c;
      return null;
    };
    render(
      <AreaEffectTargetModalBase
        {...baseProps}
        renderActions={renderActions}
        onAllResolved={onAllResolved}
        extraState={{ selected: overlaySelected }}
      />
    );

    act(() => { ctx.setProcessing(true); });
    expect(ctx.allResolved).toBe(false); // 0 results < 2 effective-selected
    expect(onAllResolved).not.toHaveBeenCalled();

    act(() => { ctx.setResults([{ targetName: 'Orc', success: false }, { targetName: 'Goblin', success: true }]); });
    expect(ctx.allResolved).toBe(true);
    expect(onAllResolved).toHaveBeenCalledTimes(1);
    expect(onAllResolved).toHaveBeenCalledWith(expect.objectContaining({
      results: [{ targetName: 'Orc', success: false }, { targetName: 'Goblin', success: true }],
      selected: overlaySelected,
      pendingPrompts: [],
      processing: true,
    }));
  });
});
