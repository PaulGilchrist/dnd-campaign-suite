// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// steps/ lane: owns attackRollBonuses.js `applyBrutalStrikeBonuses` — the APPLICATION
// face of the REAL selector: the chosen rider's dice are rolled and appended to the
// attack-roll acc, chosen options are granted to campaign targetEffects, logged, and
// the _brutalStrikeActive/_brutalStrikeEffects sticky is consumed. Selection ORDER is
// CANON in brutalStrikeSelection.test.js (#986) — never re-derived here; the lv9/
// lv13/lv17 trio only survives as distinct-byte input proving the selected rider's
// dice bytes reach the formula (2d10 is distinguishable; two 1d10 riders are not).
//
// Neighbourhood split (no face re-pinned here): the inactive guard + Hamstring
// (speed_reduction) grant + valueless-option refusal live in
// attackRollDamageSteps-automationBonuses.test.js (#936) — that file ALSO pins the
// explicit damageType label leg ('[slashing]'); the sheet-attack twin of the shared
// grant logic lives in contextBuilder-sync.brutal-strike.test.js.
//
// Applied recs: #1007 full-object te pins; #786/#744 collaborator call-bytes exact
// once; #829/#815/#710 hand-derived exact bytes, never a loop-oracle; #973 RNG
// stubbed exact never range-only; #910 honest titles.
//
// old->new map (2026-12-24 trim, 6 tests → 3): old t1 (lv17 apply) + old t2
// (Staggering Blow) → ONE t1 choosing all three option classes (next_attack_bonus +
// push + disadvantage_on_next_save) in one write — same execution path, t2's
// noOpportunityAttacks:true passthrough becomes a full-object pin; old S70 6a/6b
// refusal trio (absent / '' / nameless+typeless) → ONE parameterized refusal test
// (one shared contract: byte-unchanged acc, no roll, loud error, zero writes,
// sticky untouched); S70 6b borrow leg kept as-is.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAutomationBonusesStep } from './attackRollBonuses.js';

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 6, rolls: [6], modifier: 0 })),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => null),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));
vi.mock('../automation/automationExpressions.js', () => ({
    resolveDiceExpression: vi.fn((expr) => expr),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}));

import { rollExpression } from '../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const lv9Rider = {
    type: 'attack_rider',
    name: 'Brutal Strike',
    featureLevel: 9,
    damageExpression: '1d10',
    damageType: 'same_as_weapon',
    trigger: 'strength_attack_hit_after_reckless',
    options: [
        { name: 'Forceful Blow', effect: 'push_15ft' },
        { name: 'Hamstring Blow', effect: 'speed_reduction' },
    ],
};

const lv13Rider = {
    type: 'attack_rider',
    name: 'Improved Brutal Strike',
    featureLevel: 13,
    damageExpression: '1d10',
    damageType: 'same_as_weapon',
    trigger: 'strength_attack_hit_after_reckless',
    options: [
        { name: 'Forceful Blow', effect: 'push_15ft' },
        { name: 'Hamstring Blow', effect: 'speed_reduction' },
        { name: 'Staggering Blow', effect: 'disadvantage_on_next_save', noOpportunityAttacks: true },
        { name: 'Sundering Blow', effect: 'next_attack_bonus', value: 5 },
    ],
};

// Dice-count differs (2d10) so the SELECTED rider is distinguishable in the
// formula bytes — this step's application contract, not the sort table (#986).
const lv17Rider = {
    ...lv13Rider,
    name: 'Brutal Strike (Level 17)',
    featureLevel: 17,
    damageExpression: '2d10',
    maxEffects: 2,
};

function makeCtx() {
    return {
        campaignName: 'test-campaign',
        playerStats: {
            name: 'DraconicDragon',
            level: 13,
            automation: { actions: [], passives: [] },
        },
        targetName: 'Ogre',
        formula: '1d8+5',
        total: 9,
        rolls: [8],
    };
}

