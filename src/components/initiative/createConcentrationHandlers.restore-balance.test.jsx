// @maintained-by-ai 2026-12-19
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) seam of
// createConcentrationHandlers.handleRollConcentrationSave: the GM concentration
// roll is a direct d20 site, so the lane consults consumeArmedRestoreBalance
// exactly like the two #777 save lanes (useLoggedDiceRollSaves.restore-balance.
// test.js — the twin shape). The roll's ONLY dice-forcing flag is the breaker
// disadvantage — the roller's advantage sources never reach the dice in this
// lane (resolveSaveMode's flattening is the lane's pinned log presentation,
// createConcentrationHandlers.test.jsx), so the consult gates on the ONE flag
// the roll actually carries: an advantage-only concentration save is a plain
// d20 and NEVER spends the reaction. All-or-nothing: the flag clears on
// consumption, and the log mode resolves from the EFFECTIVE flag (a consumed
// save never logs 'disadvantage'). A plain save is never consulted. Owned
// ELSEWHERE: the consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js) — the consume owns the row, this lane stamps no
// second one; the MA-0038 te attribution face (createConcentrationHandlers.te-
// disadvantage.test.jsx); the static-breaker/advantage mode pins
// (createConcentrationHandlers.test.jsx).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createConcentrationHandlers } from './createConcentrationHandlers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { rollConcentrationSave } from '../../services/combat/concentration/concentrationService.js';
import { logConcentrationSave } from '../../services/encounters/combatLoggingService.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(),
    breakConcentration: vi.fn(),
    buildConcentrationPopup: vi.fn(),
    cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConcentrationSave: vi.fn(),
    logConditionEvent: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', () => ({
    getActiveTargetEffect: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/restoreBalanceState.js', () => ({
    consumeArmedRestoreBalance: vi.fn(async () => null),
    isRestoreBalanceArmed: vi.fn(() => false),
    armRestoreBalance: vi.fn(async () => {}),
    RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
    RESTORE_BALANCE_RANGE_FT: 60,
}));

describe('Restore Balance seam in handleRollConcentrationSave (CLA-295, BATCH-2)', () => {
    let combatSummary;
    let characters;
    let setConditionPopup;
    let setCombatSummary;

    // The save-honest consult argument shape: campaign, live combat summary, the
    // ROLLER, the save's identity ('Concentration' — the lane's own log names
    // the check that way), rollType 'save' — the #777 vocabulary (pinned by
    // expectConsumeArgs below against the live closure fixture).

    beforeEach(() => {
        vi.clearAllMocks();
        // Fresh fixtures per test — tests mutate these in place.
        combatSummary = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        };
        characters = [
            { name: 'Alice', saveModifiers: [], computedStats: {} },
            { name: 'Goblin', saveModifiers: [], computedStats: {} },
        ];
        setConditionPopup = vi.fn();
        setCombatSummary = vi.fn();
        getRuntimeValue.mockResolvedValue(null);
        rollConcentrationSave.mockResolvedValue({
            roll: 15, success: true, bonus: 2, bonusDetail: undefined,
            starryDragonFloor: false, displayRolls: [15],
        });
        // clearAllMocks does not reset implementations — pin the no-holder default.
        consumeArmedRestoreBalance.mockResolvedValue(null);
    });

    function createHandlers() {
        return createConcentrationHandlers({
            combatSummary,
            campaignName: 'test-campaign',
            characters,
            campaignNpcs: [],
            mapName: 'test-map',
            setConditionPopup,
            setCombatSummary,
        });
    }

    function giveAliceConcentration() {
        combatSummary.creatures[0].concentration = { spell: 'Fireball', dc: 13 };
    }

    // Static concentration_breaker on the last attacker (the base lane's fixture).
    function armStaticBreaker() {
        getRuntimeValue.mockImplementation((_scope, key) =>
            key === 'lastAttack' ? { attackerName: 'Goblin' } : null);
        characters[1].saveModifiers = [
            { condition: 'concentration_breaker', effect: 'disadvantage', source: 'Goblin' },
        ];
    }

    // Roller advantage sources (the base lane's pinned flattening: the log mode
    // says 'advantage' while the dice never carry it).
    function giveAliceAdvantageSources() {
        characters[0].saveModifiers = [
            { source: 'Bard', target: 'concentration_saving_throws', condition: 'bless', effect: 'advantage' },
        ];
    }

    function expectConsumeArgs() {
        // The live combat summary rides the closure fixture — same reference.
        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(
            'test-campaign', combatSummary, 'Alice', 'Concentration', 'save');
    }

    it('breaker disadvantage + armed holder ⇒ the WHOLE roll forces to normal (roll + mode)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        armStaticBreaker();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        // All-or-nothing: the roll's one forced flag clears — net-mode face: a plain d20.
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false }));
        // The log mode resolves from the EFFECTIVE flag — a consumed save never
        // logs 'disadvantage'.
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });

    it('breaker + advantage sources + armed holder ⇒ the flag clears; the mode keeps the lane\'s pinned flattening', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        armStaticBreaker();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false }));
        // resolveSaveMode(false, sources) → 'advantage' — the lane's EXISTING
        // presentation for advantage-source saves (the dice never carry the
        // advantage either way; base-lane pin). The consume changes the DICE,
        // not the lane's mode vocabulary.
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'advantage' }));
    });

    // The gate doctrine: an advantage-only concentration save is a PLAIN d20 in
    // this lane (the advantage sources never reach the dice) — the reaction is
    // never spent on an unaffected roll.
    it('advantage-only save + armed holder ⇒ never consults — the roll is already a plain d20', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'advantage' }));
    });

    it('breaker disadvantage + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue(null);
        giveAliceConcentration();
        armStaticBreaker();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: true }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'disadvantage' }));
    });

    it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
        giveAliceConcentration();

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });
});