// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// interceptionHandler — lane: RETURN VALUE ENVELOPE (the pass-through contract
// callers consume from the automation router: registry `interception: handleInterception`).
//
// Seam map (each lane owns what it pins; do not duplicate across lanes):
//  - .consumption.test.js:           isReactionSpent gate legs, corrupt-latch NaN gate,
//                                      latch release/re-stamp, no-side-effect guards.
//  - .damage.test.js:                computeInterceptionReduction + resolveInterceptionDamageBonus,
//                                      applyHealingToTarget amounts and skip paths.
//  - .description.test.js:           baseDescription + attackDetails popup text templates
//                                      (delegates the payload.name envelope wiring — incl. the
//                                      'Feature' fallback — to THIS lane).
//  - .logging.test.js:               addEntry ability_use entries (shape, names, amounts).
//  - .returnValue.test.js (THIS):    envelope key set on EVERY return path (success + all
//                                      early returns), payload.type constant, payload.name =
//                                      the resolved featureName (action.name || 'Feature' —
//                                      no face ever sees undefined), the `resolved` marker on
//                                      the success face only (ledger #21 Design I), automation
//                                      passed through by reference. Shape only — gate behavior
//                                      and description/log content owned elsewhere.
//  - .test.js (main):                early-return gate behavior (no attack/rollType,
//                                      shield/weapon, range, combat-summary, self-exclusion).
//  - .targetEffects.test.js:         the #10 removal absence census (zero te writes).
//
// Deterministic: every handler import mocked, pure return-shape pins, no timer or
// wall-clock coupling — no churn expected.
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
        inventory: { equipped: ['Shield'] },
        equipment: [{ name: 'Shield', armor_category: 'Shield' }],
        ...overrides,
    };
}

// Trailing-`...overrides` replace-wholesale defect fixed here: automation patches
// merge INTO the defaults, they never replace the automation object wholesale.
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

