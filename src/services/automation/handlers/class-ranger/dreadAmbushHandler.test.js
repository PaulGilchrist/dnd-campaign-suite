// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Sole owner of dreadAmbushHandler.handle() runtime composition (5e Ranger): uses gate
// (incl. unrecorded-uses → evaluated-max init), oncePerTurn gate, row-face validation
// (S47 face [a] — damageType/damageExpression/canRoll validate-first refusals + the
// null-roll refusal with nothing spent), findLastAttack attack gates, level scaling
// resolution, damage apply, uses decrement, log entry, and full-string popup/log
// description pins.
// Distinct lanes, do not absorb here: dread_ambush_speed / dreadAmbushSpeedActive turn-start
// latch (turnStartEffects*.test.js), dread_ambush_initiative (rules-playerStats-initiative),
// dread_ambush_damage info-builder metadata (automationInfoBuilder/reaction.test.js),
// dreadAmbushUses rest regrant (restRules / trackedResources), rogue stealthAttackHandler
// (stealth-gated sneak dice — separate feature). Uses shared dreadAmbush.test-utils fixtures.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './dreadAmbushHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    canRollExpression: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(() => Promise.resolve({})),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationService.js');
const { addEntry } = await import('../../../ui/logService.js');
const { rollExpression, canRollExpression } = await import('../../../dice/diceRoller.js');

const { findLastAttack } = await import('../../common/damageRollback.js');
const { loadCombatSummary, getCurrentCombatRound } = await import('../../../encounters/combatData.js');
const { applyDamageToTarget } = await import('../../../rules/combat/applyDamage.js');

import {
    campaignName,
    playerName,
    makePlayerStats,
    makeAction,
    makeHitAttack,
    defaultBeforeEach,
} from './dreadAmbush.test-utils.js';

// Frozen wall clock so every addEntry timestamp pin is exact (no expect.any(Number) slack).
const FROZEN_NOW = 1730000000000;

