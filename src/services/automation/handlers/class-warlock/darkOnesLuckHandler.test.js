// @maintained-by-ai 2026-12-11
// Main lane for darkOnesLuckHandler: owns popup/log description formatting
// (full-string own-composition pins), the ruleset-split maxUses seed (fix#346:
// 5e constant 1 / 2024 max(1, chaMod), pinned through the log denominator),
// rollType branches (check/skill alias, save with uppercased saveType, null-
// saveType fallback), and the guard refusals
// (uses-zero with the per-ruleset rest-name copy — gated addendum 6 ruling,
// foreign attacker, non-check/save rollType) with their
// no-side-effect pins. The real-store seams (absent-key ?? maxUses default,
// store write-back, 0-roundtrip no-fallback, absent lastAttack) are owned by
// darkOnesLuckHandler.integration.test.js — do not duplicate them here.
// Deterministic: runtime, log, and dice are all mocked; turn-based only, no timers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle } from './darkOnesLuckHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationService.js');

const campaignName = 'TestCampaign';
const playerName = 'TestWarlock';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 6,
        class: { name: 'Warlock' },
        abilities: [{ name: 'Charisma', bonus: 3 }],
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: "Dark One's Own Luck",
        automation: { type: 'dark_ones_luck', diceExpression: '1d10' },
        ...overrides,
    };
}

function makeCheck(overrides = {}) {
    return {
        rollType: 'check',
        attackerName: playerName,
        d20: 8,
        bonus: 5,
        checkName: 'Stealth check',
        ...overrides,
    };
}

function makeSave(overrides = {}) {
    return {
        rollType: 'save',
        attackerName: playerName,
        d20: 12,
        bonus: 3,
        saveType: 'wisdom',
        ...overrides,
    };
}

function mockRuntime(uses, lastAttack, chaMod = 3) {
    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key === 'darkOnesLuckUses') return uses;
        if (key === 'lastAttack') return lastAttack;
        return null;
    });
    evaluateAutoExpression.mockReturnValue(chaMod);
}

function mockDieRoll(value) {
    vi.spyOn(Math, 'random').mockReturnValue((value - 1) / 10);
}

