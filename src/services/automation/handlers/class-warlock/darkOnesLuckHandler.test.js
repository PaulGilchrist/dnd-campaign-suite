// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Main lane for darkOnesLuckHandler: owns popup/log description formatting
// (full-string own-composition pins), the rollType branches (check/skill
// alias, save with uppercased saveType, null-saveType fallback), the 2024
// min-one CHA clamp (fix#346), and the guard refusals — uses-zero with the
// per-ruleset rest-name copy (gated addendum 6 ruling), the corrupt uses
// bucket (NaN-GATE family), and the stale roll (foreign attacker / non-
// check-save rollType) — each with its no-side-effect pin. The real-store
// seams (absent-key ?? maxUses default, store write-back, 0-roundtrip
// no-fallback, absent lastAttack) and the positive 2024 CHA denominator leg
// (real evaluator) are owned by darkOnesLuckHandler.integration.test.js —
// do not duplicate them here.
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

    // W13=A (fixpass#501): the recency guard is a player-facing refusal — the
    // pin FLIPPED from the old addEntry-not-called shape; now exactly one
    // fleet-shaped refusal row, zero game-state writes.
    const staleRollCases = [
        { label: 'was made by another character', overrides: { attackerName: 'Goblin', checkName: 'Stealth' } },
        { label: 'was not a check, skill, or save', overrides: { rollType: 'attack' } },
    ];
    it.each(staleRollCases)('refuses with a refusal log row and no side effects when the last roll $label', async ({ overrides }) => {
        mockRuntime(1, makeCheck(overrides));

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

    // ── Enhancement lane: one parameterized sweep over every rollType branch ──
    // check/skill share the checkName branch; save labels with the uppercased
    // saveType, falling back to "Save" when null. All cases are the 5e arm:
    // the denominator is the constant 1 and evaluateAutoExpression is NEVER
    // consulted (fix#346 — the 5e row carries no CHA pool). The positive 2024
    // denominator leg rides through the real evaluator in
    // darkOnesLuckHandler.integration.test.js; only the min-one clamp is left
    // for the dedicated test below.
    const enhanceCases = [
        {
            label: 'ability check',
            lastAttack: makeCheck(),
            dieRoll: 10,
            description: "<b>Dark One's Own Luck</b><br/>Stealth check: d20(8) + 5 = 13" +
                ' → Modified: d20(8) + 5 + 1d10(10) = <b>23</b>',
        },
        {
            label: 'skill check (the check-branch alias)',
            lastAttack: makeCheck({ rollType: 'skill' }),
            dieRoll: 10,
            description: "<b>Dark One's Own Luck</b><br/>Stealth check: d20(8) + 5 = 13" +
                ' → Modified: d20(8) + 5 + 1d10(10) = <b>23</b>',
        },
        {
            label: 'saving throw labeled with the uppercased save type',
            lastAttack: makeSave(),
            dieRoll: 3,
            description: "<b>Dark One's Own Luck</b><br/>WISDOM: d20(12) + 3 = 15" +
                ' → Modified: d20(12) + 3 + 1d10(3) = <b>18</b>',
        },
        {
            label: 'saving throw falling back to the "Save" label when saveType is null',
            lastAttack: makeSave({ saveType: null }),
            dieRoll: 5,
            description: "<b>Dark One's Own Luck</b><br/>Save: d20(12) + 3 = 15" +
                ' → Modified: d20(12) + 3 + 1d10(5) = <b>20</b>',
        },
    ];
    it.each(enhanceCases)('enhances a recent $label: spends one use, shows the +1d10, and logs the 5e denominator 0/1 without consulting CHA', async ({ lastAttack, dieRoll, description }) => {
        mockRuntime(1, lastAttack);
        mockDieRoll(dieRoll);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        // Full-string pin of the popup description template (own composition)
        expect(result.payload.description).toBe(description);
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkOnesLuckUses', 0, campaignName);
        // Full-string pin of the log row; the 5e denominator is the constant 1
        // and the 5e arm never consults CHA at all.
        expect(evaluateAutoExpression).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: playerName,
            abilityName: "Dark One's Own Luck",
            description: `TestWarlock used Dark One's Own Luck: +1d10(${dieRoll}) to ability check/saving throw. Uses remaining: 0/1.`,
            timestamp: expect.any(Number),
        }));
    });

    // fix#346: the 2024 arm scales max uses by CHA with a minimum of one —
    // a negative CHA modifier must clamp to 1, never produce a 0/-4 or
    // negative denominator. (The positive 2024 leg — denominator = the real
    // CHA modifier — is pinned through the real evaluator in
    // darkOnesLuckHandler.integration.test.js.)
    it('clamps the 2024 max uses to a minimum of one when the CHA modifier is negative', async () => {
        mockRuntime(1, makeCheck(), -4);
        mockDieRoll(5);

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName);

        expect(evaluateAutoExpression).toHaveBeenCalledWith('CHA modifier', expect.objectContaining({ name: playerName }));
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('Uses remaining: 0/1.'),
        }));
    });
});