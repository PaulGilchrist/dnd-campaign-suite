// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// RULESET-SPLIT lanes (S265 — the 2014 book clause vs the 2024 pool). The
// handler gates on (playerStats.rules || '5e') === '2024' (the B2-9 idiom):
//   2014 leg — PHB Archfey Misty Escape: "Once you use this feature, you
//     can't use it again until you finish a short or long rest" (three mirrors:
//     sage5e/dnd5e.wikidot/tgla). The row declares uses:1 +
//     recharge:'short_or_long_rest' (classes.json — the Illusory Self row
//     shape); the handler validates the row face at ENTRY (corrupt/absent →
//     loud refusal, zero writes, BEFORE the combat read), gates the spent
//     mistyEscapeUses latch (exhaustion refusal + W13=G12c refusal row), and
//     SPENDS at activation (the modal's free-cast/chooser-skip lanes never
//     decrement — the handler owns the write; the modal gets a null key, its
//     existing no-count-text path). The latch is null-re-armed at BOTH rest
//     seams (SHORT_REST_RESOURCES + LONG_REST_RESOURCES registration) — the
//     null-store pin below IS the rest-refill contract.
//   2024 leg — the Steps-of-the-Fey pool, byte-identical to the pre-S265
//     behavior: reads _Steps_of_the_Fey_freeCastCount (the write/decrement
//     lives in the taunt-modal confirm lane), no zero gate (exhaustion is the
//     modal's hasUses presentation), row uses face IGNORED (the pool is the
//     2024 book's economy — the effects ride "among your Steps of the Fey
//     options"). mistyWanderer owns the separate _Misty_Wanderer_freeCastCount
//     pool (mistyWandererHandler.test.js).
// S282 — the production-lane integration cluster (builder + handler
// alignment): the builder's misty_escape info row now passes uses/recharge
// through VERBATIM (face #1 — pre-S282 it dropped the pair and every 2014
// activation was refused in production) and the stripped save faces ride
// absent (face #2); the handler's 2014 leg no longer calls buildSaveDc or
// carries the 2024-framed title (face #4) and logs the book-true activation
// line (face #3 — the shared line's Dreadful Step claim was book-WRONG on
// the 2014 leg post-S273).
// Deterministic: handle() is pure over mocked findLastAttack/getRuntimeValue/
// setRuntimeValue/evaluateAutoExpression/getCombatContext/buildSaveDc/addEntry/
// logFeatureRefusal; every test pins a distinct branch.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './mistyEscapeHandler.js';
// S282 face #1 — the REAL production builder: the reaction lane hands the
// handler the builder's info row (collector → core-handlers misty_escape →
// CharReactions), so the production-lane pin below drives its output.
import { coreHandlers } from '../../../combat/automation/automationInfoBuilder/core-handlers.js';

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../common/refusalLog.js', () => ({
    logFeatureRefusal: vi.fn(),
}));

const { findLastAttack } = await import('../../common/damageRollback.js');
const { addEntry } = await import('../../../ui/logService.js');
const { buildSaveDc } = await import('../../common/savePrompt.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationExpressions.js');
const { logFeatureRefusal } = await import('../../common/refusalLog.js');

const campaignName = 'test-campaign';
const playerName = 'WarlockGirl';

// No rules field = '5e' (rulesFactory.js:27 app-wide canonical) → the 2014
// book-clause leg. The 2024 pool-leg tests pass rules: '2024' explicitly.
function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        ...overrides,
    };
}

