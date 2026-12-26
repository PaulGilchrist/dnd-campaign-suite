// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// interceptionHandler sextet — lane: REACTION CONSUMPTION (one Reaction per round latch).
//
// Six-lane seam map (each lane owns what it pins; do not duplicate across lanes):
//  - consumption (THIS file):          isReactionSpent gate — the spent-round refusal
//                                      (same-trigger + different-trigger legs) and the
//                                      cross-round same-trigger leg that ISOLATES the
//                                      lastAttackTimestamp latch, the corrupt-latch
//                                      fail-closed NaN gate (#849 F2), latch release on
//                                      a new round + re-stamp (exact consumption mark
//                                      {round, activeCreature, lastAttackTimestamp}),
//                                      and the addExpiration-NEVER pin (#10 owner ruling
//                                      2026-12-20 — W-REACTION: the protection grant +
//                                      its rounds:1 removal expiration were REMOVED;
//                                      only addExpiration pins for this handler).
//  - .damage.test.js:                computeInterceptionReduction + resolveInterceptionDamageBonus
//                                      (roll + bonus, clamp to 0, null roll, zero damage),
//                                      applyHealingToTarget amounts and skip paths
//                                      (incl. the null-defender no-heal skip).
//  - .description.test.js:           baseDescription + attackDetails popup text templates,
//                                      combatSummary-null basic-description path.
//  - .logging.test.js:             addEntry ability_use entries (shape, names, amounts in log,
//                                      addEntry rejection handling).
//  - .returnValue.test.js:         popup envelope shape and automation pass-through on every
//                                      path (success + errors).
//  - .test.js (main):              early-return gates — no recent attack, shield/weapon
//                                      requirement (incl. magic-name parsing), range checks
//                                      (custom range, no-map, unavailable positions).
//  - .targetEffects.test.js (companion, outside sextet queue): the #10 REMOVAL absence census —
//                                      zero te bucket read/write, zero expiration, foreign
//                                      protection te byte-intact, damage lane byte-intact
//                                      (its charWrites census also pins the fresh-mark
//                                      success stamp shape — this lane pins the mark via
//                                      the release/re-stamp test instead).
//
// Deterministic: runtime/logService/dice/healing/expirations mocked, pure handler, exact
// pins — no churn expected.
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

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn(),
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

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as logService from '../../../ui/logService.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ─────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const playerName = 'EvasiveFighter';
const defenderName = 'HexWarlock';
const attackerName = 'Wight 1';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        proficiency: 6,
        inventory: { equipped: ['Shortsword', 'Shield'] },
        equipment: [
            { name: 'Shield', armor_category: 'Shield' },
            { name: 'Shortsword', equipment_category: 'Weapon' },
        ],
        ...overrides,
    };
}

function makeAction() {
    return {
        name: 'Interception',
        automation: {
            type: 'interception',
            trigger: 'creature_hits_ally_within_5ft',
            range: '5_ft',
            damageExpression: '1d10',
            damageType: '',
            damageBonusExpression: 'proficiency_bonus',
            requiresShieldOrWeapon: true,
            casting_time: '1 reaction',
            hasAutomation: true,
        },
    };
}

function makeAttackEvent(timestamp) {
    return {
        // #803 rollType gate (ruling 2026-12-19 :1119): Interception is an
        // attack-only lane, so the canonical trigger fixture is an attack record.
        rollType: 'attack',
        attackerName,
        targetName: defenderName,
        d20: 6,
        bonus: 4,
        hit: true,
        targetAc: 9,
        primaryDamage: 8,
        rawDamage: 8,
        actualDamage: 8,
        damageTypes: ['slashing'],
        timestamp,
    };
}

function setupAttack(round, timestamp) {
    damageUtils.getCombatContext.mockResolvedValue({ round, activeCreatureName: attackerName });
    damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: makeAttackEvent(timestamp),
        attackerName,
        targetName: defenderName,
        primaryDamage: 8,
        secondaryDamage: 0,
        totalDamage: 8,
        damageTypes: ['slashing'],
    });
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 8, newHp: 68 });
}

