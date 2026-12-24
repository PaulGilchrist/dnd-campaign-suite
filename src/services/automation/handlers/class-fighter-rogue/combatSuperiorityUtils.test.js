// @maintained-by-ai 2026-10-15
// Canonical home for combatSuperiorityUtils internals: rollManeuverDie Relentless
// latch / fixed-d8 free roll / paid d12 (combatSuperiorityHandlerUtils.test.js
// explicitly defers these here — do NOT shrink), checkSuperiorityDice re-arm
// consistency, and the utils-owned popup string builders (buildNoDiceRemainingPopup
// and buildManeuverNotFoundPopup — consumer suites may contain-check these strings
// but the full-shape contract is pinned here). Deterministic: mock runtime router,
// fixed rollExpression returns, controlled combat-summary cache, turn-based rounds.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    rollManeuverDie,
    checkSuperiorityDice,
    buildNoDiceRemainingPopup,
    buildManeuverNotFoundPopup,
    processManeuverSaveResult,
    buildManeuverSaveDescription,
    applyEvasiveFootworkTurnEnd,
} from './combatSuperiorityUtils.js';
import { setCombatSummaryCache } from '../../../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal()
    return { ...actual, rollExpression: vi.fn(() => ({ total: 5, rolls: [5] })) }
});

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

const CAMPAIGN = 'test-campaign';

const relentlessStats = (overrides = {}) => ({
    name: 'EvasiveFighter',
    level: 18,
    rules: '2024',
    automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }] },
    ...overrides,
});

const mockStoredRound = (storedRound) => {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'relentlessUsedRound') return storedRound;
        if (key === 'superiorityDice') return 6;
        return undefined;
    });
};

beforeEach(() => {
    vi.clearAllMocks();
    setCombatSummaryCache(null, CAMPAIGN);
});

// ── CLA-286: fixed d8 free roll ───────────────────────────────────────

describe('rollManeuverDie — Relentless free roll die size', () => {
    it('rolls a fixed d8 at lv18 (not the d12 superiority die) on the free use', () => {
        setCombatSummaryCache({ round: 1 }, CAMPAIGN);
        mockStoredRound(null);

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, relentlessStats(), CAMPAIGN);

        expect(rollExpression).toHaveBeenCalledWith('1d8');
        expect(result.expendedDie).toBe(false);
        expect(result.dieDescription).toBe('Rolled d8 for 5 (Relentless).');
        expect(result.dieValue).toBe(5);
    });
    // B7 dead-code deletion: the former pin "defaults free roll value to 8 when
    // rollExpression returns null" mocked a null roll on the constant '1d8'
    // formula — a state rollExpression can never produce (always parseable,
    // total >= 1). The `|| 8` fabrication tail it pinned is gone from
    // rollManeuverDie; no mock-only pin of dead code remains.
});

// ── CLA-286: round-keyed self-re-arming latch ─────────────────────────

