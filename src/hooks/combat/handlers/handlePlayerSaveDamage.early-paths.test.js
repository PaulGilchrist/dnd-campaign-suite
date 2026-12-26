// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Guard/early-return coverage for handlePlayerSaveDamage at the DIRECT handler
// seam: the player-target resolution guard (one case per guard disjunct —
// unresolvable target; resolved non-player target) and the #52-family
// null/empty character-list loud refusals (Contact Patron + Careful Spell
// forced-success — one parameterized test over both lanes). These are the seams
// where the handler must touch NOTHING: the guard's undefined return lets the
// wrapper fall through to plain damage; the refusal's truthy return stops the
// lane so the wrapper cannot fall through to unadjudicated plain damage.
// The careful-spell not-in-ally-list bail-out is pinned here only for its
// interaction with the characters-list refusal (the ally gate must precede it);
// the bail-out's plain fall-through contract is asserted more strongly at the
// wrapper seam in ../useLoggedDiceRollDamage.careful-spell.test.js. Positive
// careful/contact-patron application, popup honesty (#652), invisibility seams,
// pending-save payloads, advantage/disadvantage and logging legs live in the
// sibling handlePlayerSaveDamage.*.test.js files.

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    // Real buffToggle/deathWardHandler modules import setRuntimeValue from here.
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

// Consumers: handlePlayerSaveDamage + damageHandlerUtils — keep every named export.
vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    evaluateAutoExpression: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

// Consumer: damageHandlerUtils (applyMinDamageAdjustment only).
vi.mock('../../loggedDiceRollUtils.js', () => ({
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
}));

vi.mock('../../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
    getHolyAuraTargets: vi.fn(() => []),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

// Consumer: real deathWardHandler module.
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success) => (success ? 0 : total)),
    applyDamageToTarget: vi.fn(),
}));

// Must return an object — resolveTargetSaveContext reads its fields before the guards.
vi.mock('../../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({
        restoreBalance: false,
        autoRerollForSaves: false,
        autoRerollBonus: null,
        autoRerollCondition: null,
        saveAdvantageCount: 0,
        saveAdvantageAbilities: null,
    })),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/combat/auras/pendingSaveRegistry.js', () => ({
    registerPendingSavePrompt: vi.fn(),
}));

vi.mock('../../../services/combat/auras/pendingPopupRegistry.js', () => ({
    registerPendingPopupSetter: vi.fn(),
}));

vi.mock('../../useAllySelection.js', () => ({
    getAllyList: vi.fn(() => []),
}));

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { getAllyList } from '../../useAllySelection.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../services/rules/combat/applyDamage.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';

