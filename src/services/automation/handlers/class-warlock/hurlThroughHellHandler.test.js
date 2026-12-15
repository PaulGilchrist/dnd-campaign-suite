// @maintained-by-ai 2026-10-15
// Deterministic handler-contract suite: everything is mocked at module seams, no timers,
// no DOM. CANONICAL HOME of the pact-slot matrix (findPactSlotLevel / hasPactSlotAvailable
// consumption — pactMagicUtils has no dedicated suite; clairvoyantCombatant and contactPatron
// lanes defer pact-slot internals here, their own pins stay delegation-only).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle } from './hurlThroughHellHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id' })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({
        creatures: [{ name: 'Goblin', type: 'npc', monsterType: 'fiend' }],
    })),
    getCurrentCombatRound: vi.fn(() => 5),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => null),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// ── Helpers ────────────────────────────────────────────────────

const CAMPAIGN = 'campaign';
const MAP = 'map';
const PLAYER_NAME = 'TestHero';

// slots maps spell-slot level → runtime count. Levels listed as 0 pin the
// runtime-spent override; levels absent return null (lets hasPactSlotAvailable
// fall through to the playerStats.spellAbilities fallback).
function mockRuntime(overrides = {}) {
    const {
        uses = 0,
        turnUsed = null,
        lastAttack = {
            attackerName: PLAYER_NAME,
            rollType: 'attack',
            hit: true,
            targetName: 'Goblin',
        },
        slots = {},
    } = overrides;

    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key === 'hurlThroughHellUses') return uses;
        if (key === 'hurlThroughHellTurnUsed') return turnUsed;
        if (key === 'lastAttack') return lastAttack;
        if (key.startsWith('spell_slots_level_')) {
            const lv = Number(key.slice('spell_slots_level_'.length));
            return slots[lv] ?? null;
        }
        return null;
    });
}

function mockCombatContext(creatures) {
    getCombatContext.mockResolvedValue({ creatures: creatures || [{ name: 'Goblin', type: 'npc', monsterType: 'fiend' }] });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
}

function mockDiceRoll(total, rolls) {
    rollExpression.mockReturnValue({ total, rolls: rolls || [10, 10, 10, 10, total - 40] });
}

function mockSaveDc(dc) {
    buildSaveDc.mockReturnValue(dc);
}