describe('rollManeuverDie — self-re-arming round latch', () => {
    it('stamps the CURRENT campaign round (not fallback 1) on the free use', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        mockStoredRound(null);

        rollManeuverDie({ dieExpression: 'superiority_die' }, relentlessStats(), CAMPAIGN);

        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'relentlessUsedRound', { round: 2, activeCreature: 'EvasiveFighter' }, CAMPAIGN);
    });

    it('second maneuver in the SAME round pays with the lv18 d12 superiority die', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        mockStoredRound({ round: 2, activeCreature: 'EvasiveFighter' });

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, relentlessStats(), CAMPAIGN);

        expect(result.expendedDie).toBe(true);
        expect(result.relentlessUsed).toBe(true);
        expect(rollExpression).toHaveBeenCalledWith('1d12');
        expect(result.dieDescription).toBe('Rolled d12 for 5.');
    });

    it('re-arms in a NEW round — stale stamp 1 vs round 2 grants a free d8', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        mockStoredRound({ round: 1, activeCreature: 'EvasiveFighter' });

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, relentlessStats(), CAMPAIGN);

        expect(result.expendedDie).toBe(false);
        expect(rollExpression).toHaveBeenCalledWith('1d8');
        expect(result.dieDescription).toContain('(Relentless)');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'relentlessUsedRound', { round: 2, activeCreature: 'EvasiveFighter' }, CAMPAIGN);
    });

    it('stale future stamp blocks the free use (never over-grants backwards)', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        mockStoredRound({ round: 3, activeCreature: 'EvasiveFighter' });

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, relentlessStats(), CAMPAIGN);

        expect(result.expendedDie).toBe(true);
    });

    it('non-relentless character always pays', () => {
        setCombatSummaryCache({ round: 1 }, CAMPAIGN);
        mockStoredRound(null);

        const result = rollManeuverDie(
            { dieExpression: 'superiority_die' },
            relentlessStats({ automation: { passives: [] } }),
            CAMPAIGN
        );

        expect(result.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

// ── CLA-286: checkSuperiorityDice re-arm semantics ────────────────────

describe('checkSuperiorityDice — re-arm consistency', () => {
    it('grants remaining availability when the latch round is older than the current round', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'relentlessUsedRound') return { round: 1, activeCreature: 'EvasiveFighter' };
            if (key === 'superiorityDice') return 0;
            return undefined;
        });

        const result = checkSuperiorityDice(relentlessStats(), CAMPAIGN);

        expect(result.relentlessUsed).toBe(false);
        expect(result.hasDiceRemaining).toBe(true);
    });

    it('reports no dice when the latch was stamped this round and pool is empty', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'relentlessUsedRound') return { round: 2, activeCreature: 'EvasiveFighter' };
            if (key === 'superiorityDice') return 0;
            return undefined;
        });

        const result = checkSuperiorityDice(relentlessStats(), CAMPAIGN);

        expect(result.relentlessUsed).toBe(true);
        expect(result.hasDiceRemaining).toBe(false);
    });
});

// ── S261: the 5e face — rules:'5e' NEVER rides the CLA-286 free-d8 latch ───
// The 2014 Relentless is a DIFFERENT feature under the same passive key: an
// initiative-time POOL REGAIN ("When you roll initiative and have no
// superiority dice remaining, you regain one superiority die" —
// public/data/classes.json:6082), implemented at the initiative seam
// (useInitiativeEffects regainRelentlessDie — pinned in
// useInitiativeEffects.initiativeRolled.test.js). At press, a 5e character
// always pays the level-table pool die (lv15 → d10) and an empty pool
// genuinely blocks the offer — no free-d8 rescue, no latch stamp. The 2024
// free-d8 latch pins above are the regression net (fixture rules: '2024').

const fiveERelentlessStats = (overrides = {}) => ({
    name: 'EvasiveFighter',
    level: 15,
    rules: '5e',
    automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }] },
    ...overrides,
});

