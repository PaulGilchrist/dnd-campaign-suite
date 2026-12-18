// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import BendFateModal from './BendFateModal.jsx';

// BendFateModal — component-only unit tests (bonus/penalty chooser + result screen).
//
// Caller seam deferred elsewhere (deliberately NOT covered here):
// - bendFateChoice → modalState routing: useCharActionsAutomation.test.class-feature-modals.js
// - CharReactions / CharActionModals.SecondaryModals mounting and onClose wiring:
//   CharReactions.handlers.test.jsx, CharReactions.edgeCases.test.jsx,
//   CharReactions.cla034-beguiling-twist.test.jsx (BendFateModal is mocked there).
// - applyBendFateChoice behavior itself (runtime-store writes, description building,
//   campaign log): reactionBonusHandler.test.js — this file only pins the modal's
//   exact call payload with same-object identity for the pass-through props.
//
// Resource gating: none by design — Bend Luck rolls a free 1d4 in the modal, so
// the modal never resource-gates the apply buttons (the ONLY disabled window is
// the committed latch — see the defect ledger below). If a resource cost is ever
// gated in the modal, gate and pin it here.
//
// Conventions: makeProps returns a fresh onClose vi.fn per call (no cross-test bleed);
// afterEach mockReset on the module mock so per-test mockResolved/Reject implementations
// never leak; findBy idiom for async result screens; role-scoped queries throughout.
// No inline styles in the component (sp-* classes from SavePromptModal.css).
//
// Defect ledger (fixpass#551 SUB-BATCH B, B4-FAMILY SELF-APPLY FLEET):
// 1. No in-flight guard (FIXED): handleChoice awaited applyBendFateChoice with NO
//    dispatchedRef latch — a same-tick double-press (incl. a cross-leg bonus+penalty
//    press) re-fired the service call over the await window (double Sorcery Point
//    spend + double log rows). The committed latch pins below assert times(1) + the
//    inert committed faces. This is the batch's CATCH-RELEASE member (the
//    FiendishLegacyModal template): the try/catch → setError face IS the retry face,
//    so a rejected dispatch RELEASES the latch — the release-window pin covers it.

vi.mock('../../../services/automation/handlers/reactions/reactionBonusHandler.js', () => ({
    applyBendFateChoice: vi.fn(),
}));

import * as reactionBonusHandler from '../../../services/automation/handlers/reactions/reactionBonusHandler.js';

// ── Fixtures ──

const baseAction = {
    name: 'Bend Luck',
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

const baseD4Roll = { total: 3 };

const resolvedResult = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Bend Luck',
        description: 'Attack: d20(14) + 6+3 = <strong>23</strong> vs AC 17 → HIT',
    },
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: 'test-campaign',
        d4Roll: baseD4Roll,
        lastAttack: baseLastAttack,
        attackerName: baseLastAttack.attackerName,
        eventLabel: 'Attack by Goblin1',
        hitStatus: 'Hit',
        saveStatus: null,
        isAttack: true,
        isSave: false,
        onClose: vi.fn(),
        ...overrides,
    };
}

function renderModal(overrides = {}) {
    const props = makeProps(overrides);
    return { props, ...render(<BendFateModal {...props} />) };
}

function bodyText(container) {
    return container.querySelector('.sp-body').textContent;
}

afterEach(() => {
    reactionBonusHandler.applyBendFateChoice.mockReset();
});

// ── Chooser rendering ──

describe('BendFateModal - chooser rendering', () => {
    it('renders header, event label, roll breakdown, AC line, d4 value, prompt, and enabled buttons', () => {
        const { container } = renderModal({ action: { ...baseAction, name: 'Bend Fate' } });
        expect(screen.getByText('Bend Fate')).toBeInTheDocument();
        expect(screen.getByText('Attack by Goblin1')).toBeInTheDocument();
        expect(bodyText(container)).toContain('Original roll: d20(14) + 6 = 20');
        expect(screen.getByText(/vs AC 17/)).toHaveTextContent('vs AC 17 → Hit');
        expect(screen.getByText('3')).toBeInTheDocument();
        expect(screen.getByText('Choose how to apply the modifier:')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply +3 (Bonus)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Apply -3 (Penalty)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });

    it('falls back to the "Bend Luck" header when action.name is missing', () => {
        renderModal({ action: { ...baseAction, name: null } });
        expect(screen.getByText('Bend Luck')).toBeInTheDocument();
    });

    it.each([
        ['numeric bonus', 6, 'd20(14) + 6 = 20'],
        ['bonus object with modifier', { modifier: 5, total: 8 }, 'd20(14) + 5 = 19'],
        ['zero modifier falls back to total', { modifier: 0, total: 8 }, 'd20(14) + 8 = 22'],
        ['bonus object with total only', { total: 8 }, 'd20(14) + 8 = 22'],
        ['missing bonus counts as 0', undefined, 'd20(14) + 0 = 14'],
    ])('resolves the original roll line for %s', (_case, bonus, expected) => {
        const { container } = renderModal({ lastAttack: { ...baseLastAttack, bonus } });
        expect(bodyText(container)).toContain(`Original roll: ${expected}`);
    });

    // The AC face mirrors the verdict lane (fixpass#305 census): hitStatus
    // (describeBendFateEvent) is a targetAc-ONLY tri-state, so the display is
    // targetAc-only with an honest em-dash unknown — never effectiveAc, never a
    // || fall-through (PP48 legal-0 discipline). In the nullish cases the 'Hit'
    // hitStatus is a synthetic prop (the real producer sends null and omits the
    // line); the pin is the component's face contract: an unknown AC never
    // borrows effectiveAc.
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
        expect(screen.getByText(/vs DC 15/)).toHaveTextContent('vs DC 15 → Failure');
        expect(screen.queryByText(/vs AC/)).not.toBeInTheDocument();
    });

    it('omits both outcome lines when neither attack nor save applies', () => {
        renderModal({ isAttack: false, isSave: false, hitStatus: null, saveStatus: null });
        expect(screen.queryByText(/vs (AC|DC)/)).not.toBeInTheDocument();
    });

    it.each([1, 2])('reflects d4 total %i in both apply button labels', (total) => {
        renderModal({ d4Roll: { total } });
        expect(screen.getByRole('button', { name: `Apply +${total} (Bonus)` })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: `Apply -${total} (Penalty)` })).toBeInTheDocument();
    });
});