describe('dreadAmbushHandler', () => {
    beforeEach(() => {
        defaultBeforeEach({
            getRuntimeValue,
            setRuntimeValue,
            rollExpression,
            canRollExpression,
            getCurrentCombatRound,
            evaluateAutoExpression,
            findLastAttack,
            loadCombatSummary,
        });
        // defaultBeforeEach only clears call history, not implementations; re-establish
        // the happy-path log write so a rejection test cannot leak into the next test.
        addEntry.mockResolvedValue(undefined);
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    });

    // One restore site for every vi.spyOn in this file (console.error, Date.now)
    // — no per-test mockRestore() calls to forget.
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('commits a full round trip: rolls, damages the last-attack target, decrements uses, logs, and returns the success popup', async () => {
        // Nameless action pins the 'Dread Ambush' feature-name default. The
        // automation carries the DISK-SHAPE damageType (S47 face [a] — the
        // retired `|| 'Psychic'` fabrication-blessing pin is flipped: the healthy
        // control DECLARES the disk row's 'Psychic' (2024/classes.json Dread
        // Ambush); a typeless row now refuses — pinned by the dedicated
        // damage_type_missing test below).
        const automation = { type: 'dread_ambush', damageExpression: '2d6', damageType: 'Psychic', uses_expression: '1' };
        const action = { automation };

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(evaluateAutoExpression).toHaveBeenCalledWith('1', expect.objectContaining({ name: playerName }));
        expect(rollExpression).toHaveBeenCalledWith('2d6');
        expect(applyDamageToTarget).toHaveBeenCalledWith(
            {}, 'Goblin', 7, ['Psychic'],
            { campaignName, characters: [], ignoreResistance: false, attackerName: playerName },
        );
        // Exact write census: uses decrement only — oncePerTurn absent must not mark the round.
        expect(setRuntimeValue.mock.calls).toEqual([
            [playerName, 'dreadAmbushUses', 1, campaignName],
        ]);
        expect(addEntry.mock.calls).toEqual([[campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Dread Ambush',
            description: 'RangerGirl used Dread Ambush to deal 7 Psychic damage to Goblin (rolled 2d6).',
            targetName: 'Goblin',
            damageType: 'Psychic',
            damageTotal: 7,
            formula: '2d6',
            timestamp: FROZEN_NOW,
        }]]);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Dread Ambush',
                targetName: 'Goblin',
                description: 'Dread Ambush: Dealt <strong>7</strong> Psychic damage to Goblin. (Rolled 2d6.)',
                automation: action.automation,
            },
            resolved: true, // ledger #21 Design I — damage applied (committed use); resolution-leg pin
        });
    });

    it('initializes unrecorded uses to the evaluated maximum and decrements from there', async () => {
        // No dreadAmbushUses key stored yet (e.g. before the first regrant): current uses
        // default to the evaluated max — never 0/NaN — so the first press still spends one.
        getRuntimeValue.mockImplementation((_p, key) => (key === 'characters' ? [] : undefined));
        evaluateAutoExpression.mockReturnValue(3);

        await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(setRuntimeValue.mock.calls).toEqual([
            [playerName, 'dreadAmbushUses', 2, campaignName],
        ]);
    });

    it('takes the target from findLastAttack and the damageType from automation, and writes no uses when uses_expression is absent', async () => {
        findLastAttack.mockResolvedValue(makeHitAttack({ targetName: 'Orc' }));
        const automation = { type: 'dread_ambush', damageExpression: '2d6', damageType: 'Force' };

        const result = await handle({ automation }, makePlayerStats(), campaignName, null);

        expect(applyDamageToTarget).toHaveBeenCalledWith(
            {}, 'Orc', 7, ['Force'],
            { campaignName, characters: [], ignoreResistance: false, attackerName: playerName },
        );
        // No uses_expression → no resource bookkeeping at all.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Popup SHAPE is owned by the round-trip test; pin only the row-sourced
        // face substitution (Force type / Orc target) reaching the success copy.
        expect(result.payload.description).toBe(
            'Dread Ambush: Dealt <strong>7</strong> Force damage to Orc. (Rolled 2d6.)',
        );
    });

    it('refuses an unrollable roll with nothing spent — the fabricated 0-damage claim is gone (S47 face [a], the #1111 face-[e] sibling)', async () => {
        // No-fallback law (charter Class A — S47 face [a]): the retired
        // `damageRoll?.total || 0` tail fabricated a 0-damage roll + "Dealt 0
        // Psychic damage" claim whenever rollExpression returned null for an
        // unrollable expression. The null face now refuses loudly with NOTHING
        // SPENT (W13=A): no damage, no uses decrement, no latch, no ability_use
        // row — the refusal row is the only row. The canRoll gate passed (the
        // default mock leg) — this is the residual null-roll face, the exact
        // twin of searingVengeanceHandler's resolveBurstSpendReadiness refusal.
        rollExpression.mockReturnValue(null);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Dread Ambush',
                description: "Dread Ambush refused: the automation row's damage expression could not be rolled. Nothing spent.",
                automation: action.automation,
            },
        });
        expect(rollExpression).toHaveBeenCalledWith('2d6');
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(
            "[dreadAmbushHandler] Refusing — the automation row's damage expression could not be rolled (never fabricate):",
            action.automation,
        );
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'dread_ambush_refused',
            reason: 'damage_roll_unrollable',
            characterName: playerName,
            abilityName: 'Dread Ambush',
            description: "Dread Ambush refused: the automation row's damage expression could not be rolled Nothing spent.",
        }));
    });

    // S47 face [a]: the retired "absent damageExpression falls back to 2d6"
    // leg is GONE — the `|| '2d6'` fabrication-blessing pin is flipped into the
    // damage_expression_missing refusal below. Every scaling leg here DECLARES
    // the disk-shape base expression (2024/classes.json Dread Ambush authors
    // damageExpression "2d6" + scaling { "11": "2d8" }).
    it.each([
        ['base expression below all thresholds', { damageExpression: '2d6', scaling: { '5': '3d6', '11': '4d6' } }, 2, '2d6'],
        ['exact threshold level (>=)', { damageExpression: '2d6', scaling: { '5': '3d6' } }, 5, '3d6'],
        ['highest met threshold wins', { damageExpression: '2d6', scaling: { '5': '3d6', '11': '4d6', '17': '6d6' } }, 18, '6d6'],
        ['non-numeric scaling keys are skipped', { damageExpression: '2d6', scaling: { foo: '99d6', '5': '3d6' } }, 10, '3d6'],
    ])('resolves damage expression: %s', async (_label, automation, level, expected) => {
        await handle({ automation: { damageType: 'Psychic', ...automation } }, makePlayerStats({ level }), campaignName, null);

        expect(rollExpression).toHaveBeenCalledWith(expected);
    });

    // S47 face [a] corrupt-face refusals (the #1107 resolveConfirmRowFaces
    // sibling shape): a typeless row, an expressionless row and an unrollable
    // expression each refuse LOUDLY (console.error naming the defect + refusal
    // row + popup) with ZERO writes — BEFORE the combat read (findLastAttack is
    // never reached), nothing rolled, nothing spent.
    it.each([
        [
            'damage_type_missing',
            { type: 'dread_ambush', damageExpression: '2d6' },
            "the automation row's damage type could not be resolved",
        ],
        [
            'damage_expression_missing',
            { type: 'dread_ambush', damageType: 'Psychic' },
            "the automation row's damage expression could not be resolved",
        ],
        [
            'dice_base_unrollable',
            { type: 'dread_ambush', damageType: 'Psychic', damageExpression: 'banana+5' },
            "the automation row's damage expression carries no rollable dice",
        ],
    ])('refuses a corrupt row (%s): loud refusal, zero writes, before the combat read', async (reason, automation, why) => {
        if (reason === 'dice_base_unrollable') canRollExpression.mockReturnValue(false);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle({ automation }, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Dread Ambush',
                description: `Dread Ambush refused: ${why}. Nothing spent.`,
                automation,
            },
        });
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(
            `[dreadAmbushHandler] Refusing — automation row data hole (${reason}, never fabricate):`,
            automation,
        );
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'dread_ambush_refused',
            reason,
            characterName: playerName,
            abilityName: 'Dread Ambush',
            description: `Dread Ambush refused: ${why} Nothing spent.`,
        }));
    });

    it.each([
        [
            'no uses remaining',
            () => getRuntimeValue.mockImplementation((_p, key) =>
                key === 'dreadAmbushUses' ? 0 : key === 'characters' ? [] : undefined),
            makeAction().automation,
            'Dread Ambush has no uses remaining. Recharges on a Long Rest.',
            { reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' },
        ],
        [
            'already used this turn',
            () => getRuntimeValue.mockImplementation((_p, key) =>
                key === 'dreadAmbushUsedThisTurn' ? { round: 1, activeCreature: playerName } : key === 'characters' ? [] : undefined),
            makeAction({ automation: { damageExpression: '2d6', oncePerTurn: true } }).automation,
            'Dread Ambush: Already used this turn. Once per turn.',
            { reason: 'already_used_this_turn', why: 'already used this turn (once per turn).' },
        ],
        [
            'no recent attack',
            () => findLastAttack.mockResolvedValue({ attackEvent: null, targetName: null }),
            makeAction().automation,
            'Dread Ambush: No recent attack found. Must be used after you deal damage with a weapon attack.',
            { reason: 'no_recent_attack', why: 'no recent attack found.' },
        ],
        [
            'last attack made by another creature',
            () => findLastAttack.mockResolvedValue(
                makeHitAttack({ attackEvent: { attackerName: 'Goblin', damageApplied: true, rollType: 'attack' } }),
            ),
            makeAction().automation,
            'Dread Ambush: You must be the attacker to use this feature.',
            { reason: 'not_your_attack', why: 'the last attack was not made by you.' },
        ],
        [
            'last attack applied no damage',
            () => findLastAttack.mockResolvedValue(
                makeHitAttack({ attackEvent: { attackerName: playerName, damageApplied: false, rollType: 'attack' } }),
            ),
            makeAction().automation,
            'Dread Ambush: No damage was applied by your last attack.',
            { reason: 'no_damage_dealt', why: 'the last attack dealt no damage.' },
        ],
        [
            // #803 rollType gate (ruling 2026-12-19 :1119): a non-attack stamp is
            // refused at the trigger even when the attacker/damage fields would pass.
            'last record is a save roll (rollType gate)',
            () => findLastAttack.mockResolvedValue(
                makeHitAttack({ attackEvent: { attackerName: playerName, damageApplied: true, rollType: 'save' } }),
            ),
            makeAction().automation,
            'Dread Ambush: No recent attack found. Must be used after you deal damage with a weapon attack.',
            { reason: 'no_recent_attack', why: 'no recent attack found.' },
        ],
        [
            'last record lacks rollType (fail-closed)',
            () => findLastAttack.mockResolvedValue(
                makeHitAttack({ attackEvent: { attackerName: playerName, damageApplied: true, rollType: undefined } }),
            ),
            makeAction().automation,
            'Dread Ambush: No recent attack found. Must be used after you deal damage with a weapon attack.',
            { reason: 'no_recent_attack', why: 'no recent attack found.' },
        ],
    ])('refuses with %s: exact refusal popup and zero-spend write census', async (_label, setup, automation, description, refusal) => {
        setup();

        const result = await handle({ automation }, makePlayerStats(), campaignName, null);

        // Refusal popup schema: no targetName key (diverges from the success popup shape).
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Dread Ambush',
                description,
                automation,
            },
        });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        // W13=G12c + W13=A closure sweep (unlogged-refusal residue parts (iii) + (iv-b)):
        // the uses-exhausted arm, the once-per-turn latch arm (PP18 E-face precedent),
        // AND the three attack-gate siblings each log exactly one '<feature>_refused'
        // row before the unchanged popup. Attack-gate token provenance (part iv-b):
        // no_recent_attack / no_damage_dealt REUSED byte-exact (reactionDamageHandler
        // fleet tokens); not_your_attack MINTED (no fleet twin names the attacker-
        // mismatch blocker). Nothing spent on any arm (the decrement is downstream).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'dread_ambush_refused',
            reason: refusal.reason,
            characterName: playerName,
            abilityName: 'Dread Ambush',
            description: `Dread Ambush refused: ${refusal.why} Nothing spent.`,
        }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses a corrupt stored uses bucket loudly with the defect popup, console.error, and zero writes — no refusal row (FENCE M lane 8)', async () => {
        // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 8: a corrupt
        // dreadAmbushUses coerces to NaN through Number(), and `NaN <= 0` is
        // FALSE — the uses gate would PASS and the spend would write NaN−1
        // (counter back to "full" = infinite uses). TWO-operand guard (the
        // default leg is the automation expression evaluator): loud
        // console.error + defect popup, ZERO writes, and NO
        // dread_ambush_refused row — a corrupt store is NOT an exhaustion row
        // (developer guard). Distinct from the refusal table above: every row
        // there logs; this face logs NOTHING.
        const action = makeAction();
        getRuntimeValue.mockImplementation((_p, key) =>
            key === 'dreadAmbushUses' ? 'abc' : key === 'characters' ? [] : undefined);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Dread Ambush',
                description: 'Dread Ambush could not be used — its stored dreadAmbushUses counter is invalid. Nothing was spent.',
                automation: action.automation,
            },
        });
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(
            '[dreadAmbushHandler] Refusing Dread Ambush uses read — stored dreadAmbushUses is not a finite number:',
            playerName,
            'abc',
        );
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('allows a once-per-turn use in a later round and marks the new round', async () => {
        getRuntimeValue.mockImplementation((_p, key) =>
            key === 'dreadAmbushUsedThisTurn' ? { round: 1, activeCreature: playerName } : key === 'characters' ? [] : undefined);
        getCurrentCombatRound.mockReturnValue(2);
        // Disk-shape fixture (S47 face [a]): the row declares the disk row's
        // damageType — a typeless row refuses at the row-face gate (pinned above).
        const automation = { type: 'dread_ambush', damageExpression: '2d6', damageType: 'Psychic', oncePerTurn: true };

        const result = await handle({ automation }, makePlayerStats(), campaignName, null);

        // Exact write census: round mark only — automation has no uses_expression.
        // The roll/damage/popup faces are owned by the round-trip test; the latch
        // write sits DOWNSTREAM of them, so this census alone proves the full pass.
        expect(setRuntimeValue.mock.calls).toEqual([
            [playerName, 'dreadAmbushUsedThisTurn', { round: 2, activeCreature: playerName }, campaignName],
        ]);
        expect(result.resolved).toBe(true);
    });

    it('propagates the action name into the popup and the campaign log', async () => {
        const automation = makeAction().automation;

        const result = await handle({ name: 'Ambush Strike', automation }, makePlayerStats(), campaignName, null);

        expect(result.payload.name).toBe('Ambush Strike');
        expect(result.payload.description).toBe(
            'Ambush Strike: Dealt <strong>7</strong> Psychic damage to Goblin. (Rolled 2d6.)',
        );
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            abilityName: 'Ambush Strike',
            description: 'RangerGirl used Ambush Strike to deal 7 Psychic damage to Goblin (rolled 2d6).',
        }));
    });

    it('still completes the full success path and logs to console when addEntry rejects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        addEntry.mockRejectedValue(new Error('Log service error'));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        // The log failure must not corrupt the handler's success return: damage was
        // applied and the full success popup is still returned.
        expect(applyDamageToTarget).toHaveBeenCalled();
        expect(result.payload.description).toBe(
            'Dread Ambush: Dealt <strong>7</strong> Psychic damage to Goblin. (Rolled 2d6.)',
        );
        expect(consoleSpy).toHaveBeenCalledWith('[dreadAmbushHandler] Error:', expect.any(Error));
    });
});
