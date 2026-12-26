// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// Integration lane: genuine cross-step seams only — overlay-click close behavior
// spanning choice→result (non-interactive copy hosts are asserted, never clicked —
// pass #261 rec), the null freeCastCountKey guard on the decrement lane (text renders
// no count when no write lands — pass #258), and the taunting chooser→skip→result
// flow (skip bytes + the exact CLA-037 log row; the dreadful twin lives in
// dreadfulStep.test.jsx).
// S274: the pool-DECREMENT faces of both skip lanes are owned here too —
// handleFreeCastSkip (chooser Skip) and handleSkip (picker Skip) were the
// never-decrementing gap; each pins the exact pool write + the post-spend
// '(N remaining)' copy (the #258 text-vs-write honesty contract). The
// zero-uses free-cast refusal is owned by noUses.test.jsx; mode→label
// rendering by render.test.jsx.
// Copy is owned by render.test.jsx; exact step payloads by refreshingStep,
// disappearingStep (#256), dreadfulStep (#257), and bewitching (#254).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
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
        // S274 + #258 honesty: baseProps carries NO freeCastCountKey (the
        // 2014 mistyEscape-leg shape — the handler owns that spend, #1308),
        // so decrementCount lands no write and the result renders NO count
        // text (pre-S274 this lane hardcoded the pre-spend "(5 remaining)"
        // claim over a zero write).
        // Wave B (#11, injection-wave-triage §3): the sp-body sink is now
        // sanitizeHtml-wrapped; <br>/<b> are allowlisted (sanitize.js:19), so
        // this innerHTML toBe pin SURVIVES byte-identically (comment-only
        // migration — the assertion shape is unchanged).
        expect(body.textContent).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot.Taunting Step: No targets selected.'
        );
        expect(body.innerHTML).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot.<br><br><b>Taunting Step:</b> No targets selected.'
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
        // Null-key canon: the lane writes NOTHING to the runtime store and
        // claims no count (mirrors the refreshing null-key pin above and the
        // handleFreeCastSkip keyless face — the 2014 leg's handler owns the
        // spend, so the modal must not fabricate a pool write or a count).
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('the free-cast Skip decrements the pool it is handed — exact write 3 → 2 and "(2 remaining)" copy (S274: the lane is the pool spend face)', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 3, freeCastCountKey: 'stepsRemaining' })} />);

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        // Exact pool write — the write-side half of the 2024 book cap (Steps of
        // the Fey: "a number of times equal to your Charisma modifier (minimum
        // of once)"). Pre-S274 this lane cast with no write: unlimited.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot (2 remaining).'
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Steps of the Fey',
        }));
    });

    it('the chooser-skip decrements the pool too — exact write 5 → 4 and "(4 remaining)" copy (S274)', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 5, freeCastCountKey: 'stepsRemaining' })} />);

        // Cross-step seam: choice → taunting target chooser → Skip.
        fireEvent.click(screen.getByText('Taunting Step'));
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 4, 'test-campaign');
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot (4 remaining).Taunting Step: No targets selected.'
        );
    });
});

// S273: the 2014 Misty Escape book-true face — the single Vanish commit (no
// chooser, no Cancel): the exact invisibility grant + expiration, the book-true
// log row, and the null-key no-count result (the handler owns the 2014 spend —
// S265). Copy-level pins live in render.test.jsx; the 2024 chooser lanes are
// pinned above, untouched by the ruleset split.
describe('StepsOfTheFeyTauntModal - 2014 Misty Escape face commit (S273)', () => {
    const mistyEscape5eProps = {
        mode: 'mistyEscape',
        title: 'Misty Step',
        featureName: 'Misty Escape',
        action: { name: 'Misty Escape', automation: { type: 'misty_escape' } },
        // rules absent → '5e' (rulesFactory.js:27 app-wide canonical).
        playerStats: { name: 'FeyTrickster' },
        newCount: 1,
        freeCastCountKey: null,
    };

    it('Vanish grants invisibility, resolves the teleport, logs the book-true row, and claims NO count (the handler owns the 2014 spend)', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps(mistyEscape5eProps)} />);

        fireEvent.click(screen.getByTestId('misty-escape-5e-btn'));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        // The invisibility grant — the condition write + the exact expiration
        // payload (the shared until-start-of-next-turn seam).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'activeConditions', ['invisible'], 'test-campaign');
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'FeyTrickster',
            targetName: 'FeyTrickster',
            effects: [{ type: 'condition', condition: 'invisible' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'FeyTrickster',
        });
        // The book-true resolution row — no spell-slot language (the 2014
        // feature is not a spell cast), no 2024 step claims. This lane's seam
        // degrades (no armed target ⇒ "(GM-positioned)" prose).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Misty Escape',
            description: "FeyTrickster used Misty Escape — turned invisible and teleported up to 60 feet to an unoccupied space they can see (GM-positioned). Invisible until the start of FeyTrickster's next turn.",
        }));
        // Writes land before the log row (the family order).
        expect(setRuntimeValue.mock.invocationCallOrder.at(-1)).toBeLessThan(addEntry.mock.invocationCallOrder.at(-1));
        // Null-key canon (S265): no pool write, NO count text in the result.
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).not.toContain('remaining');
        expect(body.textContent).toContain('You remain invisible until the start of your next turn or until you attack or cast a spell.');
    });

    it('same-tick double-press on Vanish resolves once — ONE condition write, ONE log row (the shared latch family)', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps(mistyEscape5eProps)} />);

        const btn = screen.getByTestId('misty-escape-5e-btn');
        fireEvent.click(btn);
        fireEvent.click(btn);

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });
});
