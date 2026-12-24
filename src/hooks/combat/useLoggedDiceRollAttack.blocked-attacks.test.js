// @maintained-by-ai 2026-12-13
// Owns the blocked-attack lane of createLogAndShow: the real attackBlockers.js
// unblockers (popup + log content, roll aborted), attacker-side Sanctuary end,
// Compelled Duel expiry, Resilient Sphere auto-miss, and the starryDragon.js
// roll-matching logic (imported at the source module — starryDragon.js has no
// suite of its own, and its re-export via useLoggedDiceRollAttack.js has no
// production consumers). cannotAct / isWithinRange gates do NOT live in this
// lane — they are owned by canTakeAction.js / rangeCheck.js and their own
// suites. Sibling lane files neuter ./attackBlockers.js and
// ./handlers/sanctuarySave.js in their mocks, so nothing else exercises these
// paths for real. The sixth BLOCKERS entry (Wind Walk) is owned directly by
// attackBlockers.wind-walk.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
    DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    findCreatureByName: vi.fn(() => null),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
    clearHuntersMarkConcentration: vi.fn(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(),
    markAttackerTriggeredMajesty: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    getSlowAcPenalty: () => 0,
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(),
    getShieldOfFaithAcBonus: vi.fn(),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/automation/handlers/spells/forcecageHandler.js', () => ({
    isForcecageBlocked: vi.fn(),
    gateForcecageTeleportAttempt: vi.fn(async () => null),
}));

vi.mock('../../services/automation/handlers/spells/mazeHandler.js', () => ({
    isMazeBlocked: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/banishmentHandler.js', () => ({
    isBanishmentBlocked: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/imprisonmentHandler.js', () => ({
    isImprisonmentBlocked: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/prismaticSprayHandler.js', () => ({
    isPrismaticSprayBlocked: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/sanctuaryHandler.js', () => ({
    endSanctuary: vi.fn(),
}));

// S315: the spell-invisibility ender is a pre-phase seam call — spy-only, the
// real module is latch-gated (invisibilityService.test.js owns its body).
vi.mock('../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/automation/common/damageRollback.js', () => ({
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/compelledDuelHandler.js', () => ({
    checkCompelledDuelAttackExpiry: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getManeuversForRules: vi.fn(),
}));

import { rollD20 } from '../../services/dice/diceRoller.js';
import utils from '../../services/ui/utils.js';
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import {
    isUnbreakableMajestyActive,
    hasAttackerTriggeredMajesty,
} from '../../services/combat/auras/unbreakableMajesty.js';
import {
    getShieldAcBonus,
    getShieldOfFaithAcBonus,
    applyMinDamageAdjustment,
} from './loggedDiceRollUtils.js';
import { isResilientSphereActive } from '../../services/combat/automation/automationPassives.js';
import { hasStarryDragonActive, starryDragonAppliesToRoll } from './starryDragon.js';
import {
    createLogAndShow,
} from './useLoggedDiceRollAttack.js';
import { isForcecageBlocked } from '../../services/automation/handlers/spells/forcecageHandler.js';
import { isMazeBlocked } from '../../services/automation/handlers/spells/mazeHandler.js';
import { isBanishmentBlocked } from '../../services/automation/handlers/spells/banishmentHandler.js';
import { isImprisonmentBlocked } from '../../services/automation/handlers/spells/imprisonmentHandler.js';
import { isPrismaticSprayBlocked } from '../../services/automation/handlers/spells/prismaticSprayHandler.js';
import { endSanctuary } from '../../services/automation/handlers/spells/sanctuaryHandler.js';
import { endInvisibilityOnHostileAction } from '../../services/rules/features/invisibilityService.js';
import { checkCompelledDuelAttackExpiry } from '../../services/automation/handlers/spells/compelledDuelHandler.js';
import { addEntry } from '../../services/ui/logService.js';

const deps = {
    characterName: 'TestFighter',
    campaignName: 'test-campaign',
    characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
    setPopupHtml: vi.fn(),
    logEntry: vi.fn(),
    autoDamageSourceRef: { current: null },
};

