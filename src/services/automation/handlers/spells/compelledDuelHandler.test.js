// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, isCompelledDuelActive, endCompelledDuel, checkCompelledDuelAttackExpiry } from './compelledDuelHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 10),
    createSaveListener: vi.fn(() => ({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

// targetEffectsBucket.js and zoneDurationClock.js are deliberately NOT mocked:
// the bucket writes through the mocked useRuntimeState, so the setRuntimeValue /
// deleteRuntimeKey assertions below observe the real evict-vs-write law, and the
// backstop assertion pins the real 'Up to 1 minute' ⇒ {10 rounds, 'combat'} clock.

// ── Imported mocks ─────────────────────────────────────────────

import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

// ── Helpers ────────────────────────────────────────────────────

function makeAction(overrides = {}) {
    return {
        name: 'Compelled Duel',
        automation: { targetName: 'Goblin' },
        ...overrides,
    };
}

const PALADIN = { name: 'Paladin' };

const duelEffect = { target: 'Goblin', effect: 'compelled_duel', source: 'Paladin', duration: 'concentration' };

// ── Tests ──────────────────────────────────────────────────────

describe('compelledDuelHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Re-establish defaults after clearAllMocks (which does NOT clear
        // mockReturnValue) so a per-test override never leaks forward.
        buildSaveDc.mockReturnValue(10);
        createSaveListener.mockReturnValue({
            promptId: 'test-prompt-id',
            promise: Promise.resolve({ success: false }),
        });
        getRuntimeValue.mockReturnValue([]);
        getCombatSummary.mockReturnValue({ creatures: [] });
    });

    describe('handle — failed save applies the duel', () => {
        it('returns popup with correct structure and content', async () => {
            const result = await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.targetName).toBe('Goblin');
            expect(result.payload.description).toContain('failed the WIS save');
            expect(result.payload.description).toContain('Disadvantage on attack rolls against creatures other than Paladin');
            expect(result.payload.automation).toEqual({ targetName: 'Goblin' });
        });

        it('falls back to "Unknown" when the automation has no targetName', async () => {
            const result = await handle(makeAction({ automation: {} }), PALADIN, 'test-campaign', null);

            expect(result.payload.targetName).toBe('Unknown');
            expect(createSaveListener).toHaveBeenCalledWith(
                'test-campaign',
                expect.objectContaining({ targetName: 'Unknown' })
            );
        });

        it('logs the ability use', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'ability_use',
                characterName: 'Paladin',
                abilityName: 'Compelled Duel',
                description: expect.stringContaining('Paladin casts Compelled Duel on Goblin'),
                promptId: 'test-prompt-id',
            });
        });

        it('flows the built save DC into the last-attack record and the save prompt', async () => {
            buildSaveDc.mockReturnValue(12);

            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(storeSpellLastAttack).toHaveBeenCalledWith('test-campaign', {
                casterName: 'Paladin',
                spellName: 'Compelled Duel',
                saveType: 'WIS',
                saveDc: 12,
                attackScope: 'single',
            });
            expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                attackerName: 'Paladin',
                saveType: 'WIS',
                saveDc: 12,
                dcSuccess: 'none',
                disadvantage: false,
            });
        });

        it('flags disadvantage on the prompt when heightened', async () => {
            await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), PALADIN, 'test-campaign', null);

            expect(createSaveListener).toHaveBeenCalledWith(
                'test-campaign',
                expect.objectContaining({ disadvantage: true })
            );
        });

        it('applies the compelled_duel effect to targetEffects', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [duelEffect],
                'test-campaign'
            );
        });

        it('replaces the caster\'s existing duel row instead of duplicating it', async () => {
            const otherEffect = { target: 'Goblin', effect: 'compelled_duel', source: 'Other Paladin', duration: 'concentration' };
            getRuntimeValue.mockReturnValue([duelEffect, otherEffect]);

            await handle(makeAction(), PALADIN, 'test-campaign', null);

            // Same-caster row replaced in place (no third row pushed); the
            // other caster's duel survives untouched.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [duelEffect, otherEffect],
                'test-campaign'
            );
        });

        it('sets concentration tracking on the caster', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addConcentration).toHaveBeenCalledWith({ creatures: [] }, 'Paladin', 'Compelled Duel', 10);
        });

        it('arms the concentration backstop expiration (authored 1 min ⇒ 10 rounds, combat)', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Paladin',
                targetName: 'Goblin',
                effects: [
                    { type: 'remove_target_effect', effectKey: 'compelled_duel', source: 'Paladin' },
                ],
                campaignName: 'test-campaign',
                // G2 D1=B: real clauseDurationClock('Up to 1 minute') — concentration
                // stays the primary ender, this {10, 'combat'} clock is the backstop.
                rounds: 10,
                until: 'combat',
            });
        });

        it('posts a condition log entry for the effect', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin',
                condition: 'Compelled Duel',
                reason: 'Compelled Duel (failed save)',
                note: expect.stringContaining('Disadvantage on attack rolls against creatures other than Paladin'),
                timestamp: expect.any(Number),
            });
        });

        it('records a failed save result for rollback', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addTargetResult).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveResult: 'failure',
                roll: 0,
                total: 0,
                conditions: ['compelled_duel'],
                appliedDamage: 0,
            });
        });
    });

    describe('handle — successful save', () => {
        beforeEach(() => {
            createSaveListener.mockReturnValue({
                promptId: 'test-prompt-id',
                promise: Promise.resolve({ success: true }),
            });
        });

        it('returns a popup, records the success, and applies nothing', async () => {
            const result = await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('succeeded on the WIS save');
            expect(addTargetResult).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addConcentration).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it('logs the save result', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            // addEntry call #1 is the ability_use row (pre-save); #2 is save_result.
            expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
                type: 'save_result',
                characterName: 'Paladin',
                rollType: 'save-compelled-duel',
                targetName: 'Goblin',
                saveDc: 10,
                saveType: 'WIS',
                success: true,
                description: expect.stringContaining('succeeded on WIS save against Compelled Duel'),
            });
        });
    });

    describe('isCompelledDuelActive', () => {
        it('matches only the exact target+caster pair of an active duel', () => {
            getRuntimeValue.mockReturnValue([
                duelEffect,
                { target: 'Orc', effect: 'compelled_duel', source: 'Paladin' },
            ]);

            expect(isCompelledDuelActive('Goblin', 'Paladin', 'test-campaign')).toBe(true);
            expect(isCompelledDuelActive('Goblin', 'Other Paladin', 'test-campaign')).toBe(false);
            expect(isCompelledDuelActive('Orc', 'Other Paladin', 'test-campaign')).toBe(false);

            getRuntimeValue.mockReturnValue([]);
            expect(isCompelledDuelActive('Goblin', 'Paladin', 'test-campaign')).toBe(false);
        });
    });

    describe('endCompelledDuel', () => {
        it('removes only the matching duel row, logs the removal, and returns a popup', () => {
            getRuntimeValue.mockReturnValue([duelEffect, { target: 'Goblin', effect: 'other' }]);

            const result = endCompelledDuel('Paladin', 'Goblin', 'test-campaign', 'reason');

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Goblin', effect: 'other' }],
                'test-campaign',
                true
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'condition',
                action: 'removed',
                characterName: 'Goblin',
                condition: 'Compelled Duel',
                reason: 'Compelled Duel ended',
                note: 'reason',
                timestamp: expect.any(Number),
            });
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no longer compelled');
            expect(result.payload.description).toContain('reason');
        });

        it('returns null when no matching effect exists', () => {
            getRuntimeValue.mockReturnValue([{ target: 'Goblin', effect: 'other' }]);

            expect(endCompelledDuel('Paladin', 'Goblin', 'test-campaign', 'reason')).toBeNull();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('checkCompelledDuelAttackExpiry', () => {
        it('returns null when there is no duel to end', () => {
            getRuntimeValue.mockReturnValue([]);
            expect(checkCompelledDuelAttackExpiry('Paladin', 'Orc', 'test-campaign')).toBeNull();

            getRuntimeValue.mockReturnValue([duelEffect]);
            expect(checkCompelledDuelAttackExpiry('Paladin', 'Goblin', 'test-campaign')).toBeNull();
            expect(checkCompelledDuelAttackExpiry('Paladin', null, 'test-campaign')).toBeNull();
        });

        it('ends the duel when the caster attacks a different creature', () => {
            getRuntimeValue.mockReturnValue([duelEffect]);

            const result = checkCompelledDuelAttackExpiry('Paladin', 'Orc', 'test-campaign');

            // Bucket held only the duel row ⇒ emptied ⇒ evicted via DELETE, not written as [].
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Orc');
        });
    });
});