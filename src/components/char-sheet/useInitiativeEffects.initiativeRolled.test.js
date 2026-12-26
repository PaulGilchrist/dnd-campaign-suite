// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useInitiativeEffects from './useInitiativeEffects.js';

// Lane map (#346-#353 family): this file owns the initiative-rolled EVENT GUARD
// CLAUSES (!playerStats / !e.detail+!characterName / name-mismatch — whole-handler
// not.toHaveBeenCalled strong form, cited owner by buffClearing:12 and
// activeStateClearing:52) and the FOUR RECOVERY lanes: recoverPerfectFocus
// positive + capped-at-max + above-threshold + uncannyMetabolismUsed guards +
// absent-bucket; recoverWildShapeUse incl. the CLA-013 specialActions-vs-actions
// routing regression + absent-bucket; regainBardicInspiration incl. the
// proficiency cap + absent-bucket; and the S261 5e Relentless pool regain
// (rules:'5e'-only — the 2024 free-d8 latch face is untouched here). Not restated
// here (owned by siblings): activeStateClearing #346 snapshot+tracker loop;
// batchResets #347 exact batch payloads; buffClearing #348 clearBuffByName
// mechanics incl. 'Superior Defense' (that test's old duplicate here was dropped —
// #348 pins it byte-exactly WITH the final-state check); concentrationClearing
// #350/#351 tables; effectClearing #353 sweep write-sequence; cleanup #349
// teardown; edgeCases #352 currentFP>=maxFP and falsy-on-found concentration guards.
// Pruned 2026-12-24 (minimum-test pass): guard rows 'playerStats is undefined'
// (indistinguishable from null to `!playerStats` — JS falsiness, not behavior) and
// 'characterName is an empty string' (same `!e.detail.characterName` branch as
// 'no characterName', and getName('')='Unknown' means the name-mismatch guard
// catches it even if the detail guard were weakened); Wild Shape 'no evergreen
// action exists' (deleted specialActions — the `?? []` fallback is already pinned
// by the Perfect Focus/Bardic rows' setRuntimeBatch-completes assertion on stats
// WITHOUT specialActions; the CLA-013 row pins the !hasEvergreen branch with the
// regression name); Relentless 'unset rules field' (same `rules !== '5e'` branch
// as the '2024' row — the app-wide rules default lives in rulesFactory, not here).
// No wall-clock gates: every recovery below is seam-driven by the initiative-rolled
// event (no-timers rule); the source's only Date.now is the log-row timestamp,
// never a game-state clock.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    // Exactly the three bindings live in this import graph: useInitiativeEffects.js:2
    // imports getRuntimeValue/setRuntimeBatch/setRuntimeValue and its only unmocked
    // collaborator, boonOfCombatProwess.js:2, imports getRuntimeValue/setRuntimeValue
    // (probed live). Dead-mock purge: getAllStoreKeys/getStore/useSyncedState/
    // listeners were never read by any module loaded here (edgeCases #2174/#2175
    // carry) — and useSyncedState is not even an export of that file.
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

// Each factory supplies every named binding useInitiativeEffects.js imports (:3-10);
// inert defaults keep the non-owned lanes (concentration, invisibility, regenerate,
// buff clearing) silent so only the guard + recovery seams are observed. combatData
// also exports getCurrentCombatRound (boonOfCombatProwess.js:1) but it is never
// called on these lanes, so an undefined binding is honest here (#348 precedent).
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
    },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(),
    },
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
    endInvisibility: vi.fn(),
    endGreaterInvisibility: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
    revertPolymorph: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
    revertShapechange: vi.fn(),
}));

// S261: the 5e Relentless regain logs its pool write (ability_use row — the
// regainLegendaryUses resource-regain family). The real logService is
// import-safe (no module side effects), but the lane pins the row, so mock it.
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

