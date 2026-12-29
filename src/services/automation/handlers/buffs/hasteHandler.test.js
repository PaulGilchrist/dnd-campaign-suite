// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:56:15
//
// Unit tests for the Haste automation handler (./hasteHandler.js) — the SOLE
// coverage of the dedicated Haste spell lane (buffHandler.advanced-effects.test.js
// explicitly defers it here). Fully deterministic: the runtime store, combat
// summary, log service, map-position resolver, range validation, and the
// expiration boundary (addExpiration) are mocked. The shared backstop-clock
// emitter (common/buffBackstopClock.js + zoneDurationClock.js) runs FOR REAL,
// so the clock assertions pin the true {rounds, until} shape derived from the
// authored duration text. What this suite pins:
//   - handle()        → haste_target_selection popup payload (spell-row fields
//     verbatim — no fabricated defaults), map attackerPos, corrupt-row refusals
//     (loud + zero writes)
//   - applyHaste()    → buff write, DEX save advantage, expiration clock,
//     ability_use logging; re-application to an already-hasted target is a
//     NO-OP (triage #15 re-application family): no advantage re-increment, no
//     backstop-clock re-arm, no log row, no "gained" claim — honest no-effect
//     popup
//   - isHasteActive() → stored-buff lookup (name AND effect must match)
//   - S73 clock-replace-on-stamp → a lingering (buff, target) clock is dropped
//     BEFORE the fresh arm; sibling-target + foreign-buff clocks survive
//     byte-identical; no lingering entry ⇒ zero-write no-op
// If the handler's output contract changes, update this file alongside it.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyHaste, isHasteActive } from './hasteHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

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

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

beforeEach(() => {
    // resetAllMocks (not clearAllMocks) so mockImplementation never leaks
    // between tests; re-stub the values the handler depends on by default.
    vi.resetAllMocks();
    addEntry.mockResolvedValue(undefined); // handler calls .catch() on this
    rangeToFeet.mockReturnValue(30);
});

function makePlayerStats(overrides = {}) {
    return {
        name: 'Wizard1',
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Haste',
        spell: { range: '30 feet', duration: 'Concentration, up to 1 minute', ...overrides.spell },
        ...overrides,
    };
}

/** Fresh target: no buffs, empty conditionEffects. */
function mockFreshTarget() {
    getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return [];
        if (key === 'conditionEffects') return {};
        return null;
    });
}

function buffsWritesFor(targetName) {
    return setRuntimeValue.mock.calls.filter(
        (c) => c[0] === targetName && c[1] === 'activeBuffs',
    );
}

// ─── handle ───

