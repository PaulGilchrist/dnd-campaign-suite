// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:24:30
// interceptionHandler MAIN lane: early-return GATE behavior only — exact refusal
// message, the one fleet refusal row, the zero-write census, and gate-order
// probes proving the press short-circuited at the claimed gate.
//
// Sibling lanes own everything else (do not duplicate here):
//   .consumption.test.js     isReactionSpent latch, stampInterceptionRound,
//                            corrupt-latch fail-closed, addExpiration-never pins
//   .damage.test.js          reduction math, damage bonus resolution, heal amounts
//   .description.test.js     success popup text templates
//   .logging.test.js         success ability_use row bytes + rejection handling
//   .returnValue.test.js     envelope key set on EVERY return path, automation
//                            pass-through by reference
//   .targetEffects.test.js   #10 removal absence census (zero targetEffects writes)
//
// parseMagicItemName is intentionally NOT mocked — the magic-name arms exercise
// the real shared parser (fix#201). All other handler imports mocked. Refusal
// rows route through the REAL refusalLog helper into the mocked logService.addEntry
// (unfrozen clock ⇒ call count + objectContaining, no timestamp). The range seam
// is isWithinRange (rangeValidation.js is NOT imported by the handler).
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

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';

// Zero-commit census for the early-return refusals: no gate may write the runtime
// store or heal. (The addExpiration-never pin lives in .consumption.test.js — the
// handler no longer imports expirations at all since the #10 removal.)
function expectNoCommitWrites() {
    expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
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

const NO_ATTACK_RECORD = { attackEvent: null, attackerName: null, targetName: null, totalDamage: 0 };

// A record that EXISTS (attacker present) but whose rollType is not 'attack'.
function nonAttackRecord(rollType) {
    return {
        attackEvent: { ...makeCombatSummary().lastAttack, rollType },
        attackerName,
        targetName: defenderName,
        totalDamage: 12,
        damageTypes: ['slashing'],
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

    describe('record gate (no recent attack)', () => {
        it.each([
            { label: 'no attack record', record: NO_ATTACK_RECORD },
            { label: 'save-roll record', record: nonAttackRecord('save') },
            { label: 'record with no rollType (fail-closed)', record: nonAttackRecord(undefined) },
        ])('refuses a $label with the no_recent_attack face and zero writes', async ({ record }) => {
            damageRollback.findLastAttack.mockResolvedValue(record);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Interception: No recent attack found. Can only be used after an attack roll.');
            // The gate fires before any later seam runs.
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
            expectNoCommitWrites();
            // Exactly one refusal row via the fleet refusalLog canon; the
            // 'no_recent_attack' token is REUSED fleet-wide.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'no_recent_attack',
                characterName: playerName,
                description: 'Interception refused: no recent attack found. Nothing spent.',
            }));
        });

        it('names the Feature fallback in the refusal message and row when action.name is absent', async () => {
            damageRollback.findLastAttack.mockResolvedValue(NO_ATTACK_RECORD);

            const result = await handle(makeAction({ name: undefined }), makePlayerStats(), campaignName, mapName);

            expect(result.payload.description).toBe('Feature: No recent attack found. Can only be used after an attack roll.');
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'feature_refused',
                reason: 'no_recent_attack',
                description: 'Feature refused: no recent attack found. Nothing spent.',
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
            // Exactly one refusal row; the 'no_shield_or_weapon_equipped' token
            // is MINTED here (no fleet equipment-prerequisite token exists).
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
            { label: 'magic shield name', inventory: { equipped: ['+1 Shield'] }, equipment: [{ name: 'Shield', armor_category: 'Shield' }] },
            // fix#201 shared-parser arm: digit-less '+' keeps the full name
            // (old local substring(3) copy produced 'hield' — refusal).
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
            { label: 'custom 10_ft', range: '10_ft', expectedFt: 10 },
            { label: 'non-numeric falls back to 5', range: 'Self', expectedFt: 5 },
            { label: 'missing range falls back to 5', range: undefined, expectedFt: 5 },
        ])('blocks with parsed $expectedFt ft ($label) and reports out of range', async ({ range, expectedFt }) => {
            rangeCheck.isWithinRange.mockResolvedValue(false);

            const result = await handle(makeAction({ automation: { range } }), makePlayerStats(shieldStats), campaignName, mapName);

            expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, playerName);
            expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(playerName, attackerName, expectedFt);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(`${attackerName} is out of range.`);
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
            // Exactly one refusal row; the 'out_of_range' token is REUSED (fleet
            // reaction-family range token). Every commit channel stays zero.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'out_of_range',
                characterName: playerName,
                description: 'Interception refused: Goblin is out of range. Nothing spent.',
            }));
            expectNoCommitWrites();
        });

        it.each([
            { label: 'no map name', map: null, expectLookup: false },
            { label: 'positions unavailable', map: mapName, expectLookup: true },
        ])('skips the range check with $label and proceeds', async ({ map, expectLookup }) => {
            rangeCheck.isWithinRange.mockResolvedValue(false);
            targetResolver.resolveMapPositions.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, map);

            if (expectLookup) {
                expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, playerName);
            } else {
                expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
            }
            expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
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
            // fixpass⚠#32 suspect flip: the null path used to return the
            // baseDescription SUCCESS copy while applying nothing
            // (success-reported-but-no-op). The success copy must never come back.
            expect(result.payload.description).not.toContain('interpose yourself');
            expectNoCommitWrites();
            // Exactly one refusal row; the 'no_combat_context' token is REUSED
            // (fleet reaction-family twin).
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

    describe('self-exclusion gate (RAW: "a target other than you")', () => {
        // 5e fighting-styles.json "attacks a target other than you"; 2024
        // rules-fightingStyles "hits another creature". The holder being the
        // attacked target must refuse BEFORE any write — placed after the
        // isReactionSpent latch per the SESSION-9 fence.
        it('refuses when the attack targeted the player: exact popup + refusal row, zero writes past the latch read', async () => {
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

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, mapName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Interception');
            expect(result.payload.description).toBe(
                'Interception cannot be used when you are the one attacked. It can only be used when a creature attacks a target other than you.'
            );
            // The success copy must never appear (the #32 suspect-flip law).
            expect(result.payload.description).not.toContain('interpose yourself');
            // Zero-write census — strongest form for a POST-latch-read gate: the
            // ONLY runtime-store touch is the latch read itself (so no
            // targetEffects read/write is possible either), no expiration, no
            // heal, no round-latch spend, and the single log row is the refusal.
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledTimes(1);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'interceptionUsedRound');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            // Exactly one refusal row; the 'self_is_target' token is REUSED
            // (PP34 gate-code direction twin).
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'self_is_target',
                characterName: playerName,
                description: 'Interception refused: you are the one attacked — it can only be used when a creature attacks a target other than you. Nothing spent.',
            }));
        });
    });

    describe('zero-damage damage gate (no_damage_dealt)', () => {
        // totalDamage census family: findLastAttack ALWAYS returns totalDamage
        // as a number, and 0 is engine-produced, not corrupt-only — (a) a
        // zero-damage hit (an ally attacked through immunity / the HAM
        // clamp-to-0 / full ward absorption: actualDamage 0 stamped, types
        // stamped) or (b) a MISS record (hit:false + rollType:'attack' —
        // recordGateRefusal never checks `hit`; no damage fields → 0). No gate
        // before the reduction lane rejected falsy/≤0 totalDamage, and the
        // fabricated 0 used to roll the 1d10+PB reduction anyway, stamp the
        // round latch, CHARGE the reaction (resolved:true), and log
        // "reduce damage by N … healed 0 HP". Fixed behavior: loud refusal +
        // ZERO writes + NO charge + NO false log row — one gate subsumes both
        // the miss and immunity paths.
        it.each([
            {
                label: 'zero-damage hit (immunity-absorbed — actualDamage 0, types stamped)',
                record: {
                    attackEvent: { ...makeCombatSummary().lastAttack, primaryDamage: 0, rawDamage: 0, actualDamage: 0 },
                    attackerName,
                    targetName: defenderName,
                    primaryDamage: 0,
                    secondaryDamage: 0,
                    totalDamage: 0,
                    damageTypes: ['slashing'],
                },
            },
            {
                label: 'miss record (hit:false, no damage fields)',
                record: {
                    attackEvent: { rollType: 'attack', attackerName, targetName: defenderName, d20: 4, bonus: 5, hit: false, targetAc: 16 },
                    attackerName,
                    targetName: defenderName,
                    primaryDamage: 0,
                    secondaryDamage: 0,
                    totalDamage: 0,
                    damageTypes: [],
                },
            },
        ])('refuses a $label with the no_damage_dealt face, zero writes, no charge', async ({ record }) => {
            damageRollback.findLastAttack.mockResolvedValue(record);

            const result = await handle(makeAction(), makePlayerStats(shieldStats), campaignName, mapName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Interception');
            expect(result.payload.description).toBe(
                'Interception cannot be used — the last attack dealt no damage. There is no damage to reduce.'
            );
            // No reaction charge: the committed-use envelope (resolved:true)
            // rides the success face only.
            expect(result.resolved).toBeUndefined();
            // Zero-write census past the latch read: the ONLY runtime-store
            // touch is the latch read itself; no stamp, no heal, and the
            // reduction dice never roll (the fabricated 0 used to consume them).
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledTimes(1);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'interceptionUsedRound');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            // Exactly one refusal row; the 'no_damage_dealt' token + why-string
            // are REUSED byte-exact (dreadAmbushHandler:148 /
            // psionicStrikeHandler:98 fleet twins).
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'interception_refused',
                reason: 'no_damage_dealt',
                characterName: playerName,
                description: 'Interception refused: the last attack dealt no damage. Nothing spent.',
            }));
        });
    });
});