describe('S261 — rollManeuverDie — 5e face: no free-d8 latch, always pays the pool die', () => {
    it('pays the lv15 d10 pool die — no free d8, no latch stamp', () => {
        setCombatSummaryCache({ round: 1 }, CAMPAIGN);
        mockStoredRound(null);

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, fiveERelentlessStats(), CAMPAIGN);

        expect(rollExpression).toHaveBeenCalledWith('1d10');
        expect(rollExpression).not.toHaveBeenCalledWith('1d8');
        expect(result.expendedDie).toBe(true);
        expect(result.relentlessUsed).toBe(false);
        expect(result.dieDescription).toBe('Rolled d10 for 5.');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'relentlessUsedRound', expect.anything(), CAMPAIGN);
    });

    it('a stale latch stamp cannot rescue a 5e character (the latch is 2024-only)', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        // Stale stamp 1 vs round 2 — grants a 2024 character a free d8; ignored for 5e.
        mockStoredRound({ round: 1, activeCreature: 'EvasiveFighter' });

        const result = rollManeuverDie({ dieExpression: 'superiority_die' }, fiveERelentlessStats(), CAMPAIGN);

        expect(rollExpression).toHaveBeenCalledWith('1d10');
        expect(result.expendedDie).toBe(true);
        expect(result.relentlessUsed).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

describe('S261 — checkSuperiorityDice — 5e face: an empty pool genuinely blocks', () => {
    it('refuses a 5e holder at 0 dice — no latch rescue even with a stale stamp', () => {
        setCombatSummaryCache({ round: 2 }, CAMPAIGN);
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'relentlessUsedRound') return { round: 1, activeCreature: 'EvasiveFighter' };
            if (key === 'superiorityDice') return 0;
            return undefined;
        });

        const result = checkSuperiorityDice(fiveERelentlessStats(), CAMPAIGN);

        expect(result.hasDiceRemaining).toBe(false);
        expect(result.relentlessUsed).toBe(false);
    });

    it('offers a 5e holder with dice in the pool', () => {
        setCombatSummaryCache({ round: 1 }, CAMPAIGN);
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'relentlessUsedRound') return null;
            if (key === 'superiorityDice') return 3;
            return undefined;
        });

        const result = checkSuperiorityDice(fiveERelentlessStats(), CAMPAIGN);

        expect(result.hasDiceRemaining).toBe(true);
    });

    it('a non-Relentless 5e character keeps plain pool-only semantics', () => {
        setCombatSummaryCache({ round: 1 }, CAMPAIGN);
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'relentlessUsedRound') return null;
            if (key === 'superiorityDice') return 0;
            return undefined;
        });

        const result = checkSuperiorityDice(fiveERelentlessStats({ automation: { passives: [] } }), CAMPAIGN);

        expect(result.hasDiceRemaining).toBe(false);
    });
});

// ── Utils-owned popup string builders (canonical full-shape pins) ─────

describe('buildNoDiceRemainingPopup — canonical full-string contract', () => {
    it('builds the exact no-dice popup (consumers: twins may contain-check only)', () => {
        expect(buildNoDiceRemainingPopup('Riposte')).toStrictEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Riposte',
                description: 'Riposte: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
            },
        });
    });
});

describe('buildManeuverNotFoundPopup — canonical full-string contract', () => {
    it('builds the exact maneuver-not-found popup', () => {
        expect(buildManeuverNotFoundPopup('Attack Action', 'Nonexistent Maneuver')).toStrictEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Attack Action',
                description: 'Maneuver "Nonexistent Maneuver" not found.',
            },
        });
    });
});

// ── fixpass#1229 face (f4) — B5-13 / charter Class A: the maneuver push
// branch's `|| 15` tail FABRICATED a 15 ft push distance for a corrupt row.
// Census: the sole push maneuver per ruleset — 2024/maneuvers.json Pushing
// Attack AND the 5e maneuvers.json row added by fixpass #1258 — each authors
// value: 15 (the book distance), and both callers source them via
// loadManeuvers, so the tail is corrupt-only. The die
// spend + save roll already happened upstream → the #1224 face (b2) honest-log
// shape: the push effect still fired, so the honest text keeps the push claim
// and drops only the fabricated distance + a loud console.error.

describe('buildManeuverSaveDescription — push branch push-distance contract (fixpass#1229 face (f4))', () => {
    it('healthy row — authored value rides verbatim into the pre-save description', () => {
        const description = buildManeuverSaveDescription(
            { name: 'Pushing Attack', effect: 'push', saveType: 'STR', value: 15 }, 15);
        expect(description).toContain('or be pushed 15 feet away (no lingering effect)');
    });

    it.each([
        ['missing', undefined],
        ['zero', 0],
        ['non-numeric', 'abc'],
    ])('corrupt row — %s value → honest "pushed away" + loud console.error, never a fabricated 15 (B5-13 / fixpass#1229 face (f4))', (_label, corruptValue) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const description = buildManeuverSaveDescription(
            { name: 'Pushing Attack', effect: 'push', saveType: 'STR', value: corruptValue }, 15);

        expect(description).toContain('or be pushed away (no lingering effect)');
        expect(description).not.toContain('15 feet');
        expect(errorSpy).toHaveBeenCalledWith(
            '[combatSuperiorityUtils] maneuver "Pushing Attack" authors no valid push distance — refusing to fabricate one:',
            corruptValue);
        errorSpy.mockRestore();
    });
});

