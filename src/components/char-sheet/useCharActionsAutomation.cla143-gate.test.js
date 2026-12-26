// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-143 READ-side gate lane: the feature-row lane must gate `after_attack_action`
// rows on `_attackActionTakenRound === getCurrentCombatRound()` — refusal (popup +
// byte-exact `<feature>_refused` log, §5 convention) with ZERO writes, or proceed
// with the Focus pre-spend (exactly 1, CLA-159) and dispatch.
// Refusal faces (one it.each, one row per distinct read shape): never armed (the
// B5-1 null leg = 0, finite by contract), stale round (round-wrap re-arm), and the
// corrupt `.round` face — B5-1 fail-closed + ONE loud console.error (:226-230);
// normal refusals stay SILENT (popup + audit log only), which the loud=0 pin holds.
// A `{ round: 0 }` face is deliberately NOT tested: getCurrentCombatRound is
// 1-based (`cs.round ?? 1`, combatData.js) so a round-0 stamp can never exist, and
// against any live round it converts to the same value as the null leg.
// Owned elsewhere: latch WRITE seam → useCharActionsAttackHandlers.cla143-stamp.test.js;
// Fleet Step grant → useCharActionsAutomation.fleetStep.test.js (its refusal case is
// the no-arm contrast, not this gate's log/zero-write contract);
// after_casting_action_spell refusal + FP cost math → useCharActionsAutomation.test.js
// (rows there carry no trigger, so the CLA-143 gate never fires in that suite).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsAutomation from './useCharActionsAutomation.js';

// Live combat round as a controllable prop so the gate comparison is pinned to
// getCurrentCombatRound() itself, not to a hardcoded round 1.
const { combatRound } = vi.hoisted(() => ({ combatRound: { current: 5 } }));

// Seam isolation — each mock maps 1:1 to a direct import of useCharActionsAutomation.js,
// keeping the hook's unrelated outbound lanes (divine intervention, spell cast, stunning
// strike context, class-feature FP fallback) inert. combatData keeps the extra keys its
// live unmocked consumers (buffHandler → expirations → expireStaleEffects, :L7) import.
vi.mock('../../services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js', () => ({
    onSpellSelected: vi.fn(),
    handle: vi.fn(),
}));
vi.mock('../../services/rules/spells/spellCastService.js', () => ({
    executeSpellCast: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));
vi.mock('../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => combatRound.current),
    getCombatSummary: vi.fn(),
    getActiveCreatureName: vi.fn(),
    loadCombatSummary: vi.fn(),
}));

const campaignName = 'test-campaign';

const flurryRow = {
    name: 'Heightened Flurry of Blows',
    automation: {
        type: 'bonus_attacks',
        attacks: 3,
        attackType: 'unarmed_strike',
        cost: { resource: 'focus_points', amount: 1 },
        trigger: 'after_attack_action',
        casting_time: '1 bonus action',
    },
};

const monkStats = {
    name: 'Disciplined_Monk',
    level: 20,
    rules: '2024',
    class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 20 }] },
    abilities: [{ name: 'Wisdom', bonus: 5 }],
    specialActions: [],
};

// latchFace is the RAW stored `_attackActionTakenRound` shape the gate reads
// (null / { round } / corrupt { round }) — tests supply faces, never derived values.
function createHarness(latchFace) {
    const getRuntimeValue = vi.fn((charKey, key) => {
        if (key === 'activeBuffs') return [];
        if (key === 'focusPoints') return 20;
        if (key === '_attackActionTakenRound') return latchFace;
        return undefined;
    });
    const hooks = {
        cannotAct: false,
        playerStats: monkStats,
        campaignName,
        mapName: 'test-map',
        characters: [],
        getRuntimeValue,
        setRuntimeValue: vi.fn(() => Promise.resolve()),
        setPopupHtml: vi.fn(),
        setModalState: vi.fn(),
        modalState: {},
        rollDamage: vi.fn(),
        rollAttack: vi.fn(),
        // Null result short-circuits before dispatch side effects (result
        // shapes and the Fleet Step grant are pinned in their own lanes).
        executeHandler: vi.fn(() => Promise.resolve(null)),
        addEntry: vi.fn(() => Promise.resolve()),
        onBuffsChange: vi.fn(),
    };
    return hooks;
}

describe('CLA-143 after_attack_action gate (row lane, read side)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        combatRound.current = 5;
    });

    it.each([
        { latch: null, loud: 0, branch: 'no latch stored — never armed' },
        { latch: { round: 3, activeCreature: 'Disciplined_Monk' }, loud: 0, branch: 'armed on a previous round (round-wrap re-arm)' },
        { latch: { round: 'abc', activeCreature: 'Disciplined_Monk' }, loud: 1, branch: 'corrupt .round face — B5-1 fails closed LOUD' },
    ])('refuses Flurry with zero writes and zero dispatch — $branch (live round 5)', async ({ latch, loud }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const hooks = createHarness(latch);
            await useCharActionsAutomation(hooks).handleAutomationAction(flurryRow);

            expect(hooks.setPopupHtml).toHaveBeenCalledWith('<b>Heightened Flurry of Blows</b><br/>You must take the Attack action first.');
            expect(hooks.addEntry).toHaveBeenCalledTimes(1);
            expect(hooks.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                characterName: 'Disciplined_Monk',
                automationType: 'heightened_flurry_of_blows_refused',
                name: 'Heightened Flurry of Blows',
                description: 'Heightened Flurry of Blows refused — no_attack_action_taken: You must take the Attack action first.',
                timestamp: expect.any(Number),
            });
            // Focus is 20 (>0): the refusal sits BEFORE the pre-spend and burns nothing —
            // the injected setter has no calls at all, not just no focusPoints write.
            expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
            expect(hooks.executeHandler).not.toHaveBeenCalled();
            // Loud ONLY for the corrupt read — the silent-NaN regression this pins:
            // a normal refusal surfaces via popup + audit log alone, never console noise.
            expect(errSpy).toHaveBeenCalledTimes(loud);
        } finally {
            errSpy.mockRestore();
        }
    });

    it('proceeds when the latch matches the live round: FP spends exactly 1, then dispatch', async () => {
        const hooks = createHarness({ round: combatRound.current, activeCreature: 'Disciplined_Monk' });
        await useCharActionsAutomation(hooks).handleAutomationAction(flurryRow);

        expect(hooks.executeHandler).toHaveBeenCalledWith(flurryRow, monkStats, campaignName, 'test-map', []);
        expect(hooks.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(hooks.setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 19, campaignName);
        // Positive leg reached the dispatch seam, so the absence of the refusal is real gating.
        expect(hooks.addEntry.mock.calls.filter(c => c[1].automationType === 'heightened_flurry_of_blows_refused')).toHaveLength(0);
    });
});
