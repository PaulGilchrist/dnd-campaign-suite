// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Dreadful Step lane only: the selection-view copy (note + DC description —
// owned solely here; the step-card copy lives in render.test.jsx), the
// nothing-dispatches-before-Confirm wiring, and the save-resolution DAMAGE
// seam — exact save-dispatch payloads (incl. saveDc/featureName
// pass-through), damage on failures only, counter-only writes (no
// targetEffects), summary copy backed by the real decrement. No sibling
// positively asserts applyDamageToTarget.
// Trim (2026-12-26): test 1's Skip-button and picker-gating mechanics were
// NOT re-asserted as unique value — the generic disabled→enabled + count-label
// recipe is pinned in shared/CreatureSelectionModal.test.jsx; the one
// checkTarget step here stays only to prove the modal's targets wiring (a
// disabled Confirm could otherwise be an empty-targets tautology).
// The dreadful chooser-skip test was REMOVED 2026-12-24 as redundant:
// integration.test.jsx owns the skip resolution bytes and dispatchLatch
// .test.jsx the 'Dreadful Step: No targets selected.' modeLabel branch.
// The shared save-wait mechanics (Promise.all partial-answer gating,
// per-promptId routing) are pinned in tauntingStep.test.jsx — test 2 below
// pins only the dreadful-owned damage/log/summary face, so it resolves both
// prompts in one act instead of re-testing the shared wait.
// overlay/close seams in integration.test.jsx, no-uses blocking in
// noUses.test.jsx, unmount drain in saveListenerCleanup.test.jsx, dismiss
// routing in save-dismissed.test.jsx, moved-clause prose in tokenMove.test.jsx.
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

    it('opens the dreadful picker with exact note/DC copy; confirm stays disabled and nothing dispatches until a target is checked', () => {
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        openDreadfulSelection();

        expect(screen.getByText('Dreadful Step: Select creatures to target.')).toBeInTheDocument();
        expect(screen.getByText(/WIS save \(DC 14\) or take 2d10 Psychic damage\./)).toBeInTheDocument();
        expect(getDreadfulButton()).toBeDisabled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();

        // One check flips Confirm on with the live count — proves this modal's
        // targets wiring reaches the picker (the generic gating recipe itself is
        // owned by shared/CreatureSelectionModal.test.jsx).
        checkTarget('Goblin1');
        expect(screen.getByRole('button', { name: 'Dreadful (1)' })).toBeEnabled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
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
        // Counter is the ONLY runtime write on this lane: the '(2 remaining)'
        // copy is backed by the real 3 → 2 decrement, and the damage lane never
        // touches targetEffects (contrast the taunting lane's effect upserts).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
    });
});
