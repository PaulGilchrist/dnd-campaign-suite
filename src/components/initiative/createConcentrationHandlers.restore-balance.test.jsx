// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:32:39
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
// static-breaker/advantage census pins (createConcentrationHandlers.test.jsx —
// its restoreBalance mock is pinned inert; the consult gate lives HERE).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createConcentrationHandlers } from './createConcentrationHandlers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { rollConcentrationSave } from '../../services/combat/concentration/concentrationService.js';
import { logConcentrationSave } from '../../services/encounters/combatLoggingService.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { addEntry } from '../../services/ui/logService.js';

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

// Only consumeArmedRestoreBalance is imported from this module by the lane's
// graph (same factory shape as the parent .test.jsx pin).
vi.mock('../../services/combat/restoreBalanceState.js', () => ({
    consumeArmedRestoreBalance: vi.fn(async () => null),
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
        // clearAllMocks does not reset implementations — pin the no-holder (consume
        // miss) default; the armed case overrides it.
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

    // #969/6.2 THE cancel face: an armed holder cancels the save's forced mode.
    // The breaker+sources fixture is the strongest one — the single
    // `if (cancelledBy)` branch must clear BOTH the flag and the sources (B4-2
    // all-or-nothing), and the lane stamps no second campaign-log row (the
    // consume owns it — restoreBalanceState.js addEntry).
    it('forced save (breaker dis + advantage sources) + armed holder ⇒ consults and clears BOTH inputs — plain d20, mode normal, no second log row', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        giveAliceConcentration();
        armStaticBreaker();
        giveAliceAdvantageSources();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
        expect(addEntry).not.toHaveBeenCalled();
    });

    // #969/6.2: threading makes BOTH forced modes dice-forcing, so the consult
    // gates on either face — and a consume MISS leaves the computed mode
    // standing (the reaction stays armed). The adv-only case is also the pin
    // that an advantage-only save IS consulted (no breaker needed).
    it.each([
        {
            name: 'breaker disadvantage',
            setup: armStaticBreaker,
            roll: { disadvantage: true, advantage: false },
            mode: 'disadvantage',
        },
        {
            name: 'advantage-only save',
            setup: giveAliceAdvantageSources,
            roll: { disadvantage: false, advantage: true },
            mode: 'advantage',
        },
    ])('consume miss ⇒ $name: computed mode stands (roll + log), reaction stays armed', async ({ setup, roll, mode }) => {
        giveAliceConcentration();
        setup();

        await createHandlers().handleRollConcentrationSave('Alice');

        expectConsumeArgs();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining(roll));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode }));
    });

    it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
        giveAliceConcentration();

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
    });
});