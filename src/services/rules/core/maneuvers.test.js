// @maintained-by-ai 2026-10-21
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processManeuvers } from './maneuvers.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { clearDataCache } from '../../ui/dataLoader.js';
import maneuversData from '../../../../public/data/2024/maneuvers.json';

// Serve the real disk-backed 2024 maneuvers at the network boundary so the
// real loadManeuvers and renameMagicInitiateFeatures modules run unmocked.
const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => maneuversData,
}));
vi.stubGlobal('fetch', fetchMock);

const CHARACTER = 'TestFighter';
const CAMPAIGN = 'test-campaign';
const SELECTION_KEY = 'BattleMasterManeuvers_selection';

function makeFixtures() {
    const playerStats = {
        name: CHARACTER,
        rules: '2024',
        bonusActions: [],
        reactions: [],
        automation: { specialActions: [] },
    };
    const playerSummary = { campaignName: CAMPAIGN };
    const allFeatures = [];
    const collectAutomationFromFeatures = vi.fn(() => ({ specialActions: [] }));
    const mergeAutomationSpecialActions = vi.fn();
    return { playerStats, playerSummary, allFeatures, collectAutomationFromFeatures, mergeAutomationSpecialActions };
}

async function runWith(f, selection) {
    setRuntimeValue(CHARACTER, SELECTION_KEY, selection, CAMPAIGN);
    await processManeuvers(f.playerStats, f.playerSummary, f.allFeatures, f.collectAutomationFromFeatures, f.mergeAutomationSpecialActions);
}

