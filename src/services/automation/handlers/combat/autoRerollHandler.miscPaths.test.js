// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// autoRerollHandler — misc-paths lane: handleAbilityCheck / handleSaveRoll popup
// composition, consumeResourceCost gating (refusals + max fallbacks),
// findAllyMissedAttack internals, bardic not-fresh refusal.
//
// Seam map for the autoRerollHandler.test.js quint:
//   autoRerollHandler.test.js             — router dispatch, Guarded Mind, resource costs,
//                                           bardic/psionic die lanes (incl. the corrupt
//                                           die faces 0/null and corrupt bardicInspirationUses
//                                           / psionicEnergy buckets), ally-range routing
//   autoRerollHandler.attackRoll.test.js  — handleAttackRoll popup description full-string
//                                           composition + rerollAttackLeg delegation
//                                           (exactly-once miss→hit damage)
//   autoRerollHandler.damagePaths.test.js — applyMissTurnedHitDamage payload content
//   autoRerollHandler.miscPaths.test.js (this file) — handleAbilityCheck / handleSaveRoll
//                                           composition, consumeResourceCost internals
//                                           (channelDivinityCharges / focusPoints corrupt
//                                           buckets), #18 regression pins (consumeFocusPoints
//                                           sparse-ladder .find discovery, missing-row loud
//                                           refusal, authored focus_points: 0 honored),
//                                           findAllyMissedAttack guard ordering,
//                                           bardic not-fresh refusal
//   autoRerollHandler.soul-blades.test.js — Homing Strikes (CLA-320) gates and economy
//
// Production traffic (verified against public/data JSON):
//   - saving_throw reroll lane: Indomitable / Fanatical Focus / Disciplined Survivor
//     (2024/classes.json) → handleSavingThrowReroll → consumeResourceCost → handleSaveRoll.
//   - numeric lane: Guided Strike (bonus 10 + channel_divinity + range) → consume first,
//     findAllyMissedAttack for the ally leg.
//   - bardic lane: Peerless Skill → resolveBardicInspirationDie / handleBardicInspiration refusal.
//   - rollType 'skill' check events come from the live skill-popup producers.
//
// Honest gaps (do NOT re-add tests for these — they are unreachable via handle()):
//   - handleAbilityCheck/handleSaveRoll own "No recent ... found" early returns: every
//     router caller guards freshness/isSave BEFORE calling, so those branches are dead.
//     (W13=A BATCH 2, owner ruling 2026-12-19: handleAttackRoll + handleAbilityCheck
//     gained fleet <feature-slug>_refused refusal rows at those guards — still dead
//     legs, so still no testable surface via handle(); the rows are safety-net shape,
//     not live table events. handleSaveRoll's guard was NOT in the ruling and stays
//     popup-only.)
//   - handleGuardedMind branch here is legacy: the authored Guarded Mind row
//     (2024/feats.json) carries no target:'saving_throw' and runs via SavePromptModal
//     (findGuardedMindAction). Guarded Mind tests live in the main lane only.
//
// Deterministic by construction: fixed authored numbers, mocked dice; the one Math.random
// consumption (bardic die) is value-independent of every assertion below.
// Turn-based only: no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './autoRerollHandler.js';

// Re-import after mocking
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn((r) => {
        const m = String(r).match(/^(\d+)_?ft$/i);
        return m ? parseInt(m[1], 10) : null;
    }),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';

function makeAction(overrides = {}) {
    return {
        name: 'Test Auto Reroll',
        description: 'Reroll ability.',
        automation: {
            type: 'auto_reroll',
            bonus: 2,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        class: { class_levels: [{ level: 1, channel_divinity: 2 }] },
        level: 1,
        resources: {},
        ...overrides,
    };
}

// Seed the runtime mock: lastAttack plus any '<name>.<key>' pairs.
function mockRuntime({ lastAttack = null, ...rest } = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return lastAttack;
        return rest[`${name}.${key}`] ?? null;
    });
}

