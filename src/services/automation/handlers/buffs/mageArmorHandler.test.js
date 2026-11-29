// @maintained-by-ai 2026-10-15: 2026-10-15
// Handler-contract lane for SP-074 Mage Armor (registry key mage_armor in
// automation/index.js; the dead mage_armor_apply key was purged 2026-11-29 —
// applyMageArmorEffect is live via the useSimpleSpellHandlers direct import).
// Pins the exact popup payloads of
// handle() and the exact activeBuffs stamp / addExpiration clock
// / log rows of applyMageArmor(). Eligibility gate lives in spellGates.mageArmor
// lane; donning-strip in mageArmorService lane; AC math in rules-armorClass lane —
// deliberately not asserted here.
// DURATION POLICY (owner-approved 2026-11-16, AGENTS.md no-timers plan T3):
// the disk authors '8 hours' BOTH rulesets — ≥1 minute ⇒ FINITE hours×600
// rounds: 4800 at 1 round = 6 seconds, carrying the UNIVERSAL ELAPSED-TIME
// LADDER class until:'rest' (lane C: ≥1h <24h — drains at a short OR long
// rest only, never at an initiative roll)
// sweep marker (zoneDurationClock.js clauseCombatScopedDuration canonical,
// wardingBondHandler SP-125 / barkskinHandler twins); the 2026-10 rounds:
// Infinity sentinel is RETIRED and the SP-074 §38 hours×600 rounds:4800
// pins return as parser-riding finite counts. Sub-minute "N rounds"
// stays finite; unparseable stays rounds:undefined (designed-immortal).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyMageArmor } from './mageArmorHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../../services/rules/combat/damageUtils.js';
import * as rangeValidation from '../../../../services/rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../../services/ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

const CAMPAIGN_NAME = 'test-campaign';
const MAP_NAME = 'test-map';
const PLAYER_NAME = 'TestWizard';

// The exact buff the handler stamps onto activeBuffs.
const MAGE_ARMOR_STAMP = {
    name: 'Mage Armor',
    effect: 'mage_armor',
    baseAc: 13,
    duration: '8 hours',
    sourceCharacter: PLAYER_NAME,
};

function makePlayerStats(overrides = {}) {
    return { name: PLAYER_NAME, level: 5, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Mage Armor',
        spell: { range: 'Touch', duration: '8 hours', ...overrides.spell },
        automation: { type: 'mage_armor', ...overrides.automation },
    };
}

function emptyBuffsOnRead() {
    // fresh [] per read — the handler splices the returned array in place
    runtimeState.getRuntimeValue.mockImplementation(() => []);
}

// ─── handle ───

describe('mageArmorHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        rangeValidation.rangeToFeet.mockReturnValue(0);
    });

    it('returns target selection popup excluding the caster, with attackerPos null off-map', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [
                { name: 'Ally1', type: 'player' },
                { name: PLAYER_NAME, type: 'player' },
                { name: 'Enemy1', type: 'npc' },
            ],
        });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'mage_armor_target_selection',
                name: 'Mage Armor',
                creatureTargets: ['Ally1', 'Enemy1'],
                range: 'Touch',
                rangeFt: 0,
                duration: '8 hours',
                attackerPos: null,
            },
        });
        expect(combatData.getCombatContext).toHaveBeenCalledWith(CAMPAIGN_NAME);
        expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('Touch');
    });

    it('passes custom range/duration through and defaults to Touch/8 hours when spell is missing', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [{ name: 'Ally1', type: 'player' }],
        });

        rangeValidation.rangeToFeet.mockReturnValueOnce(60);
        const custom = await handle(
            makeAction({ spell: { range: '60 feet', duration: '1 hour' } }),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
        );
        expect(custom.payload.range).toBe('60 feet');
        expect(custom.payload.rangeFt).toBe(60);
        expect(custom.payload.duration).toBe('1 hour');

        const bare = await handle(
            { name: 'Mage Armor', automation: { type: 'mage_armor' } },
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
        );
        expect(bare.payload.range).toBe('Touch');
        expect(bare.payload.duration).toBe('8 hours');
        expect(rangeValidation.rangeToFeet).toHaveBeenLastCalledWith('Touch');
    });

    it('includes attackerPos when mapName is provided', async () => {
        combatData.getCombatContext.mockReturnValue({
            creatures: [{ name: 'Ally1', type: 'player' }],
        });
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, MAP_NAME);

        expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(
            CAMPAIGN_NAME,
            MAP_NAME,
            PLAYER_NAME,
        );
    });

    it('returns automation_info popup when no combat context', async () => {
        combatData.getCombatContext.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('No combat context found');
        expect(result.payload.description).toContain('Mage Armor');
    });

    it('returns popup with empty creature targets when combat context has no creatures', async () => {
        combatData.getCombatContext.mockReturnValue({ creatures: [] });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('mage_armor_target_selection');
        expect(result.payload.creatureTargets).toEqual([]);
    });
});

// ─── applyMageArmor ───