// ── Apply contract and result screen ──

describe('BendFateModal - apply contract', () => {
    it.each([
        ['bonus', 'Apply +3 (Bonus)'],
        ['penalty', 'Apply -3 (Penalty)'],
    ])('Apply %s calls applyBendFateChoice once with the exact props and mode, then swaps to the result view', async (mode, label) => {
        reactionBonusHandler.applyBendFateChoice.mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: label }));
        await screen.findByRole('button', { name: 'Done' });

        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);
        const arg = reactionBonusHandler.applyBendFateChoice.mock.calls[0][0];
        expect(arg).toEqual({
            action: baseAction,
            playerStats: basePlayerStats,
            campaignName: 'test-campaign',
            d4Roll: baseD4Roll,
            lastAttack: baseLastAttack,
            mode: mode,
        });
        expect(arg.action).toBe(props.action);
        expect(arg.playerStats).toBe(props.playerStats);
        expect(arg.d4Roll).toBe(props.d4Roll);
        expect(arg.lastAttack).toBe(props.lastAttack);

        expect(screen.getByText(/Attack: d20/)).toBeInTheDocument();
        expect(screen.getByText('23')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Apply [+-]3/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
        expect(screen.queryByText('Choose how to apply the modifier:')).not.toBeInTheDocument();
    });

    it('Done closes the modal and does not re-apply', async () => {
        reactionBonusHandler.applyBendFateChoice.mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Done' }));

        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);
    });
});

// ── Cancel and inertness ──

describe('BendFateModal - cancel and inertness', () => {
    it('Cancel closes without invoking applyBendFateChoice', () => {
        const { props } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(reactionBonusHandler.applyBendFateChoice).not.toHaveBeenCalled();
    });

    it('overlay and modal-shell clicks are inert', () => {
        const { props } = renderModal();
        fireEvent.click(document.querySelector('.sp-overlay'));
        fireEvent.click(document.querySelector('.sp-modal'));
        expect(props.onClose).not.toHaveBeenCalled();
        expect(reactionBonusHandler.applyBendFateChoice).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });
});

// ── Error handling ──