describe('hasteHandler.handle', () => {
    // Non-default fixture values on purpose: any hardcoded field in the payload
    // (the retired `spell.range || '30 feet'` / `spell.duration || …` fabrications)
    // would show up here instead of the row's own values.
    it('surfaces the spell row verbatim in the picker payload (no fabricated fields)', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: 'Ally1' }, { name: 'Wizard1' }, { name: 'Enemy1' }],
        });
        rangeToFeet.mockReturnValue(60);

        const action = { name: 'Custom Haste', spell: { range: '60 feet', duration: '10 minutes' } };
        const result = await handle(action, makePlayerStats(), CAMPAIGN, null, []);

        expect(rangeToFeet).toHaveBeenCalledWith('60 feet');
        expect(getCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
        expect(resolveMapPositions).not.toHaveBeenCalled();
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'haste_target_selection',
                name: 'Custom Haste',
                creatureTargets: ['Ally1', 'Wizard1', 'Enemy1'],
                range: '60 feet',
                rangeFt: 60,
                duration: '10 minutes',
                attackerPos: null,
            },
        });
    });

    // The null-summary face is the only branch with a guard behind it
    // (combatSummary?.creatures || []); an empty creatures array maps to []
    // trivially and needs no pin of its own.
    it('returns an empty creature list when no combat summary is available', async () => {
        getCombatSummary.mockReturnValue(null);
        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null, []);
        expect(result.payload.creatureTargets).toEqual([]);
    });

    // The map-name-null face (resolver never called) is pinned in the
    // full-payload test above; this test pins the resolver call + the
    // `positions?.attackerPos || null` fallback when it returns no position.
    it('resolves attacker position from the map and falls back to null when none is returned', async () => {
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Enemy1' }] });
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 1, gridY: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP, []);

        expect(resolveMapPositions).toHaveBeenCalledWith(CAMPAIGN, MAP, 'Wizard1');
        expect(result.payload.attackerPos).toEqual({ gridX: 1, gridY: 2 });

        resolveMapPositions.mockResolvedValue({});
        const noPos = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP, []);
        expect(noPos.payload.attackerPos).toBeNull();
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired `|| 'Concentration,
    // up to 1 minute'` tail fabricated the duration for exactly these rows): a
    // duration-less row refuses LOUD with the honest popup (NO spend claim —
    // POST-spend site: the W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine). Strongest form: addEntry NOT called.
    it('refuses with zero writes when the spell row carries no duration', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle({ name: 'Haste' }, makePlayerStats(), CAMPAIGN, null, []);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Haste',
                description: "Haste refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[hasteHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
        // guard writes NOTHING (cast log AND refusal log both absent).
        expect(addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2): the
    // retired `spell.range || '30 feet'` tail is DELETED — a missing/blank
    // range refuses LOUD with the refusal popup + loud console.error (both
    // disk rows author top-level '30 feet', so this face only ever fired on
    // corrupt rows). Class C W13-A alignment (owner ruling 2026-12-29):
    // developer data-hole guard — console-only, NO haste_refused row (the
    // 'range_missing' machine token retired with the row).
    it.each([
        { label: 'range is missing', action: { name: 'Haste', spell: { duration: 'Concentration, up to 1 minute' } } },
        { label: 'range is blank', action: { name: 'Haste', spell: { range: '  ', duration: 'Concentration, up to 1 minute' } } },
    ])('refuses with zero writes when the $label (Class A #1115 — the fabricated 30-feet tail is DELETED)', async ({ action }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(action, makePlayerStats(), CAMPAIGN, null, []);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Haste',
                description: "Haste refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[hasteHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):',
            action.spell,
        );
        // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
        // refusal row — console-only, NO haste_refused row (owner ruling
        // 2026-12-29; the 'range_missing' machine token retired with the row).
        expect(addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

// ─── applyHaste ───

describe('hasteHandler.applyHaste', () => {
    it('returns null without side effects for missing, empty, or non-array targetNames', async () => {
        const action = makeAction();

        expect(await applyHaste(action, makePlayerStats(), CAMPAIGN, null, null)).toBeNull();
        expect(await applyHaste(action, makePlayerStats(), CAMPAIGN, null, [])).toBeNull();
        expect(await applyHaste(action, makePlayerStats(), CAMPAIGN, null, 'Ally1')).toBeNull();

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('writes the Haste buff to activeBuffs and returns an info popup', async () => {
        mockFreshTarget();

        const result = await applyHaste(
            makeAction(), makePlayerStats({ name: 'CasterOne' }), CAMPAIGN, null, ['Ally1'],
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Haste');
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'Haste',
                    effect: 'haste',
                    duration: 'Concentration, up to 1 minute',
                    sourceCharacter: 'CasterOne',
                }),
            ]),
            CAMPAIGN,
        );
    });

    it('names the caster action and targets in single- and multi-target descriptions', async () => {
        mockFreshTarget();

        // The fixture carries the honest disk row (duration authored) — the
        // description wording is this test's subject, not the retired duration
        // fallback (the corrupt face refuses — pinned below).
        const single = await applyHaste(
            { name: 'Enhanced Haste', spell: { range: '30 feet', duration: 'Concentration, up to 1 minute' } },
            makePlayerStats({ name: 'CasterOne' }), CAMPAIGN, null, ['Solo1'],
        );
        expect(single.payload.description).toBe('Solo1 gained Haste from Enhanced Haste.');

        const multi = await applyHaste(
            makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1', 'Ally2', 'Ally3'],
        );
        expect(multi.payload.description).toBe('3 targets gained Haste from Haste: Ally1, Ally2, Ally3.');
        // Every target in the multi-target cast receives the buff exactly once.
        for (const target of ['Ally1', 'Ally2', 'Ally3']) {
            expect(buffsWritesFor(target)).toHaveLength(1);
        }
    });

    it('coerces missing or malformed stored activeBuffs to an empty array', async () => {
        const action = makeAction();

        for (const stored of [null, 'not-an-array']) {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return stored;
                if (key === 'conditionEffects') return {};
                return null;
            });
            const target = stored === null ? 'Ally1' : 'Ally2';
            const result = await applyHaste(action, makePlayerStats(), CAMPAIGN, null, [target]);

            expect(result).not.toBeNull();
            expect(buffsWritesFor(target)[0][2]).toContainEqual(
                expect.objectContaining({ name: 'Haste', effect: 'haste' }),
            );
        }
    });

    it('grants DEX save advantage, tolerating missing conditionEffects data', async () => {
        const variants = [null, {}];
        const targets = ['Ally1', 'Ally2'];

        for (let i = 0; i < variants.length; i++) {
            const conditionEffects = variants[i];
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return [];
                if (key === 'conditionEffects') return conditionEffects;
                return null;
            });
            await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, [targets[i]]);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                targets[i],
                'conditionEffects',
                expect.objectContaining({
                    saveAdvantageCount: 1,
                    saveAdvantageAbilities: ['DEX'],
                }),
                CAMPAIGN,
            );
        }
    });

    it('preserves existing save advantage abilities and never duplicates DEX', async () => {
        const cases = [
            { target: 'Ally1', existing: ['DEX'], expected: ['DEX'] },
            { target: 'Ally2', existing: ['STR'], expected: ['STR', 'DEX'] },
        ];

        for (const { target, existing, expected } of cases) {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return [];
                if (key === 'conditionEffects') return { saveAdvantageCount: 1, saveAdvantageAbilities: existing };
                return null;
            });
            await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, [target]);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                target,
                'conditionEffects',
                expect.objectContaining({
                    saveAdvantageCount: 2,
                    saveAdvantageAbilities: expected,
                }),
                CAMPAIGN,
            );
        }
    });

    // Non-default duration on purpose: a hardcoded buff duration OR a clock
    // armed from a hardcoded default would both fail here. '2 minutes' ⇒
    // {rounds: 20, until: 'combat'} through the REAL shared emitter.
    it('writes the spell duration onto the buff AND arms the backstop clock from it', async () => {
        mockFreshTarget();

        await applyHaste(
            makeAction({ spell: { duration: '2 minutes' } }),
            makePlayerStats(), CAMPAIGN, null, ['Ally1'],
        );
        expect(buffsWritesFor('Ally1')[0][2]).toContainEqual(
            expect.objectContaining({ duration: '2 minutes' }),
        );
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            targetName: 'Ally1',
            rounds: 20,
            until: 'combat',
        }));
    });

    // Class A #1078 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired
    // `|| 'Concentration, up to 1 minute'` tail launders the fabrication
    // into the buff row + backstop clock).
    it('refuses with zero writes when the spell row carries no duration', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyHaste({ name: 'Haste' }, makePlayerStats(), CAMPAIGN, null, ['Ally1']);

        expect(result.payload.description).toBe("Haste refused: the spell row's duration could not be resolved — zero writes.");
        expect(errSpy).toHaveBeenCalledWith(
            '[hasteHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        // Post-spend site (the confirm lane pays BEFORE applyFn): the false
        // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
        // refusal log both absent).
        expect(addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('adds a remove_active_buff expiration for each target', async () => {
        mockFreshTarget();

        await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1', 'Ally2']);

        for (const target of ['Ally1', 'Ally2']) {
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Wizard1',
                targetName: target,
                effects: [expect.objectContaining({ type: 'remove_active_buff', buffName: 'Haste' })],
                campaignName: CAMPAIGN,
                // G2 D1=B shared buffBackstopClock: authored 'Concentration, up
                // to 1 minute' ⇒ {10,'combat'} backstop; concentration primary.
                rounds: 10,
                until: 'combat',
            });
        }
    });

    it('logs an ability_use entry for each target (required for all automation)', async () => {
        mockFreshTarget();

        await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1', 'Ally2']);

        for (const target of ['Ally1', 'Ally2']) {
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'ability_use',
                characterName: 'Wizard1',
                abilityName: 'Haste',
                description: expect.stringContaining(`Wizard1 cast Haste on ${target}`),
            }));
        }
    });

    it('re-application to an already-hasted target has NO side effects and no "gained" claim', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                if (name === 'Ally1') return [{ name: 'Haste', effect: 'haste' }];
                return [];
            }
            if (key === 'conditionEffects') return {};
            return null;
        });

        const result = await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1', 'Ally2']);

        expect(result).not.toBeNull();
        // Only the fresh target (Ally2) receives writes — no buff rewrite…
        const buffsWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === 'activeBuffs');
        expect(buffsWrites).toHaveLength(1);
        expect(buffsWrites[0][0]).toBe('Ally2');
        // …and no save-advantage re-increment for the already-hasted target
        // (triage #15 re-application family: the DEX advantage is part of the
        // existing Haste effect, never double-counted).
        const conditionWrites = setRuntimeValue.mock.calls.filter((c) => c[1] === 'conditionEffects');
        expect(conditionWrites).toHaveLength(1);
        expect(conditionWrites[0][0]).toBe('Ally2');
        // No backstop-clock re-arm and no log row for the already-hasted target.
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Ally2' }));
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            description: expect.stringContaining('Wizard1 cast Haste on Ally2'),
        }));
        // The popup claims "gained" for the fresh target only and states the
        // honest no-effect for the already-hasted one (mutant: restoring the
        // re-application would claim Ally1 gained and double the clock/log).
        expect(result.payload.description).toContain('Ally2 gained Haste from Haste.');
        expect(result.payload.description).toContain('Haste has no effect on Ally1');
        expect(result.payload.description).toContain('already hasted');
        expect(result.payload.description).not.toContain('Ally1 gained');
    });

    it('every target already hasted: honest no-effect popup, zero side effects, no "gained" claim', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') return [{ name: 'Haste', effect: 'haste' }];
            if (key === 'conditionEffects') return {};
            return null;
        });

        const result = await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1', 'Ally2']);

        expect(result).not.toBeNull();
        expect(result.payload.description).not.toContain('gained');
        expect(result.payload.description).toContain('Haste has no effect on Ally1, Ally2');
        expect(result.payload.description).toContain('the targets are already hasted');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

