// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// interceptionHandler — lane: DESCRIPTION COMPOSITION. Pins the player-facing
// popup text this handler composes: the baseDescription heading/interposition
// template (featureName resolution incl. the run2#1876 'Feature' fallback),
// the attackDetails attack-roll line templates (canonical HIT line + the
// placeholder fallbacks 'vs AC —', '+ 0', 'd20(undefined)' and '→ <b>MISS</b>'),
// and the actualHeal heal-note render/skip.
//
// Seam discipline — deliberately NOT re-pinned here (owned elsewhere):
//  - payload.name envelope wiring (default + Feature fallback) → .returnValue.test.js.
//  - damage-section numeric content ('Original damage:', reduction, reduced)
//    → .damage.test.js full-string pins (the bare prefixes are substrings there).
//  - Disadvantage-clause absence (#10 removal) → .targetEffects.test.js.
//  - combatSummary-null refusal copy → main .test.js combat-summary gate
//    (strictly stronger: exact string + zero-write census + refusal row).
//
// Deterministic: pure handler; runtime/log/dice/healing/range/rollback mocked;
// own-composition string pins — no churn expected.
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

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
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

function makeShieldUser() {
    return {
        name: playerName,
        proficiency: 3,
        inventory: { equipped: ['Shield'] },
        equipment: [{ name: 'Shield', armor_category: 'Shield' }],
    };
}

function makeAction(overrides = {}) {
    const { automation, ...rest } = overrides;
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
            ...automation,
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

// Stub findLastAttack with the canonical lastAttack overridden per scenario
// (attackDetails placeholder rendering under test).
function stubAttackEvent(eventOverrides) {
    damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { ...makeCombatSummary().lastAttack, ...eventOverrides },
        attackerName,
        targetName: defenderName,
        primaryDamage: 12,
        secondaryDamage: 0,
        totalDamage: 12,
        damageTypes: ['slashing'],
    });
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler description', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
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
        diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    });

    // The heading draws the SAME resolved featureName as every other face
    // (run2#1876: the raw action.name used to render the literal "undefined"
    // into the popup heading next to "Feature" log copy).
    it.each([
        {
            label: 'default name',
            action: () => makeAction(),
            heading: '<b>Interception</b><br/>You interpose yourself between Goblin and Rogue.',
        },
        {
            label: 'custom name',
            action: () => makeAction({ name: 'MyInterception' }),
            heading: '<b>MyInterception</b>',
        },
        {
            label: 'absent name (Feature fallback)',
            action: () => makeAction({ name: undefined }),
            heading: '<b>Feature</b><br/>You interpose yourself',
        },
    ])('composes the heading from the resolved featureName — $label', async ({ action, heading }) => {
        const result = await handle(action(), makeShieldUser(), campaignName, mapName);

        expect(result.payload.description).toContain(heading);
        expect(result.payload.description).not.toContain('undefined');
    });

    it.each([
        {
            label: 'canonical hit',
            event: {},
            line: 'Attack roll: d20(15) + 5 = 20 vs AC 16 → <b>HIT</b>',
        },
        {
            label: 'null targetAc renders the em-dash placeholder',
            event: { targetAc: null },
            line: 'Attack roll: d20(15) + 5 = 20 vs AC — → <b>HIT</b>',
        },
        {
            label: 'null bonus renders + 0',
            event: { bonus: null },
            line: 'Attack roll: d20(15) + 0 = 15 vs AC 16 → <b>HIT</b>',
        },
        {
            label: 'missing d20 renders the raw undefined/NaN interpolation',
            event: { d20: undefined },
            line: 'Attack roll: d20(undefined) + 5 = NaN vs AC 16',
        },
        {
            label: 'falsy hit renders MISS',
            event: { hit: undefined },
            line: 'Attack roll: d20(15) + 5 = 20 vs AC 16 → <b>MISS</b>',
        },
    ])('renders the attack roll line — $label', async ({ event, line }) => {
        stubAttackEvent(event);

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        expect(result.payload.description).toContain(line);
    });

    it('renders the heal note with the exact healed amount, and omits it when the reduction is zero', async () => {
        // roll 5 + proficiency 3 = 8 reduction on 12 original damage →
        // actualHeal = min(8, 12) = 8.
        const hit = await handle(makeAction(), makeShieldUser(), campaignName, mapName);
        expect(hit.payload.description).toContain('The target healed for 8 HP.');

        // Zero reduction (no roll, no bonus) → no heal, no note.
        diceRoller.rollExpression.mockReturnValue({ total: 0, rolls: [], modifier: 0 });
        const zeroReduction = await handle(
            makeAction({ automation: { damageBonusExpression: '' } }),
            makeShieldUser(),
            campaignName,
            mapName
        );
        expect(zeroReduction.payload.description).not.toContain('healed for');
    });
});