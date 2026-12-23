// @maintained-by-ai 2026-10-15
// Unit tests for the Death Ward automation handler (popup builder, buff applier, active-check).
// Deterministic: only stable service boundaries are mocked (runtime store, log, combat summary,
// range parser, map resolver) and the handler is pure over them. Other suites (contextBuilder-sync,
// CharSummary, handlePlayerSaveDamage) mock this module — this file is the only direct coverage of
// its exports, so it stays self-contained and needs no churn when consumers change.
// Class A #1086 (owner adjudication 2026-12-22 — the #1062-fu3 pinned contract is RETIRED): the
// handler NEVER authors a duration — the disk row is the sole author (the retired `|| '8 hours'`
// literal was a Class A silent fabrication, removed on that ground — #1092/S16 book-verification
// CORRECTION: '8 hours' is in fact BOOK-TRUE for Death Ward in BOTH editions [2014 SRD + 2024 SRD
// 5.2.1: 8 hours, non-concentration, identical to Mage Armor], so the literal was never a
// book-error, only a fabrication).
// A missing/empty/non-string row duration REFUSES loudly (console.error + refusal row + popup,
// ZERO writes) at BOTH faces; the former "defaults to 8 hours" fabrication pins are flipped to
// refusal.
// S34/#1105 (Class C follow-on, SP-074 mageArmor twin): applyDeathWard ARMS the owner-duration-law
// expiration clock in the same pass as the buff stamp — '8 hours' ⇒ FINITE 4800 rounds +
// until:'rest' (≥1h <24h ladder rung: a short OR long rest drains it, an initiative roll never
// does); sub-minute "N rounds" stays finite no-marker; unparseable ⇒ NO clock (designed-immortal).
// The 0-HP intercept (deathWardService.checkDeathWard) stays the ONLY early consumer — the armed
// clock's remove_active_buff leg is an idempotent name filter against a consumed buff (coexistence
// pinned below + in the real-queue regression).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyDeathWard, isDeathWardActive } from './deathWardHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../../services/ui/logService.js';
import * as rangeValidation from '../../../../services/rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as combatData from '../../../../services/encounters/combatData.js';
import * as expirations from '../../../rules/effects/expirations.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    // Read by the real-queue seam regression below (real addExpiration
    // anchors appliedRound at the current round).
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

const PLAYER_NAME = 'Cleric1';
const CAMPAIGN_NAME = 'TestCampaign';

