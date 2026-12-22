// @maintained-by-ai 2026-10-15
// Lane: grantCelestialResilience in celestialResilienceHandler.js — canonical pins for the
// patron gate, feature/automation gates, self temp HP guard + setTempHp, ALLY_GRANT_SOURCES
// source gating, ally range collection (map players → combatSummary fallback), and grant-side
// default expressions/maxAllies/range. confirmSkip.test.js owns confirm/skip; handle.test.js
// owns handle (null-map popup, modal routing, addEntry rejection); restRules-* mock this
// function at the caller seam. Fully deterministic: every external seam is mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { grantCelestialResilience } from './celestialResilienceHandler.js';
import { CAMPAIGN, MAP, makeCelestialStats } from './celestialResilienceHelpers.js';

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn().mockReturnValue(60),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(() => Promise.resolve()),
}));

import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { loadMapData } from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { setTempHp } from '../buffs/tempHpService.js';

describe('celestialResilienceHandler - grantCelestialResilience', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        isWithinRange.mockResolvedValue(true);
        rangeToFeet.mockReturnValue(60);
    });

    describe('grantCelestialResilience', () => {
        describe('celestial patron validation', () => {
            it('returns null when major class is not celestial patron', async () => {
                const result = await grantCelestialResilience(
                    makeCelestialStats({ class: { major: { name: 'Other Patron' } } }),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );
                expect(result).toBe(null);
                expect(setTempHp).not.toHaveBeenCalled();
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
            });

            it('recognizes subclass as celestial patron when major is different', async () => {
                evaluateAutoExpression.mockReturnValue(5);

                const result = await grantCelestialResilience(
                    makeCelestialStats({
                        class: { major: { name: 'Other Patron' }, subclass: { name: 'Celestial Patron' } },
                    }),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result).not.toBe(null);
                expect(result.selfTempHp).toBe(5);
                expect(setTempHp).toHaveBeenCalledWith('TestHero', 5, CAMPAIGN);
            });
        });

        describe('feature validation', () => {
            it('returns null when Celestial Resilience feature is missing', async () => {
                const result = await grantCelestialResilience(
                    makeCelestialStats({ specialActions: [] }),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );
                expect(result).toBe(null);
                expect(setTempHp).not.toHaveBeenCalled();
            });

            it.each([
                [null],
                [undefined],
            ])('returns null when feature automation is %j', async (automation) => {
                const result = await grantCelestialResilience(
                    makeCelestialStats({
                        specialActions: [{ name: 'Celestial Resilience', automation }],
                    }),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );
                expect(result).toBe(null);
                expect(setTempHp).not.toHaveBeenCalled();
            });
        });

        describe('self temp HP evaluation', () => {
            // NaN/Infinity rows (fixpass#295 arm-substitution): the former
            // `typeof X !== 'number' || X <= 0` guard let ±Infinity sail past
            // into setTempHp (the evaluator gates NaN itself but passes
            // ±Infinity — automationExpressions.js:280); !Number.isFinite
            // refuses them instead of granting non-finite temp HP.
            it.each([
                [0, 'zero'],
                [-3, 'negative'],
                ['not a number', 'non-number'],
                [NaN, 'NaN'],
                [Infinity, 'Infinity'],
            ])('returns null when self temp HP expression evaluates to %s (%s)', async (value) => {
                evaluateAutoExpression.mockReturnValue(value);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result).toBe(null);
                expect(setTempHp).not.toHaveBeenCalled();
            });

            it('grants self temp HP and calls setTempHp when valid', async () => {
                evaluateAutoExpression.mockReturnValue(7);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.selfTempHp).toBe(7);
                // full-string own-composition pin: grant owns this message
                expect(result.message).toBe('TestHero gains 7 temporary hit points from Celestial Resilience.');
                expect(setTempHp).toHaveBeenCalledWith('TestHero', 7, CAMPAIGN);
            });
        });

        describe('ally temp HP by source', () => {
            it('does not grant ally temp HP when source is not a rest/action type', async () => {
                evaluateAutoExpression.mockReturnValue(5);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'other_source',
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBeUndefined();
                expect(result.allies).toBeUndefined();
            });

            it.each([
                ['magical_cunning'],
                ['short_rest'],
                ['long_rest'],
            ])('grants ally temp HP when source is %s', async (source) => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(3);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    source,
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBe(3);
            });

            // Infinity row: same fixpass#295 arm-substitution on the ally leg —
            // pre-fix ±Infinity passed the typeof arm into the ally grant.
            it.each([
                [0, 'zero'],
                ['not a number', 'non-number'],
                [NaN, 'NaN'],
                [Infinity, 'Infinity'],
            ])('grants self only when ally temp HP expression evaluates to %s (%s)', async (value) => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(value);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBeUndefined();
                expect(result.maxAllies).toBeUndefined();
                expect(result.allies).toBeUndefined();
                // no-side-effect guard: attachAllyGrant returns before range collection
                expect(rangeToFeet).not.toHaveBeenCalled();
                expect(loadMapData).not.toHaveBeenCalled();
                expect(isWithinRange).not.toHaveBeenCalled();
            });
        });

        describe('ally collection', () => {
            it('collects allies in range and includes self temp HP', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(3);
                loadMapData.mockResolvedValue({
                    players: [
                        { name: 'TestHero', gridX: 10, gridY: 10 },
                        { name: 'Ally1', gridX: 12, gridY: 12, currentHp: 10, maxHp: 20 },
                        { name: 'Ally2', gridX: 20, gridY: 20 },
                    ],
                });
                isWithinRange.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBe(3);
                expect(result.maxAllies).toBe(5);
                expect(result.allies).toHaveLength(1);
                expect(result.allies[0].name).toBe('Ally1');
                expect(result.allies[0].type).toBe('player');
            });

            it('stores maxAllies without filtering allies array', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(2);
                loadMapData.mockResolvedValue({
                    players: [
                        { name: 'TestHero', gridX: 0, gridY: 0 },
                        { name: 'Ally1', gridX: 1, gridY: 1 },
                        { name: 'Ally2', gridX: 2, gridY: 2 },
                        { name: 'Ally3', gridX: 3, gridY: 3 },
                    ],
                });
                isWithinRange.mockResolvedValue(true);

                const stats = makeCelestialStats({
                    specialActions: [
                        {
                            name: 'Celestial Resilience',
                            automation: {
                                tempHpExpression: '10',
                                allyTempHpExpression: '2',
                                maxAllies: 2,
                                range: '100_ft',
                            },
                        },
                    ],
                });

                const result = await grantCelestialResilience(stats, CAMPAIGN, 'magical_cunning', MAP);

                expect(result.maxAllies).toBe(2);
                expect(result.allies).toHaveLength(3);
            });

            it('returns empty allies when map data is null', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(2);
                loadMapData.mockResolvedValue(null);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBe(2);
                expect(result.allies).toEqual([]);
            });

            it('uses allCreatures from combatSummary when mapPlayers is empty', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(2);
                loadMapData.mockResolvedValue({ players: [] });
                getCombatSummary.mockReturnValue({
                    creatures: [
                        { name: 'Ally1', type: 'player', currentHp: 10, maxHp: 20 },
                        { name: 'Ally2', type: 'npc', currentHp: 5, maxHp: 10 },
                    ],
                });
                isWithinRange.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.allyTempHp).toBe(2);
                expect(result.allies).toHaveLength(1);
                expect(result.allies[0].name).toBe('Ally1');
            });

            it('sets ally grant fields with empty allies when range does not resolve to feet', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(3);
                rangeToFeet.mockReturnValueOnce(null);

                const result = await grantCelestialResilience(
                    makeCelestialStats(),
                    CAMPAIGN,
                    'magical_cunning',
                    MAP,
                );

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBe(3);
                expect(result.maxAllies).toBe(5);
                expect(result.allies).toEqual([]);
                // range-less grant never consults map or combat summary
                expect(loadMapData).not.toHaveBeenCalled();
                expect(isWithinRange).not.toHaveBeenCalled();
            });
        });

        // Class A #1125 (S53 — the #1115 range-guard twin on the expression +
        // maxAllies faces): the retired `|| 'warlock level + CHA modifier'`,
        // `|| 'floor(warlock level / 2) + CHA modifier'` and `|| 5` tails are
        // DELETED — the sole disk producer (2024/classes.json Celestial Patron
        // — Celestial Resilience; the 5e Warlock subclasses are
        // Fiend/Archfey/Great Old One) authors ALL faces, so a missing face is
        // corrupt-only. The SELF face refuses the whole grant (loud
        // console.error, zero writes); the ALLY face degrades the leg PER LEG
        // (self stands, no ally fields, zero side effects) — the #1115 landed
        // canon. The fabricated-default pins below are FLIPPED to the refusal
        // faces (never delete-to-pass).
        describe('row-face refusals — the fabricated defaults are DELETED', () => {
            it('refuses the grant when tempHpExpression is missing (the fabricated self expression is DELETED)', async () => {
                const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                const stats = makeCelestialStats({
                    specialActions: [
                        {
                            name: 'Celestial Resilience',
                            automation: {
                                allyTempHpExpression: '2',
                                maxAllies: 5,
                                range: '60_ft',
                            },
                        },
                    ],
                });

                const result = await grantCelestialResilience(stats, CAMPAIGN, 'magical_cunning', MAP);

                expect(result).toBe(null);
                expect(setTempHp).not.toHaveBeenCalled();
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledWith(
                    '[celestialResilienceHandler] Refusing the grant — automation block carries no tempHpExpression; corrupt row, zero writes (never fabricate):',
                    { allyTempHpExpression: '2', maxAllies: 5, range: '60_ft' },
                );
                errSpy.mockRestore();
            });

            it('refuses the ALLY leg when allyTempHpExpression is missing (self stands; the fabricated ally expression is DELETED)', async () => {
                evaluateAutoExpression.mockReturnValue(5);
                const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                const stats = makeCelestialStats({
                    specialActions: [
                        {
                            name: 'Celestial Resilience',
                            automation: {
                                tempHpExpression: '10',
                                maxAllies: 5,
                                range: '60_ft',
                            },
                        },
                    ],
                });

                const result = await grantCelestialResilience(stats, CAMPAIGN, 'magical_cunning', MAP);

                // The self grant (expression present) rides through; the ally leg
                // degrades honestly — no ally fields, no range consultation.
                expect(result.selfTempHp).toBe(5);
                expect(setTempHp).toHaveBeenCalledWith('TestHero', 5, CAMPAIGN);
                expect(result.allyTempHp).toBeUndefined();
                expect(result.maxAllies).toBeUndefined();
                expect(result.allies).toBeUndefined();
                expect(evaluateAutoExpression).toHaveBeenCalledTimes(1);
                expect(evaluateAutoExpression).toHaveBeenCalledWith('10', expect.any(Object));
                expect(rangeToFeet).not.toHaveBeenCalled();
                expect(loadMapData).not.toHaveBeenCalled();
                expect(isWithinRange).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledWith(
                    '[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no allyTempHpExpression; corrupt row, zero ally writes (never fabricate):',
                    { tempHpExpression: '10', maxAllies: 5, range: '60_ft' },
                );
                errSpy.mockRestore();
            });

            it('refuses the ALLY leg when maxAllies is missing (the fabricated 5-cap is DELETED)', async () => {
                evaluateAutoExpression
                    .mockReturnValueOnce(5)
                    .mockReturnValueOnce(2);
                const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                // The fixture isolates the maxAllies corrupt axis — the
                // expression + range axes stay healthy (the guards fire in lane
                // order: expression → range → maxAllies).
                const stats = makeCelestialStats({
                    specialActions: [
                        {
                            name: 'Celestial Resilience',
                            automation: {
                                tempHpExpression: '10',
                                allyTempHpExpression: '2',
                                range: '60_ft',
                            },
                        },
                    ],
                });

                const result = await grantCelestialResilience(stats, CAMPAIGN, 'magical_cunning', MAP);

                expect(result.selfTempHp).toBe(5);
                expect(result.allyTempHp).toBeUndefined();
                expect(result.maxAllies).toBeUndefined();
                expect(result.allies).toBeUndefined();
                // No side effects: the guard sits BEFORE the range collection.
                expect(rangeToFeet).not.toHaveBeenCalled();
                expect(loadMapData).not.toHaveBeenCalled();
                expect(isWithinRange).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledWith(
                    '[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no usable maxAllies; corrupt row, zero ally writes (never fabricate):',
                    { tempHpExpression: '10', allyTempHpExpression: '2', range: '60_ft' },
                );
                errSpy.mockRestore();
            });

            // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2):
            // the retired `auto.range || '60_ft'` tail is DELETED — a corrupt/
            // missing range degrades the ALLY leg PER LEG: loud console.error +
            // NO ally writes (result.allyTempHp/maxAllies/allies stay unset —
            // handle() renders the self-only popup, never the ally modal). The
            // self grant is range-INDEPENDENT (the feature's temp HP on Magical
            // Cunning/rest has no range clause) and rides through untouched. No
            // logFeatureRefusal row: the feature did NOT refuse (the self temp
            // HP was granted — a "Nothing spent." row would be false); this is
            // the file's developer-guard canon (console-only, zero fabricated
            // writes).
            it('refuses the ALLY grant leg when automation range is missing (Class A #1115 — the fabricated 60_ft tail is DELETED)', async () => {
                evaluateAutoExpression.mockReturnValue(5);
                const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                // Class A #1125 fixture migration (no-legacy): the fixture
                // isolates the RANGE corrupt axis — allyTempHpExpression is now
                // DECLARED (the #1125 expression guard fires BEFORE the range
                // guard, so a fixture missing it would refuse on the expression
                // axis instead). The disk row authors every face; the healthy
                // axes stay healthy.
                const stats = makeCelestialStats({
                    specialActions: [
                        {
                            name: 'Celestial Resilience',
                            automation: {
                                tempHpExpression: '10',
                                allyTempHpExpression: '2',
                            },
                        },
                    ],
                });

                const result = await grantCelestialResilience(stats, CAMPAIGN, 'magical_cunning', MAP);

                // The self grant (range-independent) rides through; the ally leg
                // degrades honestly — no ally fields, no range consultation.
                expect(result.selfTempHp).toBe(5);
                expect(setTempHp).toHaveBeenCalledWith('TestHero', 5, CAMPAIGN);
                expect(result.allyTempHp).toBeUndefined();
                expect(result.maxAllies).toBeUndefined();
                expect(result.allies).toBeUndefined();
                expect(rangeToFeet).not.toHaveBeenCalled();
                expect(loadMapData).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledWith(
                    '[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no range; corrupt row, zero ally writes (never fabricate):',
                    { tempHpExpression: '10', allyTempHpExpression: '2' },
                );
                errSpy.mockRestore();
            });
        });
    });
});
