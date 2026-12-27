// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:13:08
// Shield of Faith handler contract: target-selection popup shape, +2 AC buff
// registration into activeBuffs (fresh / already-shielded skip / append onto
// pre-existing lists), per-target expiration + log, and the pure activeBuffs
// predicates (isShieldOfFaithActive / getShieldOfFaithBonus, including the
// acBonus||2 falsy fallback). Class A #1078 (the #1062 duration sibling): the
// retired `spell.duration || 'Concentration, up to 10 minutes'` fabrication is
// DELETED — both faces refuse LOUD with zero writes when the spell row carries
// no duration (the disk rows author it on BOTH rulesets); the former
// "defaults duration when spell is missing" pins are FLIPPED to refusal pins
// below. The real clauseDurationClock law parser runs unmocked, so the
// {rounds:100, until:'combat'} backstop clock is verified end-to-end. AC
// application on the attack lane lives in loggedDiceRollUtils
// (getShieldOfFaithAcBonus); the selection popup is consumed by the spell
// overlay / CharSheet, which mock this module rather than re-testing it.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyShieldOfFaith, isShieldOfFaithActive, getShieldOfFaithBonus } from '../shieldOfFaithHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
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
    KEY: 'pendingExpirations',
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

const CAMPAIGN_NAME = 'test-campaign';
const PLAYER_NAME = 'Cleric1';
const DEFAULT_DURATION = 'Concentration, up to 10 minutes';
const SOF_BUFF = { name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 2, duration: DEFAULT_DURATION, sourceCharacter: PLAYER_NAME };

function makePlayerStats(overrides = {}) {
    return { name: PLAYER_NAME, level: 5, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Shield of Faith',
        spell: { range: '60 feet', duration: DEFAULT_DURATION, ...overrides.spell },
        ...overrides,
    };
}

// ─── handle ───

describe('shieldOfFaithHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        rangeValidation.rangeToFeet.mockReturnValue(60);
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Enemy1' }] });
        targetResolver.resolveMapPositions.mockResolvedValue(null);
    });

    it('returns the full target-selection popup and skips map resolution when mapName is absent', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [{ name: 'Ally1' }, { name: PLAYER_NAME }, { name: 'Enemy1' }],
        });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, []);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'shield_of_faith_target_selection',
                name: 'Shield of Faith',
                creatureTargets: ['Ally1', PLAYER_NAME, 'Enemy1'],
                range: '60 feet',
                rangeFt: 60,
                duration: DEFAULT_DURATION,
                attackerPos: null,
            },
        });
        expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
    });

    it('threads spell.range through rangeToFeet and passes the authored duration through verbatim', async () => {
        rangeValidation.rangeToFeet.mockReturnValue(45);

        const result = await handle(makeAction({ spell: { range: 'Touched-by-a-glove', duration: '1 minute' } }), makePlayerStats(), CAMPAIGN_NAME, null, []);
        expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('Touched-by-a-glove');
        expect(result.payload.range).toBe('Touched-by-a-glove');
        expect(result.payload.duration).toBe('1 minute');
        expect(result.payload.rangeFt).toBe(45); // whatever rangeToFeet produces, never hardcoded
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired `|| 'Concentration,
    // up to 10 minutes'` tail fabricated the duration for exactly these rows):
    // a spell-less / duration-less row refuses LOUD with the honest popup (NO
    // spend claim — POST-spend site on BOTH legs: the W13=A "Nothing spent."
    // row would be a FALSE claim, #1119/#1157/#1163 doctrine), and the
    // fabricated duration never reaches the picker. Strongest form: addEntry
    // NOT called.
    // Two cases cover the two guard branches: absent spell (normalized to {}
    // by `action.spell || {}`) and a blank-string duration. Null/empty spell
    // objects normalize to the identical path and were trimmed as redundant.
    it.each([
        { label: 'spell object is absent', action: { name: 'Shield of Faith' } },
        { label: 'duration is blank', action: { name: 'Shield of Faith', spell: { range: '60 feet', duration: '   ' } } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null, []);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Shield of Faith',
                description: "Shield of Faith refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[shieldOfFaithHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
        // guard writes NOTHING (cast log AND refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('resolves attackerPos when mapName is provided, null when unresolved', async () => {
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 1, gridY: 2 } });
        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map', []);
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(CAMPAIGN_NAME, 'test-map', PLAYER_NAME);
        expect(result.payload.attackerPos).toEqual({ gridX: 1, gridY: 2 });

        targetResolver.resolveMapPositions.mockResolvedValue(null);
        const unresolved = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map', []);
        expect(unresolved.payload.attackerPos).toBeNull();
    });

    it('returns empty creatureTargets when combat summary is missing or has no creatures', async () => {
        for (const summary of [null, {}]) {
            combatData.getCombatSummary.mockReturnValue(summary);
            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, []);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('shield_of_faith_target_selection');
            expect(result.payload.creatureTargets).toEqual([]);
        }
    });
});

