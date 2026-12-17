// @maintained-by-ai 2026-11-28
// Integration lane: genuine cross-step seams only — overlay-click close behavior
// spanning choice→result (non-interactive copy hosts are asserted, never clicked —
// pass #261 rec), the null freeCastCountKey guard on the decrement lane (text renders
// no count when no write lands — pass #258), and the taunting chooser→skip→result
// flow (skip bytes + the exact CLA-037 log row; the dreadful twin lives in
// dreadfulStep.test.jsx).
// The mistyEscape free-cast skip seam is NOT re-pinned here: handleFreeCastSkip is
// mode-agnostic (only the caller's label differs) — resolution + exact log are owned
// by noUses.test.jsx's zero-use Skip test, mode→label rendering by render.test.jsx.
// Copy is owned by render.test.jsx; exact step payloads by refreshingStep,
// disappearingStep (#256), dreadfulStep (#257), and bewitching (#254).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';

const promptState = vi.hoisted(() => ({ n: 0 }));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
    // Real contract (savePrompt.js:105-145): (campaignName, config) =>
    // { promptId, promise }. Deterministic name-agnostic unique-per-mint ids
    // (mirrors utils.guid() minting; the old Math.random suffix was
    // non-deterministic, and prompt-<targetName> ids latent-collide across
    // listeners sharing a prompt name — fix#1426/#1431 family). The promise
    // routes event.detail BY its own promptId on a one-shot 'save-result'
    // listener (savePrompt.js:121-131).
    createSaveListener: vi.fn((_campaignName, _config) => {
        const promptId = `save-guid-${++promptState.n}`;
        const promise = new Promise((resolve) => {
            const handleSaveResult = (event) => {
                if (event.detail.promptId !== promptId) return;
                window.removeEventListener('save-result', handleSaveResult);
                resolve(event.detail);
            };
            window.addEventListener('save-result', handleSaveResult);
        });
        return { promptId, promise };
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
    getTargetFromAttacker: vi.fn(() => null),
}));

const basePlayerStats = { name: 'FeyTrickster' };
const baseTargets = [
    { name: 'Goblin1', currentHp: 5, maxHp: 7 },
    { name: 'Orc1', currentHp: 12, maxHp: 15 },
];

const baseProps = {
    mode: 'normal',
    title: 'Steps of the Fey',
    targets: baseTargets,
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: basePlayerStats,
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

describe('StepsOfTheFeyTauntModal - Integration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('never closes on overlay clicks — holds the choice step, then the result view', async () => {
        const onClose = vi.fn();
        const { container } = render(<StepsOfTheFeyTauntModal {...makeProps({ onClose })} />);

        // Choice step: an overlay click must not close or advance. The prompt <p> is
        // non-interactive — asserted present with its exact copy instead of clicked
        // (the old fireEvent.click on it was no-op theater, pass #261 rec).
        fireEvent.click(container.firstChild);
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByText(/Choose how you use/).textContent)
            .toBe('Choose how you use Steps of the Fey:');

        // Resolve the refreshing lane to reach the result view.
        fireEvent.click(screen.getByText('Refreshing Step'));
        fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        // Result view: same click-through behavior — only Done closes. The bold
        // 'Refreshing Step:' label lives in the non-interactive sp-body — asserted,
        // not clicked (no-op theater removed, pass #261 rec).
        fireEvent.click(container.firstChild);
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByText('Refreshing Step:')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });

    it('completes the refreshing lane without any runtime write when freeCastCountKey is null', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 3, freeCastCountKey: null })} />);
        fireEvent.click(screen.getByText('Refreshing Step'));
        fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        // Lane ran to completion — the temp-HP benefit landed...
        expect(setTempHp).toHaveBeenCalledWith('FeyTrickster', expect.any(Number), 'test-campaign');
        // ...while the missing counter key wrote nothing to the runtime store...
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // ...and the result copy renders NO remaining-count (pass #258: the
        // '(N remaining)' suffix is returned by decrementCount only when a
        // write lands; this branch previously claimed '(2 remaining)' unwritten).
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).not.toContain('remaining');
    });

    it('skip from the taunting chooser resolves the free cast — exact CLA-037 log row, no-targets result bytes, no saves, no counter write', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 5 })} />);

        // Cross-step seam: choice → taunting target chooser.
        fireEvent.click(screen.getByText('Taunting Step'));
        expect(screen.getByText('Taunting Step: Select creatures to taunt.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        // Exact bytes: skipped choice is 'taunting', so the bold label must
        // be Taunting Step regardless of modal mode (derivation source: choice).
        // Wave B (#11, injection-wave-triage §3): the sp-body sink is now
        // sanitizeHtml-wrapped; <br>/<b> are allowlisted (sanitize.js:19), so
        // this innerHTML toBe pin SURVIVES byte-identically (comment-only
        // migration — the assertion is unchanged).
        expect(body.textContent).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot (5 remaining).Taunting Step: No targets selected.'
        );
        expect(body.innerHTML).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot (5 remaining).<br><br><b>Taunting Step:</b> No targets selected.'
        );
        // CLA-037 (every resolution logs — the chooser-skip resolution IS a
        // resolution): handleSkip now emits the handleFreeCastSkip idiom row.
        // This lane's seam degrades (no armed target ⇒ "(GM-positioned)"
        // prose), so the free-cast log is the only row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Steps of the Fey',
            description: 'FeyTrickster cast Misty Step for free via Steps of the Fey — no spell slot consumed — teleporting up to 30 feet to an unoccupied space they can see (GM-positioned).',
        }));
        expect(createSaveListener).not.toHaveBeenCalled();
        // Free-cast-only canon: the skip resolution consumes no use — the
        // '(5 remaining)' copy is backed by NO counter write (mirrors the
        // handleFreeCastSkip pin in noUses.test.jsx).
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});
