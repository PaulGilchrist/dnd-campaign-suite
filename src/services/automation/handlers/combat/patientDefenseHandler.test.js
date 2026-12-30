// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:23:13
// Last-write note 2026-12-29 (owner-ruled item 6a — corrupt-store copy honesty:
// added the NaN-store face pin below; the finite no-FP face keeps its
// byte-identical exact-string pin in the "insufficient focus" describe above,
// untouched)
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

// Owner-rider B4-7 (adjudicated 2026-12-20, fixpass#839 follow-on): BOTH
// Patient Defense branches grant the Disengage action, so BOTH stamp the
// self-target no_opportunity_attacks te row through the canonical bucket seam
// (byte-mirror of the verified bonusActionChoiceHandler.grantDisengage lane;
// the rig's getter returns undefined → the bucket starts empty) + the single
// until-start-of-next-turn expiry clock (round-seam channel — the lifetime
// follows the duration policy, no game timers). RAW OA enforcement consumes
// the te (opportunityTrigger / CharReactions buildProtectedRefusal), so after
// a PD disengage the enforcement sees the state. Pinned on ALL FOUR faces —
// base/heightened × spend/refusal — via the three branch contract tests.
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

// Census extension (owner ruling 2026-12-19): Patient Defense grants the
// Disengage action on BOTH branches ("Take Disengage as Bonus Action, or
// expend 1 Focus Point for Disengage + Dodge") — each branch stamps the
// campaign-level lastDisengageAction event ALONGSIDE the branch's state writes
// (common/disengageEvent.js; the record shape itself is pinned in
// disengageEvent.test.js — these pins verify the handler's call-sites). Real
// combatData cache is cold → round 1, the sibling-lane idiom. sourceName is
// the action's own name (passthrough — the heightened faces pin it for the
// 'Heightened Patient Defense' variant).
function expectDisengageStamp(sourceName) {
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'lastDisengageAction',
        expect.objectContaining({ creatureName: 'TestMonk', sourceName, round: 1 }),
        campaignName,
    );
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

    it.each([
        {
            label: 'base',
            actionName: 'Patient Defense',
            stats: makePlayerStats(2, 0),
            popup: 'TestMonk used Patient Defense: Disengage as a bonus action. (No Focus Points available for Dodge. 0/1 Focus Points)',
            logDesc: 'TestMonk used Patient Defense to Disengage as a bonus action (no Focus Points available for Dodge).',
        },
        {
            label: 'heightened',
            actionName: 'Heightened Patient Defense',
            stats: makePlayerStats(10, 0, 6),
            popup: 'TestMonk used Heightened Patient Defense: Disengage as a bonus action. (No Focus Points available for Dodge + Temporary Hit Points. 0/1 Focus Points)',
            logDesc: 'TestMonk used Heightened Patient Defense to Disengage as a bonus action (no Focus Points available for Dodge).',
        },
    ])('$label refusal: popup Disengage-only, zero FP writes, no Dodge buff, census + state rider ride', async ({ actionName, stats, popup, logDesc }) => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 0,
        });

        const result = await handle(makeAction({ name: actionName }), stats, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe(actionName);
        expect(result.payload.description).toBe(popup);
        // Census extension (owner ruling 2026-12-19): the refusal branch STILL
        // stamps the Disengage event (it grants Disengage) — the pin's intent
        // is ZERO FP SPEND, so filter the focusPoints writes (the CLA-247
        // idiom the heightened sibling uses).
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // Owner-rider B4-7 (2026-12-20): the refusal branch STILL grants the
        // Disengage action, so its no_opportunity_attacks expiry clock rides
        // (pinned below) — the pin's intent is NO DODGE expiration (the
        // branch grants no Dodge), so filter by effect type.
        const dodgeExpirations = expirations.addExpiration.mock.calls.filter(
            call => call[0].effects.some(e => e.type === 'remove_active_buff'),
        );
        expect(dodgeExpirations).toHaveLength(0);
        // The Disengage grant rides BOTH faces: the census event + the
        // no_opportunity_attacks state rider (helpers above).
        expectDisengageStamp(actionName);
        expectNoOaRider(actionName);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: actionName,
            description: logDesc,
        });
    });
});

// ── Corrupt store: non-finite focusPoints (owner-ruled 6a, 2026-12-29) ────
// The NaN-safe `>= cost` gate routes a corrupt store to the SAME fallback as
// the finite no-FP face (owner design: "a Monk never refused" — a loud refusal
// would change that design; the fallback GRANTS the Disengage half with zero FP
// writes). COPY-FACE ONLY fix: the corrupt face's copy must not print "NaN" and
// must not claim the unverifiable "no Focus Points available" — the store is
// unreadable, not provably empty. The finite 0-focus face above pins the
// byte-identical original copy and is UNCHANGED.