describe('CLA-182: attackRollBonuses hit-time brutal strike application (pipeline step)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('applies the selected lv17 rider: rolls 2d10 into the attack roll, grants all three chosen options in ONE te write, logs each, and consumes the sticky', async () => {
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Sundering Blow', 'Forceful Blow', 'Staggering Blow'];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        ctx.playerStats.automation.passives = [lv9Rider, lv13Rider, lv17Rider];
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        // Selected rider (dice-count first per #986 canon) — its dice rolled once, exact bytes.
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith('2d10');
        // Hand-derived: '1d8+5' + ' + 2d10 [Brutal Strike (Level 17)]' — the
        // DECLARED same_as_weapon resolves through the rider's OWN name leg
        // (S70 6b; the fabricated token label is retired). Stubbed roll 6 →
        // total 15.
        expect(result.data).toEqual({
            formula: '1d8+5 + 2d10 [Brutal Strike (Level 17)]',
            total: 15,
            rolls: [8, 6],
        });

        // Exactly ONE campaign targetEffects write carrying all three chosen
        // options as full objects — one row per effect class (next_attack_bonus
        // + push + disadvantage_on_next_save), all clock:false (no expiration
        // scheduled; the Hamstring clock face is pinned in the sibling
        // automationBonuses lane).
        const sundering = {
            target: 'Ogre', source: 'DraconicDragon', option: 'Sundering Blow',
            effect: 'next_attack_bonus', value: 5, noOpportunityAttacks: false,
            duration: 'until_start_of_next_turn',
        };
        const push = {
            target: 'Ogre', source: 'DraconicDragon', option: 'Forceful Blow',
            effect: 'push', value: 15, duration: 'instant',
        };
        const staggering = {
            target: 'Ogre', source: 'DraconicDragon', option: 'Staggering Blow',
            effect: 'disadvantage_on_next_save', value: null, noOpportunityAttacks: true,
            duration: 'until_start_of_next_turn',
        };
        expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')).toEqual([
            ['campaign', 'targetEffects', [sundering, push, staggering], 'test-campaign'],
        ]);

        // Automation logs each option grant plus the rider use — exact bytes, once each.
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use', characterName: 'DraconicDragon', abilityName: 'Sundering Blow',
            description: 'Sundering Blow applied to Ogre', targetName: 'Ogre',
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use', characterName: 'DraconicDragon', abilityName: 'Forceful Blow',
            description: 'Forceful Blow: Ogre pushed 15 ft straight away (token position GM-enforced)', targetName: 'Ogre',
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use', characterName: 'DraconicDragon', abilityName: 'Staggering Blow',
            description: 'Staggering Blow applied to Ogre', targetName: 'Ogre',
        });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use', characterName: 'DraconicDragon', abilityName: 'Brutal Strike (Level 17)',
            description: 'DraconicDragon used Brutal Strike (Level 17) on Ogre', targetName: 'Ogre',
        });

        // One-shot consumption: next strength attack is not retroactively buffed.
        expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_brutalStrikeActive', null, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_brutalStrikeEffects', null, 'test-campaign');
    });

    // ── S70 (owner rulings 6a+6b, fixpass#1148) — the formula-label face:
    // the DECLARED same_as_weapon token RESOLVES through #1123's two authored
    // legs (the name leg is pinned in t1 above; the borrow leg below), and the
    // fabricated 'same_as_weapon' tail is RETIRED.
    it('S70 6b: a nameless same_as_weapon rider borrows the attack row type (second authored leg)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return [];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        // No name on the rider — the benefit-name leg is absent (a hand-built
        // runtime row); the attack row's authored type is the second leg.
        ctx.playerStats.automation.passives = [
            { type: 'attack_rider', damageExpression: '1d6', damageType: 'same_as_weapon', trigger: 'strength_attack_hit_after_reckless' },
        ];
        ctx.attack = { damageType: 'Slashing' };
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        expect(result.data).toEqual({
            formula: '1d8+5 + 1d6 [slashing]',
            total: 15,
            rolls: [8, 6],
        });
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // ── S70 refusal contract (owner rulings 6a+6b): every corrupt face shares
    // ONE contract — the acc stays byte-unchanged, no dice roll, one loud
    // console.error, and ZERO writes: no targetEffects, no log claim, no sticky
    // consumption (the player's spent Brutal Strike is not consumed on a
    // corrupt face; the arm lane can re-arm). A token is a DECLARATION, never
    // a default: an absent/empty damageType refuses (6a), and same_as_weapon
    // with NEITHER authored leg (no rider name, no attack-row type) refuses
    // (6b). A TYPED attack row does NOT launder an absent declaration.
    const corruptFaces = [
        {
            why: 'same_as_weapon with NO rider name and NO attack-row type (neither authored leg)',
            rider: { type: 'attack_rider', damageExpression: '1d6', damageType: 'same_as_weapon', trigger: 'strength_attack_hit_after_reckless' },
            attack: undefined,
        },
        {
            why: 'damageType ABSENT (a typed attack row does not launder the absence)',
            rider: { type: 'attack_rider', name: 'Brutal Strike', damageExpression: '1d6', trigger: 'strength_attack_hit_after_reckless' },
            attack: { damageType: 'Slashing' },
        },
        {
            why: "damageType '' — the attack_rider builder's absence idiom (attack.js:111)",
            rider: { type: 'attack_rider', name: 'Brutal Strike', damageExpression: '1d6', damageType: '', trigger: 'strength_attack_hit_after_reckless' },
            attack: { damageType: 'Slashing' },
        },
    ];

    it.each(corruptFaces)('S70 refusal: $why → loud decline, byte-unchanged acc, zero writes, sticky untouched', async ({ rider, attack }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Forceful Blow'];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        ctx.playerStats.automation.passives = [rider];
        if (attack) ctx.attack = attack;
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        expect(result.data).toEqual({ formula: '1d8+5', total: 9, rolls: [8] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        // Zero fabricated writes: no targetEffects, no log claim, no consumption.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});