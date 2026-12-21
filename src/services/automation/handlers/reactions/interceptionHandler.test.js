// @maintained-by-ai 2026-11-27
// interceptionHandler sextet — lane: MAIN / EARLY-RETURN GATES (gate behavior only;
// envelope shape, description text, damage math, logging, consumption latch owned elsewhere).
//
// Six-lane seam map (each lane owns what it pins; do not duplicate across lanes):
//  - .consumption.test.js:           isReactionSpent gate, stampInterceptionRound mark,
//                                      latch release, no-side-effect guards, addExpiration-never
//                                      pins (#10 removed the protection grant + its expiration).
//  - .damage.test.js:                computeInterceptionReduction + resolveInterceptionDamageBonus,
//                                      applyHealingToTarget amounts and skip paths.
//  - .description.test.js:           baseDescription + attackDetails popup text templates,
//                                      combatSummary-null refusal copy (suspect flip).
//  - .logging.test.js:             addEntry ability_use entries (shape, names, amounts).
//  - .returnValue.test.js:         envelope key set on EVERY return path, automation
//                                      pass-through by reference; probes the gate call seams
//                                      (order only). Shape only — gate messages owned here.
//  - .test.js (main, THIS file):   early-return gate behavior — no recent attack
//                                      (featureName in message), shield/weapon requirement
//                                      (incl. magic-name parsing + equipment lookup miss),
//                                      range gate parsed rangeFt passed to isWithinRange
//                                      (default 5, custom, non-numeric fallback) and the
//                                      skip paths (no map, unavailable positions),
//                                      combat-summary gate (fixpass⚠#32 suspect flip —
//                                      honest refusal row + popup, zero commit writes),
//                                      self-exclusion gate (fixpass#20 twin — the
//                                      "target other than you" RAW: defender === the
//                                      holder refuses with the REUSED 'self_is_target'
//                                      token before any write; zero-write census past
//                                      the latch read).
//
// Range seam is isWithinRange (rangeValidation.js is NOT imported by the handler).
// parseMagicItemName is intentionally NOT mocked — the magic-name arms exercise the
// real shared parser (fix#201). All other handler imports mocked (incl. expirations
// barrel). Refusal legs carry a zero-spend census (no later channel read/written) and
// the gate channels pin campaignName threading (findLastAttack, resolveMapPositions).
// Deterministic: exact-string gate-message pins, call-seam range pins — no churn expected.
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
    findLastAttack: vi.fn().mockResolvedValue({
        attackEvent: null,
        attackerName: null,
        targetName: null,
        primaryDamage: 0,
        secondaryDamage: 0,
        totalDamage: 0,
        damageTypes: [],
    }),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';

// Non-log zero-commit census for the early-return refusals: no gate may read
// the spent-mark, write the runtime store, schedule an expiration, or heal.
// W13=A (tail-B): every early-return refusal now carries its
// '<interception>_refused' row — each lane pins that row inline (count +
// objectContaining, the range-lane idiom; unfrozen clock ⇒ no timestamp).
function expectNoCommitWrites() {
    expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
}

// ── Helpers ─────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const playerName = 'Paladin';
const defenderName = 'Rogue';
const attackerName = 'Goblin';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        proficiency: 3,
        inventory: { equipped: [] },
        equipment: [],
        ...overrides,
    };
}

const shieldStats = {
    inventory: { equipped: ['Shield'] },
    equipment: [{ name: 'Shield', armor_category: 'Shield' }],
};

function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Interception',
        ...rest,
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
            ...automationOverrides,
        },
    };
}

