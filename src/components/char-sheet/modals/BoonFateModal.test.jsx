// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import BoonFateModal from './BoonFateModal.jsx';

// BoonFateModal — component-only unit tests (2d4 bonus/penalty chooser + result screen).
//
// Shared lane, separate files: BendFateModal.jsx is a near-clone but NOT a shared base —
// each modal imports its own apply wrapper (applyBoonFateChoice / applyBendFateChoice),
// both of which converge on applyD20Modifier in reactionBonusHandler.js.
//
// Caller seam deferred elsewhere (deliberately NOT covered here):
// - boonFateChoice → boonFateModal routing map and onClose wiring: CharReactions.jsx
//   (BoonFateModal is mocked across the CharReactions.*.test.jsx suites).
// - handle() pre-flight gates (boonOfFateUsed once-per-initiative check, range,
//   lastAttack lookup) and applyBoonFateChoice behavior itself (runtime-store writes,
//   campaign log): boonOfFateHandler.test.js — this file only pins the modal's
//   exact call payload with same-object identity for the pass-through props.
//
// Resource gating: none in the modal — the once-per-initiative use limit is enforced
// upstream in handle() via the boonOfFateUsed runtime value BEFORE the modal opens,
// so the apply buttons here are never disabled. If gating ever moves into the modal,
// pin it here.
//
// KNOWN GAP (flagged, not tested): unlike BendFateModal, this component has no
// try/catch around applyBoonFateChoice — a rejection surfaces as an unhandled
// promise rejection with no error message in the chooser (and, under the
// committed latch below, would leave the chooser committed-inert). The service
// trace proves the reject unreachable on production props (applyD20Modifier:
// lenient getCombatContext + sync-mirror setRuntimeValue + floating addEntry
// .catch), which is why the latch HOLDS (no catch leg — the fleet #519
// discipline: catch-release is REQUIRED only where a retry face exists).
// Recommend adding the same error lane as BendFateModal, then mirror its
// retry-after-error test here.
//
// Defect ledger (fixpass#551 SUB-BATCH B, B4-FAMILY SELF-APPLY FLEET):
// 1. No in-flight guard (FIXED): handleChoice awaited applyBoonFateChoice with
//    NO dispatchedRef latch — a same-tick double-press (incl. a cross-leg
//    bonus+penalty press) re-fired the service call over the await window
//    (double lastAttack write + double log rows). The committed latch pin below
//    asserts times(1) + the inert committed faces + the hold through the settle.
//
// Conventions: makeProps returns a fresh onClose vi.fn per call (no cross-test bleed);
// afterEach mockReset on the module mock so per-test mockResolved implementations never
// leak (clearAllMocks would NOT strip mockResolvedValue); findBy idiom for async result
// screens; role-scoped queries throughout. Result-view header is pinned to action.name
// with a payload.name that deliberately differs, so source is distinguishable.
// No inline styles in the component (sp-* classes from SavePromptModal.css).

vi.mock('../../../services/automation/handlers/reactions/boonOfFateHandler.js', () => ({
    applyBoonFateChoice: vi.fn(),
}));

import * as boonOfFateHandler from '../../../services/automation/handlers/reactions/boonOfFateHandler.js';

// ── Fixtures ──

const baseAction = {
    name: 'Boon of Fate',
    automation: {
        type: 'class_feature',
        effect: 'bonus_or_penalty_choice',
    },
};

const basePlayerStats = { name: 'Paladin1', level: 5 };

const baseLastAttack = {
    d20: 14,
    bonus: 6,
    targetAc: 17,
    effectiveAc: null,
    saveDc: 13,
    saveType: 'Dexterity',
    saveResult: 'success',
    hit: true,
    rollType: 'attack',
    attackerName: 'Goblin1',
};

const baseRoll2d4 = { total: 5 };

// payload.name deliberately differs from action.name so result-view header
// assertions prove they read action.name, not payload.name.
const resolvedResult = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Boon Result Info',
        description: 'Attack: d20(14) + 6+5 = <strong>25</strong> vs AC 17 → HIT',
    },
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: 'test-campaign',
        roll2d4: baseRoll2d4,
        lastAttack: baseLastAttack,
        attackerName: baseLastAttack.attackerName,
        eventLabel: 'Attack by Goblin1',
        hitStatus: 'Hit',
        saveStatus: null,
        isAttack: true,
        isSave: false,
        isCheck: false,
        onClose: vi.fn(),
        ...overrides,
    };
}

