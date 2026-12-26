// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './friendsHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn((auto) => auto?.saveDc ?? 10),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) is mocked wholesale here: this file owns the
// handler's CONSULTATION of the gate (immune → auto-success), not the oracle's
// faces (charmImmunity.test.js owns those). importActual-spread keeps every other
// export real (the #990 / DURABLE-INFRA discipline — a plain factory missing a
// named export THROWS); the false default keeps every pre-existing pin
// byte-identical (the gate stays dark unless a test resolves it true).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

const campaignName = 'test-campaign';
const activeKey = '_activeFriends_Bard1';
const defaultPlayerStats = {
    name: 'Bard1',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
};

// Production builds automation via friendsService with type 'friends'.
function makeAction(automation = {}) {
    return { name: 'Friends', automation: { type: 'friends', ...automation } };
}

function resolveSave({ success = true, roll, total } = {}) {
    createSaveListener.mockReturnValue({
        promptId: 'friends-prompt-1',
        promise: Promise.resolve({ success, roll, total }),
    });
}

describe('friendsHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('save succeeds', () => {
        it('returns the no-effect popup, logs ability_use + save_result, and clears active Friends tracking', async () => {
            resolveSave({ success: true });

            const result = await handle(makeAction(), defaultPlayerStats, campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Friends',
                    description: 'Unknown succeeded on the Wisdom save. Friends has no effect.',
                },
            });
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(
                1,
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'Bard1',
                    abilityName: 'Friends',
                    description: 'Bard1 casts Friends on Unknown. Unknown must make a WIS save (DC 10) or be Charmed.',
                    promptId: expect.any(String),
                }),
            );
            expect(addEntry).toHaveBeenNthCalledWith(
                2,
                campaignName,
                expect.objectContaining({
                    type: 'save_result',
                    rollType: 'save-friends',
                    targetName: 'Unknown',
                    saveDc: 10,
                    saveType: 'WIS',
                    success: true,
                }),
            );
            // Spell had no effect — the active-Friends tracking key is cleared.
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', activeKey, null, campaignName);
        });

        it('records the rollback ledger: storeSpellLastAttack shape + zero-filled success target result', async () => {
            resolveSave({ success: true });

            await handle(makeAction({ targetName: 'Goblin' }), defaultPlayerStats, campaignName, null);

            expect(storeSpellLastAttack).toHaveBeenCalledTimes(1);
            expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
                casterName: 'Bard1',
                spellName: 'Friends',
                saveType: 'WIS',
                saveDc: 10,
                attackScope: 'single',
            });
            expect(addTargetResult).toHaveBeenCalledTimes(1);
            expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            });
        });
    });

    describe('save fails', () => {
        it('non-immune target is consulted (Ruling 5.7) then Charmed: dedup + preserve other conditions, tracking set, ledger carries the roll', async () => {
            resolveSave({ success: false, roll: 3, total: 6 });
            getRuntimeValue.mockReturnValue(['charmed', 'frightened']);

            await handle(makeAction({ targetName: 'Goblin' }), defaultPlayerStats, campaignName, null, [{ name: 'Goblin' }]);

            // Ruling 5.7 falsifier folded in: the oracle is consulted with the
            // resolved target + transported roster + the imposed condition, and
            // resolving FALSE must take the normal save (never auto-success).
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'charmed');
            const conditionWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === 'activeConditions');
            expect(conditionWrites).toEqual([['Goblin', 'activeConditions', ['frightened', 'charmed'], campaignName]]);
            const activeWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === activeKey);
            expect(activeWrites).toEqual([['campaign', activeKey, 'Goblin', campaignName]]);
            expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
                targetName: 'Goblin',
                saveResult: 'failure',
                roll: 3,
                total: 6,
                conditions: ['charmed'],
                appliedDamage: 0,
            });
        });

        it('bare failure (no roll data, no existing conditions): charmed-only write, zero-filled ledger, exact expiration + condition log', async () => {
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue(undefined);

            await handle(makeAction({ targetName: 'Goblin' }), defaultPlayerStats, campaignName, null);

            // Missing conditions default to empty — charmed is the ONLY condition.
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
            // No roll occurred → ledger zero-fills roll/total.
            expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
                targetName: 'Goblin',
                saveResult: 'failure',
                roll: 0,
                total: 0,
                conditions: ['charmed'],
                appliedDamage: 0,
            });
            // 2-round minimum backstop expiration (concentration handles the rest).
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Bard1',
                targetName: 'Goblin',
                effects: [{ type: 'condition', condition: 'charmed' }],
                campaignName,
                rounds: 2,
            });
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin',
                condition: 'Charmed',
                reason: 'Friends cantrip',
                note: 'Goblin is Charmed by Bard1 (Concentration, up to 1 minute). The spell ends if concentration is lost, on initiative roll, short rest, or long rest.',
            }));
        });

        it('returns the exact failure popup with full description and echoed automation', async () => {
            const auto = { type: 'friends', targetName: 'Goblin', saveDc: 13 };
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue([]);

            const result = await handle(makeAction({ targetName: 'Goblin', saveDc: 13 }), defaultPlayerStats, campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Friends',
                    targetName: 'Goblin',
                    description: 'Goblin failed the WIS save and is Charmed (Concentration, up to 1 min). The spell ends if concentration is lost, on initiative roll, short rest, or long rest. When the spell ends, Goblin will know it was Charmed by you.',
                    automation: auto,
                },
            });
        });

        it('survives rejected log entries — Charmed still applied, popup intact', async () => {
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue([]);
            addEntry.mockRejectedValueOnce(new Error('ability_use log error'));
            addEntry.mockRejectedValueOnce(new Error('condition log error'));

            const result = await handle(makeAction({ targetName: 'Goblin' }), defaultPlayerStats, campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Charmed');
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
        });
    });

    describe('save listener wiring', () => {
        it('delegates the DC to buildSaveDc; exact prompt options + rollback store carry it', async () => {
            resolveSave({ success: true });

            await handle(makeAction({ targetName: 'Goblin', saveDc: 13 }), defaultPlayerStats, campaignName, null);

            // The DC authority is buildSaveDc — never a hardcoded value.
            expect(buildSaveDc).toHaveBeenCalledWith(
                { type: 'friends', targetName: 'Goblin', saveDc: 13 },
                defaultPlayerStats,
            );
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
                targetName: 'Goblin',
                attackerName: 'Bard1',
                saveType: 'WIS',
                saveDc: 13,
                dcSuccess: 'none',
                disadvantage: false,
                condition: 'charmed',
            });
            expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveDc: 13 }));
        });

        it('Heightened Spell (metamagicHeighten) arms disadvantage on the target save', async () => {
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue([]);

            await handle(
                { name: 'Friends', automation: { type: 'friends', targetName: 'Goblin' }, metaCtx: { metamagicHeighten: true } },
                defaultPlayerStats,
                campaignName,
                null,
            );

            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                disadvantage: true,
            }));
        });
    });

    describe('target and automation defaults', () => {
        it('routes every failure-path write to the automation targetName', async () => {
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue([]);

            const result = await handle(makeAction({ targetName: 'CustomTarget' }), defaultPlayerStats, campaignName, null);

            expect(result.payload.targetName).toBe('CustomTarget');
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', activeKey, 'CustomTarget', campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('CustomTarget', 'activeConditions', ['charmed'], campaignName);
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'CustomTarget' }));
            expect(addEntry).toHaveBeenNthCalledWith(
                1,
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'Bard1',
                    description: 'Bard1 casts Friends on CustomTarget. CustomTarget must make a WIS save (DC 10) or be Charmed.',
                }),
            );
            expect(addEntry).toHaveBeenNthCalledWith(
                2,
                campaignName,
                expect.objectContaining({
                    type: 'condition',
                    characterName: 'CustomTarget',
                }),
            );
        });

        it('missing automation defaults to {}, DC 10, Unknown target — still applies Charmed', async () => {
            resolveSave({ success: false });
            getRuntimeValue.mockReturnValue([]);

            const result = await handle({ name: 'Friends' }, defaultPlayerStats, campaignName, null);

            expect(buildSaveDc).toHaveBeenCalledWith({}, defaultPlayerStats);
            expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveDc: 10 }));
            expect(result.type).toBe('popup');
            expect(result.payload.targetName).toBe('Unknown');
            expect(setRuntimeValue).toHaveBeenCalledWith('Unknown', 'activeConditions', ['charmed'], campaignName);
        });
    });

    // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
    // immunity rule (2024 PHB p.28). Friends has NO per-spell immunity clause in
    // either edition, so the 2024 gate STANDS ALONE. The oracle is the single
    // source (charmImmunity.js); this pin owns the handler's CONSULTATION of it.
    // The false-face (non-immune → normal save) is pinned in the 'save fails'
    // group above, which asserts the oracle consultation on the normal lane.
    describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
        it('a Charmed-immune target AUTOMATICALLY SUCCEEDS — no prompt, null-roll ledger, immune popup, ZERO writes', async () => {
            isConditionImmune2024.mockResolvedValueOnce(true);

            const result = await handle(makeAction({ targetName: 'Goblin' }), defaultPlayerStats, campaignName, null, [{ name: 'Goblin' }]);

            // The oracle is consulted with the resolved target + the transported
            // roster + the condition THIS effect imposes ('charmed').
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'charmed');
            // No save prompt is armed for an immune target.
            expect(createSaveListener).not.toHaveBeenCalled();
            // Auto-success ledger (roll/total null — no roll occurred).
            expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: null,
                total: null,
                conditions: [],
                appliedDamage: 0,
            });
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'save_result',
                rollType: 'save-friends',
                targetName: 'Goblin',
                success: true,
                description: 'Goblin automatically succeeds on the save against Friends (immune to the Charmed condition).',
            }));
            // ZERO condition writes AND the active-Friends tracking key is never
            // set (the gate returns before the tracking key + the save).
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            // Honest immune popup naming the GENERAL-RULE basis + the condition.
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Friends',
                    description: 'Goblin is immune to the Charmed condition — Friends has no effect.',
                },
            });
        });
    });
});