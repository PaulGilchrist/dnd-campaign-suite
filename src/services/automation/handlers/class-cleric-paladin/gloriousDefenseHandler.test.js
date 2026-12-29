// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:44:27
// Deterministic contract tests for gloriousDefenseHandler: guard popups, the
// CHA-adjusted hit/miss verdict, counterattack side effects (rollback, uses
// decrement, log), and the hasGloriousDefenseActive predicate.
// damageRollback / logService / runtime store are mocked; infoPopup runs REAL
// (pure payload builder), so popup shapes are pinned end-to-end here.
// Seam notes:
// - automation/index.js dispatches 'glorious_defense' to handle() (registry pin
//   lives in automationCollector.types.test.js — never re-pin it here).
// - The counterattack roll consumer (triggerGloriousDefenseCounterAttack, its own
//   runtime keys and 'did not target you' guard) is covered by useLoggedDiceRollSaves.test.js.
// - gloriousDefenseBonus is intentionally ABSENT from combat context (this handler
//   applies the bonus retroactively); the absence-guard lives in
//   contextBuilder-sync.passives.test.js — keep that seam honest.
// - The uses POOL formula max(CHA,1) is pinned for the resource tracker in
//   trackedResourcesAdditional.test.js; the uses-default test here covers only this
//   handler's own runtime-key fallback (getRuntimeValue ?? usesMax) — not a duplicate.
// Full-string pins: copy changes to the popup/log prose must be mirrored here
// deliberately. Known quirks pinned as-is: target range is not enforced by the
// handler (upstream decides targeting), the outcome notes hardcode the feature
// name, and uses are still spent when no counterattack weapon exists.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
    rollbackDamage: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const { findLastAttack, rollbackDamage } = await import('../../common/damageRollback.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');

import { handle, hasGloriousDefenseActive } from './gloriousDefenseHandler.js';

const campaignName = 'test-campaign';
const playerName = 'Test Paladin';
const LONGSWORD = { name: 'Longsword', type: 'Action', range: 5, hitBonus: 7, damage: '1d8+3', damageType: 'Slashing' };

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 7,
        abilities: [{ name: 'Charisma', bonus: 3 }],
        attacks: [LONGSWORD],
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Glorious Defense',
        automation: {
            type: 'glorious_defense',
            effect: 'ac_bonus',
            range: '10_ft',
            casting_time: '1 reaction',
            ...overrides.automation,
        },
        ...overrides,
    };
}

// Key-based runtime mock — immune to the order/count of getRuntimeValue calls.
function mockRuntime(overrides = {}) {
    getRuntimeValue.mockImplementation((name, key) => overrides[`${name}|${key}`] ?? null);
}

// Default attack event: d20(9) + 7 = 16 vs AC 16 → hit; with CHA +3 (new AC 19) → miss.
// rollType: 'attack' is the canonical attack-lane stamp (attackPostProcessing.js) —
// the Q14 gate refuses anything else, so the fixture must carry it.
function mockLastAttack({ d20 = 9, bonus = 7, targetAc = 16, effectiveAc, hit = true, attackerName = 'Goblin', targetName = playerName, totalDamage = 10 } = {}) {
    findLastAttack.mockResolvedValue({
        attackEvent: { timestamp: 1700000000000, rollType: 'attack', d20, bonus, targetAc, effectiveAc, hit },
        attackerName,
        targetName,
        primaryDamage: totalDamage,
        secondaryDamage: 0,
        totalDamage,
        damageTypes: ['slashing'],
    });
}

const popupFor = (name, description, automation) => ({
    type: 'popup',
    payload: { type: 'automation_info', name, description, automation },
});

beforeEach(() => {
    vi.clearAllMocks();
    mockRuntime({ [`${playerName}|gloriousDefenseUses`]: 4 });
    rollbackDamage.mockResolvedValue(0);
});