function makePlayerStats(overrides = {}) {
    return { name: PLAYER_NAME, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Death Ward',
        spell: {
            name: 'Death Ward',
            range: 'Touch',
            duration: '8 hours',
            ...overrides.spell,
        },
        automation: {
            type: 'death_ward',
            target: 'willing_creature',
            duration: '8 hours',
            casting_time: '1 action',
            range: 'Touch',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function emptyBuffs() {
    runtimeState.getRuntimeValue.mockImplementation((_charName, key) =>
        key === 'activeBuffs' ? [] : undefined);
}

// ─── handle ───

describe('deathWardHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Distinct non-zero value so the payload assertion proves rangeFt is plumbed
        // through from rangeToFeet, not a coincidental default.
        rangeValidation.rangeToFeet.mockReturnValue(5);
        targetResolver.resolveMapPositions.mockResolvedValue(null);
        combatData.getCombatSummary.mockReturnValue({ creatures: [] });
    });

    it('returns death_ward_target_selection popup with full payload', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [{ name: 'Cleric1' }, { name: 'Fighter1' }],
        });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, []);

        expect(result.type).toBe('popup');
        expect(result.payload).toEqual(expect.objectContaining({
            type: 'death_ward_target_selection',
            name: 'Death Ward',
            creatureTargets: ['Cleric1', 'Fighter1'],
            range: 'Touch',
            rangeFt: 5,
            duration: '8 hours',
            attackerPos: null,
        }));
        // No map supplied → positions are never resolved.
        expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
    });

    it('reads range and duration from the spell verbatim (healthy disk row)', async () => {
        const withSpell = await handle(
            makeAction({ spell: { range: '60 feet', duration: '1 minute' } }),
            makePlayerStats(), CAMPAIGN_NAME, null, [],
        );
        expect(withSpell.payload.range).toBe('60 feet');
        expect(withSpell.payload.duration).toBe('1 minute');
    });

    // Class A #1086 → S98/#1163 (FLIPPED pin — the retired `|| '8 hours'` tail
    // fabricated the duration for exactly these rows; owner adjudication
    // 2026-12-22: the literal was doubly wrong — book-wise Death Ward is
    // Concentration, up to 1 minute): a duration-less row refuses LOUD with
    // the honest popup (NO spend claim — POST-spend site: the W13=A "Nothing
    // spent." row would be a FALSE claim, #1119/#1157/#1163 doctrine); the
    // picker never carries a fabricated duration. Strongest form: addEntry NOT
    // called.
    it.each([
        { label: 'empty spell object', action: { name: 'Death Ward', spell: {} } },
        { label: 'absent spell object', action: { name: 'Death Ward' } },
        { label: 'null spell object', action: { name: 'Death Ward', spell: null } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null, []);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Death Ward',
                description: "Death Ward refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[deathWardHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
        // guard writes NOTHING (cast log AND refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // Class A #1092 (S16 — FLIPPED pin, the #1086 duration sibling): the
    // retired `|| 'Touch'` tail fabricated the range for exactly this row;
    // owner adjudication 2026-12-22: a duration-bearing row WITHOUT a range is
    // corrupt-only and REFUSES loudly (console.error + refusal row + popup,
    // ZERO writes) — the picker never carries a fabricated 'Touch'.
    it('refuses with zero writes when a duration-bearing row carries no range', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(
            { name: 'Death Ward', spell: { duration: '1 hour' } },
            makePlayerStats(), CAMPAIGN_NAME, null, [],
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Death Ward',
                description: "Death Ward refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[deathWardHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
            { duration: '1 hour' },
        );
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
            automationType: 'death_ward_refused',
            reason: 'range_missing',
        }));
        errSpy.mockRestore();
    });

    it('returns empty creatureTargets when combat summary is missing or has no creatures', async () => {
        for (const summary of [null, undefined, {}]) {
            combatData.getCombatSummary.mockReturnValue(summary);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, []);

            expect(result.payload.creatureTargets).toEqual([]);
        }
    });

    it('resolves and forwards attacker position when a map is supplied', async () => {
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 1, gridY: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map', []);

        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(CAMPAIGN_NAME, 'test-map', PLAYER_NAME);
        expect(result.payload.attackerPos).toEqual({ gridX: 1, gridY: 2 });

        // Resolver finding no position must not break the popup.
        targetResolver.resolveMapPositions.mockResolvedValue(null);

        const withoutPos = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map', []);

        expect(withoutPos.payload.attackerPos).toBeNull();
    });
});

// ─── applyDeathWard ───

