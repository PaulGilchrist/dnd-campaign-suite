// @maintained-by-ai 2026-12-15
// Deterministic handler-contract suite: everything is mocked at module seams, no timers,
// no DOM. CANONICAL HOME of the pact-slot matrix (findPactSlotLevel / hasPactSlotAvailable
// consumption — pactMagicUtils has no dedicated suite; clairvoyantCombatant and contactPatron
// lanes defer pact-slot internals here, their own pins stay delegation-only).
// Refusal-row FORMATTING (description framing, timestamp, slug, addEntry failure path) is
// pinned once in ../../common/refusalLog.test.js — the gate table below pins each
// handler-specific machine `reason` token and the one-row-before-popup contract instead.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

import { handle } from './hurlThroughHellHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id' })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({
        creatures: [{ name: 'Goblin', type: 'npc', monsterType: 'fiend' }],
    })),
    getCurrentCombatRound: vi.fn(() => 5),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => null),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// ── Helpers ────────────────────────────────────────────────────

const CAMPAIGN = 'campaign';
const MAP = 'map';
const PLAYER_NAME = 'TestHero';

// slots maps spell-slot level → runtime count. Levels listed as 0 pin the
// runtime-spent override; levels absent return null (lets hasPactSlotAvailable
// fall through to the playerStats.spellAbilities fallback).
function mockRuntime(overrides = {}) {
    const {
        uses = 0,
        turnUsed = null,
        lastAttack = {
            attackerName: PLAYER_NAME,
            rollType: 'attack',
            hit: true,
            targetName: 'Goblin',
        },
        slots = {},
    } = overrides;

    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key === 'hurlThroughHellUses') return uses;
        if (key === 'hurlThroughHellTurnUsed') return turnUsed;
        if (key === 'lastAttack') return lastAttack;
        if (key.startsWith('spell_slots_level_')) {
            const lv = Number(key.slice('spell_slots_level_'.length));
            return slots[lv] ?? null;
        }
        return null;
    });
}

function mockCombatContext() {
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', monsterType: 'fiend' }] });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
}

function mockDiceRoll(total, rolls) {
    rollExpression.mockReturnValue({ total, rolls });
}

function mockSaveDc(dc) {
    buildSaveDc.mockReturnValue(dc);
}

