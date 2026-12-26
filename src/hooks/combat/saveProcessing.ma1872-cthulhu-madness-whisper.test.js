// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-15
// MA-1872: Cthulhu Madness Whisper — the saveProcessing adjudication of a
// DAMAGE+CLAUSE row (monsters.json cthulhu legendary_actions "Madness Whisper
// (Costs 2 Actions)": DC 24 Wisdom, 4d6 Psychic fail-full/success-none, plus
// the MA-0711/MA-1863 no_reactions te prose on save_effect; delegates_to
// Psychic Shatter removed).
// Owned elsewhere, NOT re-pinned here: the full-row data lock + modal
// transport (DC 24 WIS chip, cost-2 spend, no 6d10/Intelligence/Stunned
// mis-route, MA-1868 latch byte-inert) →
// MonsterCardModal.ma1872-cthulhu-madness-whisper.test.jsx; the no_reactions
// te/clock/grant-log MECHANISM (same clause, condition-only row) and its
// success face → saveProcessing.ma1863-behemoth-trumpet.test.js; the
// rounds:10 minute clock fork → saveProcessing.euphoria-breath.test.js.
// UNIQUE here — the damage+clause INTERACTION on the real row:
//   FAIL face — FULL 4d6 Psychic applied (dc_success none bites success only)
//     AND the prose grant still arms alongside it, victim-anchored, on the
//     /next turn/ rounds:2 fork.
//   SUCCESS face — dc_success none → ZERO damage (§63 half-leak closed) and
//     nothing granted.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];
const logEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 14, rolls: [5, 4, 3, 2], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

// NPC inline lane never opens a save prompt — static module stub suffices.
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: Promise.resolve({ success: true, roll: 20, total: 20, saveBonus: 0, rawRolls: [], mode: 'normal' }) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Cthulhu 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    // REAL dc_success semantics mirrored from applyDamage.js:99-138 (fail →
    // raw FULL; 'half' → floor; 'full' → raw; 'none'/else → ZERO).
    computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : dcSuccess === 'full' ? raw : 0),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : dcSuccess === 'full' ? total : 0),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';
import { parseSlowedClauses } from '../../components/encounter/MonsterCardHelpers.js';
import { extractConditionDurationNote } from '../../services/encounters/monsterAbilityUses.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const CTHULHU = 'Cthulhu 1';
const TARGET = 'Bandit 1';

// Find BY NAME (index-free, ma1863 convention) — the row the fix authored:
// save_dc 24 + dc_success 'none' + damage fields + the no_reactions prose.
const WHISPER = monstersData.find(m => m.index === 'cthulhu').legendary_actions
    .find(a => a.name.startsWith('Madness Whisper'));

const whisperContext = {
    saveDc: WHISPER.save_dc,
    saveType: WHISPER.save_type,
    attackerName: CTHULHU,
    actionName: WHISPER.name,
    dcSuccess: WHISPER.dc_success,
    autoDamageFormula: WHISPER.damage_dice_primary,
    autoDamageDamageType: WHISPER.damage_type_primary,
    autoDamageName: WHISPER.name,
    saveConditions: [],
    slowedClauses: parseSlowedClauses(WHISPER.save_effect),
    conditionDurationNote: extractConditionDurationNote(WHISPER.save_effect),
};

// EB-NPC inline lane (MA-0695/§211): dice rolled upstream by
// useLoggedDiceRollSaves, pre-stamped on context.effectiveD20 — DC 24 faces:
// nat 20 + 19 = 39 ≥ 24 ✓ | 5 + 0 = 5 ✗.
async function resolveSave(context, effectiveD20, bonus) {
    await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context: { ...context, effectiveD20, effectiveBonus: bonus },
        bonus,
        r1: effectiveD20,
        r2: effectiveD20,
        logEntry: (e) => logEntryLogs.push(e),
        setPopupHtml: vi.fn(),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
    logEntryLogs.length = 0;
});

describe('MA-1872 Cthulhu Madness Whisper save adjudication', () => {
    it('failed save: FULL 4d6 Psychic applied AND the no_reactions grant arms alongside (rounds:2 /next-turn/ clock)', async () => {
        await resolveSave({ ...whisperContext }, 5, 0);

        // damage leg: raw roll pays FULL on fail (dc_success none bites success only)
        expect(applyDamageToTarget).toHaveBeenCalled();
        const [, applyTarget, finalDamage, damageTypes] = applyDamageToTarget.mock.calls[0];
        expect(applyTarget).toBe(TARGET);
        expect(finalDamage).toBe(14);
        expect(damageTypes).toEqual(['Psychic']);
        const dmg = logEntryLogs.find(e => e.rollType === 'save-damage');
        expect(dmg).toMatchObject({ formula: '4d6', total: 14, saveResult: 'failure', damageType: 'Psychic' });

        // clause leg: the SAME row's prose grant still fires next to the
        // damage leg (mechanism byte-shape owned by ma1863; here the whisper
        // actionName threading + the /next turn/ rounds:2 duration fork)
        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: TARGET,
            effect: 'no_reactions',
            source: CTHULHU,
            duration: 'until_end_of_next_turn',
            actionName: 'Madness Whisper (Costs 2 Actions)',
        });
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: CTHULHU,
            targetName: TARGET,
            campaignName,
            rounds: 2,
        });
    });

    it('successful save: ZERO damage (dc_success none, §63 half-leak closed) + nothing granted', async () => {
        await resolveSave({ ...whisperContext }, 20, 19);

        expect(applyDamageToTarget).toHaveBeenCalled();
        const [, , finalDamage] = applyDamageToTarget.mock.calls[0];
        expect(finalDamage).toBe(0);
        const dmg = logEntryLogs.find(e => e.rollType === 'save-damage');
        expect(dmg).toMatchObject({ saveResult: 'success', total: 0, finalDamage: 0 });

        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
    });
});