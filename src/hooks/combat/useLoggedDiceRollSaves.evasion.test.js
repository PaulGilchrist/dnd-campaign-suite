// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Inline quick-roll lane (useLoggedDiceRollSaves.createSaves.quickRollPlayerSave):
// own-evasion fold + per-face Evasion ledger row, the eligibility gates
// (incapacitated / save-type match / dcSuccess 'half' — the shareable aura flag
// is chooser-UI metadata never read in this lane, the GM tick is the only shared
// gate, pinned by the CLA-211 face below), the CLA-211 chooser stamp (ticked
// folds name the authored feature 'Leading Evasion' in the ledger, unticked and
// Skip pay full), shield-vs-Magic-Missile zeroing, and the
// disadvantage_on_next_save rider incl. stamp consumption. Event-handler lane:
// useLoggedDiceRollEventHandlers.test.js. NPC save-damage lane:
// useLoggedDiceRollDamage.evasion/.shield-immunity.test.js. Pure evasion math:
// evasionUtils / applyDamage lanes.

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
    computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess, evasion) => {
        // Byte mirror of the real computeDamageAfterEvasion (evasion + dcSuccess 'half').
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(raw / 2);
        if (!success) return raw;
        if (dcSuccess === 'half') return Math.floor(raw / 2);
        return 0;
    }),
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
    deleteRuntimeKey: vi.fn(),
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