function makeAction(overrides = {}) {
    return {
        name: 'Hurl Through Hell',
        automation: {
            type: 'hurl_through_hell',
            uses: 1,
            damageExpression: '8d10',
            damageType: 'Psychic',
            saveType: 'CHA',
            saveAbility: 'CHA',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: PLAYER_NAME,
        proficiency: 3,
        class: { name: 'Warlock' },
        abilities: [{ name: 'Charisma', bonus: 3 }],
        ...overrides,
    };
}

// ── Tests ──────────────────────────────────────────────────────

describe('hurlThroughHellHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCombatContext();
        mockDiceRoll(44, [10, 10, 10, 10, 4]);
        mockSaveDc(15);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // ── Refusal gates ──
    // Every blocked press returns an automation_info popup AND writes exactly one
    // '<feature>_refused' row before it (nothing spent). Each row isolates ONE gate
    // by satisfying all earlier gates. The latch row carries lastAttack: null, so it
    // also proves the latch is checked FIRST (a reordered guard would surface
    // 'No attack recorded' instead and fail the popup assertion).

    describe('refusal gates', () => {
        const gates = [
            {
                label: 'once-per-turn latch holds the current round',
                runtime: { turnUsed: { round: 5, activeCreature: PLAYER_NAME }, lastAttack: null },
                popup: 'Already used this turn',
                token: 'already_used_this_turn',
                readPin: [PLAYER_NAME, 'hurlThroughHellTurnUsed', CAMPAIGN],
            },
            {
                label: 'no lastAttack recorded',
                runtime: { lastAttack: null },
                popup: 'No attack recorded',
                token: 'no_recent_attack',
                // lastAttack lives under the fleet-wide 'campaign' character key.
                readPin: ['campaign', 'lastAttack', CAMPAIGN],
            },
            {
                label: "last attack was another creature's",
                runtime: { lastAttack: { attackerName: 'Goblin', rollType: 'attack', hit: true, targetName: PLAYER_NAME } },
                popup: 'Last attack was not yours',
                token: 'not_your_attack',
            },
            {
                label: 'last action was not an attack roll',
                runtime: { lastAttack: { attackerName: PLAYER_NAME, rollType: 'save', hit: true, targetName: 'Goblin' } },
                popup: 'Last action was not an attack',
                token: 'not_an_attack',
            },
            {
                label: 'last attack missed',
                runtime: { lastAttack: { attackerName: PLAYER_NAME, rollType: 'attack', hit: false, targetName: 'Goblin' } },
                popup: 'Last attack missed',
                token: 'attack_missed',
            },
            {
                label: 'no target selected',
                target: { fromAttacker: null },
                popup: 'No target selected',
                token: 'no_armed_target',
            },
            {
                label: 'combat context is gone',
                target: { context: null },
                popup: 'No target selected',
                token: 'no_armed_target',
            },
            {
                label: 'target has no name',
                target: { fromAttacker: {} },
                popup: 'No target selected',
                token: 'no_armed_target',
            },
            {
                label: 'uses exhausted without pact recharge',
                runtime: { uses: 1 },
                popup: 'No uses remaining',
                token: 'no_uses_remaining',
            },
            {
                label: 'uses exhausted with pact recharge but no slots to find',
                runtime: { uses: 1 },
                stats: { spellAbilities: {} },
                automation: { pactMagicRecharge: true },
                popup: 'No Pact Magic slots available',
                // S150 strongest-form copy pins: this gate's popup reason AND the
                // refusal row's human `why` clause are the faces flipped off the
                // proven-false "restore a use" claim (fixpass#324 family,
                // #581644fe5 — the pact arm PAYS the slot for the activation and
                // never writes the uses key, so "restore" was never true). A
                // fragment pin alone would not falsify a flip-back.
                popupExact: 'Hurl Through Hell: No uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to use Hurl Through Hell. No Pact Magic slots available.',
                refusalDescription: 'Hurl Through Hell refused: no uses remaining and no Pact Magic spell slot available to use Hurl Through Hell (recharges on a Long Rest). Nothing spent.',
                token: 'no_uses_remaining_no_slots',
            },
        ];

        it.each(gates)('$label → automation_info popup + one refusal log row', async (gate) => {
            mockRuntime(gate.runtime);
            if (gate.target?.context !== undefined) getCombatContext.mockResolvedValue(gate.target.context);
            if (gate.target?.fromAttacker !== undefined) getTargetFromAttacker.mockReturnValue(gate.target.fromAttacker);

            const action = makeAction(gate.automation ? { automation: gate.automation } : {});
            const result = await handle(action, makePlayerStats(gate.stats), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            // Entries carrying popupExact assert the exact copy bytes (S150
            // strongest-form pin — a fragment cannot falsify a flip-back of the
            // retired "restore a use" claim); the rest keep the fragment pin.
            if (gate.popupExact) {
                expect(result.payload.description).toBe(gate.popupExact);
            } else {
                expect(result.payload.description).toContain(gate.popup);
            }
            expect(result.payload.automation).toEqual(action.automation);
            if (gate.readPin) expect(getRuntimeValue).toHaveBeenCalledWith(...gate.readPin);
            // W13=A: exactly one refusal row is logged before the popup. Row
            // formatting is refusalLog.test.js's contract; the handler-specific
            // machine token is pinned here.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'hurl_through_hell_refused',
                reason: gate.token,
                characterName: PLAYER_NAME,
                abilityName: 'Hurl Through Hell',
            }));
            // The refusal row's human `why` clause (framed by refusalLog.js as
            // "<feature> refused: <why> Nothing spent.") is the log twin of the
            // popup reason — same flipped-copy family, exact bytes (S150).
            if (gate.refusalDescription) {
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                    description: gate.refusalDescription,
                }));
            }
        });
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE TIER-2 (c)
    // defense-in-depth, census lane 2) ──
    // A corrupt stored bucket ('abc' → NaN) made `NaN < maxUses` FALSE and the
    // pact arm FALSE too (hasPactSlotAvailable requires currentUses >= maxUses —
    // NaN fails it), so canUse refused with a FABRICATED no_uses_remaining
    // exhaustion row over a corrupt counter and the corruption persisted
    // unrepaired (the bounded face: a fabricated exhaustion claim, never a NaN
    // write — the modal's hasUse floor and the fence-B readPactSlotSpend guard
    // hold the write lane). The default leg is the literal 0 (provably finite)
    // → BARE single-operand form. Defect-naming popup, ZERO writes, NO
    // refusal-log row (a corrupt store is NOT an exhaustion face).

    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('refuses a corrupt uses bucket (%s) with a defect-naming popup — no fabricated exhaustion row, no writes', async (_label, uses) => {
        mockRuntime({ uses });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = makeAction();
            const result = await handle(action, makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(
                'Hurl Through Hell could not be used — its stored hurlThroughHellUses counter is invalid. Nothing was spent.'
            );
            expect(result.payload.automation).toEqual(action.automation);
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[hurlThroughHell] Refusing uses gate — stored hurlThroughHellUses bucket is not a finite number:',
                PLAYER_NAME, uses,
            );
            // Zero writes + NO refusal-log row (the fabricated
            // no_uses_remaining exhaustion row is dead).
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // B5-1 NaN gate (fleet #849 shape — the corrupt-uses idiom above): a corrupt
    // turnUsed latch fails CLOSED with a defect-naming popup, one loud
    // console.error, ZERO writes, and NO refusal-log row (a corrupt store is NOT
    // an already-used-this-turn face, so the used-claim is never fabricated).
    // The OLD bare `Number(turnUsed) === round` read FAILED OPEN — a corrupt
    // stamp read "not used" and the feature re-fired.
    it.each([
        ['a non-numeric string', 'hurl'],
        ['a bare number', 1],
        ['a corrupt-.round record', { round: 'abc' }],
        ['a literal NaN', { round: NaN }],
        ['an infinite number', { round: Infinity }],
    ])('refuses a corrupt turnUsed latch (%s) with a defect-naming popup — no used-claim, no writes, no refusal row', async (_label, turnUsed) => {
        mockRuntime({ turnUsed });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = makeAction();
            const result = await handle(action, makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(
                'Hurl Through Hell could not be used — its stored round latch is invalid. Nothing was spent.'
            );
            expect(result.payload.automation).toEqual(action.automation);
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
            expect(setRuntimeValue).not.toHaveBeenCalled(); // zero writes
            expect(addEntry).not.toHaveBeenCalled(); // NO refusal row — corrupt ≠ already-used
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('the pact-arm face is dead on a corrupt counter: refuses even with pactMagicRecharge and a slot available — no slot read, no spend', async () => {
        // Pre-fix NaN failed BOTH arms (NaN < maxUses FALSE; hasPactSlotAvailable
        // requires currentUses >= maxUses — FALSE) and refused with a fabricated
        // slot-exhaustion popup. The guard kills the face at the entry read:
        // the slot key is never even consulted.
        mockRuntime({ uses: 'abc', slots: { 5: 1 } });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_5: 1 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('could not be used');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(getRuntimeValue).not.toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_5', CAMPAIGN);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('an unset uses key keeps the rules-true 0 baseline — the ?? default leg opens the modal for a fresh warlock (unset pin)', async () => {
        // Genuinely ABSENT key (null — the destructure default only fires on
        // undefined): the `?? 0` leg feeds the bare guard a finite 0, `0 < 1`
        // is TRUE, and the modal opens with the rules-true fresh baseline (the
        // UNSET baseline the guard must never refuse).
        mockRuntime({ uses: null });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

        expect(result.type).toBe('modal');
        expect(result.payload.currentUses).toBe(0);
    });

    it('re-arms on the next round: a stored latch from a previous round allows use', async () => {
        mockRuntime({ turnUsed: { round: 4, activeCreature: PLAYER_NAME } }); // current round is 5

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, MAP);

        expect(result.type).toBe('modal');
    });

    // ── Pact slot matrix (CANONICAL — pactMagicUtils has no dedicated suite) ──
    // findPactSlotLevel scans 9→1 for the highest spellAbilities level > 0;
    // hasPactSlotAvailable short-circuits unless uses are exhausted AND the
    // feature declares pactMagicRecharge AND a slot level exists, then reads
    // runtime spell_slots_level_N (runtime beats spellAbilities fallback).

    describe('pact slot matrix', () => {
        it.each([
            {
                label: 'picks the highest level when multiple levels have slots',
                slots: { 5: 1 },
                abilities: { spell_slots_level_5: 1, spell_slots_level_2: 2 },
                expectedLevel: 5,
                runtimeKeyRead: 'spell_slots_level_5',
            },
            {
                label: 'skips a zeroed highest level for the highest level still holding slots',
                slots: { 5: 0, 3: 1 },
                abilities: { spell_slots_level_5: 0, spell_slots_level_3: 1 },
                expectedLevel: 3,
                runtimeKeyRead: 'spell_slots_level_3',
            },
            {
                label: 'falls back to spellAbilities when the runtime slot key is unset',
                slots: {},
                abilities: { spell_slots_level_3: 1 },
                expectedLevel: 3,
            },
        ])('$label', async ({ slots, abilities, expectedLevel, runtimeKeyRead }) => {
            mockRuntime({ uses: 1, slots });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: abilities }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.pactSlotLevel).toBe(expectedLevel);
            expect(result.payload.pactSlotsAvailable).toBe(true);
            expect(result.payload.pactMagicRecharge).toBe(true);
            if (runtimeKeyRead) {
                expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, runtimeKeyRead, CAMPAIGN);
            }
        });

        it('refuses when the runtime slot count is 0 even though spellAbilities still lists the slot (spent slot wins)', async () => {
            mockRuntime({ uses: 1, slots: { 5: 0 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_5: 1 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Pact Magic slots available');
            expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_5', CAMPAIGN);
        });

        it('does not consult or consume any slot key while uses remain', async () => {
            mockRuntime({ uses: 0, slots: { 2: 2 } });

            const result = await handle(
                makeAction({ automation: { pactMagicRecharge: true } }),
                makePlayerStats({ spellAbilities: { spell_slots_level_2: 2 } }),
                CAMPAIGN,
                MAP,
            );

            expect(result.type).toBe('modal');
            expect(result.payload.currentUses).toBe(0);
            expect(result.payload.pactSlotsAvailable).toBe(false);
            expect(getRuntimeValue).not.toHaveBeenCalledWith(PLAYER_NAME, 'spell_slots_level_2', CAMPAIGN);
        });
    });

    // ── Modal return ──

    describe('modal return', () => {
        it('returns the confirmation modal with the full payload contract', async () => {
            mockRuntime({ uses: 0 });

            const action = makeAction();
            const playerStats = makePlayerStats();
            const result = await handle(action, playerStats, CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('hurlThroughHell');
            expect(result.payload).toEqual(expect.objectContaining({
                action,
                playerStats,
                campaignName: CAMPAIGN,
                targetName: 'Goblin',
                saveType: 'CHA',
                saveDc: 15,
                damageType: 'Psychic',
                damageExpression: '8d10',
                damageTotal: 44,
                dieRoll: { total: 44, rolls: [10, 10, 10, 10, 4] },
                currentUses: 0,
                maxUses: 1,
                pactMagicRecharge: false,
                pactSlotLevel: 0,
                pactSlotsAvailable: false,
            }));
            expect(rollExpression).toHaveBeenCalledWith('8d10');
        });

        it('reports partial uses against a custom maxUses', async () => {
            mockRuntime({ uses: 2 });

            const result = await handle(makeAction({ automation: { uses: 3 } }), makePlayerStats(), CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.payload.currentUses).toBe(2);
            expect(result.payload.maxUses).toBe(3);
        });
    });

    // ── Custom config ──

    describe('custom automation config', () => {
        it('uses custom values from the automation config', async () => {
            mockRuntime({ uses: 0 });
            mockDiceRoll(60, [12, 12, 12, 12, 12]);

            const action = makeAction({
                name: 'Custom Hurl',
                automation: { saveType: 'WIS', saveAbility: 'WIS', damageExpression: '10d10', damageType: 'Force' },
            });
            const playerStats = makePlayerStats();

            const result = await handle(action, playerStats, CAMPAIGN, MAP);

            expect(result.type).toBe('modal');
            expect(result.payload.saveType).toBe('WIS');
            expect(result.payload.damageType).toBe('Force');
            expect(result.payload.damageExpression).toBe('10d10');
            expect(result.payload.damageTotal).toBe(60);
            expect(result.payload.action).toBe(action);
            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, playerStats);
        });

        // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave,
        // the A8 protectiveFieldHandler/psionicStrikeHandler roll-tail guards as
        // template): this pin previously asserted the fabrication tail — a null
        // roll (unparseable expression) still opened the modal with a fabricated
        // damageTotal of 0, and the confirm leg would run the save + uses
        // decrement over it. The tail is gone: the null roll refuses LOUDLY
        // before the modal — defect-naming popup, zero writes, NO refusal-log
        // row (a corrupt roll is not a feature face). The roll IS attempted (the
        // expression is rolled as authored) — its RESULT is what gets refused.
        it('refuses a null roll (unparseable expression) — defect-naming popup, no modal, no writes, no refusal row', async () => {
            mockRuntime({ uses: 0 });
            rollExpression.mockReturnValue(null);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();
                const result = await handle(action, makePlayerStats(), CAMPAIGN, MAP);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.description).toBe(
                    'Hurl Through Hell could not be used — its damage roll could not be resolved. Nothing was spent.'
                );
                expect(result.payload.automation).toEqual(action.automation);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[hurlThroughHell] damage roll returned no valid result — refusing to fabricate a roll value:',
                    '8d10', null,
                );
                expect(rollExpression).toHaveBeenCalledWith('8d10');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });
});

// ── Disk-row census: the pactMagicRecharge ruleset split (S254 —
// data-vs-book divergence, filed 2026-12-23) ─────────────────────────
// The field arms the pact-slot restore arm (this handler's canUse pact leg,
// the refusal copy, and the modal's expend-a-slot face). BOOK LAW per row:
//   PHB 2014, Fiend 14 'Hurl Through Hell': "Once you use this feature, you
//     can't use it again until you finish a long rest." — NO slot clause
//     (mirrors: rogers-personal-dnd-5e-wiki.fandom.com/wiki/Warlock §The
//     Fiend; corkdnd.com/srd/5e-2014/classes/warlock — both quote the
//     sentence verbatim) → the 2014 disk row carries FALSE (the S254 flip).
//   PHB 2024, Fiend Patron 14 (aidedd.org/en/warlock-2024): "Once you use
//     this feature, you can't use it again until you finish a Long Rest
//     unless you expend a Pact Magic spell slot (no action required) to
//     restore your use of it." — the slot lane IS granted → the 2024 row
//     stays TRUE.
// The pins falsify a flip-back in EITHER direction and tie each row's value
// to its own description's book text.
describe('disk rows — pactMagicRecharge ruleset split (S254)', () => {
    it('the 2014 Fiend Hurl Through Hell row carries pactMagicRecharge false — its own description is the book once-per-long-rest text with NO slot clause', () => {
        const row = JSON.parse(readFileSync('public/data/classes.json', 'utf8'))
            .find((c) => c.name === 'Warlock')
            .subclasses.find((s) => s.name === 'Fiend')
            .class_levels.find((l) => l.level === 14)
            .features.find((f) => f.name === 'Hurl Through Hell');

        expect(row.automation.pactMagicRecharge).toBe(false);
        expect(row.description).toContain("Once you use this feature, you can't use it again until you finish a long rest.");
        expect(row.description).not.toMatch(/Pact Magic/i);
    });

    it('the 2024 Fiend Patron Hurl Through Hell row carries pactMagicRecharge true — the 2024 book grants the slot restore', () => {
        const row = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'))
            .find((c) => c.name === 'Warlock')
            .majors.find((m) => m.name === 'Fiend Patron')
            .features.find((f) => f.name === 'Hurl Through Hell');

        expect(row.automation.pactMagicRecharge).toBe(true);
        expect(row.description).toContain('expend Pact Magic spell slot');
    });
});