describe('processManeuvers', () => {
    beforeEach(() => {
        fetchMock.mockClear();
        setRuntimeValue(CHARACTER, SELECTION_KEY, [], CAMPAIGN);
    });

    it('does nothing when no maneuvers are selected', async () => {
        const f = makeFixtures();
        await runWith(f, []);

        expect(f.allFeatures).toHaveLength(0);
        expect(f.collectAutomationFromFeatures).not.toHaveBeenCalled();
        expect(f.mergeAutomationSpecialActions).not.toHaveBeenCalled();
    });

    // Truth table: one row per actionType branch in maneuvers.js — selected
    // maneuver must land in the right container with the right automation type.
    // [selection, actionType, automation.type, container (null = allFeatures only), effect, trigger, range]
    it.each([
        ['Evasive Footwork', 'bonus_action', 'combat_superiority_bonus_action', 'bonusActions', 'ac_bonus_disengage', null, null],
        ['Riposte', 'reaction', 'combat_superiority_reaction', 'reactions', 'melee_attack_reaction', 'melee_attack_miss', null],
        ['Commander\'s Strike', 'grant_attack', 'combat_superiority_grant_attack', null, null, 'replace_attack', '30_ft'],
        ['Bait and Switch', 'movement', 'combat_superiority_movement', null, 'ac_bonus_and_swap', null, '5_ft'],
        ['Ambush', 'skill_check', 'combat_superiority_skill_check', null, null, null, null],
    ])('%s → %s', async (name, actionType, type, container, effect, trigger, range) => {
        const f = makeFixtures();
        await runWith(f, [name]);

        expect(f.allFeatures).toHaveLength(1);
        const feature = f.allFeatures[0];
        expect(feature.hasAutomation).toBe(true);
        expect(feature.automation).toMatchObject({ type, maneuverName: name, actionType, hasAutomation: true });
        expect(feature.automation.dieExpression).toBe('superiority_die');
        if (effect !== null) expect(feature.automation.effect).toBe(effect);
        if (trigger !== null) expect(feature.automation.trigger).toBe(trigger);
        if (range !== null) expect(feature.automation.range).toBe(range);
        if (actionType === 'grant_attack') expect(feature.automation.oncePerTurn).toBe(true);

        if (container) {
            expect(f.playerStats[container]).toEqual([feature]);
        } else {
            expect(f.playerStats.bonusActions).toHaveLength(0);
            expect(f.playerStats.reactions).toHaveLength(0);
        }
        expect(f.collectAutomationFromFeatures).toHaveBeenCalledWith(f.allFeatures, f.playerStats);
        expect(f.mergeAutomationSpecialActions).toHaveBeenCalledWith(f.playerStats);
    });

    it('skill_check maneuver with reactionSaveType adds a companion (Reaction) feature', async () => {
        const f = makeFixtures();
        await runWith(f, ['Commanding Presence']);

        const names = f.allFeatures.map(a => a.name);
        expect(names).toEqual(['Commanding Presence', 'Commanding Presence (Reaction)']);

        const companion = f.allFeatures[1].automation;
        expect(companion).toMatchObject({
            type: 'combat_superiority_commanding_presence_reaction',
            maneuverName: 'Commanding Presence',
            reactionSaveType: 'WIS',
            reactionEffect: 'disadvantage_next_attack',
            reactionDuration: 'until_end_of_next_turn',
            reactionRange: '30_ft',
            saveDc: 'ability',
            // B2-7 (owner ruling 2026-12-20): the maneuver save DC ability follows
            // the 2024 class data (classes.json Combat Superiority authors
            // saveAbility ["STR", "DEX"]) — the retired 'CHA' lane constant
            // contradicted it. The builder mirror resolves the array to the higher
            // modifier (pinned in combatSuperiority.mn004.test.js).
            saveAbility: ['STR', 'DEX'],
            hasAutomation: true,
        });
    });

    // No-fallback law pin (Q14, 2026-12-19): the companion builder no longer
    // defaults a missing reactionEffect to 'disadvantage_next_attack'. A data row
    // carrying reactionSaveType but no token must ride reactionEffect through as
    // EXACTLY undefined so executeActionManeuvers.js's W16(a) guard
    // (`!auto.reactionEffect` → loud refusal before any pay) catches the bad row
    // at execution time instead of the default silently masking it.
    it('a data row missing reactionEffect rides undefined through — no builder default', async () => {
        const f = makeFixtures();
        // URL-aware mock: only the maneuvers.json GET serves the synthetic
        // token-less row; the selection POST (setRuntimeValue) and any other
        // fetch keep the real-data shape. (A once-queue would be consumed by
        // the selection POST — order-fragile.)
        fetchMock.mockImplementation(async (url) => String(url).includes('maneuvers')
            ? { ok: true, json: async () => [{ name: 'Broken Presence', actionType: 'skill_check', description: 'd', reactionSaveType: 'WIS' }] }
            : { ok: true, json: async () => maneuversData });
        clearDataCache();
        try {
            await runWith(f, ['Broken Presence']);

            expect(f.allFeatures.map(a => a.name)).toEqual(['Broken Presence', 'Broken Presence (Reaction)']);
            const companion = f.allFeatures[1].automation;
            expect(companion.type).toBe('combat_superiority_commanding_presence_reaction');
            // The key exists with an undefined value — the canonical pass-through
            // shape that reaches the downstream `!auto.reactionEffect` refusal.
            expect('reactionEffect' in companion).toBe(true);
            expect(companion.reactionEffect).toBeUndefined();
            // BATCH 4 (owner ruling 2026-12-19): the sibling defaults STAY — they
            // are rules-defined constants (2024 PHB Commanding Presence: "within
            // 30 feet", "before the end of your next turn"), documented per site;
            // only reactionEffect's default was retired (#802) because a downstream
            // guard was being masked by it.
            expect(companion.reactionDuration).toBe('until_end_of_next_turn');
            expect(companion.reactionRange).toBe('30_ft');
        } finally {
            fetchMock.mockImplementation(async () => ({ ok: true, json: async () => maneuversData }));
            clearDataCache();
        }
    });

    // BATCH 4 provenance pins (owner ruling 2026-12-19, STAY verdicts): the
    // movement-branch range default is a rules-defined constant (2024 PHB Bait
    // and Switch: "When you're within 5 feet of a creature") and the
    // reaction-branch trigger default is absence-normalization (null = no
    // trigger authored — never a fabricated token). Both STAY: the rules value /
    // honest absence flows when a synthetic row omits the field.
    it('a movement row missing range rides the rules constant 5_ft; a reaction row missing trigger stays null', async () => {
        const f = makeFixtures();
        fetchMock.mockImplementation(async (url) => String(url).includes('maneuvers')
            ? { ok: true, json: async () => [
                { name: 'Broken Bait', actionType: 'movement', description: 'd', effect: 'ac_bonus_and_swap' },
                { name: 'Broken Riposte', actionType: 'reaction', description: 'd', effect: 'melee_attack_reaction' },
            ] }
            : { ok: true, json: async () => maneuversData });
        clearDataCache();
        try {
            await runWith(f, ['Broken Bait', 'Broken Riposte']);

            const byName = Object.fromEntries(f.allFeatures.map(a => [a.name, a.automation]));
            expect(byName['Broken Bait'].range).toBe('5_ft');
            expect(byName['Broken Riposte'].trigger).toBeNull();
        } finally {
            fetchMock.mockImplementation(async () => ({ ok: true, json: async () => maneuversData }));
            clearDataCache();
        }
    });

    // S252 F1 note: the ONLY attack_rider exception is the declaration row —
    // a row carrying the declaration trigger synthesizes the clickable
    // combat_superiority_declaration row (pinned below). Non-declaration
    // attack_rider rows (Disarming/Menacing/Sweeping — the post-hit rider
    // family) stay un-surfaced: the attack pipeline's rider prompts own them.
    it('attack_rider maneuvers are not surfaced here (handled by the attack pipeline)', async () => {
        const f = makeFixtures();
        await runWith(f, ['Disarming Attack', 'Menacing Attack']);

        expect(f.allFeatures).toHaveLength(0);
        expect(f.playerStats.bonusActions).toHaveLength(0);
        expect(f.playerStats.reactions).toHaveLength(0);
        expect(f.collectAutomationFromFeatures).not.toHaveBeenCalled();
    });

    // S252 F1 — declaration-row synthesis: the 2014 Lunging Attack row (the
    // only disk row carrying the declaration trigger) synthesizes the
    // clickable Special Actions row — the declaration act's entry point
    // (processManeuvers → collector → router specialActions → interactive
    // gate → handleCombatSuperiorityDeclaration). The 2024 Lunging Attack
    // (bonus_action dash_and_damage) never matches — no declaration trigger.
    it('a declaration-trigger row synthesizes the combat_superiority_declaration row (S252 F1)', async () => {
        const f = makeFixtures();
        f.playerStats.rules = '5e';
        fetchMock.mockImplementation(async (url) => String(url).includes('maneuvers')
            ? { ok: true, json: async () => [{
                name: 'Lunging Attack',
                description: 'When you make a melee weapon attack on your turn, you can expend one superiority die to increase your reach for that attack by 5 feet.',
                actionType: 'attack_rider',
                trigger: 'melee_weapon_attack_declaration',
                declarationReachFeet: 5,
                damageBonus: true,
                dieExpression: 'superiority_die',
              }] }
            : { ok: true, json: async () => maneuversData });
        clearDataCache();
        try {
            await runWith(f, ['Lunging Attack']);

            expect(f.allFeatures).toHaveLength(1);
            const feature = f.allFeatures[0];
            expect(feature.hasAutomation).toBe(true);
            expect(feature.automation).toMatchObject({
                type: 'combat_superiority_declaration',
                maneuverName: 'Lunging Attack',
                trigger: 'melee_weapon_attack_declaration',
                declarationReachFeet: 5,
                dieExpression: 'superiority_die',
                hasAutomation: true,
            });
            // Container discipline: allFeatures only — the router places the
            // row in specialActions (the clickable grid lane), never a
            // bonusAction/reaction container.
            expect(f.playerStats.bonusActions).toHaveLength(0);
            expect(f.playerStats.reactions).toHaveLength(0);
            expect(f.collectAutomationFromFeatures).toHaveBeenCalledWith(f.allFeatures, f.playerStats);
            expect(f.mergeAutomationSpecialActions).toHaveBeenCalledWith(f.playerStats);
        } finally {
            fetchMock.mockImplementation(async () => ({ ok: true, json: async () => maneuversData }));
            clearDataCache();
        }
    });
});