function makeCombatSummary() {
    return {
        players: [{ name: defenderName, hp: 50, maxHp: 50 }],
        lastAttack: {
            // #803 rollType gate (ruling 2026-12-19 :1119): Interception is an
            // attack-only lane, so the canonical trigger fixture is an attack record.
            rollType: 'attack',
            attackerName,
            targetName: defenderName,
            d20: 15,
            bonus: 5,
            hit: true,
            targetAc: 16,
            primaryDamage: 12,
            rawDamage: 12,
            actualDamage: 12,
            damageTypes: ['slashing'],
        },
    };
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler', () => {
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
        damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary());
        damageRollback.findLastAttack.mockResolvedValue({
            attackEvent: makeCombatSummary().lastAttack,
            attackerName,
            targetName: defenderName,
            primaryDamage: 12,
            secondaryDamage: 0,
            totalDamage: 12,
            damageTypes: ['slashing'],
        });
    });

    describe('no recent attack gate', () => {
        it.each([
            { label: 'action.name', overrides: {}, expected: 'Interception: No recent attack found. Can only be used after an attack roll.', rowName: 'Interception', automationType: 'interception_refused' },
            { label: 'custom name', overrides: { name: 'CustomFeature' }, expected: 'CustomFeature: No recent attack found. Can only be used after an attack roll.', rowName: 'CustomFeature', automationType: 'customfeature_refused' },
            { label: 'Feature fallback', overrides: { name: undefined }, expected: 'Feature: No recent attack found. Can only be used after an attack roll.', rowName: 'Feature', automationType: 'feature_refused' },
        ])('returns automation_info popup naming $label when no attack found', async ({ overrides, expected, rowName, automationType }) => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: null,
                attackerName: null,
                targetName: null,
                totalDamage: 0,
            });

            const result = await handle(makeAction(overrides), makePlayerStats(), campaignName, mapName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(expected);
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expectNoCommitWrites();
            // W13=A (unlogged-refusal family, tail-B): the refusal now logs
            // exactly one row via the fleet refusalLog canon (the range-gate
            // leg's idiom) before the popup; token 'no_recent_attack' REUSED
            // (fleet — findLastAttack nulls attackerName when the record is
            // absent, the missing-record dominant shape). Unfrozen clock ⇒
            // count + objectContaining, no timestamp.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType,
                reason: 'no_recent_attack',
                characterName: playerName,
                description: `${rowName} refused: no recent attack found. Nothing spent.`,
            }));
        });
    });

    describe('#803 rollType gate (ruling 2026-12-19 :1119)', () => {
        it.each([
            { label: 'save record', rollType: 'save' },
            { label: 'spell-save record', rollType: 'spell-save' },
            { label: 'record with no rollType (fail-closed)', rollType: undefined },
        ])('refuses a $label with the no_recent_attack face and zero writes', async ({ rollType }) => {
            // The record exists with an attacker, but its rollType is not 'attack' —
            // the gate must refuse BEFORE any AC/damage/range/heal read.
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { ...makeCombatSummary().lastAttack, rollType },
                attackerName,
                targetName: defenderName,
                totalDamage: 12,
                damageTypes: ['slashing'],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Interception: No recent attack found. Can only be used after an attack roll.');
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expectNoCommitWrites();
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'no_recent_attack',
                characterName: playerName,
            }));
        });
    });

    describe('shield or weapon gate', () => {
        it.each([
            { label: 'nothing equipped', stats: {} },
            {
                label: 'equipped slot misses the equipment lookup',
                stats: {
                    inventory: { equipped: ['Longsword', null] },
                    equipment: [{ name: 'Something Else', equipment_category: 'Weapon' }],
                },
            },
        ])('refuses with exact message when $label', async ({ stats }) => {
            const result = await handle(makeAction(), makePlayerStats(stats), campaignName, mapName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(
                'Interception: You must be holding a Shield or a Simple or Martial weapon to use this Reaction.'
            );
            expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expectNoCommitWrites();
            // W13=A (unlogged-refusal family, tail-B): the equipment refusal now
            // logs exactly one row via the fleet refusalLog canon before the
            // popup; token 'no_shield_or_weapon_equipped' MINTED (no fleet
            // equipment-prerequisite token exists — the damageReductionHandler
            // shape twin does not log). Unfrozen clock ⇒ count + objectContaining.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'no_shield_or_weapon_equipped',
                characterName: playerName,
                description: 'Interception refused: you must be holding a Shield or a Simple or Martial weapon to use this Reaction. Nothing spent.',
            }));
        });

        it.each([
            { label: 'shield', inventory: { equipped: ['Shield'] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }] },
            { label: 'weapon', inventory: { equipped: ['Longsword'] }, equipment: [{ name: 'Longsword', equipment_category: 'Weapon' }] },
            { label: 'shield and weapon', inventory: { equipped: ['Shield', 'Shortsword'] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }, { name: 'Shortsword', equipment_category: 'Weapon' }] },
            { label: 'magic shield name', inventory: { equipped: ['+1 Shield'] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }] },
            { label: 'magic weapon name', inventory: { equipped: ['+1 Mace'] }, equipment: [{ name: 'Mace', equipment_category: 'Weapon' }] },
            // fix#201 shared-parser arm: digit-less '+' keeps the full name
            // (old local substring(3) copy produced 'hield'/'ace' — refusal).
            { label: 'digit-less + prefix keeps full name (fix#201)', inventory: { equipped: ['+ Shield'] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }] },
            { label: 'null/undefined slots skipped', inventory: { equipped: [null, 'Shield', undefined] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }] },
        ])('proceeds past the gate when $label is equipped', async ({ inventory, equipment }) => {
            const result = await handle(makeAction(), makePlayerStats({ inventory, equipment }), campaignName, mapName);

            expect(result.payload.description).not.toContain('You must be holding a Shield');
            expect(result.payload.description).toContain('interpose yourself');
        });
    });

    describe('range gate', () => {
        it.each([
            { label: 'default 5_ft', range: '5_ft', expectedFt: 5 },
            { label: 'custom 10_ft', range: '10_ft', expectedFt: 10 },
            { label: 'non-numeric falls back to 5', range: 'Self', expectedFt: 5 },
            { label: 'missing range falls back to 5', range: undefined, expectedFt: 5 },
        ])('blocks with parsed $expectedFt ft ($label) and reports out of range', async ({ range, expectedFt }) => {
            rangeCheck.isWithinRange.mockResolvedValue(false);

            const result = await handle(makeAction({ automation: { range } }), makePlayerStats(shieldStats), campaignName, mapName);

            expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, playerName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(`${attackerName} is out of range.`);
            expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, attackerName, expectedFt);
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal family): the range refusal now logs
            // exactly one '<interception>_refused' row via the fleet
            // refusalLog canon (the file has NO refusal helper — its only
            // addEntry rows are the success ability_use pair) before the
            // popup; token 'out_of_range' REUSED (fleet reaction-family range
            // token). Unfrozen clock ⇒ count + objectContaining, no
            // timestamp; every other commit channel stays zero.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'out_of_range',
                characterName: playerName,
                description: 'Interception refused: Goblin is out of range. Nothing spent.',
            }));
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('skips range check when no map (no position lookup, no range call)', async () => {
            rangeCheck.isWithinRange.mockResolvedValue(false);

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, null);

            expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expect(result.payload.description).not.toContain('out of range');
            expect(result.payload.description).toContain('interpose yourself');
        });

        it.each([
            ['positions unavailable', null],
            ['only attacker position', { attackerPos: { x: 0, y: 0 }, targetPos: null }],
            ['only target position', { attackerPos: null, targetPos: { x: 1, y: 0 } }],
        ])('skips range check with %s', async (_label, positions) => {
            rangeCheck.isWithinRange.mockResolvedValue(false);
            targetResolver.resolveMapPositions.mockResolvedValue(positions);

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, mapName);

            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expect(result.payload.description).not.toContain('out of range');
            expect(result.payload.description).toContain('interpose yourself');
        });
    });

    describe('combat summary gate', () => {
        it('refuses with the no-combat-context popup and logs the fleet refusal row when combatSummary is null', async () => {
            damageUtils.getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, mapName);

            // The press reached THIS gate (earlier gates passed, later gates never run).
            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, attackerName, 5);
            expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Interception');
            expect(result.payload.description).toBe('No combat context found. Cannot apply Interception.');
            // fixpass⚠#32 suspect flip: the null path used to return the baseDescription
            // SUCCESS copy while applying nothing (success-reported-but-no-op) —
            // reachable from the production reaction press (Admin clear null-echoes
            // combatSummary but NOT lastAttack, so the client mirror keeps the attack
            // record while the fresh fetch reads the wiped server store; any transport
            // fault also maps to lenient null). The success copy must never come back.
            expect(result.payload.description).not.toContain('interpose yourself');
            expectNoCommitWrites();
            // W13=A (unlogged-refusal family, tail-B): the refusal logs exactly one
            // row via the fleet refusalLog canon; token 'no_combat_context' REUSED
            // (fleet — reactionDamageHandler:806 PP19 + the reactionDebuffHandler:854
            // tail-B pure-!cs gate twin; why byte-identical). Unfrozen clock ⇒ count +
            // objectContaining, no timestamp.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'no_combat_context',
                characterName: playerName,
                description: 'Interception refused: no combat context found. Nothing spent.',
            }));
        });
    });

    describe('self-exclusion gate (fixpass#20 twin)', () => {
        // The RAW: Interception fires only when the hit creature is "a target
        // other than you" (5e fighting-styles.json:24; 2024
        // rules-fightingStyles.js:94 "hits another creature"). The holder being
        // the attacked target must refuse BEFORE any write — the reaction-
        // DebuffHandler attacksVsAllyPreambleRefusal twin, replanted here after
        // the isReactionSpent latch per the SESSION-9 fence.
        it.each([
            { label: 'default name', overrides: {}, rowName: 'Interception', automationType: 'interception_refused' },
            { label: 'custom name', overrides: { name: 'CustomIntercept' }, rowName: 'CustomIntercept', automationType: 'customintercept_refused' },
        ])('refuses when the attack targeted the player ($label): exact popup + refusal row, zero writes past the latch read', async ({ overrides, rowName, automationType }) => {
            // The press reaches THIS gate: every earlier gate passes (attack
            // record present, shield equipped, in range, combat summary present,
            // latch unspent) — only the defender is the holder.
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { ...makeCombatSummary().lastAttack, targetName: playerName },
                attackerName,
                targetName: playerName,
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['slashing'],
            });

            const result = await handle(makeAction(overrides), makePlayerStats(shieldStats), campaignName, mapName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe(rowName);
            expect(result.payload.description).toBe(
                `${rowName} cannot be used when you are the one attacked. It can only be used when a creature attacks a target other than you.`
            );
            // The success copy must never appear (the #32 suspect-flip law).
            expect(result.payload.description).not.toContain('interpose yourself');
            // Zero-write census — strongest form for a POST-latch-read gate, so
            // expectNoCommitWrites (which pins getRuntimeValue NEVER called) does
            // not fit: the ONLY runtime-store touch is the latch read itself. The
            // te bucket is never read nor written (#10 removed the grant — the
            // lane no longer touches campaign targetEffects at all), no
            // expiration, no heal, no round-latch spend, and the single log
            // row is the refusal (no success ability_use row).
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledTimes(1);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'interceptionUsedRound');
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal family) idiom: exactly one row via the
            // fleet refusalLog canon before the popup. Token 'self_is_target'
            // REUSED (PP34 — target-direction gate-code twin). Unfrozen clock ⇒
            // count + objectContaining, no timestamp.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType,
                reason: 'self_is_target',
                characterName: playerName,
                description: `${rowName} refused: you are the one attacked — it can only be used when a creature attacks a target other than you. Nothing spent.`,
            }));
        });
    });
});