describe('gloriousDefenseHandler.handle — guards', () => {
    it('denies when uses are exhausted — no attack lookup, no writes', async () => {
        mockRuntime({ [`${playerName}|gloriousDefenseUses`]: 0 });
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual(popupFor('Glorious Defense', 'Glorious Defense has no uses remaining. Recharges on a Long Rest.', action.automation));
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=G12c promotion (G11-a list): exactly one refusal row, zero
        // game-state writes.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'glorious_defense_refused',
            reason: 'no_uses_remaining',
            characterName: playerName,
            description: 'Glorious Defense refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
        }));
    });

    // NaN-GATE (fixpass#842 FENCE B lane 7): a corrupt gloriousDefenseUses
    // bucket coerces to NaN, `NaN <= 0` is FALSE — pre-fix the zero gate
    // PASSED and the spend wrote NaN−1 (the PP130 root-cause shape). The
    // hook twin (useLoggedDiceRollSaves:296-310) guards this SAME key with
    // the SAME max(1, CHA) derivation single-operand — the class-derived
    // default leg is provably finite, so non-finite can ONLY be a corrupt
    // stored bucket. The guard sits BEFORE the attack lookup: defect-naming
    // popup, ZERO writes, NO glorious_defense_refused row (developer guard
    // — a corrupt store is NOT an exhaustion face). Finiteness, not typeof.
    // The unset baseline leg is pinned by the uses-default test below.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('denies a corrupt uses bucket (%s) — no attack lookup, no writes, no refusal row', async (_label, stored) => {
        mockRuntime({ [`${playerName}|gloriousDefenseUses`]: stored });
        const action = makeAction();
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual(popupFor('Glorious Defense', 'Glorious Defense could not be used — its stored gloriousDefenseUses counter is invalid. Nothing was spent.', action.automation));
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[gloriousDefenseHandler] Refusing Glorious Defense — stored gloriousDefenseUses bucket is not a finite number:',
                playerName,
                stored,
            );
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // Class A (modifier-laundering family) regression: the retired `?.bonus || 0` tail
    // launders a corrupt/missing Charisma row into a fabricated 0 — the verdict-feeding
    // chaMod (max(1, 0) = +1 AC) flips the block verdict AND the uses pool is
    // fabricated. The guard sits BEFORE the uses gate (chaBonus feeds its usesMax
    // default leg): defect-naming popup, ZERO writes, NO attack lookup, NO refusal row
    // (W13-A — a corrupt row is NOT an exhaustion face). Rules-true 0/negative CHA is
    // finite and rides the max(1, CHA) floor unchanged (the still-hits + uses-default
    // tests own those faces).
    it.each([
        ['missing Charisma row', []],
        ['non-numeric Charisma bonus', [{ name: 'Charisma', bonus: 'abc' }]],
    ])('denies with %s: loud refusal, no attack lookup, no writes, no refusal row', async (_label, abilities) => {
        mockLastAttack(); // a healthy attack record exists — the CHA guard must fire FIRST
        const action = makeAction();
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(action, makePlayerStats({ abilities }), campaignName, null);

            expect(result).toEqual(popupFor('Glorious Defense', "Glorious Defense could not be used — the character's Charisma modifier is invalid. Nothing was spent.", action.automation));
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain('[gloriousDefenseHandler] Refusing Glorious Defense — Charisma modifier is missing or corrupt');
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(rollbackDamage).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ONE guard, ONE popup: `!attackEvent || rollType !== 'attack'` refuses
    // every non-attack face. Faces: no record at all; record without an
    // attackEvent; records carrying every field that would make them look like
    // a valid attack (hit, target, damage) — only the Q14 rollType gate can
    // refuse them (fail-closed on a missing rollType, #689 canonical shape).
    it('denies with the no-attack popup — missing record, null attackEvent, or non-attack rollType stamp; zero rollback, zero writes', async () => {
        const action = makeAction();
        const records = [
            undefined,
            { attackEvent: null, attackerName: null, targetName: null, primaryDamage: 0, secondaryDamage: 0, totalDamage: 0, damageTypes: [] },
            ...['save', 'spell-save', 'check', undefined].map(rollType => ({
                attackEvent: { timestamp: 1700000000000, rollType, d20: 9, bonus: 7, targetAc: 16, effectiveAc: undefined, hit: true },
                attackerName: 'Goblin',
                targetName: playerName,
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['slashing'],
            })),
        ];
        for (const record of records) {
            findLastAttack.mockResolvedValue(record);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual(popupFor('Glorious Defense', 'Glorious Defense: No recent attack roll found. This reaction must be used in response to an attack.', action.automation));
            expect(rollbackDamage).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        }
    });

    it('denies when the last attack dealt no damage', async () => {
        mockLastAttack({ totalDamage: 0 });
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual(popupFor('Glorious Defense', 'Glorious Defense: The last attack dealt no damage.', action.automation));
        expect(rollbackDamage).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

describe('gloriousDefenseHandler.handle — attack still hits (popup, no side effects)', () => {
    // Range is NOT enforced by the handler — an attack on any target in the log is
    // processed (targeting is decided upstream). Parameterized cases, each pinned as
    // a full popup string with no rollback and no use spent:
    // - ally target: threads target/attacker names from the last-attack record.
    // - negative Charisma: the CHA modifier floors at +1 (new AC 16+1=17, 23 still hits).
    // - cover-differing effectiveAc: the verdict and the display share the SAME
    //   resolved AC — new AC is effectiveAc + CHA (18+3=21), never targetAc alone.
    const stillHitsCases = [
        {
            label: 'ally target threads names from the record',
            attack: { d20: 15, targetName: 'Ally Character' },
            description: '<b>Glorious Defense</b><br/>Target: Ally Character<br/>Attacker: Goblin<br/>Original roll: d20(15) + 7 = 22 vs AC 16 → <b>HIT</b><br/>With CHA modifier (3): d20(15) + 7 = 22 vs AC 19 → <b>HIT</b><br/><br/><i>The attack still hits despite your Glorious Defense.</i>',
        },
        {
            label: 'negative Charisma floors the modifier at +1',
            attack: { d20: 16 },
            chaBonus: -2,
            description: '<b>Glorious Defense</b><br/>Target: Test Paladin<br/>Attacker: Goblin<br/>Original roll: d20(16) + 7 = 23 vs AC 16 → <b>HIT</b><br/>With CHA modifier (1): d20(16) + 7 = 23 vs AC 17 → <b>HIT</b><br/><br/><i>The attack still hits despite your Glorious Defense.</i>',
        },
        {
            label: 'verdict and display share the cover-adjusted effectiveAc',
            attack: { d20: 15, effectiveAc: 18 }, // shown AC 18; new AC 18+3=21 → still hits
            description: '<b>Glorious Defense</b><br/>Target: Test Paladin<br/>Attacker: Goblin<br/>Original roll: d20(15) + 7 = 22 vs AC 18 → <b>HIT</b><br/>With CHA modifier (3): d20(15) + 7 = 22 vs AC 21 → <b>HIT</b><br/><br/><i>The attack still hits despite your Glorious Defense.</i>',
        },
    ];

    for (const { label, attack, chaBonus, description } of stillHitsCases) {
        it(`pins the still-hits popup — ${label}`, async () => {
            mockLastAttack(attack);
            const action = makeAction();
            const stats = chaBonus != null
                ? makePlayerStats({ abilities: [{ name: 'Charisma', bonus: chaBonus }] })
                : makePlayerStats();

            const result = await handle(action, stats, campaignName, null);

            expect(result).toEqual(popupFor('Glorious Defense', description, action.automation));
            expect(findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(rollbackDamage).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    }
});

describe('gloriousDefenseHandler.handle — attack already missed', () => {
    it('appends the no-effect note and leaves uses untouched', async () => {
        mockLastAttack({ d20: 3, bonus: 2, hit: false, totalDamage: 5 });
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual(popupFor(
            'Glorious Defense',
            '<b>Glorious Defense</b><br/>Target: Test Paladin<br/>Attacker: Goblin<br/>Original roll: d20(3) + 2 = 5 vs AC 16 → <b>MISS</b><br/>With CHA modifier (3): d20(3) + 2 = 5 vs AC 19 → <b>MISS</b><br/><br/><i>The attack already missed — Glorious Defense has no additional effect.</i>',
            action.automation,
        ));
        expect(rollbackDamage).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

describe('gloriousDefenseHandler.handle — block and counterattack', () => {
    it('rolls back damage, spends one use, logs the ability use, and returns a Longsword attack_roll', async () => {
        mockLastAttack(); // d20(9) + 7 = 16 vs new AC 19 → miss
        rollbackDamage.mockResolvedValue(10);
        const stats = makePlayerStats();

        const result = await handle(makeAction(), stats, campaignName, null);

        expect(result).toEqual({
            type: 'attack_roll',
            payload: { attack: stats.attacks[0], targetName: 'Goblin', sourceName: 'Glorious Defense' },
        });
        expect(rollbackDamage).toHaveBeenCalledWith('Goblin', playerName, campaignName, 'Glorious Defense');
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'gloriousDefenseUses', 3, campaignName);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Glorious Defense',
            description: 'Test Paladin used Glorious Defense to protect Test Paladin from Goblin — the attack misses due to the CHA modifier (3) and Test Paladin makes a melee counterattack. 10 damage was negated.',
            targetName: 'Goblin',
            timestamp: expect.any(Number),
        });
    });

    it('applies the CHA modifier to the cover-adjusted effectiveAc — verdict flips to a miss and blocks', async () => {
        // Cover-differing: targetAc 16, effectiveAc 20 (d20(15)+7=22 hits the shown AC 20).
        // CHA +3 applied to the SHOWN AC 20 → 23 → 22 misses. A targetAc-alone verdict
        // (16+3=19) would wrongly still-hit — re-introducing that drift turns this RED.
        mockLastAttack({ d20: 15, targetAc: 16, effectiveAc: 20 });
        rollbackDamage.mockResolvedValue(10);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'attack_roll',
            payload: { attack: LONGSWORD, targetName: 'Goblin', sourceName: 'Glorious Defense' },
        });
        expect(rollbackDamage).toHaveBeenCalledWith('Goblin', playerName, campaignName, 'Glorious Defense');
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'gloriousDefenseUses', 3, campaignName);
    });

    it('still counterattacks and spends the use when rollback negates 0 damage — log omits the negation sentence', async () => {
        mockLastAttack();
        rollbackDamage.mockResolvedValue(0);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'gloriousDefenseUses', 3, campaignName);
        const [entryCampaign, entry] = addEntry.mock.calls[0];
        expect(entryCampaign).toBe(campaignName);
        // Positive presence: the row still claims the counterattack; only the
        // negation sentence is omitted on the 0-damage face.
        expect(entry.description).toContain('makes a melee counterattack');
        expect(entry.description).not.toContain('negated');
    });

    it('falls back to the first attack when no melee attacks are available', async () => {
        mockLastAttack();
        rollbackDamage.mockResolvedValue(10);
        const longbow = { name: 'Longbow', type: 'Action', range: 150, hitBonus: 7, damage: '1d8+3' };

        const result = await handle(makeAction(), makePlayerStats({ attacks: [longbow] }), campaignName, null);

        expect(result).toEqual({
            type: 'attack_roll',
            payload: { attack: longbow, targetName: 'Goblin', sourceName: 'Glorious Defense' },
        });
    });

    it('still rolls back and spends the use AND logs the committed block (no counterattack claim) when no attacks exist at all', async () => {
        mockLastAttack();
        rollbackDamage.mockResolvedValue(10);
        const action = makeAction();

        const result = await handle(action, makePlayerStats({ attacks: [] }), campaignName, null);

        expect(result).toEqual({
            ...popupFor(
                'Glorious Defense',
                '<b>Glorious Defense</b><br/>Target: Test Paladin<br/>Attacker: Goblin<br/>Original roll: d20(9) + 7 = 16 vs AC 16 → <b>HIT</b><br/>With CHA modifier (3): d20(9) + 7 = 16 vs AC 19 → <b>MISS</b><br/><br/><i>The attack now misses due to your Glorious Defense!</i><br/>Damage negated: 10 HP restored to Test Paladin.<br/><br/>No melee attack available for the counterattack.',
                action.automation,
            ),
            resolved: true, // ledger #21 Design I — block COMMITTED (rollback + use spent); only the counterattack leg is missing
        });
        expect(rollbackDamage).toHaveBeenCalledWith('Goblin', playerName, campaignName, 'Glorious Defense');
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'gloriousDefenseUses', 3, campaignName);
        // Class-D log honesty (#925 canon, #1017): the committed block is logged
        // — the row claims exactly what happened (block + negation + spend) and
        // NOT the counterattack. The old pin asserted the under-claim ("skips
        // the log") on a face that had already committed.
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Glorious Defense',
            description: 'Test Paladin used Glorious Defense to protect Test Paladin from Goblin — the attack misses due to the CHA modifier (3). 10 damage was negated. No melee attack available for the counterattack.',
            targetName: 'Goblin',
            timestamp: expect.any(Number),
        });
    });

    it('falls back to "Unknown creature" as counterattack target when attackerName is missing', async () => {
        mockLastAttack({ attackerName: null });
        rollbackDamage.mockResolvedValue(10);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'attack_roll',
            payload: { attack: LONGSWORD, targetName: 'Unknown creature', sourceName: 'Glorious Defense' },
        });
        expect(rollbackDamage).toHaveBeenCalledWith('Unknown creature', playerName, campaignName, 'Glorious Defense');
    });

    it('defaults uses to max(1, CHA) when the runtime key is unset — rule-true 0 CHA floors to 1 use', async () => {
        rollbackDamage.mockResolvedValue(10);
        // Uses unset: CHA +3 → 3 uses → drops to 2. Rule-true 0 CHA (score 9-10) →
        // floors to 1 use → drops to 0 (and chaMod floors to +1, so d20(9)+7=16 vs
        // AC 17 still flips to a miss). The corrupt/missing-row face is the refusal
        // regression above — the retired `|| 0` tail's laundered-0 shape is dead
        // (no-legacy fixture migration: the rule-true 0 row carries the floor face).
        const cases = [
            { abilities: [{ name: 'Charisma', bonus: 3 }], usesAfter: 2 },
            { abilities: [{ name: 'Charisma', bonus: 0 }], usesAfter: 0 },
        ];
        for (const { abilities, usesAfter } of cases) {
            vi.clearAllMocks();
            mockRuntime({});
            rollbackDamage.mockResolvedValue(10);

            const result = await handle(makeAction(), makePlayerStats({ abilities }), campaignName, null);

            expect(result.type).toBe('attack_roll');
            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'gloriousDefenseUses', usesAfter, campaignName);
        }
    });
});

