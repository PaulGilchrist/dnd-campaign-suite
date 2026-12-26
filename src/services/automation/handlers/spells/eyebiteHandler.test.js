// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
}));

// The handler's real zoneDurationClock (duration resolver) transitively pulls
// the runtime store and combat data — keep those lanes inert (sibling-handler
// idiom, barkskinHandler.test.js).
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
        // 2024/spells.json) — the resolver REQUIRES the authored byte (no
        // || 10 fabrication).
        automation: { type: 'eyebite', duration: '1_minute', ...automation },
    };
}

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

    it('returns the eyebiteEffect modal with save DC, caster context, and the owner-law clock bytes', async () => {
        defaultMocks();

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('eyebiteEffect');
        expect(result.payload).toMatchObject({
            saveDc: 15,
            attackerName: 'Necromancer1',
            campaignName: 'TestCampaign',
            featureName: 'Eyebite',
            // OWNER DURATION LAW (2026-11-29): authored '1_minute' ⇒ FINITE
            // minutes×10 (1 round = 6 seconds) + the until:'combat' sweep
            // marker, threaded to EyebiteEffectModal's addExpiration points.
            durationRounds: 10,
            expirationUntil: 'combat',
            combatSummary: { creatures: [{ name: 'Goblin', type: 'npc' }] },
        });
    });

    it('rangeFeet defaults to 60 and honors an authored range', async () => {
        defaultMocks();

        const absent = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(absent.payload.rangeFeet).toBe(60);

        const authored = await handle(makeAction({ range: '120 ft' }), makePlayerStats(), campaignName, null);
        expect(authored.payload.rangeFeet).toBe(120);
    });

    it('threads the caster grid position when found on the map', async () => {
        defaultMocks();
        mapsService.loadMapData.mockResolvedValue({
            players: [{ name: 'Necromancer1', gridX: 5, gridY: 10 }],
        });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.payload.attackerPos).toEqual({ gridX: 5, gridY: 10 });
    });

    it('degrades attackerPos to null when the map is absent or fails to load', async () => {
        defaultMocks();

        const noMap = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(noMap.payload.attackerPos).toBeNull();
        expect(mapsService.loadMapData).not.toHaveBeenCalled();

        mapsService.loadMapData.mockRejectedValueOnce(new Error('Map not found'));
        const failed = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(failed.type).toBe('modal');
        expect(failed.payload.attackerPos).toBeNull();
    });

    // The producer→consumer clock chain is deliberately NOT re-tested here as
    // an integration seam: these payload bytes are pinned above, the modal's
    // player-save/npc-save tests pin payload→addExpiration mapping
    // (rounds/until), and addExpiration.test.js + expirationQueue.test.js pin
    // the arm shape, maturity seam, and sweep drain.

    it('passes a genuine sub-minute N_rounds authored duration through (finite, no marker)', async () => {
        defaultMocks();

        const result = await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, null);

        expect(result.payload.durationRounds).toBe(3);
        expect(result.payload.expirationUntil).toBeNull();
    });

    it('throws LOUD on an unparseable/missing authored duration — no fabricated clock, no modal', async () => {
        defaultMocks();
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(handle(makeAction({ duration: 'until forever' }), makePlayerStats(), campaignName, null))
            .rejects.toThrow(/unparseable duration/);
        expect(spy).toHaveBeenCalledWith(expect.stringContaining('[eyebiteHandler] Unparseable authored duration'));
        spy.mockRestore();
    });
});

describe('getEffectOptions', () => {
    it('returns the three eyebite effect options', () => {
        expect(getEffectOptions()).toEqual([
            { key: 'asleep', label: 'Asleep', condition: 'unconscious' },
            { key: 'panicked', label: 'Panicked', condition: 'frightened' },
            { key: 'sickened', label: 'Sickened', condition: 'poisoned' },
        ]);
    });
});