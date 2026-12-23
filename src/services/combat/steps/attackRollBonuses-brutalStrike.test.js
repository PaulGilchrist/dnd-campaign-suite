// @maintained-by-ai 2026-10-19
// steps/ lane: owns attackRollBonuses.js `applyBrutalStrikeBonuses` — the APPLICATION
// face of the REAL selector: the chosen rider's dice are rolled and appended to the
// attack-roll acc, chosen options are granted to campaign targetEffects, logged, and
// the _brutalStrikeActive/_brutalStrikeEffects sticky is consumed. Selection ORDER is
// CANON in brutalStrikeSelection.test.js (#986) — never re-derived here; the lv9/
// lv13/lv17 trio only survives as distinct-byte input proving the selected rider's
// dice bytes reach the formula (2d10 is distinguishable; two 1d10 riders are not).
//
// steps-family split: selection-core CANON #938 (fixed queues in literal bytes out),
// attackPostProcessing #931-#934, handlePlainDamage #940-#942, handler-family #941
// (this lane is a pipeline step, not a handler). cla048-celestial-rider sibling queued NEXT.
//
// Applied recs: #986 folded old-t3 ordering dupe into t1 keeping dice-application at
// ITS turn; improvedBrutalStrike staggering leg kept as-is. Full-object te pins (#1007);
// collaborator call-bytes exact once (#786/#744); hand-derived exact bytes, never a
// loop-oracle (#829/#815/#710); RNG stubbed exact never range-only (#973); guards
// folded — inactive guard + weak dice legs live in attackRollDamageSteps-automationBonuses.test.js
// on the same step (#936, no duplicate here); honest titles (#910).
//
// old->new map: old t1 (bind lv13 + Sundering Blow) + old t3 (prefer lv17 2d10) → t1;
// old t2 (Staggering Blow) → t2 kept as-is.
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
            automation: { actions: [], passives: [lv9Rider, lv13Rider] },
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

    it('applies the selected lv17 rider: rolls 2d10 into the attack roll, grants both chosen options, logs, and consumes the sticky', async () => {
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Sundering Blow', 'Forceful Blow'];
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
        // (S70 6b, #1123 two-authored-leg precedent; the fabricated token
        // label is retired). Stubbed roll 6 → total 15.
        expect(result.data).toEqual({
            formula: '1d8+5 + 2d10 [Brutal Strike (Level 17)]',
            total: 15,
            rolls: [8, 6],
        });

        // Exactly ONE campaign targetEffects write carrying both full-object grants
        // (next_attack_bonus + push, both clock:false — no expiration scheduled).
        const sundering = {
            target: 'Ogre', source: 'DraconicDragon', option: 'Sundering Blow',
            effect: 'next_attack_bonus', value: 5, noOpportunityAttacks: false,
            duration: 'until_start_of_next_turn',
        };
        const push = {
            target: 'Ogre', source: 'DraconicDragon', option: 'Forceful Blow',
            effect: 'push', value: 15, duration: 'instant',
        };
        expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')).toEqual([
            ['campaign', 'targetEffects', [sundering, push], 'test-campaign'],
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
            type: 'ability_use', characterName: 'DraconicDragon', abilityName: 'Brutal Strike (Level 17)',
            description: 'DraconicDragon used Brutal Strike (Level 17) on Ogre', targetName: 'Ogre',
        });

        // One-shot consumption: next strength attack is not retroactively buffed.
        expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_brutalStrikeActive', null, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_brutalStrikeEffects', null, 'test-campaign');
    });

    it('applies Staggering Blow targetEffect from the improved rider options', async () => {
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Staggering Blow'];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const step = buildAutomationBonusesStep();
        await step.handler(makeCtx());

        const stored = setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
        expect(stored[2]).toEqual([expect.objectContaining({
            target: 'Ogre',
            option: 'Staggering Blow',
            effect: 'disadvantage_on_next_save',
            noOpportunityAttacks: true,
        })]);
    });

    // ── S70 (owner rulings 6a+6b, fixpass#1148) — the formula-label face:
    // the DECLARED same_as_weapon token RESOLVES through #1123's two authored
    // legs (name leg pinned in t1 above; borrow leg below), and the
    // fabricated 'same_as_weapon' tail is RETIRED — an absent declaration
    // refuses loud with zero writes and the sticky untouched.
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
    });

    it('S70 6b: a same_as_weapon rider with NO name AND a typeless attack row declines loud — zero writes, sticky untouched', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Forceful Blow'];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        // makeCtx carries NO attack row — NEITHER authored leg exists
        // (corrupt-only: healthy rows ride their benefit name).
        ctx.playerStats.automation.passives = [
            { type: 'attack_rider', damageExpression: '1d6', damageType: 'same_as_weapon', trigger: 'strength_attack_hit_after_reckless' },
        ];
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        expect(result.data).toEqual({ formula: '1d8+5', total: 9, rolls: [8] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
        // Zero fabricated writes: no targetEffects, no log claim, no consumption.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('S70 6a: an ABSENT damageType refuses loud — the fabricated token tail is retired (zero writes, sticky untouched)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return ['Forceful Blow'];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        // The OLD face fabricated '[same_as_weapon]' here; a TYPED attack row
        // does NOT launder an absent declaration (the ruling guards it — no
        // borrow-on-absent on this lane).
        ctx.playerStats.automation.passives = [
            { type: 'attack_rider', name: 'Brutal Strike', damageExpression: '1d6', trigger: 'strength_attack_hit_after_reckless' },
        ];
        ctx.attack = { damageType: 'Slashing' };
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        expect(result.data).toEqual({ formula: '1d8+5', total: 9, rolls: [8] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('S70 6a: an EMPTY-string damageType (the builder absence idiom) refuses on the same gate', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, rk) => {
            if (rk === '_brutalStrikeActive') return true;
            if (rk === '_brutalStrikeEffects') return [];
            if (rk === 'targetEffects') return [];
            return null;
        });

        const ctx = makeCtx();
        // The attack_rider builder stamps `damageType: auto.damageType || ''`
        // (attack.js:111) — '' is how an unauthored row actually arrives.
        ctx.playerStats.automation.passives = [
            { type: 'attack_rider', name: 'Brutal Strike', damageExpression: '1d6', damageType: '', trigger: 'strength_attack_hit_after_reckless' },
        ];
        const step = buildAutomationBonusesStep();
        const result = await step.handler(ctx);

        expect(result.data).toEqual({ formula: '1d8+5', total: 9, rolls: [8] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});
