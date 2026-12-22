// @maintained-by-ai 2026-10-15
// Lane: handle() seam ONLY — not-active guard, arcane_ward_bonus_action →
// 'arcaneWardRestore' modal routing, and the full projected_ward absorption lane
// (no-combat / no-target / out-of-range / no-damage guards, absorption math,
// damage-record consumption, target-HP rollback-skip, corrupt ward-bucket
// refusal — NaN-GATE family, fixpass⚠#362-filed write leak — and the corrupt
// projectedWardDamage rawDamage refusal, the fixpass⚠#366-filed same-lane
// remainder).
// Routing note: automation/index.js imports `handle` twice (as handleArcaneWard AND
// handleArcaneWardBonusActionRestore) and maps all three keys arcane_ward /
// projected_ward / arcane_ward_bonus_action to that SAME handle().
// Census 2026-12-14 (module-census family item): the formerly orphan-flagged
// onArcaneWardBonusActionRestore / onArcaneWardRestore / onArcaneWardDestroy /
// onArcaneWardLevelUp exports and their dedicated pins were DELETED (zero production
// consumers); this module now exports only handle() and onAbjurationSpellCast.
// Sibling lanes (do not duplicate here):
//   arcaneWardLifecycle.test.js — onAbjurationSpellCast ward creation/restoration.
import {
    handle,
} from './arcaneWardHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

import { isWithinRange } from '../../../rules/combat/rangeCheck.js';

const campaignName = 'test-campaign';

function makeWizardStats(name, level, intBonus) {
    return {
        name,
        rules: '2024',
        level,
        abilities: [{ name: 'Intelligence', bonus: intBonus }],
    };
}

function setMocks(runtimeImpl, combatSummary = null, target = null) {
    getRuntimeValue.mockImplementation(runtimeImpl);
    if (combatSummary) getCombatSummary.mockReturnValue(combatSummary);
    if (target !== null) getTargetFromAttacker.mockReturnValue(target);
}

function wardRuntime(targetName, wardHp, wardMax, projectedDamage, targetCurrentHp, targetMaxHp) {
    return (player, key) => {
        if (key === 'arcaneWardActive') return true;
        if (key === 'arcaneWardHp') return wardHp;
        if (key === 'arcaneWardMax') return wardMax;
        if (player === targetName && key === 'projectedWardDamage') return projectedDamage;
        if (player === targetName && key === 'currentHitPoints') return targetCurrentHp;
        if (player === targetName && key === 'maxHitPoints') return targetMaxHp;
        return undefined;
    };
}

function combatContext(wizardName, targetName) {
    return {
        creatures: [
            { name: wizardName, targetName },
            { name: targetName },
        ],
        activeCreatureName: wizardName,
    };
}

function projectedWardAction(name = 'Arcane Ward') {
    // Disk shape (fixpass#1118 S49 face [d] no-legacy migration): BOTH disk
    // rows (classes.json + 2024/classes.json Projected Ward) author range 30
    // numeric — the handler's retired `auto.range ?? 30` press tail is gone,
    // so fixtures carry the declared face like the collector-guarded
    // production rows.
    return { name, automation: { type: 'projected_ward', range: 30 } };
}

