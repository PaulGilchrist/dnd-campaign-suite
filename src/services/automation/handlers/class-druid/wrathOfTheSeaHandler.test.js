// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:11:46
// Deterministic unit tests for the Wrath of the Sea automation handler: pure control
// flow over fully-mocked runtime/log/combat/dice boundaries. rangeToFeet and
// sweepClassForRounds are REAL — the 5-ft Emanation range and the 15-ft push
// distance resolve through the real ladders off the row's AUTHORED tokens
// ('5_ft' / '15_ft'); the retired silent `?? DEFAULT_*` fabrication tails are
// gone (no-fallback law, B5-13) — corrupt/absent tokens refuse loudly (pinned
// below). The 'combat' sweep class still resolves through the real ladder.
// Pins the exact server-first
// runtime keys (wildShapeUses, wrathOfTheSeaActive, _Wrath_of_the_Sea_usedRound,
// aquaticAffinityEmanationRange — the Aquatic Affinity emanation grant),
// refusal side-effect guards, popup/HTML strings (three-state success wording +
// row-derived save-ability label, fixpass#408), player save-prompt shapes, and the
// CLA-393 latch/push contract. The grant/write side of these keys lives in
// oceanicGiftHandler.test.js; the resistance gate in
// automationPassives.stormbornResistance.test.js — no overlap here by design.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollD20: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/auras/pendingSaveRegistry.js', () => ({
    registerPendingSavePrompt: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    getCombatContext: vi.fn(),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit face can pin call args + the double-burn count WITHOUT replacing the
// real latch — the passthrough keeps the setRuntimeValue latch-stamp effect pin
// (CLA-371 stamp-before-damage ordering) intact. clearAllMocks-safe:
// vi.fn(impl) restores the original implementation.
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

import { handle } from './wrathOfTheSeaHandler.js';
import { rollExpression, rollD20 } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { registerPendingSavePrompt } from '../../../combat/auras/pendingSaveRegistry.js';
import { addEntry } from '../../../ui/logService.js';
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { sendSavePrompt } from '../../../combat/conditions/savePromptService.js';
import storage from '../../../../services/ui/storage.js';
import { getTargetFromAttacker, getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

const playerName = 'Maribelle';
const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'Wisdom', bonus: 2 }],
        proficiency: 2,
        class: {
            class_levels: [{ level: 3, wild_shape: 1 }],
        },
        ...overrides,
    };
}

// Canonical row shape: the disk row authors `range: "5_ft"` AND
// `effectValue: "15_ft"` (2024/classes.json, Circle of the Sea). The fixtures
// author both too — the corrupt/absent-row-range and corrupt/absent-row-
// effectValue faces now refuse loudly (no-fallback law, B5-13) instead of
// silently fabricating 5/15, so every fixture riding containment or the push
// face must author the canonical tokens (no-legacy policy: incomplete fixtures
// migrate with the fix; valid-data behavior is byte-identical — the real
// rangeToFeet ladder resolves '5_ft' → 5 and '15_ft' → 15). The manifest leg
// likewise consumes the row's `duration` ('10_minutes' canonical) — a
// missing/non-minutes token now refuses loudly (pinned below), so the non-ally
// fixture authors it too.
function mockAllyAttack() {
    return {
        name: 'Wrath of the Sea',
        automation: { type: 'wrath_of_the_sea', allyAttack: true, range: '5_ft', effectValue: '15_ft' },
    };
}

function mockNonAllyAttack() {
    return {
        name: 'Wrath of the Sea',
        automation: { type: 'wrath_of_the_sea', range: '5_ft', effectValue: '15_ft', duration: '10_minutes' },
    };
}

function setupBaseMocks() {
    vi.clearAllMocks();
    global.window = { dispatchEvent: vi.fn() };
    getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: playerName, creatures: [] });
    isWithinRange.mockResolvedValue(true);
    addExpiration.mockReturnValue(undefined);
}

