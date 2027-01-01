// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:30:10
// Map-present branch of buildAttackContextForDamage.
// The map-absent branch is covered by buildAttackContext-noMap.test.js.
// Shared pre-branch ownership: resolveSanctuaryNotice runs before the
// mapName branch, so the no-map file pins the POSITIVE notice + the
// runtime-store key contract + the existing-notice short-circuit; this file
// owns only the branch-table NEGATIVES.
//
// Envelope honesty (#1181): loadNPCs resolves the REAL wire envelope
// { npcs: [...] } (GET /api/campaigns/:campaign/npcs, jsonEntityCrud.js:49
// responseWrapper) — bare-array mocks hid the envelope-vs-array TypeError
// in damageRoll.js collectHostileThreats.
// Teardown hygiene (#1181): this lane stubs NO global fetch (all transport
// is vi.mock'd above) — no afterEach vi.unstubAllGlobals pairing needed.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    getCombatContext: vi.fn(),
    getResistanceNotice: vi.fn(),
    getAttackerTargetName: vi.fn(),
}));

vi.mock('../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
}));

// isHostileNPC stays REAL (rangeValidation.js:201-206: null attitude is
// hostile, 'extreme opposition' counts too) so the threat-filter tests pin
// production semantics, not a drifted mock.
vi.mock('../../rules/combat/rangeValidation.js', async (importOriginal) => ({
    ...(await importOriginal()),
    computeRangeEffect: vi.fn(),
    computeMeleeProximityEffect: vi.fn(),
    getDistanceFeet: vi.fn(),
    getNearestPlacedItem: vi.fn(),
    rangeToFeet: vi.fn(),
}));

// The real coverObstacleWalls rides along (damageRoll calls it for the walls
// lane — settlement buildings synthesize into it); only computeCover is stubbed.
vi.mock('../../rules/combat/coverService.js', async () => {
    const actual = await vi.importActual('../../rules/combat/coverService.js');
    return { ...actual, computeCover: vi.fn() };
});

