// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// executeManeuver.js modals lane — the pending-prompt executor's own
// builder/response branches: baitAndSwitchChoice + rallyChoice modals and the
// rally no-allies PRE-ROLL gate refusal (gateRallyAllies — #27 family
// extension of fixpass#906's gateManeuveringAllies / MN-016's
// executeActionManeuvers.js twin; private buildBaitAndSwitchModal/
// buildRallyModal in executeManeuver.js — the executeActionManeuvers.js
// twins are pinned in combatSuperiorityMovementManeuvers +
// executeActionManeuvers.rally),
// damage_reduction via the S232 (#1270) funnel to the gated reaction executor
// (the effect's internals + economy live in executeActionManeuvers.parry.mn013
// — the MN-003 grant_attack precedent; the funnel leg is pinned in this file),
// the Riposte attack_roll envelope + no-attack PRE-ROLL gate refusal
// (gateRiposteAttack — fixpass#910 census item 1, the runner-lane twin of the
// executeActionManeuvers.riposte pre-roll no-attack gate; the reaction gates
// live in executeActionManeuvers.riposte), the skill_check RUNNER_STEP
// text, and the MN-015 size gate refusing through this executor with NO die
// expend (the executeAttackRiderManeuver twin lives in executeAttackRider.mn015).
// grant_attack is NOT re-pinned here — MN-003 funnels it to the gated
// executor, owned by combatSuperiorityGrantAttack.mn003 via executeManeuver.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { executeManeuver } from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        // Fixture rows mirror the 2024 disk shapes (public/data/2024/maneuvers.json)
        // for the six maneuvers this file's lanes execute; the sibling lanes
        // pin their own rows in their own files.
        // MN-015 real-data shape carries sizeLimit ("large_or_smaller") for Trip Attack
        { name: 'Trip Attack', effect: 'prone', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, sizeLimit: 'large_or_smaller', actionType: 'attack_rider' },
        { name: 'Bait and Switch', effect: 'ac_bonus_and_swap', actionType: 'movement' },
        // 2024 Rally: temp HP = die roll + half fighter level (rounded down) —
        // the disk row authors extraHpExpression 'fighter_level / 2' (arithmetic).
        { name: 'Rally', effect: 'temp_hp', actionType: 'bonus_action', dieExpression: 'superiority_die', extraHpExpression: 'fighter_level / 2' },
        { name: 'Tactical Assessment', actionType: 'skill_check', skills: ['Insight'], ability: 'Wisdom', dieExpression: 'superiority_die' },
        // S227 (#1261): the row authors its ability source — modifierAbility
        // rides the disk shape (2024/maneuvers.json Parry: ["STR","DEX"]).
        { name: 'Parry', effect: 'damage_reduction', actionType: 'reaction', modifierAbility: ['STR', 'DEX'] },
        { name: 'Riposte', effect: 'melee_attack_reaction', actionType: 'reaction' },
    ]),
    // validateSizeLimit consults getMonsterData (monsters.json ground truth);
    // empty cache → falls back to combatSummary target.size.
    loadMonsters: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue({ target: { name: 'Goblin' } }),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4 })),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => {
        if (expr === 'superiority_die') return 8;
        // Mirrors the real resolver for the 2024 Rally row: 'fighter_level'
        // folds to the fixture's level 5 and the arithmetic evaluates to 2.5
        // (buildRallyModal floors it — the book's "rounded down").
        if (expr === 'fighter_level / 2') return 2.5;
        return expr;
    }),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 5),
    rangeToFeet: vi.fn((range) => {
        if (range === '5_ft') return 5;
        if (range === '8_ft') return 8;
        return 5;
    }),
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 2 },
        { name: 'CON', bonus: 1 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 0 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 5,
    rules: '2024',
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

/* ------------------------------------------------------------------ */
/*  executeManeuver — modal/reaction/skill_check effects               */
/* ------------------------------------------------------------------ */

describe('executeManeuver — modal/reaction/skill_check effects', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('handles ac_bonus_and_swap by showing bait and switch modal', async () => {
        const combatContext = {
            creatures: [
                { name: 'TestFighter' },
                { name: 'Ally1' },
            ],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Bait and Switch'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Bait and Switch', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Bait and Switch'
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('baitAndSwitchChoice');
        expect(result.payload.options).toHaveLength(2);
        // #26 honesty (owner ruling 2026-12-20 W-LOGFAMILY, the #866 precedent
        // — Class-C family extension of the executeActionManeuvers.js twin,
        // fixpass#881): the OPEN row carries NO declarative effect claim — the
        // row flushes while the picker is open, before the maneuver resolves (a
        // cancelled pick gains nothing and spends nothing). Picker-instruction
        // wording; the confirm leg's grant row (executeBaitAndSwitchChoice)
        // records what landed. The payload's description is picker UI copy,
        // not a flushed row, and keeps the declarative effect text (the
        // sibling's landed shape).
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].abilityName).toBe('Bait and Switch');
        expect(result.logEntries[0].description).toBe('Bait and Switch: Rolled d8 for 4. Choose yourself or a willing ally to gain +4 AC until the start of your next turn.');
        expect(result.payload.description).toBe('Bait and Switch: Rolled d8 for 4. You or an ally gains +4 AC until the start of your next turn.');
        // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4): the
        // ac_bonus_and_swap open leg spends NOTHING — the spend intent rides
        // the payload to the picker's confirm leg (spendSuperiorityDieOnConfirm);
        // a cancelled pick wastes nothing.
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), expect.anything());
    });

    it('handles temp_hp (Rally) by showing ally selection modal with die + level/2 temp HP — zero spend at open', async () => {
        const combatContext = {
            creatures: [
                { name: 'TestFighter' },
                { name: 'Ally1' },
            ],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Rally'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Rally', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Rally'
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('rallyChoice');
        // The picker offers every non-self creature on the board.
        expect(result.payload.allyOptions).toEqual([{ label: 'Ally1', value: 'Ally1' }]);
        // BOOK (2024 Rally): temp HP = superiority die roll + half fighter
        // level (rounded down) — die 4 + floor(5/2) = 6.
        expect(result.payload.dieValue).toBe(4);
        expect(result.payload.extraHp).toBe(2);
        expect(result.payload.totalHp).toBe(6);
        // W10(a) spend-on-confirm (owner ruling 2026-12-19 BATCH 5): the
        // temp_hp open leg spends NOTHING — the spend intent rides the payload
        // to the picker's confirm leg (spendSuperiorityDieOnConfirm); a
        // cancelled pick wastes nothing.
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), expect.anything());
        // Class-D row honesty: the open log row is a picker instruction, never
        // a temp-HP claim (the confirm leg records what landed).
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Rally',
            description: 'Rally: Choose an ally to gain temporary hit points.',
        });
    });

    // #27 family extension (charter Class-C — the runner-lane Rally twin of
    // fixpass#906's gateManeuveringAllies + MN-016's canonical gateRallyAllies,
    // pinned at executeActionManeuvers.rally.test.js): the rallyChoice picker's
    // offer set is ANY non-self creature; with none on the board the lane
    // refuses BEFORE the roll. The pre-fix face was roll-then-discard: the
    // executor rolled at the roll site and buildRallyModal's no-allies branch
    // then discarded the ALREADY-ROLLED die with zero spend and zero log — the
    // player saw "Rolled d8 for X" then nothing.
    it('handles temp_hp when no allies available: refusal BEFORE the roll — no roll, no spend, no "Rolled" copy, refusal log entry', async () => {
        const combatContext = {
            creatures: [{ name: 'TestFighter' }],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Rally'];
            return undefined;
        });

        const diceRoller = await import('../../../../services/dice/diceRoller.js');

        const result = await executeManeuver(
            { name: 'Rally', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Rally'
        );

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Rally' });
        expect(result.payload.description).toBe('Rally: No allies available to receive Rally.');
        expect(result.payload.description).not.toContain('Rolled');
        // Gate-at-handle (Rally MN-016 / fixpass#906 shape): nothing rolls,
        // nothing spends, nothing stamps — the refusal carries its own log row
        // (flushed by the existing log lane); no dieValue/expendedDie means
        // the picker and damage-fold gates both decline it.
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.dieValue).toBeUndefined();
        expect(result.expendedDie).toBeUndefined();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Rally',
            description: 'Rally: No allies available to receive Rally.',
        });
    });

    // ── S232 (#1270) — the damage_reduction funnel ─────────────────────────
    // The modal "Use" flow's Parry path is GATED: executeManeuver funnels
    // damage_reduction through the single gated reaction executor
    // (executeReactionManeuver → executeParryReaction — the melee-damage
    // trigger gate + reaction-economy round latch + one-parry-per-hit stamp +
    // server-fresh HP read-modify-write). The effect's internals are NOT
    // re-pinned here (the MN-003 grant_attack precedent — see the file
    // header): owned by executeActionManeuvers.parry.mn013. What this file
    // pins is the FUNNEL LEG — the pre-fix face applied the reduction with NO
    // qualifying-hit consultation, so the modal Use parried on the holder's
    // own turn with no enemy attack at all (the book: Parry is a REACTION —
    // "when another creature damages you with a melee attack").

    const PARRY_TRIGGER = {
        // Qualifying trigger: a melee attack that HIT and applied damage to
        // the holder — the #803 rollType-gated canonical attack record shape
        // (executeActionManeuvers.parry.mn013's hitTrigger twin).
        rollType: 'attack', attackerName: 'Goblin', targetName: 'TestFighter',
        hit: true, damageApplied: true, weaponType: 'melee', d20: 16, bonus: 4, total: 20, primaryDamage: 8,
    };

    function mockParryStore(lastAttack) {
        getRuntimeValue.mockImplementation((_playerName, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Parry'];
            if (key === 'hitPoints') return 20;
            if (key === 'currentHitPoints') return 10;
            if (key === 'lastAttack' && _playerName === 'campaign') return lastAttack;
            return undefined;
        });
    }

    function stubServerHp(entry) {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => ({ TestFighter: entry }),
        })));
    }

    // The S232 falsifier: with NO qualifying hit on the campaign lastAttack,
    // the modal Use refuses BEFORE the roll/spend — the reaction lane's
    // trigger gate (parry_refused row). The pre-fix face applied the
    // reduction here with no consultation at all (die spent, HP healed, no
    // trigger asked).
    it('S232: Parry Use with no qualifying hit refuses BEFORE the roll/spend — parry_refused row, zero writes', async () => {
        mockParryStore(undefined);
        const diceRoller = await import('../../../../services/dice/diceRoller.js');

        const result = await executeManeuver(
            { name: 'Parry', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Parry'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No pending hit is damaging you');
        expect(result.payload.description).toContain('Nothing spent.');
        expect(result.logEntries[0]).toMatchObject({ type: 'automation', automationType: 'parry_refused', reason: 'no_qualifying_hit' });
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.resolved).toBeUndefined();
    });

    // The funnel delivers the FULL reaction lane: qualifying hit → die
    // spent, reaction-economy round latch stamped, HP restored (the
    // server-fresh read), the triggering hit marked parryResolved (one parry
    // per hit — the cross-lane economy face), ability_use logged.
    it('S232: Parry Use with a qualifying hit rides the full reaction lane — spend + latch + HP + parryResolved stamp', async () => {
        mockParryStore(PARRY_TRIGGER);
        stubServerHp({ currentHitPoints: 10, hitPoints: 20 });

        const result = await executeManeuver(
            { name: 'Parry', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Parry'
        );

        expect(result.type).toBe('popup');
        // d8 rolled 4 + STR/DEX best-of — the file's fixture abilities carry
        // ABBREVIATED names, which resolve to 0 through getAbilityModifier's
        // normalization (the #1261 fixture quirk, recorded so the 0 is not
        // mistaken for a resolution defect) = 4 reduction.
        expect(result.payload.description).toContain('Damage reduced by 4 (4 + 0 from STR/DEX modifier).');
        expect(result.payload.description).toContain('HP restored: 10 → 14.');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', '_Parry_usedRound', { round: 1, activeCreature: 'TestFighter' }, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'currentHitPoints', 14, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({ parryResolved: true, parriedBy: 'TestFighter' }), 'test-campaign');
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].description).toContain('Used Parry as a reaction.');
        expect(result.resolved).toBe(true);
    });

    // The effect's internals (the modifierAbility falsifier/twin, the
    // corrupt-row refusal, the NaN-GATE heal skip) are owned by
    // executeActionManeuvers.parry.mn013 on the reaction lane — the S232
    // funnel routes the modal Use through that executor, so #1261's
    // runner-lane twins retire with the funnelled branch (the MN-003
    // grant_attack precedent: no regression-protectors of removed branches;
    // the composed path stays pinned above via the two funnel legs).

    it('handles melee_attack_reaction (Riposte) with attack_roll return + die handoff', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Riposte'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Riposte', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Riposte'
        );

        expect(result.type).toBe('attack_roll');
        // The melee attack + the rolled die ride to the attack pipeline.
        expect(result.payload.attack).toMatchObject({ name: 'Longsword' });
        expect(result.payload.targetName).toBe('Goblin');
        expect(result.context).toMatchObject({
            superiorityDieValue: 4,
            superiorityDieSize: 8,
            baseDamageFormula: '1d8+4',
            baseDamageType: 'slashing',
        });
        // The pending-die stamp is the pipeline's consumer handoff
        // (attackPostProcessing / attackRollDamageCalc read it at resolve).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'pendingRiposteDieValue', 4, 'test-campaign');
        // The gate passes the valid path through: melee_attack_reaction ∉
        // PICKER_EFFECTS, so the die spends at handle time (fixpass#910 census
        // item 1 — the spend now rides a gate that verified attack presence
        // first, never a spent-then-discarded die).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
    });

    // fixpass#910 census item 1 (charter Class-C — mirror the
    // executeActionManeuvers.js Riposte twin's pre-roll no-attack gate):
    // melee_attack_reaction ∉ PICKER_EFFECTS, so the runner lane rolls AND
    // spends at handle time — the no-attack refusal must fire BEFORE the
    // roll/spend. The pre-fix face rolled + spent at the roll site and
    // runRiposte's no-attack popup then discarded the ALREADY-SPENT die (the
    // player wasted a resource for nothing).
    it('handles melee_attack_reaction when no attacks available: refusal BEFORE the roll — no roll, no spend, refusal log entry', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Riposte'];
            return undefined;
        });

        const diceRoller = await import('../../../../services/dice/diceRoller.js');

        const result = await executeManeuver(
            { name: 'Riposte', automation: { type: 'combat_superiority' } },
            makePlayerStats({ attacks: [] }),
            'test-campaign',
            'Riposte'
        );

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Riposte' });
        expect(result.payload.description).toBe('Riposte: No melee attack available.');
        expect(result.payload.description).not.toContain('Rolled');
        // Gate-at-handle (MN-015 size-gate / #27 Rally-gate shape): nothing
        // rolls, nothing spends, nothing stamps — the refusal carries its own
        // log row (flushed by the existing log lane); no dieValue/expendedDie
        // transport.
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.dieValue).toBeUndefined();
        expect(result.expendedDie).toBeUndefined();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Riposte',
            description: 'Riposte: No melee attack available.',
        });
    });

    it('handles skill_check actionType — appended bonus text + handle-time spend (immediate-application lane)', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Tactical Assessment'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Tactical Assessment', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Tactical Assessment'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Rolled d8 for 4');
        expect(result.payload.description).toContain('Add 4 to the ability check');
        // skill_check ∉ PICKER_EFFECTS — immediate-application lane: the die
        // spends at handle time (no picker cancel face).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
        // Class-D row honesty: the flushed log row carries the same claim as
        // the popup (no spend/effect divergence between row and face).
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].description).toBe(result.payload.description);
    });

    it('MN-015: size gate refuses an oversized target BEFORE the die is rolled or spent', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Trip Attack'];
            return undefined;
        });

        // resolveTarget yields 'Goblin'; combatSummary carries its size (empty
        // monsters.json cache in this suite → validateSizeLimit falls back here).
        const combatContext = {
            creatures: [{ name: 'Goblin', size: 'Huge' }],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const diceRoller = await import('../../../../services/dice/diceRoller.js');
        const savePrompt = await import('../../../../services/automation/common/savePrompt.js');

        const result = await executeManeuver(
            { name: 'Trip Attack', automation: { type: 'combat_superiority' } },
            makePlayerStats({ size: 'Medium' }),
            'test-campaign',
            'Trip Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.refused).toBe(true);
        expect(result.payload.description).toContain('Huge');
        expect(result.payload.description).toContain('too large');
        expect(result.payload.description).toContain('Large or smaller');
        // Refusal never rolls, spends, or prompts a save (gate runs first).
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), expect.anything());
        expect(result.logEntries?.[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Trip Attack',
        });
    });
});
