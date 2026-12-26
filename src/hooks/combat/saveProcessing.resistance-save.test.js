// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// #57 (owner ruling 2026-12-20 — B1-3 parity): the 2014 Resistance armed
// d4-to-one-save folds at the INLINE NPC save-chip seam (processNpcSave).
// B1-3's SavePromptModal seam was the ONLY consumer of
// consumeResistanceSaveBonus; this seam and the quick-roll seam
// (useLoggedDiceRollSaves.test.js — '#57' describe) now consume the armed row
// exactly as Bless folds here. The once-then-ends lifecycle itself (roll the
// d4, strip the te, end the caster's Resistance concentration, log) is owned
// by resistanceHandler.test.js — this file pins ONLY the seam wiring: the
// armed bonus lands in saveTotal (and can flip the DC adjudication), unarmed
// is byte-inert zero. Harness twin: saveProcessing.ma1352-ability-save-disadv
// .test.js (same seam, same mock census + the resistanceHandler seam mock).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: () => ({ total: 5, rolls: [5], modifier: 0 }),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: () => Promise.resolve(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Cleric 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

// normalizeSaveType mirrors the REAL full-word→abbr map (the ma1352 twin's
// lowercase mock would make the consume-call assertion vacuous).
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => {
        if (!t) return '';
        const map = { STRENGTH: 'STR', DEXTERITY: 'DEX', CONSTITUTION: 'CON', INTELLIGENCE: 'INT', WISDOM: 'WIS', CHARISMA: 'CHA' };
        const upper = String(t).toUpperCase();
        return map[upper] || upper;
    },
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: async (_cs, _t, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
}));

// #57: the consumer seam is mocked — the once-then-ends lifecycle is owned by
// resistanceHandler.test.js; this file pins the seam wiring only.
const consumeResistanceSaveBonus = vi.fn(() => ({ bonus: 0, applied: false }));
vi.mock('../../services/automation/handlers/buffs/resistanceHandler.js', () => ({
    consumeResistanceSaveBonus: (...args) => consumeResistanceSaveBonus(...args),
}));

import { processSaveRoll } from './saveProcessing.js';

const campaignName = 'test-campaign';
const TARGET = 'Bandit 1';

// Fixed DC-chip context (ma1352 twin shape): save_type full word, DC 13.
async function resolveNpcSave(r1, r2) {
    const logEntry = vi.fn();
    const result = await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context: {
            saveDc: 13,
            saveType: 'Dexterity',
            attackerName: 'Goblin 1',
            actionName: 'Fire Bolt',
            dcSuccess: 'none',
            autoDamageFormula: '1d10',
            autoDamageDamageType: 'Fire',
            saveConditions: [],
            effectiveBonus: 0,
            effectiveD20: r1,
        },
        bonus: 0,
        r1,
        r2,
        logEntry,
        setPopupHtml: vi.fn(),
    });
    return result;
}

beforeEach(() => {
    vi.clearAllMocks();
    consumeResistanceSaveBonus.mockReturnValue({ bonus: 0, applied: false });
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('#57 Resistance d4 fold at the inline NPC save seam (B1-3 parity)', () => {
    it('armed d4 folds into saveTotal — consumed with the target name + normalized save type', async () => {
        consumeResistanceSaveBonus.mockReturnValue({ bonus: 4, applied: true });

        const result = await resolveNpcSave(10, 15);

        // effectiveD20 10 + bonus 0 + the armed d4 4 = 14 ≥ DC 13 — the fold
        // can flip the DC adjudication, exactly as the modal seam's does.
        expect(result.saveTotal).toBe(14);
        expect(result.saveSuccess).toBe(true);
        expect(consumeResistanceSaveBonus).toHaveBeenCalledWith(TARGET, campaignName, { saveType: 'DEX' });
    });

    it('unarmed: byte-inert zero — saveTotal is the plain roll, the DC verdict unchanged', async () => {
        const result = await resolveNpcSave(10, 15);

        expect(result.saveTotal).toBe(10);
        expect(result.saveSuccess).toBe(false); // 10 < 13
        // No consume-call pin here on purpose: the unarmed consume call has no
        // observable effect at this seam (sibling quick-roll ruling,
        // useLoggedDiceRollSaves.test.js '#57' comment), and the armed test's
        // saveTotal === 14 already fails RED on a double fold (would be 18).
    });
});
