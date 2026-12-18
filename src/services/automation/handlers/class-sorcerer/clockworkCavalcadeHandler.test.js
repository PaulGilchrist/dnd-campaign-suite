// @maintained-by-ai 2026-12-11 — deterministic uses-ledger / heal-pool / popup-composition contract of
// clockworkCavalcadeHandler with every collaborator mocked; popup strings are full-string
// own-composition pins. Dispelling internals are owned by clockworkCavalcadeDispel.test.js
// (this file pins delegation only). Consumer modal-wiring lives in useCharActionsModalHandlers.*.
// The no-uses-and-insufficient-SP refusal is pinned once across all three confirm lanes
// (heal/dispel/repair share consumeUse's not-ok path); consumeUse's own refusal return is
// observed through those popups — no separate direct test.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    handle,
    consumeUse,
    confirmClockworkCavalcadeHeal,
    confirmClockworkCavalcadeDispel,
    confirmClockworkCavalcadeRepair,
} from './clockworkCavalcadeHandler.js';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

vi.mock('./clockworkCavalcadeDispel.js', () => ({
    dispelSpellsOnTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

// Mocked metamagic — the real sorcery-point fallback lives in useMetamagic,
// not here; this file pins the 4-arg spend call once (see consumeUse).
vi.mock('../../../../hooks/combat/useMetamagic.js', () => ({
    spendSorceryPoints: vi.fn(),
    getCurrentSorceryPoints: vi.fn(),
}));

vi.mock('../../../character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { dispelSpellsOnTarget } from './clockworkCavalcadeDispel.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { spendSorceryPoints, getCurrentSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getClassFeatures } from '../../../character/classFeatures.js';
import { addEntry } from '../../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const USES_KEY = 'clockworkCavalcadeUses';

function makeAction(overrides = {}) {
    return {
        name: 'Clockwork Cavalcade',
        automation: {
            type: 'clockwork_cavalcade',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestSorcerer',
        hitPoints: 60,
        resources: { sorcery_points: { current: 7 } },
        ...overrides,
    };
}

function makeCombatSummary(creatures = []) {
    return { creatures };
}

function getUsesCalls() {
    return useRuntimeState.setRuntimeValue.mock.calls.filter(
        (c) => c[1] === USES_KEY
    );
}

function abilityUseLog() {
    return addEntry.mock.calls.map(c => c[1]).find(l => l.type === 'ability_use');
}

function hpChangeLogs() {
    return addEntry.mock.calls.map(c => c[1]).filter(l => l.type === 'hp_change');
}

function conditionRemovalLogs() {
    return addEntry.mock.calls.map(c => c[1]).filter(l => l.type === 'condition');
}

describe('clockworkCavalcadeHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        getCurrentSorceryPoints.mockReturnValue(7);
        getClassFeatures.mockReturnValue({ maxSorceryPoints: 8 });
        isWithinRange.mockResolvedValue(true);
        dispelSpellsOnTarget.mockImplementation(async (targetName) => ({
            target: targetName,
            effects: [],
            buffs: [],
            conditions: [],
        }));
        getCombatContext.mockResolvedValue(makeCombatSummary([
            { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
            { name: 'Enemy', type: 'npc', currentHp: 40, maxHp: 40 },
        ]));
    });

    describe('handle', () => {
        it.each([
            ['defaults', 100, 7, { type: 'clockwork_cavalcade' }],
            ['automation overrides', 50, 5, { type: 'clockwork_cavalcade', maxHeal: 50, restoreCost: 5 }],
        ])('returns a clockworkCavalcade modal with %s maxHeal %i and restoreCost %i',
            async (_kind, maxHeal, restoreCost, automation) => {
                const action = makeAction({ automation });
                const result = await handle(action, makePlayerStats(), CAMPAIGN);

                expect(result.type).toBe('modal');
                expect(result.modalName).toBe('clockworkCavalcade');
                expect(result.payload).toEqual(expect.objectContaining({
                    featureName: 'Clockwork Cavalcade',
                    playerName: 'TestSorcerer',
                    campaignName: CAMPAIGN,
                    maxHeal,
                    restoreCost,
                    auto: automation,
                }));
            });

        it('gathers only creatures within range as targets', async () => {
            isWithinRange.mockImplementation(async (_from, targetName) => targetName === 'Ally');

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(result.payload.creatureTargets).toEqual([
                { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
            ]);
        });

        it('returns a popup when no uses remain and SP are insufficient', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('0');
            getCurrentSorceryPoints.mockReturnValue(5);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade has no uses remaining (recharges on a Long Rest). ' +
                'You need 7 Sorcery Points to restore it, but you only have 5.'
            );
            expect(spendSorceryPoints).not.toHaveBeenCalled();
            // W13=G12c promotion (G11-a list): exactly one refusal row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'clockwork_cavalcade_refused',
                reason: 'no_uses_insufficient_sorcery_points',
                description: 'Clockwork Cavalcade refused: no uses remaining (recharges on a Long Rest) and only 5 Sorcery Points available to restore it (7 required). Nothing spent.',
            }));
        });

        it('does not spend SP or touch uses when reopening at 0 uses with sufficient SP', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('0');

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(result.type).toBe('modal');
            expect(spendSorceryPoints).not.toHaveBeenCalled();
            expect(getUsesCalls()).toHaveLength(0);
        });
    });

    describe('consumeUse', () => {
        it('decrements uses when a use remains', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('2');

            const result = await consumeUse(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(result).toEqual({ ok: true, spentSP: 0, usesLeft: 1 });
            const calls = getUsesCalls();
            expect(calls).toHaveLength(1);
            expect(calls[0]).toEqual(['TestSorcerer', USES_KEY, 1, CAMPAIGN]);
        });

        it('spends SP to restore a use when none remain, writing 1 then consuming to 0', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('0');

            const result = await consumeUse(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', 7, CAMPAIGN, 8);
            expect(result).toEqual({ ok: true, spentSP: 7, usesLeft: 0 });
            const calls = getUsesCalls();
            expect(calls).toEqual([
                ['TestSorcerer', USES_KEY, 1, CAMPAIGN],
                ['TestSorcerer', USES_KEY, 0, CAMPAIGN],
            ]);
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer restored Clockwork Cavalcade by spending 7 Sorcery Points.',
            }));
        });

        // NaN-GATE family PART 2(1) (fixpass⚠#360): getUsesRemaining coerces a
        // non-numeric uses bucket to NaN through Number(), and `NaN <= 0` is
        // FALSE — pre-fix the restore branch was skipped and the spend line's
        // Math.max(0, NaN − 1) RETURNED NaN (Math.max with a NaN argument is
        // NaN) into the bucket. The guard refuses with this leg's own refused
        // shape (static copy): loud console.error, ZERO writes. The restore
        // branch's SP spend is unreachable on a corrupt bucket too.
        // Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when the uses bucket is %s — NaN would sail past `<= 0` into the clamp write', async (_label, uses) => {
            useRuntimeState.getRuntimeValue.mockReturnValue(uses);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await consumeUse(makeAction(), makePlayerStats(), CAMPAIGN);

                expect(result).toEqual({ ok: false, reason: 'Clockwork Cavalcade has no uses remaining.' });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[clockworkCavalcade] Refusing use consume — stored uses bucket is not a finite number:',
                    'TestSorcerer',
                );
                expect(getUsesCalls()).toEqual([]);
                expect(spendSorceryPoints).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string uses bucket still decrements', async () => {
            // The guard checks FINITENESS, not typeof — '2' coerces finite and spends.
            useRuntimeState.getRuntimeValue.mockReturnValue('2');

            const result = await consumeUse(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(result).toEqual({ ok: true, spentSP: 0, usesLeft: 1 });
            expect(getUsesCalls()).toEqual([['TestSorcerer', USES_KEY, 1, CAMPAIGN]]);
        });
    });

    describe('confirmClockworkCavalcadeHeal', () => {
        it('heals across the distribution, consumes a use, logs both lanes and reports totals', async () => {
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (key === 'currentHitPoints') return 20;
                if (key === 'hitPoints') return 50;
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
                { name: 'Enemy', type: 'npc', currentHp: 30, maxHp: 40 },
            ]));

            const result = await confirmClockworkCavalcadeHeal(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                { Ally: 30, Enemy: 10 },
                100
            );

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Ally', 30, CAMPAIGN);
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Enemy', 10, CAMPAIGN);
            expect(getUsesCalls()).toEqual([['TestSorcerer', USES_KEY, 0, CAMPAIGN]]);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Heal) restored 40 HP across 2 creature(s) in the Cube: Ally (+30 HP), Enemy (+10 HP).'
            );
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer used Clockwork Cavalcade (Heal), restoring 40 HP across 2 creature(s): Ally (+30 HP), Enemy (+10 HP).',
            }));
            // Player maxHp comes from runtime (50), NPC maxHp from combatSummary (40).
            const allyLog = hpChangeLogs().find(l => l.targetName === 'Ally');
            expect(allyLog).toEqual(expect.objectContaining({ delta: 30, currentHp: 50, maxHp: 50, isHealing: true }));
            const enemyLog = hpChangeLogs().find(l => l.targetName === 'Enemy');
            expect(enemyLog).toEqual(expect.objectContaining({ delta: 10, currentHp: 40, maxHp: 40, isHealing: true }));
        });

        // FT-046 slice-then-gate (owner ruling 2026-12-17; siblings
        // confirmEncouragingSong / confirmPsychicWhispers): the use spend gates
        // on a NON-EMPTY distribution slice — pre-fix consumeUse ran BEFORE the
        // distribution was read, so an empty confirm spent a use (or restored
        // it with Sorcery Points) and healed nothing. The honest ability_use
        // row + popup stay unconditional (#466 honest-event-record).
        it.each([
            ['an empty distribution', {}],
            ['a missing distribution', undefined],
        ])('%s consumes no use — the heal lane is free on an empty confirm', async (_label, distribution) => {
            useRuntimeState.getRuntimeValue.mockReturnValue('1');

            const result = await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, distribution, 100);

            expect(getUsesCalls()).toEqual([]);
            expect(spendSorceryPoints).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer used Clockwork Cavalcade (Heal), restoring 0 HP across 0 creature(s): none.',
            }));
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Heal) restored 0 HP across 0 creature(s) in the Cube: none.'
            );
        });

        // No-fallback law (fixpass#473 census — the player-leg max face; the #361
        // PART 2(3) remainder): resolveCubeTargetMaxHp returns RAW Number(storedMax)
        // for PLAYER targets — a corrupt bucket yields NaN, and while `NaN > 0` skips
        // the heal, the NaN still flows UNGATED into the hp_change log row + the
        // returned healAmount → totalHealed → the ability_use row and popup; an
        // INFINITE stored max makes missingHp Infinity so a real (uncapped) heal
        // fires. Pre-#473 the retired playerStats.hitPoints tail could ALSO have
        // shadowed these faces with the caster's finite frame (the #397 shape) — dead
        // since the tail retirement. The dedicated max-face guard refuses with this
        // function's own inert-`null` skip (the caller `continue`s): loud
        // console.error naming the runtime bucket, ZERO heal writes, NO hp_change row
        // for the corrupt target. (The use is already consumed by consumeUse's
        // #361-guarded spend before the loop — pre-existing structure.) The finite
        // heal face is pinned by the test above. Finiteness, not typeof.
        it.each([
            ['a non-numeric string', 'abc', '"abc"'],
            ['an object', {}, '{}'],
            ['a literal NaN', NaN, 'null'],
            ['an infinite number', Infinity, 'null'],
        ])('refuses the cube heal with zero heal writes when the player target hitPoints is %s', async (_label, corrupt, jsonBody) => {
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'Ally' && key === 'hitPoints') return corrupt;
                if (name === 'Ally' && key === 'currentHitPoints') return 20;
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
            ]));
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Ally: 30 }, 100);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    `[clockworkCavalcade] refusing cube heal of Ally — unresolvable target maxHp (runtime 'hitPoints'=${jsonBody}, no combatSummary row max). No clamp, no write, no log row.`
                );
                // THE FIX: no heal applied, no hp_change row for the corrupt target.
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(hpChangeLogs()).toEqual([]);
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('caps total healing at the pool', async () => {
            useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
                if (key === USES_KEY) return '1';
                if (key === 'currentHitPoints') return 1;
                if (key === 'hitPoints') return 100;
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 1, maxHp: 100 },
                { name: 'Enemy', type: 'npc', currentHp: 1, maxHp: 100 },
            ]));

            await confirmClockworkCavalcadeHeal(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                { Ally: 80, Enemy: 80 },
                100
            );

            const total = applyHealingToTarget.mock.calls.reduce((sum, c) => sum + c[2], 0);
            expect(total).toBe(100);
        });

        it('clamps each heal to the target missing HP (player runtime HP, NPC summary HP) and caps the log at max', async () => {
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 1, maxHp: 1 },
                { name: 'Enemy', type: 'npc', currentHp: 30, maxHp: 40 },
                { name: 'Wounded', type: 'player', currentHp: 1, maxHp: 1 },
            ]));
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'Ally' && key === 'currentHitPoints') return 133;
                if (name === 'Ally' && key === 'hitPoints') return 143;
                if (name === 'Wounded' && key === 'currentHitPoints') return 140;
                if (name === 'Wounded' && key === 'hitPoints') return 143;
                return null;
            });

            const result = await confirmClockworkCavalcadeHeal(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                { Ally: 50, Enemy: 50, Wounded: 63 },
                100
            );

            // Ally: 143-133 = 10 missing; Enemy: 40-30 = 10 missing; Wounded: 143-140 = 3 missing.
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Ally', 10, CAMPAIGN);
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Enemy', 10, CAMPAIGN);
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Wounded', 3, CAMPAIGN);
            const woundedLog = hpChangeLogs().find(l => l.targetName === 'Wounded');
            expect(woundedLog).toEqual(expect.objectContaining({ delta: 3, currentHp: 143, maxHp: 143, isHealing: true }));
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Heal) restored 23 HP across 3 creature(s) in the Cube: Ally (+10 HP), Enemy (+10 HP), Wounded (+3 HP).'
            );
        });

        it('heals player targets from runtime HP despite combatSummary stub maxHp:1 (CLA-055)', async () => {
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
                { name: 'FeyRanger', type: 'player', currentHp: 1, maxHp: 1 },
            ]));
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'AasimarTest' && key === 'currentHitPoints') return 80;
                if (name === 'AasimarTest' && key === 'hitPoints') return 143;
                if (name === 'FeyRanger' && key === 'currentHitPoints') return 40;
                if (name === 'FeyRanger' && key === 'hitPoints') return 89;
                return null;
            });

            const result = await confirmClockworkCavalcadeHeal(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                { AasimarTest: 63, FeyRanger: 37 },
                100
            );

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'AasimarTest', 63, CAMPAIGN);
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'FeyRanger', 37, CAMPAIGN);
            const aasimarLog = hpChangeLogs().find(l => l.targetName === 'AasimarTest');
            expect(aasimarLog).toEqual(expect.objectContaining({
                delta: 63, currentHp: 143, maxHp: 143, isHealing: true,
            }));
            const rangerLog = hpChangeLogs().find(l => l.targetName === 'FeyRanger');
            expect(rangerLog).toEqual(expect.objectContaining({
                delta: 37, currentHp: 77, maxHp: 89, isHealing: true,
            }));
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Heal) restored 100 HP across 2 creature(s) in the Cube: AasimarTest (+63 HP), FeyRanger (+37 HP).'
            );
            expect(getUsesCalls()).toEqual([['TestSorcerer', USES_KEY, 0, CAMPAIGN]]);
        });
    });

    // fixpass#473 census (healer-frame tail retirement — the #378/#397 idiom applied
    // to this lane, the SIXTH landing): resolveCubeTargetMaxHp's retired
    // `Number(playerStats.hitPoints) || (creature ? ... : 0)` tail (player leg) and
    // `Number(creature.maxHp) || 0` coercion (monster leg) fabricated a FINITE
    // ceiling for a bucket-less/corrupt row — the caster's 60 became the target's max
    // (the #397 healer-frame shape: the #361 guard PASSED → a real clamped heal at
    // the caster's ceiling + a lying hp_change row stamped maxHp 60), or a 0-ceiling
    // delta-0 row. The tails are deleted; an unresolvable max returns undefined into
    // the dedicated max-face guard: loud console.error, ZERO heal writes. The
    // bucket-seeded faces are pinned above; the restored row-max fallback (never the
    // caster frame) and the kept currentHp-face guard are pinned below.
    describe('unresolvable maxHp refusal (healer-frame tail retirement)', () => {
        it('refuses a bucket-less player target with no row max: loud console.error, zero heal writes, honest zero popup (the census face)', async () => {
            // 'Ghost' is absent from combatSummary AND has no runtime 'hitPoints'
            // bucket — pre-fix the tail fabricated the caster's 60 as its ceiling and
            // a real heal fired at that frame (currentHitPoints 10 → 50 missing).
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'Ghost' && key === 'currentHitPoints') return 10;
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([]));
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Ghost: 30 }, 100);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    "[clockworkCavalcade] refusing cube heal of Ghost — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No clamp, no write, no log row."
                );
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(hpChangeLogs()).toEqual([]);
                expect(result.payload.description).toBe(
                    'Clockwork Cavalcade (Heal) restored 0 HP across 0 creature(s) in the Cube: none.'
                );
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it.each([
            ['a corrupt string maxHp', 'abc'],
            ['a missing maxHp', undefined],
        ])('refuses a monster row with %s: loud console.error, zero heal writes (monster leg)', async (_label, corruptMax) => {
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Golem', type: 'npc', currentHp: 20, maxHp: corruptMax },
            ]));
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Golem: 30 }, 100);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    "[clockworkCavalcade] refusing cube heal of Golem — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No clamp, no write, no log row."
                );
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(hpChangeLogs()).toEqual([]);
                expect(result.payload.description).toBe(
                    'Clockwork Cavalcade (Heal) restored 0 HP across 0 creature(s) in the Cube: none.'
                );
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('refuses a corrupt currentHitPoints bucket with the lane guard message and zero heal writes (currentHp face)', async () => {
            // The max face is pre-validated finite (bucket 50) — the surviving
            // #361 PART 2(3) face is the corrupt stored currentHitPoints bucket.
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'Ally' && key === 'hitPoints') return 50;
                if (name === 'Ally' && key === 'currentHitPoints') return 'abc';
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
            ]));
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Ally: 30 }, 100);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[clockworkCavalcade] Refusing cube heal — stored HP bucket is not a finite number:',
                    'Ally',
                );
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(hpChangeLogs()).toEqual([]);
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('falls back to the player row max — never the caster frame — when the runtime bucket is absent (CLA-055)', async () => {
            // Ally has a combatSummary row (maxHp 50) but NO runtime 'hitPoints'
            // bucket: pre-fix the tail shadowed the row with the caster's 60 (the log
            // row would stamp maxHp 60). Post-fix the row max is the ceiling.
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === USES_KEY) return '1';
                if (name === 'Ally' && key === 'currentHitPoints') return 20;
                return null;
            });
            getCombatContext.mockResolvedValue(makeCombatSummary([
                { name: 'Ally', type: 'player', currentHp: 20, maxHp: 50 },
            ]));

            const result = await confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Ally: 30 }, 100);

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Ally', 30, CAMPAIGN);
            const allyLog = hpChangeLogs().find(l => l.targetName === 'Ally');
            expect(allyLog).toEqual(expect.objectContaining({ delta: 30, currentHp: 50, maxHp: 50, isHealing: true }));
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Heal) restored 30 HP across 1 creature(s) in the Cube: Ally (+30 HP).'
            );
        });
    });

    describe('confirmClockworkCavalcadeDispel', () => {
        it('dispels spells on each selected target, consumes a use, and reports the no-spells-found popup', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('1');

            const result = await confirmClockworkCavalcadeDispel(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                ['Ally', 'Enemy']
            );

            expect(dispelSpellsOnTarget).toHaveBeenCalledWith('Ally', CAMPAIGN);
            expect(dispelSpellsOnTarget).toHaveBeenCalledWith('Enemy', CAMPAIGN);
            expect(getUsesCalls()).toEqual([['TestSorcerer', USES_KEY, 0, CAMPAIGN]]);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Dispel): No spells of level 6 or lower were found on the selected creature(s).'
            );
        });

        // FT-046 slice-then-gate (owner ruling 2026-12-17): the use spend gates
        // on a NON-EMPTY target slice — pre-fix consumeUse ran BEFORE the target
        // list was read, so a zero-target confirm burned the use for nothing.
        // The honest ability_use row + popup stay unconditional.
        it.each([
            ['an empty selection', []],
            ['a missing selection', undefined],
        ])('%s consumes no use — the dispel lane is free on a zero-target confirm', async (_label, selectedTargets) => {
            useRuntimeState.getRuntimeValue.mockReturnValue('1');

            const result = await confirmClockworkCavalcadeDispel(makeAction(), makePlayerStats(), CAMPAIGN, selectedTargets);

            expect(getUsesCalls()).toEqual([]);
            expect(spendSorceryPoints).not.toHaveBeenCalled();
            expect(dispelSpellsOnTarget).not.toHaveBeenCalled();
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer used Clockwork Cavalcade (Dispel) on 0 creature(s), ending 0 spell effect(s) of level 6 or lower.',
            }));
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Dispel): No spells of level 6 or lower were found on the selected creature(s).'
            );
        });

        it('counts every removed effect and logs each condition entry (string and object)', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('1');
            dispelSpellsOnTarget.mockResolvedValueOnce({
                target: 'Ally',
                effects: [{ effect: 'bless' }],
                buffs: [{ name: 'Mage Armor' }],
                conditions: ['paralyzed', { key: 'restrained' }],
            });

            const result = await confirmClockworkCavalcadeDispel(
                makeAction(),
                makePlayerStats(),
                CAMPAIGN,
                ['Ally']
            );

            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Dispel) ended 4 spell effect(s) of level 6 or lower on 1 creature(s): ' +
                'Ally: 1 spell effect(s), 1 buff(s), 2 condition(s).'
            );
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer used Clockwork Cavalcade (Dispel) on 1 creature(s), ending 4 spell effect(s) of level 6 or lower.',
            }));
            expect(conditionRemovalLogs().map(l => l.condition)).toEqual(['paralyzed', 'restrained']);
            for (const log of conditionRemovalLogs()) {
                expect(log).toEqual(expect.objectContaining({
                    type: 'condition',
                    action: 'removed',
                    characterName: 'Ally',
                    reason: 'Clockwork Cavalcade (Dispel)',
                }));
            }
        });
    });

    describe('confirmClockworkCavalcadeRepair', () => {
        it('consumes a use and logs the repair', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue('1');

            const result = await confirmClockworkCavalcadeRepair(makeAction(), makePlayerStats(), CAMPAIGN);

            expect(getUsesCalls()).toEqual([['TestSorcerer', USES_KEY, 0, CAMPAIGN]]);
            expect(abilityUseLog()).toEqual(expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestSorcerer',
                abilityName: 'Clockwork Cavalcade',
                description: 'TestSorcerer used Clockwork Cavalcade (Repair). Damaged objects within the 30-foot Cube are repaired instantly.',
            }));
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Clockwork Cavalcade (Repair) — damaged objects in the 30-foot Cube are repaired instantly.'
            );
        });
    });

    describe('no uses and insufficient SP across all confirm lanes', () => {
        it.each([
            ['heal', () => confirmClockworkCavalcadeHeal(makeAction(), makePlayerStats(), CAMPAIGN, { Ally: 10 }, 100)],
            ['dispel', () => confirmClockworkCavalcadeDispel(makeAction(), makePlayerStats(), CAMPAIGN, ['Ally'])],
            ['repair', () => confirmClockworkCavalcadeRepair(makeAction(), makePlayerStats(), CAMPAIGN)],
        ])('%s returns a not-consumed popup — nothing spent, healed, dispelled or logged',
            async (_lane, run) => {
                useRuntimeState.getRuntimeValue.mockReturnValue('0');
                getCurrentSorceryPoints.mockReturnValue(3);

                const result = await run();

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.description).toBe(
                    'Clockwork Cavalcade has no uses remaining. You need 7 Sorcery Points to restore it, but you only have 3.'
                );
                expect(spendSorceryPoints).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(dispelSpellsOnTarget).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(getUsesCalls()).toHaveLength(0);
            });
    });
});