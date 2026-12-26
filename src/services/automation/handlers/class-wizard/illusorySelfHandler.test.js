// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Unit tests for illusorySelfHandler (Wizard Illusory Self reaction: an illusory duplicate
// makes a hit attack automatically miss and rolls back its damage). Deterministic: runtime
// store, damage-rollback utility, and log IO are mocked (each has its own suite — the shared
// refusal-row framing is pinned in common/refusalLog.test.js, so refusal assertions here pin
// only the handler's wiring: reason token, slug, count, zero writes). Tests pin the guard
// popups, use/spell-slot bookkeeping writes, refusal rows, and popup copy. No timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './illusorySelfHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findAttackRollAgainstTarget: vi.fn(),
    rollbackDamage: vi.fn(),
}));

const campaignName = 'test-campaign';
const playerName = 'TestWizard';

function makeAction(overrides = {}) {
    return {
        name: 'Illusory Self',
        automation: {
            type: 'illusory_self',
            trigger: 'attack_hit',
            casting_time: '1 reaction',
            uses: 1,
            recharge: 'short_or_long_rest',
            spellSlotRestore: { minLevel: 2 },
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 10,
        spellAbilities: {
            spell_slots_level_2: 4,
            spell_slots_level_3: 3,
            spell_slots_level_4: 2,
        },
        ...overrides,
    };
}

function makeAttackEvent(overrides = {}) {
    return {
        d20: 15,
        bonus: 5,
        targetName: playerName,
        targetAc: 13,
        hit: true,
        timestamp: Date.now() - 1000,
        ...overrides,
    };
}

// Runtime store reports only the use counter; spell-slot reads come back null
// (exercises the playerStats-spellAbilities maxima fallback in the handler).
function mockCurrentUses(current) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'illusorySelfUses') return current;
        return null;
    });
}

// Runtime store reports the use counter plus concrete slot values (unlisted
// slot keys read back 0, i.e. spent — runtime values outrank playerStats maxima).
function mockCurrentUsesAndSlots(current, slotOverrides = {}) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'illusorySelfUses') return current;
        if (key in slotOverrides) return slotOverrides[key];
        if (key.startsWith('spell_slots_level_')) return 0;
        return null;
    });
}

