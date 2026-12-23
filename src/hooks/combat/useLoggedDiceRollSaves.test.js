// @maintained-by-ai 2026-10-15: 2026-10-14
// Base lane for useLoggedDiceRollSaves.createSaves: the quick-roll save seam
// (pending guards → roll → damage threading → sendSaveResult → pending removal →
// popup) and the Glorious Defense counterattack outcome routing.
// Evasion / shield / target-effect riders: useLoggedDiceRollSaves.evasion.test.js.
// Event-handler seam: useLoggedDiceRollEventHandlers.test.js.
// Pure damage math (computeDamageAfterEvasion) and bane/bless roll internals:
// applyDamage + bane/bless service lanes.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatContext: vi.fn(),
    // B5-6: the converged lane reads the FULL canonical census — the Holy
    // Nimbus face reads the combat summary through getCombatSummary (undefined
    // ⇒ no attacker creature ⇒ the face grants nothing; deterministic).
    getCombatSummary: vi.fn(),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterEvasion: vi.fn(() => 10),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    normalizeSaveType: (saveType) => {
        if (!saveType) return '';
        const map = { 'STRENGTH': 'STR', 'DEXTERITY': 'DEX', 'CONSTITUTION': 'CON', 'INTELLIGENCE': 'INT', 'WISDOM': 'WIS', 'CHARISMA': 'CHA' };
        return map[saveType.toUpperCase()] || saveType.toUpperCase();
    },
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSaveResult: vi.fn(),
}));

// Guard the heavy transitive damage graph — this lane never reaches it.
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    getCombatContext: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    evaluateAutoExpression: vi.fn(),
}));

// S253 (Class D refusal-row family): the Glorious Defense trigger gate now
// rides the fleet W13=A refusal row (logFeatureRefusal → logService.addEntry).
// Mock the seam so the block tests below can pin the exact row.
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// #57: the consumer seam is mocked — the once-then-ends lifecycle (roll the
// d4, strip the te, end the caster's Resistance concentration, log) is owned
// by resistanceHandler.test.js; the quick-roll seam pins the wiring only.
const consumeResistanceSaveBonus = vi.fn(() => ({ bonus: 0, applied: false }));
vi.mock('../../services/automation/handlers/buffs/resistanceHandler.js', () => ({
    consumeResistanceSaveBonus: (...args) => consumeResistanceSaveBonus(...args),
}));

