// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// bug-power-of-the-wilds-row-inert-no-producer regression — lane: lv14 POWER OF THE
// WILDS (Falcon/Lion/Ram) through the same combat_stance handler as its lv3
// Rage-of-the-Wilds twin. Pre-fix every Wild Heart gate keyed on
// action.name === 'Rage of the Wilds', so PotW fell through to the rage-point
// spend lane and logged nothing (the grid-side zero-delta emit is pinned in
// CharSpecialActions.modals.test.jsx). Shared lanes are NOT re-pinned here:
// the generic chooser-modal shape lives in combatStanceHandler.test.js and the
// lv3 twin's lane in combatStanceHandler.applyStanceOption.test.js. This file
// owns only what is PotW-specific: the wild-heart gate applied to the lv14
// name (re-open, not strip, on re-click while active), the Rage prerequisite
// refusal with action-named copy AND the `power_of_the_wilds_refused` log row
// (the only pin of that row anywhere), zero ragePoints deduction on activation,
// the Lion stamp byte-matching the lionAuraUtils matcher (+ range) with its
// 'Selected X wild form' log, and the Falcon noArmor gate on both faces
// (charSummaryCalc's generic fly reads !!flySpeed). The Ram optionName
// pass-through is the same buildBaseStanceBuff field the Lion stamp pins;
// contextBuilder-sync.buffs.test.js pins the Ram gate's consumer read.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyStanceOption } from './combatStanceHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../buffs/tempHpBuffHandler.js', () => ({
    grantTempHpOnRage: vi.fn(),
    handle: vi.fn(),
    confirmVitalityOfTheTree: vi.fn(),
}));

vi.mock('../class-warlock/tempTeleportHandler.js', () => ({
    clearExtendedFlag: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestBarbarian',
        level: 14,
        speed: 30,
        ...overrides,
    };
}

// Verbatim option shape from public/data/2024/classes.json → Barbarian →
// Path of the Wild Heart → Power of the Wilds (lv14) automation block.
function makePowerOfWildsAction() {
    return {
        name: 'Power of the Wilds',
        automation: {
            type: 'combat_stance',
            effect: 'power_of_wilds_option',
            options: [
                { name: 'Falcon', flySpeed: 'speed', noArmor: true },
                { name: 'Lion', effect: 'enemies_disadvantage_attacks', range: '5 ft' },
                { name: 'Ram', effect: 'prone_on_melee_hit' },
            ],
            duration: 'while_raging',
        },
    };
}

function setupRuntimeMocks(mocks) {
    runtimeState.getRuntimeValue.mockImplementation((player, prop, camp) => {
        const key = `${player}:${prop}:${camp}`;
        return key in mocks ? mocks[key] : undefined;
    });
}

const rageActiveMocks = {
    'TestBarbarian:activeBuffs:TestCampaign': [{ name: 'Rage', effect: 'stance' }],
    'TestBarbarian:ragePoints:TestCampaign': 4,
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('Power of the Wilds — wild-heart gate', () => {
    it('re-click while the option buff is active re-opens the chooser instead of silently stripping', async () => {
        // The pre-fix bug class: the wild-heart gate keyed on the lv3 name, so
        // an ACTIVE PotW buff fell into the strip branch on re-click. Only this
        // active-state path discriminates the gate — the inactive chooser modal
        // is shape-identical to the generic options branch.
        setupRuntimeMocks({
            'TestBarbarian:activeBuffs:TestCampaign': [
                { name: 'Rage', effect: 'stance' },
                { name: 'Power of the Wilds', effect: 'power_of_wilds_option', optionName: 'Lion' },
            ],
        });

        const result = await handle(makePowerOfWildsAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('combatStance');
        // Routing only — the active Lion buff is untouched, zero writes.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses without an active Rage: action-named popup copy + power_of_the_wilds_refused row, zero writes', async () => {
        setupRuntimeMocks({ 'TestBarbarian:activeBuffs:TestCampaign': [] });

        const result = await applyStanceOption(makePowerOfWildsAction(), makePlayerStats(), campaignName, 'Lion');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Power of the Wilds requires Rage to be active.');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (unlogged-refusal fix 2026-12-15): the prerequisite refusal
        // leaves its row — 'not_raging', fleet precedent
        // reactionDebuffHandler branchesOfTheTree. Zero spend.
        const { addEntry } = await import('../../../ui/logService.js');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'power_of_the_wilds_refused',
            reason: 'not_raging',
            characterName: 'TestBarbarian',
            abilityName: 'Power of the Wilds',
            description: 'Power of the Wilds refused: Rage is not active. Nothing spent.',
        }));
    });
});

describe('Power of the Wilds — activation', () => {
    it('Lion: stamps the buff byte-matching the lionAuraUtils matcher, deducts no rage use, logs the selection', async () => {
        setupRuntimeMocks(rageActiveMocks);

        const result = await applyStanceOption(makePowerOfWildsAction(), makePlayerStats(), campaignName, 'Lion');

        expect(result.type).toBe('popup');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestBarbarian',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'Power of the Wilds',
                    effect: 'power_of_wilds_option',
                    duration: 'while_raging',
                    optionName: 'Lion',
                    range: '5 ft',
                }),
            ]),
            campaignName,
        );
        // The lv14 row must NOT consume a rage use (the pre-fix bug: the
        // name-keyed gate let PotW fall through to the rage-point spend lane).
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            'TestBarbarian', 'ragePoints', expect.any(Number), campaignName,
        );
        // Selection log with the ACTION-named automationType (pre-fix: logged
        // nothing at all). Option-agnostic code — one instance pins the row.
        const { addEntry } = await import('../../../ui/logService.js');
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'Power of the Wilds',
            creatureName: 'TestBarbarian',
            description: 'Selected Lion wild form',
        }));
    });

    it.each([
        { when: 'unarmored', stats: {}, expectedFlySpeed: 'speed' },
        { when: 'wearing armor', stats: { armorClassFormula: 'Armor (Plate) + Dex' }, expectedFlySpeed: null },
    ])('Falcon $when grants flySpeed $expectedFlySpeed (noArmor gate, charSummaryCalc generic-fly read)', async ({ stats, expectedFlySpeed }) => {
        setupRuntimeMocks(rageActiveMocks);

        await applyStanceOption(makePowerOfWildsAction(), makePlayerStats(stats), campaignName, 'Falcon');

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestBarbarian',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'Power of the Wilds',
                    optionName: 'Falcon',
                    flySpeed: expectedFlySpeed,
                }),
            ]),
            campaignName,
        );
    });
});