describe('darkOnesLuckHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Per-ruleset rest-name copy (owner ruling gated addendum 6 / SESSION 25
    // wave 5): the 5e row ("...until you finish a short or long rest") now
    // has a true SR re-arm lane (restRules-shortRest.js
    // addDarkOnesLuckShortRestReArm) and the copy says Short or Long Rest —
    // the old LR-only pins flip honestly on the 5e arm; the 2024 row
    // ("Regain on Long Rest") stays LR-only.
    it.each([
        ['5e', 'a Short or Long Rest'],
        ['2024', 'a Long Rest'],
    ])('%s ruleset: refuses with a popup and one refusal log row naming the row\'s rest economy when no uses remain, spending nothing', async (rules, restName) => {
        mockRuntime(0, makeCheck());

        const result = await handle(makeAction(), makePlayerStats({ rules }), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe("Dark One's Own Luck");
        expect(result.payload.description).toBe(
            `Dark One's Own Luck has no uses remaining. Recharges on ${restName}.`
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Exactly one refusal row, zero game-state writes.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'dark_ones_own_luck_refused',
            reason: 'no_uses_remaining',
            description: `Dark One's Own Luck refused: no uses remaining (recharges on ${restName}). Nothing spent.`,
        }));
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ─────────
    // fixpass#842 census FENCE W lane 4: 'abc' coerces to NaN through Number(),
    // `NaN <= 0` is FALSE — pre-fix the zero gate PASSED and the spend wrote
    // NaN−1 (counter back to "full" = infinite uses). TWO-operand presence
    // form: the default leg is resolveMaxUses (evaluator-backed on 2024), so
    // only the PRESENT non-finite bucket is refused; the absent-key rules-true
    // seed is pinned in darkOnesLuckHandler.integration.test.js. The corrupt
    // face writes NO dark_ones_own_luck_refused row (developer guard — a corrupt
    // store is NOT a W13=A exhaustion row). Finiteness, not typeof.
    it('refuses with a full-shape popup, one console.error, zero writes, and no refusal row when the stored uses bucket is corrupt', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockRuntime('abc', makeCheck());

        const action = makeAction();
        const result = await handle(action, makePlayerStats(), campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: "Dark One's Own Luck",
                description: "Dark One's Own Luck could not be used — its stored darkOnesLuckUses counter is invalid. Nothing was spent.",
                automation: action.automation,
            },
        });
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // fix#346 ruleset-split (Q14 convergence): the 5e row carries NO CHA pool —
    // maxUses is the constant 1 and evaluateAutoExpression is never consulted;
    // the 2024 row scales by CHA with the min-1 clamp. The log denominator IS
    // the seed.
    it.each([
        ['5e', -4],
        ['5e', 3],
        ['2024', -4],
    ])('seeds the rules-true max — %s ruleset, CHA mod %i → denominator 0/1', async (rules, chaMod) => {
        mockRuntime(1, makeCheck(), chaMod);
        mockDieRoll(5);

        await handle(makeAction(), makePlayerStats({ rules }), campaignName);

        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkOnesLuckUses', 0, campaignName);
        // The log denominator IS the seed: an unclamped 2024 leg would read
        // "Uses remaining: 0/-4."; 5e never consults CHA at all.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('Uses remaining: 0/1.'),
        }));
        if (rules === '5e') {
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
        } else {
            expect(evaluateAutoExpression).toHaveBeenCalledWith('CHA modifier', expect.objectContaining({ name: playerName }));
        }
    });

    const staleRollCases = [
        { label: 'was made by another character', overrides: { attackerName: 'Goblin', checkName: 'Stealth' } },
        { label: 'was not a check, skill, or save', overrides: { rollType: 'attack' } },
    ];
    // W13=A (fixpass#501): the recency guard is a player-facing refusal — the
    // pin FLIPPED from the old addEntry-not-called shape; now exactly one
    // fleet-shaped refusal row, zero game-state writes.
    it.each(staleRollCases)('refuses with a refusal log row and no side effects when the last roll $label', async ({ overrides }) => {
        mockRuntime(1, makeCheck(overrides), 3);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            `No recent ability check or saving throw found for ${playerName}. ` +
            'This feature can only be used shortly after an ability check or saving throw.'
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'dark_ones_own_luck_refused',
            reason: 'no_recent_check_or_save',
            characterName: playerName,
            description: "Dark One's Own Luck refused: no recent ability check or saving throw found. This feature can only be used shortly after an ability check or saving throw. Nothing spent.",
        }));
    });

    // fix#346 ruleset-split: the denominator leg is the rules-true seed —
    // 5e = constant 1 (NO CHA pool), 2024 = max(1, CHA mod) (here 3).
    it.each([
        ['check', '5e', '0/1'],
        ['skill', '5e', '0/1'],
        ['check', '2024', '0/3'],
    ])('enhances a recent %s: spends one use, shows the +1d10, logs the %s denominator %s', async (rollType, rules, denominator) => {
        mockRuntime(1, makeCheck({ rollType, checkName: 'Stealth check' }), 3);
        mockDieRoll(10);

        const result = await handle(makeAction(), makePlayerStats({ rules }), campaignName);

        expect(result.type).toBe('popup');
        // Full-string pin of the popup description template (own composition)
        expect(result.payload.description).toBe(
            "<b>Dark One's Own Luck</b><br/>Stealth check: d20(8) + 5 = 13" +
            ' → Modified: d20(8) + 5 + 1d10(10) = <b>23</b>'
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkOnesLuckUses', 0, campaignName);
        // Full-string pin of the log description; the denominator pins the
        // rules-true seed (the fix#346 split)
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: playerName,
            abilityName: "Dark One's Own Luck",
            description: `TestWarlock used Dark One's Own Luck: +1d10(10) to ability check/saving throw. Uses remaining: ${denominator}.`,
            timestamp: expect.any(Number),
        }));
    });

    it('enhances a save and labels it with the uppercased save type', async () => {
        mockRuntime(1, makeSave({ d20: 12, bonus: 3, saveType: 'wisdom' }), 3);
        mockDieRoll(3);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.payload.description).toBe(
            "<b>Dark One's Own Luck</b><br/>WISDOM: d20(12) + 3 = 15" +
            ' → Modified: d20(12) + 3 + 1d10(3) = <b>18</b>'
        );
    });

    it('falls back to the "Save" label when saveType is null', async () => {
        mockRuntime(1, makeSave({ saveType: null }), 3);
        mockDieRoll(5);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.payload.description).toBe(
            "<b>Dark One's Own Luck</b><br/>Save: d20(12) + 3 = 15" +
            ' → Modified: d20(12) + 3 + 1d10(5) = <b>20</b>'
        );
    });
});