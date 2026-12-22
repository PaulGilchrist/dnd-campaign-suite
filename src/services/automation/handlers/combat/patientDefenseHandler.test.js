// @maintained-by-ai 2026-10-16 — deterministic pins over the patient_defense handler contract (sole FP writer,
// CLA-247): branch wording, exact FP arithmetic, Dodge toggle/expiration delegation, tempHp max-merge
// with dice stubbed, popup/log payload composition. Stable unless the handler's own composition changes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Owner-rider B4-7 (2026-12-20): the canonical te bucket write seam is mocked
// AT THE SEAM (the #839 base-click rig idiom) — the handler's contract is
// "append the self no_opportunity_attacks te row"; the bucket mechanics live
// in targetEffectsBucket's own tests.
vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './patientDefenseHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as targetEffectsBucket from '../../../combat/conditions/targetEffectsBucket.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(level, focusPoints, martialArtsDie = 4) {
    return {
        name: 'TestMonk',
        level,
        class: {
            class_levels: [{ level, focus_points: focusPoints, martial_arts_die: martialArtsDie }],
        },
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Patient Defense',
        description: 'Take Disengage as Bonus Action, or expend 1 Focus Point for Disengage + Dodge.',
        automation: {
            type: 'patient_defense',
            cost: { resource: 'focus_points', amount: 1 },
            ...overrides.automation,
        },
        ...overrides,
    };
}

function setupRuntimeMocks(mocks) {
    runtimeState.getRuntimeValue.mockImplementation((player, prop, camp) => {
        const key = `${player}:${prop}:${camp}`;
        return mocks[key];
    });
}

// Handler rolls temp HP as rollDie(die) twice: floor(rand * die) + 1.
// Raw values below sit well away from roll boundaries (raw 0.9 → d6 6, 0.8 → 5, etc.).
let randomSpy = null;
function stubRolls(rawValues) {
    let i = 0;
    randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => rawValues[i++] ?? 0.5);
}

beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.isBuffActive.mockReturnValue(false);
});

afterEach(() => {
    randomSpy?.mockRestore();
    randomSpy = null;
});

// ── Refuse branch: FP < cost → plain Disengage, no spend ─────

describe('patientDefenseHandler — insufficient focus (plain Disengage refusal)', () => {

    it('FP=0 base: popup Disengage-only, no FP write, no Dodge buff', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        const result = await handle(makeAction(), makePlayerStats(2, 0), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Patient Defense');
        expect(result.payload.description).toBe(
            'TestMonk used Patient Defense: Disengage as a bonus action. (No Focus Points available for Dodge. 0/1 Focus Points)'
        );
        // Census extension (owner ruling 2026-12-19): the refusal branch STILL
        // stamps the Disengage event (it grants Disengage) — the pin's intent
        // is ZERO FP SPEND, so filter the focusPoints writes (the CLA-247
        // idiom the heightened sibling below uses).
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // Owner-rider B4-7 (2026-12-20): the refusal branch STILL grants the
        // Disengage action, so its no_opportunity_attacks expiry clock rides
        // (pinned in the B4-7 section below) — the pin's intent is NO DODGE
        // expiration (the branch grants no Dodge), so filter by effect type.
        const dodgeExpirations = expirations.addExpiration.mock.calls.filter(
            call => call[0].effects.some(e => e.type === 'remove_active_buff'),
        );
        expect(dodgeExpirations).toHaveLength(0);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Patient Defense',
            description: 'TestMonk used Patient Defense to Disengage as a bonus action (no Focus Points available for Dodge).',
        });
    });

    it('FP=0 heightened: refusal wording flags temp HP too, zero FP writes (CLA-247)', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        const result = await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 0, 6),
            campaignName
        );

        expect(result.payload.name).toBe('Heightened Patient Defense');
        expect(result.payload.description).toBe(
            'TestMonk used Heightened Patient Defense: Disengage as a bonus action. (No Focus Points available for Dodge + Temporary Hit Points. 0/1 Focus Points)'
        );
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // Owner-rider B4-7 (2026-12-20): same flip as the base refusal above —
        // the no_opportunity_attacks clock rides the Disengage grant; the pin's
        // intent is NO DODGE expiration.
        const dodgeExpirations = expirations.addExpiration.mock.calls.filter(
            call => call[0].effects.some(e => e.type === 'remove_active_buff'),
        );
        expect(dodgeExpirations).toHaveLength(0);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            abilityName: 'Heightened Patient Defense',
            description: 'TestMonk used Heightened Patient Defense to Disengage as a bonus action (no Focus Points available for Dodge).',
        }));
    });
});

// ── Spend branch: base Patient Defense ─────────────────────────