// Every attack blocker: an enclosed creature makes the attack impossible
// ("No attack, spell, or effect can pass through"), per attackBlockers.js.
const blockerTests = [
    { handler: isForcecageBlocked, name: 'Forcecage' },
    { handler: isMazeBlocked, name: 'Maze' },
    { handler: isBanishmentBlocked, name: 'Banishment' },
    { handler: isImprisonmentBlocked, name: 'Imprisonment' },
    { handler: isPrismaticSprayBlocked, name: 'Prismatic Spray' },
];

beforeEach(() => {
    vi.clearAllMocks();
    rollD20.mockReturnValue(15);
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
    loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 12 }] });
    isUnbreakableMajestyActive.mockReturnValue(false);
    hasAttackerTriggeredMajesty.mockReturnValue(false);
    getRuntimeValue.mockReturnValue(null);
    getShieldAcBonus.mockReturnValue(0);
    getShieldOfFaithAcBonus.mockReturnValue(0);
    applyMinDamageAdjustment.mockImplementation((d) => d);
    utils.getName.mockImplementation((n) => n);
    isForcecageBlocked.mockReturnValue(false);
    isMazeBlocked.mockReturnValue(false);
    isBanishmentBlocked.mockReturnValue(false);
    isImprisonmentBlocked.mockReturnValue(false);
    isPrismaticSprayBlocked.mockReturnValue(false);
    isResilientSphereActive.mockReturnValue(false);
    checkCompelledDuelAttackExpiry.mockReturnValue(null);
});

describe('createLogAndShow - attack blockers (real attackBlockers.js)', () => {
    // One census test for all five BLOCKERS-table entries: every handler is
    // wired identically (check → popup + log row + abort), so five near-copies
    // add no confidence. Each round enables exactly one blocker.
    it('every blocker shows popup, logs, and aborts the roll; first match wins', async () => {
        for (const { handler } of blockerTests) {
            handler.mockReturnValue(true);
            await createLogAndShow(deps)('Longsword', 5, 'attack', {
                targetName: 'Goblin',
                attackerName: 'TestFighter',
            });
            handler.mockReturnValue(false);
        }

        // Each round produced exactly one popup and one log row, named per blocker.
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(blockerTests.length);
        expect(addEntry).toHaveBeenCalledTimes(blockerTests.length);
        for (const { handler, name } of blockerTests) {
            expect(handler).toHaveBeenCalledWith('TestFighter', 'Goblin', 'test-campaign');
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                type: 'automation_info',
                name,
                description: expect.stringContaining(`blocked by ${name}`),
            }));
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'info',
                text: expect.stringContaining(`blocked by ${name}`),
            }));
        }
        // Blocked = the roll never happens (zero-write census across all rounds).
        expect(rollD20).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalled();

        // Short-circuit: with two blockers armed at once, only the first
        // BLOCKERS entry (Forcecage) renders its popup/log — the roll stays dead.
        isForcecageBlocked.mockReturnValue(true);
        isMazeBlocked.mockReturnValue(true);
        await createLogAndShow(deps)('Longsword', 5, 'attack', {
            targetName: 'Goblin',
            attackerName: 'TestFighter',
        });
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(blockerTests.length + 1);
        expect(addEntry).toHaveBeenCalledTimes(blockerTests.length + 1);
        expect(deps.setPopupHtml).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Forcecage' }));
        expect(rollD20).not.toHaveBeenCalled();
    });

    it('proceeds with a normal d20 attack when no blocker fires', async () => {
        await createLogAndShow(deps)('Longsword', 5, 'attack', {
            targetName: 'Goblin',
            attackerName: 'TestFighter',
        });

        expect(rollD20).toHaveBeenCalled();
        expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ type: 'd20' }));
        // Exactly one roll row, no blocker info row.
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ type: 'roll', hit: true }));
        expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            text: expect.stringContaining('blocked by'),
        }));
    });
});

