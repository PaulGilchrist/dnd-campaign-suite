// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-17
// fixpass#520 M5 — host-lane in-flight latch pins (useCharActionsModalHandlers.js).
// Both lanes dispatch from OUTSIDE the central picker's guard (M1): the Repair
// button (InlineChoiceModals.jsx:223, off-limits domain) calls the host handler
// directly, and the Celestial Resilience Skip lane rides the picker's
// intentionally-unlatched zero-write-dismiss lane (CreatureSelectionModal's
// Escape === Skip law). The carrier cannot be a ref — the hook is invoked as a
// PLAIN function in these tests (useRef throws outside a render) — so the lanes
// ride module-level WeakSets keyed on the lane state object (the
// openHandFromFlurryInFlight idiom, useModalHandlers.js:11-33).
// Mutant-discriminating: without the claims, the same-tick second entry
// re-dispatches the service (times(2) legs below); a claim that never releases
// fails the settle-rearm leg.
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

describe('useCharActionsModalHandlers - M5 host-lane in-flight latches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handleClockworkCavalcadeRepairConfirm', () => {
    // The lane state object IS the claim key: mount builds it fresh per test,
    // so a claim released on settle never leaks across tests.
    function mountRepair(lane) {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();
      // eslint-disable-next-line react-hooks/rules-of-hooks
      const handlers = useCharActionsModalHandlers({
        setPopupHtml,
        setModalState,
        modalState: {},
        mergedModalState: { clockworkCavalcadeRepairModal: lane },
      });
      return { handlers, setPopupHtml, setModalState };
    }

    it('a same-tick second entry is inert — consumeUse is not re-entered (the SP-restore double-pay window)', async () => {
      const lane = { action: { name: 'Clockwork Cavalcade' }, playerStats: stats(), campaignName: CAMPAIGN };
      let resolveRepair;
      confirmClockworkCavalcadeRepair.mockImplementationOnce(() => new Promise((resolve) => { resolveRepair = resolve; }));
      const { handlers, setPopupHtml, setModalState } = mountRepair(lane);

      const first = handlers.handleClockworkCavalcadeRepairConfirm();
      // The second entry runs BEFORE the first settles — same lane object, the
      // claim holds it out (the double-pay mutant would re-enter
      // confirmClockworkCavalcadeRepair → consumeUse's uses<=0 SP-restore branch).
      const second = handlers.handleClockworkCavalcadeRepairConfirm();
      resolveRepair({ type: 'popup', payload: '<b>repaired</b>' });
      await Promise.all([first, second]);

      expect(confirmClockworkCavalcadeRepair).toHaveBeenCalledTimes(1);
      expect(confirmClockworkCavalcadeRepair).toHaveBeenCalledWith(lane.action, lane.playerStats, CAMPAIGN);
      expect(setPopupHtml).toHaveBeenCalledWith('<b>repaired</b>');
      expect(setModalState).toHaveBeenCalledTimes(1);
      expect(setModalState).toHaveBeenCalledWith({ clockworkCavalcadeRepairModal: null });
    });

    it('the claim releases on settle — a fresh entry against the same lane re-dispatches (never wedged)', async () => {
      const lane = { action: { name: 'Clockwork Cavalcade' }, playerStats: stats(), campaignName: CAMPAIGN };
      confirmClockworkCavalcadeRepair.mockResolvedValue({ type: 'popup', payload: 'r' });
      const { handlers } = mountRepair(lane);

      await handlers.handleClockworkCavalcadeRepairConfirm();
      await handlers.handleClockworkCavalcadeRepairConfirm();

      // The finally released the claim — the lane is retryable, never wedged
      // (#510-#512 honest-unlatch law).
      expect(confirmClockworkCavalcadeRepair).toHaveBeenCalledTimes(2);
    });
  });

  describe('handleCelestialResilienceSkip', () => {
    function mountSkip(lane) {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();
      // eslint-disable-next-line react-hooks/rules-of-hooks
      const handlers = useCharActionsModalHandlers({
        setPopupHtml,
        setModalState,
        modalState: { celestialResilienceModal: lane },
        mergedModalState: {},
      });
      return { handlers, setPopupHtml, setModalState };
    }

    it('a same-tick double-skip is inert — one audit row, one clear (the logging-skip outlier)', async () => {
      const lane = { action: { name: 'Celestial Resilience' }, playerStats: stats(), campaignName: CAMPAIGN };
      let resolveSkip;
      skipCelestialResilience.mockImplementationOnce(() => new Promise((resolve) => { resolveSkip = resolve; }));
      const { handlers, setModalState } = mountSkip(lane);

      const first = handlers.handleCelestialResilienceSkip();
      // The second Skip/Escape entry runs BEFORE the first settles — the
      // mutant would duplicate the "skipped granting" audit row.
      const second = handlers.handleCelestialResilienceSkip();
      resolveSkip({ type: 'popup', payload: 'skipped' });
      await Promise.all([first, second]);

      expect(skipCelestialResilience).toHaveBeenCalledTimes(1);
      expect(skipCelestialResilience).toHaveBeenCalledWith(lane.action, lane.playerStats, CAMPAIGN);
      expect(setModalState).toHaveBeenCalledTimes(1);
      expect(setModalState).toHaveBeenCalledWith({ celestialResilienceModal: null });
    });

    it('the claim releases on settle — a fresh entry against the same lane re-dispatches (never wedged)', async () => {
      const lane = { action: { name: 'Celestial Resilience' }, playerStats: stats(), campaignName: CAMPAIGN };
      skipCelestialResilience.mockResolvedValue({ type: 'popup', payload: 'skipped' });
      const { handlers } = mountSkip(lane);

      await handlers.handleCelestialResilienceSkip();
      await handlers.handleCelestialResilienceSkip();

      expect(skipCelestialResilience).toHaveBeenCalledTimes(2);
    });
  });
});