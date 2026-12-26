// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// interceptionHandler — lane: LOGGING (the one addEntry ability_use call on the
// success path; every refusal lane's '<feature>_refused' row is pinned in its own
// gate file — main/consumption — and the #10 removal absence census lives in
// .targetEffects.test.js. Do not duplicate those here.)
//
// This file pins:
//  1. the success ability_use row — strict full-object table incl. in-log amounts
//     ('reduce damage by 11', 'healed 8 HP'), for the default AND a custom feature
//     name (the name interpolates into abilityName + description; a hardcoded name
//     would fail the custom case). times(1) + the exact description string together
//     subsume the old "no second Disadvantage row" check (#10 owner ruling
//     2026-12-20 — W-REACTION: the row claims only damage reduction + heal).
//  2. addEntry rejection absorption — the fire-and-forget .catch guard must
//     swallow the failure (handler still returns the committed-use popup) AND
//     report it loudly (console.error, no-fallback law). The popup envelope
//     shape is .returnValue.test.js's lane; only "did not throw" is checked here.
//
// Fixture amounts (derived once, pinned once): roll 8 + proficiency 3 = reduction 11;
// original damage 8 → reduced 0, healed min(11, 8) = 8. Distinct inputs keep 'reduce by'
// and 'healed' amounts distinguishable in the strings.
//
// Deterministic: runtime/logService/dice/healing/range/rollback mocked, pure handler —
// no churn expected.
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

function makeAction(name = 'Interception') {
    return {
        name,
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
        },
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

function mainLogEntry(featureName) {
    return {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        // #10 (owner ruling 2026-12-20 — W-REACTION): "impose Disadvantage and"
        // is gone with the te grant — the row claims only what the lane does
        // (damage reduction + heal). The exact-string pin below doubles as the
        // no-Disadvantage-claim census: a row claiming a removed effect fails it.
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

    it.each([
        { label: 'default feature name', name: 'Interception' },
        { label: 'custom feature name', name: 'CustomIntercept' },
    ])('logs exactly ONE ability_use row with exact shape and in-log amounts ($label)', async ({ name }) => {
        await handle(makeAction(name), makePlayerStats(), campaignName, mapName);

        // Exactly one row: the #10 removal left no second 'Disadvantage imposed…'
        // line, and the exact description string pins what the single row claims.
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, mainLogEntry(name));
    });

    it('absorbs an addEntry rejection — the committed use still returns its popup and the failure is reported loudly', async () => {
        const logError = new Error('Log service unavailable');
        logService.addEntry.mockRejectedValueOnce(logError);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            // The single log row was attempted; the .catch guard absorbed the
            // rejection (handler still resolves with the committed-use popup)
            // and surfaced it via console.error — a silent swallow regresses
            // the no-fallback law undetected. Copy text is not pinned, only
            // that the failure object itself is reported.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(result.type).toBe('popup');
            expect(errSpy).toHaveBeenCalledWith(expect.any(String), logError);
        } finally {
            errSpy.mockRestore();
        }
    });
});
