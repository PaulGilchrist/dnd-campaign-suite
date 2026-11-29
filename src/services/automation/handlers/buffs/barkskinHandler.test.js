// @maintained-by-ai 2026-10-15
// Barkskin handler contract: selection popup shape, AC<17 gate, activeBuffs
// registration, duration clock, and log entries. Fully mocked and
// deterministic. DURATION POLICY (owner law, AGENTS.md restated 2026-11-29 —
// supersedes the 2026-11-16 T3 Infinity program): the disk authors
// 'Up to 1 hour' (5e) / '1 hour' (2024) — ≥1 HOUR ⇒ FINITE hours×600 at
// 1 round = 6 seconds: 600 rounds, carrying the UNIVERSAL ELAPSED-TIME LADDER
// class until:'rest' (lane C: the blanket until:'combat' is REVERSED — ≥1h
// <24h drains at a short OR long rest ONLY, NEVER at a new initiative roll;
// sweepClassForRounds via clauseCombatScopedDuration canonical,
// wardingBondHandler SP-125 remove_active_buff twin); the 2026-10
// rounds: Infinity sentinel is RETIRED and the CLA-235/CLA-334
// hours×600/minutes×10 pins return as parser-riding finite counts.
// Sub-minute "N rounds" stays finite; unparseable stays
// rounds:undefined (designed-immortal, the queue never speaks for it).
// AC-floor arithmetic lives in targetAcComputation.test.js (which points back
// here for buff application); confirm-lane wiring in useCustomHandlers.barkskin.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyBarkskin, isBarkskinActive } from './barkskinHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn((r) => (r === 'Touch' ? 5 : 30)),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    // Read by the real-queue seam regression below (real addExpiration
    // anchors appliedRound at the current round).
    getCurrentCombatRound: vi.fn(() => 1),
}));

const campaignName = 'test-campaign';
const mapName = 'test-map';

function makePlayerStats(overrides = {}) {
    return { name: 'TestWizard', level: 5, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Barkskin',
        spell: { range: 'Touch', duration: 'Up to 1 hour', ...overrides.spell },
        automation: { type: 'barkskin', ...overrides.automation },
    };
}

function applyFor({ action = makeAction(), targetNames, characters }) {
    return applyBarkskin({
        action,
        playerStats: makePlayerStats(),
        campaignName,
        targetNames,
        characters,
    });
}

function defaultApplyMocks() {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReset();
    useRuntimeState.setRuntimeValue.mockReset();
    expirations.addExpiration.mockReset();
    logService.addEntry.mockReset();
    combatData.getCombatSummary.mockReset();
}

// ─── handle ───

describe('barkskinHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Ally1' }] });
    });

    it('returns target selection popup with creature list and barkskin_target_selection type', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [{ name: 'Ally1' }, { name: 'Ally2' }, { name: 'TestWizard' }],
        });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('barkskin_target_selection');
        expect(result.payload.name).toBe('Barkskin');
        expect(result.payload.creatureTargets).toEqual(['Ally1', 'Ally2', 'TestWizard']);
        expect(result.payload.duration).toBe('Up to 1 hour');
        expect(result.payload.range).toBe('Touch');
        expect(result.payload.rangeFt).toBe(5);
        expect(result.payload.attackerPos).toBeNull();
    });

    it('uses provided spell range/duration and passes spell.range to rangeToFeet', async () => {
        const result = await handle(makeAction({ spell: { range: '60 feet', duration: '8 hours' } }), makePlayerStats(), campaignName, null);
        expect(result.payload.range).toBe('60 feet');
        expect(result.payload.duration).toBe('8 hours');
        expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('60 feet');
        expect(result.payload.rangeFt).toBe(30);
    });

    it('defaults range to Touch and duration to Up to 1 hour when spell is missing', async () => {
        const result = await handle({ name: 'Barkskin', automation: { type: 'barkskin' } }, makePlayerStats(), campaignName, null);
        expect(result.payload.range).toBe('Touch');
        expect(result.payload.duration).toBe('Up to 1 hour');
    });

    it('resolves attackerPos when mapName is provided, null when unresolved', async () => {
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestWizard');

        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: null });
        const unresolved = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(unresolved.payload.attackerPos).toBeNull();
    });

    it('returns empty creatureTargets when combat summary is missing or has no creatures', async () => {
        for (const summary of [null, { creatures: [] }]) {
            combatData.getCombatSummary.mockReturnValue(summary);
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('barkskin_target_selection');
            expect(result.payload.creatureTargets).toEqual([]);
        }
    });
});

// ─── applyBarkskin ───

