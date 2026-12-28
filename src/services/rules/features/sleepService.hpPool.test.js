// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:59:27
// S247 FACE 2 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"): the 5e Sleep HIT-POINT-POOL face
// (resolveSleepHpPoolSpell + stageSleepHpPoolTarget). The 2014 PHB p.276 Sleep is
// a NO-SAVE HP-pool spell (#1257 stripped the 5e row's fabricated save block
// markers-only, leaving the book-true model GM-adjudicated; this face implements
// it). The pure ascending-order/subtract resolution lives in hpPoolResolution.js
// (own test); THIS file owns the Sleep-specific lane: the 5d8 pool roll (+2d8 per
// slot above 1st), the book's gates (ignoring unconscious creatures; undead /
// charm-immune / does-not-sleep excluded via isSleepImmune), the caster exclusion,
// the DIRECT-Unconscious staging (the sleep_staged te at stage 'unconscious' — NO
// dc/saveType, NO staged repeat ladder) + the finite owner-law clock (1 minute ⇒
// 10 rounds, until derived via sweepClassForRounds), and the two CROSS-FACE
// falsifiability pins: applySleepTurnEnd's stage-'incapacitated' filter is INERT
// to the 5e te (5e Sleep has no repeat save), and wakeSleepOnDamage (the damage
// ender — "the sleeper takes damage") strips it (the wake machinery keys on
// sleep_staged at ANY stage). Stateful store fake (the CoM-consumer method):
// reads return structural clones, writes land in the store (reads-after-writes
// are honest). The 2024 save face (triggerSleep / sleepHandler) is owned by
// sleepService.test.js + sleepService.staged-breath.test.js — not re-grown here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

