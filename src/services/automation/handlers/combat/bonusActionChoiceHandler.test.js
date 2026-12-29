// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:40:14
// Canonical lane for bonusActionChoiceHandler (Cunning Action via bonus_action_choice,
// PLUS the live apply-side for Fast Hands: fastHandsHandler.handle opens the shared
// bonusActionChoice modal whose Apply calls applyBonusActionChoice — applyFastHands has
// no production caller). Exact-string popup pins, CLA-067 mechanical grants, exact latch
// keys (latch internals owned by oncePerTurn.test.js — here only the handler seam), the
// registry dispatch pin, and the ONE-ROW-PER-USE log invariant (the handler lane writes
// ZERO campaign-log rows — the sole ability_use row is owned by BonusActionChoiceModal,
// pinned by BonusActionChoiceModal.one-row-per-use.test.jsx).
// Data-in/data-out over mocked seams; no timers, no DOM churn.
// Trim 2026-12-25: the two missing-automation "throws TypeError" pins were removed —
// they pinned exact V8 error strings for an unguarded crash (no validate-first guard
// in handle/applyBonusActionChoice); reported as source defects, not behavior.
// Redundant parameterized rows (empty-options array, null/undefined chosenOption,
// empty options list in the unknown-option table) collapsed to their distinct branches.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ round: 1, activeCreatureName: 'TestRogue' })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    // Full barrel export surface — needed so modules in the automation/index.js
    // graph (spiritualWeaponService, navigationHandlers, dominateHandler, …) can
    // link when the router registry is imported. Inert in this lane.
    KEY: 'pendingExpirations',
    applyTurnStartEffects: vi.fn(),
    processExpirationList: vi.fn(),
    expireForCreature: vi.fn(),
    expireForTarget: vi.fn(),
    clearExpirationEffects: vi.fn(),
    expireStaleEffects: vi.fn(),
    clearAllExpirationEffects: vi.fn(),
    applyAuraDamage: vi.fn(),
    applyHolyNimbusDamage: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(),
}));

// S302: the 2014 Hide contest resolves the GM board's observers + their
// Passive Wisdom (Perception). Partial-mock the two lookup channels so the
// contest faces are deterministic (the hider is a player — never an observer —
// and Goblin 1 is the hostile observer at PP 12).
vi.mock('../../../encounters/combatData.js', async (importOriginal) => ({
    ...(await importOriginal()),
    loadCombatSummary: vi.fn(async () => ({
        creatures: [{ name: 'TestRogue', type: 'player' }, { name: 'Goblin 1', type: 'npc' }],
    })),
}));
vi.mock('../../../npcs/monsterUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getMonsterData: vi.fn(async (name) => ({ name, senses: { passive_perception: 12 } })),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit face can pin call args + the double-burn count WITHOUT replacing the
// real latch — the passthrough keeps the effect-level pins in the once-per-turn
// tracking describe (exact latch key + payload via setRuntimeValue) and the
// real-checkOncePerTurn check-side tests above intact (partial-mock idiom,
// same as the combatData/monsterUtils mocks).
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

// ── Imports ────────────────────────────────────────────────────

import { handle, applyBonusActionChoice } from './bonusActionChoiceHandler.js';
import { executeHandler } from '../../index.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

// Order-independent mock defaults for EVERY test: vi.clearAllMocks() resets
// calls but NOT implementations, so stale getRuntimeValue returns from the
// once-per-turn tests would otherwise leak into later describes (found when
// a pass-through test was removed and the leak surfaced in grantDisengage).
beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    damageUtils.getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: 'TestRogue' });
    logService.addEntry.mockResolvedValue(undefined);
});

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestRogue',
        ...overrides,
    };
}

function makeAction(automation = {}) {
    return {
        name: 'Cunning Action',
        description: 'On your turn, you can take one of the following actions as a Bonus Action: Dash, Disengage, or Hide.',
        automation: {
            type: 'bonus_action_choice',
            options: [
                { name: 'Dash', description: 'Double your movement speed until the end of the turn' },
                { name: 'Disengage', description: 'Your movement doesn\'t provoke opportunity attacks until the end of the turn' },
                { name: 'Hide', description: 'Attempt to hide from creatures until the end of the turn' },
            ],
            ...automation,
        },
    };
}

