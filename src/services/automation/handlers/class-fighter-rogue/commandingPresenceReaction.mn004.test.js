// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-004: Commanding Presence reaction executor rule deviations — the die was
// spent twice (once on the check, again here), disadvantage went down a phantom
// `activeConditions 'disadvantage'` channel no consumer folded into attacks,
// there was no forced WIS save vs the maneuver DC, and there was no once-per-
// round reaction latch. Pinned here: free reaction economy (zero die spend),
// real WIS save (DC = 8 + STR/DEX + PB at prompt time, MN-020 — B2-7 flipped
// the DC ability from the retired CHA hardcode to the 2024 class data's
// STR/DEX set, owner ruling 2026-12-20), te channel grant
// only on save fail + one expiration clock, round latch with refusal tokens.
// Canonical lane for the chooser-modal pins (no-target modal + modal skip
// decline) — combatSuperiorityActionManeuvers deliberately does not duplicate
// this executor; handler-level delegation lives in ...NonManeuver.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeCommandingPresenceReaction } from './executeActionManeuvers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

// The executor consumes ONLY maneuver.name from the findManeuver result — the
// reaction fields ride the automation row (AUTO below), never the maneuver row.
const MANEUVER = { name: 'Commanding Presence' };

vi.mock('./combatSuperiorityUtils.js', () => ({
    findManeuver: vi.fn(async () => MANEUVER),
    checkSuperiorityDice: vi.fn(() => ({ superiorityDice: [], hasDiceRemaining: false })),
    expendSuperiorityDie: vi.fn(async () => {}),
    rollManeuverDie: vi.fn(() => ({ dieValue: 5, dieDescription: 'Rolled d12 for 5.', expendedDie: 5 })),
    buildManeuverNotFoundPopup: vi.fn(name => ({ type: 'popup', payload: { type: 'automation_info', name, description: `${name} not found.` } })),
    buildNoDiceRemainingPopup: vi.fn(name => ({ type: 'popup', payload: { type: 'automation_info', name, description: `${name}: no dice.` } })),
    filterMeleeAttacks: vi.fn(a => a),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

const COMBAT_CREATURES = [
    { name: 'EvasiveFighter', type: 'player' },
    { name: 'Bandit', type: 'monster', currentHp: 11, maxHp: 11 },
    { name: 'FarGoblin', type: 'monster', currentHp: 7, maxHp: 7 },
];

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ creatures: COMBAT_CREATURES })),
}));

let inRange = true;
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async (_source, target) => inRange && target !== 'FarGoblin'),
    isDistanceInRange: vi.fn(() => true),
    isWithinRangeOf: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(r => (r === '30_ft' ? 30 : parseInt(String(r), 10) || 30)),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

let resolveSave;
let saveListenerCalls = [];
vi.mock('../../../automation/common/savePrompt.js', async () => {
    // B2-7 (owner ruling 2026-12-20): the mock mirrors the REAL buildSaveDc
    // 'ability' branch (savePrompt.js:41-46) — the row's saveAbility token (the
    // builder's resolved STR/DEX pick) folds against the character's abilities
    // via the same getAbilityModifier: 8 + mod + PB. The retired Charisma read
    // contradicted the 2024 class data (classes.json Combat Superiority:
    // saveAbility ["STR", "DEX"]).
    const { getAbilityModifier } = await import('../../../../services/shared/abilityLookup.js');
    return {
        buildSaveDc: vi.fn((auto, playerStats) => 8 + getAbilityModifier(playerStats.abilities, auto.saveAbility) + playerStats.proficiency),
        createSaveListener: vi.fn((campaignName, config) => {
            saveListenerCalls.push(config);
            return { promptId: 'p1', promise: new Promise(r => { resolveSave = r; }) };
        }),
    };
});

import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { expendSuperiorityDie, rollManeuverDie, checkSuperiorityDice } from './combatSuperiorityUtils.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';

const LATCH_KEY = '_Commanding_Presence_usedRound';
const PLAYER = 'EvasiveFighter';
const CAMPAIGN = 'test-campaign';

