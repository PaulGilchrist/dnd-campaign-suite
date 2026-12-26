// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-342 Stunning Strike row-gate lane (gateStunningStrike / markStunningStrikeUsed):
// a save_only 'Stunning Strike' row (trigger monk_weapon_or_unarmed_hit) arms ONLY on your
// own melee HIT (not auto-miss), once per turn, with a legal OTHER-creature target CURRENTLY
// armed (stale/self-armed targets refuse BEFORE any spend — zero-spend refusal, §5).
// Every refusal is popup + log with ZERO runtime writes and ZERO dispatch, BEFORE any
// Focus Point pre-spend. Positive leg pins the spend seam byte-exact: 1 FP written first,
// round-attributed latch stamp second, target-named spend log, then executeHandler dispatch
// (the save-dispatch args). Save resolution + condition granting live in saveOnlyHandler.js
// — pinned in saveOnlyHandler.test.js and contextBuilder-sync.stunning-strike.test.js.
// Owned elsewhere: FP-cost + after_casting_action_spell refusals → useCharActionsAutomation.test.js;
// after_attack_action read-gate → .cla143-gate.test.js; Fleet Step grant → .fleetStep.test.js;
// FP spending for automation:{} Stunning Strike rows → .test.early-returns.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsAutomation from './useCharActionsAutomation.js';
import { createHooks, campaignName, basePlayerStats } from './useCharActionsAutomation.test.setup.js';

// Seam isolation — each mock maps 1:1 to a direct import of useCharActionsAutomation.js whose
// heavy outbound graphs (divine intervention → buffHandler → automation/index, spell cast)
// the Stunning Strike lane never touches. damageUtils.getCombatContext is the gate's live-round
// read: the round is hoisted so latch comparisons pin to the combat-context value, not to a
// hardcoded round buried in a mock factory.
vi.mock('../../services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js', () => ({
    handle: vi.fn(),
    onSpellSelected: vi.fn(),
}));
vi.mock('../../services/rules/spells/spellCastService.js', () => ({
    executeSpellCast: vi.fn(),
}));
const { combatRound } = vi.hoisted(() => ({ combatRound: { current: 4 } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ round: combatRound.current, creatures: [] })),
    getTargetFromAttacker: vi.fn(),
}));
// W11(a) one-writer-per-key: the latch stamp rides markOncePerTurn (canonical
// { round, activeCreature } writer) — mocked module-idiom (CharActions.automation
// .test.jsx precedent); the stamp's byte contract is owned by oncePerTurn.test.js.
vi.mock('../../services/automation/common/oncePerTurn.js', () => ({
    markOncePerTurn: vi.fn(() => Promise.resolve({})),
}));
import { markOncePerTurn } from '../../services/automation/common/oncePerTurn.js';
// The gate's target-validity leg resolves the armed target with the SAME helper
// saveOnlyHandler's resolveTarget wraps — configured per-test. vi.clearAllMocks
// preserves mockReturnValue implementations, so beforeEach mockReset()s it back
// to a no-op; every test that reaches the target leg stamps its own value.
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';

const SS_ACTION = {
    name: 'Stunning Strike',
    automation: {
        type: 'save_only',
        trigger: 'monk_weapon_or_unarmed_hit',
        cost: { resource: 'focus_points', amount: 1 },
        saveType: 'CON',
        saveDc: 'ability',
        saveAbility: 'WIS',
        oncePerTurn: true,
    },
};

const HIT = { attackerName: 'TestFighter', weaponType: 'melee', hit: true, targetName: 'Thug 1' };

// Fresh fixtures per mount; GRV supplies every key the SS path reads
// (activeBuffs, lastAttack, latch, focusPoints) — store-shaped, key-based.
function makeHarness({ rules = '2024', lastAttack, used, focusPoints = 4 } = {}) {
    const getRuntimeValue = vi.fn((charKey, key) => {
        if (key === 'activeBuffs') return [];
        if (key === 'focusPoints') return focusPoints;
        if (key === 'lastActionSpellCast') return null;
        if (key === 'lastAttack') return lastAttack;
        if (key === '_StunningStrike_usedRound') return used;
        return undefined;
    });
    const setRuntimeValue = vi.fn().mockResolvedValue(undefined);
    const hooks = createHooks({
        playerStats: { ...basePlayerStats, rules },
        getRuntimeValue,
        setRuntimeValue,
        // Null result short-circuits after dispatch, before result-shape processing
        // (popup/modal/roll dispatch shapes are pinned in the base .test.js lane).
        executeHandler: vi.fn().mockResolvedValue(null),
    });
    return { hooks, setRuntimeValue };
}