function renderModal(overrides = {}) {
    const props = makeProps(overrides);
    return { props, ...render(<BoonFateModal {...props} />) };
}

function bodyText(container) {
    return container.querySelector('.sp-body').textContent;
}

afterEach(() => {
    boonOfFateHandler.applyBoonFateChoice.mockReset();
});

// ── Chooser rendering ──

describe('BoonFateModal - chooser rendering', () => {
    it('renders header, event label, roll breakdown, AC line, 2d4 value, prompt, and enabled buttons', () => {
        const { container } = renderModal();
        expect(screen.getByText('Boon of Fate')).toBeInTheDocument();
        expect(screen.getByText('Attack by Goblin1')).toBeInTheDocument();
        expect(bodyText(container)).toContain('Original roll: d20(14) + 6 = 20');
        expect(screen.getByText(/vs AC/)).toHaveTextContent('vs AC 17 → Hit');
        expect(screen.getByText(/Rolled 2d4:/)).toHaveTextContent('Rolled 2d4: 5');
        expect(screen.getByText('Choose how to apply the modifier:')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply +5 (Bonus)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Apply -5 (Penalty)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });

    it('falls back to the "Improve Fate" header when action.name is missing', () => {
        renderModal({ action: { ...baseAction, name: null } });
        expect(screen.getByText('Improve Fate')).toBeInTheDocument();
    });

    it.each([
        ['numeric bonus', { bonus: 6 }, 'd20(14) + 6 = 20'],
        ['zero numeric bonus', { bonus: 0 }, 'd20(14) + 0 = 14'],
        ['bonus object with modifier', { bonus: { modifier: 5, total: 8 } }, 'd20(14) + 5 = 19'],
        ['zero modifier falls back to total', { bonus: { modifier: 0, total: 8 } }, 'd20(14) + 8 = 22'],
        ['bonus object with total only', { bonus: { total: 7 } }, 'd20(14) + 7 = 21'],
        ['empty bonus object counts as 0', { bonus: {} }, 'd20(14) + 0 = 14'],
        ['missing d20 renders blank with bonus total', { d20: undefined }, 'd20() + 6 = 6'],
    ])('resolves the original roll line for %s', (_case, attackOverride, expected) => {
        const { container } = renderModal({ lastAttack: { ...baseLastAttack, ...attackOverride } });
        expect(bodyText(container)).toContain(`Original roll: ${expected}`);
    });

    // The AC face mirrors the verdict lane (fixpass#305 census): hitStatus
    // (boonOfFateHandler rollStatus) is a targetAc-ONLY tri-state, so the
    // display is targetAc-only with an honest em-dash unknown — never
    // effectiveAc, never a || fall-through (PP48 legal-0 discipline). In the
    // nullish cases the 'Hit' hitStatus is a synthetic prop (the real producer
    // sends null and omits the line); the pin is the component's face contract:
    // an unknown AC never borrows effectiveAc.
    it.each([
        ['targetAc', { targetAc: 18, effectiveAc: null }, 'vs AC 18 → Hit'],
        ['legal targetAc: 0 renders 0 — never falls through', { targetAc: 0, effectiveAc: 15 }, 'vs AC 0 → Hit'],
        ['nullish targetAc never borrows effectiveAc', { targetAc: null, effectiveAc: 19 }, 'vs AC — → Hit'],
        ['no AC at all renders an em dash', { targetAc: null, effectiveAc: null }, 'vs AC — → Hit'],
    ])('resolves the AC line from %s', (_case, acFields, expected) => {
        renderModal({ lastAttack: { ...baseLastAttack, ...acFields } });
        expect(screen.getByText(/vs AC/)).toHaveTextContent(expected);
    });

    it('renders the save line and omits the hit line for saving throws', () => {
        renderModal({
            isAttack: false,
            isSave: true,
            hitStatus: null,
            saveStatus: 'Failure',
            eventLabel: 'Saving Throw by Goblin1',
            lastAttack: { ...baseLastAttack, saveDc: 15 },
        });
        expect(screen.getByText(/vs DC/)).toHaveTextContent('vs DC 15 → Failure');
        expect(screen.queryByText(/vs AC/)).not.toBeInTheDocument();
    });

    it('renders an em dash DC when saveDc is missing', () => {
        renderModal({
            isAttack: false,
            isSave: true,
            hitStatus: null,
            saveStatus: 'Failure',
            lastAttack: { ...baseLastAttack, saveDc: null },
        });
        expect(screen.getByText(/vs DC/)).toHaveTextContent('vs DC — → Failure');
    });

    it('omits both outcome lines when neither attack nor save applies', () => {
        renderModal({ isAttack: false, isSave: false, hitStatus: null, saveStatus: null });
        expect(screen.queryByText(/vs (AC|DC)/)).not.toBeInTheDocument();
    });

    it.each([2, 8])('reflects 2d4 total %i in both apply button labels', (total) => {
        renderModal({ roll2d4: { total } });
        expect(screen.getByRole('button', { name: `Apply +${total} (Bonus)` })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: `Apply -${total} (Penalty)` })).toBeInTheDocument();
    });
});