describe('processManeuverSaveResult — push branch push-distance contract (fixpass#1229 face (f4))', () => {
    const pushManeuver = (value) => ({ name: 'Pushing Attack', effect: 'push', value });
    const run = (value) => processManeuverSaveResult({
        maneuver: pushManeuver(value),
        targetName: 'Goblin',
        saveDc: 15,
        success: false,
        playerStats: { name: 'TestFighter' },
        campaignName: 'test-campaign',
    });

    it('healthy row — save failure rides the authored value into the description + log', async () => {
        const description = await run(15);

        expect(description).toContain('Goblin was pushed 15 feet away.');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            abilityName: 'Pushing Attack',
            description: 'TestFighter pushed Goblin 15 feet away.',
            targetName: 'Goblin',
        }));
    });

    it.each([
        ['missing', undefined],
        ['zero', 0],
        ['non-numeric', 'abc'],
    ])('corrupt row — %s value → honest "pushed away" + loud console.error, never a fabricated 15 (B5-13 / fixpass#1229 face (f4))', async (_label, corruptValue) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const description = await run(corruptValue);

        expect(description).toContain('Goblin was pushed away.');
        expect(description).not.toContain('15 feet');
        expect(errorSpy).toHaveBeenCalledWith(
            '[combatSuperiorityUtils] maneuver "Pushing Attack" authors no valid push distance — refusing to fabricate one:',
            corruptValue);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            abilityName: 'Pushing Attack',
            description: 'TestFighter pushed Goblin away.',
            targetName: 'Goblin',
        }));
        errorSpy.mockRestore();
    });
});

// ── S252 F2: Evasive Footwork (2014) turn-end "stopped moving" consumer ───
// BOOK: "When you move, you can expend one superiority die, rolling the die
// and adding the number rolled to your AC until you stop moving." The turn
// end is the tightest observable stop seam (the holder cannot move again until
// their next turn; the app has no mid-turn movement-stop observer). The
// 2024 ac_bonus_disengage twin (same row name, same trio surface) has a
// DIFFERENT book duration — "until the start of your next turn" — and the
// holder's rules field (strict '5e') discriminates.

describe('applyEvasiveFootworkTurnEnd (S252 F2)', () => {
    const HOLDER = 'EvasiveFighter';

    const mockTrio = (overrides = {}) => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name !== HOLDER) return undefined;
            const routed = {
                baitAndSwitchActive: true,
                baitAndSwitchBonus: 4,
                baitAndSwitchSource: 'Evasive Footwork',
                ...overrides,
            };
            return routed[key];
        });
    };

    it('5e holder + armed trio at turn end: clears the trio + logs the stop-moving row', async () => {
        mockTrio();

        await applyEvasiveFootworkTurnEnd(CAMPAIGN, HOLDER, '5e');

        expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'baitAndSwitchActive', null, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'baitAndSwitchBonus', null, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'baitAndSwitchSource', null, CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'evasive_footwork_stopped_moving',
            characterName: HOLDER,
        }));
    });

    it('2024 holder: the trio stays armed — the 2024 book duration is "until the start of your next turn" (its clock is book-true)', async () => {
        mockTrio();

        await applyEvasiveFootworkTurnEnd(CAMPAIGN, HOLDER, '2024');

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a record WITHOUT a rules field: the trio stays armed — no fabricated ruleset (no-fallback law)', async () => {
        mockTrio();

        await applyEvasiveFootworkTurnEnd(CAMPAIGN, HOLDER, undefined);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a different maneuver source on the trio surface (Bait and Switch): untouched', async () => {
        mockTrio({ baitAndSwitchSource: 'Bait and Switch' });

        await applyEvasiveFootworkTurnEnd(CAMPAIGN, HOLDER, '5e');

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('disarmed trio (idempotent second call): zero writes, zero rows', async () => {
        mockTrio({ baitAndSwitchActive: undefined });

        await applyEvasiveFootworkTurnEnd(CAMPAIGN, HOLDER, '5e');

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('no outgoing name: zero writes', async () => {
        await applyEvasiveFootworkTurnEnd(CAMPAIGN, null, '5e');

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});