// Ally-attack save lane: stored wisMod/dc drive the roll, target is an NPC.
function setupSavePath(wisMod = 1, dc = 12, saveBonus = 0, saveRoll = 5, applyFinalDamage = 6) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === playerName && key === 'wrathOfTheSeaWisMod') return wisMod;
        if (name === playerName && key === 'wrathOfTheSeaDc') return dc;
        return undefined;
    });
    rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });
    loadCombatSummary.mockResolvedValue({
        creatures: [{ name: playerName, targetName: 'Enemy' }, { name: 'Enemy' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Enemy', type: 'npc', saveBonuses: { con: saveBonus } });
    applyDamageToTarget.mockResolvedValue({ finalDamage: applyFinalDamage, newHp: 10 });
    rollD20.mockReturnValue(saveRoll);
}

// Wrath already active, NPC target fails its CON save for 12 damage.
function setupWrathActivePath() {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === playerName && key === 'wrathOfTheSeaActive') return true;
        return undefined;
    });
    rollExpression.mockReturnValue({ total: 12, rolls: [4, 4, 4], modifier: 0 });
    loadCombatSummary.mockResolvedValue({
        creatures: [{ name: playerName, targetName: 'Enemy' }, { name: 'Enemy' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Enemy', type: 'npc', saveBonuses: { con: 0 } });
    applyDamageToTarget.mockResolvedValue({ finalDamage: 12, newHp: 0 });
    rollD20.mockReturnValue(3);
}

function setupPlayerTarget() {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === playerName && key === 'wrathOfTheSeaActive') return true;
        return undefined;
    });
    rollExpression.mockReturnValue({ total: 12, rolls: [4, 4, 4], modifier: 0 });
    loadCombatSummary.mockResolvedValue({
        creatures: [{ name: playerName, targetName: 'AllyPlayer' }, { name: 'AllyPlayer', type: 'player' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'AllyPlayer', type: 'player' });
}

describe('wrathOfTheSeaHandler', () => {
    beforeEach(() => {
        setupBaseMocks();
    });

    describe('ally attack path (isAllyAttack === true)', () => {
        it('reads stored wrathOfTheSeaWisMod/wrathOfTheSeaDc, trusts applyDamage finalDamage over the rolled total, and ends invisibility on damage', async () => {
            // Stored wis 3 → 3d6; rolled total is 6 but applyDamage reports 18 —
            // the handler must surface applyDamage's authoritative number.
            setupSavePath(3, 13, 0, 5, 18);

            const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            expect(rollExpression).toHaveBeenCalledWith('3d6');
            expect(result.type).toBe('popup');
            // saveSuccess-unification ruling (Q14, 2026-12-19, #752 family): the
            // result row carries the canonical saveResult string; the boolean
            // saveSuccess key survives nowhere.
            expect(result.payload.results[0].saveResult).toBe('failure');
            expect(result.payload.results[0]).not.toHaveProperty('saveSuccess');
            expect(result.payload.description).toContain('DC 13');
            expect(result.payload.results[0].damage).toBe(18);
            expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith(playerName, campaignName);
        });

        // NaN-GATE next-wave census (#710 REAL DEFECT, 2026-12-19): a missing or
        // corrupt stored grant used to fold to `|| 1` / `|| 0` (invented WIS mod
        // + DC 0 = AUTOMATIC SAVE SUCCESS). The ally branch is store-only and
        // cannot compute a rules-true fallback → FAIL CLOSED: loud console.error +
        // defect-naming popup, ZERO writes (no damage roll, no latch stamp, no save
        // prompt), NO refusal-log row. The never-stored face is the production-
        // realistic one; one NaN-coercion face + the infinite face cover both
        // branches of the finiteness check ({} / a literal NaN coerce through the
        // same Number()→NaN branch as 'abc'). Finiteness, not typeof.
        it.each([
            ['the grant was never stored', undefined],
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('corrupt ally grant (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaWisMod') return stored;
                if (name === playerName && key === 'wrathOfTheSeaDc') return stored;
                return undefined;
            });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Wrath of the Sea',
                        automationType: 'wrath_of_the_sea',
                        description: "Wrath of the Sea: the stored ally save DC / Wisdom modifier is invalid — the attack could not be made. Nothing spent.",
                        automation: { type: 'wrath_of_the_sea', allyAttack: true, range: '5_ft', effectValue: '15_ft' },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing ally Wrath of the Sea attack — stored wrathOfTheSeaWisMod/wrathOfTheSeaDc not finite:',
                    playerName,
                    { storedWisMod: stored, storedDc: stored },
                );
                expect(rollExpression).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(sendSavePrompt).not.toHaveBeenCalled();
                expect(registerPendingSavePrompt).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // The guard checks finiteness, not typeof: a numeric-string grant (the
        // fleet's finite-coercion face) still attacks with the stored dice.
        it('finite coercion faces are untouched: a numeric-string ally grant still rolls its stored dice', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaWisMod') return '3';
                if (name === playerName && key === 'wrathOfTheSeaDc') return '13';
                return undefined;
            });
            rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });
            loadCombatSummary.mockResolvedValue({
                creatures: [{ name: playerName, targetName: 'Enemy' }, { name: 'Enemy' }],
            });
            getTargetFromAttacker.mockReturnValue({ name: 'Enemy', type: 'npc', saveBonuses: { con: 0 } });
            applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 10 });
            rollD20.mockReturnValue(5);

            const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            // '3' coerces finite → 3d6 (guard checks finiteness, not typeof).
            expect(rollExpression).toHaveBeenCalledWith('3d6');
            expect(result.payload.description).toContain('DC 13');
        });

        it('deals no damage and no push on a successful NPC save, keeps invisibility, and renders Passed/no', async () => {
            setupSavePath(1, 12, 5, 8, 0);

            const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            // saveSuccess-unification ruling (Q14, 2026-12-19): canonical
            // saveResult string — the boolean key survives nowhere.
            expect(result.payload.results[0].saveResult).toBe('success');
            expect(result.payload.results[0]).not.toHaveProperty('saveSuccess');
            expect(result.payload.results[0].damage).toBe(0);
            // The success half of the push conjunction (!saveSuccess && size-ok):
            // a saved target is never pushed (absorbs the old gated-lane twin).
            expect(result.payload.results[0].pushed).toBe(false);
            expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
            expect(result.payload.description).toContain('Passed');
            // fixpass#408 (the #405 idiom): the success wording is the fleet
            // three-state 'no' for the row's dcSuccess 'none' (no half clause) —
            // exact segment pin, canon CON label included.
            expect(result.payload.description).toContain('<b>Save DC: 12</b> (CON)');
            expect(result.payload.description).toContain('(8+5=13 vs DC 12) — no damage: 0<br/>');
        });

        it('saves combatSummary to storage and dispatches a combat-summary-updated event', async () => {
            setupSavePath();

            await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), campaignName);
            // Assert the event TYPE directly: deep equality treats any two
            // CustomEvents as equal (no own enumerable props), so
            // toHaveBeenCalledWith(new CustomEvent(...)) would be vacuous.
            expect(global.window.dispatchEvent).toHaveBeenCalledTimes(1);
            expect(global.window.dispatchEvent.mock.calls[0][0].type).toBe('combat-summary-updated');
        });

        it('skips storage save and dispatch when combatSummary is null', async () => {
            // #710: the ally grant keys must be FINITE for the attack to reach
            // the combatSummary-null path at all (a missing/corrupt grant now
            // refuses at the resolver — pinned above). Seed the finite grant,
            // keep this test's actual subject: the null-summary leg.
            setupSavePath();
            loadCombatSummary.mockResolvedValue(null);

            const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            expect(storage.set).not.toHaveBeenCalled();
            expect(global.window.dispatchEvent).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
        });

        // fixpass#630: applyDamageToTarget is AWAITED and reports the
        // authoritative finalDamage (pinned above); its null-refusal face is the
        // only remaining caller of the `?? rolled-total` fallback.
        it('falls back to the rolled total when applyDamage returns nothing (null-refusal leg)', async () => {
            setupSavePath(1, 12, 0, 5, 0);
            applyDamageToTarget.mockResolvedValue(null);

            const result = await handle(mockAllyAttack(), makePlayerStats(), campaignName);

            expect(result.payload.results[0].damage).toBe(6);
        });
    });

    describe('manifest leg (not active — spend a Wild Shape use)', () => {
        it('refuses with zero spend when no Wild Shape uses remain and never rolls dice', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                if (name === playerName && key === 'wildShapeUses') return 0;
                return undefined;
            });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('No Wild Shape uses remaining');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'wrath_of_the_sea_refused',
                reason: 'no_wild_shape_uses',
                characterName: playerName,
                abilityName: 'Wrath of the Sea',
                description: 'Wrath of the Sea refused: no Wild Shape uses remaining. Nothing spent.',
            }));
        });

        // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): a corrupt
        // wildShapeUses bucket coerces to NaN through Number(), and `NaN <= 0`
        // is FALSE — pre-fix a corrupt bucket sailed the gate and the manifest
        // leg wrote NaN−1 (plus the active flag + emanation clock behind it).
        // The guard refuses with the gate's own popup: loud console.error, ZERO
        // writes, NO refusal-log row (contrast the exhaustion test above, which
        // logs one). Finiteness, not typeof. One NaN-coercion face + the
        // infinite face cover both branches of the finiteness check ({} / a
        // literal NaN coerce through the same Number()→NaN branch as 'abc').
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when wildShapeUses is %s', async (_label, uses) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                if (name === playerName && key === 'wildShapeUses') return uses;
                return undefined;
            });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = mockNonAllyAttack();
                const result = await handle(action, makePlayerStats(), campaignName);
                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Wrath of the Sea',
                        description: 'Wrath of the Sea: No Wild Shape uses remaining.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:',
                    playerName,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(rollExpression).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string wildShapeUses still spends 1', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                if (name === playerName && key === 'wildShapeUses') return '2';
                return undefined;
            });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            // '2' coerces finite → spends down to 1 and activates (guard checks finiteness, not typeof).
            expect(result.payload.description).toContain('activated');
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'wildShapeUses', 1, campaignName);
        });

        // The runtime-present spend face is pinned by the numeric-string test
        // above and the expiration matrix below; this pins the `?? maxWS`
        // class-derivation default leg (a missing bucket derives from
        // class_levels).
        it('derives Wild Shape uses from class_levels when the runtime bucket is missing, spends one, activates, and logs ability_use', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                return undefined;
            });

            const result = await handle(mockNonAllyAttack(), makePlayerStats({ level: 3 }), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('activated');
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'wildShapeUses', 0, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'wrathOfTheSeaActive', true, campaignName);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                abilityName: 'Wrath of the Sea',
            }));
        });

        // Migration (no-fallback law, B5-13): the retired ternary default
        // (`match ? parseInt(...) : DEFAULT_WRATH_MINUTES`) silently fabricated
        // 10 minutes on a missing duration token; the manifest leg now refuses a
        // corrupt/absent token loudly (pinned below), so the canonical face
        // AUTHORS the token ('10_minutes' — the disk row's value) instead of
        // riding the default. The authored-5_minutes case is unchanged.
        it.each([
            { label: 'canonical 10_minutes token', duration: '10_minutes', rounds: 100 },
            { label: 'authored 5_minutes token', duration: '5_minutes', rounds: 50 },
        ])('manifest leg registers the $label expiration clock (rounds $rounds, until combat)', async ({ duration, rounds }) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                if (name === playerName && key === 'wildShapeUses') return 4;
                return undefined;
            });

            const action = {
                name: 'Wrath of the Sea',
                automation: { type: 'wrath_of_the_sea', duration },
            };
            await handle(action, makePlayerStats(), campaignName);

            // Lane G3 owner ruling D7 (2026-11-29): sweep class DERIVED via
            // sweepClassForRounds (100 or 50 rounds ⇒ 'combat';
            // drain matrix: parkedSitesG3DrainMatrix.test.js).
            expect(addExpiration).toHaveBeenCalledWith({ attackerName: playerName, targetName: playerName, effects: [{ type: 'wrath_of_the_sea_end' }], campaignName, rounds, until: 'combat' });
        });

        // No-fallback law (charter Class A — B5-13, the resolveEmanationRangeFt
        // precedent): the retired ternary default SILENTLY FABRICATED 10 minutes
        // on a corrupt/absent row duration token, and the fabricated minutes were
        // CONSUMED — wrathRounds → addExpiration's emanation clock rounds + its
        // derived sweep class. The canonical row authors `duration: "10_minutes"`
        // (2024/classes.json), so this face is corrupt-only (a missing OR
        // non-minutes token). FAIL CLOSED: the clock resolves BEFORE the spend —
        // loud console.error + defect-naming popup, ZERO writes (no Wild Shape
        // spend, no expiration clock, no log row), NO refusal-log row.
        it.each([
            ['a missing duration token', undefined],
            ['a non-minutes token', '1_hour'],
        ])('a corrupt/absent row duration (%s) refuses loudly with zero writes and no refusal row', async (_label, duration) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return false;
                if (name === playerName && key === 'wildShapeUses') return 4;
                return undefined;
            });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = {
                    name: 'Wrath of the Sea',
                    automation: { type: 'wrath_of_the_sea', duration },
                };
                const result = await handle(action, makePlayerStats(), campaignName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Wrath of the Sea',
                        description: 'Wrath of the Sea: the row authors no valid duration — the activation could not be made. Nothing spent.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Wrath of the Sea activation — the row authors no parseable minutes duration (corrupt/absent row; never fabricate):',
                    playerName,
                    duration,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(rollExpression).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('attack trigger leg (wrath already active)', () => {
        it('does not respend Wild Shape, deals failure damage, renders the failure HTML and logs the combined roll row', async () => {
            setupWrathActivePath();

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            // Structured result + the no-respend gate.
            expect(result.type).toBe('popup');
            expect(result.payload.results[0].damage).toBe(12);
            expect(setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'wildShapeUses', expect.any(Number), campaignName);
            // Failure display contract.
            expect(result.payload.description).toContain('Wrath of the Sea used!');
            expect(result.payload.description).toContain('Save DC:');
            expect(result.payload.description).toContain('2d6 = 12 Cold damage');
            expect(result.payload.description).toContain('Enemy');
            expect(result.payload.description).toContain('Failed');
            // Mandated campaign-log row for the save/damage roll.
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'roll',
                rollType: 'save-damage',
                saveType: 'CON',
                damageType: 'cold',
                note: 'combined_save_damage_roll',
            }));
        });

        it('refuses with no damage when no target is selected', async () => {
            setupWrathActivePath();
            getTargetFromAttacker.mockReturnValue(null);

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No current target selected');
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            // W13=A fleet row (fixpass#501): the no-target refusal logs one
            // row alongside the popup — fleet 'no_armed_target' token
            // (the telekineticThrust/hurlThroughHell twin), nothing spent.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'wrath_of_the_sea_refused',
                reason: 'no_armed_target',
                characterName: playerName,
                abilityName: 'Wrath of the Sea',
                description: 'Wrath of the Sea refused: No current target selected — set the Target dropdown on your initiative card first. Nothing spent.',
            }));
        });

        // No-fallback law (charter Class A — gated.md item 2 / #2-lane DC-face
        // family): the caster branch's retired `wisBonus || 1` / `proficiency || 0`
        // tails FABRICATED a WIS mod + a lower DC on a corrupt caster row. The
        // caster branch now validates-first (the ally branch's #710 shape) —
        // loud console.error + null → the caller's defect-naming refusal popup,
        // ZERO writes. Strongest form: loud refusal + no damage roll + no latch
        // stamp + no save prompt + no damage applied (no fabricated DC anywhere).
        it('refuses loudly with zero writes when the caster Wisdom bonus or proficiency is missing (never fabricates a DC)', async () => {
            setupWrathActivePath();

            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(mockNonAllyAttack(), { name: playerName }, campaignName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('could not be made');
                expect(consoleErrorSpy).toHaveBeenCalled();
                expect(rollExpression).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(sendSavePrompt).not.toHaveBeenCalled();
                expect(registerPendingSavePrompt).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // fixpass#408 facet 1 (the #405 label-regression idiom, radianceOfDawn-
        // Handler.test.js): the DC label renders the resolved saveType verbatim
        // (fleet `${saveType}` idiom), never a hardcoded '(CON)' — a non-CON row
        // saveType proves the wiring is data-driven.
        it('renders the results-DC save-ability label from the row saveType, not a hardcoded CON', async () => {
            setupWrathActivePath();

            // Migration (no-fallback law, B5-13): the fixture authors the
            // canonical `range: '5_ft'` + `effectValue: '15_ft'` — containment
            // and the push face now refuse a corrupt/absent row token loudly
            // instead of silently fabricating 5/15.
            const action = {
                name: 'Wrath of the Sea',
                automation: { type: 'wrath_of_the_sea', saveType: 'WIS', range: '5_ft', effectValue: '15_ft' },
            };
            const result = await handle(action, makePlayerStats(), campaignName);

            expect(result.payload.description).toContain('<b>Save DC: 12</b> (WIS)<br/>');
        });

        it('handles addEntry rejection in NPC save/damage logging without crashing', async () => {
            setupWrathActivePath();
            addEntry.mockRejectedValue(new Error('log write failed'));

            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.results[0].damage).toBe(12);
            expect(consoleSpy).toHaveBeenCalledWith('[wrathOfTheSea] Log error:', expect.any(Error));
            consoleSpy.mockRestore();
        });

        it('registers and sends an exact CON save prompt for player targets', async () => {
            setupPlayerTarget();

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(registerPendingSavePrompt).toHaveBeenCalled();
            const promptArgs = registerPendingSavePrompt.mock.calls[0];
            expect(promptArgs[0]).toMatch(/^Wrath_of_the_Sea_AllyPlayer_\d+$/);
            expect(promptArgs[1].targetName).toBe('AllyPlayer');
            expect(promptArgs[1].saveDc).toBe(12);
            expect(promptArgs[1].saveType).toBe('CON');
            expect(promptArgs[1].damageType).toBe('cold');
            expect(promptArgs[1].attackerName).toBe(playerName);
            expect(sendSavePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: 'AllyPlayer',
                saveType: 'CON',
                saveDc: 12,
                sourceName: playerName,
            }));
            expect(result.payload.results).toEqual([]);
            expect(result.payload.description).toContain('rolling saves');
        });
    });

    describe('edge cases', () => {
        it('clamps negative wisdom mod to at least 1d6', async () => {
            setupWrathActivePath();

            // Migration (no-fallback law, gated.md item 2): the caster branch now
            // validates PB (+2..+6 census) — a sheet missing proficiency is a
            // corrupt row (refused loudly), not a `|| 0` fallback case. This
            // test's INTENT is the negative-WIS damage clamp, so it authors a
            // healthy PB; the clamp leg (Math.max(1, wisMod)) is unchanged.
            const negativeWisStats = { name: playerName, abilities: [{ name: 'Wisdom', bonus: -2 }], proficiency: 2 };
            await handle(mockNonAllyAttack(), negativeWisStats, campaignName);

            expect(rollExpression).toHaveBeenCalledWith('1d6');
        });

        it('defaults a missing NPC saveBonuses map to +0', async () => {
            setupWrathActivePath();
            getTargetFromAttacker.mockReturnValue({ name: 'Enemy', type: 'npc' });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.results[0].saveBonus).toBe(0);
        });

        it('returns null when rollExpression returns no result', async () => {
            setupWrathActivePath();
            rollExpression.mockReturnValue(null);

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result).toBeNull();
        });
    });

    describe('CLA-393 gated attack leg + push', () => {
        const LATCH_KEY = '_Wrath_of_the_Sea_usedRound';

        function setupArmedAttack(latchRound = null) {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return true;
                if (name === playerName && key === LATCH_KEY) return latchRound;
                return undefined;
            });
            getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: playerName, creatures: [] });
            isWithinRange.mockResolvedValue(true);
            rollExpression.mockReturnValue({ total: 12, rolls: [6, 4, 2], modifier: 0 });
            rollD20.mockReturnValue(1);
            loadCombatSummary.mockResolvedValue({
                round: 1,
                activeCreatureName: playerName,
                creatures: [{ name: playerName, targetName: 'Thug 1' }, { name: 'Thug 1', type: 'npc', saveBonuses: { con: 2 } }],
            });
            getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', type: 'npc', saveBonuses: { con: 2 } });
            applyDamageToTarget.mockResolvedValue({ finalDamage: 12, newHp: 20 });
        }

        it('refuses a same-round second attack with zero save, damage, push or spend', async () => {
            setupArmedAttack({ round: 1, activeCreature: playerName });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('already been used this round');
            // W13=A fleet row (fixpass#501): refusal() now routes through
            // logFeatureRefusal — machine token + characterName + abilityName +
            // "Nothing spent." copy, exactly one row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'wrath_of_the_sea_refused',
                reason: 'already_used_this_round',
                characterName: playerName,
                abilityName: 'Wrath of the Sea',
                description: 'Wrath of the Sea refused: Once per turn — the Wrath of the Sea attack has already been used this round. Nothing spent.',
            }));
            expect(rollD20).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'wildShapeUses', expect.any(Number), campaignName);
            // Zero-burn guard: the same-round latch refusal never re-stamps.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
        // precedent, dispatch 2026-12-16): a corrupt stored LATCH_KEY has no
        // finite .round, and `undefined === currentRound` is FALSE — the
        // once-per-turn gate would FAIL OPEN (same-round re-use — a DECISION
        // leak, not a NaN write). The guard FAILS CLOSED: loud console.error,
        // defect-naming popup in the refusal() popup shape, ZERO writes, NO
        // wrath_of_the_sea_refused row (a corrupt store is NOT an already-used
        // row — same law as this file's wildShapeUses guard). Every corrupt
        // face ('abc', {}, NaN, Infinity) rides the same
        // `storedLatch.round → undefined` path, so one representative pins the
        // guard; the null face (provably-finite 0 default) is pinned by the
        // stamp and next-round tests below. The finite spent-face stays
        // record-shaped (W11(a) single-shape law).
        it('a corrupt round latch refuses loudly with zero writes and no refusal row', async () => {
            setupArmedAttack('abc');
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('stored round latch is invalid');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Wrath of the Sea attack — stored round latch is not a finite number:',
                    playerName, LATCH_KEY,
                );
                expect(rollD20).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(registerTargetEffect).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                // Zero-burn guard: the corrupt-latch fail-closed guard never stamps.
                expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('refuses when it is not the holder\'s turn, spending nothing', async () => {
            setupArmedAttack();
            getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: 'AasimarTest', creatures: [] });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('AasimarTest');
            // W13=A fleet row (fixpass#501): token 'not_your_turn' through the
            // logFeatureRefusal idiom — exactly one row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'wrath_of_the_sea_refused',
                reason: 'not_your_turn',
                characterName: playerName,
                abilityName: 'Wrath of the Sea',
                description: "Wrath of the Sea refused: It is AasimarTest's turn — Wrath of the Sea is a Bonus Action on your own turn. Nothing spent.",
            }));
            expect(rollD20).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalledWith(playerName, LATCH_KEY, expect.anything(), campaignName);
            // Zero-burn guard: the turn-gate refusal never stamps the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('refuses a target outside the 5-foot Emanation and does not stamp the latch', async () => {
            setupArmedAttack();
            isWithinRange.mockResolvedValue(false);

            // Migration (no-fallback law, B5-13): the 5 in the containment gate
            // now comes from the row's authored canonical `range: '5_ft'`
            // (mockNonAllyAttack) resolved through the REAL rangeToFeet ladder —
            // never from the retired `?? DEFAULT_EMANATION_RANGE_FT` fabrication
            // tail. The out-of-range verdict itself is unchanged.
            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('outside the 5-foot Emanation');
            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Thug 1', 5);
            // W13=A fleet row (fixpass#501): fleet 'out_of_range' token (the
            // psionicStrike/boonOfFate twin) through logFeatureRefusal.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'wrath_of_the_sea_refused',
                reason: 'out_of_range',
                characterName: playerName,
                abilityName: 'Wrath of the Sea',
                description: 'Wrath of the Sea refused: Thug 1 is outside the 5-foot Emanation. Nothing spent.',
            }));
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalledWith(playerName, LATCH_KEY, expect.anything(), campaignName);
            // Zero-burn guard: the containment refusal never stamps the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        // No-fallback law (charter Class A — B5-13): the retired
        // `?? DEFAULT_EMANATION_RANGE_FT` tail SILENTLY FABRICATED a 5-foot
        // Emanation on a corrupt/absent row range, and the fabricated 5 was
        // CONSUMED — resolveEmanationRangeFt → resolveEmanationContainment →
        // isWithinRange decides the committed containment verdict. The canonical
        // row authors `range: "5_ft"` (2024/classes.json), so this face is
        // corrupt-only — double corruption: no Aquatic-Affinity grant AND no
        // parseable row range. FAIL CLOSED: loud console.error naming the face +
        // the existing defect-naming containment refusal popup, ZERO writes, NO
        // refusal-log row (a corrupt row is NOT an out_of_range row). Mirror of
        // the file's validate-first idiom (the corrupt granted-bucket pin in the
        // Aquatic Affinity describe below).
        it.each([
            ['a missing range', undefined],
            ['a non-numeric range string', 'abc'],
        ])('a corrupt/absent row emanation range (%s) refuses loudly with zero writes and no refusal row', async (_label, range) => {
            setupArmedAttack();
            const action = {
                name: 'Wrath of the Sea',
                automation: { type: 'wrath_of_the_sea', range },
            };
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), campaignName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('could not be made');
                expect(result.payload.description).toContain('Nothing spent.');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Emanation containment — the row authors no parseable range:',
                    playerName,
                    range,
                );
                expect(isWithinRange).not.toHaveBeenCalled();
                expect(rollD20).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(sendSavePrompt).not.toHaveBeenCalled();
                expect(registerPendingSavePrompt).not.toHaveBeenCalled();
                // Zero-burn guard: the corrupt-row refusal never stamps the latch.
                expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // No-fallback law (charter Class A — B5-13, the resolveEmanationRangeFt
        // precedent): the retired `?? DEFAULT_PUSH_DISTANCE_FT` tail SILENTLY
        // FABRICATED a 15-foot push on a corrupt/absent row effectValue, and the
        // fabricated 15 was CONSUMED — resolveNpcSaveAndDamage →
        // registerTargetEffect's push value/movedDistanceFt + the log row's
        // pushedDistanceFt. The canonical row authors `effectValue: "15_ft"`
        // (2024/classes.json), so this face is corrupt-only. FAIL CLOSED: loud
        // console.error naming the face + the defect-naming refusal popup BEFORE
        // the latch stamp or any save/damage write, ZERO writes, NO refusal-log
        // row (a corrupt row is NOT a feature-refusal row). Mirror of the
        // corrupt-row-range pin above.
        it.each([
            ['a missing push distance', undefined],
            ['a non-numeric push distance string', 'abc'],
        ])('a corrupt/absent row push distance (%s) refuses loudly with zero writes and no refusal row', async (_label, effectValue) => {
            setupArmedAttack();
            const action = {
                name: 'Wrath of the Sea',
                automation: { type: 'wrath_of_the_sea', range: '5_ft', effectValue },
            };
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), campaignName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('could not be made');
                expect(result.payload.description).toContain('Nothing spent.');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Wrath of the Sea attack — the row authors no parseable push distance (corrupt/absent effectValue; never fabricate):',
                    playerName,
                    effectValue,
                );
                expect(registerTargetEffect).not.toHaveBeenCalled();
                expect(rollD20).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(sendSavePrompt).not.toHaveBeenCalled();
                expect(registerPendingSavePrompt).not.toHaveBeenCalled();
                // Zero-burn guard: the corrupt-row refusal never stamps the latch.
                expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('stamps the round latch at the trigger BEFORE damage is applied', async () => {
            setupArmedAttack();

            const playerStats = makePlayerStats();
            await handle(mockNonAllyAttack(), playerStats, campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, LATCH_KEY, { round: 1, activeCreature: playerName }, campaignName);
            // CLA-371: the awaited stamp must land before any save/damage write
            // so a second same-round click reads the stamped round.
            expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(applyDamageToTarget.mock.invocationCallOrder[0]);
            // Family-doctrine latch pins (Class C #478 shape): the commit face
            // burns the latch exactly once with the canonical
            // (featureName, latch key, holder, campaign) args.
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Wrath of the Sea', LATCH_KEY, playerStats, campaignName);
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('fires again on the next round once the latch round differs', async () => {
            setupArmedAttack({ round: 1, activeCreature: playerName });
            getCombatContext.mockResolvedValue({ round: 2, activeCreatureName: playerName, creatures: [] });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.results[0].damage).toBe(12);
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, LATCH_KEY, { round: 2, activeCreature: playerName }, campaignName);
        });

        it('registers a push target effect on a failed NPC save and logs the push', async () => {
            setupArmedAttack();

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Thug 1', 'push', 'Wrath of the Sea', {
                value: 15,
                movedDistanceFt: 15,
                duration: 'instant',
            });
            expect(result.payload.results[0].pushed).toBe(true);
            expect(result.payload.description).toContain('pushed up to 15 feet');
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                rollType: 'save-damage',
                pushedDistanceFt: 15,
            }));
        });

        it('does not push a Huge creature', async () => {
            setupArmedAttack();
            getTargetFromAttacker.mockReturnValue({ name: 'Hill Giant 1', type: 'npc', saveBonuses: { con: 5 }, size: 'Huge' });

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(result.payload.results[0].pushed).toBe(false);
        });

        it('applies damage with the hp log NOT suppressed (hp_change pairing)', async () => {
            setupArmedAttack();

            await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Thug 1', 12, ['cold'], expect.objectContaining({ campaignName, ignoreResistance: false, attackerName: playerName, suppressHpLog: false }));
        });
    });

    // Aquatic Affinity consumption lane (PHB 2024, Circle of the Sea level 6):
    // the CharSheet-written `aquaticAffinityEmanationRange` grant (10) is the
    // FIRST authority for the emanation containment radius and REPLACES the
    // row's authored 5_ft base; the key's presence IS the level gate (written
    // only while the level-gated aquatic_affinity passive is present). The
    // leak-read twins in saveAttackHandler/warpingImplosion were killed
    // 2026-12-28 — this handler is the grant's ONLY consumer.
    describe('Aquatic Affinity emanation range (2024 level-6 grant)', () => {
        const AQUATIC_KEY = 'aquaticAffinityEmanationRange';
        const LATCH_KEY = '_Wrath_of_the_Sea_usedRound';

        // Mirrors setupArmedAttack (the gated-attack leg above) but seeds the
        // CharSheet-written grant bucket.
        function setupArmedAttackWithAquaticGrant(stored) {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === playerName && key === 'wrathOfTheSeaActive') return true;
                if (name === playerName && key === LATCH_KEY) return null;
                if (name === playerName && key === AQUATIC_KEY) return stored;
                return undefined;
            });
            getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: playerName, creatures: [] });
            isWithinRange.mockResolvedValue(true);
            rollExpression.mockReturnValue({ total: 12, rolls: [6, 4, 2], modifier: 0 });
            rollD20.mockReturnValue(1);
            loadCombatSummary.mockResolvedValue({
                round: 1,
                activeCreatureName: playerName,
                creatures: [{ name: playerName, targetName: 'Thug 1' }, { name: 'Thug 1', type: 'npc', saveBonuses: { con: 2 } }],
            });
            getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', type: 'npc', saveBonuses: { con: 2 } });
            applyDamageToTarget.mockResolvedValue({ finalDamage: 12, newHp: 20 });
        }

        it('a level-6+ druid with the granted 10-ft key resolves the Emanation to 10 feet — the increase applies (book-true)', async () => {
            setupArmedAttackWithAquaticGrant(10);

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Thug 1', 10);
            expect(result.type).toBe('popup');
            expect(result.payload.results[0].damage).toBe(12);
        });

        it('the granted range gates the out_of_range copy: a target outside the 10-foot Emanation is refused at 10', async () => {
            setupArmedAttackWithAquaticGrant(10);
            isWithinRange.mockResolvedValue(false);

            const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Thug 1', 10);
            expect(result.payload.description).toContain('outside the 10-foot Emanation');
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'wrath_of_the_sea_refused',
                reason: 'out_of_range',
                description: 'Wrath of the Sea refused: Thug 1 is outside the 10-foot Emanation. Nothing spent.',
            }));
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('finite coercion face: a numeric-string grant still resolves to 10 feet', async () => {
            setupArmedAttackWithAquaticGrant('10');

            await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Thug 1', 10);
        });

        // Corrupt granted bucket fails CLOSED (the file's NaN-GATE idiom): a
        // silent fall-through to the 5-ft default would gate the emanation at
        // the wrong radius off a corrupt store — loud console.error + honest
        // refusal popup, ZERO writes, NO refusal-log row.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
            ['zero', 0],
            ['a negative number', -5],
        ])('a corrupt granted bucket (%s) refuses loudly with zero writes and no refusal row', async (_label, stored) => {
            setupArmedAttackWithAquaticGrant(stored);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(mockNonAllyAttack(), makePlayerStats(), campaignName);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('the granted Aquatic Affinity emanation range is invalid');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[wrathOfTheSeaHandler] Refusing Emanation containment — stored aquaticAffinityEmanationRange is not a positive finite number:',
                    playerName,
                    { stored },
                );
                expect(isWithinRange).not.toHaveBeenCalled();
                expect(rollD20).not.toHaveBeenCalled();
                expect(applyDamageToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(sendSavePrompt).not.toHaveBeenCalled();
                expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('no grant (level 3-5 druid): the row\'s authored 5_ft base resolves — the key is absent', async () => {
            setupArmedAttackWithAquaticGrant(undefined);
            const action = {
                name: 'Wrath of the Sea',
                automation: { type: 'wrath_of_the_sea', range: '5_ft', effectValue: '15_ft' },
            };

            await handle(action, makePlayerStats(), campaignName);

            expect(isWithinRange).toHaveBeenCalledWith(playerName, 'Thug 1', 5);
        });
    });
});
