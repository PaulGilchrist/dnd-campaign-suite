// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 12:20:18
// Canonical internals home for Fiendish Resilience (2024 Warlock Fiend Patron):
// handle() modal payload (fresh vs existing-type log copy), the corrupt-row
// damageTypes refusal (Class A #1168 / S68 — chooser-menu fabrication family:
// missing AND empty-array shapes refuse loud with zero writes, guard precedes
// the latch/choice reads), the once-per-rest refusal latch, applyTypeChoice
// store + used-latch writes, invalid-chosenType rejection, and the
// "set to"/"changed to" log copy.
// Owned elsewhere: CLA-140 short/long-rest clearing of _fiendishResilienceUsed is
// pinned in restRules-constants.cla140-fiendish-resilience.test.js; passive
// resistance collection in automationPassives.test.js; consumer modal routing in
// useCharActionsAutomation.test.js; sorcerer Elemental Affinity delegation to this
// handler is pinned (delegation only) in elementalAffinityHandler.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyTypeChoice } from './fiendishResilienceHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../common/choiceStorage.js', () => ({
    getChosenRuntimeValue: vi.fn(),
    setChosenRuntimeValue: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Re-import mocks after mocking ──────────────────────────────

import { getChosenRuntimeValue, setChosenRuntimeValue } from '../../common/choiceStorage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';

const DEFAULT_DAMAGE_TYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];

function makeFeature(overrides = {}) {
    return {
        name: 'Fiendish Resilience',
        automation: {
            damageTypes: DEFAULT_DAMAGE_TYPES,
        },
        ...overrides,
    };
}

function makeStats(overrides = {}) {
    return { name: 'TestCharacter', ...overrides };
}

// ── Tests ──────────────────────────────────────────────────────