function withConsumptionMark(mark) {
    useRuntimeState.getRuntimeValue.mockImplementation((characterKey, propertyName) => {
        if (characterKey === 'campaign' && propertyName === 'targetEffects') return [];
        if (characterKey === playerName && propertyName === 'interceptionUsedRound') return mark;
        return null;
    });
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler reaction consumption (FS-008)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
        useRuntimeState.getRuntimeValue.mockImplementation((characterKey, propertyName) => {
            if (characterKey === 'campaign' && propertyName === 'targetEffects') return [];
            return null;
        });
    });

    // The spent-round refusal (W13=A unlogged-refusal family, tail-B): the
    // round-latch denial logs exactly one row via the fleet refusalLog canon
    // before the popup; token 'already_used_this_round' REUSED (fleet PP19 —
    // the reactionDamage:189 twin). Three legs cover every branch of
    // isReactionSpent: the canonical same-trigger double-click, the
    // round-economy leg (different trigger, same round), and the cross-round
    // same-trigger leg — the ONLY leg that fails if the sameTrigger
    // (lastAttackTimestamp) branch is dropped, since the round leg alone
    // would still refuse the first two.
    it.each([
        { label: 'same trigger, same round', round: 4, attackTs: 1000, latch: { round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 } },
        { label: 'different trigger, same round', round: 4, attackTs: 2000, latch: { round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 } },
        { label: 'same trigger, new round', round: 5, attackTs: 1000, latch: { round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 } },
    ])('refuses a spent reaction — $label: popup + one refusal row, zero writes', async ({ round, attackTs, latch }) => {
        setupAttack(round, attackTs);
        withConsumptionMark(latch);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already been used this round');
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        // Unfrozen clock ⇒ count + objectContaining.
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'interception_refused',
            reason: 'already_used_this_round',
            characterName: playerName,
            description: 'Interception refused: already used this round — your Reaction is spent until your next turn. Nothing spent.',
        }));
    });

    // fixpass#849 census F2 — ROUND-LATCH FAMILY FIX WAVE BATCH B: the
    // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
    // BOTH corrupt under the canonical superset { round, activeCreature,
    // lastAttackTimestamp } shape — the guard must fail closed (popup refusal,
    // zero rows, zero writes) instead of answering "not used" and re-firing the
    // damage-reduction + heal in the same round.
    it('corrupt latch fails closed — no heal, no expiration, no roll, no refusal row, one loud console.error', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            for (const face of ['Interception', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
                setupAttack(4, 1000);
                withConsumptionMark(face);
                errSpy.mockClear();

                const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('Interception could not be used — its stored round latch is invalid. Nothing was spent.');
                expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
                expect(expirations.addExpiration).not.toHaveBeenCalled();
                expect(diceRoller.rollExpression).not.toHaveBeenCalled();
                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
            }
        } finally {
            errSpy.mockRestore();
        }
    });

    // Latch release + re-stamp (this lane's stampInterceptionRound pin): a mark
    // from a previous round must NOT block, and the success path re-stamps the
    // exact { round, activeCreature, lastAttackTimestamp } mark. (The
    // fresh-mark first-use stamp shape is pinned by the strongest census in
    // .targetEffects.test.js — exactly-one char write — and every sibling
    // success path runs it.)
    it('allows use again on a new round and re-stamps the consumption mark', async () => {
        setupAttack(5, 2000);
        withConsumptionMark({ round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('popup');
        // Positive success proof (not merely "not a refusal").
        expect(result.payload.description).toContain('interpose yourself');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            playerName,
            'interceptionUsedRound',
            { round: 5, activeCreature: attackerName, lastAttackTimestamp: 2000 },
            campaignName
        );
    });

    it('schedules NO expiration on the success path — #10 removed the protection grant with its rounds:1 removal', async () => {
        setupAttack(4, 1000);

        await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        // #10 (owner ruling 2026-12-20 — W-REACTION): the pre-ruling handler
        // scheduled a remove_target_effect 'protection' expiration after 1 round
        // to expire the Disadvantage te it granted. The grant is GONE (both
        // books verified damage-reduction-only), so NOTHING is scheduled —
        // strongest form: the mock was never called at all.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
});
