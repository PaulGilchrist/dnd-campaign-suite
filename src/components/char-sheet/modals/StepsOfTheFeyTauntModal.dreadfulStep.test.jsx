// @maintained-by-ai 2026-11-28
// Dreadful Step lane only: subview copy + confirm gating, exact save-dispatch
// payloads (incl. saveDc/featureName pass-through), the skip resolution (exact
// result bytes + the exact CLA-037 log row), and the save-resolution damage seam
// — owned solely here (no sibling dispatches
// save-result or touches applyDamageToTarget). Choice-step copy lives in
// render.test.jsx, overlay/close seams and the free-cast skip in
// integration.test.jsx, no-uses blocking in noUses.test.jsx, unmount drain in
// saveListenerCleanup.test.jsx, dismiss routing in save-dismissed.test.jsx,
// moved-clause prose in tokenMove.test.jsx.
// handleSkip derives its modeLabel from the user's choice (fix: was derived
// from the modal's mode, mislabeling this lane "Taunting Step" in normal
// mode); the skip resolution is pinned here to exact bytes + exact log row.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';

const { combatContext, promptState } = vi.hoisted(() => ({
    combatContext: { creatures: [] },
    promptState: { n: 0 },
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
    // Real contract (savePrompt.js:105-145): (campaignName, config) =>
    // { promptId, promise }. promptId is utils.guid() — name-agnostic, unique
    // per mint, never prompt-<targetName> (shared name-based ids latent-
    // collide; fix#1426/#1431 family). The promise routes event.detail BY its
    // own promptId on a one-shot 'save-result' listener (savePrompt.js:121-131)
    // and self-removes on arrival exactly like the real service.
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
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve(combatContext)),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

const baseProps = {
    mode: 'normal',
    title: 'Steps of the Fey',
    targets: [
        { name: 'Goblin1', currentHp: 5, maxHp: 7 },
        { name: 'Orc1', currentHp: 12, maxHp: 15 },
    ],
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: { name: 'FeyTrickster' },
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

function openDreadfulSelection() {
    fireEvent.click(screen.getByText('Dreadful Step'));
}

function checkTarget(name) {
    fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(name) }));
}

function getDreadfulButton() {
    return screen.getByRole('button', { name: /Dreadful/ });
}