describe('illusorySelfHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
            attackEvent: null,
            attackerName: null,
        });
        damageRollback.rollbackDamage.mockResolvedValue(0);
        runtimeState.getRuntimeValue.mockReturnValue(null);
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    });

    describe('guard clauses', () => {
        it('logs the fleet refusal row and returns info popup when no recent attack roll exists', async () => {
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Illusory Self',
                    description: 'No recent attack roll against you found. Illusory Self can only be used as a Reaction shortly after an attack roll.',
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (Q14 2026-12-19): the popup-only exit logs exactly one fleet
            // refusal row with this handler's reason token, zero game-state writes.
            // (Row framing — type/description/timestamp — is pinned in
            // common/refusalLog.test.js.)
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'illusory_self_refused',
                reason: 'no_recent_attack',
                characterName: playerName,
                abilityName: 'Illusory Self',
            }));
        });

        it('logs the fleet refusal row and returns info popup when the attack already missed', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent({ hit: false }),
                attackerName: 'Goblin',
            });
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Illusory Self',
                    description: 'The attack already missed — Illusory Self has no effect.',
                    automation: action.automation,
                },
            });
            expect(damageRollback.rollbackDamage).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (Q14 2026-12-19): the miss exit logs the fleet refusal row too.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'illusory_self_refused',
                reason: 'attack_missed',
                characterName: playerName,
                abilityName: 'Illusory Self',
            }));
        });
    });

    describe('use tracking', () => {
        it('auto-misses the attack, consumes a use, rolls back damage, and logs the ability use', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses(0);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

            expect(damageRollback.rollbackDamage).toHaveBeenCalledWith(
                'Goblin',
                playerName,
                campaignName,
                'Illusory Self',
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Illusory Self',
                    description: 'Attacker: <b>Goblin</b><br/><br/>You use your Reaction to interpose an illusory duplicate between yourself and the attacker.<br/><br/><b>Result:</b> The attack automatically misses.<br/><br/><em>The illusion dissipates. Uses remaining: 0 / 1 (Short or Long Rest).</em>',
                    automation: action.automation,
                },
                resolved: true, // ledger #21 Design I — use spent + damage rolled back (committed use); resolution-leg pin
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'illusorySelfUses',
                1,
                campaignName,
            );
            expect(addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: 'Illusory Self',
                    targetName: 'Goblin',
                    description: "TestWizard used Illusory Self — Goblin's attack misses due to illusory duplicate.",
                }),
            );
        });

        // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric use counter
        // coerces to NaN through Number(), and `NaN >= maxUses` is FALSE —
        // pre-fix a corrupt counter SKIPPED the exhaustion gate and the
        // increment wrote NaN+1 into illusorySelfUses. The guard checks
        // FINITENESS (not typeof), so every corrupt face ('abc', {}, NaN,
        // Infinity) lands on this one branch — one face pins it: loud
        // console.error, ZERO writes, no refusal row (developer-only data-hole
        // guards stay console-only per refusalLog.js).
        it('refuses loudly with zero writes when the stored use counter is non-finite — NaN would skip `>= maxUses` into the increment', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses('abc');
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();

                const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Illusory Self',
                        description: 'Illusory Self has no uses remaining. Recharges on a Short or Long Rest.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[illusorySelf] Refusing activation — stored use counter is not a finite number:',
                    playerName,
                );
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(damageRollback.rollbackDamage).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string use counter still increments', async () => {
            // The guard checks FINITENESS, not typeof — '0' coerces finite and spends.
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses('0');

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'illusorySelfUses', 1, campaignName);
            expect(result.payload.description).toContain('Uses remaining: 0 / 1');
        });

        // No-fallback law (charter Class A — fixpass#1118 S49 face [a]): the
        // retired `auto.uses || 1` fabrication-blessing pin is FLIPPED — a row
        // whose uses face is not a positive finite number refuses LOUDLY at
        // handle() entry (console.error + uses_invalid refusal row + popup),
        // BEFORE the combat read, with ZERO writes. Every corrupt face
        // (absent/null/0/negative/'abc') lands on the one resolveRowUses null
        // branch; `null` — the honest face the builder passes for a corrupt row
        // (#1111 resolveUsesFace; the tail formerly laundered it back into a
        // fabricated single use) — pins it. The healthy control is the
        // makeAction default (uses: 1, the sole disk shape) exercised by every
        // happy-path test above/below.
        it('refuses loudly with zero writes when the automation row uses is null — the retired `|| 1` fabrication is gone', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses(1);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction({ automation: { type: 'illusory_self', trigger: 'attack_hit', uses: null } });

                const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Illusory Self',
                        description: "Illusory Self refused: the automation row's use count could not be resolved. Nothing spent.",
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[illusorySelf] Refusing — automation row carries no usable uses count (never fabricate):',
                    action.automation,
                );
                // Validate-first: the guard fires BEFORE the combat read.
                expect(damageRollback.findAttackRollAgainstTarget).not.toHaveBeenCalled();
                // Zero writes: no use counter, no slot spend, no rollback.
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(damageRollback.rollbackDamage).not.toHaveBeenCalled();
                // Exactly one refusal row (the fleet <slug>_refused shape; the
                // row framing itself is pinned in common/refusalLog.test.js).
                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    automationType: 'illusory_self_refused',
                    reason: 'uses_invalid',
                }));
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('shows correct remaining uses with maxUses greater than 1', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses(1);

            const result = await handle(
                makeAction({ automation: { type: 'illusory_self', trigger: 'attack_hit', uses: 3, recharge: 'short_or_long_rest' } }),
                makePlayerStats(),
                campaignName,
                'test-map',
            );

            expect(result.payload.description).toContain(
                '<em>The illusion dissipates. Uses remaining: 1 / 3 (Short or Long Rest).</em>',
            );
        });
    });

    describe('spell slot restore', () => {
        it('spends the lowest available spell slot (level 2+) to restore a use', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUsesAndSlots(1, { spell_slots_level_2: 4 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            // Write order matters: the slot spend and use reset must land before
            // the re-consume write, or the final stored use count is wrong.
            expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
                1,
                playerName,
                'spell_slots_level_2',
                3,
                campaignName,
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
                2,
                playerName,
                'illusorySelfUses',
                0,
                campaignName,
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
                3,
                playerName,
                'illusorySelfUses',
                1,
                campaignName,
            );
            expect(addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: 'Illusory Self',
                    description: 'TestWizard expended a level 2 spell slot to restore a use of Illusory Self.',
                }),
            );
            expect(result.payload.description).toContain('automatically misses');
        });

        it('falls back to playerStats spellAbilities maxima when the runtime store has no slot values', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUses(1); // runtime store empty for spell slot keys

            await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            // max from playerStats.spellAbilities (level 2: 4) is consumed down to 3
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'spell_slots_level_2',
                3,
                campaignName,
            );
            expect(addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    description: 'TestWizard expended a level 2 spell slot to restore a use of Illusory Self.',
                }),
            );
        });

        // Both faces pin the SAME rule of findLowestAvailableSpellSlot — spend
        // the LOWEST level >= minLevel that still has slots: an exhausted lower
        // level is skipped (minLevel 2, level 2 spent), and an honored minLevel
        // floor skips a FULL lower level (minLevel 3, level 2 available). In
        // both faces the pick is level 3 and level 2 must never be written.
        it.each([
            ['skips an exhausted level 2', { minLevel: 2 }, { spell_slots_level_2: 0, spell_slots_level_3: 3 }, 2],
            ['honors a custom minLevel 3 floor over a full level 2', { minLevel: 3 }, { spell_slots_level_2: 4, spell_slots_level_3: 2 }, 1],
        ])('%s', async (_label, spellSlotRestore, slots, expectedRemaining) => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUsesAndSlots(1, slots);

            await handle(
                makeAction({ automation: { type: 'illusory_self', trigger: 'attack_hit', uses: 1, recharge: 'short_or_long_rest', spellSlotRestore } }),
                makePlayerStats(),
                campaignName,
                'test-map',
            );

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'spell_slots_level_3',
                expectedRemaining,
                campaignName,
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                playerName,
                'spell_slots_level_2',
                expect.anything(),
                campaignName,
            );
            expect(addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    description: 'TestWizard expended a level 3 spell slot to restore a use of Illusory Self.',
                }),
            );
        });

        it('refuses with the level-interpolated message and a logged refusal row when uses are spent and no slots are available', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUsesAndSlots(1); // every runtime spell-slot value is 0
            // A non-default minLevel proves the popup interpolates the
            // configured floor, not a hardcoded 2.
            const action = makeAction({ automation: { type: 'illusory_self', trigger: 'attack_hit', uses: 1, recharge: 'short_or_long_rest', spellSlotRestore: { minLevel: 4 } } });

            const result = await handle(action, makePlayerStats(), campaignName, 'test-map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Illusory Self',
                    description: 'Illusory Self has no uses remaining. Recharges on a Short or Long Rest, or expend a level 4+ spell slot to restore a use. No spell slots available.',
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'illusory_self_refused',
                reason: 'no_uses_remaining_no_slots',
            }));
        });
    });

    describe('damage rollback', () => {
        it('inserts Damage Negated segment and skips the ability-use log when damage is rolled back', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Dragon',
            });
            damageRollback.rollbackDamage.mockResolvedValue(12);
            mockCurrentUses(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(result.payload.description).toBe(
                'Attacker: <b>Dragon</b><br/><br/>You use your Reaction to interpose an illusory duplicate between yourself and the attacker.<br/><br/><b>Result:</b> The attack automatically misses.<br/><br/><b>Damage Negated:</b> 12 HP restored.<br/><br/><em>The illusion dissipates. Uses remaining: 0 / 1 (Short or Long Rest).</em>',
            );
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('uses "Unknown creature" when attacker name is falsy', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: null,
            });
            mockCurrentUses(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(damageRollback.rollbackDamage).toHaveBeenCalledWith(
                'Unknown creature',
                playerName,
                campaignName,
                'Illusory Self',
            );
            expect(result.payload.description).toContain('Attacker: <b>Unknown creature</b>');
        });
    });

    describe('error handling', () => {
        it('completes the ability when log writes fail (slot-restore and ability-use rows both reject)', async () => {
            damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
                attackEvent: makeAttackEvent(),
                attackerName: 'Goblin',
            });
            mockCurrentUsesAndSlots(1, { spell_slots_level_2: 4 });
            // This path writes two log rows (slot-restore, then ability-use);
            // both fail and must be swallowed without breaking the popup.
            addEntry.mockRejectedValueOnce(new Error('DB error'));
            addEntry.mockRejectedValueOnce(new Error('DB error'));

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('automatically misses');
            expect(addEntry).toHaveBeenCalledTimes(2);
            // The commit tail still ran to completion despite the log failures
            // (the write-order pin lives in the slot-restore test above).
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                'illusorySelfUses',
                1,
                campaignName,
            );
        });
    });
});