// ── Apply contract and result screen ──

describe('BoonFateModal - apply contract', () => {
    it.each([
        ['bonus', 'Apply +5 (Bonus)'],
        ['penalty', 'Apply -5 (Penalty)'],
    ])('Apply %s calls applyBoonFateChoice once with the exact props and mode, then swaps to the result view', async (mode, label) => {
        boonOfFateHandler.applyBoonFateChoice.mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: label }));
        await screen.findByRole('button', { name: 'Done' });

        expect(boonOfFateHandler.applyBoonFateChoice).toHaveBeenCalledTimes(1);
        const arg = boonOfFateHandler.applyBoonFateChoice.mock.calls[0][0];
        expect(arg).toEqual({
            action: baseAction,
            playerStats: basePlayerStats,
            campaignName: 'test-campaign',
            roll2d4: baseRoll2d4,
            lastAttack: baseLastAttack,
            mode,
        });
        expect(arg.action).toBe(props.action);
        expect(arg.playerStats).toBe(props.playerStats);
        expect(arg.roll2d4).toBe(props.roll2d4);
        expect(arg.lastAttack).toBe(props.lastAttack);

        expect(screen.getByText(/Attack: d20/)).toBeInTheDocument();
        expect(screen.getByText('25')).toBeInTheDocument();
        // Header must come from action.name, not the differing payload.name.
        expect(screen.getByText('Boon of Fate')).toBeInTheDocument();
        expect(screen.queryByText('Boon Result Info')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Apply [+-]5/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
        expect(screen.queryByText('Choose how to apply the modifier:')).not.toBeInTheDocument();
    });

    it('Done closes the modal and does not re-apply', async () => {
        boonOfFateHandler.applyBoonFateChoice.mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Apply +5 (Bonus)' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Done' }));

        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(boonOfFateHandler.applyBoonFateChoice).toHaveBeenCalledTimes(1);
    });
});

// ── Cancel and inertness ──