describe('StepsOfTheFeyTauntModal - Dreadful Step', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it('opens the dreadful target selection with DC/damage copy and enables confirm only once a creature is checked', () => {
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        openDreadfulSelection();

        expect(screen.getByText('Dreadful Step: Select creatures to target.')).toBeInTheDocument();
        expect(screen.getByText(/WIS save \(DC 14\) or take 2d10 Psychic damage\./)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
        expect(getDreadfulButton()).toBeDisabled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();

        checkTarget('Goblin1');
        expect(screen.getByRole('button', { name: 'Dreadful (1)' })).toBeEnabled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('skip resolves the free cast — exact CLA-037 log row — to the no-targets result, no saves, no counter write (null key — the handler owns that spend)', async () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 3 })} />);
        openDreadfulSelection();
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });
        const body = screen.getByText('Done').closest('.sp-modal').querySelector('.sp-body');
        // Fix pin: modeLabel derives from the skipped CHOICE ('dreadful'),
        // not the modal's mode — exact bytes of the full result description.
        // S274 + #258 honesty: baseProps carries NO freeCastCountKey (the
        // 2014 mistyEscape-leg shape — the handler owns that spend, #1308),
        // so decrementCount lands no write and the result renders NO count
        // text (pre-S274 this lane hardcoded the pre-spend "(3 remaining)"
        // claim over a zero write).
        // Wave B (#11, injection-wave-triage §3): the sp-body sink is now
        // sanitizeHtml-wrapped; <br>/<b> are allowlisted (sanitize.js:19), so
        // this innerHTML toBe pin SURVIVES byte-identically (comment-only
        // migration — the assertion shape is unchanged).
        expect(body.textContent).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot.Dreadful Step: No targets selected.'
        );
        expect(body.innerHTML).toBe(
            'Steps of the Fey: Cast Misty Step without expending a spell slot.<br><br><b>Dreadful Step:</b> No targets selected.'
        );
        // CLA-037 (every resolution logs — the chooser-skip resolution IS a
        // resolution): handleSkip emits the handleFreeCastSkip idiom row.
        // This lane's seam degrades (no armed target ⇒ "(GM-positioned)"
        // prose), so the free-cast log is the only row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Steps of the Fey',
            description: 'FeyTrickster cast Misty Step for free via Steps of the Fey — no spell slot consumed — teleporting up to 30 feet to an unoccupied space they can see (GM-positioned).',
        }));
        // Null-key canon: no save dispatched and no counter write — the modal
        // never fabricates a pool write for the keyless (2014) leg; the
        // KEYED decrement face of this lane is pinned in integration.test.jsx
        // (S274) and the confirm lane's write in the pin below.
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('confirming dispatches exact WIS save prompts per target, waits indefinitely, then damages only failures and summarizes with a decremented count', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5); // each d10 rolls 6 → failed target takes 12
        const onClose = vi.fn();
        // Custom saveDc/featureName differ from every default so each payload
        // pin proves prop pass-through, never a hardcoded echo. freeCastCountKey
        // supplied so the '(2 remaining)' summary mirrors an ACTUAL decrement
        // write (matches tauntingStep:113 / disappearingStep:89 sibling lanes;
        // pass #258 text-vs-write honesty).
        render(<StepsOfTheFeyTauntModal {...makeProps({ saveDc: 18, featureName: 'Fey Trickery', newCount: 3, freeCastCountKey: 'stepsRemaining', onClose })} />);
        openDreadfulSelection();
        checkTarget('Goblin1');
        checkTarget('Orc1');
        await act(async () => { fireEvent.click(getDreadfulButton()); });

        const [goblinPrompt, orcPrompt] = createSaveListener.mock.results.map(r => r.value.promptId);
        expect(createSaveListener).toHaveBeenCalledTimes(2);
        expect(createSaveListener).toHaveBeenCalledWith('test-campaign', { targetName: 'Goblin1', saveType: 'WIS', saveDc: 18 });
        expect(createSaveListener).toHaveBeenCalledWith('test-campaign', { targetName: 'Orc1', saveType: 'WIS', saveDc: 18 });

        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Fey Trickery',
            description: 'Fey Trickery triggered — Goblin1 must make WIS save (DC 18) or take 2d10 Psychic damage.',
            promptId: goblinPrompt,
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Fey Trickery',
            description: 'Fey Trickery triggered — Orc1 must make WIS save (DC 18) or take 2d10 Psychic damage.',
            promptId: orcPrompt,
        });

        // Saves stay open until answered — no premature result, no close.
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: goblinPrompt, success: true } }));
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: orcPrompt, success: false } }));
        });

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledWith(
            combatContext,
            'Orc1',
            12,
            ['Psychic'],
            { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: 'FeyTrickster' }
        );

        // 2 ability_use + 2 save_result, exact payloads.
        expect(addEntry).toHaveBeenCalledTimes(4);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'save_result',
            characterName: 'FeyTrickster',
            rollType: 'save-class_feature',
            targetName: 'Goblin1',
            saveDc: 18,
            saveType: 'WIS',
            success: true,
            description: 'Goblin1 succeeded on WIS save from Fey Trickery. No effect.',
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'save_result',
            characterName: 'FeyTrickster',
            rollType: 'save-class_feature',
            targetName: 'Orc1',
            saveDc: 18,
            saveType: 'WIS',
            success: false,
            description: 'Orc1 failed WIS save. Orc1 takes 12 Psychic damage.',
        });

        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).toContain('2 creature(s) targeted');
        expect(body.textContent).toContain('1 failed save — 12 Psychic damage. 1 saved.');
        expect(body.textContent).toContain('2 remaining');
        // The '(2 remaining)' copy is backed by the real counter write: 3 → 2.
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
    });
});
