// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 Q2) quick-roll
// save-lane seam of createSaves.quickRollPlayerSave: saving throws ARE d20
// rolls, so the lane consults consumeArmedRestoreBalance exactly like the
// attack lane's maybeCancelForcedMode seam (useLoggedDiceRollAttack.restore-
// balance.test.js) and folds the WHOLE save to a normal d20 when an armed
// holder consumes. All-or-nothing: BOTH mode flags clear on consumption (no
// partial effects); a consume miss leaves the computed mode standing (the
// reaction stays armed); a normal save is never consulted. The disadvantage
// stamp still fires on the save itself when the bucket empties (the lane's own
// drain-to-evict idiom — restore cancels the roll's mode, it never resurrects
// a spent stamp). Owned ELSEWHERE: the consume's campaign-log row + arming/
// range/blinded internals (restoreBalanceState.test.js); the stamp's plain
// consumption face (useLoggedDiceRollSaves.evasion.test.js); the manual-modal
// twin (SavePromptModal.restore-balance.test.jsx).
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

// deleteRuntimeKey rides the useRuntimeState mock: writeTargetEffectsBucket
// DELETEs the campaign targetEffects key outright when the last stamp drains.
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

vi.mock('../../services/combat/restoreBalanceState.js', () => ({
    consumeArmedRestoreBalance: vi.fn(async () => null),
    isRestoreBalanceArmed: vi.fn(() => false),
    armRestoreBalance: vi.fn(async () => {}),
    RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
    RESTORE_BALANCE_RANGE_FT: 60,
}));

import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { rollSaveForCreature, applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { deleteRuntimeKey, getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../services/combat/automation/automationService.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { createSaves } from './useLoggedDiceRollSaves.js';

describe('Restore Balance seam in quickRollPlayerSave (CLA-295, Q2)', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        logAndShow: vi.fn(),
        pendingSaves: {},
        charactersRef: { current: [] },
    };

    const GOBLIN = { name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 };
    const DISADVANTAGE_STAMP = { target: 'Goblin', effect: 'disadvantage_on_next_save' };
    const BEACON_ROW = { target: 'Goblin', effect: 'beacon_of_hope' };

    // The save-honest consult argument shape: campaign, live combat summary,
    // the ROLLER (the save target), the source name, rollType 'save' — the
    // attack lane's vocabulary for a saving throw.
    const EXPECTED_CONSUME_ARGS = ['test-campaign', { creatures: [GOBLIN] }, 'Goblin', 'Fireball', 'save'];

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

    beforeEach(() => {
        vi.clearAllMocks();
        deps.charactersRef.current = [];
        deps.pendingSaves = {};
        deps.logEntry.mockResolvedValue({ id: 'log-1' });
        getRuntimeValue.mockImplementation(() => null);
        setRuntimeValue.mockReturnValue(undefined);
        rollSaveForCreature.mockReturnValue({ success: true, roll: 15, total: 18, bonus: 3 });
        applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 5, damageReduced: false });
        hasIgnoreResistance.mockReturnValue(false);
        // clearAllMocks does not reset implementations — pin the no-holder default.
        consumeArmedRestoreBalance.mockResolvedValue(null);
    });

    // Key-based runtime mock — immune to the order/count of getRuntimeValue calls.
    function mockRuntime(overrides = {}) {
        getRuntimeValue.mockImplementation((name, key) => overrides[`${name}|${key}`] ?? null);
    }

    function queueSave(pendingOverrides = {}, bucket = null) {
        deps.pendingSaves['prompt-1'] = makePending(pendingOverrides);
        loadCombatSummary.mockResolvedValue({ creatures: [GOBLIN] });
        if (bucket) mockRuntime({ 'campaign|targetEffects': bucket });
    }

    // The affected-mode faces × the armed consume (attack-lane table idiom):
    // the disadvantage face rides the disadvantage_on_next_save stamp (DEX),
    // the advantage face the beacon_of_hope te (WIS-only). rollSaveForCreature
    // keeps the LOWER die when both flags are set, so EITHER flag means the
    // roll IS affected and the consult must fire.
    it.each([
        { face: 'disadvantage', saveType: 'DEX', pending: {}, bucket: [DISADVANTAGE_STAMP] },
        { face: 'advantage', saveType: 'WIS', pending: { saveType: 'WIS' }, bucket: [BEACON_ROW] },
    ])('$face save + armed holder ⇒ the WHOLE roll forces to normal', async ({ saveType, pending, bucket }) => {
        consumeArmedRestoreBalance.mockResolvedValue('AberrantSorcerer');
        queueSave(pending, bucket);
        const { quickRollPlayerSave } = createSaves(deps);

        await quickRollPlayerSave('prompt-1', 'Goblin', saveType, 15);

        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS);
        // All-or-nothing: both flags false — the standing computed mode
        // (true/false or false/true) is never what the roll receives.
        expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), saveType, 15, false, false);
    });

    // The ONLY reachable both-flags state: an EXPLICIT advantage prompt flag
    // (census order — the explicit flag outranks everything, even the
    // disadvantage stamp) + the stamp. A passive advantage source (beacon)
    // can NEVER pair with the stamp — hasDisadvantage cancels every passive
    // source — so a stamp+beacon fixture would silently re-run the
    // disadvantage-only path. This is the configuration that discriminates
    // the all-or-nothing law: a partial clear (one flag left standing) fails
    // here and passes nowhere else in the suite.
    it('explicit advantage flag + disadvantage stamp + armed holder ⇒ BOTH computed flags clear — no partial effects', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('AberrantSorcerer');
        queueSave({ advantage: true }, [DISADVANTAGE_STAMP]);
        const { quickRollPlayerSave } = createSaves(deps);

        await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);

        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS);
        // Both flags computed true (explicit advantage outranks the stamp);
        // consumption clears BOTH — the roll receives no partial mode.
        expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'DEX', 15, false, false);
    });

    it.each([
        { face: 'disadvantage', saveType: 'DEX', pending: {}, bucket: [DISADVANTAGE_STAMP], computed: [true, false] },
        { face: 'advantage', saveType: 'WIS', pending: { saveType: 'WIS' }, bucket: [BEACON_ROW], computed: [false, true] },
    ])('$face save + consume miss ⇒ the computed mode stands (reaction stays armed)', async ({ saveType, pending, bucket, computed }) => {
        consumeArmedRestoreBalance.mockResolvedValue(null);
        queueSave(pending, bucket);
        const { quickRollPlayerSave } = createSaves(deps);

        await quickRollPlayerSave('prompt-1', 'Goblin', saveType, 15);

        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS);
        expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), saveType, 15, computed[0], computed[1]);
    });

    it('disadvantaged save + armed holder ⇒ the spent stamp stays spent (drain-to-evict, mode cancelled)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('AberrantSorcerer');
        queueSave({}, [DISADVANTAGE_STAMP]);
        const { quickRollPlayerSave } = createSaves(deps);

        await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);

        // The stamp fires on the save itself (the lane's own idiom) and the
        // emptied bucket DELETEs the key — the reaction cancels the roll's
        // mode; it never resurrects a spent stamp.
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'DEX', 15, false, false);
    });

    it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
        queueSave();
        const { quickRollPlayerSave } = createSaves(deps);

        await quickRollPlayerSave('prompt-1', 'Goblin', 'DEX', 15);

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'DEX', 15, false, false);
    });
});