function makeFastHandsAction(automation = {}) {
    return {
        name: 'Fast Hands',
        description: 'You can use the bonus action granted by the Sleight of Hand feature to make a Dexterity (Sleight of Hand) check, use thieves\' tools to pick a lock or disarm a trap, or use an object.',
        automation: {
            type: 'bonus_action_choice',
            options: [
                { name: 'Sleight of Hand', description: 'Make a Dexterity (Sleight of Hand) check' },
                { name: 'Thieves\' Tools', description: 'Use thieves\' tools to pick a lock or disarm a trap' },
                { name: 'Use an Object', description: 'Use an object' },
            ],
            ...automation,
        },
    };
}

// ── handle: options flow ───────────────────────────────────────

describe('bonusActionChoiceHandler.handle — options flow', () => {
    it('returns modal with action and options when options are available', async () => {
        const ps = makePlayerStats();
        const action = makeAction();

        const result = await handle(action, ps, campaignName);

        expect(result).toEqual({
            type: 'modal',
            modalName: 'bonusActionChoice',
            payload: {
                action,
                options: action.automation.options,
            },
        });
    });

    it('returns info popup when options are missing', async () => {
        const ps = makePlayerStats();
        const action = {
            name: 'Cunning Action',
            automation: {
                type: 'bonus_action_choice',
            },
        };

        const result = await handle(action, ps, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Cunning Action');
        expect(result.payload.description).toBe('Cunning Action has no options available.');
        expect(result.payload.automation).toEqual({ type: 'bonus_action_choice' });
    });
    // The empty-array options input hits the same length===0 branch; the
    // undefined input additionally exercises the `auto.options || []` fallback.
});

// ── handle: once-per-turn flow ─────────────────────────────────

describe('bonusActionChoiceHandler.handle — once-per-turn', () => {

    it('returns info popup when oncePerTurn is true and already used this round', async () => {
        const ps = makePlayerStats();
        const action = makeAction({ oncePerTurn: true });
        damageUtils.getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: 'TestRogue' });
        useRuntimeState.getRuntimeValue.mockReturnValue({ round: 1, activeCreature: 'TestRogue' });

        const result = await handle(action, ps, campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cunning Action',
                description: 'Cunning Action can only be used once per turn.',
            },
        });
    });

    it('proceeds to modal when oncePerTurn is true but a new round has passed', async () => {
        const ps = makePlayerStats();
        const action = makeAction({ oncePerTurn: true });
        damageUtils.getCombatContext.mockResolvedValue({ round: 2, activeCreatureName: 'TestRogue' });
        useRuntimeState.getRuntimeValue.mockReturnValue({ round: 1, activeCreature: 'TestRogue' });

        const result = await handle(action, ps, campaignName);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('bonusActionChoice');
    });

    // Dedup notes (test-suite trim 2026-10):
    // - 'oncePerTurn true, no stored value' pass-through removed: same handler seam
    //   as the retained new-round re-arm case above (checkOncePerTurn null → modal);
    //   the no-stored-value null path is owned by oncePerTurn.test.js.
    // - 'oncePerTurn false → modal' removed: same falsy branch already exercised
    //   by the options-flow modal test (makeAction has no oncePerTurn key).
});

// ── applyBonusActionChoice: known options ──────────────────────