import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { computeDamageAfterEvasion, rollSaveForCreature, applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../services/combat/automation/automationService.js';
import { createSaves } from './useLoggedDiceRollSaves.js';

describe('createSaves (useLoggedDiceRollSaves) - Evasion, Shields & Save Riders', () => {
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
        rollSaveForCreature.mockReturnValue({ success: true, roll: 15, total: 18, bonus: 3 });
        applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 5, damageReduced: false });
        hasIgnoreResistance.mockReturnValue(false);
    });

    function mockCreatures(...creatures) {
        loadCombatSummary.mockResolvedValue({ creatures });
    }

    // Key-based runtime mock — immune to the order/count of getRuntimeValue calls
    // (targetEffects, activeBuffs, activeConditions, lastAttack, hitPoints, ...).
    function mockRuntime(overrides = {}) {
        getRuntimeValue.mockImplementation((name, key) => overrides[`${name}|${key}`] ?? null);
    }

    function queueSave({ success = true, roll = 18, total = 21, bonus = 3 } = {}) {
        rollSaveForCreature.mockReturnValue({ success, roll, total, bonus });
    }

    const makePending = (overrides = {}) => ({
        targetName: 'ElfRogue',
        rawDamage: 20,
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

    describe('quickRollPlayerSave - Evasion', () => {
        it('applies own evasion: zero on success, half on failure, with a per-face Evasion ledger row; an incapacitated target never folds', async () => {
            deps.pendingSaves['prompt-1'] = makePending();
            deps.charactersRef.current = [{
                name: 'ElfRogue',
                computedStats: { evasionEffects: [{ saveType: 'DEX', source: 'Evasion' }] },
            }];
            mockCreatures({ name: 'ElfRogue', type: 'player', ac: 15, currentHp: 20, maxHp: 20 });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'ElfRogue', 'DEX', 15);
            expect(computeDamageAfterEvasion).toHaveBeenCalledWith(20, true, 'half', true);
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'ElfRogue', 0, ['fire'], { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                rollType: 'evasion',
                name: 'Evasion',
                targetName: 'ElfRogue',
                saveResult: 'success',
            }));

            queueSave({ success: false, roll: 8, total: 11 });
            deps.pendingSaves['prompt-2'] = makePending();
            await quickRollPlayerSave('prompt-2', 'ElfRogue', 'DEX', 15);
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', true);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'ElfRogue', 10, ['fire'], { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });
            // The failed fold logs its OWN row face (Class D row honesty: the
            // same evasion row class stamps saveResult from the actual save).
            expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({
                rollType: 'evasion',
                name: 'Evasion',
                targetName: 'ElfRogue',
                saveResult: 'failure',
            }));

            // Incapacitated target WITH its own matching Evasion: the gate blocks
            // the fold end-to-end — full 20 applied, no evasion row for it.
            mockRuntime({ 'Goblin|activeConditions': ['incapacitated'] });
            deps.pendingSaves['prompt-3'] = makePending({ targetName: 'Goblin' });
            deps.charactersRef.current = [{ name: 'Goblin', computedStats: { evasionEffects: [{ saveType: 'DEX', source: 'Evasion' }] } }];
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            await quickRollPlayerSave('prompt-3', 'Goblin', 'DEX', 15);
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', false);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Goblin', 20, ['fire'], { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });
            expect(deps.logEntry.mock.calls.filter(c => c[0].rollType === 'evasion' && c[0].targetName === 'Goblin')).toHaveLength(0);
        });

        it('evasion arms only on a matching save type AND a half-damage save — else full damage and no ledger row', async () => {
            deps.charactersRef.current = [{ name: 'Goblin', computedStats: { evasionEffects: [{ saveType: 'DEX', source: 'Evasion' }] } }];
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            queueSave({ success: false, roll: 8, total: 11 });
            const { quickRollPlayerSave } = createSaves(deps);

            // Save-type mismatch (DEX-only evasion, STR save): no fold, full 20.
            deps.pendingSaves['prompt-1'] = makePending({ targetName: 'Goblin', saveType: 'STR' });
            await quickRollPlayerSave('prompt-1', 'Goblin', 'STR', 15);
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', false);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Goblin', 20, ['fire'], expect.objectContaining({ attackerName: 'TestWizard' }));

            // dcSuccess 'none' (no half-damage face): evasion never arms even on
            // a type match — the row-honesty gate, not the damage math, is at stake.
            deps.pendingSaves['prompt-2'] = makePending({ targetName: 'Goblin', dcSuccess: 'none' });
            await quickRollPlayerSave('prompt-2', 'Goblin', 'DEX', 15);
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'none', false);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Goblin', 20, ['fire'], expect.objectContaining({ attackerName: 'TestWizard' }));

            // Neither face armed evasion → no evasion ledger row at all.
            expect(deps.logEntry.mock.calls.filter(c => c[0].rollType === 'evasion')).toHaveLength(0);
        });

        it('CLA-211: chooser-confirm folds ONLY ticked allies — unselected target and Skip pay full', async () => {
            deps.pendingSaves['prompt-1'] = makePending({ targetName: 'Goblin' });
            deps.pendingSaves['prompt-2'] = makePending({ targetName: 'UntickedAlly' });
            deps.pendingSaves['prompt-3'] = makePending({ targetName: 'Goblin' });
            deps.charactersRef.current = [
                { name: 'Bard', computedStats: { evasionEffects: [{ saveType: 'DEX', source: 'Leading Evasion', shareable: true, shareRange: 5 }] } },
                { name: 'Goblin' },
                { name: 'UntickedAlly' },
            ];
            queueSave({ success: false, roll: 8, total: 11 });
            mockCreatures(
                { name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 },
                { name: 'UntickedAlly', type: 'player', ac: 12, currentHp: 40, maxHp: 40 },
            );
            const { quickRollPlayerSave } = createSaves(deps);
            // GM ticks Goblin only → Goblin folds: half of 20 on the failed save.
            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15, { selectedAllies: new Set(['Goblin']) });
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', true);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Goblin', 10, ['fire'], expect.objectContaining({ attackerName: 'TestWizard' }));
            // fixpass#641: the ticked fold's ledger entry names the authored
            // feature 'Leading Evasion' (CLA-211, public/data/2024/classes.json)
            // — aligned with the prompt-save lane; revert → RED.
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                rollType: 'evasion',
                name: 'Leading Evasion',
                characterName: 'Goblin',
                targetName: 'Goblin',
            }));
            // Unticked control quick-roll → NO fold (full 20 on fail), the CLA-211 over-grant
            await quickRollPlayerSave('prompt-2', 'UntickedAlly', 'DEX', 15, { selectedAllies: new Set(['Goblin']) });
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', false);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'UntickedAlly', 20, ['fire'], expect.objectContaining({ attackerName: 'TestWizard' }));
            // Explicit Skip (declined) → no fold even for a previously ticked target
            await quickRollPlayerSave('prompt-3', 'Goblin', 'DEX', 15, { evasionDeclined: true });
            expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(20, false, 'half', false);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Goblin', 20, ['fire'], expect.objectContaining({ attackerName: 'TestWizard' }));
            // The ticked fold is the ONLY evasion ledger row — the unticked target
            // and the Skip both log none (checked after all three faces).
            expect(deps.logEntry.mock.calls.filter(c => c[0].rollType === 'evasion')).toHaveLength(1);
        });
    });

    describe('quickRollPlayerSave - Shield', () => {
        it('shield immunity zeroes Magic Missile only — other spells still take computeDamageAfterEvasion damage', async () => {
            mockRuntime({ 'Ally|activeBuffs': [{ effect: 'shield' }] });
            mockCreatures({ name: 'Ally', type: 'player', ac: 16, currentHp: 20, maxHp: 20 });
            deps.pendingSaves['prompt-1'] = makePending({ targetName: 'Ally', name: 'Magic Missile', formula: '4d4+2', rolls: [3, 2, 3, 2], modifier: 2, damageType: 'force' });
            const { quickRollPlayerSave } = createSaves(deps);

            await quickRollPlayerSave('prompt-1', 'Ally', 'DEX', 15);
            // Shield blocks before the roll: apply sees 0, and evasion was never in play.
            expect(computeDamageAfterEvasion).toHaveBeenCalledWith(20, true, 'half', false);
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally', 0, ['force'], { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });

            // Same shield, non-missile spell → normal halved save damage (20 → 10).
            deps.pendingSaves['prompt-2'] = makePending({ targetName: 'Ally' });
            await quickRollPlayerSave('prompt-2', 'Ally', 'DEX', 15);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.any(Object), 'Ally', 10, ['fire'], { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });
        });
    });

    describe('quickRollPlayerSave - Target Effects Disadvantage Rider', () => {
        it("disadvantage_on_next_save folds the matching target's roll and is consumed (neighbour stamp survives)", async () => {
            mockCreatures({ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 });
            const { quickRollPlayerSave } = createSaves(deps);
            const goblinStamp = { target: 'Goblin', effect: 'disadvantage_on_next_save' };
            const orcSurvivor = { target: 'Orc', effect: 'disadvantage_on_next_save' };
            const bucketWrites = () => setRuntimeValue.mock.calls.filter((call) => call[1] === 'targetEffects');

            // Matching stamp → disadvantaged roll; the stamp is consumed and the
            // bucket rewrite keeps the neighbour's stamp (drain-to-evict law).
            mockRuntime({ 'campaign|targetEffects': [goblinStamp, orcSurvivor] });
            deps.pendingSaves['prompt-1'] = makePending({ targetName: 'Goblin' });
            await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);
            expect(rollSaveForCreature).toHaveBeenLastCalledWith(expect.any(Object), 'DEX', 15, true, false);
            expect(bucketWrites()).toEqual([['campaign', 'targetEffects', [orcSurvivor], 'test-campaign']]);

            // No matching stamp → normal roll, and no bucket write (survivor untouched).
            mockRuntime({ 'campaign|targetEffects': [orcSurvivor] });
            deps.pendingSaves['prompt-2'] = makePending({ targetName: 'Goblin' });
            await quickRollPlayerSave('prompt-2', 'Goblin', 'DEX', 15);
            expect(rollSaveForCreature).toHaveBeenLastCalledWith(expect.any(Object), 'DEX', 15, false, false);
            expect(bucketWrites()).toHaveLength(1);
        });
    });
});