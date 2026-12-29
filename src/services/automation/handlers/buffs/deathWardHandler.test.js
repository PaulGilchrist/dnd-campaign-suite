// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// Unit tests for the Death Ward automation handler (popup builder, buff applier, active-check).
// Deterministic: only stable service boundaries are mocked (runtime store, log, combat summary,
// range parser, map resolver, expiry registrar) and the handler is pure over them. Other suites
// (contextBuilder-sync, CharSummary, handlePlayerSaveDamage) mock this module — this file is the
// only direct coverage of its exports, so it stays self-contained and needs no churn when
// consumers change.
//
// PRODUCER-SIDE contract pinned here (owner adjudication 2026-12-22 — the handler NEVER authors a
// duration; the disk row is the sole author. Book-verified: '8 hours' IS BOOK-TRUE for Death Ward
// in BOTH editions — 2014 SRD + 2024 SRD 5.2.1, non-concentration, identical to Mage Armor — so
// the retired `|| '8 hours'` / `|| 'Touch'` fallback tails were pure fabrications, now flipped to
// loud refusals):
//   • handle(): validate-first refusals — a missing/empty/non-string row duration OR range refuses
//     LOUD (console.error + honest popup, ZERO writes); the picker never carries a fabricated value.
//   • applyDeathWard(): buff stamp (name/effect/duration/sourceCharacter) + per-target ability_use
//     log + skip-if-exists; the owner-law expiry clock args are pinned EXACTLY ('8 hours' ⇒ 4800
//     rounds + until:'rest' ladder rung; parser delegation for other durations; unparseable ⇒ NO
//     clock, buff still lands); S73 clock-replace-on-stamp drop leg.
// Queue-MACHINE behavior (sweep-ladder seam matrix, count maturity, remove_active_buff
// consumption) is owned by rules/effects/expirationQueue.test.js, clearExpirationEffects.test.js
// and addExpiration.test.js — this file pins only the PRODUCED args, never re-verifies the queue.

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
    // Module-graph requirement only: the real zoneDurationClock (imported by the
    // handler for clauseDurationRounds/clauseDurationClock) imports this too;
    // the handler itself never calls it.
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
    // 2026-12-22): a duration-less row refuses LOUD with the honest popup
    // (NO spend claim — POST-spend site: the W13=A "Nothing spent." row would
    // be a FALSE claim, #1119/#1157/#1163 doctrine); the picker never carries
    // a fabricated duration. Strongest form: addEntry NOT called.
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
    // corrupt-only and REFUSES loudly (console.error + popup, ZERO writes, NO
    // refusal row — Class C W13-A alignment, owner ruling 2026-12-29: the
    // 'range_missing' machine token retired with the row) — the picker never
    // carries a fabricated 'Touch'.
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
        // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
        // refusal row — console-only, NO death_ward_refused row (owner ruling
        // 2026-12-29; the 'range_missing' machine token retired with the row).
        expect(logService.addEntry).not.toHaveBeenCalled();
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
    // to the owner-law parsers instead of hardcoding '8 hours'. (The exact
    // 100/'combat' and sub-minute encodings are zoneDurationClock.test.js's
    // pins; here each leg proves the handler's branch reaches the clock.)
    it('spell duration flows to the armed row: ≥1min ⇒ parser finite+ladder class / sub-minute ⇒ finite no-marker / unparseable ⇒ NO clock (designed-immortal)', async () => {
        // Passthrough proof: a non-default spell duration reaches the clock —
        // the handler delegates instead of hardcoding.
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

    // True ONLY for a buff whose name AND effect both match; name/effect
    // matches split across two entries must NOT cross-match; malformed stores
    // are false. The store read is pinned on every case (character's
    // 'activeBuffs' key).
    it.each([
        { label: 'a matching buff among others', stored: [{ name: 'Mage Armor', effect: 'mage_armor' }, { name: 'Death Ward', effect: 'death_ward', duration: '8 hours' }], expected: true },
        { label: 'name and effect split across entries (no cross-match)', stored: [{ name: 'Death Ward', effect: 'shield_of_faith' }, { name: 'Some Other Buff', effect: 'death_ward' }], expected: false },
        { label: 'an empty list', stored: [], expected: false },
        { label: 'a null store', stored: null, expected: false },
        { label: 'an undefined store', stored: undefined, expected: false },
        { label: 'a malformed (non-array) store', stored: 'invalid', expected: false },
        { label: 'a non-matching buff', stored: [{ name: 'Mage Armor', effect: 'mage_armor' }], expected: false },
    ])('returns $expected for $label', ({ stored, expected }) => {
        runtimeState.getRuntimeValue.mockReturnValue(stored);

        expect(isDeathWardActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(expected);
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'activeBuffs', CAMPAIGN_NAME);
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
// no-op, the arm proceeds regardless.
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