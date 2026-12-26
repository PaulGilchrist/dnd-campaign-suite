// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// blindnessDeafnessHandler lane contract — save-or-suck modal-opener (automation registry
// 'blindness_deafness' @ index.js:508; modalName routed via useSpellCastExecutor.js:134 →
// BlindnessDeafnessModal, rendered at CharActionModals.jsx:172). Pure payload builder:
// ZERO state writes, ZERO te writes here — the CON-save, addCondition and
// expirations all live in the modal's apply lane (own lane, pinned by
// BlindnessDeafnessModal.*.test.jsx which mocks this handler). No clock anywhere: the CON
// save prompt waits indefinitely via the modal. Turn-based seam only.
// NOT part of the *_target_selection vestigial tally (bane/beacon/bless/multiTarget): this
// emits type:'modal' whose renderer consumer chain is live end-to-end, and getEffectOptions
// is consumed live by BlindnessDeafnessModal.jsx — exact-table pins here preserve the
// {key,label,condition} shape the modal feeds into addCondition.
// payload field set is the modal's props contract — keep the golden-path toEqual exact.
//
// 2026-12-11 trim (20→10 cases, no distinct-path loss): map-skip it.each folded into the
// golden path (same falsy-mapName branch, unique assertion kept there); rangeFeet chain
// reduced to one pass-through + one fallback call (the 150ft/null-return cases re-ran the
// same sub-paths); slot ladder it.each(8) collapsed to one explicit-table loop mirroring
// animateDeadHandler.test.js; dropped the no-automation TypeError test — the registry
// dispatches by automation.type (index.js:508), so automation always exists in production
// and that test pinned an accidental property-access crash, not a designed contract.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

import { handle, getEffectOptions } from './blindnessDeafnessHandler.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { loadMapData } from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const mapName = 'dungeon-level-1';

function makePlayerStats(overrides = {}) {
    // handle() consumes only playerStats.name (buildSaveDc is mocked; map lookup is by name).
    return { name: casterName, ...overrides };
}

function makeAction(overrides = {}) {
    // Merge-not-replace: automation overrides land INSIDE the automation base object.
    return {
        name: 'Blindness/Deafness',
        ...overrides,
        automation: { type: 'blindness_deafness', saveDc: 15, ...overrides.automation },
    };
}

describe('getEffectOptions', () => {
    it('returns the exact blinded/deafened options table the modal consumes', () => {
        expect(getEffectOptions()).toEqual([
            { key: 'blinded', label: 'Blinded', condition: 'blinded' },
            { key: 'deafened', label: 'Deafened', condition: 'deafened' },
        ]);
    });
});