const store = {};

// B2-7 (owner ruling 2026-12-20): the maneuver save DC ability is STR/DEX per
// the 2024 class data (classes.json Combat Superiority), not CHA — the fixture
// carries Strength +3 for the DC: 8 + 3 (STR) + 6 (PB, level 18) = 17.
// Charisma +5 STAYS: it is the maneuver's skill-check ability
// (public/data/2024/maneuvers.json "ability": "Charisma") — a different role
// from the save-DC ability.
const STATS = { name: PLAYER, level: 18, proficiency: 6, abilities: [{ name: 'Charisma', bonus: 5 }, { name: 'Strength', bonus: 3 }], rules: '2024' };
const AUTO = {
    type: 'combat_superiority_commanding_presence_reaction',
    name: 'Commanding Presence (Reaction)',
    description: 'desc',
    maneuverName: 'Commanding Presence',
    reactionSaveType: 'WIS',
    reactionEffect: 'disadvantage_next_attack',
    reactionDuration: 'until_end_of_next_turn',
    reactionRange: '30_ft',
    saveDc: 'ability',
    // B2-7: the builder's resolved STR/DEX pick (higher modifier) — the executor
    // consumes the builder info row, so the token rides the resolved ability.
    saveAbility: 'STR',
    hasAutomation: true,
};
const ACTION = { automation: { ...AUTO } };

function seedStore(overrides = {}) {
    Object.keys(store).forEach(k => delete store[k]);
    Object.entries(overrides).forEach(([k, v]) => { store[k] = v; });
}

beforeEach(() => {
    vi.clearAllMocks();
    inRange = true;
    saveListenerCalls = [];
    seedStore();
    getRuntimeValue.mockImplementation((name, key) => store[`${name}.${key}`]);
    setRuntimeValue.mockImplementation(async (name, key, value) => { store[`${name}.${key}`] = value; });
    getCurrentCombatRound.mockReturnValue(1);
});

// The executor reaches createSaveListener after a few awaited mocks
// (findManeuver, the latch stamp, the log). Gate on the observed listener
// registration instead of a fixed sleep — no arbitrary timer races.
async function armed() {
    await vi.waitFor(() => expect(saveListenerCalls).toHaveLength(1));
}

