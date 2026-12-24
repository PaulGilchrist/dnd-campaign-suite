// @maintained-by-ai 2026-12-02
// Canonical lane for bonusActionChoiceHandler (Cunning Action via bonus_action_choice,
// PLUS the live apply-side for Fast Hands: fastHandsHandler.handle opens the shared
// bonusActionChoice modal whose Apply calls applyBonusActionChoice — applyFastHands has
// no production caller). Exact-string popup pins, CLA-067 mechanical grants, exact latch
// keys (latch internals owned by oncePerTurn.test.js — here only the handler seam), the
// registry dispatch pin, and the ONE-ROW-PER-USE log invariant (the handler lane writes
// ZERO campaign-log rows — the sole ability_use row is owned by BonusActionChoiceModal,
// pinned by BonusActionChoiceModal.one-row-per-use.test.jsx).
// Data-in/data-out over mocked seams; no timers, no DOM churn.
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

// ── Imports ────────────────────────────────────────────────────

import { handle, applyBonusActionChoice } from './bonusActionChoiceHandler.js';
import { executeHandler } from '../../index.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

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

    it.each([
        { label: 'undefined', options: undefined, expectedAutomation: { type: 'bonus_action_choice' } },
        { label: 'empty array', options: [], expectedAutomation: undefined },
    ])('returns info popup when options are $label', async ({ options, expectedAutomation }) => {
        const ps = makePlayerStats();
        const action = {
            name: 'Cunning Action',
            automation: {
                type: 'bonus_action_choice',
                options,
            },
        };

        const result = await handle(action, ps, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Cunning Action');
        expect(result.payload.description).toBe('Cunning Action has no options available.');
        if (expectedAutomation) {
            expect(result.payload.automation).toEqual(expectedAutomation);
        }
    });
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

// ── handle: missing automation ─────────────────────────────────

describe('bonusActionChoiceHandler.handle — missing automation', () => {

    it('throws when action.automation is undefined', async () => {
        const ps = makePlayerStats();
        const action = { name: 'Cunning Action' };

        await expect(handle(action, ps, campaignName)).rejects.toThrow(
            "Cannot read properties of undefined (reading 'options')",
        );
    });
});

// ── applyBonusActionChoice: known options ──────────────────────

describe('applyBonusActionChoice — known options', () => {

    it.each([
        { action: makeAction(), option: 'Dash', expected: 'Dash selected: You take the Dash bonus action. Speed doubled 30 → 60 ft until the end of the turn.' },
        { action: makeAction(), option: 'Disengage', expected: 'Disengage selected: You take the Disengage bonus action. Your movement doesn\'t provoke opportunity attacks until the end of the turn.' },
        { action: makeAction(), option: 'Hide', expected: 'Hide selected: Hide failed! Dexterity (Stealth) check undefined (d20: ? + 0) vs Passive Wisdom (Perception) — no observer beaten; you remain visible.' },
        { action: makeFastHandsAction(), option: 'Sleight of Hand', expected: 'Sleight of Hand selected: You use Fast Hands to make a Dexterity (Sleight of Hand) check — pick pocket, palming a small object, hiding a small item, etc.' },
        { action: makeFastHandsAction(), option: 'Thieves\' Tools', expected: 'Thieves\' Tools selected: You use Fast Hands to use thieves\' tools to pick a lock or disarm a trap.' },
        { action: makeFastHandsAction(), option: 'Use an Object', expected: 'Use an Object selected: You use Fast Hands to use an object. Using a magic item that requires an action uses the Utilize action. Normal objects use the standard Action.' },
    ])('returns popup with correct description for $option', async ({ action, option, expected }) => {
        const ps = makePlayerStats();
        const result = await applyBonusActionChoice(action, ps, campaignName, option);

        expect(result.payload.description).toBe(expected);
    });

    it('2024 Hide popup reports success with roll breakdown when the stealth check beats DC 15', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { total: 25, d20: 14 } : null));

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide successful! Dexterity (Stealth) check 25 (d20: 14 + 11) vs DC 15 — you gain the Invisible condition until you attack, take damage, or are detected.');
    });

    // S302: the 2014 contest leg — the Stealth total beats the observer's
    // Passive Wisdom (Perception) → the per-observer hidden te is written
    // (registerTargetEffect → the campaign targetEffects bucket) + the buff.
    it('2014 Hide writes the per-observer hidden te when the stealth check beats the observer Passive Perception', async () => {
        const ps = makePlayerStats({ abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { total: 25, d20: 14 } : null));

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
            if (key === 'lastAttack') return { total: 25, d20: 14 };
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
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { total: 25, d20: 14 };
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
        // One-row-per-use: the handler lane writes no ability_use row.
        expect(logService.addEntry).not.toHaveBeenCalled();
        dispatchSpy.mockRestore();
    });

    // S302: the no-observer face — a board with no hostile creature records no
    // hidden state (an empty observers list would mean hidden-from-ALL).
    it('2014 Hide reports the no-observer face when no hostile creature can observe', async () => {
        const combatData = await import('../../../encounters/combatData.js');
        combatData.loadCombatSummary.mockResolvedValueOnce({
            creatures: [{ name: 'TestRogue', type: 'player' }, { name: 'Ally NPC', type: 'npc', attitude: 'friendly' }],
        });
        const ps = makePlayerStats();
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? { total: 25, d20: 14 } : null));

        const result = await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(result.payload.description).toBe('Hide selected: Hide: no hostile creatures can observe TestRogue — there is nothing to hide from.');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns popup with automation payload for known options', async () => {
        const ps = makePlayerStats();
        const action = makeAction({ oncePerTurn: true, customField: 'test' });
        const result = await applyBonusActionChoice(action, ps, campaignName, 'Dash');

        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Cunning Action');
        expect(result.payload.automation).toEqual({
            type: 'bonus_action_choice',
            options: action.automation.options,
            oncePerTurn: true,
            customField: 'test',
        });
    });
});