describe('patientDefenseHandler — base Patient Defense (spend 1 FP)', () => {

    it('spends 1 FP, toggles Dodge + expiration, exact popup and log, no dice rolled', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        stubRolls([]);

        const result = await handle(makeAction(), makePlayerStats(2, 2), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Patient Defense');
        expect(result.payload.automationType).toBe('patient_defense');
        expect(result.payload.automation).toEqual({
            type: 'patient_defense',
            cost: { resource: 'focus_points', amount: 1 },
        });
        expect(result.payload.description).toBe(
            'TestMonk used Patient Defense: Disengage and Dodge as a bonus action. (1 Focus Points remaining).'
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 1, campaignName);
        expect(buffToggle.toggleBuff).toHaveBeenCalledWith('TestMonk', 'Dodge', {
            effect: 'dodge',
            duration: 'until_start_of_next_turn',
        }, campaignName, 'TestMonk');
        expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestMonk', targetName: 'TestMonk', effects: [
            { type: 'remove_active_buff', buffName: 'Dodge' }
        ], campaignName, rounds: undefined, expireOnCreatureName: 'TestMonk' });
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Patient Defense',
            description: 'TestMonk used Patient Defense to Disengage and Dodge',
        });
        // Base branch grants no temp HP — must not roll dice.
        expect(randomSpy).not.toHaveBeenCalled();
    });

    it('does not toggle Dodge or add expiration if Dodge is already active (still spends FP)', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        buffToggle.isBuffActive.mockReturnValue(true);

        await handle(makeAction(), makePlayerStats(2, 2), campaignName);

        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // Owner-rider B4-7 (2026-12-20): the pin's intent is NO DODGE buff
        // expiration re-add — the no_opportunity_attacks te clock still rides
        // (the Disengage grant is unconditional, independent of the Dodge
        // buff), pinned in the B4-7 section below.
        const dodgeExpirations = expirations.addExpiration.mock.calls.filter(
            call => call[0].effects.some(e => e.type === 'remove_active_buff'),
        );
        expect(dodgeExpirations).toHaveLength(0);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 1, campaignName);
    });

    it('falls back to class-table maxFocus when runtime focusPoints is undefined', async () => {
        setupRuntimeMocks({});

        const result = await handle(makeAction(), makePlayerStats(2, 3), campaignName);

        expect(result.payload.description).toBe(
            'TestMonk used Patient Defense: Disengage and Dodge as a bonus action. (2 Focus Points remaining).'
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 2, campaignName);
    });
});

// ── Spend branch: heightened (temp HP = 2 × martial arts die) ─

describe('patientDefenseHandler — heightened Patient Defense (temp HP)', () => {

    it('spends FP, rolls 2d6 for temp HP, exact popup + log', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 0,
        });
        stubRolls([0.9, 0.8]); // d6 rolls: 6 + 5 = 11

        const result = await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        expect(result.payload.automationType).toBe('patient_defense');
        expect(result.payload.description).toBe(
            'TestMonk used Heightened Patient Defense: Disengage and Dodge as a bonus action. Gained 11 temporary hit points (2 × 6-sided die). (1 Focus Points remaining).'
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 1, campaignName);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'tempHp', 11, campaignName);
        expect(buffToggle.toggleBuff).toHaveBeenCalled();
        expect(expirations.addExpiration).toHaveBeenCalled();
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Heightened Patient Defense',
            description: 'TestMonk used Heightened Patient Defense to Disengage and Dodge with 11 temporary hit points',
        });
        // Ruling 4.5 conversion (2026-12-21 — composite split): the heightened
        // grant rides the dedicated temp_hp row class (W-LOGFAMILY digest #7)
        // as a SIBLING of the ability_use row — no context lost. Full-shape
        // pin (no timestamp: the adjacent ability_use row carries none either;
        // the server stamps canonically). The amount is the ROLLED grant
        // (replace-if-larger is the service's law, not the row's claim).
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'temp_hp',
            targetName: 'TestMonk',
            amount: 11,
            sourceName: 'Heightened Patient Defense',
            description: 'TestMonk gains 11 temporary hit points from Heightened Patient Defense (2 × 6-sided die).',
        });
    });

    it('keeps higher existing temp HP when new roll is lower', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 10,
        });
        stubRolls([0.55, 0.4]); // d6 rolls: 4 + 3 = 7 < 10

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'tempHp', 10, campaignName);
    });

    it('replaces existing temp HP when new roll is higher', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 10,
        });
        stubRolls([0.99, 0.99]); // d6 rolls: 6 + 6 = 12 > 10

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'tempHp', 12, campaignName);
    });

    // No-fallback law (B5-13 / charter Class A — the automationExpressions
    // resolveMartialArtsDie template): the fabricated `|| 4` temp-HP die default
    // is retired — an absent or corrupt martial-arts die REFUSES loudly with
    // zero writes (no FP spend, no Dodge buff, no temp HP, no log row), never a
    // silent 2×d4 temp HP.
    it.each([
      ['the die is absent', { level: 10, focus_points: 2 }],
      ['the die is 0', { level: 10, focus_points: 2, martial_arts_die: 0 }],
      ['the die is a non-numeric string', { level: 10, focus_points: 2, martial_arts_die: 'abc' }],
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before).
      ['the die is a FRACTIONAL 1.5', { level: 10, focus_points: 2, martial_arts_die: 1.5 }],
    ])('refuses loudly with zero writes when %s', async (_label, classLevelEntry) => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 0,
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(
                makeAction({ name: 'Heightened Patient Defense' }),
                { name: 'TestMonk', level: 10, class: { class_levels: [classLevelEntry] } },
                campaignName
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Heightened Patient Defense');
            expect(result.payload.description).toBe(
                'Heightened Patient Defense: the stored martial arts die is missing or corrupt — the temporary hit points could not be rolled. Nothing was spent.'
            );
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[patientDefenseHandler] Refusing Heightened Patient Defense — martial arts die is missing or corrupt:',
                'TestMonk', classLevelEntry.martial_arts_die,
            );
            // ZERO writes — the guard precedes the first write (the FP spend).
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(targetEffectsBucket.writeTargetEffectsBucket).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });
});

