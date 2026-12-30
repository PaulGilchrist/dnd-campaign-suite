// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:49:18
// Stone's Endurance steady-state lane at the direct entry (handleStonesEnduranceDirect
// via giantAncestryHandler.js). Five blocks — three steady-state pins plus the
// CON-guard pair:
//   1. the heal body, end-to-end on the honest default fixtures (roll 5 + CON 2,
//      damage 15 → heal 7): the 1d12 roll, the min(roll+CON, damage) boundary, the
//      use spend, and exactly the ability_use + sourceName healing rows;
//   2. the shared stonesEnduranceDamageGate wiring — refusal pins on the gate's
//      two defining faces (target direction: not_target_of_last_attack; damage
//      direction: no_damage_dealt on a zero-damage hit — the fold that proves
//      the handler's post-gate totalDamage read positive, the Batch #501
//      dead-`|| 0`-tail retire's safety invariant), proving the gate runs before
//      any roll/spend;
//   3. the shared ancestryNoUsesPopup zero-uses refusal — the Long-Rest popup +
//      the no_uses_remaining row, with the trigger never probed (family precedent:
//      each lane owns its own handler's zero face — firesBurn / cloudsJaunt /
//      hillsTumble pin theirs);
//   4. the Class A corrupt-CON guard — loud validate-first refusal, zero writes;
//   5. the rules-true counterpart — a finite 0/negative CON folds signed unchanged.
// NOT pinned here (sibling/shared ownership): the round latch (stamp, re-arm, refire
// refusal, cap texts) and the committed-use `resolved: true` marker — owned by
// giantAncestry-stonesEndurance.refire.test.js (makeUsesMock here never sets
// _Stones_Endurance_usedRound); the corrupt stored-uses face — rides the shared
// resolveAncestryUses resolver, pinned at the firesBurn / cloudsJaunt lane pins.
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
import { rollExpression } from '../../../dice/diceRoller.js';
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
    // The direct lane's heal body on the honest default fixtures: rollExpression
    // total 5 + CON 2 = 7 total heal, damage taken 15 → rawHeal = min(7, 15) = 7
    // (no cap note — cap texts are the refire sibling's).
    it('when targeted and damaged: rolls 1d12, spends a use, heals min(roll+CON, damage taken), and logs exactly the ability_use + sourceName healing rows', async () => {
        makeUsesMock('stonesEnduranceUses', 3);

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe("Stone's Endurance");
        expect(result.payload.automationType).toBe('stones_endurance');
        expect(rollExpression).toHaveBeenCalledWith('1d12');
        expect(result.payload.description).toBe("Stone's Endurance: Rolled <strong>5</strong> + 2 CON = <strong>7</strong>. Healed <strong>7</strong> HP.");
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stonesEnduranceUses', 2, 'campaign');
        // The heal amount is computed at the call boundary: min(5 + CON 2, 15) = 7.
        expect(applyHealingToTarget).toHaveBeenCalledWith(null, 'TestHero', 7, 'campaign');
        // Exactly two rows on success — the ability_use + the healing row, no strays.
        expect(addEntry).toHaveBeenCalledTimes(2);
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

    // The shared stonesEnduranceDamageGate wiring pin: the wrong-target face is
    // the gate's defining target-direction check; the refusal row carries the
    // not_target_of_last_attack token, and nothing rolls or spends.
    it('damage-gate wiring: refuses a wrong-target attack before any roll/spend with one not_target_of_last_attack refusal row', async () => {
        makeUsesMock('stonesEnduranceUses', 3);
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType: 'attack' },
            attackerName: 'Orc',
            targetName: 'Goblin',
            totalDamage: 10,
        });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe("Stone's Endurance");
        expect(result.payload.description).toBe("Stone's Endurance can only be used when you were the target of the attack and took damage.");
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
            name: "Stone's Endurance",
            description: "Stone's Endurance refused — not_target_of_last_attack: Stone's Endurance can only be used when you were the target of the attack and took damage.",
        }));
        expectNoWrites();
    });

    // The gate's damage-direction face: a hit that dealt NO damage
    // (totalDamage 0 — the healthy zero face; a MISSING totalDamage is
    // bit-identical at the gate's `|| 0` fold, the trim precedent) is refused
    // BEFORE any roll/spend. This pin is the safety invariant of the Batch
    // #501 dead-`|| 0`-tail retire in handleStonesEnduranceDirect — the
    // handler's post-gate totalDamage read is proven positive BY this fold;
    // if the gate's damage check ever weakens, this pin fails instead of a
    // use being spent on a zero-damage record.
    it('damage-gate wiring: refuses a zero-damage hit before any roll/spend with one no_damage_dealt refusal row', async () => {
        makeUsesMock('stonesEnduranceUses', 3);
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType: 'attack', attackerName: 'Orc' },
            attackerName: 'Orc',
            targetName: 'TestHero',
            totalDamage: 0,
        });

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe("Stone's Endurance requires that you took damage from the attack. No damage was dealt.");
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
            name: "Stone's Endurance",
            description: "Stone's Endurance refused — no_damage_dealt: Stone's Endurance requires that you took damage from the attack. No damage was dealt.",
        }));
        expectNoWrites();
    });

    // ancestryNoUsesPopup (shared): 0 uses → the Long-Rest info popup + the
    // no_uses_remaining refusal row, BEFORE the trigger probe (the gate sits
    // downstream of the uses gate — the firesBurn lane's ordering convention).
    it('refuses at zero uses with the Long-Rest popup, never probes the trigger, and logs the no_uses_remaining row with zero writes', async () => {
        makeUsesMock('stonesEnduranceUses', 0);

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats(), 'campaign');

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: "Stone's Endurance",
                description: "Stone's Endurance has no uses remaining. Uses will reset on the next Long Rest.",
                automation: directAction.automation,
            },
        });
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        // objectContaining: logFeatureRefusal adds a timestamp.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'stones_endurance_refused',
            reason: 'no_uses_remaining',
            characterName: 'TestHero',
            abilityName: "Stone's Endurance",
            description: "Stone's Endurance refused: no uses remaining (uses will reset on the next Long Rest). Nothing spent.",
        }));
        expectNoWrites();
    });

    // Class A (modifier-laundering family) regression: the retired `|| 0` tail
    // LAUNDERED a missing/corrupt Constitution row into a fabricated +0 folded
    // into the 1d12 + CON heal → use spend + latch stamp + healing write. The
    // uses/latch/damage gates above prove the feature is live, so a non-finite
    // CON is CORRUPT — validate-first refuses LOUDLY (defect-naming popup, the
    // corrupt-latch idiom), BEFORE the roll/spend (zero writes), no refusal row
    // (W13-A — ancestryInfoPopup is pure). One case per distinct read leg into
    // `Number(conRow?.bonus)`: the missing-row face (the `?.` short-circuit leg)
    // and a non-numeric bonus (the String→Number coercion leg). A row WITHOUT a
    // bonus field is bit-identical at the guard to the missing row — both fold an
    // undefined bonus to NaN — so it was trimmed (the refire sibling's
    // bit-identical-at-the-guard trim precedent). Rules-true 0/negative CON is
    // finite and folds signed unchanged (the faces below pin the pass-through;
    // the CON 2 steady-state body is the first pin above).
    it.each([
        ['missing Constitution row', []],
        ['non-numeric Constitution bonus', [{ name: 'Constitution', bonus: 'abc' }]],
    ])('refuses with %s: loud defect-naming popup, zero writes, no row', async (_label, abilities) => {
        makeUsesMock('stonesEnduranceUses', 3);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handleStonesEnduranceDirect(directAction, makePlayerStats({ abilities }), 'campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe("Stone's Endurance could not be used — the character's Constitution bonus is missing or corrupt. Nothing was spent.");
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expectNoWrites();
        consoleErrorSpy.mockRestore();
    });

    it.each([
        [0, 5],
        [-2, 3],
    ])('folds a rules-true CON bonus=%i unchanged — the heal fold receives roll(5) + CON verbatim', async (conBonus, expectedRawHeal) => {
        makeUsesMock('stonesEnduranceUses', 3);

        await handleStonesEnduranceDirect(directAction, makePlayerStats({ abilities: [{ name: 'Constitution', bonus: conBonus }] }), 'campaign');

        // The raw heal is computed at the call boundary: min(5 + CON, 15).
        expect(applyHealingToTarget).toHaveBeenCalledWith(null, 'TestHero', expectedRawHeal, 'campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stonesEnduranceUses', 2, 'campaign');
    });
});