// @maintained-by-ai 2026-10-17
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';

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
    rangeToFeet: vi.fn((r) => {
        if (typeof r === 'number') return r;
        if (!r || typeof r !== 'string') return null;
        const m = r.toLowerCase().trim().match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
        return m ? parseFloat(m[1]) : null;
    }),
}));

// Read by the real-queue seam regression below (the real addExpiration
// anchors appliedRound at the current round; the store is memory-backed).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));
vi.mock('../../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatSummary: vi.fn(),
}));

import { handle, getEffectOptions } from './eyebiteHandler.js';

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

function makePlayerStats(overrides = {}) {
    return {
        name: 'Necromancer1',
        level: 7,
        proficiency: 4,
        abilities: [{ name: 'Intelligence', bonus: 3 }],
        ...overrides,
    };
}

function makeAction(automation = {}) {
    return {
        name: 'Eyebite',
        // Disk authors automation.duration '1_minute' (spells.json AND
        // 2024/spells.json) — the fixture mirrors the authored byte the
        // duration-law resolver now REQUIRES (no || 10 fabrication anymore).
        automation: { type: 'eyebite', duration: '1_minute', ...automation },
    };
}

// ─── handle ───

describe('eyebiteHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function defaultMocks() {
        getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc' }],
        });
        buildSaveDc.mockReturnValue(15);
        mapsService.loadMapData.mockResolvedValue(null);
    }

    it('returns a modal with modalName eyebiteEffect', async () => {
        defaultMocks();

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('eyebiteEffect');
    });

    it('payload carries save DC, caster context, and combat summary', async () => {
        defaultMocks();

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload).toMatchObject({
            saveDc: 15,
            attackerName: 'Necromancer1',
            campaignName: 'TestCampaign',
            featureName: 'Eyebite',
            // OWNER DURATION LAW (2026-11-29): authored '1_minute' ⇒ FINITE
            // minutes×10 at 1 round = 6 seconds + the until:'combat' sweep
            // marker, threaded to EyebiteEffectModal's addExpiration points
            // (fix#36 SetConditionModal additive-thread idiom).
            durationRounds: 10,
            expirationUntil: 'combat',
            combatSummary: { creatures: [{ name: 'Goblin', type: 'npc' }] },
        });
    });

    it('defaults rangeFeet to 60 when automation range is absent', async () => {
        defaultMocks();

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload.rangeFeet).toBe(60);
    });

    it('uses automation range when provided', async () => {
        defaultMocks();

        const result = await handle(makeAction({ range: '120 ft' }), makePlayerStats(), campaignName, mapName);

        expect(result.payload.rangeFeet).toBe(120);
    });

    it('includes attackerPos when player is found on map', async () => {
        defaultMocks();
        mapsService.loadMapData.mockResolvedValue({
            players: [{ name: 'Necromancer1', gridX: 5, gridY: 10 }],
        });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload.attackerPos).toEqual({ gridX: 5, gridY: 10 });
    });

    it('sets attackerPos to null when mapName is null', async () => {
        defaultMocks();

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.attackerPos).toBeNull();
        expect(mapsService.loadMapData).not.toHaveBeenCalled();
    });

    it('handles map load failure gracefully', async () => {
        defaultMocks();
        mapsService.loadMapData.mockRejectedValueOnce(new Error('Map not found'));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('modal');
        expect(result.payload.attackerPos).toBeNull();
    });
});

// ─── getEffectOptions ───

describe('getEffectOptions', () => {
    it('returns the three eyebite effect options', () => {
        expect(getEffectOptions()).toEqual([
            { key: 'asleep', label: 'Asleep', condition: 'unconscious' },
            { key: 'panicked', label: 'Panicked', condition: 'frightened' },
            { key: 'sickened', label: 'Sickened', condition: 'poisoned' },
        ]);
    });
});

// ─── OWNER DURATION LAW (2026-11-29) completion lane ───

describe('eyebiteHandler owner-law clock thread (fix#36 additive idiom)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc' }] });
        buildSaveDc.mockReturnValue(15);
        mapsService.loadMapData.mockResolvedValue(null);
    });

    it('passes a genuine sub-minute N_rounds authored duration through (finite, no marker)', async () => {
        const result = await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, null);
        expect(result.payload.durationRounds).toBe(3);
        expect(result.payload.expirationUntil).toBeNull();
    });

    it('throws LOUD on an unparseable/missing authored duration — no fabricated clock, no modal', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(handle(makeAction({ duration: 'until forever' }), makePlayerStats(), campaignName, null))
            .rejects.toThrow(/unparseable duration/);
        expect(spy).toHaveBeenCalledWith(expect.stringContaining('[eyebiteHandler] Unparseable authored duration'));
        spy.mockRestore();
    });

    // DURATION POLICY regression (fix#9 pattern, barkskinHandler.test.js twin):
    // feed the PRODUCED payload bytes through the REAL expirationQueue consumer
    // — the FINITE 10-round clock matures exactly at appliedRound + 10 (not
    // before) AND drains at the seam sweep (whichever hits first wins). This
    // replaces the RETIRED rounds-less entry the modal used to emit (read as
    // expiryRounds: Infinity — never maturing at any round seam).
    it('payload clock matures at appliedRound + 10 (not before) and drains at the seam sweep', async () => {
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
        const armedHolder = { list: null };
        setRuntimeValue.mockReset();
        setRuntimeValue.mockImplementation(() => {});
        getRuntimeValue.mockReset();
        getRuntimeValue.mockImplementation((name, key) =>
            (name === 'Necromancer1' && key === 'pendingExpirations' ? armedHolder.list : null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        queue.addExpiration({
            attackerName: result.payload.attackerName,
            targetName: 'Goblin',
            effects: [{ type: 'frightened', condition: 'frightened' }],
            campaignName,
            rounds: result.payload.durationRounds,
            until: result.payload.expirationUntil,
        });
        const armed = setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations').at(-1)[2];
        armedHolder.list = armed;
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: 'Goblin', appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null,
        });

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // 1 + 10 = 11 is the maturity seam: round 10 is still armed.
        expect(queue.processExpirationList(armed, 10, 'Necromancer1', campaignName, 'Goblin'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        spy.mockRestore();

        const matured = queue.processExpirationList(armed, 11, 'Necromancer1', campaignName, 'Goblin');
        expect(matured.expiredCount).toBe(1);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([]);

        armedHolder.list = armed;
        setRuntimeValue.mockClear();
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'Necromancer1' })).toBe(1);
        expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations').at(-1)[2]).toEqual([]);
    });
});