describe('CLA-342 Stunning Strike row gate (own melee hit, once per turn)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getTargetFromAttacker.mockReset();
        combatRound.current = 4;
    });

    it.each([
        { branch: 'no lastAttack stored', lastAttack: undefined, reason: 'Last attack was not made by you.' },
        { branch: 'last attack made by another creature', lastAttack: { ...HIT, attackerName: 'SomeoneElse' }, reason: 'Last attack was not made by you.' },
        { branch: 'last melee attack missed', lastAttack: { ...HIT, hit: false }, reason: 'Last melee attack did not hit.' },
        { branch: 'last attack was ranged', lastAttack: { ...HIT, weaponType: 'ranged' }, reason: 'Requires a melee weapon attack.' },
        { branch: 'last attack was an auto-miss', lastAttack: { ...HIT, isAutoMiss: true }, reason: 'Requires a melee weapon attack.' },
        { branch: 'once-per-turn latch armed this round', lastAttack: HIT, used: { round: 4, activeCreature: 'TestFighter' }, reason: 'Once per turn — already used this turn.' },
    ])('refuses — $branch: byte-exact popup + blocked log, ZERO writes, ZERO dispatch (live round 4)', async ({ lastAttack, used, reason }) => {
        const { hooks, setRuntimeValue } = makeHarness({ lastAttack, used });

        await useCharActionsAutomation(hooks).handleAutomationAction(SS_ACTION);

        expect(hooks.setPopupHtml).toHaveBeenCalledWith(`<b>Stunning Strike</b><br/>${reason}`);
        expect(hooks.addEntry).toHaveBeenCalledTimes(1);
        expect(hooks.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Stunning Strike',
            description: `Stunning Strike blocked — ${reason}`,
        });
        // The refusal sits BEFORE the Focus pre-spend: the injected setter has no
        // calls at all — no focusPoints write, no latch stamp.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(markOncePerTurn).not.toHaveBeenCalled();
        expect(hooks.executeHandler).not.toHaveBeenCalled();
    });

    it.each([
        { rules: '2024', spendWord: 'Focus Point' },
        { rules: '5e', spendWord: 'ki point' },
    ])('arms on a qualifying melee hit ($rules): spends 1 FP, stamps round-attributed latch, logs spend by target, dispatches save', async ({ rules, spendWord }) => {
        combatRound.current = 7;
        // A legal OTHER-creature target is currently armed — the gate's target
        // leg must admit and let the spend/dispatch lane run.
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1' });
        const { hooks, setRuntimeValue } = makeHarness({
            rules,
            lastAttack: HIT,
            // Stale latch from round 2 — round advanced, so the gate must admit.
            used: { round: 2, activeCreature: 'TestFighter' },
            focusPoints: 4,
        });

        await useCharActionsAutomation(hooks).handleAutomationAction(SS_ACTION);

        // Write seam byte-exact and ordered: FP spend (4→3) lands before the
        // latch stamp (now the canonical markOncePerTurn writer — W11(a)
        // one-writer-per-key; the direct object literal it replaced wrote the
        // same { round, activeCreature } bytes).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestFighter', 'focusPoints', 3, campaignName);
        expect(markOncePerTurn).toHaveBeenCalledTimes(1);
        expect(markOncePerTurn).toHaveBeenCalledWith('Stunning Strike', '_StunningStrike_usedRound', expect.objectContaining({ name: 'TestFighter' }), campaignName);
        expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(markOncePerTurn.mock.invocationCallOrder[0]);
        // Save-dispatch seam: the exact row + live stats reach the handler registry.
        expect(hooks.executeHandler).toHaveBeenCalledWith(SS_ACTION, hooks.playerStats, campaignName, 'test-map', []);
        expect(hooks.addEntry).toHaveBeenCalledTimes(1);
        expect(hooks.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Stunning Strike',
            description: `Stunning Strike — expended 1 ${spendWord} to attempt to stun Thug 1.`,
        });
        // Positive leg reached dispatch, so the absence of any refusal popup is real gating.
        expect(hooks.setPopupHtml).not.toHaveBeenCalled();
    });

    // Target-validity leg — the armed target can go stale (GM empties the dropdown)
    // or be self-armed AFTER the qualifying hit landed. Refusal must fire in the
    // gate, BEFORE spendMonkFocusPoint: no focusPoints write, no latch stamp, no
    // spend log, no dispatch — popup + ONE <feature>_refused automation row with the
    // reason token, wording byte-identical to saveOnlyHandler's own refusal.
    // Ruleset-agnostic by construction (refuseStaleStunningStrikeTarget never reads
    // playerStats.rules), so one row per token; the 5e spend-through of this leg is
    // already pinned by the 5e positive arm test above.
    describe('target-validity leg (stale/self-armed target after the hit): zero-spend refusal', () => {
        it.each([
            {
                token: 'no_target',
                armed: null,
                message: 'No target selected — Stunning Strike requires another creature. Select a target in combat first.',
            },
            {
                token: 'cannot_target_self',
                armed: { name: 'TestFighter' },
                message: "You can't target yourself with Stunning Strike — it requires another creature.",
            },
        ])('refuses $token: popup + exactly one stunning_strike_refused row, focusPoints UNCHANGED, latch NOT stamped, no dispatch', async ({ token, armed, message }) => {
            getTargetFromAttacker.mockReturnValue(armed);
            const { hooks, setRuntimeValue } = makeHarness({ lastAttack: HIT, focusPoints: 4 });

            await useCharActionsAutomation(hooks).handleAutomationAction(SS_ACTION);

            expect(hooks.setPopupHtml).toHaveBeenCalledWith(`<b>Stunning Strike</b><br/>${message}`);
            // ONE refusal row only — the gate blocks before executeHandler, so the
            // handler-level (defense-in-depth) refusal never also fires.
            expect(hooks.addEntry).toHaveBeenCalledTimes(1);
            expect(hooks.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                characterName: 'TestFighter',
                automationType: 'stunning_strike_refused',
                name: 'Stunning Strike',
                description: `Stunning Strike refused — ${token}: ${message}`,
            }));
            // Zero-spend: no focusPoints decrement, no _StunningStrike_usedRound
            // stamp (the latch rides the mocked markOncePerTurn writer — assert cold).
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(markOncePerTurn).not.toHaveBeenCalled();
            expect(hooks.executeHandler).not.toHaveBeenCalled();
        });
    });
});
