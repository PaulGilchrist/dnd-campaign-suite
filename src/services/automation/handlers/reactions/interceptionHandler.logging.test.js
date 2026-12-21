// @maintained-by-ai 2026-10-16
// interceptionHandler sextet — lane: LOGGING (interceptionHandler.js, the one
// addEntry ability_use call on the success path — #10 removed the second).
//
// Six-lane seam map (each lane owns what it pins; do not duplicate across lanes):
//  - consumption:     isReactionSpent gate, stampInterceptionRound mark, latch release,
//                    no-side-effect guards, rounds:1 addExpiration (only expiration pin).
//  - .damage.test.js:         computeInterceptionReduction + bonus resolution,
//                              applyHealingToTarget amounts and skip paths, numeric popup pins.
//  - .description.test.js:  baseDescription + attackDetails popup text templates (full-line
//                              rendering incl. the heal note there — log vs popup split).
//  - .logging.test.js (THIS file): addEntry ability_use entries — strict full-object table
//                              for the ONE success log row including in-log amounts
//                              ('reduce damage by 11', 'healed 8 HP'), custom feature
//                              name in the row, and addEntry rejection handling (this
//                              file's own popup is only checked as "did not throw",
//                              envelope belongs to returnValue). #10 (owner ruling
//                              2026-12-20 — W-REACTION): the second 'Disadvantage
//                              imposed…' duration row was REMOVED with the te grant —
//                              the exactly-one-row census below pins the removal.
//  - .returnValue.test.js:    popup envelope shape and automation pass-through every path.
//  - .test.js (main):         early-return gates — no recent attack, shield/weapon, range.
//
// Fixture amounts (derived once, pinned once): roll 8 + proficiency 3 = reduction 11;
// original damage 8 → reduced 0, healed min(11, 8) = 8. Distinct inputs keep 'reduce by'
// and 'healed' amounts distinguishable in the strings.
//
// Deterministic: runtime/logService/dice/healing/range/rollback/expirations mocked
// (expirations mocked for isolation only — no pins here), pure handler — no churn expected.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

// Mocked for isolation only — addExpiration pins live in .consumption.test.js.
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as targetResolver from '../../common/targetResolver.js';

// ── Helpers ─────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const playerName = 'Paladin';
const defenderName = 'Rogue';
const attackerName = 'Goblin';

// Amounts: reduction = roll(8) + proficiency(3) = 11; heal = min(11, original 8) = 8.
const ROLL_TOTAL = 8;
const PROFICIENCY = 3;
const ORIGINAL_DAMAGE = 8;
const REDUCTION = 11;
const HEAL = 8;

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        proficiency: PROFICIENCY,
        inventory: { equipped: ['Shield'] },
        equipment: [{ name: 'Shield', armor_category: 'Shield' }],
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Interception',
        automation: {
            type: 'interception',
            trigger: 'ally_within_5ft_attacked',
            range: '5_ft',
            damageExpression: '1d10',
            damageType: '',
            damageBonusExpression: 'proficiency_bonus',
            requiresShield: true,
            casting_time: '1 reaction',
            hasAutomation: true,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function lastAttack() {
    return {
        // #803 rollType gate (ruling 2026-12-19 :1119): Interception is an
        // attack-only lane, so the canonical trigger fixture is an attack record.
        rollType: 'attack',
        attackerName,
        targetName: defenderName,
        d20: 15,
        bonus: 5,
        hit: true,
        targetAc: 16,
        primaryDamage: ORIGINAL_DAMAGE,
        rawDamage: ORIGINAL_DAMAGE,
        actualDamage: ORIGINAL_DAMAGE,
        damageTypes: ['slashing'],
    };
}

function mainLogEntry(featureName = 'Interception') {
    return {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        // #10 (owner ruling 2026-12-20 — W-REACTION): "impose Disadvantage and"
        // is gone with the te grant — the row claims only what the lane does
        // (damage reduction + heal). The second 'Disadvantage imposed…' row was
        // REMOVED with the grant (the log-row honesty family: no row may claim
        // an effect the handler no longer applies).
        description: `${playerName} used ${featureName} (Reaction) to reduce damage by ${REDUCTION} on ${attackerName}'s attack against ${defenderName}. ${defenderName} healed ${HEAL} HP.`,
        targetName: defenderName,
        timestamp: expect.any(Number),
    };
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler logging', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
        logService.addEntry.mockResolvedValue({});
        targetResolver.resolveMapPositions.mockResolvedValue({
            attackerPos: { x: 0, y: 0 },
            targetPos: { x: 1, y: 0 },
        });
        rangeCheck.isWithinRange.mockResolvedValue(true);
        damageUtils.getCombatContext.mockResolvedValue({
            players: [{ name: defenderName, hp: 50, maxHp: 50 }],
            lastAttack: lastAttack(),
        });
        damageRollback.findLastAttack.mockResolvedValue({
            attackEvent: lastAttack(),
            attackerName,
            targetName: defenderName,
            primaryDamage: ORIGINAL_DAMAGE,
            secondaryDamage: 0,
            totalDamage: ORIGINAL_DAMAGE,
            damageTypes: ['slashing'],
        });
        diceRoller.rollExpression.mockReturnValue({ total: ROLL_TOTAL, rolls: [ROLL_TOTAL], modifier: 0 });
    });

    describe('logging', () => {
        it('logs the main ability_use entry with exact shape and in-log amounts — exactly ONE row (#10 removed the second)', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenNthCalledWith(
                1,
                campaignName,
                mainLogEntry()
            );
        });

        it('logs no Disadvantage row — the #10 removal left no second line', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            const onlyRow = logService.addEntry.mock.calls[0][1];
            expect(onlyRow.description).not.toContain('Disadvantage');
        });

        it('uses the custom feature name in the log line', async () => {
            await handle(makeAction({ name: 'CustomIntercept' }), makePlayerStats(), campaignName, mapName);

            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenNthCalledWith(
                1,
                campaignName,
                mainLogEntry('CustomIntercept')
            );
        });

        it('completes without throwing when logService.addEntry rejects', async () => {
            const logError = new Error('Log service unavailable');
            logService.addEntry.mockRejectedValueOnce(logError);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            // The single log row was attempted; the .catch guard absorbed the rejection.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(result.type).toBe('popup');
        });
    });
});