describe('createLogAndShow - sanctuary', () => {
    it('ends the attacker\'s own Sanctuary when they make an attack, and the roll proceeds', async () => {
        // No context.attackerName: exercises the characterName fallback too.
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ effect: 'sanctuary', target: 'TestFighter', source: 'Cleric' }];
            }
            return null;
        });
        await createLogAndShow(deps)('Longsword', 5, 'attack', { targetName: 'Goblin' });

        expect(endSanctuary).toHaveBeenCalledTimes(1);
        expect(endSanctuary).toHaveBeenCalledWith(
            'Cleric',
            'TestFighter',
            'test-campaign',
            expect.stringContaining('made an attack'),
        );
        // Self-targeted Sanctuary does not gate the roll — the attack proceeds.
        expect(rollD20).toHaveBeenCalled();
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
    });

    it('leaves a Sanctuary on another creature untouched by my attack', async () => {
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ effect: 'sanctuary', target: 'SomeoneElse', source: 'Cleric' }];
            }
            return null;
        });
        await createLogAndShow(deps)('Longsword', 5, 'attack', { targetName: 'Goblin' });

        expect(endSanctuary).not.toHaveBeenCalled();
        expect(rollD20).toHaveBeenCalled();
    });
});

describe('createLogAndShow - Invisibility spell ender (S315)', () => {
    // The bare attack-roll seam ends the Invisibility spell: 2014 PHB p.254
    // "The spell ends for a target that attacks or casts a spell" + 2024 PHB
    // "ends early immediately after the target makes an attack roll" — a MISS
    // still ends it (the ender fires pre-roll). The seam is the common door for
    // every attack press (sheet presses — which also carry the press-time ender
    // at useCharActionsAttackHandlers.js:150 — monster chips, reactions/OA,
    // automation), so the spell ender is pinned here beside the Sanctuary end.
    it('ends the attacker\'s Invisibility on the attack roll, roll proceeds', async () => {
        await createLogAndShow(deps)('Longsword', 5, 'attack', {
            targetName: 'Goblin',
            attackerName: 'TestFighter',
        });

        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestFighter', 'test-campaign');
        expect(rollD20).toHaveBeenCalled();
    });

    it('falls back to characterName when the context carries no attackerName', async () => {
        await createLogAndShow(deps)('Longsword', 5, 'attack', { targetName: 'Goblin' });

        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestFighter', 'test-campaign');
    });

    it('ends Invisibility even on a miss — the ender fires before the roll resolves', async () => {
        rollD20.mockReturnValue(1); // natural 1 → auto-miss face
        await createLogAndShow(deps)('Longsword', 5, 'attack', {
            targetName: 'Goblin',
            attackerName: 'TestFighter',
        });

        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestFighter', 'test-campaign');
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ hit: false }));
    });

    it('never runs for non-attack rolls', async () => {
        await createLogAndShow(deps)('Athletics', 3, 'check', {});

        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    });
});

describe('createLogAndShow - Compelled Duel attack expiry', () => {
    // Own lane: the main .test.js mocks this handler but only exercises
    // Taunting Step gating — no sibling pins the expiry-popup transport.
    it('shows the expiry popup when the caster attacks a non-duel target, roll still proceeds', async () => {
        const popup = { type: 'automation_info', name: 'Compelled Duel', description: 'Effect ended' };
        checkCompelledDuelAttackExpiry.mockReturnValue(popup);
        await createLogAndShow(deps)('Longsword', 5, 'attack', { targetName: 'Goblin' });

        expect(checkCompelledDuelAttackExpiry).toHaveBeenCalledTimes(1);
        expect(checkCompelledDuelAttackExpiry).toHaveBeenCalledWith('TestFighter', 'Goblin', 'test-campaign');
        expect(deps.setPopupHtml).toHaveBeenCalledWith(popup);
        // Expiry is advisory only — the attack itself is not blocked.
        expect(rollD20).toHaveBeenCalled();
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
    });

    it('never runs for non-attack rolls: no duel consultation, no Sanctuary end', async () => {
        // Arm Sanctuary on the attacker: the attack-only pre-phase gate
        // (useLoggedDiceRollAttack.js runAttackPrePhase) must keep a check
        // roll from ending it — and from consulting duel expiry either.
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ effect: 'sanctuary', target: 'TestFighter', source: 'Cleric' }];
            }
            return null;
        });
        await createLogAndShow(deps)('Athletics', 3, 'check', {});

        expect(checkCompelledDuelAttackExpiry).not.toHaveBeenCalled();
        expect(endSanctuary).not.toHaveBeenCalled();
        // The check itself still resolves.
        expect(rollD20).toHaveBeenCalled();
    });
});

