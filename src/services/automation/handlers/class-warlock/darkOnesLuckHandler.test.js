// @maintained-by-ai 2026-12-11
// Main lane for darkOnesLuckHandler: owns popup/log description formatting
// (full-string own-composition pins), the max(1, chaMod) clamp (pinned through
// the log denominator), rollType branches (check/skill alias, save with
// uppercased saveType, null-saveType fallback), and the guard refusals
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

    it('clamps maxUses to 1 when the CHA modifier is negative', async () => {
        mockRuntime(1, makeCheck(), -4);
        mockDieRoll(5);

        await handle(makeAction(), makePlayerStats(), campaignName);

        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkOnesLuckUses', 0, campaignName);
        // The log denominator IS the clamp: unclamped it would read "Uses remaining: 0/-4."
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('Uses remaining: 0/1.'),
        }));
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

    it.each(['check', 'skill'])('enhances a recent %s: spends one use, shows the +1d10, logs the use', async (rollType) => {
        mockRuntime(1, makeCheck({ rollType, checkName: 'Stealth check' }), 3);
        mockDieRoll(10);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        // Full-string pin of the popup description template (own composition)
        expect(result.payload.description).toBe(
            "<b>Dark One's Own Luck</b><br/>Stealth check: d20(8) + 5 = 13" +
            ' → Modified: d20(8) + 5 + 1d10(10) = <b>23</b>'
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'darkOnesLuckUses', 0, campaignName);
        // Full-string pin of the log description; the "/3" denominator pins maxUses = CHA modifier
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: playerName,
            abilityName: "Dark One's Own Luck",
            description: "TestWarlock used Dark One's Own Luck: +1d10(10) to ability check/saving throw. Uses remaining: 0/3.",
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