describe('gloriousDefenseHandler.handle — custom action name', () => {
    it('threads the action name through payload and header (outcome notes keep the feature name hardcoded — current behaviour)', async () => {
        mockLastAttack({ d20: 15, attackerName: 'Orc' });
        const action = makeAction({ name: 'My Glorious Defense' });

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual(popupFor(
            'My Glorious Defense',
            '<b>My Glorious Defense</b><br/>Target: Test Paladin<br/>Attacker: Orc<br/>Original roll: d20(15) + 7 = 22 vs AC 16 → <b>HIT</b><br/>With CHA modifier (3): d20(15) + 7 = 22 vs AC 19 → <b>HIT</b><br/><br/><i>The attack still hits despite your Glorious Defense.</i>',
            action.automation,
        ));
        expect(rollbackDamage).not.toHaveBeenCalled();
    });
});

describe('hasGloriousDefenseActive', () => {
    it('is true only for Paladin + Oath of Glory (major or subclass); false for every other or incomplete shape', () => {
        const cases = [
            [{ class: { name: 'Paladin', major: { name: 'Oath of Glory' } } }, true],
            [{ class: { name: 'Paladin', subclass: { name: 'Oath of Glory' } } }, true],
            // major takes precedence over subclass in the lookup
            [{ class: { name: 'Paladin', major: { name: 'Oath of Devotion' }, subclass: { name: 'Oath of Glory' } } }, false],
            [{ class: { name: 'Paladin', major: { name: 'Oath of Devotion' } } }, false],
            // class guard fires even when the subclass name matches
            [{ class: { name: 'Cleric', major: { name: 'Oath of Glory' } } }, false],
            [{ class: { name: 'Cleric', major: { name: 'Life Domain' } } }, false],
            // nullish or incomplete class data
            [null, false],
            [undefined, false],
            [{}, false],
            [{ class: {} }, false],
            [{ class: { name: 'Paladin' } }, false],
        ];
        for (const [stats, expected] of cases) {
            expect(hasGloriousDefenseActive(stats)).toBe(expected);
        }
    });
});