vi.mock('../../npcs/npcsService.js', () => ({
    loadNPCs: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { buildAttackContextForDamage } from './damageRoll.js';
import * as damageUtils from '../../rules/combat/damageUtils.js';
import * as mapsService from '../../maps/mapsService.js';
import * as rangeValidation from '../../rules/combat/rangeValidation.js';
import * as coverService from '../../rules/combat/coverService.js';
import * as npcsService from '../../npcs/npcsService.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'TestMap';
const playerName = 'Attacker';

const attackerPos = { gridX: 5, gridY: 10 };
const attackerPlayer = { name: playerName, ...attackerPos };
const targetPlayer = { name: 'Enemy', gridX: 10, gridY: 15 };
const cs = { creatures: [{ name: 'Enemy' }] };

function makeMapData(players = [attackerPlayer, targetPlayer], placedItems = []) {
    return { players, placedItems, walls: new Set() };
}

function makeAttackContext(overrides = {}) {
    return {
        damageType: 'fire',
        saveDc: 15,
        saveType: 'DEX',
        saveSuccess: 0,
        ...overrides,
    };
}

async function build(overrides = {}) {
    return buildAttackContextForDamage(makeAttackContext(overrides), playerName, campaignName, mapName);
}

// ── buildAttackContextForDamage (map present) ──────────────────

describe('buildAttackContextForDamage (map present)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        damageUtils.getCombatContext.mockResolvedValue(cs);
        damageUtils.getTargetFromAttacker.mockReturnValue(targetPlayer);
        damageUtils.getResistanceNotice.mockReturnValue(null);
        damageUtils.getAttackerTargetName.mockReturnValue(undefined);
        mapsService.loadMapData.mockResolvedValue(makeMapData());
        // Real wire envelope from GET /api/campaigns/:campaign/npcs (jsonEntityCrud.js:49) (#1181).
        npcsService.loadNPCs.mockResolvedValue({ npcs: [] });
        runtimeState.getRuntimeValue.mockReturnValue(null);
        rangeValidation.rangeToFeet.mockReturnValue(0);
        rangeValidation.getDistanceFeet.mockReturnValue(5);
        rangeValidation.computeRangeEffect.mockReturnValue({ mode: 'normal' });
        rangeValidation.computeMeleeProximityEffect.mockReturnValue({ mode: 'normal' });
        rangeValidation.getNearestPlacedItem.mockReturnValue(null);
        coverService.computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
    });

    describe('map loading and fallbacks', () => {
        it('wires the campaign/map loads and returns the untouched base context when nothing applies', async () => {
            rangeValidation.rangeToFeet.mockReturnValue(60);
            rangeValidation.getDistanceFeet.mockReturnValue(20);

            const result = await build({ range: '60 ft.' });

            expect(mapsService.loadMapData).toHaveBeenCalledWith(campaignName, mapName);
            expect(npcsService.loadNPCs).toHaveBeenCalledWith(campaignName);
            // Target position resolves from the players list, not placed items.
            expect(rangeValidation.getDistanceFeet).toHaveBeenCalledWith(attackerPos, { gridX: 10, gridY: 15 });
            expect(rangeValidation.getNearestPlacedItem).not.toHaveBeenCalled();
            // Ranged + positioned target reaches the cover lane honestly; the
            // 'none' result leaves the base context untouched.
            expect(coverService.computeCover).toHaveBeenCalled();
            // Full base shape of the map lane (buildSyncCtx) — the no-map
            // file pins its own early-return literal, not this one.
            expect(result).toEqual({
                damageType: 'fire',
                resistanceNotice: null,
                targetName: 'Enemy',
                saveDc: 15,
                saveType: 'DEX',
                dcSuccess: 0,
                attackerName: playerName,
            });

            // buildSyncCtx's `saveDc || 0` degradation.
            const defaulted = await build({ range: '60 ft.', saveDc: undefined });
            expect(defaulted.saveDc).toBe(0);
        });

        it('falls back to the nearest placed item when the target is not a player token', async () => {
            const targetNpc = { name: 'Enemy', type: 'npc', gridX: 20, gridY: 25 };
            mapsService.loadMapData.mockResolvedValue(makeMapData([attackerPlayer], [targetNpc]));
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Enemy' });
            rangeValidation.getNearestPlacedItem.mockReturnValue(targetNpc);

            const result = await build();

            expect(rangeValidation.getNearestPlacedItem).toHaveBeenCalledWith([targetNpc], 'Enemy', attackerPos);
            expect(rangeValidation.getDistanceFeet).toHaveBeenCalledWith(attackerPos, { gridX: 20, gridY: 25 });
            expect(result.targetName).toBe('Enemy');
        });

        it('returns the base context when the map lane is degraded', async () => {
            const degradedCases = [
                ['map data is null', () => mapsService.loadMapData.mockResolvedValue(null)],
                ['map has neither players nor placedItems', () => mapsService.loadMapData.mockResolvedValue({ placedItems: [] })],
                ['attacker is not on the map', () => mapsService.loadMapData.mockResolvedValue(makeMapData([{ name: 'OtherPlayer', gridX: 1, gridY: 1 }]))],
                ['NPC loading rejects', () => npcsService.loadNPCs.mockRejectedValue(new Error('Failed to load NPCs'))],
                ['map loading rejects', () => {
                    npcsService.loadNPCs.mockResolvedValue({ npcs: [] });
                    mapsService.loadMapData.mockRejectedValue(new Error('Failed to load map'));
                }],
            ];

            for (const [why, setup] of degradedCases) {
                setup();

                const result = await build();

                expect(result.damageType, why).toBe('fire');
                expect(result.attackerName, why).toBe(playerName);
                expect(result.targetName, why).toBe('Enemy');
                expect(result.forcedMode, why).toBeUndefined();
                expect(result.isAutoMiss, why).toBeUndefined();
                // No degraded face reaches the distance check.
                expect(rangeValidation.getDistanceFeet, why).not.toHaveBeenCalled();
            }
        });
    });

    describe('range and cover effects', () => {
        it('short-circuits the map lane on disadvantage or miss range effects', async () => {
            const cases = [
                [{ mode: 'disadvantage', reason: 'Long range beyond half' }, { forcedMode: 'disadvantage', rangeReason: 'Long range beyond half' }, 'disadvantage face'],
                [{ mode: 'miss', reason: 'Beyond maximum range' }, { isAutoMiss: true, rangeReason: 'Beyond maximum range' }, 'miss face'],
            ];

            for (const [rangeResult, expected, why] of cases) {
                rangeValidation.rangeToFeet.mockReturnValue(60);
                rangeValidation.getDistanceFeet.mockReturnValue(50);
                rangeValidation.computeRangeEffect.mockReturnValue(rangeResult);

                const result = await build({ range: '60/240 ft.' });

                expect(result, why).toMatchObject(expected);
                // Either short-circuit returns before the melee-proximity and cover lanes.
                expect(rangeValidation.computeMeleeProximityEffect, why).not.toHaveBeenCalled();
                expect(coverService.computeCover, why).not.toHaveBeenCalled();
            }
        });

        // Owner ruling 2026-12-29 ("unplaced creature should be in range"): a token
        // present but WITHOUT finite coordinates is unplaced — getDistanceFeet yields
        // NaN and computeRangeEffect's `<=` comparisons would turn that into a bogus
        // 'miss'/auto-miss. applyRangeDistanceCheck fails OPEN: distance is never
        // measured and no range effect applies (mirrors the universal isWithinRange
        // rule pinned in rangeCheck.theater-of-the-mind-rule.test.js).
        it('fails open on an unplaced attacker or target token — distance never measured, no auto-miss', async () => {
            const unplacedTarget = { name: 'Enemy' };
            const unplacedAttacker = { name: playerName };
            const cases = [
                ['unplaced target token', makeMapData([attackerPlayer, unplacedTarget]), unplacedTarget],
                ['unplaced attacker token', makeMapData([unplacedAttacker, targetPlayer]), targetPlayer],
            ];

            for (const [why, mapData, target] of cases) {
                mapsService.loadMapData.mockResolvedValue(mapData);
                damageUtils.getTargetFromAttacker.mockReturnValue(target);
                rangeValidation.rangeToFeet.mockReturnValue(60);
                // A NaN-distance measurement would land here as a miss — prove the
                // guard short-circuits BEFORE any distance math runs.
                rangeValidation.computeRangeEffect.mockReturnValue({ mode: 'miss', reason: 'Out of range (NaN ft > 60 ft)' });

                const result = await build({ range: '60 ft.' });

                expect(rangeValidation.getDistanceFeet, why).not.toHaveBeenCalled();
                expect(rangeValidation.computeRangeEffect, why).not.toHaveBeenCalled();
                expect(result.isAutoMiss, why).toBeUndefined();
                expect(result.forcedMode, why).toBeUndefined();
            }
        });

        // Cover lane is ranged-only (original design: "melee always has no
        // cover") and honestly reachable: isRanged (rangeToFeet > 8) with a
        // positioned target enters computeCoverAdjustment directly.
        it('marks auto-miss on full cover, defaulting missing walls and placedItems', async () => {
            mapsService.loadMapData.mockResolvedValue({ players: [attackerPlayer, targetPlayer] });
            rangeValidation.rangeToFeet.mockReturnValue(60);
            coverService.computeCover.mockReturnValue({ level: 'full', acBonus: 0 });

            const result = await build({ range: '60 ft.' });

            expect(result.isAutoMiss).toBe(true);
            expect(result.coverReason).toBe('Target has full cover');
            expect(coverService.computeCover).toHaveBeenCalledWith(
                attackerPos,
                { gridX: targetPlayer.gridX, gridY: targetPlayer.gridY },
                new Set(),
                [],
            );
        });

        it('applies cover AC bonus for half cover', async () => {
            rangeValidation.rangeToFeet.mockReturnValue(60);
            coverService.computeCover.mockReturnValue({ level: 'half', acBonus: 2 });

            const result = await build({ range: '60 ft.' });

            expect(result.coverAcBonus).toBe(2);
            expect(result.coverLevel).toBe('half');
        });

        it('skips the cover lane for melee and unparseable ranges with a positioned target', async () => {
            // Real rangeToFeet: 'touch' → 5 (not > 8), unparseable → null.
            // Neither face is ranged, so computeCover must not run.
            const faces = [
                { range: 'touch', feet: 5, why: 'melee' },
                { range: 'blast wave', feet: null, why: 'unparseable range' },
            ];

            for (const { range, feet, why } of faces) {
                rangeValidation.rangeToFeet.mockReturnValue(feet);

                const result = await build({ range });

                expect(coverService.computeCover, why).not.toHaveBeenCalled();
                expect(result.isAutoMiss, why).toBeUndefined();
                expect(result.coverAcBonus, why).toBeUndefined();
            }
        });
    });

    describe("Nature's Sanctuary resistance", () => {
        // Negatives only — the positive notice, the runtime-store key
        // contract and the existing-notice short-circuit are pinned in
        // buildAttackContext-noMap.test.js (same shared pre-branch code).
        const targetName = 'Goblin';

        beforeEach(() => {
            damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: targetName });
            mapsService.loadMapData.mockResolvedValue(makeMapData([attackerPlayer]));
        });

        function mockSanctuary(creatures, resistance) {
            runtimeState.getRuntimeValue.mockImplementation((p, key) =>
                key === 'naturesSanctuaryCreatures' ? creatures : resistance);
        }

        it('adds no notice when the target is outside the list, resistance is unset, or the type differs', async () => {
            const noMatchCases = [
                [['Ogre'], 'fire', 'target not in the sanctuary creature list'],
                [['Goblin'], null, 'sanctuary resistance type unset'],
                [['Goblin'], 'cold', 'damage type mismatch'],
            ];

            for (const [creatures, resistance, why] of noMatchCases) {
                mockSanctuary(creatures, resistance);

                const result = await build({ damageType: 'fire' });

                expect(result.resistanceNotice, why).toBeNull();
            }
        });
    });

    describe('melee proximity threat collection', () => {
        beforeEach(() => {
            damageUtils.getTargetFromAttacker.mockReturnValue(null);
            damageUtils.getAttackerTargetName.mockReturnValue('Enemy');
            rangeValidation.rangeToFeet.mockReturnValue(60);
            rangeValidation.computeMeleeProximityEffect.mockReturnValue({ mode: 'disadvantage', reason: 'Flanked' });
        });

        it('collects hostile threats: unwraps the envelope, matches suffixed names, filters non-hostile items', async () => {
            // Degraded map (no placedItems key): the threat list falls back
            // to an empty array, and disadvantage propagates to the context.
            mapsService.loadMapData.mockResolvedValue({ players: [attackerPlayer] });

            const first = await build({ range: '60 ft.' });

            expect(rangeValidation.computeMeleeProximityEffect).toHaveBeenCalledWith(true, attackerPlayer, [], {});
            expect(first.forcedMode).toBe('disadvantage');
            expect(first.rangeReason).toBe('Flanked');

            // ENVELOPE-FIXTURE pin (#1181): GET /npcs resolves { npcs:[...] }
            // (jsonEntityCrud.js:49) — collectHostileThreats must unwrap, not
            // .find the envelope; the suffix-stripped lookup ('Goblin 2' →
            // 'Goblin') must still match.
            mapsService.loadMapData.mockResolvedValue(makeMapData([attackerPlayer], [
                { type: 'npc', name: 'Thug', gridX: 6, gridY: 11 },
                { type: 'npc', name: 'Goblin 2', gridX: 7, gridY: 12 },
                { type: 'furniture', name: 'Table', gridX: 8, gridY: 13 },
                { type: 'npc', name: 'Ally', gridX: 9, gridY: 14 },
                { type: 'npc', name: 'Mystery', gridX: 10, gridY: 15 },
            ]));
            npcsService.loadNPCs.mockResolvedValue({
                npcs: [
                    { name: 'Thug', attitude: 'negative' },
                    { name: 'Goblin', attitude: 'negative' },
                    { name: 'Ally', attitude: 'positive' },
                ],
            });

            await build({ range: '60 ft.' });

            // Furniture and the friendly NPC drop out; 'Mystery' is unknown
            // to the service, and real isHostileNPC treats a null attitude
            // as hostile.
            expect(rangeValidation.computeMeleeProximityEffect).toHaveBeenCalledWith(
                true,
                attackerPlayer,
                [
                    { gridX: 6, gridY: 11, name: 'Thug' },
                    { gridX: 7, gridY: 12, name: 'Goblin 2' },
                    { gridX: 10, gridY: 15, name: 'Mystery' },
                ],
                {},
            );
        });
    });
});