describe('blindnessDeafnessHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        buildSaveDc.mockReturnValue(15);
        getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Goblin' }],
            players: [{ name: casterName, gridX: 5, gridY: 10 }],
        });
        rangeToFeet.mockReturnValue(120);
        loadMapData.mockResolvedValue(null);
    });

    it('returns the blindnessDeafness modal with the exact full payload and feeds its seams', async () => {
        // Bare action (no metaCtx/spell): the slot chain falls to the rules
        // constant BASE_SLOT_LEVEL 2 → maxTargets 1 (the L2 face). mapName
        // null → the map lane is skipped entirely (no loadMapData read).
        const action = makeAction();
        const playerStats = makePlayerStats();
        const cs = {
            creatures: [
                { name: 'Goblin', currentHp: 5, maxHp: 7 },
                { name: 'Orc', currentHp: 15, maxHp: 22 },
            ],
            players: [{ name: casterName, gridX: 1, gridY: 2 }],
            placedItems: [{ name: 'Crate' }],
        };
        getCombatContext.mockResolvedValue(cs);
        const errorSpy = vi.spyOn(console, 'error');

        const result = await handle(action, playerStats, campaignName, null);

        expect(buildSaveDc).toHaveBeenCalledWith({ type: 'blindness_deafness', saveDc: 15 }, playerStats);
        expect(getCombatContext).toHaveBeenCalledWith(campaignName);
        expect(loadMapData).not.toHaveBeenCalled(); // no mapName → map lane never read
        expect(result).toEqual({
            type: 'modal',
            modalName: 'blindnessDeafness',
            payload: {
                combatSummary: cs,
                attackerName: casterName,
                attackerPos: null,
                saveDc: 15,
                campaignName,
                mapData: null,
                featureName: 'Blindness/Deafness',
                rangeFeet: 120,
                maxTargets: 1,
            },
        });
        // valid DC: no error logging (handler logs only on null/default-10, below)
        expect(errorSpy).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it.each([{ dc: null }, { dc: 10 } ])(
        'logs console.error when saveDc computes to $dc but still opens the modal carrying it',
        async ({ dc }) => {
            buildSaveDc.mockReturnValue(dc);
            const errorSpy = vi.spyOn(console, 'error');

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('Could not compute spell save DC'),
            );
            expect(result.type).toBe('modal');
            expect(result.payload.saveDc).toBe(dc);
            errorSpy.mockRestore();
        },
    );

    it('passes automation.range verbatim to rangeToFeet and falls back to 120 when it yields nothing', async () => {
        rangeToFeet.mockReturnValue(60);
        let result = await handle(makeAction({ automation: { range: '60ft' } }), makePlayerStats(), campaignName, null);
        expect(result.payload.rangeFeet).toBe(60);

        rangeToFeet.mockReturnValue(null); // unparseable or missing range
        result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.rangeFeet).toBe(120); // null/0 → rules default

        // seam is fed automation.range verbatim, in call order
        expect(rangeToFeet.mock.calls.map(c => c[0])).toEqual(['60ft', undefined]);
    });

    it('resolves attackerPos by caster name from the map and passes mapData through', async () => {
        const mockMapData = {
            name: mapName,
            players: [
                { name: 'OtherPlayer', gridX: 3, gridY: 7 },
                { name: casterName, gridX: 10, gridY: 20 },
            ],
            tiles: [],
        };
        loadMapData.mockResolvedValue(mockMapData);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(loadMapData).toHaveBeenCalledWith(campaignName, mapName);
        expect(result.payload.attackerPos).toEqual({ gridX: 10, gridY: 20 });
        expect(result.payload.mapData).toBe(mockMapData);
    });

    it('reports null attackerPos but still ships mapData when the caster is not on the map', async () => {
        loadMapData.mockResolvedValue({ players: [{ name: 'OtherPlayer', gridX: 3, gridY: 7 }] });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload.attackerPos).toBeNull();
        expect(result.payload.mapData).toEqual({ players: [{ name: 'OtherPlayer', gridX: 3, gridY: 7 }] });
    });

    it('degrades to null attackerPos/mapData when the map load rejects (warns, never throws)', async () => {
        loadMapData.mockRejectedValueOnce(new Error('map not found'));
        const warnSpy = vi.spyOn(console, 'warn');

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload.attackerPos).toBeNull();
        expect(result.payload.mapData).toBeNull();
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining('Attacker position unavailable'),
            expect.any(Error),
        );
        warnSpy.mockRestore();
    });

    // Book RAW target ladder (2024 PHB p.248, the disk row's restored
    // higher_level block): "You can target one additional creature for each
    // spell slot level above 2." The cap must derive from the slot level the
    // popup commit actually paid — mirror of animateDeadHandler's slot→
    // maxTargets table pins.
    describe('slot-level → maxTargets ladder', () => {
        it('maps every slot level 2–9 to its exact target count', async () => {
            const table = [
                [2, 1], [3, 2], [4, 3], [5, 4],
                [6, 5], [7, 6], [8, 7], [9, 8],
            ];
            for (const [slotLevel, expectedMax] of table) {
                const result = await handle(
                    makeAction({ metaCtx: { slotLevel } }), makePlayerStats(), campaignName, null);
                expect(result.payload.maxTargets, `slot ${slotLevel}`).toBe(expectedMax);
            }
        });

        it('resolves automation.slotLevel > metaCtx.slotLevel > spell.level > base 2 in precedence order', async () => {
            const cases = [
                { label: 'automation.slotLevel wins', action: makeAction({ automation: { slotLevel: 5 }, metaCtx: { slotLevel: 7 }, spell: { level: 9 } }), expectedMax: 4 },
                { label: 'metaCtx.slotLevel (the paid-slot stamp)', action: makeAction({ metaCtx: { slotLevel: 4 }, spell: { level: 6 } }), expectedMax: 3 },
                { label: 'modifiedSpell.level (upcast re-stamp) when no slotLevel', action: makeAction({ spell: { level: 3, baseLevel: 2 } }), expectedMax: 2 },
                { label: 'base-level fallback (no slot info at all)', action: makeAction(), expectedMax: 1 },
            ];
            for (const { label, action, expectedMax } of cases) {
                const result = await handle(action, makePlayerStats(), campaignName, null);
                expect(result.payload.maxTargets, label).toBe(expectedMax);
            }
        });
    });
});