// ─── isHasteActive ───

describe('hasteHandler.isHasteActive', () => {
    it('matches only when BOTH the buff name and effect are Haste/haste', () => {
        getRuntimeValue.mockReturnValue([
            { name: 'Bless', effect: 'bless' },
            { name: 'Haste', effect: 'haste' },
        ]);
        expect(isHasteActive('Ally1', CAMPAIGN)).toBe(true);
        expect(getRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', CAMPAIGN);

        getRuntimeValue.mockReturnValue([{ name: 'Haste', effect: 'slow' }]);
        expect(isHasteActive('Ally1', CAMPAIGN)).toBe(false);

        getRuntimeValue.mockReturnValue([{ name: 'Slow', effect: 'haste' }]);
        expect(isHasteActive('Ally1', CAMPAIGN)).toBe(false);
    });

    it('returns false when nothing usable is stored', () => {
        for (const stored of [null, undefined, [], 'not-an-array']) {
            getRuntimeValue.mockReturnValue(stored);
            expect(isHasteActive('Ally1', CAMPAIGN)).toBe(false);
        }
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its backstop clock entry rides on in the caster's store; a
// re-cast arms a SECOND clock and the older one matures first — stripping the
// fresh buff. The fix: drop the (buff, target) entry BEFORE the shared
// buffBackstopClock arm (the emitter is UNCHANGED — the drop is this lane's own
// pre-arm leg; the toggle lanes buffAllyHandler/handleHasteToggle are untouched:
// toggle hygiene is the sacredWeapon cancel-on-off class, not this ruling's
// family). Ruling pins: re-grant after early consumption → exactly ONE live
// clock; FULL duration ({10,'combat'} backstop); foreign (other buff name) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (idempotent). The buff-ALIVE re-cast no-effect face (no drop, no arm)
// is pinned by the pre-existing "re-application" test above.
describe('hasteHandler S73 clock-replace-on-stamp', () => {
    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's backstop clock still rides the caster's store.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Haste' }], appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Haste' }], appliedRound: 2, expiryRounds: 10, until: 'combat', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === 'Wizard1') return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'Wizard1', 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], CAMPAIGN);
        // The fresh arm: exactly ONE addExpiration carrying the FULL backstop
        // duration (authored 'Concentration, up to 1 minute' ⇒ {10,'combat'}).
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'Wizard1',
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Haste' }],
            campaignName: CAMPAIGN,
            rounds: 10,
            until: 'combat',
        });
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === 'Wizard1') return stored;
                return [];
            });

            await applyHaste(makeAction(), makePlayerStats(), CAMPAIGN, null, ['Ally1']);

            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'Wizard1', 'pendingExpirations', expect.any(Array), CAMPAIGN);
            expect(addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});