describe('autoRerollHandler - handleSaveRoll composition + reroll-lane guards (Indomitable-shaped live row)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    // Indomitable / Fanatical Focus rows: target saving_throw, no resourceCost →
    // handleSavingThrowReroll hardcodes bonus 0 into handleSaveRoll.
    const freeRerollAction = () => makeAction({
        automation: { type: 'auto_reroll', target: 'saving_throw', trigger: 'failed_saving_throw' },
    });

    it.each([
        { label: 'a named save', lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Wisdom' }, line: 'WISDOM: d20(3) + 2 = 5 → Modified: d20(3) + 2 = <b>5</b>' },
        { label: 'a null saveType (generic "Save" label fallback)', lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 8, bonus: 2, saveType: null }, line: 'Save: d20(8) + 2 = 10 → Modified: d20(8) + 2 = <b>10</b>' },
    ])('pins the full handleSaveRoll popup for $label — free reroll, no runtime writes', async ({ lastAttack, line }) => {
        mockRuntime({ lastAttack });

        const result = await handle(freeRerollAction(), makePlayerStats(), CAMPAIGN, 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Test Auto Reroll');
        expect(result.payload.description).toBe(
            '<b>Test Auto Reroll</b><br/>' +
            'Bonus: +0<br/>' +
            line
        );
        // No resource cost on this row: the lane must touch nothing.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    it.each([
        { label: 'a non-save lastAttack', lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false } },
        { label: 'a save belonging to another creature', lastAttack: { rollType: 'save', targetName: 'OtherPlayer', d20: 3, bonus: 2, saveType: 'Wisdom' } },
    ])('reroll lane refuses $label — not-found popup, no writes, no log', async ({ lastAttack }) => {
        // No effect/oncePer on this row, so this dispatches through
        // handleSavingThrowReroll — not handleGuardedMind (main lane owns that
        // guard; this pins the identical-message guard on the reroll function).
        mockRuntime({ lastAttack });

        const result = await handle(freeRerollAction(), makePlayerStats(), CAMPAIGN, 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'No recent saving throw found for TestHero. This feature can only be used shortly after a saving throw.'
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('autoRerollHandler - consumeResourceCost internals (Disciplined Survivor / Guided Strike rows)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    it('refuses focus_points at zero with the exact popup, no writes, and one refusal row (W13=A)', async () => {
        // Disciplined Survivor row: target saving_throw + resourceCost focus_points.
        mockRuntime({
            lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' },
            'TestHero.focusPoints': 0,
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats({ class: { class_levels: [{ level: 1, focus_points: 5 }] } });
        const result = await handle(action, stats, CAMPAIGN, 'map');

        // consume* refusals title the popup with the player name, not the action name.
        expect(result.payload.name).toBe('TestHero');
        expect(result.payload.description).toBe('No Focus Points remaining.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'test_auto_reroll_refused',
            reason: 'no_focus_points',
            characterName: 'TestHero',
            description: 'Test Auto Reroll refused: no Focus Points remaining. Nothing spent.',
        }));
    });

    it('derives maxFocusPoints from getClassFeatures when class_levels omits focus_points and nothing is stored', async () => {
        // Runtime empty: maxFocus falls back to getClassFeatures(stats).maxFocusPoints (3),
        // so the consumption write must be 3 - 1 = 2. Without the fallback current is 0
        // and the lane refuses — this pins the fallback, not just its invocation.
        vi.mocked(getClassFeatures).mockReturnValue({ maxFocusPoints: 3 });
        mockRuntime({ lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' } });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats({ class: { class_levels: [{ level: 1 }] } });
        const result = await handle(action, stats, CAMPAIGN, 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('INTELLIGENCE: d20(3) + 2 = 5');
        expect(getClassFeatures).toHaveBeenCalledWith(stats);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'focusPoints', 2, CAMPAIGN);
    });

    // ── #18 regression pins (adjudication 2026-12-27 #18 — consumeFocusPoints'
    // index-based class_levels[(level||1)-1] read replaced by the fleet .find
    // idiom + the `|| 1` fabrication removed + `??` honoring an authored 0).
    // #18 shipped with ZERO discriminating pins; these three close that gap. ──
    it('discovers the level-matching row on a SPARSE class_levels ladder — .find, not the index read', async () => {
        // Sparse ladder: the level-5 row sits at array index 1, NOT index 4 —
        // the retired class_levels[(level||1)-1] read would MISS it (index 4 is
        // out of bounds) and fall through to getClassFeatures. The .find idiom
        // discovers it BY LEVEL: maxFocus 4 → the spend writes 4 - 1 = 3. The
        // getClassFeatures mock returns a DISTINCT value (99) so the assertion
        // discriminates discovery (3, the authored row) from the fallback (98).
        vi.mocked(getClassFeatures).mockReturnValue({ maxFocusPoints: 99 });
        mockRuntime({ lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' } });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats({
            level: 5,
            class: { class_levels: [{ level: 1, focus_points: 1 }, { level: 5, focus_points: 4 }] },
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, stats, CAMPAIGN, 'map');

            expect(result.payload.description).toContain('INTELLIGENCE: d20(3) + 2 = 5');
            // The row was DISCOVERED by level — the authored face short-circuits
            // the getClassFeatures rung entirely, and no missing-row error fires.
            expect(getClassFeatures).not.toHaveBeenCalled();
            expect(consoleErrorSpy).not.toHaveBeenCalled();
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'focusPoints', 3, CAMPAIGN);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it.each([
        ['a level with no matching row', { level: 5, class: { class_levels: [{ level: 1, focus_points: 5 }] } }],
        ['a falsy level — the retired `|| 1` fabricated the level-1 row read', { level: undefined, class: { class_levels: [{ level: 1, focus_points: 5 }] } }],
    ])('refuses LOUDLY on a missing level-matching row (%s) — no || 1 fabrication, zero writes', async (_label, statsOverrides) => {
        // No class_levels row matches the character level → the loud missing-row
        // error fires, maxFocus stays 0 (getClassFeatures returns nothing usable),
        // and the zero-pool gate refuses with the W13=A row. The second face is
        // the `|| 1` discriminator: the retired index read FABRICATED level 1
        // (class_levels[(undefined||1)-1] = the level-1 row, focus_points 5) and
        // SPENT; the .find idiom refuses instead.
        vi.mocked(getClassFeatures).mockReturnValue(undefined);
        mockRuntime({ lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' } });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats(statsOverrides);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, stats, CAMPAIGN, 'map');

            // consume* refusals title the popup with the player name, not the action name.
            expect(result.payload.name).toBe('TestHero');
            expect(result.payload.description).toBe('No Focus Points remaining.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[autoRerollHandler] Refusing Focus Points max — no class_levels row matches the character level:',
                'TestHero', statsOverrides.level,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                reason: 'no_focus_points',
            }));
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('honors an AUTHORED focus_points: 0 (?? not ||) — refuses with zero writes, never falls through to getClassFeatures', async () => {
        // The `||` falsy quirk is FIXED: authored 0 is no longer absent → max 0 →
        // refusal (a `||` chain would treat the 0 as absent, consult
        // getClassFeatures, and its maxFocusPoints 3 would SPEND — so the
        // refusal + console.error-silent assertions are the ?? discriminator).
        // Mirrors the channel_divinity authored-0 pin below. The focus key is
        // left unseeded (null) so the max derives from the class.
        vi.mocked(getClassFeatures).mockReturnValue({ maxFocusPoints: 3 });
        mockRuntime({
            lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' },
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats({ class: { class_levels: [{ level: 1, focus_points: 0 }] } });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, stats, CAMPAIGN, 'map');

            // consume* refusals title the popup with the player name, not the action name.
            expect(result.payload.name).toBe('TestHero');
            expect(result.payload.description).toBe('No Focus Points remaining.');
            // Authored 0 was HONORED (max 0), not read as absent — the
            // absent-authorship console.error must never fire.
            expect(consoleErrorSpy).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                reason: 'no_focus_points',
            }));
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('consults channel_divinity before the reroll seam and refuses at zero (Guided Strike shape)', async () => {
        // Guided Strike row: numeric bonus + channel_divinity (+range in prod).
        // The miss is own and fresh — the resource gate must refuse anyway,
        // proving consumeResourceCost is consulted before any reroll work.
        mockRuntime({
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false },
            'TestHero.channelDivinityCharges': 0,
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', bonus: 10, resourceCost: 'channel_divinity', trigger: 'missed_attack_roll' },
        });
        const result = await handle(action, makePlayerStats(), CAMPAIGN, 'map');

        expect(result.payload.name).toBe('TestHero');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=A: one table-visible refusal row, nothing else logged.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'test_auto_reroll_refused',
            reason: 'no_channel_divinity_charges',
            characterName: 'TestHero',
            description: 'Test Auto Reroll refused: no Channel Divinity charges remaining. Nothing spent.',
        }));
        expect(rollExpression).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
    });

    it('respects an AUTHORED channel_divinity: 0 (?? not ||) — refuses with zero writes, never falls through to the terminal 2', async () => {
        // The `||` falsy quirk is FIXED: authored 0 is no longer absent → max 0 →
        // refusal (a `||` chain would treat the 0 as absent, log the "authors no
        // channel_divinity charges" console.error, and take the same max-0
        // refusal — so the console.error-silent assertion is the ?? discriminator).
        // The charge key is left unseeded (null) so the max derives from the class.
        mockRuntime({
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false },
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', bonus: 10, resourceCost: 'channel_divinity', trigger: 'missed_attack_roll' },
        });
        const stats = makePlayerStats({ class: { class_levels: [{ level: 1, channel_divinity: 0 }] } });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, stats, CAMPAIGN, 'map');

            expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
            // Authored 0 was HONORED (max 0), not read as absent — the
            // absent-authorship console.error must never fire.
            expect(consoleErrorSpy).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                reason: 'no_channel_divinity_charges',
            }));
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── Corrupt resource buckets (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and the spend wrote NaN into the runtime store. Both
    // consume* guards validate-first: loud console.error, DEFECT-NAMING popup
    // (Q14 corrupt-face extension, owner ruling 2026-12-19 — the #708/PP143
    // copy shape; the corrupt face must never show the exhaustion copy),
    // ZERO writes, no refusal-log row (a corrupt store is NOT a W13=A exhaustion
    // row — the zero-charge legs' refusal rows do NOT ride here). Finite faces
    // untouched.
    // Two faces cover the guard's two distinct failure modes: 'abc' pins the
    // Number() NaN-coercion face; Infinity pins the FINITENESS choice (a
    // Number.isNaN-based guard would miss it). Object/NaN buckets coerce to
    // the identical NaN path as 'abc' — no separate faces.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('names the defect — never exhaustion — with zero writes when the stored channelDivinityCharges bucket is %s', async (_label, corrupt) => {
        // Guided Strike shape (numeric bonus + channel_divinity): own fresh miss —
        // the resource gate must refuse before any reroll work (the zero-charge
        // pin above proves the same ordering).
        mockRuntime({
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false },
            'TestHero.channelDivinityCharges': corrupt,
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', bonus: 10, resourceCost: 'channel_divinity', trigger: 'missed_attack_roll' },
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, makePlayerStats(), CAMPAIGN, 'map');

            // consume* refusals title the popup with the player name, not the action name.
            expect(result.payload.name).toBe('TestHero');
            // Q14: the corrupt face names the DEFECT (#708/PP143 copy shape) —
            // the exhaustion copy below the zero-charge leg is NOT it.
            expect(result.payload.description).toBe('Channel Divinity could not be used — its stored channelDivinityCharges counter is invalid. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[autoRerollHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
                'TestHero', corrupt,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('names the defect — never exhaustion — with zero writes when the stored focusPoints bucket is %s', async (_label, corrupt) => {
        // Disciplined Survivor shape (target saving_throw + resourceCost focus_points).
        mockRuntime({
            lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' },
            'TestHero.focusPoints': corrupt,
        });

        const action = makeAction({
            automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' },
        });
        const stats = makePlayerStats({ class: { class_levels: [{ level: 1, focus_points: 5 }] } });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, stats, CAMPAIGN, 'map');

            expect(result.payload.name).toBe('TestHero');
            // Q14: the corrupt face names the DEFECT (#708/PP143 copy shape) —
            // the exhaustion copy below the zero-pool leg is NOT it.
            expect(result.payload.description).toBe('Focus Points could not be used — its stored focusPoints counter is invalid. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[autoRerollHandler] Refusing Focus Points spend — stored focusPoints is not a finite number:',
                'TestHero', corrupt,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('finite coercion faces are untouched: numeric-string buckets still decrement by exactly one, silently', async () => {
        // The guards check FINITENESS, not typeof — '2' coerces finite and must
        // ride the historical path exactly (no over-refusal). Both consume* legs.
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            mockRuntime({
                lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false },
                'TestHero.channelDivinityCharges': '2',
            });
            await handle(
                makeAction({ automation: { type: 'auto_reroll', bonus: 10, resourceCost: 'channel_divinity', trigger: 'missed_attack_roll' } }),
                makePlayerStats(), CAMPAIGN, 'map',
            );
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'channelDivinityCharges', 1, CAMPAIGN);

            mockRuntime({
                lastAttack: { rollType: 'save', targetName: 'TestHero', d20: 3, bonus: 2, saveType: 'Intelligence' },
                'TestHero.focusPoints': '2',
            });
            await handle(
                makeAction({ automation: { type: 'auto_reroll', target: 'saving_throw', resourceCost: 'focus_points', trigger: 'failed_saving_throw' } }),
                makePlayerStats({ class: { class_levels: [{ level: 1, focus_points: 5 }] } }),
                CAMPAIGN, 'map',
            );
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'focusPoints', 1, CAMPAIGN);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });
});

describe('autoRerollHandler - handleAbilityCheck composition (numeric-bonus lane)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    it.each([
        { rollType: 'check', lastAttack: { rollType: 'check', attackerName: 'TestHero', d20: 12, bonus: 3, checkName: 'Stealth' }, line: 'Stealth: d20(12) + 3 = 15 → Modified: d20(14) + 3 = <b>17</b>' },
        // Live skill-popup producers emit rollType:'skill' events (see CharSheet handlers).
        { rollType: 'skill', lastAttack: { rollType: 'skill', attackerName: 'TestHero', d20: 4, bonus: 5, checkName: "Thieves' Tools" }, line: "Thieves' Tools: d20(4) + 5 = 9 → Modified: d20(6) + 5 = <b>11</b>" },
    ])('pins the full $rollType check popup and the own-failed-check ability_use log', async ({ lastAttack, line }) => {
        mockRuntime({ lastAttack });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            '<b>Test Auto Reroll</b><br/>' +
            'Bonus: +2<br/>' +
            line
        );
        // Own failed-check log string is owned by this lane (attackRoll lane owns
        // the own-attack string; main pins only a substring).
        expect(addEntry).toHaveBeenCalledWith(
            CAMPAIGN,
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: 'Test Auto Reroll',
                description: 'TestHero used Test Auto Reroll: +2 to own failed ability check.',
            })
        );
    });
});