// ─── applyShieldOfFaith ───

describe('shieldOfFaithHandler.applyShieldOfFaith', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        logService.addEntry.mockResolvedValue(undefined);
    });

    it('returns null for null, empty, or non-array targetNames with no side effects', async () => {
        for (const targetNames of [null, [], 'Ally1']) {
            expect(await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, targetNames)).toBeNull();
        }
        expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('registers buff, expiration, and log for a fresh single target', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([]);

        const result = await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Shield of Faith',
                description: 'Ally1 gained +2 AC from Shield of Faith.',
            },
        });
        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', CAMPAIGN_NAME);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', [SOF_BUFF], CAMPAIGN_NAME);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Shield of Faith' }],
            campaignName: CAMPAIGN_NAME,
            // G2 D1=B: authored 'Concentration, up to 10 minutes' ⇒ {100,'combat'}
            // (real clauseDurationClock output — the parser is not mocked).
            rounds: 100,
            until: 'combat',
        });
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
            type: 'ability_use',
            characterName: PLAYER_NAME,
            abilityName: 'Shield of Faith',
            description: `${PLAYER_NAME} cast Shield of Faith on Ally1. Target's AC increases by 2.`,
        });
    });

    it('applies to each fresh target, skips those already shielded, expires and logs every target', async () => {
        runtimeState.getRuntimeValue.mockImplementation((name) =>
            name === 'Ally1' ? [{ name: 'Shield of Faith', effect: 'shield_of_faith' }] : []);

        const result = await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1', 'Ally2', 'Ally3']);

        expect(result.payload.description).toBe('3 targets gained +2 AC from Shield of Faith: Ally1, Ally2, Ally3.');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally2', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ally3', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(3);
        expect(logService.addEntry).toHaveBeenCalledTimes(3);
        expect(logService.addEntry.mock.calls.map(([, e]) => e.description)).toEqual([
            `${PLAYER_NAME} cast Shield of Faith on Ally1. Target's AC increases by 2.`,
            `${PLAYER_NAME} cast Shield of Faith on Ally2. Target's AC increases by 2.`,
            `${PLAYER_NAME} cast Shield of Faith on Ally3. Target's AC increases by 2.`,
        ]);
    });

    // The null-stored case was trimmed: it writes the identical [SOF_BUFF]
    // registration the fresh-single-target test above already pins exactly.
    it('appends to pre-existing activeBuffs, preserving the stored rows and the disk-authored duration', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([{ name: 'Bless', effect: 'bless' }]);
        // The action carries the disk row (duration authored on BOTH
        // rulesets) — the buff stamp carries it verbatim.
        await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1', 'activeBuffs', [{ name: 'Bless', effect: 'bless' }, SOF_BUFF], CAMPAIGN_NAME);
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired fabrication launders
    // the duration into the buff row + backstop clock for exactly these rows):
    // the apply face refuses LOUD with ZERO writes on a duration-less row.
    it('refuses with zero writes when the spell row carries no duration', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyShieldOfFaith({ name: 'Shield of Faith' }, makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        expect(result.payload.description).toBe("Shield of Faith refused: the spell row's duration could not be resolved — zero writes.");
        expect(errSpy).toHaveBeenCalledWith(
            '[shieldOfFaithHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // Post-spend site (the CharSheet modal lane re-threads the
        // ALREADY-VALIDATED popupHtml.duration after the metamagic pay): the
        // false "Nothing spent." W13=A row is GONE — ZERO log rows (cast log
        // AND refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

// ─── isShieldOfFaithActive ───

describe('shieldOfFaithHandler.isShieldOfFaithActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('is true only when a stored buff matches BOTH name and effect', () => {
        const cases = [
            [[{ name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 2 }], true],
            [[{ name: 'Mage Armor', effect: 'mage_armor' }, { name: 'Shield of Faith', effect: 'shield_of_faith' }, { name: 'Bless', effect: 'bless' }], true],
            [null, false],
            [[], false],
            ['not-an-array', false],
            [[{ name: 'Shield of Faith', effect: 'something_else' }], false],
            [[{ name: 'Some Other Buff', effect: 'shield_of_faith' }], false],
        ];

        for (const [stored, expected] of cases) {
            runtimeState.getRuntimeValue.mockReturnValue(stored);
            expect(isShieldOfFaithActive('Ally1', CAMPAIGN_NAME)).toBe(expected);
        }
    });
});

// ─── getShieldOfFaithBonus ───

describe('shieldOfFaithHandler.getShieldOfFaithBonus', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns the matching buff acBonus with the ||2 falsy fallback, else 0', () => {
        const cases = [
            [[{ name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 2 }], 2],
            [[{ name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 5 }], 5],
            [[{ name: 'Mage Armor', effect: 'mage_armor' }, { name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 3 }, { name: 'Bless', effect: 'bless' }], 3],
            [[{ name: 'Shield of Faith', effect: 'shield_of_faith' }], 2], // acBonus absent ⇒ fallback
            [[{ name: 'Shield of Faith', effect: 'shield_of_faith', acBonus: 0 }], 2], // falsy ⇒ fallback
            [null, 0],
            [[], 0],
            ['not-an-array', 0],
            [[{ name: 'Shield of Faith', effect: 'something_else' }], 0],
            [[{ name: 'Some Other Buff', effect: 'shield_of_faith' }], 0],
        ];

        for (const [stored, expected] of cases) {
            runtimeState.getRuntimeValue.mockReturnValue(stored);
            expect(getShieldOfFaithBonus('Ally1', CAMPAIGN_NAME)).toBe(expected);
        }
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast arms a
// SECOND clock and the older one matures first — stripping the fresh buff. The
// fix: drop the (buff, target) entry BEFORE arming (the foresight re-grant-
// hygiene shape). This lane arms its clock on EVERY cast (the buff stamp is the
// skip-if-exists face), so the drop rides the arm unconditionally — one live
// clock per (buff, target) at all times, never a stacked twin (the
// tricksterBlessingClock 6.6(2) doctrine). Ruling pins: re-grant after early
// consumption → exactly ONE live clock; FULL duration ({100,'combat'} — the
// real clauseDurationClock runs unmocked above); foreign (other buff name) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (idempotent).
describe('shieldOfFaithHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's clock still rides the caster's pendingExpirations.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Shield of Faith' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Shield of Faith' }], appliedRound: 2, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === PLAYER_NAME) return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            PLAYER_NAME, 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], CAMPAIGN_NAME);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration.
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER_NAME,
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Shield of Faith' }],
            campaignName: CAMPAIGN_NAME,
            rounds: 100,
            until: 'combat',
        });
    });

    it('buff ALIVE re-cast (per-cast arm lane): the live clock is re-anchored via drop-then-arm — still exactly ONE clock, no buff rewrite, never a stacked twin', async () => {
        const LIVE_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Shield of Faith' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === PLAYER_NAME) return [LIVE_CLOCK];
            if (key === 'activeBuffs' && name === 'Ally1') return [SOF_BUFF];
            return [];
        });

        await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

        // The old clock is dropped (kept list empty) and the fresh one arms —
        // ONE clock survives the re-cast, anchored at the fresh arm.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            PLAYER_NAME, 'pendingExpirations', [], CAMPAIGN_NAME);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        // The skip-if-exists buff face is untouched: no buff rewrite.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            runtimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === PLAYER_NAME) return stored;
                return [];
            });

            await applyShieldOfFaith(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                PLAYER_NAME, 'pendingExpirations', expect.any(Array), CAMPAIGN_NAME);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});