describe('handlePlayerSaveDamage - early returns', () => {
    const makeDeps = () => ({
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestWizard' }],
        charactersRef: { current: [] },
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    });

    const invoke = (handler, context, combatSummary, overrides = {}) => handler({
        name: 'Fire Bolt', formula: '1d10', total: 5, rolls: [6], modifier: 0,
        context, adjustedTotal: 5, combatSummary, displayRolls: [6], ...overrides,
    });

    const expectUntouched = (deps) => {
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(computeDamageAfterSave).not.toHaveBeenCalled();
        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(deps.setPopupHtml).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalled();
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    // The ONE target guard (handlePlayerSaveDamage.js:344 `if (!target ||
    // target.type !== 'player') return;`) has two disjuncts — one case each:
    // findTargetByContext resolving no creature (the name-match case exercises
    // the real resolution machinery: summary → creatures → find → null), and a
    // resolved non-player target. Its sole production caller
    // (useLoggedDiceRollDamage.js:143-152) pre-filters by name and type, so
    // this pins the exported factory's standalone contract: a falsy return
    // (the wrapper falls through to plain damage) + nothing touched. Mutant:
    // drop either half of the guard → the matching case REDs (undefined return
    // + expectUntouched).
    it.each([
        { title: 'the target name matches no creature', targetName: 'TestWizard', combatSummary: { creatures: [{ name: 'SomeoneElse', type: 'player' }] } },
        { title: 'the resolved target is not a player', targetName: 'Goblin', combatSummary: { creatures: [{ name: 'Goblin', type: 'npc' }] } },
    ])('early-returns undefined, touching nothing, when $title', async ({ targetName, combatSummary }) => {
        const deps = makeDeps();
        const handler = createPlayerSaveDamageHandler(deps);
        const context = { saveDc: 11, saveType: 'DEX', dcSuccess: 'half', damageType: 'Fire', targetName };

        expect(await invoke(handler, context, combatSummary)).toBeUndefined();
        expectUntouched(deps);
    });

    // #52 (owner-adjudicated — Class-A no-fallback shape) and its Class-C
    // family extension: the Contact Patron and Careful Spell forced-success
    // lanes hand the party list to the engine's player branch
    // (findPlayerStatsForTarget, applyDamage.js — TypeErrors on a null/empty
    // list; the crash face #897 closed for Contact Patron, mirrored here for
    // Careful Spell). Each lane must REFUSE loudly: zero writes, no engine
    // call, no throw. The truthy return stops the lane — a falsy return would
    // fall through the wrapper to plainDamageHandler (unadjudicated damage, a
    // write). Mutant: drop either guard → the engine call fires (expectUntouched
    // RED); drop the console.error → the loud-refusal pin REDs; return falsy →
    // the lane-stop pin REDs.
    it.each([
        {
            lane: 'Contact Patron',
            name: 'Contact Other Plane',
            context: {
                saveDc: 15,
                saveType: 'INT',
                dcSuccess: 'half',
                damageType: 'psychic',
                targetName: 'TestWizard',
                playerStats: { automation: { passives: [{ type: 'passive_rule', effect: 'contact_patron_auto_save' }] } },
            },
        },
        {
            lane: 'Careful Spell',
            name: 'Fire Bolt',
            allyList: ['Ally1'],
            context: { saveDc: 11, saveType: 'DEX', dcSuccess: 'half', damageType: 'Fire', targetName: 'Ally1', metamagicCareful: true },
        },
    ])('refuses the $lane forced-success loudly on a null/empty character list — zero writes, no engine call, no throw (#52 family)', async ({ lane, name, context, allyList }) => {
        if (allyList) getAllyList.mockReturnValue(allyList);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        for (const characters of [null, [], undefined]) {
            const deps = makeDeps();
            deps.characters = characters;
            const handler = createPlayerSaveDamageHandler(deps);

            const result = await invoke(handler, context, { creatures: [{ name: context.targetName, type: 'player' }] }, { name });

            expect(result).toBe(true);
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(`${lane} forced-success REFUSED`));
            expectUntouched(deps);
        }
        errSpy.mockRestore();
    });

    // The Careful Spell lane's TWO early exits must stay in source order —
    // ally gate BEFORE the characters-list refusal (handlePlayerSaveDamage.js
    // :148-153): a careful spell at a NON-ALLY falls through to plain damage
    // (undefined return) even when the party list is missing. The characters
    // refusal must not preempt the bail-out — a swapped guard would lane-stop
    // the hit and silently deal the non-ally NO damage. Mutant: swap the two
    // guards → result becomes true + the refusal console.error fires → both
    // pins RED.
    it('lets the ally bail-out precede the characters-list refusal — a careful spell at a non-ally falls through even with a missing party list', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getAllyList.mockReturnValue(['Ally1']);
        const deps = makeDeps();
        deps.characters = null;
        const handler = createPlayerSaveDamageHandler(deps);
        const context = { saveDc: 11, saveType: 'DEX', dcSuccess: 'half', damageType: 'Fire', targetName: 'Stranger', metamagicCareful: true };

        const result = await invoke(handler, context, { creatures: [{ name: 'Stranger', type: 'player' }] });

        expect(result).toBeUndefined();
        expect(errSpy).not.toHaveBeenCalled();
        expectUntouched(deps);
        errSpy.mockRestore();
    });
});