describe('autoRerollHandler - findAllyMissedAttack guard ordering (ranged row)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    const rangedAction = () => makeAction({ automation: { type: 'auto_reroll', bonus: 5, range: '30_ft' } });
    const fallbackPopupText = 'No recent failed attack roll or ability check found for you or any ally within range.';

    it.each([
        { label: 'a null lastAttack', lastAttack: null },
        { label: 'an ally attack that HIT', lastAttack: { rollType: 'attack', attackerName: 'Ally', d20: 18, bonus: 5, targetAc: 15, hit: true } },
    ])('short-circuits on $label before any range check — fallback popup, no log', async ({ lastAttack }) => {
        mockRuntime({ lastAttack });

        const result = await handle(rangedAction(), makePlayerStats(), CAMPAIGN, 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(fallbackPopupText);
        expect(isWithinRange).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('delegates to isWithinRange with exact args and falls back when out of range', async () => {
        vi.mocked(isWithinRange).mockResolvedValueOnce(false);
        mockRuntime({ lastAttack: { rollType: 'attack', attackerName: 'Ally', d20: 3, bonus: 5, targetAc: 15, hit: false } });

        const result = await handle(rangedAction(), makePlayerStats(), CAMPAIGN, 'map');

        expect(result.payload.description).toBe(fallbackPopupText);
        expect(isWithinRange).toHaveBeenCalledWith('TestHero', 'Ally', 30);
        expect(addEntry).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });
});

describe('autoRerollHandler - bardic not-fresh refusal (Peerless Skill row)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    it('refuses bardic inspiration when the last roll is not the player\'s failed roll — no expends, no log', async () => {
        mockRuntime({ lastAttack: { rollType: 'attack', attackerName: 'Ally', d20: 5, bonus: 5, targetAc: 15, hit: false } });

        const stats = makePlayerStats({ class: { class_levels: [{ level: 1, bardic_die: 6 }] } });
        const action = makeAction({
            automation: { type: 'auto_reroll', bonus: undefined, bonusExpression: 'bardic_inspiration_die', trigger: 'failed_ability_check_or_attack_roll' },
        });
        const result = await handle(action, stats, CAMPAIGN, 'map');

        expect(result.payload.description).toBe(
            'No recent failed ability check or attack roll found. Test Auto Reroll can only be used shortly after a failure.'
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});