describe('BendFateModal - error handling', () => {
    it('surfaces the error, keeps the chooser, and allows a successful retry', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        reactionBonusHandler.applyBendFateChoice
            .mockRejectedValueOnce(new Error('Network error'))
            .mockResolvedValue(resolvedResult);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        await screen.findByText(/Failed to apply Bend Luck: Network error/);

        expect(screen.getByRole('button', { name: 'Apply +3 (Bonus)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply -3 (Penalty)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        await screen.findByRole('button', { name: 'Done' });
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(2);

        consoleSpy.mockRestore();
    });
});

// ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY FLEET,
// SUB-BATCH B; ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom): ONE
// latch guards BOTH dispatch legs (the #524 A8 multi-leg shape — either leg
// commits the Sorcery Point spend + outcome shift). Raw-dispatchEvent
// same-tick shape (#511/#521 mutant-discriminating): jsdom fires onClick on
// programmatically disabled buttons, so the ref latch is the only guard in
// the window — WITHOUT it the second dispatch re-fires applyBendFateChoice
// (times(2): double spend + double log rows). CATCH-RELEASE verdict (#519
// discipline — the FiendishLegacyModal template): the try/catch → setError
// face IS the retry face, so a rejected dispatch RELEASES the latch.
describe('BendFateModal - committed latch', () => {
    it('same-tick double-press (incl. a cross-leg press) dispatches once, commits all three footer faces inert, and swaps to the result view', async () => {
        let resolveApply;
        reactionBonusHandler.applyBendFateChoice.mockReturnValueOnce(
            new Promise(r => { resolveApply = r; })
        );
        renderModal();

        act(() => {
            const bonus = screen.getByRole('button', { name: 'Apply +3 (Bonus)' });
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            // Cross-leg press inside the same pending window — the SHARED latch
            // stands it down (per-leg latches would not).
            screen.getByRole('button', { name: 'Apply -3 (Penalty)' })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);

        // Committed face: all three footer faces inert for the whole pending
        // window + the family committed-note.
        expect(screen.getByRole('button', { name: 'Apply +3 (Bonus)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Apply -3 (Penalty)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);

        // The wait ends on the apply result: the result view replaces the
        // chooser — one dispatch for the whole cycle, latch still held.
        await act(async () => {
            resolveApply(resolvedResult);
        });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);
    });

    it('a rejection during the pending window RELEASES the latch — the error face is the retry face, never a wedge', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        let rejectApply;
        reactionBonusHandler.applyBendFateChoice.mockReturnValueOnce(
            new Promise((_r, rej) => { rejectApply = rej; })
        );
        renderModal();

        act(() => {
            const bonus = screen.getByRole('button', { name: 'Apply +3 (Bonus)' });
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            bonus.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        // The double-press stands down on the latch DURING the pending window…
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Apply +3 (Bonus)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Apply -3 (Penalty)' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // …the reject flushes: catch-release lifts the latch, the error
        // paragraph is the retry face, the committed note is gone.
        await act(async () => {
            rejectApply(new Error('Network error'));
        });
        expect(consoleSpy).toHaveBeenCalledWith('Bend Luck failed', expect.any(Error));
        expect(screen.getByText('Failed to apply Bend Luck: Network error')).toBeInTheDocument();
        expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply +3 (Bonus)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Apply -3 (Penalty)' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();

        // The released face is live: a retry reaches the seam again (back on
        // the resolvedResult impl below) and swaps to the result view.
        reactionBonusHandler.applyBendFateChoice.mockResolvedValue(resolvedResult);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(reactionBonusHandler.applyBendFateChoice).toHaveBeenCalledTimes(2);

        consoleSpy.mockRestore();
    });
});

// ── Cat-1 injection face (fixpass⚠#11 Wave A #3): the result body is an
// INTENTIONAL dangerouslySetInnerHTML surface — the reactionBonusHandler
// applyD20Modifier family (via applyBendFateChoice) deliberately wraps values
// in <strong>/<b>/<br/><i> and interpolates lastAttack.attackerName
// (GM-authored) — so the sink routes the description through the real
// sanitizeHtml (src/services/ui/sanitize.js), NOT plain JSX text. sanitize.js
// runs UNMOCKED here, so the allowlist contract is exercised live: the
// intentional tags survive, hostile tags strip with their content. The hostile
// fixture mirrors the producer template around a hostile attackerName —
// exactly the bytes the real handler would interpolate.
describe('BendFateModal - hostile description sanitization', () => {
    async function applyAndReturnBody(description) {
        reactionBonusHandler.applyBendFateChoice.mockResolvedValue({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Bend Luck', description },
        });
        const { container } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Apply +3 (Bonus)' }));
        await screen.findByRole('button', { name: 'Done' });
        return container.querySelector('.sp-body');
    }

    it.each([
        { label: '<script>', name: '<script>alert(1)</script>', tag: 'script' },
        { label: '<img src=x onerror=...>', name: '<img src=x onerror=alert(1)>', tag: 'img' },
    ])('a hostile attacker name carrying $label injects zero elements into the intentional markup', async ({ name, tag }) => {
        // Mirrors buildD20ModifierDescription's `Target: ${attackerName}<br/>` head.
        const body = await applyAndReturnBody(`Target: ${name}<br/>Rolled <b>3</b><br/>Attack: d20(14) + 6+3 = <strong>23</strong> vs AC 17 → HIT`);
        expect(body).not.toBeNull();
        // Census: the hostile tag never becomes an element, and its raw bytes
        // never survive. Mutant-discriminating against the unsanitized wrap:
        // under the raw sink both bite.
        expect(body.querySelector(tag)).toBeNull();
        expect(body.innerHTML).not.toContain(`<${tag}`);
        // The intentional wrappers still surround the inert copy.
        expect(body.querySelector('strong')).not.toBeNull();
        expect(body.querySelector('b')).not.toBeNull();
        expect(body).toHaveTextContent('Rolled 3');
    });

    it('keeps the intentional <strong>/<b> wrappers as markup after sanitization, not escaped to literal text', async () => {
        const body = await applyAndReturnBody('Attack: d20(14) + 6+3 = <strong>23</strong> vs AC 17 → HIT');
        // Mutant-discriminating against a whole-body plain-escape "fix": the
        // wrapper must remain an element (TacticalMasterModal.test idiom).
        expect(body.querySelector('strong')).toHaveTextContent('23');
        expect(body.innerHTML).not.toContain('&lt;strong&gt;');
    });
});
