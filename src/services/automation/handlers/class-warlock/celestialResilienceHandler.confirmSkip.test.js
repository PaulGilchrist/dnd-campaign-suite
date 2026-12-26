// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: confirm/skip seam of celestialResilienceHandler.js only.
// grant.test.js owns grantCelestialResilience (patron gate, self temp HP, ally
// collection, grant-side row-face refusals — Class A #1125 retired the
// fabricated defaults); handle.test.js owns handle (null-map popup,
// modal routing, handle-side addEntry rejection). useCharActionsModalHandlers.buffs.test.js
// owns the caller seam with these functions mocked out.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { confirmCelestialResilience, skipCelestialResilience } from './celestialResilienceHandler.js';
import { CAMPAIGN, makeCelestialStats, makeAction } from './celestialResilienceHelpers.js';

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(() => Promise.resolve()),
}));

import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { addEntry } from '../../../ui/logService.js';
import { setTempHp } from '../buffs/tempHpService.js';

describe('celestialResilienceHandler - confirmCelestialResilience / skipCelestialResilience', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('confirmCelestialResilience', () => {
        it.each([
            [[]],
            [null],
            [undefined],
        ])('short-circuits to popup and logs when selected targets are %j', async (selectedTargets) => {
            const result = await confirmCelestialResilience(
                makeAction(),
                makeCelestialStats(),
                CAMPAIGN,
                selectedTargets,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Resilience');
            expect(result.payload.description).toBe('TestHero selected no allies.');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Celestial Resilience',
                    description: 'TestHero selected no allies for Celestial Resilience.',
                }),
            );
            // no-side-effect guard: branch ends before any evaluation or granting
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setTempHp).not.toHaveBeenCalled();
        });

        it('grants temp HP to every selected ally and returns popup with details', async () => {
            evaluateAutoExpression.mockReturnValue(3);

            const result = await confirmCelestialResilience(
                makeAction(),
                makeCelestialStats(),
                CAMPAIGN,
                ['Ally1', 'Ally2'],
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Resilience');
            expect(result.payload.description).toBe('TestHero grants 3 temporary hit points to Ally1, Ally2.');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(evaluateAutoExpression).toHaveBeenCalledTimes(1);
            expect(evaluateAutoExpression).toHaveBeenCalledWith(
                'floor(warlock level / 2) + CHA modifier',
                expect.any(Object),
            );
            expect(setTempHp).toHaveBeenNthCalledWith(1, 'Ally1', 3, CAMPAIGN);
            expect(setTempHp).toHaveBeenNthCalledWith(2, 'Ally2', 3, CAMPAIGN);
            // #7 (owner ruling 2026-12-20 W-LOGFAMILY): PER-TARGET temp_hp rows
            // — the temp_hp class stamps ONE recipient per row (the summary-row
            // shape can't carry the family's stamps); the popup keeps the
            // summary prose (pinned above).
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN,
                expect.objectContaining({
                    type: 'temp_hp',
                    targetName: 'Ally1',
                    amount: 3,
                    sourceName: 'Celestial Resilience',
                    description: 'TestHero grants 3 temporary hit points to Ally1.',
                }),
            );
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN,
                expect.objectContaining({
                    type: 'temp_hp',
                    targetName: 'Ally2',
                    amount: 3,
                    sourceName: 'Celestial Resilience',
                    description: 'TestHero grants 3 temporary hit points to Ally2.',
                }),
            );
        });

        // Class A #1125 (S53 — the confirm-leg twin of the grant-side ally
        // guard): the retired `|| 'floor(warlock level / 2) + CHA modifier'`
        // tail is DELETED — the sole disk producer (2024/classes.json Celestial
        // Patron — Celestial Resilience) authors allyTempHpExpression, so a
        // missing feature row / missing expression is corrupt-only (the
        // feature-not-found face leaves `auto` undefined). The confirm refuses
        // LOUDLY with zero setTempHp writes — the fabricated-default pin below
        // is FLIPPED (never delete-to-pass).
        it.each([
            [null, 'null automation'],
            [undefined, 'missing automation'],
        ])('refuses the confirm when automation is %s (%s) — zero grants, loud console.error', async (automationValue) => {
            evaluateAutoExpression.mockReturnValue(4);
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const stats = makeCelestialStats({
                specialActions: [
                    {
                        name: 'Celestial Resilience',
                        automation: automationValue,
                    },
                ],
            });

            const result = await confirmCelestialResilience(
                makeAction(),
                stats,
                CAMPAIGN,
                ['Ally1'],
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Celestial Resilience could not grant temporary hit points — its automation block carries no ally temp HP expression. Nothing was granted.');
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setTempHp).not.toHaveBeenCalled();
            expect(errSpy).toHaveBeenCalledWith(
                '[celestialResilienceHandler] Refusing the ally grant confirmation — automation block carries no allyTempHpExpression; corrupt row, zero writes (never fabricate):',
                automationValue,
            );
            errSpy.mockRestore();
        });

        it('grants before logging: survives addEntry rejection without throwing', async () => {
            evaluateAutoExpression.mockReturnValue(3);
            addEntry.mockRejectedValueOnce(new Error('log error'));
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmCelestialResilience(
                makeAction(),
                makeCelestialStats(),
                CAMPAIGN,
                ['Ally1', 'Ally2'],
            );

            expect(result.type).toBe('popup');
            // setTempHp happens before addEntry, so grants land even if logging fails
            expect(setTempHp).toHaveBeenCalledTimes(2);
            // the rejected log did not abort the loop — both targets were attempted
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(errorSpy).toHaveBeenCalledWith(
                '[celestialResilience] Error:',
                expect.any(Error),
            );
            errorSpy.mockRestore();
        });
    });

    describe('skipCelestialResilience', () => {
        it('returns popup and logs the skip without evaluating or granting', async () => {
            const result = await skipCelestialResilience(
                makeAction(),
                makeCelestialStats(),
                CAMPAIGN,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Resilience');
            expect(result.payload.description).toBe('TestHero skipped granting temporary hit points to allies.');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Celestial Resilience',
                    description: 'TestHero skipped granting temporary hit points to allies via Celestial Resilience.',
                }),
            );
            // no-side-effect guard: skip never evaluates or grants
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setTempHp).not.toHaveBeenCalled();
        });

        it('handles addEntry rejection without throwing', async () => {
            addEntry.mockRejectedValueOnce(new Error('log error'));
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await skipCelestialResilience(
                makeAction(),
                makeCelestialStats(),
                CAMPAIGN,
            );

            expect(result.type).toBe('popup');
            expect(errorSpy).toHaveBeenCalledWith(
                '[celestialResilience] Error:',
                expect.any(Error),
            );
            errorSpy.mockRestore();
        });
    });
});
