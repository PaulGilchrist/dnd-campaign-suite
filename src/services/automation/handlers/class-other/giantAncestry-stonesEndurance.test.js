// @maintained-by-ai 2026-12-15
// Stone's Endurance steady-state lane (family recipe: the dispatch and direct
// lanes ride the SAME shared utils — resolveAncestryUses → ancestryNoUsesPopup
// → stonesEnduranceDamageGate → heal body — so each shared behaviour is pinned
// ONCE): the heal is a two-lane table (byte-identical popup/log composition;
// only the popup automationType differs — dispatch flows option.type, direct
// hardcodes 'stones_endurance'); the gate's three refusal faces run on the
// dispatch lane with the direct lane keeping ONE wiring refusal; no-uses is a
// two-lane table pinning the shared ancestryNoUsesPopup refusal row.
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
    handleStonesEndurance,
    handleStonesEnduranceDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { makeAction, makePlayerStats } from './giantAncestry.test.setup.js';

// Dispatch-lane option: handleStonesEndurance reads ONLY name + type from it
// (the heal roll is hardcoded 1d12 + CON per the canonical races.json data —
// reductionExpression is never read, so the fixture omits the dead field).
const option = { name: "Stone's Endurance", type: 'damage_reduction' };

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
    // Both lanes emit byte-identical popup/log strings from their (duplicated)
    // heal bodies; only the popup automationType is lane-specific. Honest
    // fixture: rollExpression total 5 + CON 2 = 7 total heal, damage taken 15
    // → rawHeal = min(7, 15) = 7.
    describe.each([
        { lane: 'dispatch', automationType: 'damage_reduction', invoke: (stats, campaign) => handleStonesEndurance(makeAction(), stats, campaign, option) },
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

    // stonesEnduranceDamageGate's three faces (shared by both lanes; dispatch
    // runs all three, the direct lane's wiring is pinned below). Every face:
    // exact refusal popup + ONE stones_endurance_refused row + zero spend.
    describe.each([
        {
            face: 'no recent attack',
            lastAttack: { attackEvent: null },
            token: 'no_recent_attack',
            refusal: "Stone's Endurance requires a recent attack where you were the target and took damage.",
        },
        {
            face: 'player was not the target',
            lastAttack: { attackEvent: { rollType: 'attack' }, attackerName: 'Orc', targetName: 'Goblin', totalDamage: 10 },
            token: 'not_target_of_last_attack',
            refusal: "Stone's Endurance can only be used when you were the target of the attack and took damage.",
        },
        {
            face: 'no damage was dealt',
            lastAttack: { attackEvent: { rollType: 'attack' }, attackerName: 'Orc', targetName: 'TestHero', totalDamage: 0 },
            token: 'no_damage_dealt',
            refusal: "Stone's Endurance requires that you took damage from the attack. No damage was dealt.",
        },
    ])('trigger gate: $face', ({ lastAttack, token, refusal }) => {
        it('refuses with the logged refusal row and zero spend', async () => {
            makeUsesMock('stonesEnduranceUses', 3);
            findLastAttack.mockResolvedValue(lastAttack);

            const result = await handleStonesEndurance(makeAction(), makePlayerStats(), 'campaign', option);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(refusal);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                characterName: 'TestHero',
                automationType: 'stones_endurance_refused',
                name: "Stone's Endurance",
                description: `Stone's Endurance refused — ${token}: ${refusal}`,
            }));
            expectNoWrites();
        });
    });

    it('direct lane wires the shared gate: refuses wrong-target with zero spend and one refusal row', async () => {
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
        // Full row shape is pinned once by the dispatch gate table above — this
        // wiring pin only proves the direct lane routes through the shared helper.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
        }));
        expectNoWrites();
    });

    // ancestryNoUsesPopup (shared, both lanes): 0 uses → info popup + the
    // no_uses_remaining refusal row, before any spend.
    describe.each([
        { lane: 'dispatch', invoke: (stats, campaign) => handleStonesEndurance(makeAction(), stats, campaign, option) },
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