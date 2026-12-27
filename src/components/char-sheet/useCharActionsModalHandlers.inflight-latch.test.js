// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:57:59
// fixpass#520 M5 — host-lane in-flight latch pins (useCharActionsModalHandlers.js).
// Both lanes dispatch from OUTSIDE the central picker's guard (M1): the Repair
// button (InlineChoiceModals.jsx:223, off-limits domain) calls the host handler
// directly, and the Celestial Resilience Skip lane rides the picker's
// intentionally-unlatched zero-write-dismiss lane (CreatureSelectionModal's
// Escape === Skip law). The carrier cannot be a ref — the hook is invoked as a
// PLAIN function in these tests (useRef throws outside a render) — so the lanes
// ride module-level WeakSets keyed on the lane state object (the
// openHandFromFlurryInFlight idiom, useModalHandlers.js:11-33).
// Mutant-discriminating legs, ONE test per lane: without the claim the same-tick
// second entry re-dispatches (the times(1) leg); a claim that never releases
// fails the settle-rearm leg. Everything else about these two routes is owned
// by siblings — args/gates/payload: healing.test.js (Repair) and buffs.test.js
// (Skip); button wiring: CharActionModals.inline-modals.test.jsx — so this file
// asserts ONLY the latch contract.
// Dead-mock discipline (buffs-suite precedent): only the modules these two
// lanes observe are mocked, with every key the live import graph destructures
// (handle destructured by services/automation/index.js per #318); the hook's
// other imports load for real — verified side-effect-free at import.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsModalHandlers from './useCharActionsModalHandlers.js';

vi.mock('../../services/automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  confirmCelestialResilience: vi.fn(),
  skipCelestialResilience: vi.fn(),
  // handle destructured by services/automation/index.js in the live graph (#318;
  // runtime-verified: removing it fails this suite's import with "No handle export")
  handle: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-sorcerer/clockworkCavalcadeHandler.js', () => ({
  confirmClockworkCavalcadeHeal: vi.fn(),
  confirmClockworkCavalcadeDispel: vi.fn(),
  confirmClockworkCavalcadeRepair: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
}));

const { confirmClockworkCavalcadeRepair } = await import('../../services/automation/handlers/class-sorcerer/clockworkCavalcadeHandler.js');
const { skipCelestialResilience } = await import('../../services/automation/handlers/class-warlock/celestialResilienceHandler.js');

const CAMPAIGN = 'test-campaign';

function stats() {
  return { name: 'TestChar', class: { name: 'Sorcerer' } };
}

// One entry per latched host lane. The lane state object IS the claim key — a
// fresh mount builds it fresh per test, so a released claim never leaks across
// tests, and a held claim never blocks the next modal open.
const LATCH_ROUTES = [
  {
    lane: 'Clockwork Cavalcade Repair',
    actionName: 'Clockwork Cavalcade',
    store: 'mergedModalState',
    modalKey: 'clockworkCavalcadeRepairModal',
    service: confirmClockworkCavalcadeRepair,
    invoke: (handlers) => handlers.handleClockworkCavalcadeRepairConfirm(),
  },
  {
    lane: 'Celestial Resilience Skip',
    actionName: 'Celestial Resilience',
    store: 'modalState',
    modalKey: 'celestialResilienceModal',
    service: skipCelestialResilience,
    invoke: (handlers) => handlers.handleCelestialResilienceSkip(),
  },
];

describe.each(LATCH_ROUTES)('useCharActionsModalHandlers - $lane in-flight latch', ({ actionName, store, modalKey, service, invoke }) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('same-tick re-entry is inert AND the claim releases on settle — retryable, never wedged', async () => {
    const lane = { action: { name: actionName }, playerStats: stats(), campaignName: CAMPAIGN };
    let resolveService;
    service.mockResolvedValue({ type: 'popup', payload: 'r' });
    service.mockImplementationOnce(() => new Promise((resolve) => { resolveService = resolve; }));
    const setPopupHtml = vi.fn();
    const setModalState = vi.fn();
    const handlers = useCharActionsModalHandlers({
      setPopupHtml,
      setModalState,
      modalState: store === 'modalState' ? { [modalKey]: lane } : {},
      mergedModalState: store === 'mergedModalState' ? { [modalKey]: lane } : {},
    });

    // The second entry runs BEFORE the first settles — the in-flight claim holds
    // it out (the un-latched mutant re-enters the service: Repair would re-hit
    // consumeUse's uses<=0 SP-restore double-pay branch; Skip would duplicate
    // the "skipped granting" audit row).
    const first = invoke(handlers);
    const second = invoke(handlers);
    resolveService({ type: 'popup', payload: 'r' });
    await Promise.all([first, second]);

    expect(service).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledWith({ [modalKey]: null });

    // The finally released the claim on settle — the SAME lane re-dispatches
    // (never wedged; #510-#512 honest-unlatch law).
    await invoke(handlers);
    expect(service).toHaveBeenCalledTimes(2);
  });
});