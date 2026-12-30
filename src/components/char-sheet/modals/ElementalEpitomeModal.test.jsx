// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:28:14
/**
 * ElementalEpitomeModal — single-file lane (the whole modal, jsx:1-112). Ownership (grep ElementalEpitome):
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
 * - currentResistance preseed: captured at mount by useState (jsx:18) and NEVER live — the
 *   'Current resistance:' line (jsx:87-91) IS live, the selection is NOT (snapshot-vs-live split
 *   pinned below); falsy/absent currentResistance renders NO current-line,
 * - the apply payload contract: applyResistanceChoice(action, playerStats, campaignName, selected)
 *   fires SYNCHRONOUSLY at click (jsx:50) with the SAME frozen objects, and custom action names /
 *   campaign strings route verbatim (anti-hardcode — the header reads action?.name at jsx:65),
 * - result dispatch: onConfirm is popup-only (jsx:51) and precedes onClose; onClose ALWAYS fires
 *   with ZERO args in the finally (jsx:56-57 — resolve OR reject) while Cancel forwards the raw
 *   click event (jsx:105 — arg asymmetry),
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
 *   holds a committed latch (jsx:39-40, 46-48; ShieldBash #481 family idiom — onClose fires
 *   unconditionally in the finally, so no release face). The old double-fire pin is now the
 *   regression guard below (same-tick raw-dispatchEvent shape).
 * - RESOLVED (bug-list batch #501): the former jsx:47 NO-catch FLAG — "if applyResistanceChoice
 *   REJECTS (real handler derefs `action.name` at handler jsx:62 on undefined action, and any
 *   runtime-store failure), onClose never fires: SILENT STRAND — the modal stays open with no way
 *   forward" — is FIXED component-side: the await now rides try/catch/finally (jsx:49-58); the
 *   catch logs the failure honestly via console.error (no fabricated success, no silent swallow)
 *   and the finally fires onClose UNCONDITIONALLY, so a rejection cannot strand the modal open
 *   with both footer faces latched inert. Flipped from the documentation-only FLAG (unhandled
 *   rejection used to fail the run) to the pinned regression below: rejecting seam → onClose
 *   fired, onConfirm unfired, honest console.error.
 * - jsx:18 + jsx:102: a non-list currentResistance (e.g. 'Poison') enables Choose with NO radio
 *   checked (selected='Poison' is truthy) — the modal forwards the unknown value verbatim; the
 *   null-returning guard is the handler's (jsx:36), so the modal closes silently. Pinned.
 * - jsx:65: header DOES reflect action?.name with an 'Elemental Epitome' fallback (no hardcode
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

// Authored resistance copy (component jsx:9-15) — byte-exact against the component.
const COPY = {
  Acid: { icon: 'fa-biohazard', description: 'Corrosive acid damage resistance.' },
  Cold: { icon: 'fa-snowflake', description: 'Biting cold damage resistance.' },
  Fire: { icon: 'fa-fire', description: 'Searing fire damage resistance.' },
  Lightning: { icon: 'fa-bolt-lightning', description: 'Crackling lightning damage resistance.' },
  Thunder: { icon: 'fa-volume-high', description: 'Deafening thunder damage resistance.' },
};
const TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

const radioName = type => `${type} — ${COPY[type].description}`;

// Realistic popup shape mirrors the real handler's success return (handler jsx:67-76).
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
// recorded); the inner await drains handleApply's single continuation (jsx:50) so onClose/onConfirm
// have settled when this returns. Zero waitFor, zero bare setTimeout.
async function clickChoose() {
  await act(async () => {
    fireEvent.click(chooseBtn());
    await Promise.resolve();
  });
}

// The 'Current resistance:' line is the optional tail <p> (jsx:87-91) — byte-exact or absent.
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
  describe('mount copy', () => {
    it('renders the exact chrome: header, instruction line, five byte-exact icon+label rows in one radio group, Choose + Cancel, nothing preselected, no current-resistance line', () => {
      const { container } = renderModal();
      expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
      expect(container.querySelector('.sp-modal')).toBeInTheDocument();
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Elemental Epitome');
      expect(container.querySelector('.sp-header i').className).toBe('fa-solid fa-shield-halved');
      expect(container.querySelector('.sp-body p').textContent).toBe('Choose your damage resistance type:');
      // Absent currentResistance renders NO 'Current resistance:' tail (the falsy arm of jsx:87).
      expect(currentLines(container)).toEqual([]);
      // Five radios share ONE native group name — authored order, byte-exact labels AND icons.
      const radios = screen.getAllByRole('radio');
      expect(radios.map(r => r.getAttribute('name'))).toEqual(TYPES.map(() => 'epitomeResistance'));
      expect(radios.map(r => r.closest('label').textContent.trim())).toEqual(TYPES.map(radioName));
      expect(radios.map(r => r.closest('label').querySelector('i').className)).toEqual(TYPES.map(t => `fa-solid ${COPY[t].icon}`));
      expect(radios.map(r => r.checked)).toEqual(TYPES.map(() => false));
      expect(chooseBtn()).toBeDisabled();
      expect(screen.getAllByRole('button').map(b => b.textContent.trim())).toEqual(['Choose', 'Cancel']);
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
      // The line reads the LIVE prop; useState(currentResistance || null) (jsx:18) never re-seeds,
      // so neither the new seed nor a fresh prop value can move the selection.
      expect(currentLines(container)).toEqual(['Current resistance: Thunder']);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(t => t === 'Acid'));
    });
  });

  describe('apply payload contract — synchronous dispatch, exact args by identity, custom props route verbatim', () => {
    it('Choose dispatches apply SYNCHRONOUSLY at click with the SAME frozen props by identity (arity 4); a custom action name drives the header and a custom campaign routes verbatim', async () => {
      const custom = deepFreeze({ name: 'Storm Palm Epitome', automation: { type: 'class_feature' } });
      const { container } = renderModal({ action: custom, campaignName: 'Frostfall-clone-test' });
      // Anti-hardcode: the header reads action?.name (jsx:65) — it is not a fixed string.
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Storm Palm Epitome');
      selectType('Fire');
      fireEvent.click(chooseBtn());
      // fireEvent wraps act; handleApply invokes the handler BEFORE its await (jsx:50).
      expect(epitomeHandler.applyResistanceChoice).toHaveBeenCalledTimes(1);
      const call = epitomeHandler.applyResistanceChoice.mock.calls[0];
      expect(call).toHaveLength(4);
      expect(call[0]).toBe(custom);
      expect(call[1]).toBe(basePlayerStats);
      expect(call[2]).toBe('Frostfall-clone-test');
      expect(call[3]).toBe('Fire');
      // Settle the apply continuation so no pending leg leaks past the test.
      await act(async () => { await Promise.resolve(); });
    });

    it('FIXED (batch #501): undefined action forwards verbatim AND a rejecting seam cannot strand the modal — the finally fires onClose, onConfirm stays unfired, the failure is logged', async () => {
      // The REAL handler REJECTS on undefined action: it derefs `action.name` while building the
      // log-row arguments (handler jsx:62) BEFORE addEntry's own .catch attaches, so
      // applyResistanceChoice's promise rejects. handleApply now wraps the await
      // try/catch/finally (jsx:49-58): the catch logs honestly and the finally fires onClose
      // UNCONDITIONALLY — the host unmounts, so the modal cannot strand open with both footer
      // faces latched inert.
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const handlerReject = new TypeError("Cannot read properties of undefined (reading 'name')");
      epitomeHandler.applyResistanceChoice.mockRejectedValueOnce(handlerReject);
      const { container, onClose, onConfirm } = renderModal({ action: undefined });
      expect(container.querySelector('.sp-header').textContent.trim()).toBe('Elemental Epitome'); // header falls back
      selectType('Fire');
      await clickChoose();
      expect(epitomeHandler.applyResistanceChoice.mock.calls[0][0]).toBeUndefined(); // forwarded verbatim, unguarded
      expect(onConfirm).not.toHaveBeenCalled(); // no fabricated success from a rejection
      expect(onClose).toHaveBeenCalledTimes(1); // finally fires — NO STRAND
      expect(consoleSpy).toHaveBeenCalledWith('[ElementalEpitome] Apply failed:', handlerReject);
      consoleSpy.mockRestore();
    });

    it('FLAG pinned: non-list seed Poison enables Choose with NOTHING checked and forwards the unknown value verbatim', async () => {
      const { container, onConfirm, onClose } = renderModal({ currentResistance: 'Poison' });
      expect(currentLines(container)).toEqual(['Current resistance: Poison']);
      expect(screen.getAllByRole('radio').map(r => r.checked)).toEqual(TYPES.map(() => false));
      expect(chooseBtn()).toBeEnabled(); // selected='Poison' is truthy (jsx:18/102) — checked/enable decoupled
      epitomeHandler.applyResistanceChoice.mockResolvedValueOnce(null); // handler's own invalid-type arm (jsx:36)
      await clickChoose();
      expect(epitomeHandler.applyResistanceChoice.mock.calls[0][3]).toBe('Poison');
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1); // closes SILENTLY — no popup, no onConfirm
    });
  });

  describe('result dispatch — onConfirm popup-only, ordered before onClose, which always fires in the finally (jsx:50-57)', () => {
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
    ])('result $label: onConfirm skipped (result?.type, jsx:51), onClose fires once', async ({ value }) => {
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
    it('Cancel calls onClose ONCE and forwards the raw click event (jsx:105 vs stripped apply-path onClose)', () => {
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