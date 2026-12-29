// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23
// Handler-lane owner for compelledDuelHandler: the cast (handle), the duel removal
// primitive (endCompelledDuel), and the attack-break guard (checkCompelledDuelAttackExpiry).
// Caller seams are owned elsewhere and NOT duplicated here:
//  - cast producer envelope / no-target refusal: compelledDuelService.test.js
//  - executeSpellCast expiry hook (exact arg tuple, formula gate): compelledDuelExpiry.test.js
//  - applyDamageToTarget damage-expiry guard: applyDamage.compelledDuel.test.js
// writeTargetEffectsBucket and clauseDurationClock are deliberately NOT mocked: the
// bucket writes through the mocked useRuntimeState, so the setRuntimeValue /
// deleteRuntimeKey assertions observe the real evict-vs-write law, and the backstop
// assertion pins the real 'Up to 1 minute' ⇒ {10 rounds, 'combat'} clock.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, endCompelledDuel, checkCompelledDuelAttackExpiry } from './compelledDuelHandler.js';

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
// Same target + effect, DIFFERENT source: the dueling tuple is (target, effect,
// source), so this row must survive both handle's replace-in-place and
// endCompelledDuel's removal untouched.
const otherCasterDuel = { target: 'Goblin', effect: 'compelled_duel', source: 'Other Paladin', duration: 'concentration' };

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
        it('returns the automation_info popup describing the failed save', async () => {
            const result = await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.targetName).toBe('Goblin');
            expect(result.payload.description).toContain('failed the WIS save');
            expect(result.payload.description).toContain('Disadvantage on attack rolls against creatures other than Paladin');
            expect(result.payload.automation).toEqual({ targetName: 'Goblin' });
            // Default (unheightened) cast opens the prompt WITHOUT disadvantage.
            expect(createSaveListener).toHaveBeenCalledWith(
                'test-campaign',
                expect.objectContaining({ disadvantage: false })
            );
        });

        it('falls back to "Unknown" when the automation has no targetName', async () => {
            const result = await handle(makeAction({ automation: {} }), PALADIN, 'test-campaign', null);

            expect(result.payload.targetName).toBe('Unknown');
            expect(createSaveListener).toHaveBeenCalledWith(
                'test-campaign',
                expect.objectContaining({ targetName: 'Unknown' })
            );
        });

        it('flows the built DC and the heightened flag into the last-attack record and the save prompt', async () => {
            buildSaveDc.mockReturnValue(12);

            await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), PALADIN, 'test-campaign', null);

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
                disadvantage: true,
            });
        });

        it.each([
            ['pushes the row when the bucket holds no duel', [], [duelEffect]],
            ['replaces the same-caster row in place, other caster\'s duel survives', [duelEffect, otherCasterDuel], [duelEffect, otherCasterDuel]],
        ])('writes the duel te row: %s', async (_label, seed, expected) => {
            getRuntimeValue.mockReturnValue(seed);

            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expected, 'test-campaign');
        });

        it('sets concentration on the caster and arms the {10 rounds, combat} backstop clock', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addConcentration).toHaveBeenCalledWith({ creatures: [] }, 'Paladin', 'Compelled Duel', 10);
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Paladin',
                targetName: 'Goblin',
                effects: [
                    { type: 'remove_target_effect', effectKey: 'compelled_duel', source: 'Paladin' },
                ],
                campaignName: 'test-campaign',
                // Real clauseDurationClock('Up to 1 minute') — concentration stays
                // the primary ender, this {10, 'combat'} clock is the backstop.
                rounds: 10,
                until: 'combat',
            });
        });

        it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
            // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
            // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
            // pre-load). The guard skips the stamp; the duel effect + backstop-clock legs
            // still complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
            for (const summary of [null, undefined]) {
                getCombatSummary.mockReturnValue(summary);
                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await handle(makeAction(), PALADIN, 'test-campaign', null);

                    expect(result.type, String(summary)).toBe('popup');
                    expect(addExpiration, String(summary)).toHaveBeenCalled();
                    expect(errorSpy, String(summary)).toHaveBeenCalledWith(
                        '[compelledDuel] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
                        'Paladin'
                    );
                    expect(addConcentration, String(summary)).not.toHaveBeenCalled();
                } finally {
                    errorSpy.mockRestore();
                }
            }
        });

        it('logs the ability use and the condition entry, and records the failed save for rollback', async () => {
            await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'ability_use',
                characterName: 'Paladin',
                abilityName: 'Compelled Duel',
                description: expect.stringContaining('Paladin casts Compelled Duel on Goblin'),
                promptId: 'test-prompt-id',
            });
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin',
                condition: 'Compelled Duel',
                reason: 'Compelled Duel (failed save)',
                note: expect.stringContaining('Disadvantage on attack rolls against creatures other than Paladin'),
                timestamp: expect.any(Number),
            });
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

        it('returns a popup, logs the save result, records the success, and applies nothing', async () => {
            const result = await handle(makeAction(), PALADIN, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('succeeded on the WIS save');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'save_result',
                characterName: 'Paladin',
                rollType: 'save-compelled-duel',
                targetName: 'Goblin',
                saveDc: 10,
                saveType: 'WIS',
                success: true,
                description: expect.stringContaining('succeeded on WIS save against Compelled Duel'),
            });
            expect(addTargetResult).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            });
            // Zero-touch on the duel lane: no bucket write, no eviction, no
            // concentration, no backstop clock.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(deleteRuntimeKey).not.toHaveBeenCalled();
            expect(addConcentration).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });
    });

    describe('endCompelledDuel', () => {
        it('removes only the matching duel tuple, logs the removal, and returns a popup', () => {
            getRuntimeValue.mockReturnValue([duelEffect, { target: 'Goblin', effect: 'other' }, otherCasterDuel]);

            const result = endCompelledDuel('Paladin', 'Goblin', 'test-campaign', 'reason');

            // Tuple-filtered removal: the non-duel row AND the other caster's
            // same-target duel both survive verbatim; skipSync=true forwarded.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Goblin', effect: 'other' }, otherCasterDuel],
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

            // Bucket held only the duel row ⇒ emptied ⇒ evicted via DELETE, not
            // written as [] (drain-to-evict law, real targetEffectsBucket).
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Orc');
        });
    });
});