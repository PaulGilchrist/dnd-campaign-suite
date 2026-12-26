// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// Stone's Endurance steady-state lane at the direct entry (shared utils:
// resolveAncestryUses → ancestryNoUsesPopup → stonesEnduranceDamageGate → heal
// body): the heal is pinned through the lane table (popup/log composition; the
// popup automationType is the direct lane's hardcoded 'stones_endurance'); the
// gate's wiring is pinned by ONE direct refusal pin; no-uses pins the shared
// ancestryNoUsesPopup refusal row.
// (The dispatch-lane tables — the two-lane heal/no-uses rows and the three-face
// gate table — retired with their dead module: owner ruling 2026-12-19,
// :648 dead-code-retire.)
// Round-latch behaviour (stamp, re-arm, refire refusal, cap texts) is owned by
// giantAncestry-stonesEndurance.refire.test.js — deliberately NOT re-pinned
// here (makeUsesMock never sets _Stones_Endurance_usedRound).
import { vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 7, oldHp: 217, newHp: 224 })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'Orc' },
        attackerName: 'Orc',
        targetName: 'TestHero',
        totalDamage: 15,
    })),
}));

beforeEach(() => { vi.resetAllMocks(); });
import { describe, it, expect } from 'vitest';
import {
    handleStonesEnduranceDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

// Direct-lane action mirrors the canonical races.json automation block.
const directAction = {
    name: "Stone's Endurance",
    automation: {
        type: 'stones_endurance',
        reductionExpression: '1d12 + CON modifier',
        trigger: 'damage_received',
        uses: 'proficiency_bonus',
        recharge: 'long_rest',
        casting_time: '1 reaction',
    },
};

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

// Zero-side-effect guard: refusals must never spend a use (or stamp the round
// latch) — the shared helpers refuse before any write.
function expectNoWrites() {
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
}

describe("Stone's Endurance steady-state lane", () => {
    // The direct lane's heal body. Honest fixture: rollExpression total 5 +
    // CON 2 = 7 total heal, damage taken 15 → rawHeal = min(7, 15) = 7.
    describe.each([
        { lane: 'direct', automationType: 'stones_endurance', invoke: (stats, campaign) => handleStonesEnduranceDirect(directAction, stats, campaign) },
    ])('heal ($lane)', ({ automationType, invoke }) => {
        it('when the giant was targeted and took damage: spends a use, heals min(roll+CON, damage), logs ability_use + sourceName healing row', async () => {
            makeUsesMock('stonesEnduranceUses', 3);

            const result = await invoke(makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe("Stone's Endurance");
            expect(result.payload.automationType).toBe(automationType);
            expect(result.payload.description).toBe("Stone's Endurance: Rolled <strong>5</strong> + 2 CON = <strong>7</strong>. Healed <strong>7</strong> HP.");
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stonesEnduranceUses', 2, 'campaign');
            // The heal amount is computed at the call boundary: min(5 + CON 2, 15) = 7.
            expect(applyHealingToTarget).toHaveBeenCalledWith(null, 'TestHero', 7, 'campaign');
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: "Stone's Endurance",
                description: "TestHero used Stone's Endurance to heal 7 HP (rolled 5 + 2 CON modifier = 7).",
            }));
            // Canonical healing-row shape — HealingEntry renders 'Healed (<sourceName>)'
            // (LogHpHealingEntry.jsx); a 'source' byte once rendered 'Healed (undefined)'.
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'healing',
                characterName: 'TestHero',
                targetName: 'TestHero',
                amount: 7,
                sourceName: "Stone's Endurance",
                description: "TestHero used Stone's Endurance to heal 7 HP.",
            }));
        });
    });

    it('direct lane wires the shared stonesEnduranceDamageGate: refuses wrong-target with zero spend and one refusal row', async () => {
        makeUsesMock('stonesEnduranceUses', 3);
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType: 'attack' },
            attackerName: 'Orc',
            targetName: 'Goblin',
            totalDamage: 10,
        });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe("Stone's Endurance can only be used when you were the target of the attack and took damage.");
        // This wiring pin proves the direct lane routes through the shared
        // stonesEnduranceDamageGate helper (refusal row + zero spend).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
        }));
        expectNoWrites();
    });

    // ancestryNoUsesPopup (shared): 0 uses → info popup + the no_uses_remaining
    // refusal row, before any spend.
    describe.each([
        { lane: 'direct', invoke: (stats, campaign) => handleStonesEnduranceDirect(directAction, stats, campaign) },
    ])('no uses ($lane)', ({ invoke }) => {
        it('returns the info popup and logs no_uses_remaining with zero writes', async () => {
            makeUsesMock('stonesEnduranceUses', 0);

            const result = await invoke(makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe("Stone's Endurance has no uses remaining. Uses will reset on the next Long Rest.");
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'stones_endurance_refused',
                reason: 'no_uses_remaining',
                abilityName: "Stone's Endurance",
                description: "Stone's Endurance refused: no uses remaining (uses will reset on the next Long Rest). Nothing spent.",
            }));
            expectNoWrites();
        });
    });
});