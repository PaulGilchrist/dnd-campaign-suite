// Phase 6 flight (owner ruling 2026-12-31: fly speed is LISTED on the
// movement): an AUTHORED character fly speed (the character JSON's `flySpeed`,
// authored through the edit wizard) seeds the movement accumulator — the same
// precedence shape climb/swim use (authored base + feature overlay). This file
// pins the SEED lane only: authored value lists through the existing
// ", fly N ft." suffix; active buffs still overlay/override it; hover flags
// are untouched; junk authored values never fabricate a fly line.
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
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';

const statsWith = (overrides = {}) => ({
    name: 'FlyTest',
    level: 1,
    rules: '5e',
    race: { name: 'Human', speed: 30 },
    class: { name: 'Fighter' },
    abilities: [],
    inventory: { equipped: [] },
    equipment: [],
    automation: { passives: [], specialActions: [] },
    immunities: [],
    resistances: [],
    ...overrides,
});

const ctxFor = (playerStats) => computeCharSummaryContext({
    playerStats, campaignName, characters: [], conditionEffects: {}, auraComboEffects: {}, exhaustionLevel: 0,
});

describe('charSummaryCalc — authored fly speed seed (Phase 6 flight)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        getActiveBuffs.mockReturnValue([]);
    });

    it('an authored flySpeed lists through the movement section with no buffs active', () => {
        const ctx = ctxFor(statsWith({ flySpeed: 60 }));
        expect(ctx.flySpeed).toBe(60);
        // The walk lane is untouched by the fly seed.
        expect(ctx.totalSpeedWithBuff).toBe(30);
    });

    it('absent / junk authored flySpeed never fabricates a fly line', () => {
        expect(ctxFor(statsWith()).flySpeed).toBeNull();
        expect(ctxFor(statsWith({ flySpeed: null })).flySpeed).toBeNull();
        expect(ctxFor(statsWith({ flySpeed: 0 })).flySpeed).toBeNull();
        expect(ctxFor(statsWith({ flySpeed: -20 })).flySpeed).toBeNull();
        expect(ctxFor(statsWith({ flySpeed: '60' })).flySpeed).toBeNull();
    });

    it('active buffs still OVERLAY the authored base — the precedence shape climb/swim use', () => {
        getActiveBuffs.mockReturnValue([{ effect: 'dragon_wings', flySpeed: 60 }]);
        const ctx = ctxFor(statsWith({ flySpeed: 30 }));
        expect(ctx.flySpeed).toBe(60);
        expect(ctx.dragonWingsHover).toBe(true);
    });

    it('a buff with no flySpeed of its own still leaves the authored base standing', () => {
        getActiveBuffs.mockReturnValue([{ effect: 'haste' }]);
        const ctx = ctxFor(statsWith({ flySpeed: 30 }));
        expect(ctx.flySpeed).toBe(30);
    });
});