describe('BoonFateModal - cancel and inertness', () => {
    it('Cancel closes without invoking applyBoonFateChoice', () => {
        const { props } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(boonOfFateHandler.applyBoonFateChoice).not.toHaveBeenCalled();
    });

    it('overlay and modal-shell clicks are inert in the chooser', () => {
        const { props } = renderModal();
        fireEvent.click(document.querySelector('.sp-overlay'));
        fireEvent.click(document.querySelector('.sp-modal'));
        expect(props.onClose).not.toHaveBeenCalled();
        expect(boonOfFateHandler.applyBoonFateChoice).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('overlay click stays inert in the result view', async () => {
        boonOfFateHandler.applyBoonFateChoice.mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Apply +5 (Bonus)' }));
        await screen.findByRole('button', { name: 'Done' });

        fireEvent.click(document.querySelector('.sp-overlay'));
        expect(props.onClose).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
});

// ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY FLEET,
// SUB-BATCH B; ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom): ONE
// latch guards BOTH dispatch legs (the #524 A8 multi-leg shape — either leg
// commits the outcome shift). Raw-dispatchEvent same-tick shape
// (#511/#521 mutant-discriminating): jsdom fires onClick on programmatically
// disabled buttons, so the ref latch is the only guard in the window — WITHOUT
// it the second dispatch re-fires applyBoonFateChoice (times(2): double
// lastAttack write + double log rows). HOLD verdict (#519 discipline):
// applyBoonFateChoice cannot reject (applyD20Modifier trace: lenient context
// read + sync-mirror writes + floating log .catch) and NO retry face exists —
// the latch holds through the settle; the result view is the terminal truth.
describe('BoonFateModal - committed latch', () => {
    it('same-tick double-press (incl. a cross-leg press) dispatches once, commits all three footer faces inert, and swaps to the result view', async () => {
        let resolveApply;
        boonOfFateHandler.applyBoonFateChoice.mockReturnValueOnce(
            new Promise(r => { resolveApply = r; })
        );
        renderModal();

        act(() => {
            const bonus = screen.getByRole('button', { name: 'Apply +5 (Bonus)' });
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            // Cross-leg press inside the same pending window — the SHARED latch
            // stands it down (per-leg latches would not).
            screen.getByRole('button', { name: 'Apply -5 (Penalty)' })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(boonOfFateHandler.applyBoonFateChoice).toHaveBeenCalledTimes(1);

        // Committed face: all three footer faces inert for the whole pending
        // window + the family committed-note.
        expect(screen.getByRole('button', { name: 'Apply +5 (Bonus)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Apply -5 (Penalty)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(screen.getByRole('button', { name: 'Apply +5 (Bonus)' }));
        expect(boonOfFateHandler.applyBoonFateChoice).toHaveBeenCalledTimes(1);

        // The wait ends on the apply result: the result view replaces the
        // chooser — one dispatch for the whole cycle, latch still held.
        await act(async () => {
            resolveApply(resolvedResult);
        });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(boonOfFateHandler.applyBoonFateChoice).toHaveBeenCalledTimes(1);
    });
});

// ── Cat-1 injection face (fixpass⚠#11 Wave A #2): the result body is an
// INTENTIONAL dangerouslySetInnerHTML surface — reactionBonusHandler
// buildD20ModifierDescription deliberately wraps values in <strong>/<b>/<br/>
// and interpolates lastAttack.attackerName (GM-authored) — so the sink routes
// the description through the real sanitizeHtml (src/services/ui/sanitize.js),
// NOT plain JSX text. sanitize.js runs UNMOCKED here, so the allowlist contract
// is exercised live: the intentional tags survive, hostile tags strip with
// their content. The hostile fixture mirrors the producer template around a
// hostile attackerName — exactly the bytes the real handler would interpolate.
describe('BoonFateModal - hostile description sanitization', () => {
    async function applyAndReturnBody(description) {
        boonOfFateHandler.applyBoonFateChoice.mockResolvedValue({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Boon Result Info', description },
        });
        const { container } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Apply +5 (Bonus)' }));
        await screen.findByRole('button', { name: 'Done' });
        return container.querySelector('.sp-body');
    }

    it.each([
        { label: '<script>', name: '<script>alert(1)</script>', tag: 'script' },
        { label: '<img src=x onerror=...>', name: '<img src=x onerror=alert(1)>', tag: 'img' },
    ])('a hostile attacker name carrying $label injects zero elements into the intentional markup', async ({ name, tag }) => {
        // Mirrors buildD20ModifierDescription's `Target: ${attackerName}<br/>` head.
        const body = await applyAndReturnBody(`Target: ${name}<br/>Rolled <b>5</b><br/>Attack: d20(14) + 6+5 = <strong>25</strong> vs AC 17 → HIT`);
        expect(body).not.toBeNull();
        // Census: the hostile tag never becomes an element, and its raw bytes
        // never survive. Mutant-discriminating against the unsanitized wrap:
        // under the raw sink both bite.
        expect(body.querySelector(tag)).toBeNull();
        expect(body.innerHTML).not.toContain(`<${tag}`);
        // The intentional wrappers still surround the inert copy.
        expect(body.querySelector('strong')).not.toBeNull();
        expect(body.querySelector('b')).not.toBeNull();
        expect(body).toHaveTextContent('Rolled 5');
    });

    it('keeps the intentional <strong>/<b> wrappers as markup after sanitization, not escaped to literal text', async () => {
        const body = await applyAndReturnBody('Attack: d20(14) + 6+5 = <strong>25</strong> vs AC 17 → HIT');
        // Mutant-discriminating against a whole-body plain-escape "fix": the
        // wrapper must remain an element (TacticalMasterModal.test idiom).
        expect(body.querySelector('strong')).toHaveTextContent('25');
        expect(body.innerHTML).not.toContain('&lt;strong&gt;');
    });
});
