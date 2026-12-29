// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:18:39
// CLA-384: the confirm leg was unreachable dead code — locked contract is now
// resource spend (uses OR 5 SP restore) + teleport te marker + refusal logs.
// Modal payload and log descriptions are pinned full-shape; Date.now is frozen so
// refusal/ability_use timestamps are deterministic. Damage/save formula legs are
// owned by the modal + applyDamage lanes, not this handler. Fixtures mirror the
// verbatim 2024 disk row (restoreCost: 5, no resourceKey); 2026-12-13 trim dropped
// rows that re-covered branches already pinned (NaN uses — unrepresentable in the
// JSON store; duplicate custom-restoreCost refusals; duplicate non-area shape).
// 2026-12-25 trim: dropped the shape-casing tolerance row (incidental, not
// behavior — sphere/single_target rows pin both isAreaShape branches), and the
// three mock-call wiring assertions in the picker-open contract pin (the payload
// results plus the matrix maxSP rows and the apply uses-leg key rows already pin
// that wiring — they were implementation-detail noise). The two corrupt-counter
// faces (stored corrupt / uses-max corrupt with stored absent) BOTH stay: they
// are distinct operand sources through the shared readImplosionUses guard, each
// pinned by an owner ruling (fixpass#842 / SESSION 29 wave-77 digest #25).
// 2026-12-29 (Class A B5-13 conversion — mirrors the saveAttackHandler range
// lane landed the same session): the `rangeToFeet falsy → emanation_30ft ? 30 :
// 10` fabrication and the aquaticAffinityEmanationRange override read are DEAD
// in the handler. The row's AUTHORED range is the first authority, the shape
// token second, and a corrupt/absent row loud-refuses (console.error + honest
// popup, zero writes, no refusal row — the NaN-GATE corrupt-row idiom).
// rangeValidation.js is intentionally NOT mocked anymore (the
// saveAttackHandler.range.test.js pattern): the authored bytes arriving as feet
// ('30_ft' → 30, '60 feet' → 60, 'self' → loud refusal) IS the contract. The
// 2026-12-25 trim's "fallback-10 branch" note is retired with the branches it
// described.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle, applyWarpingImplosion } from './warpingImplosionHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as metamagic from '../../../../hooks/combat/useMetamagic.js';
import { addEntry } from '../../../ui/logService.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as mapsService from '../../../maps/mapsService.js';
import * as classFeatures from '../../../../services/character/classFeatures.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as teDefs from '../../../combat/conditions/targetEffectDefinitions.js';

vi.mock('../../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../hooks/combat/useMetamagic.js', () => ({
    getCurrentSorceryPoints: vi.fn(),
    spendSorceryPoints: vi.fn(),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

// NOTE: rangeValidation.js is intentionally NOT mocked (the
// saveAttackHandler.range.test.js pattern) — the real parser is pure and the
// authored-bytes-arrive-as-feet contract IS the pin: '30_ft' → 30,
// '60 feet' → 60, 'self' → null (loud refusal, never a fabricated 30/10).

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
    getEffectDefinition: vi.fn(),
}));

const campaignName = 'TestCampaign';
const playerName = 'TestHero';
const FROZEN_NOW = 1_700_000_000_000;

// Caster teleport marker (instant, 120 ft) registered on every successful commit.
const TELEPORT_MARKER_ARGS = [
    campaignName,
    playerName,
    'warping_implosion_teleport',
    'Warping Implosion',
    { duration: 'instant', value: 120 },
];

// The top-level spread goes BEFORE the merged automation key: `makeAction({
// automation: { restoreCost: 3 } })` must PATCH the verbatim disk-row fixture,
// not clobber it with the raw override (the pre-2026-12-29 order silently
// dropped range/shape/uses from every overridden row — masked while the
// handler fabricated a range; the B5-13 fix reads the row honestly).
const makeAction = (overrides = {}) => ({
    name: 'Warping Implosion',
    ...overrides,
    automation: {
        action: 'action',
        casting_time: '1 action',
        damage: '3d10',
        damageType: 'Force',
        saveType: 'STR',
        saveDc: 'ability',
        saveAbility: 'CHA',
        shape: 'emanation_30ft',
        range: '30_ft',
        uses: 1,
        recharge: 'long_rest',
        resourceCost: 'sorcery_points',
        restoreCost: 5,
        hasOptions: true,
        optionDetails: {},
        ...overrides.automation,
    },
});

const makePlayerStats = () => ({
    name: playerName,
    level: 18,
    proficiencyBonus: 6,
    abilities: [{ name: 'Charisma', bonus: 4 }],
});

