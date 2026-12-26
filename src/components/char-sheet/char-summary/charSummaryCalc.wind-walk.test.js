// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// LANE WW1 (W-WALK owner sanction 2026-11-30) — Wind Walk gaseous-form speed
// seam pins. Calc seam only (ft105 twin): the stamp-WRITING lane is owned by
// windWalkHandler.test.js; here the charSummaryCalc ['wind_walk'] handler must
// surface Fly Speed 300 (NOT the generic walk-speed fly stomp — wind_walk is
// in NON_GENERIC_FLY_EFFECTS) and the ruleset-split hover flag (the buff's
// hover byte: 2024 true / 5e false — prose law).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/rules/rulesFactory.js', () => ({
    default: {
        getRules: vi.fn(() => ({ classRules: { getUnarmoredMovementIncrease: vi.fn(() => 0) } })),
    },
    getRules: vi.fn(() => ({ classRules: { getUnarmoredMovementIncrease: vi.fn(() => 0) } })),
}));

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

vi.mock('../../../services/automation/handlers/buffs/protectionFromEnergyHandler.js', () => ({
    getProtectionFromEnergyDamageType: vi.fn(() => null),
}));

vi.mock('../../../services/automation/handlers/buffs/resistanceHandler.js', () => ({
    getResistanceDamageType: vi.fn(() => null),
}));

vi.mock('../../../services/automation/handlers/buffs/stoneSkinHandler.js', () => ({
    getStoneSkinDamageTypes: vi.fn(() => []),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

import { computeCharSummaryContext } from './charSummaryCalc.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';

const baseStats = {
    name: 'WindDruid',
    level: 12,
    rules: '5e',
    race: { name: 'Human', speed: 30 },
    class: { name: 'Druid' },
    abilities: [{ name: 'Dexterity', bonus: 2 }],
    inventory: { equipped: [] },
    equipment: [],
    automation: { passives: [] },
    immunities: [],
    resistances: [],
};

const ctxFor = () => computeCharSummaryContext({
    playerStats: baseStats, campaignName, characters: [], conditionEffects: {}, auraComboEffects: {}, exhaustionLevel: 0,
});

// The exact stamp windWalkHandler persists (5e: hover false; 2024: true).
const seedWindWalkBuff = (hover) => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs' ? [{
        name: 'Wind Walk', effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover, sourceCharacter: 'WindDruid',
    }] : null));
};

describe('charSummaryCalc — WW1 Wind Walk gaseous fly seam', () => {
    beforeEach(() => {
        getRuntimeValue.mockReturnValue(null);
    });

    it.each([
        { stamp: '5e stamp (hover false — prose has no hover clause)', hover: false },
        { stamp: '2024 stamp (hover true — "can hover")', hover: true },
    ])('surfaces Fly Speed 300 (generic walk-speed stomp bypassed) on the $stamp', ({ hover }) => {
        seedWindWalkBuff(hover);

        const ctx = ctxFor();

        expect(ctx.flySpeed).toBe(300);
        expect(ctx.hasFlySpeedBuff).toBe(false);
        expect(ctx.windWalkHover).toBe(hover);
        expect(ctx.flyBuffActive).toBe(true);
        expect(ctx.flyBuffName).toBe('Wind Walk');
    });

    it('no wind_walk stamp → no fly speed at all', () => {
        const ctx = ctxFor();

        expect(ctx.flySpeed).toBeNull();
        expect(ctx.windWalkHover).toBe(false);
        expect(ctx.flyBuffActive).toBe(false);
    });
});
