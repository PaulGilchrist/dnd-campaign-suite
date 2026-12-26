// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Refreshing Step lane: confirmation copy + Cancel round-trip (chooser restored,
// inert until confirmed) and the accept dispatch with Math.random pinned — exact
// setTempHp payload (d10 bounds 0→1 / 0.99→10), exact decrement write with
// freeCastCountKey present (incl. the 1→0 exhaustion boundary), exact campaign-log
// rows (temp_hp sibling + free-cast ability_use — the "every automation must log"
// rule), writes-before-logs order, exact result copy, Done closes, and no save
// prompt. The null-freeCastCountKey guard is owned by integration.test.jsx;
// chooser copy by render.test.jsx; zero-use gating by noUses.test.jsx; the
// double-press latch by dispatchLatch.test.jsx; other steps' payloads by their
// own lane files.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js';

// This lane never dispatches saves (pinned below), so plain stubs suffice — no
// promise-routing machinery needed. A regression that made Refreshing Step mint a
// save listener fails LOUDLY here (the component destructures { promptId } from
// the stub's undefined return) instead of silently passing.
vi.mock('../../../services/automation/common/savePrompt.js', () => ({
    // save-dismissed sweep (2026-11-05): components may import the shared dismissal helper.
    logSaveDismissed: vi.fn(() => Promise.resolve()),
    createSaveListener: vi.fn(),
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

function clickRefreshingOption() {
    fireEvent.click(screen.getByText('Refreshing Step'));
}

describe('StepsOfTheFeyTauntModal - Refreshing Step', () => {
    let randomSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        randomSpy = vi.spyOn(Math, 'random');
    });

    afterEach(() => {
        randomSpy.mockRestore();
    });

    it('confirms Refreshing Step with exact copy, stays inert until confirmed, and Cancel restores the chooser without dispatching', () => {
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        clickRefreshingOption();

        // Confirm view open (the click above already proved the chooser card).
        // Exact detail copy (the chooser card description pinned in render.test.jsx
        // is a different string — "Gain ..." vs "You gain ...").
        expect(screen.getByText('You gain 1d10 Temporary Hit Points.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

        // Inert before confirmation — nothing applied, no log, no result view.
        expect(setTempHp).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.getByText(/Choose how you use/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();
        expect(setTempHp).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(baseProps.onClose).not.toHaveBeenCalled();
    });

    it.each`
        newCount | randomValue | tempHp | expectedRemaining | featureName
        ${3}     | ${0.99}     | ${10}  | ${2}              | ${'Steps of the Fey'}
        ${1}     | ${0}        | ${1}   | ${0}              | ${'Fey Trickery'}
    `('accepting Refreshing Step from $newCount use(s) grants exactly $tempHp temp HP (Math.random $randomValue), decrements to $expectedRemaining, shows the exact result copy, and Done closes', async ({ newCount, randomValue, tempHp, expectedRemaining, featureName }) => {
        randomSpy.mockReturnValue(randomValue);
        render(<StepsOfTheFeyTauntModal {...makeProps({ newCount, featureName, freeCastCountKey: 'stepsRemaining' })} />);
        clickRefreshingOption();
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        });

        expect(setTempHp).toHaveBeenCalledTimes(1);
        expect(setTempHp).toHaveBeenCalledWith('FeyTrickster', tempHp, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', expectedRemaining, 'test-campaign');
        // Regression: the resolution must log to the campaign log with full
        // bytes (app rule "every automation must log"); the temp-HP and
        // decrement writes precede the logs. Ruling 4.5 conversion: the grant
        // now rides the dedicated temp_hp row class (W-LOGFAMILY digest #7) as
        // a SIBLING of the ability_use row — both rows keep their context.
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'temp_hp',
            targetName: 'FeyTrickster',
            amount: tempHp,
            sourceName: featureName,
            description: `FeyTrickster gained ${tempHp} Temporary Hit Points from ${featureName}'s Refreshing Step.`,
            timestamp: expect.any(Number),
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'FeyTrickster',
            abilityName: 'Refreshing Step',
            description: `FeyTrickster cast Misty Step for free via ${featureName} — no spell slot consumed — teleporting up to 30 feet to an unoccupied space they can see (GM-positioned). Refreshing Step: FeyTrickster gained ${tempHp} Temporary Hit Points.`,
            timestamp: expect.any(Number),
        });
        expect(setTempHp.mock.invocationCallOrder.at(-1)).toBeLessThan(addEntry.mock.invocationCallOrder.at(-1));
        expect(setRuntimeValue.mock.invocationCallOrder.at(-1)).toBeLessThan(addEntry.mock.invocationCallOrder.at(-1));
        // Wave B (#11, injection-wave-triage §3): the sp-body sink is now
        // sanitizeHtml-wrapped; <br>/<b> are allowlisted (sanitize.js:19), so
        // this innerHTML toBe pin SURVIVES byte-identically (comment-only
        // migration — the assertion is unchanged).
        expect(document.querySelector('.sp-body').innerHTML).toBe(
            `${featureName}: Cast Misty Step without expending a spell slot (${expectedRemaining} remaining).<br><br><b>Refreshing Step:</b> Gained ${tempHp} Temporary Hit Points.`
        );
        // This lane resolves without any save prompt.
        expect(createSaveListener).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(baseProps.onClose).toHaveBeenCalledTimes(1);
    });
});