describe('createLogAndShow - Resilient Sphere auto-miss', () => {
    // resolveResilientSphereAutoMiss: enclosed attacker OR enclosed target ⇒ auto-miss.
    // Seam-only owner: every d20RollComputation sibling injects () => false.
    it.each([
        ['attacker', () => (name) => name === 'TestFighter'],
        ['target', () => (name) => name === 'Goblin'],
    ])('auto-misses when the %s is enclosed, with barrier notice', async (_who, implFactory) => {
        isResilientSphereActive.mockImplementation(implFactory());
        const context = { targetName: 'Goblin', attackerName: 'TestFighter' };
        await createLogAndShow(deps)('Longsword', 5, 'attack', context);

        // Both parties are probed with the campaign name.
        expect(isResilientSphereActive).toHaveBeenCalledWith('TestFighter', 'test-campaign');
        expect(isResilientSphereActive).toHaveBeenCalledWith('Goblin', 'test-campaign');
        // The roll still happens — it is forced to miss, not aborted.
        expect(rollD20).toHaveBeenCalled();
        expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ isAutoMiss: true }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ isAutoMiss: true }));
        expect(context.notice).toBe('Attack blocked by Resilient Sphere — nothing can pass through the barrier.');
    });

    it('does not auto-miss when nobody is enclosed', async () => {
        const context = { targetName: 'Goblin', attackerName: 'TestFighter' };
        await createLogAndShow(deps)('Longsword', 5, 'attack', context);

        expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.not.objectContaining({ isAutoMiss: true }));
        expect(context.notice).toBeUndefined();
    });
});

describe('hasStarryDragonActive', () => {
    it('returns true only for an active Starry Form: Dragon buff', () => {
        getRuntimeValue.mockReturnValue([{ name: 'Starry Form', constellation: 'Dragon' }]);
        expect(hasStarryDragonActive('TestWizard', 'test-campaign')).toBe(true);
        // Campaign name must ride the store read.
        expect(getRuntimeValue).toHaveBeenLastCalledWith('TestWizard', 'activeBuffs', 'test-campaign');

        getRuntimeValue.mockReturnValue([{ name: 'Starry Form', constellation: 'Wyrm' }]);
        expect(hasStarryDragonActive('TestWizard', 'test-campaign')).toBe(false);

        getRuntimeValue.mockReturnValue(null);
        expect(hasStarryDragonActive('TestWizard', 'test-campaign')).toBe(false);
    });
});

describe('starryDragonAppliesToRoll', () => {
    it('applies to CON saves and INT/WIS ability checks and skills', () => {
        expect(starryDragonAppliesToRoll('Constitution', 'save')).toBe(true);
        expect(starryDragonAppliesToRoll('CONSTITUTION', 'save')).toBe(true);
        expect(starryDragonAppliesToRoll('CON', 'save')).toBe(true);
        expect(starryDragonAppliesToRoll('Intelligence', 'check')).toBe(true);
        expect(starryDragonAppliesToRoll('Intellect', 'check')).toBe(true);
        expect(starryDragonAppliesToRoll('INT', 'check')).toBe(true);
        expect(starryDragonAppliesToRoll('Wisdom', 'check')).toBe(true);
        expect(starryDragonAppliesToRoll('WIS', 'check')).toBe(true);
        for (const skill of ['Arcana', 'History', 'Investigation', 'Nature', 'Religion',
            'Animal Handling', 'Insight', 'Medicine', 'Perception', 'Survival']) {
            expect(starryDragonAppliesToRoll(skill, 'skill')).toBe(true);
        }
    });

    it('does not apply to other saves, checks, skills, or attack rolls', () => {
        expect(starryDragonAppliesToRoll('Dexterity', 'save')).toBe(false);
        expect(starryDragonAppliesToRoll('DEX', 'save')).toBe(false);
        expect(starryDragonAppliesToRoll('Stealth', 'skill')).toBe(false);
        expect(starryDragonAppliesToRoll('Acrobatics', 'check')).toBe(false);
        expect(starryDragonAppliesToRoll('Constitution', 'attack')).toBe(false);
    });
});