vi.mock('../effects/tranceRules.js', () => ({
    hasTranceTrait: vi.fn(() => false),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// The dice lane — mocked so the pool total/rolls are controlled (the resolution
// itself is the real pure hpPoolResolution core; only the ROLL is faked).
vi.mock('../../dice/diceRoller.js', () => ({
    rollDice: vi.fn(),
}));

import {
    resolveSleepHpPoolSpell,
    applySleepTurnEnd,
    wakeSleepOnDamage,
    SLEEP_TE_EFFECT,
} from './sleepService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { rollDice } from '../../dice/diceRoller.js';

const campaignName = 'TestCampaign';
const CASTER = 'Wizard';

describe('sleepService.resolveSleepHpPoolSpell — 5e Sleep HP-pool face', () => {
    let store, logs, consoleError;

    const jclone = (v) => JSON.parse(JSON.stringify(v));

    function seedCreature(name, creature) {
        csRef.creatures.push(creature);
    }
    let csRef;

    beforeEach(() => {
        vi.resetAllMocks();
        store = {};
        logs = [];
        csRef = { creatures: [] };
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => { });

        getRuntimeValue.mockImplementation((owner, key) => {
            const bucket = store[owner];
            return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
        });
        setRuntimeValue.mockImplementation((owner, key, value) => {
            if (!store[owner]) store[owner] = {};
            store[owner][key] = jclone(value);
            return Promise.resolve();
        });
        deleteRuntimeKey.mockImplementation((owner, key) => {
            if (store[owner]) delete store[owner][key];
        });
        addEntry.mockImplementation((campaign, entry) => {
            if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on addEntry`);
            logs.push(jclone(entry));
            return Promise.resolve();
        });
        getCombatSummary.mockImplementation((campaign) => {
            if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCombatSummary`);
            return csRef;
        });
        // Non-immune by default (no bestiary row); the undead leg sets monsterType.
        getMonsterData.mockResolvedValue(null);
        // Default pool: 5d8 = 20.
        rollDice.mockReturnValue({ total: 20, rolls: [4, 3, 5, 4, 4] });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const teBucket = () => (store.campaign?.targetEffects) || [];
    const conditionsOf = (name) => store[name]?.activeConditions || [];
    const castRow = () => logs.find(l => l.type === 'ability_use');

    it('base cast: rolls 5d8, resolves ascending current-HP, stages the covered creatures Unconscious + logs the pool roll', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });
        seedCreature('Orc', { name: 'Orc', type: 'npc', currentHp: 10 });
        seedCreature('Ogre', { name: 'Ogre', type: 'npc', currentHp: 25 });

        const result = await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Ogre', 'Goblin', 'Orc'] }, // input order scrambled
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        // Pool 20: Goblin (5) → 15, Orc (10) → 5, Ogre (25) > 5 → stop.
        expect(rollDice).toHaveBeenCalledWith(5, 8); // base cast — 5d8
        // Both covered creatures staged Unconscious (ascending application order).
        expect(conditionsOf('Goblin')).toContain('unconscious');
        expect(conditionsOf('Orc')).toContain('unconscious');
        expect(conditionsOf('Ogre')).not.toContain('unconscious');
        // The te bucket carries the two sleep_staged rows (stage 'unconscious').
        const staged = teBucket().filter(te => te.effect === SLEEP_TE_EFFECT);
        expect(staged.map(te => te.target).sort()).toEqual(['Goblin', 'Orc']);
        // The cast row logs the pool + the resolution.
        expect(castRow().description).toContain('HP pool 20 (5d8: 4, 3, 5, 4, 4)');
        expect(castRow().description).toContain('2 creature(s) fall Unconscious (Goblin, Orc)');
        // The popup reports the resolution.
        expect(result.payload.description).toContain('HP pool 20');
        expect(result.payload.description).toContain('2 Unconscious (Goblin, Orc)');
    });

    it('upcast: +2d8 per slot level above 1st (slot 3 → 9d8)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1, upcastLevel: 3 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        expect(rollDice).toHaveBeenCalledWith(9, 8); // 5 + 2*(3-1) = 9d8
    });

    it('the staged te is the DIRECT-Unconscious 5e shape — stage "unconscious", NO dc/saveType, unconsciousMinutes 1, until "combat"', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        const te = teBucket().find(t => t.effect === SLEEP_TE_EFFECT && t.target === 'Goblin');
        expect(te).toMatchObject({
            effect: SLEEP_TE_EFFECT,
            source: CASTER,
            condition: 'unconscious',
            stage: 'unconscious',
            label: 'Sleep',
            logLabel: 'Sleep spell',
            unconsciousMinutes: 1,
            until: 'combat',
        });
        // NO save fields — 5e Sleep has no save (the 2024 staged face carries dc/saveType).
        expect(te.dc).toBeUndefined();
        expect(te.saveType).toBeUndefined();
        // The finite owner-law clock: 1 minute ⇒ 10 rounds, until derived (sweepClassForRounds(10) = 'combat').
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: CASTER,
            targetName: 'Goblin',
            rounds: 10,
            until: 'combat',
        }));
        // The condition-applied row carries the book's wake enders.
        const condRow = logs.find(l => l.type === 'condition' && l.action === 'applied' && l.characterName === 'Goblin');
        expect(condRow).toMatchObject({ condition: 'Unconscious', reason: 'Sleep spell', sourceName: CASTER });
        expect(condRow.note).toContain('takes damage');
        expect(condRow.note).toContain('shake or slap');
    });

    it('undead candidates are immune (the book: "Undead and creatures immune to being charmed") — not staged, named in the cast row', async () => {
        seedCreature('Zombie', { name: 'Zombie', type: 'npc', monsterType: 'undead', currentHp: 5 });
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Zombie', 'Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        expect(conditionsOf('Zombie')).not.toContain('unconscious');
        expect(conditionsOf('Goblin')).toContain('unconscious');
        expect(castRow().description).toContain('1 immune');
    });

    it('already-Unconscious candidates are IGNORED (the book: "ignoring unconscious creatures") — not staged, not counted immune', async () => {
        store['Sleeper'] = { activeConditions: ['unconscious'] };
        seedCreature('Sleeper', { name: 'Sleeper', type: 'npc', currentHp: 5 });
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Sleeper', 'Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        // The Sleeper was already asleep — it is NOT re-staged (no second te row) and NOT immune.
        const sleeperTes = teBucket().filter(te => te.target === 'Sleeper');
        expect(sleeperTes).toHaveLength(0);
        expect(conditionsOf('Goblin')).toContain('unconscious');
        expect(castRow().description).not.toContain('immune');
    });

    it('the caster is never a candidate (self-exclusion)', async () => {
        seedCreature(CASTER, { name: CASTER, type: 'player', currentHp: 5 });
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: [CASTER, 'Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        expect(teBucket().filter(te => te.target === CASTER)).toHaveLength(0);
        expect(conditionsOf('Goblin')).toContain('unconscious');
    });

    it('a missing slot level is a LOUD refusal — console.error + throw, never a fabricated pool (no-fallbacks law)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await expect(resolveSleepHpPoolSpell({
            spell: { name: 'Sleep' }, // no level
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        })).rejects.toThrow('slot level is required for Sleep (5e HP-pool)');

        expect(consoleError).toHaveBeenCalledWith('[sleepService] resolveSleepHpPoolSpell: slot level is missing (metaCtx.slotLevel, spell.upcastLevel and spell.level)');
        expect(rollDice).not.toHaveBeenCalled();
    });

    it('no creatures in combat → the no-effect popup, the pool is never rolled', async () => {
        csRef.creatures = [];

        const result = await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        expect(result.payload.description).toBe('No creatures in combat. Sleep has no effect.');
        expect(rollDice).not.toHaveBeenCalled();
    });

    it('an empty selection resolves to zero affected (the pool is rolled, nobody is covered)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        const result = await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: [] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });

        expect(rollDice).toHaveBeenCalledWith(5, 8); // the pool IS rolled — nobody merely uncovered
        expect(teBucket()).toHaveLength(0);
        expect(result.payload.description).toContain('0 Unconscious');
    });

    // ── Cross-face falsifiability pins (the 5e te integrates with the LANDED machinery) ──

    it('applySleepTurnEnd is INERT to the 5e te — stage "unconscious" never rides the 2024 stage-"incapacitated" repeat ladder (5e Sleep has no repeat save)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });
        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });
        expect(teBucket().filter(te => te.effect === SLEEP_TE_EFFECT)).toHaveLength(1);

        // The turn-END repeat-save consumer scans stage-'incapacitated' te only —
        // the 5e direct-Unconscious te is invisible to it (handled:false, no escalation).
        const result = await applySleepTurnEnd(campaignName, 'Goblin');
        expect(result).toEqual({ handled: false });
    });

    it('wakeSleepOnDamage strips the 5e te (the book\'s "the sleeper takes damage" ender — the wake machinery keys on sleep_staged at ANY stage)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });
        await resolveSleepHpPoolSpell({
            spell: { name: 'Sleep', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
            characters: [],
        });
        expect(conditionsOf('Goblin')).toContain('unconscious');

        // Damage wakes the 5e sleeper: the te is stripped + the condition removed.
        expect(wakeSleepOnDamage(campaignName, 'Goblin', 5)).toBe(true);
        expect(teBucket().filter(te => te.effect === SLEEP_TE_EFFECT && te.target === 'Goblin')).toHaveLength(0);
        expect(conditionsOf('Goblin')).not.toContain('unconscious');
    });
});