describe('useInitiativeEffects - initiative-rolled guards and recoveries', () => {
    const campaignName = 'test-campaign';
    const FOCUS = 'focusPoints';
    const WS = 'wildShapeUses';
    const BI = 'bardicInspirationUses';

    const baseStats = {
        name: 'TestMonk',
        level: 15,
        class: {
            name: 'Monk',
            class_levels: [{ level: 15, focus_points: 6 }],
        },
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        automation: {
            passives: [],
            actions: [],
        },
        actions: [],
    };

    const withPassive = (effect) => ({
        ...baseStats,
        automation: {
            ...baseStats.automation,
            passives: [{ type: 'passive_rule', effect }],
        },
    });

    const withSpecialAction = (effect, classOverrides = []) => ({
        ...baseStats,
        automation: {
            ...baseStats.automation,
            specialActions: [{ type: 'initiative_action', effect }],
        },
        class: { ...baseStats.class, class_levels: classOverrides },
    });

    // Production-faithful fake store (#348 lineage): setRuntimeValue updates the
    // value the NEXT getRuntimeValue sees, so recoveries read fresh state and a
    // stale-write resurrection fails the final-state assertions.
    let store;

    beforeEach(() => {
        vi.clearAllMocks();
        store = new Map();
        getRuntimeValue.mockImplementation((name, key) =>
            store.has(`${name}|${key}`) ? store.get(`${name}|${key}`) : null
        );
        setRuntimeValue.mockImplementation((name, key, value) => {
            store.set(`${name}|${key}`, value);
        });
    });

    function rollInitiative(detail = { characterName: 'TestMonk', roll: 15 }) {
        window.dispatchEvent(new CustomEvent('initiative-rolled', { detail }));
    }

    const writesTo = (key) =>
        setRuntimeValue.mock.calls.filter(([, k]) => k === key);

    // Recovery-capable monk: every post-guard recovery lane is armed so each
    // guard's presence is what keeps the store untouched.
    const armedStats = {
        ...withPassive('perfect_focus'),
        automation: {
            ...withPassive('perfect_focus').automation,
            specialActions: [{ type: 'initiative_action', effect: 'wild_shape_regen_on_initiative' }],
        },
    };

    describe('guard clauses', () => {
        it.each([
            ['playerStats is null', null, { characterName: 'TestMonk', roll: 15 }],
            ['event detail is missing', armedStats, null],
            ['detail has no characterName', armedStats, { roll: 15 }],
            ['the rolling name does not match the player name', armedStats, { characterName: 'OtherPlayer', roll: 15 }],
        ])('writes nothing to the runtime store when %s', (_label, stats, detail) => {
            // Seeds so the armed rows bite: with the name guard removed, the
            // armed focus/wildShape recoveries rewrite 2→4 and 0→1 and the
            // active-state clears fire — setRuntimeValue/setRuntimeBatch both
            // trip. The malformed-detail rows pin the same no-write contract
            // (a removed guard there would crash or fall through to the name
            // guard — jsdom reports listener exceptions without rethrowing —
            // and still write nothing).
            store.set(`TestMonk|${FOCUS}`, 2);
            store.set(`TestMonk|${WS}`, 0);

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative(detail);

            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeBatch).not.toHaveBeenCalled();
        });
    });

    describe('Perfect Focus recovery (Monk level 15 passive)', () => {
        it.each([
            ['to the 4-point target when current 2 sits below max 6', 6, 2, 4, false],
            ['capped at max 3 when max is below the target', 3, 2, 3, false],
            ['not at all when current 4 is above the 3-point threshold', 6, 4, null, false],
            ['not at all when Uncanny Metabolism was used', 6, 2, null, true],
        ])('recovers focusPoints %s', (_label, maxFP, storedFP, expected, uncannyUsed) => {
            store.set(`TestMonk|${FOCUS}`, storedFP);
            if (uncannyUsed) store.set('TestMonk|uncannyMetabolismUsed', true);
            const stats = {
                ...withPassive('perfect_focus'),
                class: { name: 'Monk', class_levels: [{ level: 15, focus_points: maxFP }] },
            };

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            if (expected === null) {
                // Positive leg: the batch is the handler's last statement, so its
                // presence proves the guard branch — not a dead seam — blocked
                // recovery (payload bytes owned by batchResets.test.js #347).
                expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
                expect(writesTo(FOCUS)).toHaveLength(0);
            } else {
                expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', FOCUS, expected, campaignName);
            }
            expect(store.get(`TestMonk|${FOCUS}`)).toBe(expected ?? storedFP);
        });

        // S279 census pin (family canon `?? maxFP` + this file's Relentless
        // law): an ABSENT bucket is the legitimate unseeded/FULL state
        // (#1317 mid-session add) — the recovery must no-op, never read the
        // absent face as fabricated emptiness and write the monk DOWN to 4.
        it('writes nothing when the bucket is ABSENT (unseeded full pool — S279 mid-session-add face)', () => {
            // store deliberately NOT seeded for FOCUS → getRuntimeValue null.
            const stats = {
                ...withPassive('perfect_focus'),
                class: { name: 'Monk', class_levels: [{ level: 15, focus_points: 6 }] },
            };

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            // Positive leg: the batch is the handler's last statement — its
            // presence proves the absent-bucket branch blocked recovery rather
            // than a crash skipping the write.
            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(FOCUS)).toHaveLength(0);
            expect(store.has(`TestMonk|${FOCUS}`)).toBe(false);
        });
    });

    describe('Wild Shape recovery (Archdruid Evergreen, CLA-013 routing)', () => {
        it.each([
            ['to 1 when all uses are expended', 'specialActions', 3, 0, 1],
            ['not at all when a use remains', 'specialActions', 3, 1, null],
            ['not at all when max wild shape is 0', 'specialActions', 0, 0, null],
            ['not at all when the action sits in actions, not specialActions (CLA-013)', 'actions', 3, 0, null],
        ])('recovers wildShapeUses %s', (_label, lane, maxWS, storedWS, expected) => {
            store.set(`TestMonk|${WS}`, storedWS);
            const action = { type: 'initiative_action', effect: 'wild_shape_regen_on_initiative' };
            const stats = withSpecialAction(action.effect, [{ level: 15, wild_shape: maxWS }]);
            if (lane === 'actions') {
                // CLA-013 regression shape: action ONLY in actions, empty specialActions
                stats.automation.actions = [action];
                stats.automation.specialActions = [];
            }

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            if (expected === null) {
                expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
                expect(writesTo(WS)).toHaveLength(0);
            } else {
                expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', WS, expected, campaignName);
            }
            expect(store.get(`TestMonk|${WS}`)).toBe(expected ?? storedWS);
        });

        // S279 census pin (family canon `?? maxWS` + this file's Relentless
        // law): an ABSENT bucket is the legitimate unseeded/FULL state
        // (#1317 mid-session add) — the recovery must no-op, never read the
        // absent face as fabricated emptiness and write the Archdruid DOWN to 1.
        it('writes nothing when the bucket is ABSENT (unseeded full pool — S279 mid-session-add face)', () => {
            // store deliberately NOT seeded for WS → getRuntimeValue null.
            const action = { type: 'initiative_action', effect: 'wild_shape_regen_on_initiative' };
            const stats = withSpecialAction(action.effect, [{ level: 15, wild_shape: 3 }]);

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            // Positive leg: batch presence proves the absent-bucket branch
            // blocked recovery rather than a crash skipping the write.
            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(WS)).toHaveLength(0);
            expect(store.has(`TestMonk|${WS}`)).toBe(false);
        });
    });

    describe('Bardic Inspiration recovery (Superior Inspiration)', () => {
        it.each([
            ['to 2 when 0 used at proficiency 6', 'Bard', { level: 15 }, 6, 0, 2],
            ['capped at 1 when proficiency sits below the 2-use target', 'Bard', { level: 15 }, 1, 0, 1],
            ['not at all when already at the 2-use target', 'Bard', { level: 15 }, 6, 2, null],
            ['not at all for a non-Bard class', 'Monk', { level: 15 }, 6, 0, null],
        ])('recovers bardicInspirationUses %s', (_label, className, classLevelRow, proficiency, storedBI, expected) => {
            store.set(`TestMonk|${BI}`, storedBI);
            const stats = {
                ...baseStats,
                automation: {
                    ...baseStats.automation,
                    specialActions: [{ type: 'initiative_action', effect: 'regain_bardic_inspiration_on_initiative' }],
                },
                class: { name: className, class_levels: [classLevelRow] },
                proficiency,
            };

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            if (expected === null) {
                expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
                expect(writesTo(BI)).toHaveLength(0);
            } else {
                expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', BI, expected, campaignName);
            }
            expect(store.get(`TestMonk|${BI}`)).toBe(expected ?? storedBI);
        });

        // S279 census pin (family canon `?? maxBI`, same as the FP/WS absent
        // faces): an ABSENT bucket is the legitimate unseeded/FULL state — the
        // recovery must no-op, never read the absent face as fabricated
        // emptiness (Number(null) === 0) and write the Bard UP to the target
        // on an unseeded bucket.
        it('writes nothing when the bucket is ABSENT (unseeded pool — S279 mid-session-add face)', () => {
            // store deliberately NOT seeded for BI → getRuntimeValue null.
            const stats = {
                ...baseStats,
                automation: {
                    ...baseStats.automation,
                    specialActions: [{ type: 'initiative_action', effect: 'regain_bardic_inspiration_on_initiative' }],
                },
                class: { name: 'Bard', class_levels: [{ level: 15 }] },
                proficiency: 6,
            };

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(BI)).toHaveLength(0);
            expect(store.has(`TestMonk|${BI}`)).toBe(false);
        });
    });

    // S261: the 5e Relentless regain (2014 PHB Battle Master lv15): "When you
    // roll initiative and have no superiority dice remaining, you regain one
    // superiority die." A REAL pool write (+1 to superiorityDice at an EMPTY
    // pool) + an ability_use log row (the regainLegendaryUses family). The
    // 2024 free-d8 latch face never regains the pool — rules:'5e' only. The
    // latch-RESET scoping (relentlessUsedRound batch key) is pinned in
    // batchResets.test.js; the press-side refusal in combatSuperiorityUtils/
    // knowEnemyHandler suites.
    describe('5e Relentless regain (S261 — 2014 PHB Battle Master lv15)', () => {
        const SD = 'superiorityDice';
        const relentless5eStats = {
            ...baseStats,
            name: 'TestFighter',
            rules: '5e',
            level: 15,
            class: { name: 'Fighter', class_levels: [{ level: 15 }] },
            automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }], actions: [] },
        };

        function rollFighterInitiative(stats) {
            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative({ characterName: 'TestFighter', roll: 15 });
        }

        it('regains one Superiority Die at an empty pool — real pool write + ability_use log row', () => {
            store.set(`TestFighter|${SD}`, 0);

            rollFighterInitiative(relentless5eStats);

            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', SD, 1, campaignName);
            expect(store.get(`TestFighter|${SD}`)).toBe(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Relentless',
                description: expect.stringContaining('regains one Superiority Die'),
                timestamp: expect.any(Number),
            }));
        });

        it.each([
            ['the pool still has dice (3)', 3],
            ['the bucket is absent (never-spent/full — NOT "empty")', null],
        ])('does not regain when %s', (_label, storedDice) => {
            if (storedDice !== null) store.set(`TestFighter|${SD}`, storedDice);

            rollFighterInitiative(relentless5eStats);

            // Positive leg: batch presence proves the guard branch blocked the
            // regain rather than a crash skipping it.
            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(SD)).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('does not regain for a 5e character WITHOUT the Relentless passive', () => {
            store.set(`TestFighter|${SD}`, 0);

            rollFighterInitiative({
                ...relentless5eStats,
                automation: { passives: [], actions: [] },
            });

            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(SD)).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it("does not regain for a 2024-rules character (the free-d8 latch face — no pool regain)", () => {
            store.set(`TestFighter|${SD}`, 0);

            rollFighterInitiative({ ...relentless5eStats, rules: '2024' });

            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(writesTo(SD)).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('refuses loudly on a corrupt bucket — no regain, no fabricated emptiness', () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            store.set(`TestFighter|${SD}`, 'abc');

            rollFighterInitiative(relentless5eStats);

            expect(writesTo(SD)).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(
                '[useInitiativeEffects] Relentless regain refused — stored superiorityDice is not a finite number (corrupt bucket):',
                'TestFighter',
                'abc'
            );
            errorSpy.mockRestore();
        });
    });
});
