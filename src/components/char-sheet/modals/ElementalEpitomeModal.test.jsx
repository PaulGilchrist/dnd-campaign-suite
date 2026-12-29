// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * ElementalEpitomeModal — single-file lane (the whole modal, jsx:1-104). Ownership (grep ElementalEpitome):
 * - elementalEpitomeHandle.test.js — how the modal is OPENED (payload {action, playerStats,
 *   campaignName, currentResistance} feeds these props). Not here.
 * - elementalEpitomeApplyResistanceChoice.test.js — everything INSIDE applyResistanceChoice
 *   (runtime writes, byte-exact ability_use log incl. the 'Damage Resistance set to X'
 *   description, invalid-type → null at handler jsx:36). The mocked seam here only proves
 *   verbatim forwarding + result dispatch, never handler content.
 * - CharSpecialActions.elementalEffects.test.jsx / CharActionModals.async-confirm-handlers.test.jsx —
 *   host handleEpitomeConfirm/handleEpitomeClose side effects (popup-only confirm, CLA-113
 *   double-apply guard); the async-confirm lane MOCKS this modal entirely.
 *   CharActionModals.internal-handlers.test.jsx covers host-mount + payload action forwarding
 *   only. The modal-internal contract is owned here (nothing else renders it).
 *
 * Owned here:
 * - exact chooser copy (header, instruction line, five radio rows byte-exact with icons, button pair),
 * - currentResistance preseed: captured at mount by useState (jsx:17) and NEVER live — the
 *   'Current resistance:' line (jsx:79-83) IS live, the selection is NOT (snapshot-vs-live split
 *   pinned below),
 * - the apply payload contract: applyResistanceChoice(action, playerStats, campaignName, selected)
 *   fires SYNCHRONOUSLY at click (jsx:46) with the SAME frozen objects,
 * - result dispatch: onConfirm is popup-only (jsx:47) and precedes onClose; onClose ALWAYS fires
 *   with ZERO args (jsx:50) while Cancel forwards the raw click event (jsx:97 — arg asymmetry),
 * - the committed latch: a same-tick double Choose press applies exactly once (fixpass#528 B4),
 * - mount purity/inertness; deep-frozen fixtures prove prop inertness (a component mutation would
 *   throw during render).
 *
 * This modal touches no runtime store directly — the runtime lane lives entirely inside the mocked
 * handler seam, so no live-store wiring is needed here.
 *
 * FLAGS (pinned or documented; product fixes belong to the component, not this lane):
 * - RESOLVED (fixpass#528 B4 self-apply cluster): the former NO-submitting-guard FLAG ("a second
 *   Choose click re-fires applyResistanceChoice AND onClose") is FIXED component-side: handleApply
 *   holds a committed latch (jsx:36-37, 43-45; ShieldBash #481 family idiom — applyResistanceChoice
 *   cannot reject on production props and onClose fires unconditionally, so no release face). The
 *   old double-fire pin is now the regression guard below (same-tick raw-dispatchEvent shape).
 * - jsx:46: NO catch lane — if applyResistanceChoice REJECTS (real handler derefs `action.name`
 *   at handler jsx:62 on undefined action, and any runtime-store failure), onClose never fires:
 *   SILENT STRAND, the Burst jsx:31 pattern. Not pinnable (unhandled rejection fails the run);
 *   documented only. Product fix: try/finally around the await, or always onClose().
 * - jsx:17 + jsx:94: a non-list currentResistance (e.g. 'Poison') enables Choose with NO radio
 *   checked (selected='Poison' is truthy) — the modal forwards the unknown value verbatim; the
 *   null-returning guard is the handler's (jsx:36), so the modal closes silently. Pinned.
 * - jsx:57: header DOES reflect action?.name with an 'Elemental Epitome' fallback (no hardcode
 *   drift). DC/NaN coercion: N/A — no saving throw computes in this modal.
 * - RESOLVED (inline-style standards sweep batch 3, 2026-12-29): the former inline styles
 *   (options wrapper, label static decoration, radio offset, current-resistance hint) are
 *   class-owned in the co-located ElementalEpitomeModal.css; only the label's dynamic
 *   selection-state background/border ternaries remain inline (dynamic-data exception,
 *   fix#313). This lane's render helpers use NO inline styles.
 *
 * Anti-vacuity: fixtures deep-frozen; call-args pinned by IDENTITY (toBe), not echo; exact
 * full-line text everywhere; role-scoped queries; fresh vi.fn onClose/onConfirm per makeProps;
 * afterEach mockReset + re-arm (never clearAllMocks); zero bare setTimeout — the single act-flush
 * IS the async proof.
 */
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalEpitomeModal from './ElementalEpitomeModal.jsx';

// ── Mocks — the apply seam is the ONLY module boundary of this modal (component jsx:2).
// logService is NOT imported by the component (it lives inside the handler) — not mocked. ──

vi.mock('../../../services/automation/handlers/combat/elementalEpitomeHandler.js', () => ({
  applyResistanceChoice: vi.fn(),
}));

// ── Re-import mocked module ──

import * as epitomeHandler from '../../../services/automation/handlers/combat/elementalEpitomeHandler.js';

// ── Fixtures (deep-frozen: the component MUST NOT mutate them; mutation attempts throw) ──

const CAMPAIGN = 'test-campaign';
const PLAYER = 'Sorcerer1';

function deepFreeze(obj) {
  Object.values(obj).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(obj);
}

const baseAction = deepFreeze({
  name: 'Elemental Epitome',
  automation: { type: 'class_feature' },
});

const basePlayerStats = deepFreeze({ name: PLAYER, level: 1 });

// Authored resistance copy (component jsx:8-14) — byte-exact against the component.
const COPY = {
  Acid: { icon: 'fa-biohazard', description: 'Corrosive acid damage resistance.' },
  Cold: { icon: 'fa-snowflake', description: 'Biting cold damage resistance.' },
  Fire: { icon: 'fa-fire', description: 'Searing fire damage resistance.' },
  Lightning: { icon: 'fa-bolt-lightning', description: 'Crackling lightning damage resistance.' },
  Thunder: { icon: 'fa-volume-high', description: 'Deafening thunder damage resistance.' },
};
const TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

const radioName = type => `${type} — ${COPY[type].description}`;

// Realistic popup shape mirrors the real handler's success return (handler jsx:68-76).
function popupResult(action, chosen) {
  return {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: action?.name,
      automationType: action?.automation?.type,
      description: `Damage Resistance set to ${chosen}.`,
      automation: action?.automation,
    },
  };
}

// Stable stub for re-arm (house rule: mockReset then re-arm, never clearAllMocks).
const DEFAULT_APPLY = async (action, _stats, _campaign, chosen) => popupResult(action, chosen);

// Fresh vi.fn per render (house rule: no shared module-level onClose/onConfirm).
function makeProps(overrides = {}) {
  return {
    action: baseAction,
    playerStats: basePlayerStats,
    campaignName: CAMPAIGN,
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

function renderModal(props = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  const utils = render(<ElementalEpitomeModal {...makeProps({ onClose, onConfirm, ...props })} />);
  return {
    onClose,
    onConfirm,
    ...utils,
    rerenderWith: (nextProps = {}) => utils.rerender(<ElementalEpitomeModal {...makeProps({ onClose, onConfirm, ...nextProps })} />),
  };
}

// ── Helpers ──

const chooseBtn = () => screen.getByRole('button', { name: 'Choose' });
const cancelBtn = () => screen.getByRole('button', { name: 'Cancel' });

function selectType(type) {
  fireEvent.click(screen.getByRole('radio', { name: radioName(type) }));
}

// Single act-flush: fireEvent dispatches handleApply synchronously (the handler CALL is already
// recorded); the inner await drains handleApply's single continuation (jsx:46) so onClose/onConfirm
// have settled when this returns. Zero waitFor, zero bare setTimeout.
async function clickChoose() {
  await act(async () => {
    fireEvent.click(chooseBtn());
    await Promise.resolve();
  });
}

// The 'Current resistance:' line is the optional tail <p> (jsx:79-83) — byte-exact or absent.
function currentLines(container) {
  return [...container.querySelectorAll('.sp-body p')].map(p => p.textContent).filter(t => t.startsWith('Current resistance:'));
}

// ── Setup / teardown ──

beforeEach(() => {
  epitomeHandler.applyResistanceChoice.mockReset().mockImplementation(DEFAULT_APPLY);
});

afterEach(() => {
  cleanup();
  epitomeHandler.applyResistanceChoice.mockReset().mockImplementation(DEFAULT_APPLY);
});

// ── Tests ──

describe('ElementalEpitomeModal', () => {
  describe('mount copy and inertness', () => {
    it('renders the exact chrome: header, instruction line, five byte-exact icon+label rows in one radio group, Choose + Cancel, nothing preselected', () => {
      const { container } = renderModal();
      expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
      expect(container.querySelector('.sp-modal')).toBeInTheDocument();
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Elemental Epitome');
      expect(container.querySelector('.sp-header i').className).toBe('fa-solid fa-shield-halved');
      expect(container.querySelector('.sp-body p').textContent).toBe('Choose your damage resistance type:');
      // Five radios share ONE native group name — authored order, byte-exact labels AND icons.
      const radios = screen.getAllByRole('radio');
      expect(radios.map(r => r.getAttribute('name'))).toEqual(TYPES.map(() => 'epitomeResistance'));
      expect(radios.map(r => r.closest('label').textContent.trim())).toEqual(TYPES.map(radioName));
      expect(radios.map(r => r.closest('label').querySelector('i').className)).toEqual(TYPES.map(t => `fa-solid ${COPY[t].icon}`));
      expect(radios.map(r => r.checked)).toEqual(TYPES.map(() => false));
      expect(chooseBtn()).toBeDisabled();
      expect(screen.getAllByRole('button').map(b => b.textContent.trim())).toEqual(['Choose', 'Cancel']);
    });

    it('mounts inertly: nothing fires until the user acts, and a disabled Choose click is a no-op', () => {
      const { onClose, onConfirm } = renderModal();
      expect(epitomeHandler.applyResistanceChoice).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(onConfirm).not.toHaveBeenCalled();
      fireEvent.click(chooseBtn()); // disabled — React never dispatches onClick
      expect(epitomeHandler.applyResistanceChoice).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('falsy (empty-string) currentResistance: no current-line, nothing checked, Choose disabled', () => {
      const { container } = renderModal({ currentResistance: '' });
      expect(currentLines(container)).toEqual([]);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(() => false));
      expect(chooseBtn()).toBeDisabled();
    });
  });

  describe('currentResistance preseed — selection captured at mount only, current-line live', () => {
    it('seeds Fire: exact current-line, exactly Fire checked, Choose enabled, still fully inert', () => {
      const { container, onClose, onConfirm } = renderModal({ currentResistance: 'Fire' });
      expect(currentLines(container)).toEqual(['Current resistance: Fire']);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(t => t === 'Fire'));
      expect(chooseBtn()).toBeEnabled();
      expect(epitomeHandler.applyResistanceChoice).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('SNAPSHOT vs LIVE: the current-line reads the live prop; the mount capture and a user click survive rerenders', () => {
      const { container, rerenderWith } = renderModal({ currentResistance: 'Fire' });
      selectType('Acid'); // user click beats the seed
      rerenderWith({ currentResistance: 'Thunder' });
      // The line reads the LIVE prop; useState(currentResistance || null) (jsx:17) never re-seeds,
      // so neither the new seed nor a fresh prop value can move the selection.
      expect(currentLines(container)).toEqual(['Current resistance: Thunder']);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(t => t === 'Acid'));
    });
  });

  describe('apply payload contract — exact args, same-object identity, synchronous dispatch', () => {
    it('Choose dispatches apply SYNCHRONOUSLY at click with the SAME frozen action/playerStats objects plus campaign and selection', async () => {
      renderModal();
      selectType('Fire');
      fireEvent.click(chooseBtn());
      // fireEvent wraps act; handleApply invokes the handler BEFORE its await (jsx:46).
      expect(epitomeHandler.applyResistanceChoice).toHaveBeenCalledTimes(1);
      const call = epitomeHandler.applyResistanceChoice.mock.calls[0];
      expect(call).toHaveLength(4);
      expect(call[0]).toBe(baseAction);
      expect(call[1]).toBe(basePlayerStats);
      expect(call[2]).toBe(CAMPAIGN);
      expect(call[3]).toBe('Fire');
      // Settle the apply continuation so no pending leg leaks past the test.
      await act(async () => { await Promise.resolve(); });
    });

    it('custom campaign routes verbatim and a custom action name reaches BOTH header and payload by identity', async () => {
      const custom = deepFreeze({ name: 'Storm Palm Epitome', automation: { type: 'class_feature' } });
      const { container } = renderModal({ action: custom, campaignName: 'Frostfall-clone-test' });
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Storm Palm Epitome');
      selectType('Cold');
      await clickChoose();
      const call = epitomeHandler.applyResistanceChoice.mock.calls[0];
      expect(call[0]).toBe(custom);
      expect(call[2]).toBe('Frostfall-clone-test');
      expect(call[3]).toBe('Cold');
    });

    it('FLAG pinned: undefined action is forwarded unguarded (header falls back; this lane is strand-safe only because the seam is mocked)', async () => {
      // FLAG: the REAL handler derefs action.name while logging (handler jsx:62) and would REJECT —
      // handleApply has no catch (jsx:46), so onClose would never fire: silent strand, Burst jsx:31
      // pattern. Unpinnable here (unhandled rejection fails the run); documented only.
      const { container, onClose } = renderModal({ action: undefined });
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Elemental Epitome');
      selectType('Fire');
      await clickChoose();
      expect(epitomeHandler.applyResistanceChoice.mock.calls[0][0]).toBeUndefined();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('FLAG pinned: non-list seed Poison enables Choose with NOTHING checked and forwards the unknown value verbatim', async () => {
      const { container, onConfirm, onClose } = renderModal({ currentResistance: 'Poison' });
      expect(currentLines(container)).toEqual(['Current resistance: Poison']);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(() => false));
      expect(chooseBtn()).toBeEnabled(); // selected='Poison' is truthy (jsx:17/94) — checked/enable decoupled
      epitomeHandler.applyResistanceChoice.mockResolvedValueOnce(null); // handler's own invalid-type arm (jsx:36)
      await clickChoose();
      expect(epitomeHandler.applyResistanceChoice.mock.calls[0][3]).toBe('Poison');
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1); // closes SILENTLY — no popup, no onConfirm
    });
  });

  describe('result dispatch — onConfirm popup-only, ordered before onClose, which always fires (jsx:47-50)', () => {
    it('popup result: onConfirm receives the payload BY IDENTITY, then onClose fires with zero args', async () => {
      const payload = deepFreeze({
        type: 'automation_info',
        name: 'Elemental Epitome',
        automationType: 'class_feature',
        description: 'Damage Resistance set to Fire.',
        automation: baseAction.automation,
      });
      epitomeHandler.applyResistanceChoice.mockResolvedValueOnce({ type: 'popup', payload });
      const order = [];
      const onClose = vi.fn((...args) => order.push(['close', args.length]));
      const onConfirm = vi.fn((...args) => order.push(['confirm', args.length]));
      renderModal({ onClose, onConfirm });
      selectType('Fire');
      await clickChoose();
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm.mock.calls[0][0]).toBe(payload); // identity, not deep echo
      expect(order).toEqual([['confirm', 1], ['close', 0]]);
      expect(onClose.mock.calls[0]).toEqual([]);
    });

    it('popup result with NO onConfirm prop: no crash, onClose still fires once', async () => {
      const { onClose } = renderModal({ onConfirm: undefined });
      selectType('Fire');
      await clickChoose(); // DEFAULT_APPLY returns the popup shape
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each([
      { label: 'null', value: null },
      { label: 'non-popup (modal)', value: { type: 'modal', modalName: 'other', payload: {} } },
    ])('result $label: onConfirm skipped (result?.type, jsx:47), onClose fires once', async ({ value }) => {
      epitomeHandler.applyResistanceChoice.mockResolvedValueOnce(value);
      const { onConfirm, onClose } = renderModal();
      selectType('Fire');
      await clickChoose();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    // ── Committed latch during dispatch (fixpass#528 B4 self-apply cluster; ShieldBash #481 /
    // #511 / #519 / #521 / #524 idiom). FLIPPED from the no-guard FLAG PIN that documented the
    // double-fire as expected: the second Choose click that used to re-fire applyResistanceChoice
    // + onClose is now inert. Raw-dispatchEvent same-tick shape: both clicks land BEFORE React can
    // re-render the committed state, so the ref latch is the only guard in that window — a
    // disabled-attribute-only fix fails here (times(2)).
    it('same-tick double Choose press applies once, commits both footer faces inert, and holds through the settle', async () => {
      let resolveApply;
      epitomeHandler.applyResistanceChoice.mockReturnValue(new Promise(r => { resolveApply = r; }));
      const { onClose, onConfirm } = renderModal();
      selectType('Fire');

      act(() => {
        const choose = chooseBtn();
        choose.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        choose.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(epitomeHandler.applyResistanceChoice).toHaveBeenCalledTimes(1);

      // Committed face: both footer faces inert for the whole pending window
      // plus the family committed-note.
      expect(chooseBtn()).toBeDisabled();
      expect(cancelBtn()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — still no second dispatch.
      fireEvent.click(chooseBtn());
      expect(epitomeHandler.applyResistanceChoice).toHaveBeenCalledTimes(1);

      // The wait ends on the apply result: popup auto-confirm + the
      // unconditional onClose — still exactly one apply for the whole cycle.
      await act(async () => {
        resolveApply(popupResult(baseAction, 'Fire'));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm.mock.calls[0][0]).toEqual({
        type: 'automation_info',
        name: 'Elemental Epitome',
        automationType: 'class_feature',
        description: 'Damage Resistance set to Fire.',
        automation: baseAction.automation,
      });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(epitomeHandler.applyResistanceChoice).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cancel and overlay', () => {
    it('Cancel calls onClose ONCE and forwards the raw click event (jsx:97 vs stripped apply-path onClose)', () => {
      const { onClose } = renderModal();
      fireEvent.click(cancelBtn());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onClose.mock.calls[0][0].type).toBe('click');
      expect(epitomeHandler.applyResistanceChoice).not.toHaveBeenCalled();
    });

    it('overlay-background and modal-content clicks are inert — the modal never dismisses itself', () => {
      const { container, onClose } = renderModal();
      fireEvent.click(document.querySelector('.sp-overlay'));
      fireEvent.click(container.querySelector('.sp-modal'));
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});