describe('applyBonusActionChoice — known options', () => {

    it.each([
        { action: makeAction(), option: 'Dash', expected: 'Dash selected: You take the Dash bonus action. Speed doubled 30 → 60 ft until the end of the turn.' },
        { action: makeAction(), option: 'Disengage', expected: 'Disengage selected: You take the Disengage bonus action. Your movement doesn\'t provoke opportunity attacks until the end of the turn.' },
        // Hide with the DEFAULT (null lastAttack) mock: no prior roll AND no fresh
        // roll this dispatch → the stale-read tie refuses honestly instead of the
        // former dishonest "check undefined" failure copy (a verdict must never run
        // against a roll this dispatch did not produce).
        { action: makeAction(), option: 'Hide', expected: 'Hide selected: Hide refused: no fresh Dexterity (Stealth) check could be rolled for TestRogue — no Stealth skill, or the last roll is stale. Nothing was granted.' },
        { action: makeFastHandsAction(), option: 'Sleight of Hand', expected: 'Sleight of Hand selected: You use Fast Hands to make a Dexterity (Sleight of Hand) check — pick pocket, palming a small object, hiding a small item, etc.' },
        { action: makeFastHandsAction(), option: 'Thieves\' Tools', expected: 'Thieves\' Tools selected: You use Fast Hands to use thieves\' tools to pick a lock or disarm a trap.' },
        { action: makeFastHandsAction(), option: 'Use an Object', expected: 'Use an Object selected: You use Fast Hands to use an object. Using a magic item that requires an action uses the Utilize action. Normal objects use the standard Action.' },
    ])('returns popup with correct description for $option', async ({ action, option, expected }) => {
        const ps = makePlayerStats();
        const result = await applyBonusActionChoice(action, ps, campaignName, option);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe(action.name);
        expect(result.payload.description).toBe(expected);
        // The popup echoes the action's automation object verbatim (same reference,
        // extra fields included) — supersedes the former standalone payload test.
        expect(result.payload.automation).toBe(action.automation);
    });

    it('2024 Hide success: dispatches the stealth-check lane, reports the roll breakdown vs DC 15, and stamps Invisible + reveal marker', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 } : null));

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        // The Stealth roll itself is produced by the internal-skill-check consumer's
        // own lane — this handler only dispatches the event.
        expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'internal-skill-check' }));
        expect(result.payload.description).toBe('Hide selected: Hide successful! Dexterity (Stealth) check 25 (d20: 14 + 11) vs DC 15 — you gain the Invisible condition until you attack, take damage, or are detected.');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeConditions', ['invisible'], campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [{ name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
        // One-row-per-use: the handler lane writes no ability_use row (the 2024
        // Hide leg is not in the zero-log table below, so it is pinned here).
        expect(logService.addEntry).not.toHaveBeenCalled();
        dispatchSpy.mockRestore();
    });

    // S302: the 2014 contest leg — the Stealth total beats the observer's
    // Passive Wisdom (Perception) → the per-observer hidden te is written
    // (registerTargetEffect → the campaign targetEffects bucket) + the buff.
    it('2014 Hide writes the per-observer hidden te when the stealth check beats the observer Passive Perception', async () => {
        const ps = makePlayerStats({ abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 } : null));

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide successful! Dexterity (Stealth) check 25 (d20: 14 + 11) vs Passive Wisdom (Perception) — hidden from Goblin 1 (PP 12).');
        // registerTargetEffect → writeTargetEffectsBucket → the campaign
        // targetEffects bucket (the trailing `true` is the SSE-echo skipSync
        // pass-through registerTargetEffect forwards).
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'targetEffects',
            [expect.objectContaining({ target: 'TestRogue', effect: 'hidden', source: 'Hide', observers: ['Goblin 1'], duration: null })],
            campaignName,
            true,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [{ name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
    });

    // S306: the chooser's 2014 leg carries the identical marker-dedup family —
    // a pre-existing Blessing of the Trickster buff must not suppress the
    // reveal marker there either (one adjudicated shape, all four grant sites).
    it('2014 Hide stamps the reveal marker alongside a pre-existing Blessing of the Trickster buff (S306)', async () => {
        const ps = makePlayerStats({ abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const blessing = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: '1 hour' };
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 };
            if (key === 'activeBuffs') return [blessing];
            return null;
        });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [blessing, { name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
    });

    // S310 (S309 family extension): the chooser's 2014 leg over a PRE-EXISTING
    // spell Invisibility — the reveal marker is WITHHELD (hiddenRevealService's
    // leg-2 name strip removes every 'invisible' condition row while the marker
    // is present, so a marker over a spell's invisibility would let a Hide
    // terminator — attack/cast/damage — cut the spell's duration short; 2014
    // Invisibility ends on attack/cast, NOT damage, and Greater Invisibility
    // survives hostile actions). The hidden te (Hide's own state, leg-1 gated)
    // IS still written and the success outcome is KEPT.
    it('2014 Hide over a pre-existing Invisible condition writes the hidden te but WITHHOLDS the reveal marker (S310)', async () => {
        const ps = makePlayerStats({ abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 };
            if (key === 'activeConditions') return ['invisible'];
            return null;
        });

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide successful! Dexterity (Stealth) check 25 (d20: 14 + 11) vs Passive Wisdom (Perception) — hidden from Goblin 1 (PP 12). You are already invisible from another effect; its duration is untouched.');
        // The hidden te (Hide's own state) IS written.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'targetEffects',
            [expect.objectContaining({ target: 'TestRogue', effect: 'hidden', source: 'Hide', observers: ['Goblin 1'], duration: null })],
            campaignName,
            true,
        );
        // The reveal marker is NOT stamped — no activeBuffs write at all.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
    });

    // S302: the no-observer face — a board with no hostile creature records no
    // hidden state (an empty observers list would mean hidden-from-ALL).
    it('2014 Hide reports the no-observer face when no hostile creature can observe', async () => {
        const combatData = await import('../../../encounters/combatData.js');
        combatData.loadCombatSummary.mockResolvedValueOnce({
            creatures: [{ name: 'TestRogue', type: 'player' }, { name: 'Ally NPC', type: 'npc', attitude: 'friendly' }],
        });
        const ps = makePlayerStats();
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 } : null));

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide: no hostile creatures can observe TestRogue — there is nothing to hide from.');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
});