function makeAction(overrides = {}) {
    return {
        name: 'Hurl Through Hell',
        automation: {
            type: 'hurl_through_hell',
            uses: 1,
            damageExpression: '8d10',
            damageType: 'Psychic',
            saveType: 'CHA',
            saveAbility: 'CHA',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: PLAYER_NAME,
        proficiency: 3,
        class: { name: 'Warlock' },
        abilities: [{ name: 'Charisma', bonus: 3 }],
        ...overrides,
    };
}

// ── Tests ──────────────────────────────────────────────────────

describe('hurlThroughHellHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCombatContext();
        mockDiceRoll(44, [10, 10, 10, 10, 4]);
        mockSaveDc(15);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // ── Guard: per-turn check (CLA-175 round-keyed latch) ──

    describe('guard: already used this turn', () => {
        it('should return popup when latch holds the current round number (exact runtime keys)', async () => {
            vi.spyOn(Date, 'now').mockReturnValue(1735689600000);
            mockRuntime({ turnUsed: 5 });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Already used this turn');
            expect(result.payload.description).toContain('Once per turn');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'hurlThroughHellTurnUsed', CAMPAIGN);
            // W13=A closure sweep (unlogged-refusal residue part (iii)): the latch
            // refusal now logs its '<feature>_refused' row before the popup (fleet
            // turn-latch token 'already_used_this_turn', PP18 E-face precedent).
            // Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'already_used_this_turn',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: already used this turn (once per turn). Nothing spent.',
                timestamp: 1735689600000,
            });
        });

        it('should refuse on the latch before inspecting lastAttack (guard order)', async () => {
            mockRuntime({ turnUsed: 5, lastAttack: null });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Already used this turn');
            expect(result.payload.description).not.toContain('No attack recorded');
        });

        it('should allow use when latch holds a previous round number (self-re-arms)', async () => {
            mockRuntime({ turnUsed: 4 });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
        });

        it('should allow use when latch holds the legacy unknown sentinel', async () => {
            mockRuntime({ turnUsed: 'unknown' });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
        });

        it('should allow use on the next round after a same-round refusal (round re-read per call)', async () => {
            mockRuntime({ turnUsed: 5 });
            const refused = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);
            expect(refused.type).toBe('popup');

            // Round advances — latch stored 5, current round now 6.
            const combatData = await import('../../../encounters/combatData.js');
            combatData.getCurrentCombatRound.mockReturnValue(6);

            const allowed = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);
            expect(allowed.type).toBe('modal');
        });
    });

    // ── Guard: lastAttack validation ──

    describe('guard: lastAttack validation', () => {
        it('should return popup when no lastAttack exists', async () => {
            mockRuntime({ lastAttack: null });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('No attack recorded');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(getRuntimeValue).toHaveBeenCalledWith(expect.any(String), 'lastAttack', CAMPAIGN);
            // W13=A residue part iv-b: the no-lastAttack trigger-gate denial now logs
            // its '<feature>_refused' row before the popup (fleet token 'no_recent_attack',
            // reactionDamageHandler twin). Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'no_recent_attack',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: no recent attack found. Nothing spent.',
            }));
        });

        it('should return popup when lastAttack was not from this player', async () => {
            mockRuntime({
                lastAttack: {
                    attackerName: 'Goblin',
                    rollType: 'attack',
                    hit: true,
                    targetName: PLAYER_NAME,
                },
            });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Last attack was not yours');
            expect(result.payload.automation).toEqual(makeAction().automation);
            // W13=A residue part iv-b: attacker-mismatch gate now logs (MINTED token
            // 'not_your_attack' — no fleet twin). Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'not_your_attack',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: the last attack was not made by you. Nothing spent.',
            }));
        });

        it('should return popup when lastAttack was not an attack roll', async () => {
            mockRuntime({
                lastAttack: {
                    attackerName: PLAYER_NAME,
                    rollType: 'save',
                    hit: true,
                    targetName: 'Goblin',
                },
            });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Last action was not an attack');
            // W13=A residue part iv-b: rollType gate now logs (MINTED token
            // 'not_an_attack' — the last action was not an attack roll). Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'not_an_attack',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: the last action was not an attack. Nothing spent.',
            }));
        });

        it('should return popup when lastAttack missed', async () => {
            mockRuntime({
                lastAttack: {
                    attackerName: PLAYER_NAME,
                    rollType: 'attack',
                    hit: false,
                    targetName: 'Goblin',
                },
            });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Last attack missed');
            expect(result.payload.automation).toEqual(makeAction().automation);
            // W13=A residue part iv-b: missed gate now logs (attack_missed REUSED via
            // the giantAncestry attackerHitRefusal cross-shape, PP29 precedent).
            // Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'attack_missed',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: the last attack missed. Nothing spent.',
            }));
        });
    });

    // ── Guard: target validation ──

    describe('guard: target validation', () => {
        it('should return popup when no target selected via getTargetFromAttacker', async () => {
            mockRuntime();
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
            getTargetFromAttacker.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No target selected');
            expect(result.payload.automation).toEqual(makeAction().automation);
            // W13=A residue part iv-b: the no-target gate DENIES the press (the handler
            // returns the popup instead of the modal, so the effect NEVER applies here —
            // "effect noted for manual application" is advisory remedy copy, not a
            // success-with-note). Logs 'no_armed_target' (registry twin: warMagicSpellHandler:473
            // / reactionDamageHandler:255). Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'no_armed_target',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: no target selected. Nothing spent.',
            }));
        });

        it('should return popup when combat context is null', async () => {
            mockRuntime();
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No target selected');
        });

        it('should return popup when target has no name', async () => {
            mockRuntime();
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
            getTargetFromAttacker.mockReturnValue({});

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No target selected');
        });
    });

    // ── Guard: uses remaining ──

    describe('guard: uses remaining', () => {
        it('should return popup when uses exhausted without pact magic', async () => {
            mockRuntime({ uses: 1 });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('No uses remaining');
            expect(result.payload.description).toContain('Long Rest');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'hurlThroughHellUses', CAMPAIGN);
            // W13=A residue part iv-b: the uses-exhausted denial now logs (PP1/PP2
            // no_uses_remaining class, fleet-exact). Before the popup, nothing spent
            // (the decrement lives in HurlThroughHellModal).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'no_uses_remaining',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
        });

        it.each([
            ['null', null],
            ['empty object', {}],
        ])('should return popup when pact magic recharge enabled but spellAbilities is %s (no slots to find)', async (_label, spellAbilities) => {
            mockRuntime({ uses: 1 });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Pact Magic slots available');
            expect(result.payload.automation).toEqual(makeAction({ automation: { pactMagicRecharge: true } }).automation);
            // W13=A residue part iv-b: the pact-recharge arm of the uses-exhausted
            // denial now logs the compound slot-restore token 'no_uses_remaining_no_slots'
            // (illusorySelfHandler:67 twin — uses exhausted AND no slot to restore one).
            // Nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: 'no_uses_remaining_no_slots',
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
                description: 'Hurl Through Hell refused: no uses remaining and no Pact Magic spell slot available to restore a use (recharges on a Long Rest). Nothing spent.',
            }));
        });
    });

    // ── Pact slot matrix (CANONICAL — pactMagicUtils has no dedicated suite) ──
    // findPactSlotLevel scans 9→1 for the highest spellAbilities level > 0;
    // hasPactSlotAvailable short-circuits unless uses are exhausted AND the
    // feature declares pactMagicRecharge AND a slot level exists, then reads
    // runtime spell_slots_level_N (runtime beats spellAbilities fallback).

    describe('pact slot matrix: findPactSlotLevel', () => {
        it('should pick the highest level when multiple levels have slots', async () => {
            // Both levels have slots — a lowest-first scan would wrongly report 2.
            mockRuntime({ uses: 1, slots: { 5: 1 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_5: 1, spell_slots_level_2: 2 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.pactSlotLevel).toBe(5);
            expect(result.payload.pactSlotsAvailable).toBe(true);
        });

        it('should skip a zeroed highest level and use the highest level still holding slots', async () => {
            mockRuntime({ uses: 1, slots: { 5: 0, 3: 1 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_5: 0, spell_slots_level_3: 1 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.pactSlotLevel).toBe(3);
            expect(result.payload.pactSlotsAvailable).toBe(true);
        });

        it('should report level 0 and refuse when no spellAbilities exist', async () => {
            // Refusal wording is the observable half of the level-0 matrix cell.
            mockRuntime({ uses: 1 });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats(),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Pact Magic slots available');
        });
    });

    describe('pact slot matrix: hasPactSlotAvailable runtime/fallback precedence', () => {
        it('should offer a level-2 recharge when the runtime slot is available (exact slot key read)', async () => {
            mockRuntime({ uses: 1, slots: { 2: 2 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_2: 2 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.pactSlotLevel).toBe(2);
            expect(result.payload.pactSlotsAvailable).toBe(true);
            expect(result.payload.pactMagicRecharge).toBe(true);
            expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_2', CAMPAIGN);
        });

        it('should refuse when runtime slot count is 0 even though spellAbilities still lists the slot (spent slot wins)', async () => {
            mockRuntime({ uses: 1, slots: { 5: 0 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_5: 1 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Pact Magic slots available');
            expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_5', CAMPAIGN);
        });

        it('should fall back to spellAbilities when the runtime slot key is unset', async () => {
            mockRuntime({ uses: 1 }); // slots: {} → runtime returns null for every level

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_3: 1 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.pactSlotLevel).toBe(3);
            expect(result.payload.pactSlotsAvailable).toBe(true);
        });

        it('should not consult or consume any slot key while uses remain', async () => {
            mockRuntime({ uses: 0, slots: { 2: 2 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_2: 2 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.currentUses).toBe(0);
            expect(result.payload.pactSlotsAvailable).toBe(false);
            expect(result.payload.pactMagicRecharge).toBe(true);
            expect(getRuntimeValue).not.toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_2', CAMPAIGN);
        });
    });

    // ── Modal return ──

    describe('modal return', () => {
        it('should return modal when use is available with correct payload', async () => {
            mockRuntime({ uses: 0 });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('hurlThroughHell');
            expect(result.payload.targetName).toBe('Goblin');
            expect(result.payload.saveType).toBe('CHA');
            expect(result.payload.saveDc).toBe(15);
            expect(result.payload.damageType).toBe('Psychic');
            expect(result.payload.damageTotal).toBe(44);
            expect(result.payload.damageExpression).toBe('8d10');
            expect(result.payload.currentUses).toBe(0);
            expect(result.payload.maxUses).toBe(1);
            expect(result.payload.dieRoll).toEqual({ total: 44, rolls: [10, 10, 10, 10, 4] });
            expect(result.payload.pactMagicRecharge).toBe(false);
            expect(result.payload.pactSlotLevel).toBe(0);
            expect(result.payload.pactSlotsAvailable).toBe(false);
            expect(result.payload.action).toBeInstanceOf(Object);
            expect(result.payload.playerStats).toBeInstanceOf(Object);
            expect(result.payload.campaignName).toBe(CAMPAIGN);
            expect(rollExpression).toHaveBeenCalledWith('8d10');
        });

        it('should return modal with partial uses consumed against a custom maxUses', async () => {
            mockRuntime({ uses: 2 });

            const action = makeAction({ automation: { uses: 3 } });
            const result = await handle(action, makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.payload.currentUses).toBe(2);
            expect(result.payload.maxUses).toBe(3);
        });
    });

    // ── Custom config ──

    describe('custom automation config', () => {
        it('should use custom values from automation config', async () => {
            mockRuntime({ uses: 0 });
            mockDiceRoll(60, [12, 12, 12, 12, 12]);

            const action = makeAction({
                name: 'Custom Hurl',
                automation: { saveType: 'WIS', saveAbility: 'WIS', damageExpression: '10d10', damageType: 'Force' },
            });

            const result = await handle(action, makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.payload.saveType).toBe('WIS');
            expect(result.payload.damageType).toBe('Force');
            expect(result.payload.damageTotal).toBe(60);
            expect(result.payload.damageExpression).toBe('10d10');
            expect(result.payload.action.name).toBe('Custom Hurl');
            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, expect.any(Object));
        });

        it('should handle rollExpression returning null', async () => {
            mockRuntime({ uses: 0 });
            rollExpression.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.payload.damageTotal).toBe(0);
            expect(result.payload.dieRoll).toBeNull();
        });
    });
});
