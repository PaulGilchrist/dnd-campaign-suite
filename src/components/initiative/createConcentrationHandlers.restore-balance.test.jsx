// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) seam of
// createConcentrationHandlers.handleRollConcentrationSave: the GM concentration
// roll is a direct d20 site, so the lane consults consumeArmedRestoreBalance
// exactly like the two #777 save lanes (useLoggedDiceRollSaves.restore-balance.
// test.js — the twin shape). #969/6.2 (owner ruling 2026-12-21): the collected
// advantage sources THREAD to the dice in this lane, so the consult gates on
// the EFFECTIVE forced mode — the breaker/te disadvantage OR an advantage-only
// save — and consumption clears BOTH the flag and the sources (B4-2: a consumed
// save never logs advantage/disadvantage). A plain save is never consulted.
// All-or-nothing: the consume owns the campaign-log row (restoreBalanceState.js
// addEntry); this lane stamps no second one. Owned ELSEWHERE: the
// arming/range/blinded internals (restoreBalanceState.test.js); the MA-0038 te
// attribution face (createConcentrationHandlers.te-disadvantage.test.jsx); the
// static-breaker/advantage census pins (createConcentrationHandlers.test.jsx).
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

    // Roller advantage sources (the 2024 War Caster face — unconditional;
    // #969/6.2 threads these to the dice).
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
        // All-or-nothing: both forced inputs clear — net-mode face: a plain d20.
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        // The log mode resolves from the EFFECTIVE flags — a consumed save never
        // logs 'disadvantage'.
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });

    // #969/6.2 flip: the sources now ride the dice, so consumption clears them
    // too (B4-2 all-or-nothing) — a consumed save is a plain d20 and logs
    // 'normal', never the old log-only 'advantage' presentation.
    it('breaker + advantage sources + armed holder ⇒ consumption clears the flag AND the sources — plain d20, mode normal', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        armStaticBreaker();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });

    // #969/6.2 flip: threading makes advantage a dice-forcing mode like
    // disadvantage — an advantage-only save IS consulted, and an armed holder
    // cancels it to a single normal d20.
    it('advantage-only save + armed holder ⇒ consults; consumption forces the roll to a plain d20', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });

    // #969/6.2 THE ruling face: an unconditional source rolled from the GM
    // tracker reaches the DICE (two dice, keep higher) and the log reflects it.
    it('advantage-only save + consume miss ⇒ the roll CARRIES the advantage and logs mode advantage', async () => {
        consumeArmedRestoreBalance.mockResolvedValue(null);
        giveAliceConcentration();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: true }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'advantage' }));
    });

    it('breaker disadvantage + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue(null);
        giveAliceConcentration();
        armStaticBreaker();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: true, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'disadvantage' }));
    });

    it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
        giveAliceConcentration();

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });
});