// The envelope contract every return path of the handler must satisfy. The
// top-level key set diverges BY DESIGN (ledger #21 Design I): the APPLIED
// (resolution) face carries the `resolved` marker; refusal faces do not —
// "refusals do NOT charge" is the default, so an unmarked envelope is the
// refusal leg and the marked one the resolution leg.
function expectEnvelope(result, action, resolved = false, expectedName = action.name) {
    expect(result.type).toBe('popup');
    expect(Object.keys(result).sort()).toEqual(resolved ? ['payload', 'resolved', 'type'] : ['payload', 'type']);
    expect(Object.keys(result.payload).sort()).toEqual(['automation', 'description', 'name', 'type']);
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe(expectedName);
    expect(typeof result.payload.description).toBe('string');
    expect(result.payload.automation).toBe(action.automation);
    if (resolved) expect(result.resolved).toBe(true);
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler return value envelope', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
        targetResolver.resolveMapPositions.mockResolvedValue({
            attackerPos: { x: 0, y: 0 },
            targetPos: { x: 1, y: 0 },
        });
        rangeCheck.isWithinRange.mockResolvedValue(true);
        damageUtils.getCombatContext.mockResolvedValue({ round: 4, activeCreatureName: attackerName });
        damageRollback.findLastAttack.mockResolvedValue({
            attackEvent: {
                // #803 rollType gate (ruling 2026-12-19 :1119): attack-only lane.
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
                timestamp: 1000,
            },
            attackerName,
            targetName: defenderName,
            primaryDamage: 12,
            secondaryDamage: 0,
            totalDamage: 12,
            damageTypes: ['slashing'],
        });
    });

    it('success path returns popup envelope with exact key set and automation passed through by reference', async () => {
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, mapName);

        // ledger #21 Design I — the applied (resolution) face carries the marker.
        expectEnvelope(result, action, true);
    });

    // run2#1876 name-fallback facet: the file resolves the identity ONCE
    // (`featureName = action.name || 'Feature'` at the top of handle) and every
    // consumer-visible face draws from it — the popup header renders
    // payload.name directly (CharSheet.modals.jsx renderPopup automation_info
    // face), so a raw `action.name` face rendered an EMPTY header next to
    // "Feature" copy. Pin: with the name absent, BOTH the success payload.name
    // and the makePopup refusal faces carry the resolved 'Feature'.
    it('absent action.name resolves to the Feature fallback on the success AND refusal envelopes', async () => {
        const act = makeAction({ name: undefined });
        const success = await handle(act, makePlayerStats(), campaignName, mapName);

        expectEnvelope(success, act, true, 'Feature');

        // The makePopup refusal face (the already-used gate — the refusal that
        // routes through makePopup rather than an inline popup literal).
        useRuntimeState.getRuntimeValue.mockImplementation((characterKey, propertyName) => {
            if (characterKey === playerName && propertyName === 'interceptionUsedRound') {
                return { round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 };
            }
            return null;
        });
        const refusalAct = makeAction({ name: undefined });
        const refusal = await handle(refusalAct, makePlayerStats(), campaignName, mapName);

        expectEnvelope(refusal, refusalAct, false, 'Feature');
    });

    // One row per early-return path in handle(). Each pins only the envelope +
    // automation identity — gate behavior and description text are other lanes' seams.
    // `probe` is a call-seam identifier proving the row actually short-circuited at
    // its claimed gate rather than silently falling through to a later path.
    const earlyReturnPaths = [
        {
            label: 'no recent attack (custom action name)',
            action: () => makeAction({ name: 'Guarding Strike' }),
            divert: () => damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: null,
                attackerName: null,
                targetName: null,
                totalDamage: 0,
            }),
            probe: () => expect(damageUtils.getCombatContext).not.toHaveBeenCalled(),
        },
        {
            label: 'no shield or weapon equipped',
            stats: { inventory: { equipped: [] }, equipment: [] },
            probe: () => expect(rangeCheck.isWithinRange).not.toHaveBeenCalled(),
        },
        {
            label: 'attacker out of range',
            divert: () => rangeCheck.isWithinRange.mockResolvedValue(false),
            probe: () => expect(damageUtils.getCombatContext).not.toHaveBeenCalled(),
        },
        {
            label: 'combat summary unavailable',
            divert: () => damageUtils.getCombatContext.mockResolvedValue(null),
            probe: () => {
                // Reached THIS gate, and the press fell through to nothing (the
                // latch read + stamp never ran).
                expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
                expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            },
        },
        {
            label: 'reaction already spent this round',
            divert: () => useRuntimeState.getRuntimeValue.mockImplementation((characterKey, propertyName) => {
                if (characterKey === playerName && propertyName === 'interceptionUsedRound') {
                    return { round: 4, activeCreature: attackerName, lastAttackTimestamp: 1000 };
                }
                return null;
            }),
            probe: () => {
                // The latch READ ran (this gate), the stamp never did.
                expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'interceptionUsedRound');
                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            },
        },
        {
            // fixpass#20 twin: the RAW "target other than you" self-exclusion —
            // the last early return in handle(), after the isReactionSpent latch.
            label: 'the attack targeted the player (self-exclusion)',
            divert: () => damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: {
                    // #803 rollType gate (ruling 2026-12-19 :1119): attack-only lane —
                    // the record must be an attack to reach the self-exclusion gate.
                    rollType: 'attack',
                    attackerName,
                    targetName: playerName,
                    d20: 15,
                    bonus: 5,
                    hit: true,
                    targetAc: 16,
                    damageTypes: ['slashing'],
                    timestamp: 1000,
                },
                attackerName,
                targetName: playerName,
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['slashing'],
            }),
            probe: () => {
                // Past the combat-summary AND latch gates (both reads ran), the
                // self-exclusion refusal, nothing written.
                expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
                expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'interceptionUsedRound');
                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            },
        },
    ];

    it.each(earlyReturnPaths)('early return — $label: same envelope, automation passed through', async ({ divert, stats, action, probe }) => {
        divert?.();
        const act = action ? action() : makeAction();

        const result = await handle(act, makePlayerStats(stats), campaignName, mapName);

        expectEnvelope(result, act);
        probe();
    });
});