describe('deathWardHandler.applyDeathWard', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        logService.addEntry.mockResolvedValue(undefined);
        emptyBuffs();
    });

    it('returns null for missing, empty, or non-array targetNames', async () => {
        for (const targetNames of [null, undefined, [], 'Fighter1']) {
            const result = await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, targetNames);

            expect(result).toBeNull();
        }
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('adds a death_ward buff to the target and returns automation_info popup', async () => {
        const result = await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Fighter1', 'activeBuffs', CAMPAIGN_NAME);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Fighter1',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'Death Ward',
                    effect: 'death_ward',
                    duration: '8 hours',
                    sourceCharacter: PLAYER_NAME,
                }),
            ]),
            CAMPAIGN_NAME,
        );
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Death Ward');
        expect(result.payload.description).toBe('Fighter1 gained Death Ward protection from Death Ward.');
    });

    it('logs an ability_use entry with exact description per target', async () => {
        await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1', 'Ranger1']);

        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        const logCalls = logService.addEntry.mock.calls;
        expect(logCalls[0][0]).toBe(CAMPAIGN_NAME);
        expect(logCalls[0][1]).toEqual({
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Death Ward',
            description: `${PLAYER_NAME} cast Death Ward on Fighter1. Target is protected from death.`,
        });
        expect(logCalls[1][1].description).toBe(`${PLAYER_NAME} cast Death Ward on Ranger1. Target is protected from death.`);
    });

    it('skips targets that already have Death Ward but still logs the cast', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'Fighter1' && key === 'activeBuffs') {
                return [{ name: 'Death Ward', effect: 'death_ward', sourceCharacter: 'OtherCleric' }];
            }
            return key === 'activeBuffs' ? [] : undefined;
        });

        const result = await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1', 'Ranger1']);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ranger1', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
        // SP-074 D3 twin: the already-buffed target registers NO second clock
        // in the same pass (mageArmorHandler mid-mixed-list twin).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith(
            expect.objectContaining({ targetName: 'Ranger1' }),
        );
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(result.payload.description).toContain('2 targets');
        expect(result.payload.description).toContain('Fighter1, Ranger1');
    });

    it('coerces null or non-array activeBuffs to a list before appending', async () => {
        for (const corrupt of [null, 'invalid', 0]) {
            runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
                key === 'activeBuffs' ? corrupt : undefined);

            const result = await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

            expect(result.type).toBe('popup');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Fighter1',
                'activeBuffs',
                [expect.objectContaining({ name: 'Death Ward', effect: 'death_ward' })],
                CAMPAIGN_NAME,
            );
            runtimeState.setRuntimeValue.mockClear();
        }
    });

    it('carries the validated spell duration onto the buff row (healthy row)', async () => {
        await applyDeathWard(
            makeAction({ spell: { duration: '1 hour' } }),
            makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1'],
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Fighter1',
            'activeBuffs',
            expect.arrayContaining([expect.objectContaining({ duration: '1 hour' })]),
            CAMPAIGN_NAME,
        );
    });

    // S34/#1105 (SP-074 D3 twin — mageArmorHandler's exact armed-row pin):
    // ONE addExpiration clock registered in the same pass as the buff stamp.
    // Owner duration law: '8 hours' ⇒ 4800 rounds (8×600 at 1 round = 6 s) +
    // until:'rest' (≥1 h <24 h ladder rung).
    it('SP-074 D3 twin: registers ONE owner-law addExpiration clock (4800 + until:rest) per stamped target', async () => {
        emptyBuffs();

        await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Fighter1',
            effects: [{ type: 'remove_active_buff', buffName: 'Death Ward' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
    });

    // mageArmorHandler passthrough twin: the handler delegates the clock class
    // to the owner-law parsers instead of hardcoding '8 hours'.
    it('spell duration flows to the armed row: ≥1min ⇒ parser finite+ladder class / sub-minute ⇒ finite no-marker / unparseable ⇒ NO clock (designed-immortal)', async () => {
        emptyBuffs();

        // Passthrough proof: a non-default spell duration reaches the clock —
        // the exact 100/'combat' encoding is zoneDurationClock.test.js's pin;
        // here it proves the handler delegates instead of hardcoding.
        await applyDeathWard(makeAction({ spell: { duration: '10 minutes' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);
        expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(100);
        expect(expirations.addExpiration.mock.calls[0][0].until).toBe('combat');

        // Sub-minute "N rounds" stays a FINITE no-marker clock (owner law).
        await applyDeathWard(makeAction({ spell: { duration: '2 rounds' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter2']);
        expect(expirations.addExpiration.mock.calls[1][0].rounds).toBe(2);
        expect(expirations.addExpiration.mock.calls[1][0].until).toBeNull();

        // Unparseable ⇒ NO clock armed (designed-immortal dead-hold ruling,
        // backlog :367 / fixpass#30): the no-arm shape writes NOTHING. The
        // buff itself still lands (manual removal or the 0-HP intercept ends it).
        await applyDeathWard(makeAction({ spell: { duration: 'special' } }), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter3']);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Fighter3', 'activeBuffs', [expect.objectContaining({ name: 'Death Ward', duration: 'special' })], CAMPAIGN_NAME);
    });

    // Class A #1086 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired
    // `|| '8 hours'` tail launders the fabrication into the buff row).
    it('refuses with zero writes when the spell row carries no duration', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyDeathWard({ name: 'Death Ward' }, makePlayerStats(), CAMPAIGN_NAME, null, ['Ranger1']);

        expect(result.payload.description).toBe("Death Ward refused: the spell row's duration could not be resolved — zero writes.");
        expect(errSpy).toHaveBeenCalledWith(
            '[deathWardHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // The refused cast arms NO expiry clock (mageArmorHandler refusal twin).
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // Post-spend site (the confirm lane pays BEFORE applyFn): the false
        // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
        // refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

// ─── isDeathWardActive ───

describe('deathWardHandler.isDeathWardActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns true when a Death Ward / death_ward buff is active', () => {
        runtimeState.getRuntimeValue.mockReturnValue([
            { name: 'Mage Armor', effect: 'mage_armor' },
            { name: 'Death Ward', effect: 'death_ward', duration: '8 hours' },
        ]);

        expect(isDeathWardActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'activeBuffs', CAMPAIGN_NAME);
    });

    it('requires both name AND effect to match', () => {
        runtimeState.getRuntimeValue.mockReturnValue([
            { name: 'Death Ward', effect: 'shield_of_faith' },
            { name: 'Some Other Buff', effect: 'death_ward' },
        ]);

        expect(isDeathWardActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
    });

    it('returns false for empty, missing, or malformed buff lists', () => {
        for (const stored of [[], null, undefined, 'invalid', [{ name: 'Mage Armor', effect: 'mage_armor' }]]) {
            runtimeState.getRuntimeValue.mockReturnValue(stored);

            expect(isDeathWardActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
        }
    });
});

// S34/#1105 DURATION POLICY regression (barkskinHandler producer→consumer
// twin; the queue SEMANTICS of the class ladder itself are canonically owned
// by rules/effects/expirationQueue.test.js — this proves the PRODUCED Death
// Ward stamp rides the real consumer): '8 hours' ⇒ 4800 rounds, class 'rest'
// matures exactly at appliedRound + 4800, SURVIVES a new initiative roll, and
// drains at BOTH rest seams (universal elapsed-time ladder, lane C).
describe('deathWard owner-law finite+marker clock (duration-law regression)', () => {
    it('matures at appliedRound + 4800 (not before), SURVIVES newCombat, and drains at the short- AND long-rest seams', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        // Fresh array PER READ (a shared mockReturnValue([]) instance would
        // let the handler's buffs.push bleed into the queue's own read).
        runtimeState.getRuntimeValue.mockImplementation(() => []);

        await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

        const args = expirations.addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(4800);
        expect(args.until).toBe('rest');

        // Producer args feed the real queue (runtime store mocked;
        // getCurrentCombatRound mock anchors appliedRound at 1).
        queue.addExpiration(args);
        const armed = runtimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: 'Fighter1', appliedRound: 1, expiryRounds: 4800, until: 'rest', expireOnCreatureName: null,
        });

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // 1 + 4800 = 4801 is the maturity seam: round 4800 is still armed.
        expect(queue.processExpirationList(armed, 4800, PLAYER_NAME, CAMPAIGN_NAME, 'Fighter1'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(spy).not.toHaveBeenCalled();

        // The round seam matures the finite clock exactly at 4801.
        const matured = queue.processExpirationList(armed, 4801, PLAYER_NAME, CAMPAIGN_NAME, 'Fighter1');
        expect(matured.expiredCount).toBe(1);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([]);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        runtimeState.getRuntimeValue.mockImplementation((name, key) =>
            (name === PLAYER_NAME && key === 'pendingExpirations' ? armed : []));
        // Drain matrix (universal elapsed-time ladder, lane C): 'rest' class
        // SURVIVES a new initiative roll / board clear, drains at a rest.
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'newCombat')).toBe(false);
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'shortRest')).toBe(true);
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'longRest')).toBe(true);
        expect(queue.sweepCombatScopedExpirations({ campaignName: CAMPAIGN_NAME, ownerName: PLAYER_NAME })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName: CAMPAIGN_NAME, ownerName: PLAYER_NAME, seam: 'shortRest' })).toBe(1);
        expect(queue.sweepCombatScopedExpirations({ campaignName: CAMPAIGN_NAME, ownerName: PLAYER_NAME, seam: 'longRest' })).toBe(1);
        expect(runtimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2]).toEqual([]);
    });

    // Coexistence with the 0-HP intercept (deathWardService.checkDeathWard —
    // the ONLY early consumer; its consume-the-buff leg stays pinned in
    // deathWardService.test.js): the clock NEVER eats the buff before its
    // seam, the maturing remove_active_buff leg consumes the stamp by name,
    // and a lingering clock over an ALREADY-consumed buff is the idempotent
    // same-list write (no throw, no resurrection).
    it('coexists with the 0-HP intercept: no early eat, seam consumes the stamp, consumed-buff leg is benign', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        runtimeState.getRuntimeValue.mockImplementation(() => []);

        await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);
        const args = expirations.addExpiration.mock.calls[0][0];
        queue.addExpiration(args);
        const armed = runtimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2];

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // Live stamp on the target (the buff is alive at the ceiling).
        const LIVE_STAMP = { name: 'Death Ward', effect: 'death_ward', duration: '8 hours', sourceCharacter: PLAYER_NAME };
        runtimeState.getRuntimeValue.mockImplementation((name, key) =>
            (name === 'Fighter1' && key === 'activeBuffs' ? [LIVE_STAMP] : []));
        runtimeState.setRuntimeValue.mockClear();

        // Round 4800: still armed — the clock does NOT eat the buff early.
        expect(queue.processExpirationList(armed, 4800, PLAYER_NAME, CAMPAIGN_NAME, 'Fighter1'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

        // Round 4801 = appliedRound + 4800: the ceiling seam fires — the
        // remove_active_buff leg consumes the stamp by name.
        const matured = queue.processExpirationList(armed, 4801, PLAYER_NAME, CAMPAIGN_NAME, 'Fighter1');
        expect(matured.expiredCount).toBe(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Fighter1', 'activeBuffs', [], CAMPAIGN_NAME);
        expect(spy).not.toHaveBeenCalled();

        // Intercept-consumed state (the buff already gone — the 0-HP intercept
        // lane): the lingering clock's leg writes the same empty list back —
        // harmless, nothing resurrected.
        runtimeState.getRuntimeValue.mockImplementation(() => []);
        runtimeState.setRuntimeValue.mockClear();
        const afterConsumed = queue.processExpirationList(armed, 4801, PLAYER_NAME, CAMPAIGN_NAME, 'Fighter1');
        expect(afterConsumed.expiredCount).toBe(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Fighter1', 'activeBuffs', [], CAMPAIGN_NAME);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard, Death Ward's own consumption
// path: the 0-HP intercept (deathWardService.checkDeathWard) / manual removal
// consumes the buff and the clock entry rides on; a re-cast arms a SECOND
// clock and the older one matures first — stripping the fresh buff. The fix:
// drop the (buff, target) entry BEFORE arming (the foresight re-grant-hygiene
// shape). Ruling pins: re-grant after early consumption → exactly ONE live
// clock; FULL duration on the fresh arm; foreign (other buff name) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (the #1105 coexistence trace holds — the idempotent leg is untouched).
describe('deathWardHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption (0-HP intercept / manual removal): the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (intercept/manual removal),
        // but the first cast's clock still rides the caster's store.
        const OLD_CLOCK = { target: 'Fighter1', effects: [{ type: 'remove_active_buff', buffName: 'Death Ward' }], appliedRound: 1, expiryRounds: 4800, until: 'rest', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ranger1', effects: [{ type: 'remove_active_buff', buffName: 'Death Ward' }], appliedRound: 2, expiryRounds: 4800, until: 'rest', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Fighter1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === PLAYER_NAME) return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            PLAYER_NAME, 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], CAMPAIGN_NAME);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration
        // (owner law: '8 hours' ⇒ 4800 rounds + 'rest' ladder class).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Fighter1',
            effects: [{ type: 'remove_active_buff', buffName: 'Death Ward' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 4800,
            until: 'rest',
        });
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            runtimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === PLAYER_NAME) return stored;
                return [];
            });

            await applyDeathWard(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Fighter1']);

            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                PLAYER_NAME, 'pendingExpirations', expect.any(Array), CAMPAIGN_NAME);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});