describe('mageArmorHandler.applyMageArmor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns null with zero side effects when targets is empty, null, or not an array', async () => {
        for (const targets of [[], null, 'Ally1']) {
            expect(
                await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, targets),
            ).toBeNull();
        }

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('stamps the exact mage_armor buff on the target and returns exact info popup', async () => {
        emptyBuffsOnRead();

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1'],
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Mage Armor',
                description: '1 target(s) received Mage Armor from Mage Armor. Base AC becomes 13 + Dexterity modifier.',
            },
        });
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            CAMPAIGN_NAME,
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
    });

    it('target already wearing Mage Armor: no activeBuffs write, no expiration clock, popup still returned', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([MAGE_ARMOR_STAMP]);

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1'],
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('1 target(s)');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('applies the stamp to every target', async () => {
        emptyBuffsOnRead();

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(result.payload.description).toContain('2 target(s)');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally2',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
    });

    it('skips targets that already have Mage Armor mid-mixed-list', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                if (name === 'Ally1') return [MAGE_ARMOR_STAMP];
                return [];
            }
            return null;
        });

        const result = await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(result.payload.description).toContain('2 target(s)');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally2',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
    });

    it('replaces null or non-array activeBuffs reads with a clean [stamp] array', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                return name === 'Ally1' ? null : 'not-an-array';
            }
            return null;
        });

        await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally2',
            'activeBuffs',
            [MAGE_ARMOR_STAMP],
            CAMPAIGN_NAME,
        );
    });

    it('SP-074 D3: registers ONE owner-law addExpiration clock (4800 + until:rest — 8 hours × 600 rounds/hour at 1 round = 6 s, ≥24h? no: 8 h ⇒ ladder class rest) per stamped target', async () => {
        emptyBuffsOnRead();

        await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Mage Armor' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
    });

    it('SP-074 D3: custom durations encode ≥1min ⇒ finite+ladder-class / sub-minute rounds:N / unparseable stays undefined (duration-law flip)', async () => {
        emptyBuffsOnRead();

        await applyMageArmor(makeAction({ spell: { duration: '1 hour' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);
        expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(600);
        expect(expirations.addExpiration.mock.calls[0][0].until).toBe('rest');

        await applyMageArmor(makeAction({ spell: { duration: '10 minutes' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally2']);
        expect(expirations.addExpiration.mock.calls[1][0].rounds).toBe(100);
        expect(expirations.addExpiration.mock.calls[1][0].until).toBe('combat');

        await applyMageArmor(makeAction({ spell: { duration: '2 rounds' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally3']);
        expect(expirations.addExpiration.mock.calls[2][0].rounds).toBe(2);
        expect(expirations.addExpiration.mock.calls[2][0].until).toBeNull();

        await applyMageArmor(makeAction({ spell: { duration: 'special' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally4']);
        expect(expirations.addExpiration.mock.calls[3][0].rounds).toBeUndefined();
        expect(expirations.addExpiration.mock.calls[3][0].until).toBeUndefined();
    });

    it('posts an exact ability_use log entry for each target', async () => {
        emptyBuffsOnRead();

        await applyMageArmor(
            makeAction(),
            makePlayerStats(),
            CAMPAIGN_NAME,
            null,
            ['Ally1', 'Ally2'],
        );

        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Mage Armor',
            description: `${PLAYER_NAME} cast Mage Armor on Ally1. Target's base AC becomes 13 + Dexterity modifier.`,
        });
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Mage Armor',
            description: `${PLAYER_NAME} cast Mage Armor on Ally2. Target's base AC becomes 13 + Dexterity modifier.`,
        });
    });
});

// DURATION POLICY regression (fix#9 pattern, wardingBondHandler.test.js
// twin): feed the PRODUCED stamp through the REAL expirationQueue consumer —
// the owner-law remove_active_buff clock (1 round = 6 seconds: '8 hours' ⇒
// 4800 rounds) matures exactly at appliedRound + 4800 and ALSO drains at the
// sweep seam (whichever hits first wins).
describe('mageArmor owner-law finite+marker clock (duration-law regression)', () => {
    it('matures at appliedRound + 4800 (not before), SURVIVES newCombat, and drains at the short-rest seam', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        emptyBuffsOnRead();

        await applyMageArmor(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        const args = expirations.addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(4800);
        expect(args.until).toBe('rest');

        queue.addExpiration(args);
        const armed = runtimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: 'Ally1', expiryRounds: 4800, until: 'rest', expireOnCreatureName: null,
        });
        // The real combatData.getCurrentCombatRound falls back to round 1
        // with no combat summary (getCombatSummary is mocked here).
        expect(armed[0].appliedRound).toBe(1);

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(queue.processExpirationList(armed, 4800, PLAYER_NAME, CAMPAIGN_NAME, 'Ally1'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        const matured = queue.processExpirationList(armed, 4801, PLAYER_NAME, CAMPAIGN_NAME, 'Ally1');
        expect(matured.expiredCount).toBe(1);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([]);

        runtimeState.getRuntimeValue.mockImplementation((name, key) =>
            (name === PLAYER_NAME && key === 'pendingExpirations' ? armed : []));
        // Drain matrix (universal elapsed-time ladder, lane C): 8 h ⇒ 'rest'
        // class SURVIVES a new initiative roll / board clear, drains at a
        // rest (short or long — shortRest leg shown).
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'newCombat')).toBe(false);
        expect(queue.sweepCombatScopedExpirations({ campaignName: CAMPAIGN_NAME, ownerName: PLAYER_NAME })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName: CAMPAIGN_NAME, ownerName: PLAYER_NAME, seam: 'shortRest' })).toBe(1);
        expect(runtimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2]).toEqual([]);
    });
});