describe('barkskinHandler.applyBarkskin', () => {
    beforeEach(defaultApplyMocks);

    it('returns null for null, empty, or non-array targetNames', async () => {
        for (const targetNames of [null, [], 'not-an-array']) {
            expect(await applyFor({ targetNames, characters: [] })).toBeNull();
        }
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('applies barkskin buff to a target with AC below 17 (registers buff, expiration, log)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });

        expect(result).not.toBeNull();
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('1 target(s) gained Barkskin');
        expect(result.payload.description).toContain('Ally1');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'TestWizard' })]), campaignName);
        // Owner duration law: the disk duration 'Up to 1 hour' is ≥1 minute ⇒
        // FINITE hours×600 = 600 rounds + the ladder class until:'rest'.
        expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestWizard', targetName: 'Ally1', effects: expect.arrayContaining([expect.objectContaining({ type: 'remove_active_buff', buffName: 'Barkskin' })]), campaignName, rounds: 600, until: 'rest' });
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining('TestWizard cast Barkskin on Ally1') });
    });

    it('skips targets with AC >= 17 (boundary inclusive) with no side effects', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1', 'Ally2'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 17 } }, { name: 'Ally2', computedStats: { armorClass: 20 } }],
        });
        expect(result.payload.description).toContain('Barkskin failed on all 2 target(s)');
        expect(result.payload.description).toContain('Ally1 (AC 17)');
        expect(result.payload.description).toContain('Ally2 (AC 20)');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('uses fallback AC from armorClass when computedStats is missing', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', armorClass: 15 }],
        });
        expect(result.payload.description).toContain('1 target(s)');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' })]), campaignName);
    });

    it('defaults AC to 10 when target has no armorClass info', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1' }],
        });
        expect(result.payload.description).toContain('1 target(s) gained Barkskin');
        expect(result.payload.description).toContain('Ally1');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' })]), campaignName);
    });

    it('applies when target is absent from characters (empty or null list, AC defaults to 10)', async () => {
        for (const characters of [[], null]) {
            useRuntimeState.getRuntimeValue.mockReturnValue([]);
            const result = await applyFor({ targetNames: ['Ally1'], characters });
            expect(result.payload.description).toContain('1 target(s) gained Barkskin');
            expect(result.payload.description).toContain('Ally1');
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' })]), campaignName);
        }
    });

    it('does not re-apply buff if Barkskin already active on target', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([{ name: 'Barkskin', effect: 'barkskin' }]);
        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('blocks re-application on name match regardless of effect value', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([{ name: 'Barkskin', effect: 'other_effect' }]);
        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('applies to multiple targets, skips high AC, logs each applied target only', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValueOnce([]).mockReturnValueOnce([]).mockReturnValueOnce([]);
        const result = await applyFor({
            targetNames: ['Ally1', 'Ally2', 'Ally3'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }, { name: 'Ally2', computedStats: { armorClass: 20 } }, { name: 'Ally3', computedStats: { armorClass: 15 } }],
        });
        expect(result.payload.description).toContain('2 target(s) gained Barkskin');
        expect(result.payload.description).toContain('Ally1');
        expect(result.payload.description).toContain('Ally3');
        expect(result.payload.description).toContain('Barkskin would not improve');
        expect(result.payload.description).toContain('Ally2 (AC 20)');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), campaignName);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally3', 'activeBuffs', expect.any(Array), campaignName);
        // One log entry per applied target; nothing for skipped targets.
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining('TestWizard cast Barkskin on Ally1') });
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining('TestWizard cast Barkskin on Ally3') });
    });

    it('preserves existing buffs when appending Barkskin', async () => {
        const existingBuffs = [{ name: 'Mage Armor', effect: 'mage_armor', baseAc: 13 }, { name: 'Shield', effect: 'shield' }];
        useRuntimeState.getRuntimeValue.mockReturnValue(existingBuffs);
        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        const buffsArg = useRuntimeState.setRuntimeValue.mock.calls[0][2];
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Mage Armor', effect: 'mage_armor' }));
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Shield', effect: 'shield' }));
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' }));
    });

    it('stamps duration text on the buff and parses the clock (≥1min finite+marker, sub-minute finite rounds:N, unparseable undefined)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        // Owner duration law flip table (AGENTS.md 2026-11-29, 1 round = 6 s;
        // lane C universal ladder): the ≥1-minute legs ride
        // clauseCombatScopedDuration's FINITE minutes×10 / hours×600
        // conversion + the class from sweepClassForRounds (≥1m <1h 'combat',
        // ≥1h <24h 'rest'); "N rounds" stays a plain finite countdown.
        for (const [duration, clock] of [
            ['1 hour', { rounds: 600, until: 'rest' }],
            ['Up to 1 hour', { rounds: 600, until: 'rest' }],
            ['10 minutes', { rounds: 100, until: 'combat' }],
            ['2 rounds', { rounds: 2, until: null }],
            ['Custom duration', { rounds: undefined, until: undefined }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue([]);
            await applyFor({
                action: { name: 'Barkskin', spell: { duration }, automation: { type: 'barkskin' } },
                targetNames: ['Ally1'],
                characters: [{ name: 'Ally1', computedStats: { armorClass: 9 } }],
            });
            expect(expirations.addExpiration).toHaveBeenLastCalledWith(expect.objectContaining({ targetName: 'Ally1', ...clock }));
            const buffsArg = useRuntimeState.setRuntimeValue.mock.calls.at(-1)[2];
            expect(buffsArg.find((b) => b.name === 'Barkskin').duration).toBe(duration);
        }
    });

    it('SP-013: skips an EB-joined combatant with cs AC >= 17 absent from characters', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Knight', type: 'npc', ac: 18 }] });
        const result = await applyFor({ targetNames: ['Knight'], characters: [] });
        expect(result.payload.description).toContain('Barkskin failed on all 1 target(s)');
        expect(result.payload.description).toContain('Knight (AC 18)');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('handles activeBuffs being null (not set)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(result).not.toBeNull();
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin' })]), campaignName);
    });

    it('payload carries action name and automation passthrough (empty defaults when missing)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            action: makeAction({ automation: { customField: 'value' } }),
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Barkskin');
        expect(result.payload.automation).toEqual({ customField: 'value', type: 'barkskin' });

        const bare = await applyFor({
            action: { spell: { range: 'Touch', duration: '1 hour' }, automation: {} },
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(bare.payload.name).toBeUndefined();
    });

    it('handles duplicate target names by applying to each occurrence', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValueOnce([]).mockReturnValueOnce([]);
        await applyFor({
            targetNames: ['Ally1', 'Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
    });
});

// ─── isBarkskinActive ───

describe('barkskinHandler.isBarkskinActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReset();
    });

    it('returns true when a Barkskin/barkskin buff is present, alone or among others', () => {
        for (const buffs of [
            [{ name: 'Barkskin', effect: 'barkskin', duration: '1_hour' }],
            [{ name: 'Mage Armor', effect: 'mage_armor' }, { name: 'Barkskin', effect: 'barkskin' }, { name: 'Shield', effect: 'shield' }],
            [{ name: 'Shield', effect: 'shield' }, { name: 'Mage Armor', effect: 'mage_armor' }, { name: 'Resist Energy', effect: 'resist_energy' }, { name: 'Barkskin', effect: 'barkskin' }, { name: 'Haste', effect: 'haste' }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(true);
        }
    });

    it('returns false when name or effect does not match', () => {
        for (const buffs of [
            [{ name: 'Stone Skin', effect: 'barkskin' }],
            [{ name: 'Barkskin', effect: 'mage_armor' }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(false);
        }
    });

    it('returns false when activeBuffs is empty, null, or not an array', () => {
        for (const stored of [[], null, 'not-an-array']) {
            useRuntimeState.getRuntimeValue.mockReturnValue(stored);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(false);
        }
    });

    it('returns false when activeBuffs contains non-object items', () => {
        useRuntimeState.getRuntimeValue.mockReturnValue(['string', 42, { name: 'Shield', effect: 'shield' }]);
        expect(isBarkskinActive('Ally1', campaignName)).toBe(false);
    });
});

// DURATION POLICY regression (fix#9 pattern, wardingBondHandler.test.js
// twin): feed the PRODUCED stamp through the REAL expirationQueue consumer —
// the owner-law remove_active_buff clock (1 round = 6 seconds: 'Up to 1 hour'
// ⇒ 600 rounds, universal-ladder class 'rest') matures exactly at
// appliedRound + 600 and drains AT THE REST SEAMS, surviving a new
// initiative roll (lane C: hour-scale rows NEVER drain at newCombat).
describe('barkskin owner-law finite+marker clock (duration-law regression)', () => {
    it('matures at appliedRound + 600 (not before), SURVIVES newCombat, and drains at the short-rest seam', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        // Fresh array PER READ (a shared mockReturnValue([]) instance would
        // let the handler's buffs.push bleed into the queue's own read).
        useRuntimeState.getRuntimeValue.mockImplementation(() => []);

        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 12 } }],
        });

        const args = expirations.addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(600);
        expect(args.until).toBe('rest');

        // Producer args feed the real queue (runtime store mocked;
        // getCurrentCombatRound mock anchors appliedRound at 1).
        queue.addExpiration(args);
        const armed = useRuntimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: 'Ally1', appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null,
        });

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // 1 + 600 = 601 is the maturity seam: round 600 is still armed.
        expect(queue.processExpirationList(armed, 600, 'TestWizard', campaignName, 'Ally1'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        // The round seam matures the finite clock exactly at 601.
        const matured = queue.processExpirationList(armed, 601, 'TestWizard', campaignName, 'Ally1');
        expect(matured.expiredCount).toBe(1);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([]);

        useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
            (name === 'TestWizard' && key === 'pendingExpirations' ? armed : []));
        // Drain matrix (universal elapsed-time ladder, lane C): 'rest' class
        // SURVIVES a new initiative roll / board clear, drains at a rest.
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'newCombat')).toBe(false);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestWizard' })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestWizard', seam: 'shortRest' })).toBe(1);
        expect(useRuntimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2]).toEqual([]);
    });
});