// ── applyBonusActionChoice: unknown option ─────────────────────

describe('applyBonusActionChoice — unknown option', () => {

    // Two distinct faces of the same `!option` branch: a name that matches no
    // option, and a missing options list (the `auto.options?.find` optional-
    // chaining leg). Empty-list / null / undefined chosenOption inputs were
    // trimmed — they add no branch the retained rows don't already cover.
    it.each([
        { action: makeAction(), option: 'Foo', expected: 'Unknown option: Foo' },
        { action: makeAction({ options: undefined }), option: 'Dash', expected: 'Unknown option: Dash' },
    ])('returns popup with unknown option message for $option', async ({ action, option, expected }) => {
        const ps = makePlayerStats();
        const result = await applyBonusActionChoice(action, ps, campaignName, option);

        expect(result.payload.description).toBe(expected);
    });

    it('falls back to action-name composition for custom options with no special grant', async () => {
        const ps = makePlayerStats();
        const action = {
            name: 'Homebrew Tweak',
            automation: {
                type: 'bonus_action_choice',
                options: [{ name: 'Flip Coin', description: 'Flip a coin.' }],
            },
        };

        const result = await applyBonusActionChoice(action, ps, campaignName, 'Flip Coin');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Flip Coin selected: Homebrew Tweak: Flip a coin.');
    });
});

// ── applyBonusActionChoice: once-per-turn tracking ─────────────

describe('applyBonusActionChoice — once-per-turn tracking', () => {

    // The latch KEY choice is the handler's own behavior (action.name === 'Fast
    // Hands' ternary); latch internals are owned by oncePerTurn.test.js.
    it.each([
        { label: 'Cunning Action', action: makeAction({ oncePerTurn: true }), option: 'Dash', key: '_CunningAction_usedRound', round: 3 },
        { label: 'Fast Hands', action: makeFastHandsAction({ oncePerTurn: true }), option: 'Sleight of Hand', key: '_FastHands_usedRound', round: 5 },
    ])('tracks once-per-turn usage with the $key latch for $label', async ({ action, option, key, round }) => {
        const ps = makePlayerStats();
        damageUtils.getCombatContext.mockResolvedValue({ round, activeCreatureName: 'TestRogue' });

        await applyBonusActionChoice(action, ps, campaignName, option);

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            key,
            { round, activeCreature: 'TestRogue' },
            campaignName,
        );
        // Latch-count pin (double-burn face — family doctrine, #478 shape): the
        // commit burns the latch EXACTLY once with the ternary's key —
        // toHaveBeenCalledWith alone would pass a duplicate burn
        // (applyBonusActionChoice's auto.oncePerTurn mark gate).
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith(action.name, key, ps, campaignName);
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
    });

    it('does not stamp latch keys when oncePerTurn is false or absent', async () => {
        const ps = makePlayerStats();

        await applyBonusActionChoice(makeAction({ oncePerTurn: false }), ps, campaignName, 'Dash');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, '_CunningAction_usedRound', expect.anything(), campaignName,
        );
        // Zero-burn face (family doctrine): the auto.oncePerTurn gate keeps the
        // commit from ever burning the latch when the flag is off/absent.
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();

        vi.clearAllMocks();
        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Dash');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, '_CunningAction_usedRound', expect.anything(), campaignName,
        );
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
    });
});

// ── applyBonusActionChoice: CLA-067 mechanical grants ──────────