describe('fiendishResilienceHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it.each([
            { chosenType: null, label: 'no stored type' },
            { chosenType: '', label: 'empty-string stored type' },
        ])('returns the chooser modal with no existingType and logs nothing (%s)', async ({ chosenType }) => {
            getChosenRuntimeValue.mockReturnValue(chosenType);
            getRuntimeValue.mockReturnValue(null);
            const stats = makeStats();

            const result = await handle(makeFeature(), stats, CAMPAIGN, 'some-map-name');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('fiendishResilience');
            expect(result.payload.damageTypes).toEqual(DEFAULT_DAMAGE_TYPES);
            expect(result.payload.existingType).toBeUndefined();
            expect(result.payload.action.name).toBe('Fiendish Resilience');
            expect(result.payload.playerStats).toBe(stats);
            expect(result.payload.campaignName).toBe(CAMPAIGN);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('returns the modal with existingType and logs ability_use when a type has already been chosen', async () => {
            getChosenRuntimeValue.mockReturnValue('Fire');
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeFeature(), makeStats(), CAMPAIGN);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('fiendishResilience');
            expect(result.payload.existingType).toBe('Fire');
            expect(result.payload.damageTypes).toEqual(DEFAULT_DAMAGE_TYPES);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestCharacter',
                abilityName: 'Fiendish Resilience',
                description: 'Fiendish Resilience — damage type is Fire',
            }));
        });

        it('refuses with a short-or-long-rest refusal popup and logs the refusal when the used latch stands', async () => {
            getChosenRuntimeValue.mockReturnValue('Fire');
            getRuntimeValue.mockReturnValue(true);

            const result = await handle(makeFeature(), makeStats(), CAMPAIGN);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fiendish Resilience');
            expect(result.payload.description).toContain('short or long rest');
            expect(result.payload.description).not.toContain('Finish a long rest');
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'fiendish_resilience_refused',
                characterName: 'TestCharacter',
            }));
            // Refusal must not touch the choice or latch stores.
            expect(setChosenRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        // Class A #1168 (S68 — FLIPPED from the fabrication-blessing pin: the old
        // arm asserted `handle()` fell back to the 12-type DAMAGE_TYPES menu for a
        // row without automation.damageTypes; the disk rows author the list in
        // BOTH editions, so that face was corrupt-only and the chooser refuses
        // loud instead — zero writes, and the guard precedes the latch/choice
        // reads) + W13-A class-C alignment (owner ruling 2026-12-29): corrupt-only
        // → a DEVELOPER data-hole, so the refusal is console-only — NO
        // campaign-log row (the 'damage_types_missing' token retired with the
        // row; refusalLog.js:7-8). The empty-array case is the validator branch
        // the retired `||` never caught ([] is truthy). The once-per-rest latch
        // refusal above is a RULE-BLOCKED face and KEEPS its row.)
        it.each([
            { label: 'missing damageTypes, no stored type', automation: {}, chosenType: null },
            { label: 'missing damageTypes, stored type present (guard order)', automation: {}, chosenType: 'Fire' },
            { label: 'empty damageTypes array', automation: { damageTypes: [] }, chosenType: 'Fire' },
        ])('refuses a corrupt row (%s) with the W13-A console-only popup, loud console.error and zero writes', async ({ automation, chosenType }) => {
            getChosenRuntimeValue.mockReturnValue(chosenType);
            getRuntimeValue.mockReturnValue(null);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeFeature({ automation }), makeStats(), CAMPAIGN);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fiendish Resilience');
            expect(result.payload.description).toContain('refused');
            expect(result.payload.description).toContain('damageTypes');
            expect(result.payload.description).toContain('Nothing spent.');
            // W13-A (refusalLog.js:7-8; owner ruling 2026-12-29): a corrupt row
            // damageTypes is a developer data-hole — console-only, NO
            // campaign-log row. Strongest form: zero rows on this face.
            expect(addEntry).not.toHaveBeenCalled();
            // Zero store writes; the 'Fire' cases also prove the guard precedes the
            // chosenType/latch reads (no ability_use log, no modal).
            expect(setChosenRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('[fiendishResilienceHandler]'),
                expect.objectContaining({ name: 'Fiendish Resilience' }),
            );
            errorSpy.mockRestore();
        });
    });

    describe('applyTypeChoice', () => {
        it('stores chosen type, sets the used latch, returns popup and logs "set to"', async () => {
            getChosenRuntimeValue.mockReturnValue(null);

            const result = await applyTypeChoice(
                makeFeature({ automation: { type: 'fiendish_resilience', damageTypes: ['Fire', 'Cold'] } }),
                makeStats(),
                CAMPAIGN,
                'Fire',
            );

            expect(setChosenRuntimeValue).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'TestCharacter' }),
                'Fiendish Resilience',
                'Fire',
                'chosenType',
                CAMPAIGN,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestCharacter',
                '_fiendishResilienceUsed',
                true,
                CAMPAIGN,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fiendish Resilience');
            expect(result.payload.automationType).toBe('fiendish_resilience');
            expect(result.payload.description).toContain('Fire');
            expect(result.payload.description).toContain('resistance');
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestCharacter',
                abilityName: 'Fiendish Resilience',
                description: 'Fiendish Resilience — damage type set to Fire',
            }));
        });

        it.each([
            { existing: 'Fire', chosen: 'Cold', word: 'changed to' },
            { existing: 'Fire', chosen: 'Fire', word: 'set to' },
        ])('logs the %s copy when the stored type is %s and the chosen type is %s', async ({ existing, chosen, word }) => {
            getChosenRuntimeValue.mockReturnValue(existing);

            await applyTypeChoice(
                makeFeature({ automation: { damageTypes: ['Fire', 'Cold'] } }),
                makeStats(),
                CAMPAIGN,
                chosen,
            );

            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                description: `Fiendish Resilience — damage type ${word} ${chosen}`,
            }));
        });

        it.each([
            { invalid: 'Force', label: 'type not in the list' },
            { invalid: '', label: 'empty string' },
        ])('rejects invalid chosenType (%s) with null and no store, latch, or log writes', async ({ invalid }) => {
            getChosenRuntimeValue.mockReturnValue(null);

            const result = await applyTypeChoice(
                makeFeature({ automation: { damageTypes: ['Fire', 'Cold'] } }),
                makeStats(),
                CAMPAIGN,
                invalid,
            );

            expect(result).toBeNull();
            expect(setChosenRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        // Class A #1168 (S68 — FLIPPED from the fabrication-blessing pin: the old
        // arm asserted `applyTypeChoice` accepted 'Fire' against the fabricated
        // 12-type fallback for a row without automation.damageTypes; the apply
        // lane now refuses a corrupt row loud with the #1153 zero-writes popup
        // shape — NO spend claim, no logFeatureRefusal — and writes nothing).
        it('refuses a corrupt row on the apply lane with a zero-writes popup (no spend claim) and loud console.error', async () => {
            getChosenRuntimeValue.mockReturnValue(null);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await applyTypeChoice(
                makeFeature({ automation: {} }),
                makeStats(),
                CAMPAIGN,
                'Fire',
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fiendish Resilience');
            expect(result.payload.description).toContain('refused');
            expect(result.payload.description).toContain('zero writes');
            expect(result.payload.description).not.toContain('Nothing spent.');
            expect(setChosenRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('[fiendishResilienceHandler]'),
                expect.objectContaining({ name: 'Fiendish Resilience' }),
            );
            errorSpy.mockRestore();
        });
    });
});