describe('arcaneWardHandler handle()', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('ward not active', () => {
        it('returns info popup directing user to cast an Abjuration spell', async () => {
            setMocks((player, key) => {
                if (key === 'arcaneWardActive') return false;
                return undefined;
            });

            const result = await handle(
                { name: 'Arcane Ward', description: 'Create a magical ward...' },
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Arcane Ward');
            expect(result.payload.description).toContain('not active');
            expect(result.payload.description).toContain('Abjuration');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('bonus action automation type', () => {
        it('routes arcane_ward_bonus_action to the arcaneWardRestore modal with the action payload', async () => {
            setMocks((player, key) => {
                if (key === 'arcaneWardActive') return true;
                return undefined;
            });

            const action = { name: 'Arcane Ward', automation: { type: 'arcane_ward_bonus_action' } };
            const result = await handle(
                action,
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('arcaneWardRestore');
            expect(result.payload).toEqual({ action });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('projected ward guards', () => {
        it('returns info popup when there is no combat summary', async () => {
            getCombatSummary.mockReturnValue(null);
            setMocks((player, key) => {
                if (key === 'arcaneWardActive') return true;
                if (key === 'arcaneWardHp') return 5;
                if (key === 'arcaneWardMax') return 13;
                return undefined;
            });

            const result = await handle(
                projectedWardAction(),
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.automationType).toBe('projected_ward');
            expect(result.payload.description).toContain('Arcane Ward is active');
            expect(result.payload.description).toContain('No combat context available');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('returns info popup when no target is selected', async () => {
            getCombatSummary.mockReturnValue({
                creatures: [{ name: 'TestWizard' }],
                activeCreatureName: 'TestWizard',
            });
            getTargetFromAttacker.mockReturnValue(null);
            setMocks((player, key) => {
                if (key === 'arcaneWardActive') return true;
                if (key === 'arcaneWardHp') return 8;
                if (key === 'arcaneWardMax') return 13;
                return undefined;
            });

            const result = await handle(
                projectedWardAction(),
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.automationType).toBe('projected_ward');
            expect(result.payload.description).toContain('No target selected');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('returns info popup when target is out of range, consuming nothing', async () => {
            isWithinRange.mockResolvedValueOnce(false);
            setMocks(
                wardRuntime('Goblin', 8, 13, { rawDamage: 7 }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );

            const result = await handle(
                { name: 'Projected Ward', automation: { type: 'projected_ward', range: 30 } },
                makeWizardStats('TestWizard', 6, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('out of range');
            expect(isWithinRange).toHaveBeenCalledWith('TestWizard', 'Goblin', 30);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('returns info when projectedWardDamage is undefined, writing nothing', async () => {
            setMocks(
                wardRuntime('Goblin', 8, 13, undefined, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );

            const result = await handle(
                projectedWardAction(),
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No recent damage detected');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('projected ward absorption', () => {
        it.each([
            { label: 'full', wardHp: 10, wardMax: 15, projectedDamage: { rawDamage: 7 }, targetCurrentHp: 5, targetMaxHp: 10, expectedTargetHp: 10, expectedWardHp: 3, allAbsorbed: true },
            { label: 'partial', wardHp: 5, wardMax: 13, projectedDamage: { rawDamage: 12 }, targetCurrentHp: 8, targetMaxHp: 15, expectedTargetHp: 13, expectedWardHp: 0, allAbsorbed: false },
            { label: 'zero absorption (ward empty)', wardHp: 0, wardMax: 13, projectedDamage: { rawDamage: 7 }, targetCurrentHp: 5, targetMaxHp: 10, expectedTargetHp: 5, expectedWardHp: null, allAbsorbed: false },
        ])('absorbs $label: wardHp=$wardHp, max=$wardMax, damage=$projectedDamage, targetHp=$targetCurrentHp, maxHp=$targetMaxHp → targetHp=$expectedTargetHp, wardHp=$expectedWardHp, allAbsorbed=$allAbsorbed',
            async ({ wardHp, wardMax, projectedDamage, targetCurrentHp, targetMaxHp, expectedTargetHp, expectedWardHp, allAbsorbed }) => {
                setMocks(
                    wardRuntime('Goblin', wardHp, wardMax, projectedDamage, targetCurrentHp, targetMaxHp),
                    combatContext('TestWizard', 'Goblin'),
                    { name: 'Goblin' },
                );

                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.automationType).toBe('projected_ward');
                // The row DECLARES range 30 (disk shape) — the declared value
                // rides verbatim into the range check (the retired `?? 30`
                // fabrication is gone; S49 face [d]).
                expect(isWithinRange).toHaveBeenCalledWith('TestWizard', 'Goblin', 30);
                expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'currentHitPoints', expectedTargetHp, campaignName);
                if (expectedWardHp !== null) {
                    expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', expectedWardHp, campaignName);
                    // the damage record is consumed so the same hit can't be absorbed twice
                    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'projectedWardDamage', null, campaignName);
                } else {
                    expect(setRuntimeValue).not.toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', expect.any(Number), campaignName);
                    expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'projectedWardDamage', null, campaignName);
                }
                expect(addEntry).toHaveBeenCalledTimes(2);
                expect(addEntry).toHaveBeenNthCalledWith(
                    1,
                    campaignName,
                    expect.objectContaining({
                        type: 'ability_use',
                        characterName: 'TestWizard',
                        abilityName: 'Arcane Ward',
                    }),
                );
                expect(addEntry).toHaveBeenNthCalledWith(
                    2,
                    campaignName,
                    expect.objectContaining({
                        type: 'ward_absorbed',
                        targetName: 'Goblin',
                        wizardName: 'TestWizard',
                        remainingWardHp: expect.any(Number),
                    }),
                );
                if (allAbsorbed) {
                    expect(result.payload.description).toContain('All damage absorbed');
                } else {
                    expect(result.payload.description).toContain('remaining damage');
                }
            },
        );

        it('skips the target HP rollback when currentHitPoints is missing, still paying down the ward', async () => {
            setMocks(
                (player, key) => {
                    if (key === 'arcaneWardActive') return true;
                    if (key === 'arcaneWardHp') return 10;
                    if (key === 'arcaneWardMax') return 13;
                    if (player === 'Goblin' && key === 'projectedWardDamage') return { rawDamage: 7 };
                    // currentHitPoints intentionally not set
                    return undefined;
                },
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );

            const result = await handle(
                projectedWardAction(),
                makeWizardStats('TestWizard', 5, 3),
                campaignName,
            );

            expect(result.type).toBe('popup');
            expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'currentHitPoints', expect.any(Number), campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'arcaneWardHp', 3, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'projectedWardDamage', null, campaignName);
        });
    });

    // NaN-GATE family (the fixpass⚠#362-filed projected-absorption WRITE leak):
    // the projected_ward lane coerces arcaneWardHp / arcaneWardMax through
    // Number(x ?? 0); a corrupt bucket → NaN, Math.min RETURNS NaN with a NaN
    // argument, and the restoreProjectedTargetHp write is UNCONDITIONAL — the
    // absorbed>0 gate sits AFTER it, so pre-fix NaN landed in the target's
    // currentHitPoints. Both default legs are provably finite (?? 0), so
    // non-finite is a corrupt bucket only. Refuse loudly, ZERO writes, static
    // player-facing copy, no W13=A refusal row (a corrupt store is not an
    // exhaustion row). The guard's `||` covers BOTH buckets (corrupting
    // arcaneWardMax trips the same check). Finiteness, not typeof.
    describe('projected ward corrupt ward buckets', () => {
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses the projected absorption loudly with zero writes when arcaneWardHp is %s', async (_label, wardHp) => {
            setMocks(
                wardRuntime('Goblin', wardHp, 13, { rawDamage: 7 }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Arcane Ward',
                        automationType: 'projected_ward',
                        description: 'Arcane Ward could not absorb — its stored HP is invalid. No damage was absorbed and no HP was restored.',
                        automation: { type: 'projected_ward', range: 30 },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[arcaneWardHandler] Refusing ward absorption — stored ward HP bucket is not a finite number:',
                    'TestWizard',
                );
                // ZERO-write census: no target-HP restore (the leak), no ward
                // write, no damage-record consumption, no log rows.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                // Validate-first: the guard fires before the combat read.
                expect(getCombatSummary).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses the projected absorption loudly with zero writes when arcaneWardMax is %s', async (_label, wardMax) => {
            setMocks(
                wardRuntime('Goblin', 8, wardMax, { rawDamage: 7 }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Arcane Ward',
                        automationType: 'projected_ward',
                        description: 'Arcane Ward could not absorb — its stored HP is invalid. No damage was absorbed and no HP was restored.',
                        automation: { type: 'projected_ward', range: 30 },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[arcaneWardHandler] Refusing ward absorption — stored ward HP bucket is not a finite number:',
                    'TestWizard',
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(getCombatSummary).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: numeric-string ward buckets still absorb exactly, silently', async () => {
            // The guard checks FINITENESS, not typeof — '7'/'13' coerce finite
            // and must ride the historical path exactly (no over-refusal).
            setMocks(
                wardRuntime('Goblin', '7', '13', { rawDamage: 5 }, 3, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result.type).toBe('popup');
                // absorbed = min(5, 7) = 5 → target 3+5 = 8 (capped at max 10),
                // ward 7-5 = 2, damage record consumed — exact write census.
                expect(setRuntimeValue.mock.calls).toEqual([
                    ['Goblin', 'currentHitPoints', 8, campaignName],
                    ['TestWizard', 'arcaneWardHp', 2, campaignName],
                    ['Goblin', 'projectedWardDamage', null, campaignName],
                ]);
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    // NaN-GATE family (the fixpass⚠#366-filed same-lane remainder — the
    // UNGUARDED rawDamage face): the projected_ward lane reads
    // latestDamage?.rawDamage with NO coercion; the `!rawDamage || rawDamage
    // <= 0` gate ADMITS corrupt truthy faces ('abc', {}, Infinity — all
    // truthy, `<= 0` false) → Math.min RETURNS NaN with a NaN argument and
    // the restoreProjectedTargetHp write is UNCONDITIONAL (the absorbed>0
    // gate sits AFTER it), so pre-fix NaN landed in the target's
    // currentHitPoints; Infinity leaked into the log/popup prose as
    // "Infinity remaining damage". The ward-bucket guard does NOT cover this
    // face (rawDamage arrives after it). A literal NaN is falsy — it rides
    // the no-damage gate and never reaches the refusal. Finiteness, not
    // typeof.
    describe('projected ward corrupt damage record', () => {
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['an infinite number', Infinity],
        ])('refuses the projected absorption loudly with zero writes when rawDamage is %s', async (_label, rawDamage) => {
            setMocks(
                wardRuntime('Goblin', 8, 13, { rawDamage }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Arcane Ward',
                        automationType: 'projected_ward',
                        description: 'Arcane Ward could not absorb — its recorded damage is invalid. No damage was absorbed and no HP was restored.',
                        automation: { type: 'projected_ward', range: 30 },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[arcaneWardHandler] Refusing ward absorption — projectedWardDamage record is not a finite number:',
                    'Goblin',
                );
                // ZERO-write census: no target-HP restore (the leak), no ward
                // write, no damage-record consumption, no log rows. The
                // Infinity prose leak ("Infinity remaining damage") dies
                // with the refusal — no log/popup prose is built.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('a literal NaN rawDamage rides the falsy no-damage gate, writing nothing', async () => {
            // NaN is falsy — the historical `!rawDamage` gate catches it BEFORE
            // the finiteness guard, so it never rides the refusal lane. Pinned
            // so a future tightening cannot silently turn it into a refusal.
            setMocks(
                wardRuntime('Goblin', 8, 13, { rawDamage: NaN }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('No recent damage detected');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string rawDamage still absorbs exactly, silently', async () => {
            // The guard checks FINITENESS, not typeof — '7' coerces finite and
            // must ride the historical path exactly (no over-refusal).
            setMocks(
                wardRuntime('Goblin', 8, 13, { rawDamage: '7' }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    projectedWardAction(),
                    makeWizardStats('TestWizard', 5, 3),
                    campaignName,
                );

                expect(result.type).toBe('popup');
                // absorbed = min(7, 8) = 7 → target 5+7 = 12 (capped at max 10),
                // ward 8-7 = 1, damage record consumed — exact write census.
                expect(setRuntimeValue.mock.calls).toEqual([
                    ['Goblin', 'currentHitPoints', 10, campaignName],
                    ['TestWizard', 'arcaneWardHp', 1, campaignName],
                    ['Goblin', 'projectedWardDamage', null, campaignName],
                ]);
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    // No-fallback law (charter Class A — fixpass#1118 S49 face [d], the
    // #1107 resolveAutomationRangeFeet family + the #1116 face-[c]
    // collector-guard sibling): the retired `auto.range ?? 30` press tail is
    // FLIPPED — a row whose range is not a positive finite number refuses
    // LOUDLY at projectWardAbsorption entry (console.error + range_invalid
    // refusal row + popup), BEFORE the ward-bucket reads, the combat reads
    // and every write. Census: BOTH disk rows author range 30 numeric and the
    // collector lane now drops range-less rows before they become reaction
    // rows — every face below is corrupt-only on a direct feed. Validation
    // mirrors the collector guard face-for-face. The healthy control is the
    // migrated projectedWardAction default (range: 30, disk shape) exercised
    // by the absorption battery above (isWithinRange pinned at the DECLARED
    // 30).
    describe('projected ward corrupt row range', () => {
        it.each([
            ['range absent', { type: 'projected_ward' }],
            ['range zero', { type: 'projected_ward', range: 0 }],
            ['range negative', { type: 'projected_ward', range: -5 }],
            ['range a string', { type: 'projected_ward', range: '30_ft' }],
            ['range NaN', { type: 'projected_ward', range: NaN }],
        ])('refuses loudly with zero writes when the row carries %s — the retired `?? 30` fabrication is gone', async (_label, automation) => {
            // Ward active + healthy buckets + a damage record present: the
            // RANGE guard is the sole defect and must fire FIRST.
            setMocks(
                wardRuntime('Goblin', 8, 13, { rawDamage: 7 }, 5, 10),
                combatContext('TestWizard', 'Goblin'),
                { name: 'Goblin' },
            );
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    { name: 'Projected Ward', automation },
                    makeWizardStats('TestWizard', 6, 3),
                    campaignName,
                );

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Projected Ward',
                        automationType: 'projected_ward',
                        description: "Projected Ward refused: the automation row's projection range could not be resolved. Nothing spent.",
                        automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[arcaneWardHandler] Refusing ward projection — automation row carries no usable range (never fabricate):',
                    automation,
                );
                // Validate-first: the guard fires before the range check.
                expect(isWithinRange).not.toHaveBeenCalled();
                // ZERO writes: no target-HP restore, no ward write, no
                // damage-record consumption.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // Exactly one log row — the fleet refusal row (the guard
                // precedes the ability_use/ward_absorbed rows).
                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'automation',
                    automationType: 'projected_ward_refused',
                    reason: 'range_invalid',
                    description: "Projected Ward refused: the automation row's projection range could not be resolved Nothing spent.",
                }));
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });
});