describe('applyBonusActionChoice — CLA-067 mechanical grants', () => {

    it('Dash stamps a speed_boost buff doubling speed and a single expiry clock', async () => {
        const ps = makePlayerStats({ speed: 40 });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Dash');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs',
            [{ name: 'Cunning Action', effect: 'speed_boost', speedBonus: 40, duration: 'until_end_of_turn' }],
            campaignName,
        );
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: ps.name,
            targetName: ps.name,
            effects: [{ type: 'remove_active_buff', buffName: 'Cunning Action' }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: ps.name,
        });
    });

    it('Dash replaces a prior Cunning Action speed_boost instead of stacking', async () => {
        const ps = makePlayerStats({ speed: 30 });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (
            key === 'activeBuffs' ? [{ name: 'Longstrider', effect: 'speed_boost', speedBonus: 10 }] : null
        ));

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Dash');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs',
            [
                { name: 'Longstrider', effect: 'speed_boost', speedBonus: 10 },
                { name: 'Cunning Action', effect: 'speed_boost', speedBonus: 30, duration: 'until_end_of_turn' },
            ],
            campaignName,
        );
    });

    it('Disengage stamps self-target no_opportunity_attacks te with a single expiry clock', async () => {
        const ps = makePlayerStats();

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Disengage');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'targetEffects',
            [{ target: ps.name, source: 'Cunning Action', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' }],
            campaignName,
        );
        // PP173/#402: the Disengage-action EVENT stamps ALONGSIDE the te
        // (the te STAYS — OA enforcement consumes it; the event is the 2024
        // Sentinel Guardian disjunct's own read path, common/disengageEvent.js;
        // real combatData cache is cold → round 1).
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'lastDisengageAction',
            expect.objectContaining({ creatureName: ps.name, sourceName: 'Cunning Action', round: 1 }),
            campaignName,
        );
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: ps.name,
            targetName: ps.name,
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Cunning Action', target: ps.name }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: ps.name,
        });
    });

    // S306: the chooser's 2024 leg — a pre-existing Blessing of the Trickster
    // buff (same advantage_on_stealth effect key, different owner row) must NOT
    // dedup the Hide reveal marker away. The marker is hiddenRevealService's
    // positive-marker gate; the old effect-scoped check dropped it for a
    // blessed hider, killing the 2024 PHB p.368 automatic terminators.
    it('2024 Hide stamps the reveal marker alongside a pre-existing Blessing of the Trickster buff (S306 — merge, not drop)', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const blessing = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 };
            if (key === 'activeBuffs') return [blessing];
            return null;
        });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [blessing, { name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
    });

    // S309: the chooser's 2024 leg over a PRE-EXISTING spell Invisibility — the
    // reveal marker may NOT be stamped, or hiddenRevealService's leg-2 name
    // strip (removeHiddenState removes every 'invisible' condition row while the
    // marker is present) would let a Hide terminator (attack/cast/damage) cut
    // the spell's duration short — 2024 PHB p.368: the Hide-condition
    // terminators end the HIDE's condition, never an independent spell's.
    it('2024 Hide over a pre-existing Invisible condition stamps NEITHER the condition nor the reveal marker (S309)', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 };
            if (key === 'activeConditions') return ['invisible'];
            return null;
        });

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide successful! Dexterity (Stealth) check 25 (d20: 14 + 11) vs DC 15 — you are already invisible from another effect; its duration is untouched.');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeConditions', expect.anything(), campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
    });

    // Both failure faces stamp NOTHING — the 2014 leg fails the Passive-Perception
    // contest (10 < Goblin 1's PP 12), the 2024 leg fails the book-true DC 15.
    it.each([
        { label: '2014', rules: undefined, expected: 'Hide selected: Hide failed! Dexterity (Stealth) check 10 (d20: 2 + 0) vs Passive Wisdom (Perception) — no observer beaten; you remain visible.' },
        { label: '2024', rules: '2024', expected: 'Hide selected: Hide failed! Dexterity (Stealth) check 10 (d20: 2 + 0) vs DC 15 — you remain visible.' },
    ])('stamps nothing and reports the $label failure face when the stealth check fails', async ({ rules, expected }) => {
        const ps = makePlayerStats(rules ? { rules } : {});
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 10, d20: 2 };
            return null;
        });

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe(expected);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeConditions', expect.anything(), campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
    });
});

// ── applyBonusActionChoice: Hide stale-read tie (missing-row / stale roll) ──
// Internal-consistency defect (a verdict read not tied to its own roll): grantHide
// dispatched internal-skill-check and read campaign.lastAttack with NO freshness
// tie. The CharAbilities listener is a SILENT NO-OP when the character has no
// Stealth skill row (`if (skill) rollSkillCheck` — no else), so a missing-row face
// judged the Hide check against a STALE prior roll: a false "Hide successful!" +
// Invisible grant minted from an unrelated earlier roll, or undefined read for
// dishonest "check undefined" copy. The verdict must refuse honestly when THIS
// dispatch produced no fresh Stealth skill roll — strongest-form pin: the
// missing-row / stale-roll face must NOT grant a false success.