const expectNothingSpent = () => {
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(metamagic.spendSorceryPoints.mock.calls).toEqual([]);
};

describe('warpingImplosionHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
        runtimeState.getRuntimeValue.mockReturnValue(null);
        metamagic.getCurrentSorceryPoints.mockReturnValue(10);
        metamagic.spendSorceryPoints.mockReturnValue(undefined);
        addEntry.mockResolvedValue(undefined);
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
        savePrompt.buildSaveDc.mockReturnValue(13);
        mapsService.loadMapData.mockResolvedValue(null);
        classFeatures.getClassFeatures.mockReturnValue({ maxSorceryPoints: 20 });
        getCombatContext.mockResolvedValue(null);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('handle', () => {
        it('opens the chooser with the exact payload and spends nothing at picker-open', async () => {
            // The aquatic-key branch is gone with the leak-read: the handler
            // never consults aquaticAffinityEmanationRange anymore.
            runtimeState.getRuntimeValue.mockReturnValue(1);
            const action = makeAction();
            const playerStats = makePlayerStats();

            const result = await handle(action, playerStats, campaignName, null);

            expect(result).toEqual({
                type: 'modal',
                modalName: 'warpingImplosion',
                payload: {
                    action,
                    playerStats,
                    campaignName,
                    mapData: null,
                    attackerPos: null,
                    saveDc: 13,
                    saveType: 'STR',
                    shape: 'emanation_30ft',
                    // rangeFeet 30 = the row's AUTHORED '30_ft' via the real
                    // rangeToFeet (first authority — Class A B5-13).
                    rangeFeet: 30,
                    damageExpression: '3d10',
                    damageType: 'Force',
                    teleportRange: 120,
                    canRestore: true,
                    restoreCost: 5,
                    hasRemaining: true,
                },
            });
            expectNothingSpent();
        });

        it.each([
            {
                label: 'uses exhausted but restore affordable -> modal',
                uses: 0, sp: 10, type: 'modal', hasRemaining: false, canRestore: true,
            },
            {
                label: 'null runtime uses defaults to max -> modal',
                uses: null, sp: 10, type: 'modal', hasRemaining: true, canRestore: true,
            },
            {
                label: 'custom restoreCost affordable flips canRestore',
                uses: 0, sp: 4, restoreCost: 3, type: 'modal', hasRemaining: false, canRestore: true,
            },
            {
                label: 'missing class features derives maxSP 0 (no crash)',
                uses: 1, sp: 10, features: null, maxSP: 0, type: 'modal', hasRemaining: true, canRestore: true,
            },
            {
                label: 'uses exhausted and restore unaffordable -> refusal popup',
                uses: 0, sp: 2, type: 'popup',
            },
        ])('$label', async ({ uses, sp, restoreCost, features, maxSP, type, hasRemaining, canRestore }) => {
            runtimeState.getRuntimeValue.mockReturnValue(uses);
            metamagic.getCurrentSorceryPoints.mockReturnValue(sp);
            if (features !== undefined) {
                classFeatures.getClassFeatures.mockReturnValue(features);
            }
            const action = restoreCost ? makeAction({ automation: { restoreCost } }) : makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe(type);
            expect(metamagic.getCurrentSorceryPoints).toHaveBeenCalledWith(playerName, maxSP ?? 20);
            if (type === 'modal') {
                expect(result.payload.hasRemaining).toBe(hasRemaining);
                expect(result.payload.canRestore).toBe(canRestore);
                expect(result.payload.restoreCost).toBe(restoreCost ?? 5);
            } else {
                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Warping Implosion',
                        description: 'Warping Implosion: No remaining uses and cannot restore with Sorcery Points. Finish a Long Rest to regain.',
                        automation: action.automation,
                    },
                    logEntries: [{
                        type: 'automation',
                        automationType: 'warping_implosion_refused',
                        characterName: playerName,
                        name: 'Warping Implosion',
                        description: 'Warping Implosion refused — no remaining uses and not enough Sorcery Points to restore. Nothing spent.',
                        timestamp: FROZEN_NOW,
                    }],
                });
            }
            expectNothingSpent();
        });

        // Class A B5-13 (mirrors saveAttackHandler.range.test.js): the ROW is
        // the sole author of the picker gate — real rangeToFeet, the retired
        // `emanation_30ft ? 30 : 10` tail and the aquaticAffinity override are
        // both dead.
        it.each([
            { label: 'the disk row authored 30_ft flows through (the shape token is never consulted)', shape: 'emanation_30ft', range: '30_ft', expected: 30 },
            { label: 'authored 15_ft beats the emanation_30ft shape token — a resurrected ?30 branch would say 30', shape: 'emanation_30ft', range: '15_ft', expected: 15 },
            { label: 'authored "60 feet" unit word parses (Grease-shaped face)', shape: 'sphere', range: '60 feet', expected: 60 },
        ])('range resolution: $label', async ({ shape, range, expected }) => {
            const result = await handle(makeAction({ automation: { shape, range } }), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.payload.rangeFeet).toBe(expected);
        });

        describe('corrupt/absent range: loud refusal, zero writes (never a silent 30/10)', () => {
            let errSpy;
            beforeEach(() => {
                errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            });
            afterEach(() => {
                errSpy.mockRestore();
            });

            it('no usable range (emanation_30ft shape, no authored range — the retired ?30 branch face): honest refusal popup + loud console.error, zero writes, no refusal row', async () => {
                const action = makeAction({ automation: { range: undefined } });

                const result = await handle(action, makePlayerStats(), campaignName, null);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Warping Implosion',
                        description: 'Warping Implosion refused: its automation block carries no usable range. Nothing spent.',
                        automation: action.automation,
                    },
                });
                // Full-shape pin: NO logEntries key — a corrupt row is NOT an
                // in-game exhaustion face (the NaN-GATE corrupt-row idiom).
                expect(result.logEntries).toBeUndefined();
                expect(errSpy).toHaveBeenCalledWith(
                    expect.stringContaining('[warpingImplosionHandler] Refusing emanation range'),
                    expect.anything(),
                    expect.anything(),
                );
                expectNothingSpent();
            });

            it('unparseable authored range ("self") refuses loudly — the authored leg validates, never fabricates', async () => {
                const result = await handle(makeAction({ automation: { range: 'self' } }), makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('no usable range');
                expect(errSpy).toHaveBeenCalledWith(
                    expect.stringContaining('unparseable or non-positive'),
                    'self',
                );
                expectNothingSpent();
            });

            it('a seeded aquaticAffinityEmanationRange CANNOT override the range — the leak-read is killed (the 2024 key belongs to the Wrath-of-the-Sea Emanation lane, never this gate)', async () => {
                // PHB 2024 scopes Aquatic Affinity to the Wrath-of-the-Sea
                // Emanation ONLY. The retired third authority read this runtime
                // key (CharSheet.jsx writes it for that feature's own
                // consumption lane) and let an unrelated feature's aura override
                // Warping Implosion's range. The read is deleted: seeded, the key
                // is inert here — a row that authors no usable range still
                // refuses loudly, never gating at the aura's 25 ft, and the gate
                // never even consults the key.
                runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
                    key === 'aquaticAffinityEmanationRange' ? '25' : 1
                );

                const result = await handle(makeAction({ automation: { shape: 'emanation_10_ft', range: undefined } }), makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('no usable range');
                expect(errSpy).toHaveBeenCalledWith(
                    expect.stringContaining('[warpingImplosionHandler] Refusing emanation range'),
                    expect.anything(),
                    expect.anything(),
                );
                expectNothingSpent();
                expect(runtimeState.getRuntimeValue.mock.calls.some(([, key]) => key === 'aquaticAffinityEmanationRange')).toBe(false);
            });
        });

        it.each([
            {
                label: 'map loads: mapData and attackerPos flow into payload',
                load: () => Promise.resolve({ tiles: [] }),
                expectMapData: { tiles: [] },
                expectPos: { gridX: 0, gridY: 0 },
            },
            {
                label: 'map load rejects: mapData null, still confirmable',
                load: () => Promise.reject(new Error('map not found')),
                expectMapData: null,
                expectPos: { gridX: 0, gridY: 0 },
            },
        ])('map lane: $label', async ({ load, expectMapData, expectPos }) => {
            getCombatContext.mockResolvedValue({ attacker: {} });
            mapsService.loadMapData.mockImplementation(load);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'battlemap');

            expect(mapsService.loadMapData).toHaveBeenCalledWith(campaignName, 'battlemap');
            expect(result.payload.mapData).toEqual(expectMapData);
            expect(result.payload.attackerPos).toEqual(expectPos);
        });

        it('corrupt stored uses refuses the picker-open with an honest popup, zero writes, and no refusal row (NaN-GATE FENCE S lane 8)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            runtimeState.getRuntimeValue.mockImplementation((name, key) =>
                key === 'warpingImplosionUses' ? 'abc' : null
            );

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Warping Implosion',
                    description: 'Warping Implosion could not be used — its stored warpingImplosionUses counter is invalid. Nothing was spent.',
                    automation: makeAction().automation,
                },
            });
            // Full-shape pin: NO logEntries key — a corrupt store is NOT an
            // exhaustion face (the zero-uses face carries one).
            expect(consoleError).toHaveBeenCalledTimes(1);
            expectNothingSpent();
            expect(addEntry.mock.calls).toEqual([]);
        });

        // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
        // the lane-8 pin above corrupts the STORED bucket. Here the stored
        // bucket is ABSENT — the corrupt automation-data max leg ('abc'
        // survives the `?? 1`) flows into currentUses RAW → Number('abc') =
        // NaN → `NaN <= 0` FALSE → the zero gate would PASS → the spend would
        // write NaN−1. The single-operand guard (shared readImplosionUses
        // helper, lanes 8+9) validates the resolved counter REGARDLESS of
        // stored presence.
        it('corrupt automation uses max + ABSENT stored uses refuses the picker-open with an honest popup, zero writes, and no refusal row (wave-77 absent-stored ruling, digest #25)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            runtimeState.getRuntimeValue.mockImplementation((name, key) =>
                key === 'warpingImplosionUses' ? null : null
            );

            const result = await handle(makeAction({ automation: { uses: 'abc' } }), makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Warping Implosion',
                    description: 'Warping Implosion could not be used — its stored warpingImplosionUses counter is invalid. Nothing was spent.',
                    automation: makeAction({ automation: { uses: 'abc' } }).automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expectNothingSpent();
            expect(addEntry.mock.calls).toEqual([]);
        });
    });

    describe('applyWarpingImplosion', () => {
        it.each([
            {
                label: 'no uses remaining without restore',
                restore: false, uses: 0, sp: 10,
                description: 'Warping Implosion: No remaining uses. Restore with 5 Sorcery Points or finish a Long Rest. Nothing spent.',
                logDescription: 'Warping Implosion refused — no remaining uses. Nothing spent.',
            },
            {
                label: 'not enough SP to restore',
                restore: true, uses: 0, sp: 2,
                description: 'Not enough Sorcery Points to restore Warping Implosion. Need 5 SP, you have 2. Nothing spent.',
                logDescription: 'Warping Implosion refused — 2 Sorcery Points is not enough to restore (needs 5). Nothing spent.',
            },
        ])('refuses with full-shape popup + refused log, spending nothing: $label', async ({ restore, uses, sp, description, logDescription }) => {
            runtimeState.getRuntimeValue.mockReturnValue(uses);
            metamagic.getCurrentSorceryPoints.mockReturnValue(sp);
            const action = makeAction();

            const result = await applyWarpingImplosion(action, makePlayerStats(), campaignName, restore);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Warping Implosion',
                    description,
                    automation: action.automation,
                },
                logEntries: [{
                    type: 'automation',
                    automationType: 'warping_implosion_refused',
                    characterName: playerName,
                    name: 'Warping Implosion',
                    description: logDescription,
                    timestamp: FROZEN_NOW,
                }],
            });
            expectNothingSpent();
            expect(teDefs.registerTargetEffect.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it.each([
            { label: 'missing restoreCost falls back to 5', restoreCost: undefined, spent: 5 },
            { label: 'custom restoreCost honoured', restoreCost: 3, spent: 3 },
        ])('restore leg spends $spent SP, marks teleport, logs the restore: $label', async ({ restoreCost, spent }) => {
            runtimeState.getRuntimeValue.mockReturnValue(0);
            metamagic.getCurrentSorceryPoints.mockReturnValue(10);
            // restoreCost: undefined overrides the fixture's 5 with a MISSING key, so the
            // default row genuinely exercises the `auto.restoreCost || 5` fallback.
            const action = makeAction({ automation: { restoreCost } });

            const result = await applyWarpingImplosion(action, makePlayerStats(), campaignName, true);

            expect(result).toEqual({ type: 'confirmed', restored: true });
            expect(metamagic.spendSorceryPoints).toHaveBeenCalledTimes(1);
            expect(metamagic.spendSorceryPoints).toHaveBeenCalledWith(playerName, spent, campaignName, 20);
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(teDefs.registerTargetEffect).toHaveBeenCalledWith(...TELEPORT_MARKER_ARGS);
            expect(addEntry.mock.calls[0][1].description).toContain(`Restored with ${spent} Sorcery Points.`);
        });

        it.each([
            { label: 'derived default key', resourceKey: undefined, expectedKey: 'warpingImplosionUses' },
            { label: 'explicit resourceKey override', resourceKey: 'customImplosionUses', expectedKey: 'customImplosionUses' },
        ])('uses leg reads and decrements $expectedKey exactly once: $label', async ({ resourceKey, expectedKey }) => {
            // Start at 2 so the decrement to 1 proves `currentUses - 1` arithmetic —
            // a hardcoded 0 would pass a 1→0 pin.
            runtimeState.getRuntimeValue.mockReturnValue(2);
            const action = resourceKey ? makeAction({ automation: { resourceKey } }) : makeAction();

            const result = await applyWarpingImplosion(action, makePlayerStats(), campaignName, false);

            expect(result).toEqual({ type: 'confirmed', restored: false });
            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, expectedKey, campaignName);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, expectedKey, 1, campaignName);
            expect(metamagic.spendSorceryPoints.mock.calls).toEqual([]);
            expect(teDefs.registerTargetEffect).toHaveBeenCalledWith(...TELEPORT_MARKER_ARGS);
        });

        it('corrupt stored uses refuses the confirm leg: honest popup, zero writes, no refusal row, no teleport marker (NaN-GATE FENCE S lane 9)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            runtimeState.getRuntimeValue.mockImplementation((name, key) =>
                key === 'warpingImplosionUses' ? 'abc' : null
            );

            const result = await applyWarpingImplosion(makeAction(), makePlayerStats(), campaignName, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Warping Implosion',
                    description: 'Warping Implosion could not be used — its stored warpingImplosionUses counter is invalid. Nothing was spent.',
                    automation: makeAction().automation,
                },
            });
            // Full-shape pin: NO logEntries key — a corrupt store is NOT an
            // exhaustion face. Zero writes, no teleport marker, no log.
            expect(consoleError).toHaveBeenCalledTimes(1);
            expectNothingSpent();
            expect(teDefs.registerTargetEffect.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('corrupt/absent range refuses the confirm leg BEFORE any spend: honest popup, zero writes, no teleport marker, no log (Class A B5-13 — the pre-fix face spent on a fabricated range)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await applyWarpingImplosion(makeAction({ automation: { range: 'self' } }), makePlayerStats(), campaignName, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Warping Implosion',
                    description: 'Warping Implosion refused: its automation block carries no usable range. Nothing spent.',
                    automation: makeAction({ automation: { range: 'self' } }).automation,
                },
            });
            // The range gate runs BEFORE the uses spend — a post-spend
            // resolution would have written the uses decrement first.
            expect(consoleError).toHaveBeenCalledTimes(1);
            expectNothingSpent();
            expect(teDefs.registerTargetEffect.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('unset stored uses flows the auto.uses default and spends one on the confirm leg (NaN-GATE FENCE S lane 9 unset pin)', async () => {
            // Fresh creature: the key is absent — the rules-true auto.uses
            // default (1) flows and the single use is spent.
            runtimeState.getRuntimeValue.mockReturnValue(null);

            const result = await applyWarpingImplosion(makeAction(), makePlayerStats(), campaignName, false);

            expect(result).toEqual({ type: 'confirmed', restored: false });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'warpingImplosionUses', 0, campaignName);
        });

        it('logs one full-shape ability_use entry with teleport, save, pull and darkness details', async () => {
            await applyWarpingImplosion(makeAction(), makePlayerStats(), campaignName, false);

            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Warping Implosion',
                description: 'TestHero used Warping Implosion: teleported to an unoccupied space within 120 feet. Creatures within 30 feet of the space left make a STR save (DC 13) or take 3d10 Force damage, pulled toward that space. Magical Darkness in the area is dispelled.',
                timestamp: FROZEN_NOW,
            });
        });

        it.each([
            { label: 'sphere_15ft is an area shape', shape: 'sphere_15ft', dark: true },
            { label: 'single_target is not an area shape', shape: 'single_target', dark: false },
        ])('darkness dispelled note for area shapes only: $label', async ({ shape, dark }) => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            const result = await applyWarpingImplosion(makeAction({ automation: { shape } }), makePlayerStats(), campaignName, false);

            expect(result.type).toBe('confirmed');
            const description = addEntry.mock.calls[0][1].description;
            if (dark) {
                expect(description).toContain('Magical Darkness in the area is dispelled.');
            } else {
                expect(description).not.toContain('Magical Darkness');
            }
        });
    });
});