// ── CLA-247: handler is the sole FP writer ─────────────────────

describe('patientDefenseHandler — CLA-247 single FP writer', () => {

    it('heightened spends exactly 1 FP once, popup arithmetic matches (17 → 16)', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 17,
            'TestMonk:tempHp:test-campaign': 0,
        });
        stubRolls([0.99, 0.99]); // d12 rolls: 12 + 12 = 24

        const result = await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(17, 17, 12),
            campaignName
        );

        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(1);
        expect(focusWrites[0]).toEqual(['TestMonk', 'focusPoints', 16, campaignName]);
        expect(result.payload.description).toContain('(16 Focus Points remaining)');
    });

    it('dispatches focus-points-updated after spending FP', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 5,
        });
        const listener = vi.fn();
        window.addEventListener('focus-points-updated', listener);

        await handle(makeAction(), makePlayerStats(2, 5), campaignName);

        expect(listener).toHaveBeenCalledTimes(1);
        window.removeEventListener('focus-points-updated', listener);
    });
});

// ── Census extension (owner ruling 2026-12-19): the Disengage event ───────
// Patient Defense grants the Disengage action on BOTH branches ("Take Disengage
// as Bonus Action, or expend 1 Focus Point for Disengage + Dodge") — each branch
// stamps the campaign-level lastDisengageAction event ALONGSIDE the branch's
// existing state writes (common/disengageEvent.js; real combatData cache is
// cold → round 1, the sibling-lane idiom).

describe('patientDefenseHandler — Disengage event census extension (owner ruling 2026-12-19)', () => {

    it('spend branch (FP≥cost) stamps the event alongside the FP spend + Dodge state', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        stubRolls([]);

        await handle(makeAction(), makePlayerStats(2, 2), campaignName);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'lastDisengageAction',
            expect.objectContaining({ creatureName: 'TestMonk', sourceName: 'Patient Defense', round: 1 }),
            campaignName,
        );
        // Alongside, never replacing: the branch's FP spend still lands.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 1, campaignName);
    });

    it('refusal branch (FP<cost) still stamps — the branch grants Disengage without the spend', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        await handle(makeAction(), makePlayerStats(2, 0), campaignName);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'lastDisengageAction',
            expect.objectContaining({ creatureName: 'TestMonk', sourceName: 'Patient Defense', round: 1 }),
            campaignName,
        );
        // Zero spend: no focusPoints write accompanies the stamp.
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
    });

    it('heightened spend branch stamps with the Heightened source name', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 0,
        });
        stubRolls([0.9, 0.8]); // d6 rolls: 6 + 5 = 11

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'lastDisengageAction',
            expect.objectContaining({ creatureName: 'TestMonk', sourceName: 'Heightened Patient Defense', round: 1 }),
            campaignName,
        );
    });
});

// ── Owner-rider B4-7 (adjudicated 2026-12-20): the no_opportunity_attacks STATE ───
// The #839 base-click rider shape extended to BOTH Patient Defense branches:
// the self-target te row through writeTargetEffectsBucket (the rig's getter
// returns undefined → the bucket starts empty) + the single
// until-start-of-next-turn expiry clock (round-seam channel — the lifetime
// follows the duration policy, no game timers). RAW OA enforcement consumes
// the te (opportunityTrigger / CharReactions buildProtectedRefusal), so after
// a PD disengage the enforcement sees the state. Byte-shape per the verified
// bonusActionChoiceHandler.grantDisengage lane.