// ── applyBonusActionChoice: unknown option ─────────────────────

describe('applyBonusActionChoice — unknown option', () => {

    it.each([
        { action: makeAction(), option: 'Foo', expected: 'Unknown option: Foo' },
        { action: makeAction({ options: [] }), option: 'Dash', expected: 'Unknown option: Dash' },
        { action: makeAction({ options: undefined }), option: 'Dash', expected: 'Unknown option: Dash' },
        { action: makeAction(), option: null, expected: 'Unknown option: null' },
        { action: makeAction(), option: undefined, expected: 'Unknown option: undefined' },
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

    it('tracks once-per-turn usage with Cunning Action key when set', async () => {
        const ps = makePlayerStats();
        const action = makeAction({ oncePerTurn: true });
        damageUtils.getCombatContext.mockResolvedValue({ round: 3, activeCreatureName: 'TestRogue' });

        await applyBonusActionChoice(action, ps, campaignName, 'Dash');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            '_CunningAction_usedRound',
            { round: 3, activeCreature: 'TestRogue' },
            campaignName,
        );
    });

    it('tracks once-per-turn usage with Fast Hands key when action name is Fast Hands', async () => {
        const ps = makePlayerStats();
        const action = makeFastHandsAction({ oncePerTurn: true });
        damageUtils.getCombatContext.mockResolvedValue({ round: 5, activeCreatureName: 'TestRogue' });

        await applyBonusActionChoice(action, ps, campaignName, 'Sleight of Hand');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            '_FastHands_usedRound',
            { round: 5, activeCreature: 'TestRogue' },
            campaignName,
        );
    });

    it('does not stamp latch keys when oncePerTurn is false or absent', async () => {
        const ps = makePlayerStats();

        await applyBonusActionChoice(makeAction({ oncePerTurn: false }), ps, campaignName, 'Dash');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, '_CunningAction_usedRound', expect.anything(), campaignName,
        );

        vi.clearAllMocks();
        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Dash');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, '_CunningAction_usedRound', expect.anything(), campaignName,
        );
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
        // One-row-per-use: the handler lane writes no ability_use row.
        expect(logService.addEntry).not.toHaveBeenCalled();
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
        // One-row-per-use: the handler lane writes no ability_use row.
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('2024 Hide dispatches the stealth check lane and stamps Invisible + stealth buff on success', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { total: 25, d20: 14 };
            return null;
        });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'internal-skill-check' }));
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeConditions', ['invisible'], campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [{ name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
        // One-row-per-use: the handler lane writes no ability_use row (the Stealth
        // roll itself is audited by the internal-skill-check consumer's own lane).
        expect(logService.addEntry).not.toHaveBeenCalled();
        dispatchSpy.mockRestore();
    });

    // S306: the chooser's 2024 leg — a pre-existing Blessing of the Trickster
    // buff (same advantage_on_stealth effect key, different owner row) must NOT
    // dedup the Hide reveal marker away. The marker is hiddenRevealService's
    // positive-marker gate; the old effect-scoped check dropped it for a
    // blessed hider, killing the 2024 PHB p.368 automatic terminators.
    it('2024 Hide stamps the reveal marker alongside a pre-existing Blessing of the Trickster buff (S306 — merge, not drop)', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const blessing = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { total: 25, d20: 14 };
            if (key === 'activeBuffs') return [blessing];
            return null;
        });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name, 'activeBuffs', [blessing, { name: 'Hide', effect: 'advantage_on_stealth' }], campaignName,
        );
        dispatchSpy.mockRestore();
    });

    // S309: the chooser's 2024 leg over a PRE-EXISTING spell Invisibility — the
    // reveal marker may NOT be stamped, or hiddenRevealService's leg-2 name
    // strip (removeHiddenState removes every 'invisible' condition row while the
    // marker is present) would let a Hide terminator (attack/cast/damage) cut
    // the spell's duration short — 2024 PHB p.368: the Hide-condition
    // terminators end the HIDE's condition, never an independent spell's.
    it('2024 Hide over a pre-existing Invisible condition stamps NEITHER the condition nor the reveal marker (S309)', async () => {
        const ps = makePlayerStats({ rules: '2024', abilities: [{ name: 'Dexterity', bonus: 8, skills: [{ name: 'Stealth', bonus: 11 }] }] });
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { total: 25, d20: 14 };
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
        // One-row-per-use: the handler lane writes no ability_use row.
        expect(logService.addEntry).not.toHaveBeenCalled();
        dispatchSpy.mockRestore();
    });

    it('Hide stamps nothing and logs failure when the stealth check fails', async () => {
        const ps = makePlayerStats();
        useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'lastAttack') return { total: 10, d20: 2 };
            return null;
        });

        await applyBonusActionChoice(makeAction(), ps, campaignName, 'Hide');

        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeConditions', expect.anything(), campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ps.name, 'activeBuffs', expect.anything(), campaignName,
        );
        // One-row-per-use: the handler lane writes no ability_use row.
        expect(logService.addEntry).not.toHaveBeenCalled();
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

// ── applyBonusActionChoice: missing automation ─────────────────

describe('applyBonusActionChoice — missing automation', () => {

    it('throws when automation is null or undefined', async () => {
        const ps = makePlayerStats();

        await expect(applyBonusActionChoice({ name: 'Cunning Action', automation: null }, ps, campaignName, 'Dash')).rejects.toThrow(
            "Cannot read properties of null (reading 'options')",
        );

        await expect(applyBonusActionChoice({ name: 'Cunning Action' }, ps, campaignName, 'Dash')).rejects.toThrow(
            "Cannot read properties of undefined (reading 'options')",
        );
    });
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