import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { computeDamageAfterEvasion, rollSaveForCreature, applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { sendSaveResult } from '../../services/combat/conditions/savePromptService.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../services/combat/automation/automationService.js';
import { addEntry } from '../../services/ui/logService.js';
import { createSaves } from './useLoggedDiceRollSaves.js';

describe('createSaves (useLoggedDiceRollSaves) - Core', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        logAndShow: vi.fn(),
        pendingSaves: {},
        charactersRef: { current: [] },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        deps.charactersRef.current = [];
        deps.pendingSaves = {};
        deps.logEntry.mockResolvedValue({ id: 'log-1' });
        loadCombatSummary.mockResolvedValue(null);
        getRuntimeValue.mockImplementation(() => null);
        setRuntimeValue.mockReturnValue(undefined);
        // #57: clearAllMocks RETAINS implementations (vitest 4) — re-seed the
        // unarmed default so an armed face in one test never leaks onward.
        consumeResistanceSaveBonus.mockReturnValue({ bonus: 0, applied: false });
        rollSaveForCreature.mockReturnValue({ success: true, roll: 15, total: 18, bonus: 3 });
        computeDamageAfterEvasion.mockReturnValue(10);
        applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 5, damageReduced: false });
        hasIgnoreResistance.mockReturnValue(false);
    });

    // Key-based runtime mock — immune to the order/count of getRuntimeValue calls
    // (targetEffects, activeBuffs, activeConditions, lastAttack, hitPoints, ...).
    function mockRuntime(overrides = {}) {
        getRuntimeValue.mockImplementation((name, key) => overrides[`${name}|${key}`] ?? null);
    }

    function mockCreatures(...creatures) {
        loadCombatSummary.mockResolvedValue({ creatures });
    }

    function queueSave({ success = true, roll = 18, total = 21, bonus = 3 } = {}) {
        rollSaveForCreature.mockReturnValue({ success, roll, total, bonus });
    }

    const makePending = (overrides = {}) => ({
        targetName: 'Goblin',
        rawDamage: 15,
        saveDc: 15,
        saveType: 'DEX',
        dcSuccess: 'half',
        damageType: 'fire',
        attackerName: 'TestWizard',
        name: 'Fireball',
        formula: '8d6',
        rolls: [3, 4, 5, 2, 3, 3],
        modifier: 0,
        ...overrides,
    });

    describe('quickRollPlayerSave', () => {
        it('returns early when pending does not exist or target not found', async () => {
            const { quickRollPlayerSave } = createSaves(deps);
            await quickRollPlayerSave('nonexistent', 'Goblin', 'DEX', 15);
            expect(loadCombatSummary).not.toHaveBeenCalled();

            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures();
            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);
            expect(rollSaveForCreature).not.toHaveBeenCalled();
            expect(sendSaveResult).not.toHaveBeenCalled();
        });

        it('rolls the save, threads damage, sends the result, and removes pending', async () => {
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);
            // Clean NPC target: no advantage, no disadvantage, no evasion.
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'DEX', 15, false, false);
            expect(computeDamageAfterEvasion).toHaveBeenCalledWith(15, true, 'half', false);
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 10, ['fire'], {
                campaignName: 'test-campaign',
                characters: expect.any(Array),
                ignoreResistance: false,
                attackerName: 'TestWizard',
            });
            expect(sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin', {
                promptId: 'prompt-1',
                success: true,
                roll: 15,
                total: 18,
                saveBonus: 3,
            });
            expect(deps.pendingSaves['prompt-1']).toBeUndefined();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                type: 'save-damage',
                name: 'Fireball',
                saveDc: 15,
                saveType: 'DEX',
                finalDamage: 10,
                damageApplied: true,
                damageReduced: false,
            }));

            // Failed save threads through as full halve-eligible damage (dcSuccess 'half').
            deps.pendingSaves['prompt-2'] = makePending({ rawDamage: 20 });
            queueSave({ success: false, roll: 8, total: 11 });
            computeDamageAfterEvasion.mockReturnValue(20);
            await quickRollPlayerSave('prompt-2', 'Goblin', 'DEX', 15);
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', false);
        });

        it('threads ignoreResistance from pending.playerStats into applyDamageToTarget', async () => {
            deps.pendingSaves['prompt-1'] = makePending({ playerStats: {} });
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            hasIgnoreResistance.mockReturnValue(true);
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);
            expect(hasIgnoreResistance).toHaveBeenCalledWith({}, 'fire');
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                expect.any(Object), 'Goblin', expect.any(Number), ['fire'],
                expect.objectContaining({ ignoreResistance: true })
            );
        });

        it('CLA-324: grants against_spell save advantage only for spell-origin saves', async () => {
            deps.pendingSaves['prompt-1'] = makePending({
                targetName: 'Wiz',
                saveType: 'INT',
                saveDc: 13,
                damageType: 'psychic',
                name: 'Mind Sliver',
                formula: '1d6',
                rolls: [4],
                isSpellDamage: true,
            });
            deps.charactersRef.current = [{
                name: 'Wiz',
                saveModifiers: [
                    { target: 'saving_throw', effect: 'advantage', condition: 'against_spell' },
                ],
            }];
            mockCreatures({ name: 'Wiz', type: 'player', ac: 13, currentHp: 15, maxHp: 15 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Wiz', 'INT', 13);
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'INT', 13, false, true);
        });

        it('popup reports HP from runtime hitPoints for players and from the summary for npcs', async () => {
            const { quickRollPlayerSave } = createSaves(deps);

            deps.pendingSaves['prompt-1'] = makePending({ targetName: 'Ally', rawDamage: 10 });
            mockCreatures({ name: 'Ally', type: 'player', ac: 16, currentHp: 20, maxHp: 20 });
            applyDamageToTarget.mockReturnValue({ finalDamage: 5, newHp: 15, damageReduced: true });
            mockRuntime({ 'Ally|hitPoints': 20 });
            await quickRollPlayerSave('prompt-1', 'Ally', 'DEX', 15);
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                targetCurrentHp: 15,
                targetMaxHp: 20,
            }));

            deps.pendingSaves['prompt-2'] = makePending({ rawDamage: 10 });
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 5, damageReduced: false });
            await quickRollPlayerSave('prompt-2', 'Goblin', 'DEX', 15);
            expect(deps.setPopupHtml).toHaveBeenLastCalledWith(expect.objectContaining({
                targetCurrentHp: 5,
                targetMaxHp: 13,
            }));
        });
    });

    // #57 (owner ruling 2026-12-20 — B1-3 parity): the 2014 Resistance armed
    // d4-to-one-save folds at the quick-roll seam too — Bless folds here; the
    // armed d4 now parallels it (the once-then-ends lifecycle is owned by
    // resistanceHandler.test.js — these pins own the seam wiring).
    describe('quickRollPlayerSave - Resistance d4 fold (#57)', () => {
        it('the armed d4 folds into the save total — consumed with the target + normalized save type', async () => {
            consumeResistanceSaveBonus.mockReturnValue({ bonus: 3, applied: true });
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);

            expect(consumeResistanceSaveBonus).toHaveBeenCalledWith('Goblin', 'test-campaign', { saveType: 'DEX' });
            expect(sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin', expect.objectContaining({
                promptId: 'prompt-1',
                total: 21, // the queued 18 + the armed d4 3
            }));
        });

        it('unarmed: byte-inert zero — the total is untouched', async () => {
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);

            expect(consumeResistanceSaveBonus).toHaveBeenCalledTimes(1);
            expect(sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin', expect.objectContaining({
                promptId: 'prompt-1',
                total: 18,
            }));
        });
    });

    // B5-6 (single-shape law): the lane's FOURTH computeSaveAdvantage copy
    // converged onto the shared canonical census (services/shared/
    // saveRollAdvantage.js — W15(a) "REROLLS READ ALL ADVANTAGE SOURCES").
    // These faces pin the lane ASSERTS THROUGH THE CANONICAL CONTRACT: the
    // census-widening sources the fourth shape never read, and the SP-014
    // beacon target-match the fourth shape over-granted. A re-fork of a
    // narrower census into this lane fails these pins RED.
    describe('quickRollPlayerSave - converged canonical census (B5-6)', () => {
        it('Zealous Presence grants advantage (census widening — the fourth shape never read the buff)', async () => {
            mockRuntime({ 'Goblin|activeBuffs': [{ effect: 'advantage_attacks_and_saves' }] });
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'DEX', 15, false, true);
        });

        it('condition-matched saveModifiers grant on the save\'s own condition (CLA-034 via the canonical census)', async () => {
            deps.pendingSaves['prompt-1'] = makePending({ saveType: 'CON', saveConditions: ['poison'] });
            deps.charactersRef.current = [{
                name: 'Goblin',
                saveModifiers: [{ target: 'saving_throw', effect: 'advantage', condition: 'poison' }],
            }];
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'CON', 15);
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'CON', 15, false, true);
        });

        it('the target\'s own beacon_of_hope grants on WIS saves (continuity with the fourth shape)', async () => {
            mockRuntime({ 'campaign|targetEffects': [{ target: 'Goblin', effect: 'beacon_of_hope' }] });
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'WIS', 15);
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'WIS', 15, false, true);
        });

        it('a cross-target beacon_of_hope never grants (SP-014 target match — the fourth shape over-granted)', async () => {
            mockRuntime({ 'campaign|targetEffects': [{ target: 'Someone Else', effect: 'beacon_of_hope' }] });
            deps.pendingSaves['prompt-1'] = makePending();
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Goblin', 'WIS', 15);
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'WIS', 15, false, false);
        });
    });

    describe('triggerGloriousDefenseCounterAttack', () => {
        // d20 9 + bonus 7 = 16 vs AC 16 + CHA 1 = 17 → miss (counterattack allowed);
        // d20 15 + bonus 7 = 22 ≥ 17 → still hits (blocked).
        const lastAttack = (d20, attackerName = 'Goblin') => ({
            targetName: 'TestFighter',
            d20,
            bonus: 7,
            targetAc: 16,
            hit: true,
            attackerName,
        });

        function mockCounterAttackSetup(d20, uses = 2) {
            mockRuntime({
                'TestFighter|gloriousDefenseUses': uses,
                'campaign|lastAttack': lastAttack(d20),
            });
            mockCreatures({
                type: 'player',
                name: 'TestFighter',
                attacks: [{ name: 'Longsword', hitBonus: 5, range: 5 }],
            });
        }

        it('blocks when no uses remain', async () => {
            mockRuntime({ 'TestFighter|gloriousDefenseUses': 0 });
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            await triggerGloriousDefenseCounterAttack();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                popupMessage: expect.stringContaining('no uses remaining'),
            }));
            // S256 (Class C sibling gap): the handler twin gloriousDefenseHandler.js:54
            // ALREADY logs this face — the row shape is COPIED from the twin
            // (token + why byte-exact); the uses spend is downstream (nothing
            // spent on the refusal).
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'glorious_defense_refused',
                reason: 'no_uses_remaining',
                characterName: 'TestFighter',
                abilityName: 'Glorious Defense',
                description: 'Glorious Defense refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the
        // validate-first guard in triggerGloriousDefenseCounterAttack: pre-fix, a
        // corrupt gloriousDefenseUses bucket coerced to NaN, `NaN <= 0` was FALSE
        // (the gate PASSED), and the spend wrote NaN−1 into the bucket. The refusal
        // carries defect-naming copy — NOT the misleading "no uses remaining"
        // exhaustion row (a corrupt store is NOT an exhaustion face) — zero writes,
        // no W13=A row.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when gloriousDefenseUses is %s', async (_label, corrupt) => {
            mockRuntime({
                'TestFighter|gloriousDefenseUses': corrupt,
                'campaign|lastAttack': lastAttack(9),
            });
            mockCreatures({
                type: 'player',
                name: 'TestFighter',
                attacks: [{ name: 'Longsword', hitBonus: 5, range: 5 }],
            });
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await triggerGloriousDefenseCounterAttack();

                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[useLoggedDiceRollSaves] Refusing Glorious Defense — stored gloriousDefenseUses bucket is not a finite number:',
                    'TestFighter', corrupt,
                );
                // The lane's own block-popup shape with defect-naming copy.
                expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                    popupMessage: expect.stringContaining('stored Glorious Defense uses are invalid'),
                }));
                // Zero-write census + no W13=A row + no counterattack dispatch.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(deps.logEntry).not.toHaveBeenCalled();
                expect(deps.logAndShow).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite numeric-string face rides the historical spend path untouched', async () => {
            mockCounterAttackSetup(9, '2');
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await triggerGloriousDefenseCounterAttack();
                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'gloriousDefenseUses', 1, 'test-campaign');
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('blocks when there is no last attack or it targeted someone else', async () => {
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);

            mockRuntime({ 'TestFighter|gloriousDefenseUses': 2 });
            await triggerGloriousDefenseCounterAttack();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                popupMessage: expect.stringContaining('did not target you'),
            }));

            mockRuntime({
                'TestFighter|gloriousDefenseUses': 2,
                'campaign|lastAttack': { ...lastAttack(9), targetName: 'SomeOtherCharacter' },
            });
            await triggerGloriousDefenseCounterAttack();
            expect(deps.setPopupHtml).toHaveBeenLastCalledWith(expect.objectContaining({
                popupMessage: expect.stringContaining('did not target you'),
            }));
            // S253 (Class D refusal-row family): the compound gate (missing
            // record / wrong target) shares the one refusal face → the same
            // exact W13=A row on both faces; the uses spend is downstream
            // (nothing spent on the refusal).
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'glorious_defense_refused',
                reason: 'not_target_of_last_attack',
                characterName: 'TestFighter',
                abilityName: 'Glorious Defense',
                description: 'Glorious Defense refused: testFighter: The last attack did not target you. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('blocks when the CHA bonus is not enough to change the outcome', async () => {
            mockCounterAttackSetup(15);
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            await triggerGloriousDefenseCounterAttack();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                popupMessage: expect.stringContaining('not enough to change the outcome'),
            }));
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // S258 census: the CHA-outcome face is an OUTCOME notice, not a
            // rule refusal — the feature activated (the bonus applied; the
            // attack still hits; the conditional counterattack clause simply
            // does not fire). No W13=A row, matching the handler twin
            // (gloriousDefenseHandler.js outcome popup, no refusal row).
            expect(addEntry).not.toHaveBeenCalled();
        });

        // S258 (Class C final sweep, #1298 remainder): Face-D — the block leg
        // ran (the CHA bonus turned the hit into a miss) but the counterattack
        // has no weapon to swing; the uses spend is downstream (nothing spent).
        // Token 'no_melee_attack_available' REUSED from the fleet no-melee
        // twin (reactionDamageHandler.js:1151 — the same pre-spend denial).
        it('blocks when the block succeeds but no melee attack is available for the counterattack', async () => {
            mockRuntime({
                'TestFighter|gloriousDefenseUses': 2,
                'campaign|lastAttack': lastAttack(9),
            });
            mockCreatures({
                type: 'player',
                name: 'TestFighter',
                attacks: [],
            });
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            await triggerGloriousDefenseCounterAttack();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                popupMessage: expect.stringContaining('no melee attack available'),
            }));
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'glorious_defense_refused',
                reason: 'no_melee_attack_available',
                characterName: 'TestFighter',
                abilityName: 'Glorious Defense',
                description: 'Glorious Defense refused: testFighter has no melee attack available. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('counters the last attacker, spends a use, and logs the ability use', async () => {
            mockCounterAttackSetup(9, 2);
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            await triggerGloriousDefenseCounterAttack();
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'gloriousDefenseUses', 1, 'test-campaign');
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                type: 'ability_use',
                abilityName: 'Glorious Defense',
                targetName: 'Goblin',
            }));
            expect(deps.logAndShow).toHaveBeenCalledWith('Longsword', 5, 'attack', expect.objectContaining({
                targetName: 'Goblin',
            }));
        });

        it('counters the lastAttack attacker (not any current target)', async () => {
            mockRuntime({
                'TestFighter|gloriousDefenseUses': 2,
                'campaign|lastAttack': lastAttack(9, 'Red Dragon'),
            });
            mockCreatures({
                type: 'player',
                name: 'TestFighter',
                attacks: [{ name: 'Longsword', hitBonus: 5, range: 5 }],
            });
            const { triggerGloriousDefenseCounterAttack } = createSaves(deps);
            await triggerGloriousDefenseCounterAttack();
            expect(deps.logAndShow).toHaveBeenCalledWith('Longsword', 5, 'attack', expect.objectContaining({
                targetName: 'Red Dragon',
            }));
        });
    });
});