describe('patientDefenseHandler — B4-7 no_opportunity_attacks state rider (both faces)', () => {

    function expectNoOaRider(sourceName) {
        // Face 1 — the canonical self-target te row appended through the
        // canonical bucket seam, read from the campaign bucket first.
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(targetEffectsBucket.writeTargetEffectsBucket).toHaveBeenCalledWith([
            { target: 'TestMonk', source: sourceName, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        // Face 2 — the single expiry clock: remove_target_effect at turn start.
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestMonk',
            targetName: 'TestMonk',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: sourceName, target: 'TestMonk' }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: 'TestMonk',
        });
    }

    it('base spend branch (FP≥cost) writes the state rider alongside the event', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        stubRolls([]);

        await handle(makeAction(), makePlayerStats(2, 2), campaignName);

        expectNoOaRider('Patient Defense');
        // Alongside, never replacing: the FP spend + Dodge buff still land.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', 1, campaignName);
        expect(buffToggle.toggleBuff).toHaveBeenCalledWith('TestMonk', 'Dodge', {
            effect: 'dodge',
            duration: 'until_start_of_next_turn',
        }, campaignName, 'TestMonk');
    });

    it('heightened spend branch writes the state rider with the Heightened source name', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': 0,
        });
        stubRolls([0.9, 0.8]); // d6 rolls: 6 + 5 = 11

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        expectNoOaRider('Heightened Patient Defense');
    });

    it('base refusal branch (FP<cost) writes the state rider — the branch grants Disengage without the spend', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        await handle(makeAction(), makePlayerStats(2, 0), campaignName);

        expectNoOaRider('Patient Defense');
        // Zero spend: no focusPoints write accompanies the rider.
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
    });

    it('heightened refusal branch writes the state rider with the Heightened source name', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 0, 6),
            campaignName
        );

        expectNoOaRider('Heightened Patient Defense');
    });
});

// ── Resilience ─────────────────────────────────────────────────

describe('patientDefenseHandler — resilience', () => {

    it('does not throw when addEntry rejects — popup still returned', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        logService.addEntry.mockRejectedValueOnce(new Error('log error'));

        const result = await handle(makeAction(), makePlayerStats(2, 2), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('1 Focus Points remaining');
    });
});

// ── 2014 mirror (ledger #15, fixpass#1039 — SESSION 34 wave 2) ────────────
// The 5e Patient Defense row used to fabricate the bonus_attacks anomaly
// (attacks: 2, attackType 'disengage_dodge') — a Dodge-as-bonus-action feature
// with NO attacks routed through the Flurry of Blows handler. The dedicated
// patient_defense type/handler now owns BOTH rulesets, exactly like
// step_of_the_wind (CLA-333: sole FP writer for both rulesets). Disk-anchored
// pins — the 5e row byte-shape-mirrors the 2024 dedicated row and the anomaly
// token is extinct in the dataset; a data re-version to bonus_attacks/
// disengage_dodge fails BOTH pins.

describe('patientDefenseHandler — 2014 mirror (ledger #15): the 5e disk row authors the dedicated type', () => {

    function findMonkPatientDefense(classes) {
        const monk = classes.find(c => c.name === 'Monk');
        const level2 = monk.class_levels.find(cl => cl.level === 2);
        return level2.features.find(f => f.name === 'Patient Defense');
    }

    it('5e classes.json Patient Defense automation deep-equals the 2024 dedicated row (the mirror)', () => {
        const row5e = findMonkPatientDefense(JSON.parse(readFileSync('public/data/classes.json', 'utf8')));
        const row2024 = findMonkPatientDefense(JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8')));

        expect(row5e.automation).toEqual(row2024.automation);
        expect(row5e.automation.type).toBe('patient_defense');
        // BOOK: Dodge-as-bonus-action, NO attacks — the anomaly's fabricated
        // strike count and attackType cannot survive on the dedicated row.
        expect(row5e.automation.attacks).toBeUndefined();
        expect(row5e.automation.attackType).toBeUndefined();
    });

    it('no disengage_dodge producer remains anywhere in the 5e dataset', () => {
        const classes = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
        const producers = [];
        const walk = (node) => {
            if (Array.isArray(node)) { node.forEach(walk); return; }
            if (node && typeof node === 'object') {
                if (node.automation?.attackType === 'disengage_dodge' || node.automation?.type === 'disengage_dodge') {
                    producers.push(node.name);
                }
                Object.values(node).forEach(walk);
            }
        };
        walk(classes);
        expect(producers).toEqual([]);
    });
});