async function confirm(saveOk) {
    const promise = executeCommandingPresenceReaction(
        { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
    await armed();
    resolveSave({ success: saveOk, promptId: 'p1' });
    return promise;
}

describe('MN-004 executeCommandingPresenceReaction', () => {
    it('no target opens the 30-ft target modal with the STR/DEX maneuver DC', async () => {
        const result = await executeCommandingPresenceReaction(ACTION, STATS, CAMPAIGN, 'Commanding Presence');
        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('commandingPresenceReaction');
        // Only Bandit survives the picker filter (self + out-of-range FarGoblin
        // excluded); the row carries its HP for the chooser (fixpass#542 ladder).
        expect(result.payload.targets).toHaveLength(1);
        expect(result.payload.targets[0]).toMatchObject({ name: 'Bandit', currentHp: 11, maxHp: 11 });
        expect(result.payload.featureDescription).toContain('DC 17');
        expect(result.payload.featureDescription).toContain('WIS');
    });

    // S262 (refusal-row family closure — the in-lane ambiguity #1301 returned):
    // the "No creatures available to target." face is the TARGET-PICKER denial
    // (combat context absent OR roster empty), NOT the range-based denial. Token
    // 'no_armed_target' REUSED per the bastion precedent (bardicInspirationHandler
    // .js:122 — "no target can be armed, whether combat context is absent or the
    // roster is empty"); the adjacent no-creatures-in-range face keeps
    // 'no_target_in_range' (pinned above). Row before the unchanged popup.
    it('empty combat roster refuses with the no_armed_target row (target-picker denial — bastion precedent), popup unchanged, nothing spent', async () => {
        const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
        getCombatContext.mockResolvedValueOnce({ creatures: [] });
        const result = await executeCommandingPresenceReaction(ACTION, STATS, CAMPAIGN, 'Commanding Presence');
        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Commanding Presence' });
        expect(result.payload.description).toBe('Commanding Presence: No creatures available to target.');
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'commanding_presence_refused');
        expect(refusal).toBeDefined();
        expect(refusal.reason).toBe('no_armed_target');
        expect(refusal.name).toBe('Commanding Presence');
        expect(refusal.characterName).toBe(PLAYER);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('confirm offers a forced WIS save at DC 17, stamps the round latch before the save resolves, and logs the use', async () => {
        const promise = executeCommandingPresenceReaction(
            { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
        await armed();
        expect(saveListenerCalls[0]).toMatchObject({ targetName: 'Bandit', saveType: 'WIS', saveDc: 17 });
        expect(store[`${PLAYER}.${LATCH_KEY}`]).toEqual({ round: 1, activeCreature: PLAYER });
        resolveSave({ success: true, promptId: 'p1' });
        await promise;
        const use = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use');
        expect(use).toBeDefined();
        expect(use.description).toContain('DC 17');
        expect(use.description).toContain('WIS');
    });

    it('failed save grants te disadvantage_next_attack + one expiration clock', async () => {
        const result = await confirm(false);
        const effects = store['campaign.targetEffects'];
        expect(effects).toHaveLength(1);
        expect(effects[0]).toMatchObject({
            effect: 'disadvantage_next_attack',
            target: 'Bandit',
            source: PLAYER,
            duration: 'until_end_of_next_turn',
        });
        expect(addExpiration).toHaveBeenCalledTimes(1);
        const clock = addExpiration.mock.calls[0][0];
        expect(clock).toMatchObject({ attackerName: PLAYER, targetName: 'Bandit', campaignName: CAMPAIGN, rounds: 2 });
        expect(clock.effects[0]).toMatchObject({ type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: PLAYER });
        // fixpass#418 derive-once contract pin (REGISTERED leg): the condition
        // row carries the REGISTRY LABEL ('disadvantage_next_attack' → 'Disadv
        // On Next Attack Roll', targetEffectDefinitions.js:40-41) — never the
        // old hardcoded prose 'Disadvantage on next attack roll', never the raw
        // token. Full-row toEqual per the #417 cla144 pin idiom. W16(a)
        // data-threading: the token is now the DATA ROW's reactionEffect (AUTO
        // authors 'disadvantage_next_attack' — the registered token), so this
        // leg stays byte-identical; the UNREGISTERED leg is pinnable through
        // the threaded field and is pinned below.
        const condLog = addEntry.mock.calls.find(c => c[1].type === 'condition' && c[1].action === 'applied');
        expect(condLog[1]).toEqual({
            type: 'condition',
            characterName: 'Bandit',
            action: 'applied',
            condition: 'Disadv On Next Attack Roll',
            reason: `${PLAYER}'s Commanding Presence (failed Wisdom save)`,
            timestamp: expect.any(Number),
        });
        expect(result.payload.description).toContain('Disadvantage');
    });

    // W16(a) data-threading pin (owner ruling 2026-12-18): the row's authored
    // reactionEffect token drives the effect end-to-end — the handler's old
    // code-owned 'disadvantage_next_attack' constant is gone, so a row
    // authoring a DIFFERENT token must move the te commit, the expiration
    // effectKey and the condition log row with it. This is fixpass#418's
    // UNREGISTERED leg — previously structurally unreachable (the handler
    // never read the field): 'test_custom_reaction_effect' is not in
    // targetEffectDefinitions.js, so the raw token IS the data truth on the
    // log row (the #418 template: registry label for registered, raw for
    // unregistered).
    it('a row authoring a different reactionEffect token drives te + expiration + log end-to-end', async () => {
        const promise = executeCommandingPresenceReaction(
            { automation: { ...AUTO, reactionEffect: 'test_custom_reaction_effect', targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
        await armed();
        resolveSave({ success: false, promptId: 'p1' });
        await promise;
        const effects = store['campaign.targetEffects'];
        expect(effects).toHaveLength(1);
        expect(effects[0]).toMatchObject({
            effect: 'test_custom_reaction_effect',
            target: 'Bandit',
            source: PLAYER,
            duration: 'until_end_of_next_turn',
        });
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0].effects[0]).toMatchObject({ type: 'remove_target_effect', effectKey: 'test_custom_reaction_effect', source: PLAYER });
        const condLog = addEntry.mock.calls.find(c => c[1].type === 'condition' && c[1].action === 'applied');
        expect(condLog[1]).toEqual({
            type: 'condition',
            characterName: 'Bandit',
            action: 'applied',
            condition: 'test_custom_reaction_effect',
            reason: `${PLAYER}'s Commanding Presence (failed Wisdom save)`,
            timestamp: expect.any(Number),
        });
    });

    it('successful save grants no te and no expiration clock', async () => {
        const result = await confirm(true);
        expect(store['campaign.targetEffects']).toBeUndefined();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(result.payload.description).toContain('succeeded');
    });

    it('reaction spends zero superiority dice — no roll, no expend, no dice gate', async () => {
        // checkSuperiorityDice mock reports hasDiceRemaining:false; the reaction must still fire.
        await confirm(false);
        expect(rollManeuverDie).not.toHaveBeenCalled();
        expect(expendSuperiorityDie).not.toHaveBeenCalled();
        expect(checkSuperiorityDice).not.toHaveBeenCalled();
    });

    it('second use in the same round refuses with refusal token, zero save prompt, zero stamp', async () => {
        seedStore({ [`${PLAYER}.${LATCH_KEY}`]: { round: 1, activeCreature: PLAYER } });
        const result = await executeCommandingPresenceReaction(
            { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
        expect(result.type).toBe('popup');
        expect(createSaveListener).not.toHaveBeenCalled();
        // No stamp at any round — exact-key pin with wildcard round catches a mis-stamp.
        expect(setRuntimeValue).not.toHaveBeenCalledWith(PLAYER, LATCH_KEY, expect.anything(), CAMPAIGN);
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'commanding_presence_refused');
        expect(refusal).toBeDefined();
        expect(refusal.reason).toBe('already_used_this_round');
    });

    it('re-arms at round wrap — round 2 with latch at 1 fires again', async () => {
        getCurrentCombatRound.mockReturnValue(2);
        seedStore({ [`${PLAYER}.${LATCH_KEY}`]: { round: 1, activeCreature: PLAYER } });
        const promise = executeCommandingPresenceReaction(
            { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
        await armed();
        resolveSave({ success: true, promptId: 'p1' });
        await promise;
        expect(store[`${PLAYER}.${LATCH_KEY}`]).toEqual({ round: 2, activeCreature: PLAYER });
    });

    it('out-of-range target refuses with token, no prompt, no stamp', async () => {
        inRange = false;
        const result = await executeCommandingPresenceReaction(
            { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');
        expect(result.type).toBe('popup');
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith(PLAYER, LATCH_KEY, expect.anything(), CAMPAIGN);
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'commanding_presence_refused');
        expect(refusal).toBeDefined();
        expect(refusal.reason).toBe('no_target_in_range');
    });

    it('modal skip declines without spending or stamping', async () => {
        const result = await executeCommandingPresenceReaction(ACTION, STATS, CAMPAIGN, 'Commanding Presence');
        await result.payload.onSkip();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(rollManeuverDie).not.toHaveBeenCalled();
        expect(expendSuperiorityDie).not.toHaveBeenCalled();
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'commanding_presence_refused');
        expect(refusal.reason).toBe('declined');
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16; the 9TH site filed by fixpass⚠#369):
    // this lane read the latch with NO Number() coercion at all, so a corrupt
    // stored bucket failed the `=== currentRound` comparison and the reaction
    // latch FAILED OPEN (same-round re-use — a DECISION leak). The guard FAILS
    // CLOSED: loud console.error, defect-naming popup in this lane's popup
    // shape, ZERO writes, NO commanding_presence_refused row (a corrupt store
    // is NOT an already_used_this_round row). The finite spent-face pin above
    // stays byte-identical. Three corrupt shapes, each defeating a different
    // plausible wrong guard: 'abc' (a bucket with no .round) beats typeof-based
    // guards, NaN beats typeof-number guards, Infinity beats Number.isNaN guards.
    it.each([
        ['a non-numeric string', 'abc'],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        seedStore({ [`${PLAYER}.${LATCH_KEY}`]: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeCommandingPresenceReaction(
                { automation: { ...AUTO, targetName: 'Bandit' } }, STATS, CAMPAIGN, 'Commanding Presence');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Commanding Presence (Reaction)');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing Commanding Presence — stored round latch is not a finite number:',
                PLAYER, LATCH_KEY,
            );
            // Zero-write census: no stamp, no log row (commandingPresenceRefuse
            // never runs on the corrupt face), no save prompt, no die activity.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(rollManeuverDie).not.toHaveBeenCalled();
            expect(expendSuperiorityDie).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // W16(a) no-fallback shape (owner ruling 2026-12-18): a row WITHOUT the
    // reactionEffect token FAILS CLOSED before any pay — loud console.error +
    // refusal row + popup, zero writes, no target modal, no save prompt. The
    // code-owned 'disadvantage_next_attack' default is gone: the undefined
    // path refuses instead of silently applying the old constant.
    it.each([
        ['with a preset target', { ...AUTO, reactionEffect: undefined, targetName: 'Bandit' }],
        ['with no target — the modal path refuses too', { ...AUTO, reactionEffect: undefined }],
    ])('a row without reactionEffect (%s) refuses before any pay', async (_label, automation) => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeCommandingPresenceReaction(
                { automation }, STATS, CAMPAIGN, 'Commanding Presence');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Commanding Presence (Reaction)');
            expect(result.payload.description).toContain('defines no reaction effect');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing Commanding Presence — automation row carries no reactionEffect token:',
                PLAYER, 'Commanding Presence (Reaction)',
            );
            const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'commanding_presence_refused');
            expect(refusal).toBeDefined();
            expect(refusal.reason).toBe('no_reaction_effect');
            // Zero-pay census: no latch stamp, no te write, no expiration, no
            // save prompt, no die activity — and no modal (the guard precedes
            // the target-chooser branch).
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(rollManeuverDie).not.toHaveBeenCalled();
            expect(expendSuperiorityDie).not.toHaveBeenCalled();
            expect(result.modalName).toBeUndefined();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // BATCH 4 provenance pin (owner ruling 2026-12-19, STAY verdicts): a row
    // omitting the sibling reaction fields still runs on the rules-defined
    // constants — the 30-ft range gate, the WIS save prompt (the retired
    // `|| auto.saveType` alias leg must NOT read a decoy saveType), and the
    // until_end_of_next_turn te duration (2024 PHB Commanding Presence).
    it('rules-constant defaults flow when the row omits reactionRange/reactionSaveType/reactionDuration', async () => {
        const promise = executeCommandingPresenceReaction(
            { automation: {
                ...AUTO,
                reactionRange: undefined,
                reactionSaveType: undefined,
                reactionDuration: undefined,
                saveType: 'STR',
                targetName: 'Bandit',
            } }, STATS, CAMPAIGN, 'Commanding Presence');
        await armed();
        expect(saveListenerCalls[0]).toMatchObject({ targetName: 'Bandit', saveType: 'WIS' });
        resolveSave({ success: false, promptId: 'p1' });
        await promise;
        expect(rangeToFeet).toHaveBeenCalledWith('30_ft');
        const effects = store['campaign.targetEffects'];
        expect(effects).toHaveLength(1);
        expect(effects[0]).toMatchObject({ duration: 'until_end_of_next_turn' });
    });
});