// The 2014 disk row shape (classes.json): uses:1 + recharge rides the row.
// The 2024 leg ignores the uses face (pinned in its own group).
function makeAction(overrides = {}) {
    return {
        name: 'Misty Escape',
        automation: {
            type: 'misty_escape',
            uses: 1,
            recharge: 'short_or_long_rest',
            saveDc: 15,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makeRecentAttack(overrides = {}) {
    return {
        attackEvent: { round: 3 },
        attackerName: 'Goblin',
        targetName: playerName,
        totalDamage: 10,
        ...overrides,
    };
}

// Neutral happy-path baseline. Count mocks are set so runtime count and usesMax
// are distinguishable (runtime 2 vs usesMax 5) unless a test overrides them.
// runtimeCount: undefined (the key PRESENT in overrides) = an ABSENT stored
// bucket — the first-use / post-rest re-arm face.
function setupModalMocks(overrides = {}) {
    findLastAttack.mockResolvedValue(makeRecentAttack(overrides.attack));
    buildSaveDc.mockReturnValue(15);
    evaluateAutoExpression.mockReturnValue(overrides.usesMax !== undefined ? overrides.usesMax : 5);
    getRuntimeValue.mockReturnValue('runtimeCount' in overrides ? overrides.runtimeCount : 2);
    getCombatContext.mockResolvedValue(overrides.combatContext !== undefined ? overrides.combatContext : {
        creatures: [
            { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 10 },
            { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
            { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 20 },
        ],
    });
}

beforeEach(() => {
    vi.resetAllMocks();
});

describe('mistyEscapeHandler', () => {
    describe('guard: no recent damage taken', () => {
        // One case per guard clause, each isolating its clause (other two fields
        // stay valid) so the popup can't pass on a leftover clause alone. The
        // row is well-formed (uses:1 — the 2014 disk shape) so the trigger
        // guard is the ONLY refusing face; the entry uses-validation passes.
        const refusals = [
            { attack: { attackEvent: null }, description: 'no attackEvent' },
            { attack: { targetName: 'OtherPlayer' }, description: 'damage taken by a different target' },
            { attack: { totalDamage: 0 }, description: 'zero totalDamage' },
        ];

        for (const { attack, description } of refusals) {
            it(`returns popup and performs no side effects when ${description}`, async () => {
                findLastAttack.mockResolvedValue(makeRecentAttack(attack));
                const action = makeAction();

                const result = await handle(action, makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Misty Escape');
                expect(result.payload.description).toContain('No recent damage taken');
                expect(result.payload.automation).toBe(action.automation);
                expect(findLastAttack).toHaveBeenCalledWith(campaignName);
                expect(buildSaveDc).not.toHaveBeenCalled();
                expect(getCombatContext).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            });
        }
    });

    // ── 2014 leg — the book clause: cap 1, recharges on a short OR long rest ──
    describe('2014 leg: row uses face validated at ENTRY', () => {
        // No-fallback law (charter Class A): the 2014 book GRANTS the limit
        // (the rest clause), so an absent/corrupt uses face is a data defect —
        // fail-closed refusal, never an unlimited grant against a book-capped
        // feature. Placement canon: the validation precedes the combat read.
        it.each([
            ['an absent', {}],
            ['a zero', { uses: 0 }],
            ['a negative', { uses: -1 }],
            ['a string', { uses: 'one' }],
            ['NaN', { uses: NaN }],
            ['an object', { uses: {} }],
            ['null', { uses: null }],
        ])('refuses a row with %s uses face — loud refusal, zero writes, before the combat read', async (_label, automation) => {
            setupModalMocks();
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = { name: 'Misty Escape', automation: { type: 'misty_escape', saveDc: 15, ...automation } };
                const result = await handle(action, makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Misty Escape');
                expect(result.payload.description).toBe("Misty Escape refused: the automation row's use count could not be resolved. Nothing spent.");
                expect(result.payload.automation).toBe(action.automation);
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    featureName: 'Misty Escape',
                    characterName: playerName,
                    reason: 'uses_invalid',
                }));
                // ENTRY placement: the combat read never runs.
                expect(findLastAttack).not.toHaveBeenCalled();
                expect(getCombatContext).not.toHaveBeenCalled();
                expect(buildSaveDc).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('2014 leg: uses gate + spend (the book clause)', () => {
        it('spends the latch at activation and hands the modal a null count key (the handler owns the 2014 spend)', async () => {
            setupModalMocks({ runtimeCount: undefined });
            const playerStats = makePlayerStats();

            const result = await handle(makeAction(), playerStats, campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('stepsOfTheFeyTaunt');
            expect(result.payload.mode).toBe('mistyEscape');
            // The spend: uses 1 - 1 = 0 remaining after this activation.
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', 0, campaignName);
            // The modal gets the null key (its existing no-count-text path) +
            // the PRE-spend count so hasUses keeps every option selectable.
            expect(result.payload.freeCastCountKey).toBe(null);
            expect(result.payload.newCount).toBe(1);
            // The 2014 leg never evaluates the 2024 pool expression.
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(getRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', campaignName);
            expect(result.payload.campaignName).toBe(campaignName);
            expect(result.payload.targets.map(t => t.name)).toEqual(['Goblin', 'Orc']);
            // S282 face #4: the stripped 2014 row authorizes NO save face —
            // buildSaveDc is never called (its no-saveDc sentinel would be a
            // false alarm) and the payload carries honest absence; the
            // 2024-framed title rides the 2024 leg only.
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(result.payload.saveDc).toBe(null);
            expect(result.payload.title).toBeUndefined();
        });

        it('refuses a spent latch with the book cadence copy — refusal row logged, zero writes, no modal', async () => {
            setupModalMocks({ runtimeCount: 0 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Misty Escape');
            expect(result.payload.description).toBe('Misty Escape has no uses remaining. Recharges on a Short or Long Rest.');
            // W13=G12c fleet refusal row (the illusorySelfHandler twin).
            expect(logFeatureRefusal).toHaveBeenCalledWith(campaignName, {
                featureName: 'Misty Escape',
                characterName: playerName,
                reason: 'no_uses_remaining',
                why: 'no uses remaining (recharges on a Short or Long Rest).',
            });
            // Zero writes, no modal, no combat read.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(buildSaveDc).not.toHaveBeenCalled();
        });

        it('treats a null stored latch (the rest-seam re-arm) as the full pool — the SR-or-LR refill contract', async () => {
            // The SHORT_REST_RESOURCES + LONG_REST_RESOURCES registration nulls
            // the bucket at both seams; the handler's `?? maxUses` default leg
            // reads that null as re-armed. This pin IS the rest-refill contract
            // on the handler side (the seam-side fan-out is proven generically
            // by restRules-shortRest.test.js / restRules-longRest.test.js).
            setupModalMocks({ runtimeCount: null });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', 0, campaignName);
        });

        it('counts down from a stored value below the row max (stored wins over the row face)', async () => {
            setupModalMocks({ runtimeCount: 2 });

            const result = await handle(
                makeAction({ automation: { type: 'misty_escape', uses: 3, recharge: 'short_or_long_rest', saveDc: 15 } }),
                makePlayerStats(),
                campaignName,
                null
            );

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', 1, campaignName);
            expect(result.payload.newCount).toBe(2);
        });
    });

    // ── Corrupt stored latch (2014 leg) — validate-first, NaN-GATE TIER-2 (c)
    // defense-in-depth, the SAME two-operand presence form the 2024 leg
    // carries (FENCE W): the default leg (the entry-proven row face) is
    // finite, so only a PRESENT non-finite stored bucket is refused. A corrupt
    // store is NOT an exhaustion face: no refusal row.
    describe('2014 leg: corrupt stored latch', () => {
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses a corrupt stored count (%s) with a defect-naming popup — no modal, no log row, zero side effects', async (_label, stored) => {
            setupModalMocks({ runtimeCount: stored });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();
                const result = await handle(action, makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Misty Escape');
                expect(result.payload.description).toBe(
                    'Misty Escape could not be used — its stored mistyEscapeUses counter is invalid. Nothing was spent.'
                );
                expect(result.payload.automation).toBe(action.automation);
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[mistyEscapeHandler] Refusing Misty Escape — stored mistyEscapeUses is not a finite number:',
                    playerName, stored,
                );
                // Developer guard — a corrupt store is NOT an exhaustion face.
                expect(logFeatureRefusal).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(getCombatContext).not.toHaveBeenCalled();
                expect(buildSaveDc).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    // ── S282 face #1 — the PRODUCTION-lane pin: the reaction lane hands the
    // handler the BUILDER's info row, not the raw disk row (collector →
    // core-handlers.js misty_escape builder → CharReactions
    // appendDynamicReactions wraps it as the executable .automation →
    // executeHandler → handle()). Pre-S282 the builder dropped uses/recharge →
    // resolveRowUses saw an uses-less row → every 2014 activation was REFUSED
    // in production (live since #1308/S265). The groups above pin the RAW-row
    // contract; this pin drives the REAL builder output end-to-end. ──
    describe('S282 production lane: the builder info row drives the 2014 activation', () => {
        it('builder passes uses/recharge through — activation proceeds: latch spend, book-true modal face, book-true log, zero refusal', async () => {
            // The 2014 disk row (classes.json Archfey Misty Escape — the
            // S265/S273 shape): uses:1 + recharge, stripped save/damage faces.
            const rawFeature = {
                name: 'Misty Escape',
                automation: {
                    type: 'misty_escape',
                    spell: 'Misty Step',
                    uses: 1,
                    recharge: 'short_or_long_rest',
                    condition: 'invisible',
                    casting_time: '1 reaction',
                },
            };
            const info = coreHandlers.misty_escape(rawFeature, makePlayerStats());
            // The builder row carries the book-granted limit through.
            expect(info.uses).toBe(1);
            expect(info.recharge).toBe('short_or_long_rest');

            setupModalMocks({ runtimeCount: undefined });
            const playerStats = makePlayerStats();

            // CharReactions appendDynamicReactions shape: the info row rides
            // as the executable .automation.
            const result = await handle(
                { name: 'Misty Escape', automation: { ...info } },
                playerStats,
                campaignName,
                null
            );

            // The activation PROCEEDS (pre-S282: loud uses_invalid refusal).
            expect(logFeatureRefusal).not.toHaveBeenCalled();
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('stepsOfTheFeyTaunt');
            expect(result.payload.mode).toBe('mistyEscape');
            // The S265 latch spend proceeds (uses 1 → 0).
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', 0, campaignName);
            // The book-true 2014 modal face (S273/S282 face #4): featureName
            // header, no 2024-framed title, honest-absence saveDc.
            expect(result.payload.featureName).toBe('Misty Escape');
            expect(result.payload.title).toBeUndefined();
            expect(result.payload.saveDc).toBe(null);
            expect(buildSaveDc).not.toHaveBeenCalled();
            // The book-true activation log (S282 face #3 — no Dreadful Step).
            const entry = addEntry.mock.calls[0][1];
            expect(entry.description).toContain('teleport up to 60 feet');
            expect(entry.description).not.toContain('Dreadful Step');
        });
    });

    // ── 2024 leg — the Steps-of-the-Fey pool, byte-identical to the pre-S265
    // behavior (the 2024 book: the Misty Escape effects ride "among your Steps
    // of the Fey options"; the pool IS the book's economy). ──
    describe('2024 leg: Steps-of-the-Fey pool preserved', () => {
        it('returns mistyEscape taunt modal with full payload, filtering the player from targets', async () => {
            setupModalMocks();
            const action = makeAction();
            const playerStats = makePlayerStats({ rules: '2024' });

            const result = await handle(action, playerStats, campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('stepsOfTheFeyTaunt');
            expect(result.payload.mode).toBe('mistyEscape');
            expect(result.payload.title).toBe('Misty Step');
            expect(result.payload.featureName).toBe('Misty Escape');
            expect(result.payload.saveDc).toBe(15);
            expect(result.payload.freeCastCountKey).toBe('_Steps_of_the_Fey_freeCastCount');
            expect(result.payload.newCount).toBe(2); // runtime count wins over usesMax (5)
            expect(result.payload.campaignName).toBe(campaignName);
            expect(result.payload.action).toBe(action);
            expect(result.payload.playerStats).toBe(playerStats);
            expect(result.payload.targets.map(t => t.name)).toEqual(['Goblin', 'Orc']);
            expect(findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(getRuntimeValue).toHaveBeenCalledWith(playerName, '_Steps_of_the_Fey_freeCastCount', campaignName);
            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, playerStats);
            // The 2024 leg never spends from the handler — the modal's confirm
            // lane decrements the pool (pre-S265 behavior, preserved).
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('hands the modal the buildSaveDc return value, not the row saveDc face (S282 face #4)', async () => {
            setupModalMocks({ runtimeCount: undefined });
            buildSaveDc.mockReturnValue(17); // differs from automation.saveDc (15)
            const action = makeAction();
            const playerStats = makePlayerStats({ rules: '2024' });

            const result = await handle(action, playerStats, campaignName, null);

            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, playerStats);
            expect(result.payload.saveDc).toBe(17);
        });

        it('ignores the row uses face — the entry validation is the 2014 leg only', async () => {
            // The 2024 disk row carries NO uses key (the pool is the economy);
            // the 2024 leg must not refuse on its absence.
            setupModalMocks({ runtimeCount: undefined });
            const action = { name: 'Misty Escape', automation: { type: 'misty_escape', saveDc: 15 } };

            const result = await handle(action, makePlayerStats({ rules: '2024' }), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.payload.freeCastCountKey).toBe('_Steps_of_the_Fey_freeCastCount');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('returns modal with empty targets when combat context is null', async () => {
            setupModalMocks({ combatContext: null, runtimeCount: undefined });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.payload.targets).toEqual([]);
        });

        // NOTE (S282 face #4): this row runs the 2014 leg (rules absent) —
        // the buildSaveDc return-value pin moved to the 2024-leg group above;
        // the 2014 leg now pins honest absence (buildSaveDc never called).
        it('uses action.name for featureName; the 2014 leg carries no save face — null saveDc, buildSaveDc never called', async () => {
            setupModalMocks({ runtimeCount: undefined });
            buildSaveDc.mockReturnValue(17); // differs from automation.saveDc (15)

            const result = await handle(
                makeAction({ name: 'Shadow Blink' }),
                makePlayerStats(),
                campaignName,
                null
            );

            expect(result.payload.featureName).toBe('Shadow Blink');
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(result.payload.saveDc).toBe(null);
            // The latch key is feature-stable (hardcoded convention) — a
            // renamed display face does not move the bucket.
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'mistyEscapeUses', 0, campaignName);
        });

        it('evaluates custom uses_expression and falls back to usesMax when runtime count is unset', async () => {
            setupModalMocks({ runtimeCount: undefined });
            evaluateAutoExpression.mockReturnValue(3);
            const playerStats = makePlayerStats({ rules: '2024' });

            const result = await handle(
                makeAction({ automation: { type: 'misty_escape', uses_expression: '2d4' } }),
                playerStats,
                campaignName,
                null
            );

            expect(evaluateAutoExpression).toHaveBeenCalledWith('2d4', playerStats);
            expect(result.payload.newCount).toBe(3);
        });

        it('defaults count to 1 when expression evaluates falsy, using the default expression when uses_expression is unset', async () => {
            setupModalMocks({ runtimeCount: undefined });
            evaluateAutoExpression.mockReturnValue(0);
            const playerStats = makePlayerStats({ rules: '2024' });

            const result = await handle(makeAction(), playerStats, campaignName, null);

            expect(evaluateAutoExpression).toHaveBeenCalledWith('CHA modifier_min_1', playerStats);
            expect(result.payload.newCount).toBe(1);
        });

        it('respects a runtime count of 0 instead of substituting usesMax', async () => {
            // ?? not ||: the 2024 leg defers exhaustion to the taunt modal,
            // which owns the 0-uses presentation (the 2014 leg gates with a
            // popup instead — pinned in its own group).
            setupModalMocks({ runtimeCount: 0 });
            const playerStats = makePlayerStats({ rules: '2024' });

            const result = await handle(makeAction(), playerStats, campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.payload.newCount).toBe(0);
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        // Corrupt pool bucket — the pre-S265 FENCE W guard, preserved verbatim
        // (mistyWandererHandler readFreeCastCount shape — the SAME
        // _Steps_of_the_Fey_freeCastCount bucket family, evaluator-backed
        // default → TWO-operand presence form).
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses a corrupt stored pool count (%s) with a defect-naming popup — no modal, no log row, zero side effects', async (_label, stored) => {
            setupModalMocks({ runtimeCount: stored });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();
                const result = await handle(action, makePlayerStats({ rules: '2024' }), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Misty Escape');
                expect(result.payload.description).toBe(
                    'Misty Escape could not be used — its stored _Steps_of_the_Fey_freeCastCount counter is invalid. Nothing was spent.'
                );
                expect(result.payload.automation).toBe(action.automation);
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[mistyEscapeHandler] Refusing Misty Escape — stored _Steps_of_the_Fey_freeCastCount is not a finite number:',
                    playerName, stored,
                );
                // Zero side effects: the modal never opens (no combat context,
                // no save DC) and the ability_use log row never fires.
                expect(getCombatContext).not.toHaveBeenCalled();
                expect(buildSaveDc).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('logging', () => {
        // S282 face #3 — the activation log is ruleset-split: the pre-fix
        // shared line claimed the 2024 step choices on BOTH legs; post-S273
        // the 2014 feature has NO Disappearing/Dreadful Step and is not a
        // "Misty Step cast", so the 2014 leg's claim was book-WRONG.
        it('2014 leg: logs the book-true activation line — invisibility + 60-ft teleport, no step-choice claim', async () => {
            setupModalMocks({ runtimeCount: undefined });

            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Misty Escape',
            }));
            const entry = addEntry.mock.calls[0][1];
            expect(entry.description).toContain(playerName);
            expect(entry.description).toContain('teleport up to 60 feet');
            expect(entry.description).not.toContain('Dreadful Step');
            expect(entry.description).not.toContain('Misty Step');
        });

        it('2024 leg: keeps the step-choice activation line — Dreadful Step (2d10 Psychic) claim', async () => {
            setupModalMocks({ runtimeCount: undefined });

            await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

            const entry = addEntry.mock.calls[0][1];
            expect(entry.description).toContain(playerName);
            expect(entry.description).toContain('Misty Step');
            expect(entry.description).toContain('Dreadful Step');
            expect(entry.description).toContain('2d10 Psychic');
        });

        it('still returns the modal when logging fails', async () => {
            setupModalMocks({ runtimeCount: undefined });
            addEntry.mockRejectedValueOnce(new Error('log failed'));

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
        });
    });
});