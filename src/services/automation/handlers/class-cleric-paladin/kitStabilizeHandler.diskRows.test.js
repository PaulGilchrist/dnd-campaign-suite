// @maintained-by-ai 2026-12-15 — item-7 benefit-1 DISK-IMPORT pin (owner
// ruling "i new disk row", SESSION 10 2026-12-15; Data-Authority sanction for
// the new row). The 5e Healer feat's NEW kit_stabilize automation row must
// resolve END-TO-END: DISK row → REAL computeFeatBuffs 5e array expansion →
// REAL registry (executeHandler → HANDLER_MAP['kit_stabilize']) → REAL
// kitStabilizeHandler → the app's stabilize semantics + the +1 HP rider —
// instead of dead-ending anywhere. Disk-import precedent:
// tempHpBuffHandler.bareLaneDiskRows.test.js.
//
// The TEND row (benefit 2, #108 — INSURANCE, unmodified) shares the feat's
// automation ARRAY, so this lane also pins the tend row's dispatch stays
// intact: executeHandler's array resolution picks actionable[0] = tend, and
// the stabilize row never shadows it. SURFACING STATUS: ruled + landed
// (PP133 R1 / fixpass#363) — the kit row carries the builder's distinct
// display name "Healer's Kit Stabilize" and kit_stabilize is an
// INTERACTIVE_HANDLER_TYPES member, so the press surface renders + stays
// clickable (pinned by CharSpecialActions.uncovered.edge-cases.test.jsx);
// the registry dispatch is pinned here regardless.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

// healingHandler stands in for BOTH faces here: hasHealersKit (the kit gate
// the real handler reuses) and handle (the tend row's dispatcher — the registry
// imports it as handleHealing; the coexistence pin asserts it receives the
// tend entry byte-identically).
vi.mock('../healing/healingHandler.js', () => ({
    hasHealersKit: vi.fn(() => true),
    handle: vi.fn(() => Promise.resolve({ type: 'popup', payload: { type: 'automation_info', name: 'Healer', description: 'tend stub' } })),
}));

vi.mock('../../common/healingRoll.js', () => ({
    applyHealingDirectly: vi.fn(),
    logHealingToSSE: vi.fn(),
}));

import { executeHandler } from '../../index.js';
import { computeFeatBuffs } from '../../../character/featBuffService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import feats5e from '../../../../../public/data/feats.json';

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { resolveTarget } = await import('../../common/targetResolver.js');
const { applyHealingDirectly } = await import('../../common/healingRoll.js');
const { handle: handleTend } = await import('../healing/healingHandler.js');

const CAMPAIGN = 'TestCampaign';

const playerStats = {
    name: 'War_Cleric',
    level: 5,
    proficiency: 3,
    inventory: { equipped: ["Healer's Kit"], backpack: [] },
};

// Disk-row census: EXACTLY ONE 5e Healer feat (the 2024 counterpart lives in
// public/data/2024/feats.json with the per-benefit Battle Medic shape — a
// DIFFERENT lane, untouched per the ruling's 5e-side-only scope).
const healerRows = feats5e.filter(f => f.index === 'healer');

function runtimeHp(map) {
    return (name, key) => {
        if (map[name] && key in map[name]) return map[name][key]
        return undefined
    }
}

describe('item-7 benefit-1 disk rows — kit_stabilize end-to-end (owner ruling "i new disk row")', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('census: exactly one 5e Healer feat carrying a TWO-entry automation array — tend (byte-identical) then kit_stabilize', () => {
        expect(healerRows).toHaveLength(1);
        const automation = healerRows[0].automation;
        expect(Array.isArray(automation)).toBe(true);
        expect(automation).toHaveLength(2);
        // Benefit 2 (the #108 tend row) — byte-identical to its pre-dispatch
        // shape (the array ADDS; it never rewrites).
        expect(automation[0]).toEqual({
            type: 'healing',
            healExpression: '1d6 + 4 + healer_kit',
            action: 'action',
            uses: null,
            recharge: 'short_rest',
            casting_time: '1 action',
        });
        // Benefit 1 (the NEW sanctioned row). The description field joined the
        // row per the fixpass#677 ruling (owner 2026-12-18, Data-Authority
        // sanction): authored verbatim from benefits[0] so the specialActions
        // row body renders; the builder now transports it.
        expect(automation[1]).toEqual({
            type: 'kit_stabilize',
            healExpression: '1',
            description: "When you use a healer's kit to stabilize a dying creature, that creature also regains 1 hit point.",
            requiresHealersKit: true,
            action: 'action',
            casting_time: '1 action',
        });
    });

    it('the disk healExpression "1" resolves to the numeric 1 through the REAL house resolver (bareLaneDiskRows precedent)', () => {
        expect(evaluateAutoExpression('1', playerStats, playerStats.proficiency, playerStats.level)).toBe(1);
    });

    it('the REAL computeFeatBuffs 5e branch expands the array: both rows reach the feat pipeline under the feat name', () => {
        const buffs = computeFeatBuffs(healerRows[0], '5e');
        const healerFeatures = buffs.features.filter(f => f.name === 'Healer');
        expect(healerFeatures).toHaveLength(2);
        expect(healerFeatures[0].automation).toEqual(healerRows[0].automation[0]);
        expect(healerFeatures[1].automation).toEqual(healerRows[0].automation[1]);
        expect(healerFeatures[1].type).toBe('kit_stabilize');
    });

    it('the REAL registry dispatches the disk row end-to-end: executeHandler(kit_stabilize) → the real handler → stamp + exactly 1 HP + act row + popup', async () => {
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'War_Cleric', type: 'player' },
                { name: 'Ally1', type: 'player' },
            ],
        });
        getRuntimeValue.mockImplementation(runtimeHp({
            War_Cleric: { currentHitPoints: 12, hitPoints: 14 },
            Ally1: { currentHitPoints: 0, hitPoints: 11 },
        }));
        resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } });
        applyHealingDirectly.mockReturnValue({ maxHp: 11, newHp: 1, actualHeal: 1 });

        const result = await executeHandler(
            { name: 'Healer', description: 'Healer feat', automation: healerRows[0].automation[1] },
            playerStats,
            CAMPAIGN,
            null,
            []
        );

        // The stabilize stamp — Spare the Dying verbatim.
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathSaves', [true, true, true], CAMPAIGN);
        // The +1 HP rider — the disk expression through the real resolver.
        expect(applyHealingDirectly.mock.calls).toEqual([
            [playerStats, 'Ally1', 1, CAMPAIGN, 11],
        ]);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Ally1 becomes Stable and regains 1 Hit Point.');
        // The tend dispatcher was NEVER reached on the stabilize row.
        expect(handleTend).not.toHaveBeenCalled();
    });

    it('the tend row keeps its dispatch on the shared array: executeHandler([tend, stabilize]) resolves actionable[0] = tend and never shadows it with the stabilize row', async () => {
        const result = await executeHandler(
            { name: 'Healer', description: 'Healer feat', automation: healerRows[0].automation },
            playerStats,
            CAMPAIGN,
            null,
            []
        );

        // The tend lane (benefit-2 insurance) receives the tend entry
        // byte-identically — the #108 dispatch is preserved by the array.
        expect(handleTend).toHaveBeenCalledTimes(1);
        expect(handleTend.mock.calls[0][0].automation).toEqual(healerRows[0].automation[0]);
        // The stabilize handler never ran: zero stamp writes.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(applyHealingDirectly).not.toHaveBeenCalled();
        expect(result.payload.description).toBe('tend stub');
    });
});