describe('applyBonusActionChoice — Hide stale-read tie (missing-row / stale roll)', () => {
    // A single stale stamp captured once: every lastAttack read returns the SAME
    // reference (no fresh stamp is produced by this dispatch — the listener no-ops
    // on the missing Stealth row). It is an UNRELATED prior roll (an attack, total
    // 25) that the stale-read verdict would mint a false Hide success from.
    const staleUnrelatedRoll = { attackerName: 'TestRogue', checkName: 'Longsword', rollType: 'attack', total: 25, d20: 20 };

    it.each([
        { label: '2024 missing-row', rules: '2024' },
        { label: '2014 missing-row', rules: undefined },
    ])('refuses the $label Hide against a stale prior roll — no false success, no grant, loud', async ({ rules }) => {
        const ps = makePlayerStats(rules ? { rules } : {}); // NO Stealth skill row
        useRuntimeState.getRuntimeValue.mockImplementation(
            (_name, key) => (key === 'lastAttack' ? staleUnrelatedRoll : null),
        );
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        // Honest refusal — never a false "Hide successful!".
        expect(result.payload.description).not.toContain('Hide successful');
        expect(result.payload.description).toContain('Hide refused');
        // No Invisible / hidden state / buff granted off a stale roll.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeConditions', expect.anything(), campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
        // Loud (validate-first / honest-refusal idiom — never a silent fallback).
        expect(consoleSpy).toHaveBeenCalled();
        consoleSpy.mockRestore();
    });

    // Stale-roll face — pins the FRESHNESS half of the gate, not just identity: a
    // PRIOR Stealth roll by this character that is the SAME object reference (this
    // dispatch produced no fresh stamp — e.g. the roll lane ran slower than the
    // read window). The stale roll carries a VALID Stealth identity, so an
    // identity-only guard (attackerName/checkName/rollType, the tacticalMind idiom)
    // would PASS it and mint a false success off the stale total; only the
    // re-stamp tie (lastAttack !== pre-dispatch snapshot) refuses it.
    it('refuses a stale prior Stealth roll (same reference, valid identity) — the freshness tie, not just identity', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const staleStealthRoll = { attackerName: 'TestRogue', checkName: 'Stealth', rollType: 'skill', total: 25, d20: 14 };
        // ONE captured object → every lastAttack read returns the SAME reference
        // (no fresh stamp this dispatch), even though the identity is valid.
        useRuntimeState.getRuntimeValue.mockImplementation(
            (_name, key) => (key === 'lastAttack' ? staleStealthRoll : null),
        );
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).not.toContain('Hide successful');
        expect(result.payload.description).toContain('Hide refused');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeConditions', expect.anything(), campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
        expect(consoleSpy).toHaveBeenCalled();
        consoleSpy.mockRestore();
    });
});

// ── applyBonusActionChoice: one-row-per-use log invariant ──────

describe('applyBonusActionChoice — writes ZERO campaign-log rows', () => {

    it.each(['Dash', 'Disengage', 'Hide', "Thieves' Tools"])(
        'emits no ability_use row for %s (the modal confirm lane is the sole producer)',
        async (option) => {
            const ps = makePlayerStats();
            const action = ['Dash', 'Disengage', 'Hide'].includes(option)
                ? makeAction({ oncePerTurn: true })
                : makeFastHandsAction({ oncePerTurn: true });

            await applyBonusActionChoice(action, ps, campaignName, option);

            // Backlog 2026-12-02 run AB: one Disengage press used to write THREE
            // near-duplicate ability_use rows. The "<Option> selected" row and the
            // grant-detail row are DEAD — only BonusActionChoiceModal's
            // "<Option> selected — <effect + duration>" row survives.
            expect(logService.addEntry).not.toHaveBeenCalled();
        },
    );
});

// ── registry routing ─────────────────────────────────────────────
// Sole pin that HANDLER_MAP routes bonus_action_choice through this
// handler (inherited from cla-067-cunning-action.test.js, superseded).

describe('executeHandler — bonus_action_choice dispatch', () => {

    it('routes bonus_action_choice to the modal envelope with action and options', async () => {
        const ps = makePlayerStats();
        const action = makeAction();

        const result = await executeHandler(action, ps, campaignName, null, [ps]);

        expect(result).toEqual({
            type: 'modal',
            modalName: 'bonusActionChoice',
            payload: {
                action,
                options: action.automation.options,
            },
        });
    });
});