describe('patientDefenseHandler — corrupt store (NaN focusPoints) copy honesty', () => {

    it.each([
        {
            label: 'base',
            actionName: 'Patient Defense',
            stats: makePlayerStats(2, 3),
        },
        {
            label: 'heightened',
            actionName: 'Heightened Patient Defense',
            stats: makePlayerStats(10, 3, 6),
        },
    ])('$label corrupt face: same fallback grants Disengage, copy states the truth without NaN, zero FP writes', async ({ actionName, stats }) => {
        setupRuntimeMocks({
            // The corrupt store: getRuntimeValue hands back NaN (the raw
            // undefined → maxFocus path is the separate "falls back to
            // class-table maxFocus" pin above; here the value EXISTS but is
            // unreadable).
            'TestMonk:focusPoints:test-campaign': NaN,
        });

        const result = await handle(makeAction({ name: actionName }), stats, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe(actionName);
        // Copy honesty: no "NaN" anywhere, and the copy says what actually
        // happened — focus data unreadable, Dodge not resolved, Disengage
        // STILL granted (that is the truth of this branch).
        expect(result.payload.description).not.toContain('NaN');
        expect(result.payload.description).toContain('Disengage as a bonus action');
        expect(result.payload.description).toContain('Focus Points could not be read');
        expect(result.payload.description).toContain('Disengage is still granted');

        // The ability_use row keeps the same honest wording family — the
        // unverifiable "(no Focus Points available for Dodge.)" claim is
        // replaced on this face only.
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: actionName,
            description: `TestMonk used ${actionName} to Disengage as a bonus action (Focus Points could not be read, so the Dodge upgrade was not resolved).`,
        });
        const logDescriptions = logService.addEntry.mock.calls.map(call => call[1].description);
        expect(logDescriptions.every(d => !d.includes('NaN'))).toBe(true);
        // No refusal row — the corrupt face is the exhaustion-flavored
        // fallback, byte-identical in row shape to the finite face (exactly
        // one ability_use row, no additional refusal rows).
        const abilityUseRows = logService.addEntry.mock.calls.filter(call => call[1].type === 'ability_use');
        expect(abilityUseRows).toHaveLength(1);

        // Disengage STILL granted — the full grant face asserted as today:
        // te bucket write + expiration clock + disengage event stamp.
        expectNoOaRider(actionName);
        expectDisengageStamp(actionName);
        // ZERO FP writes (the fallback never spends — same as the finite
        // no-FP face) and no Dodge buff.
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(0);
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        const dodgeExpirations = expirations.addExpiration.mock.calls.filter(
            call => call[0].effects.some(e => e.type === 'remove_active_buff'),
        );
        expect(dodgeExpirations).toHaveLength(0);
    });
});

// ── Spend branch: base Patient Defense ─────────────────────────

describe('patientDefenseHandler — base Patient Defense (spend 1 FP)', () => {

    it('full contract: spends 1 FP once, toggles Dodge + expiration, census + rider + UI event, exact popup and log, no dice rolled', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        stubRolls([]);
        // UI refresh bus: the FP spend dispatches focus-points-updated
        // (consumed by useTrackedResource's re-read handler).
        const eventListener = vi.fn();
        window.addEventListener('focus-points-updated', eventListener);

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
        // Census + state rider ride the spend branch too (helpers above).
        expectDisengageStamp('Patient Defense');
        expectNoOaRider('Patient Defense');
        // UI event fires exactly once for the spend.
        expect(eventListener).toHaveBeenCalledTimes(1);
        window.removeEventListener('focus-points-updated', eventListener);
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
        // buff), pinned via the branch contract tests above.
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

    it('full contract: spends exactly 1 FP once (CLA-247 sole writer), rolls 2d6 for temp HP, census + rider, exact popup + log rows', async () => {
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
        // CLA-247: the handler is the sole FP writer and spends EXACTLY once —
        // a double-spend regression fails the length check.
        const focusWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'focusPoints',
        );
        expect(focusWrites).toHaveLength(1);
        expect(focusWrites[0]).toEqual(['TestMonk', 'focusPoints', 1, campaignName]);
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
        // Census + state rider ride the heightened spend face too (helpers above).
        expectDisengageStamp('Heightened Patient Defense');
        expectNoOaRider('Heightened Patient Defense');
    });

    it.each([
        { label: 'keeps the higher existing temp HP when the roll is lower', rolls: [0.55, 0.4], existing: 10, expected: 10 },
        { label: 'replaces the existing temp HP when the roll is higher', rolls: [0.99, 0.99], existing: 10, expected: 12 },
    ])('tempHp max-merge: $label', async ({ rolls, existing, expected }) => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
            'TestMonk:tempHp:test-campaign': existing,
        });
        stubRolls(rolls); // d6: 0.55/0.4 → 4+3 = 7 (< 10); 0.99/0.99 → 6+6 = 12 (> 10)

        await handle(
            makeAction({ name: 'Heightened Patient Defense' }),
            makePlayerStats(10, 2, 6),
            campaignName
        );

        const tempHpWrites = runtimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'tempHp',
        );
        expect(tempHpWrites).toHaveLength(1);
        expect(tempHpWrites[0]).toEqual(['TestMonk', 'tempHp', expected, campaignName]);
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

// ── Resilience ─────────────────────────────────────────────────

describe('patientDefenseHandler — resilience', () => {

    it('does not throw when addEntry rejects — popup still returned and the failure is logged loudly', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:test-campaign': 2,
        });
        logService.addEntry.mockRejectedValueOnce(new Error('log error'));
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(2, 2), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('1 Focus Points remaining');
            // No-fallback law: the swallowed log rejection is surfaced loudly
            // via the handler's catch — never silent.
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[patientDefenseHandler:log-error]',
                expect.any(Error),
            );
        } finally {
            consoleErrorSpy.mockRestore();
        }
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