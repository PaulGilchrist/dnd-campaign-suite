// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: postCastRiderHandler.js (automation handler, HANDLER_MAP['post_cast_rider'] — index.js:363).
// Live: Beguiling Magic (2024 classes.json College of Glamour passive_rule+riderSave) →
// useConfirmableFlow triggerPostCastRiderSaves → executeHandler → this handle().
// Sibling postCastRiderService.test.js is a DIFFERENT module (rules/spells service lane).
// The duration parser matrix (rounds/minutes/hours conversion, unparseable → null) is
// owned by rules/effects/zoneDurationClock.test.js — only this handler's WIRING of the
// verdict (loud refusal before any state; finite passthrough; 1-minute owner-law clock)
// is pinned here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './postCastRiderHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

describe('postCastRiderHandler.handle', () => {
    let action;
    let playerStats;
    let campaignName;
    let consoleErrorSpy;

    beforeEach(() => {
        campaignName = 'test-campaign';
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // Deterministic per test: clearAllMocks (afterEach) keeps implementations, so
        // re-establish the resolved log stub here — a rejected log stub from the
        // resilience test must never leak into the next test.
        addEntry.mockResolvedValue(undefined);

        action = {
            name: 'Control Spell',
            automation: {
                saveType: 'WIS',
                type: 'spell',
                condition: 'Charmed or Frightened',
                duration: '1_minute',
            },
        };

        playerStats = {
            name: 'Caster',
        };

        const usesKey = `postCastRider_${action.name.replace(/\s+/g, '_')}`;

        getRuntimeValue.mockImplementation((_char, key) => {
            if (key === usesKey) return 1;
            return [];
        });

        buildSaveDc.mockReturnValue(15);
        resolveTarget.mockResolvedValue({ target: { name: 'Enemy' } });
        createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
        vi.clearAllMocks();
    });

    function dispatchSaveResult(promptId, success) {
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId, success },
        }));
    }

    it('returns popup with info message when uses are exhausted', async () => {
        getRuntimeValue.mockReturnValue(0);

        const result = await handle(action, playerStats, campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining.`,
            },
        });

        expect(buildSaveDc).not.toHaveBeenCalled();
        expect(resolveTarget).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('defaults to 1 use when the uses key is absent (real store returns null for missing keys)', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await handle(action, playerStats, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('returns popup with save prompt and sets up listener when uses are available', async () => {
        const result = await handle(action, playerStats, campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                targetName: 'Enemy',
                description: 'Target Enemy must make a WIS saving throw (DC 15). On a failed save, choose Charmed or Frightened for 1 minute.',
                automation: action.automation,
            },
        });

        expect(buildSaveDc).toHaveBeenCalledWith(action.automation, playerStats);
        expect(resolveTarget).toHaveBeenCalledWith(campaignName, playerStats.name);
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: 'Enemy',
            saveType: 'WIS',
            saveDc: 15,
        });
    });

    it('falls back to "Unknown" targetName when resolveTarget finds no target', async () => {
        resolveTarget.mockResolvedValue(null);

        const result = await handle(action, playerStats, campaignName);

        expect(result.payload.targetName).toBe('Unknown');
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'Unknown',
        }));
    });

    it('handles successful save: decrements uses and logs result', async () => {
        await handle(action, playerStats, campaignName);

        dispatchSaveResult('test-prompt-id', true);

        await Promise.resolve();

        expect(setRuntimeValue).toHaveBeenCalledWith(
            playerStats.name,
            'postCastRider_Control_Spell',
            0,
            campaignName,
        );

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            success: true,
            targetName: 'Enemy',
            saveType: 'WIS',
            saveDc: 15,
            rollType: 'save-spell',
        }));
    });

    it('handles failed save: shows condition choice modal and applies chosen condition', async () => {
        getRuntimeValue.mockImplementation((_char, key) => {
            if (key === 'postCastRider_Control_Spell') return 1;
            if (key === 'activeConditions' && _char === 'Enemy') return ['blinded'];
            return [];
        });

        await handle(action, playerStats, campaignName);

        const choiceShowPromise = new Promise(resolve => {
            window.addEventListener('condition-choice-show', resolve, { once: true });
        });

        dispatchSaveResult('test-prompt-id', false);

        const choiceEvent = await choiceShowPromise;
        const choiceDetail = choiceEvent.detail;
        expect(choiceDetail.targetName).toBe('Enemy');
        expect(choiceDetail.conditions).toEqual(['charmed', 'frightened']);

        window.dispatchEvent(new CustomEvent('condition-choice-selected', {
            detail: { promptId: choiceDetail.promptId, condition: 'frightened' },
        }));

        await Promise.resolve();

        expect(setRuntimeValue).toHaveBeenCalledWith(
            playerStats.name,
            'postCastRider_Control_Spell',
            0,
            campaignName,
        );

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Enemy',
            'activeConditions',
            ['blinded', 'frightened'],
            campaignName,
        );

        // CLA-033 (owner duration law, 2026-11-29 reversion): the rider's
        // authored '1_minute' duration is ≥1 minute ⇒ canonical FINITE
        // minutes×10 clock (rounds: 10 at 1 round = 6 s) + until:'combat'
        // sweep marker, never the retired `|| 10` fabrication NOR the
        // retired 2026-10 Infinity sentinel. Raw-arg pin: finite bytes.
        expect(addExpiration).toHaveBeenCalledWith({ attackerName: playerStats.name, targetName: 'Enemy', effects: [{ type: 'condition', condition: 'frightened' }], campaignName, rounds: 10, until: 'combat' });

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            success: false,
            targetName: 'Enemy',
            description: 'Enemy failed WIS save. Frightened for 10 rounds (1 minute; a new combat or a rest ends it earlier).',
            rollType: 'save-spell',
        }));
    });

    it('handles failed save with single condition by auto-applying without choice modal', async () => {
        action.automation.condition = 'Prone';

        const choiceShowSpy = vi.fn();
        window.addEventListener('condition-choice-show', choiceShowSpy);

        await handle(action, playerStats, campaignName);

        dispatchSaveResult('test-prompt-id', false);

        await Promise.resolve();

        expect(choiceShowSpy).not.toHaveBeenCalled();
        window.removeEventListener('condition-choice-show', choiceShowSpy);

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Enemy',
            'activeConditions',
            ['prone'],
            campaignName,
        );

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            success: false,
        }));
    });

    it('applies the first condition when the target has no stored activeConditions', async () => {
        action.automation.condition = 'Prone';
        getRuntimeValue.mockImplementation((_char, key) => {
            if (key === 'postCastRider_Control_Spell') return 1;
            if (key === 'activeConditions') return null; // real store: null for a missing key
            return [];
        });

        await handle(action, playerStats, campaignName);

        dispatchSaveResult('test-prompt-id', false);

        await Promise.resolve();

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Enemy',
            'activeConditions',
            ['prone'],
            campaignName,
        );
    });

    it('ignores save-result events with mismatched promptId and removes listener after handling', async () => {
        await handle(action, playerStats, campaignName);

        dispatchSaveResult('wrong-id', true);

        await Promise.resolve();

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();

        // After correct handling, listener should be removed (second dispatch is ignored)
        dispatchSaveResult('test-prompt-id', true);
        await Promise.resolve();
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);

        dispatchSaveResult('test-prompt-id', true);
        await Promise.resolve();
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    });

    it('defaults saveType to WIS when automation.saveType is missing', async () => {
        delete action.automation.saveType;

        const result = await handle(action, playerStats, campaignName);

        expect(result.payload.description).toContain('WIS');
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            saveType: 'WIS',
        }));

        dispatchSaveResult('test-prompt-id', true);

        await Promise.resolve();

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            saveType: 'WIS',
        }));
    });

    it('condition choice skipped: applies nothing, logs no result, and removes the save listener', async () => {
        await handle(action, playerStats, campaignName);

        const choiceShowPromise = new Promise(resolve => {
            window.addEventListener('condition-choice-show', resolve, { once: true });
        });

        dispatchSaveResult('test-prompt-id', false);

        const choiceEvent = await choiceShowPromise;
        const choiceDetail = choiceEvent.detail;
        expect(choiceDetail.targetName).toBe('Enemy');
        expect(choiceDetail.conditions).toEqual(['charmed', 'frightened']);

        window.dispatchEvent(new CustomEvent('condition-choice-skipped', {
            detail: { promptId: choiceDetail.promptId },
        }));

        await Promise.resolve();

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
        }));

        // A later result for the same prompt must be inert — the listener was removed
        dispatchSaveResult('test-prompt-id', true);
        await Promise.resolve();

        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('survives a rejected log write without breaking the save flow', async () => {
        addEntry.mockRejectedValue(new Error('disk write failed'));
        action.automation.condition = 'Prone';

        await handle(action, playerStats, campaignName);
        dispatchSaveResult('test-prompt-id', false);
        await Promise.resolve();

        // The condition still lands and the expiry still arms despite the log rejection
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Enemy',
            'activeConditions',
            ['prone'],
            campaignName,
        );
        expect(addExpiration).toHaveBeenCalled();
        expect(consoleErrorSpy).toHaveBeenCalledWith('[postCastRider] addEntry Error:', expect.any(Error));
    });

    // 2026-11-29 CLUSTER convert (fix#24 dragonWings no-fallbacks twin): the
    // clock verdict rides the canonical zoneDurationClock parsers (matrix owned
    // by zoneDurationClock.test.js). The refusal leg throws BEFORE prompt
    // creation or any write; the finite leg passes authored N_rounds through.
    describe('duration contract', () => {
        it('unparseable duration: throws LOUD with zero state behind', async () => {
            action.automation.duration = 'whenever the mood strikes';

            await expect(handle(action, playerStats, campaignName)).rejects.toThrow(/unparseable duration/);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                expect.stringContaining('refusing to arm a fabricated clock'),
            );
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(resolveTarget).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it('genuinely finite N_rounds duration arms a finite clock, no until marker', async () => {
            action.automation.duration = '3_rounds';
            action.automation.condition = 'Prone';

            await handle(action, playerStats, campaignName);
            dispatchSaveResult('test-prompt-id', false);
            await Promise.resolve();

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Caster',
                targetName: 'Enemy',
                effects: [{ type: 'condition', condition: 'prone' }],
                campaignName,
                rounds: 3,
                until: null,
            });
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'save_result',
                success: false,
                description: 'Enemy failed WIS save. Prone for 3 rounds.',
            }));
        });
    });
});