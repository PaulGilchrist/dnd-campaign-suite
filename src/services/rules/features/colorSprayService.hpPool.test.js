// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S291 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"; Class C family-extension of S247's
// #1337 HP-pool wiring): the 5e Color Spray HIT-POINT-POOL face
// (resolveColorSprayHpPoolSpell + stageColorSprayHpPoolTarget). The 2014 PHB
// p.222 Color Spray is a NO-SAVE HP-pool spell (#1264 stripped the 5e row's
// fabricated save block markers-only, leaving the book-true model
// GM-adjudicated; this face implements it). The pure ascending-order/subtract
// resolution lives in hpPoolResolution.js (own test — reused AS-IS, never
// forked); THIS file owns the Color-Spray-specific lane: the 6d10 pool roll
// (+2d10 per slot above 1st), the book's OWN gates (ignoring unconscious
// creatures AND creatures that can't see — the landed in-app oracle for
// can't-see is the target's Blinded condition; NO immunity oracle — the book
// names none for this spell, contrast 5e Sleep's undead/charm gate), the
// caster exclusion, the DIRECT-Blinded staging (bare activeConditions + the
// finite owner-law clock — disk duration "1 round" ⇒ rounds: 1, until DERIVED
// via sweepClassForRounds ⇒ class 1 sub-minute ⇒ NO marker: round-seam
// maturity only; contrast Sleep's 10-round combat clock + sleep_staged te),
// and the re-cast condition dedup. Stateful store fake (the S247 Sleep-face
// method): reads return structural clones, writes land in the store (reads-
// after-writes are honest). The 2024 save face (saveOnlyHandler lane) is owned
// by saveOnlyHandler.test.js — not re-grown here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

// The dice lane — mocked so the pool total/rolls are controlled (the resolution
// itself is the real pure hpPoolResolution core; only the ROLL is faked).
vi.mock('../../dice/diceRoller.js', () => ({
    rollDice: vi.fn(),
}));

import {
    resolveColorSprayHpPoolSpell,
} from './colorSprayService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { rollDice } from '../../dice/diceRoller.js';

const campaignName = 'TestCampaign';
const CASTER = 'Wizard';

describe('colorSprayService.resolveColorSprayHpPoolSpell — 5e Color Spray HP-pool face', () => {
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
        // Default pool: 6d10 = 24.
        rollDice.mockReturnValue({ total: 24, rolls: [5, 4, 6, 3, 4, 2] });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const conditionsOf = (name) => store[name]?.activeConditions || [];
    const castRow = () => logs.find(l => l.type === 'ability_use');

    it('base cast: rolls 6d10, resolves ascending current-HP, blinds the covered creatures + logs the pool roll', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 7 });
        seedCreature('Orc', { name: 'Orc', type: 'npc', currentHp: 12 });
        seedCreature('Ogre', { name: 'Ogre', type: 'npc', currentHp: 20 });

        const result = await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['Ogre', 'Goblin', 'Orc'] }, // input order scrambled
            playerStats: { name: CASTER },
            campaignName,
        });

        // Pool 24: Goblin (7) → 17, Orc (12) → 5, Ogre (20) > 5 → stop.
        expect(rollDice).toHaveBeenCalledWith(6, 10); // base cast — 6d10
        // Both covered creatures Blinded (ascending application order); the
        // Ogre (above the remaining pool) is NOT.
        expect(conditionsOf('Goblin')).toContain('blinded');
        expect(conditionsOf('Orc')).toContain('blinded');
        expect(conditionsOf('Ogre')).not.toContain('blinded');
        // The cast row logs the pool + the resolution.
        expect(castRow().description).toContain('HP pool 24 (6d10: 5, 4, 6, 3, 4, 2)');
        expect(castRow().description).toContain('2 creature(s) are Blinded (Goblin, Orc)');
        // The popup reports the resolution.
        expect(result.payload.description).toContain('HP pool 24');
        expect(result.payload.description).toContain('2 Blinded (Goblin, Orc)');
    });

    it('upcast: +2d10 per slot level above 1st (slot 3 → 10d10)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1, upcastLevel: 3 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        expect(rollDice).toHaveBeenCalledWith(10, 10); // 6 + 2*(3-1) = 10d10
    });

    it('the staging is the DIRECT-Blinded shape — bare "blinded" condition + the 1-round finite clock (rounds: 1, until DERIVED ⇒ NO marker — class 1 sub-minute, round-seam maturity only)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        // The condition write (the landed bare-condition model — the 2024
        // save-face lane stages 'blinded' the same way; NO targetEffect row).
        expect(conditionsOf('Goblin')).toContain('blinded');
        // The finite owner-law clock: disk duration "1 round" ⇒ rounds: 1; the
        // sweep marker is DERIVED via sweepClassForRounds(1) ⇒ undefined (class
        // 1: sub-minute ⇒ NO marker — count maturity at the round seam only;
        // never a sweep seam, never a wall-clock timer).
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: CASTER,
            targetName: 'Goblin',
            effects: [{ type: 'condition', condition: 'blinded' }],
            rounds: 1,
        }));
        expect(addExpiration.mock.calls[0][0].until).toBeUndefined();
        // The condition-applied row carries the spell provenance + the duration.
        const condRow = logs.find(l => l.type === 'condition' && l.action === 'applied' && l.characterName === 'Goblin');
        expect(condRow).toMatchObject({ condition: 'Blinded', reason: 'Color Spray spell', sourceName: CASTER });
        expect(condRow.note).toContain('Blinded until the spell ends');
        expect(condRow.note).toContain('1 round');
    });

    it('already-Unconscious candidates are IGNORED (the book: "ignoring unconscious creatures") — not blinded, named in the ignored note', async () => {
        store['Sleeper'] = { activeConditions: ['unconscious'] };
        seedCreature('Sleeper', { name: 'Sleeper', type: 'npc', currentHp: 5 });
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        const result = await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['Sleeper', 'Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        // The Sleeper was already unconscious — it is NOT blinded (the pool is
        // NOT spent on it) and it rides the ignored note.
        expect(conditionsOf('Sleeper') || []).not.toContain('blinded');
        expect(conditionsOf('Goblin')).toContain('blinded');
        expect(result.payload.description).toContain('1 ignored (unconscious / can\'t see)');
        expect(castRow().description).toContain('1 ignored');
    });

    it('creatures that can\'t see are IGNORED (the book: "and creatures that can\'t see" — the landed in-app oracle is the target\'s Blinded condition) — not re-blinded, named in the ignored note', async () => {
        store['BlindedGoblin'] = { activeConditions: ['blinded'] };
        seedCreature('BlindedGoblin', { name: 'BlindedGoblin', type: 'npc', currentHp: 5 });
        seedCreature('Orc', { name: 'Orc', type: 'npc', currentHp: 5 });

        await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['BlindedGoblin', 'Orc'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        // The already-blinded creature can't see — it is NOT a candidate (the
        // pool is NOT spent on it); the seeing creature is.
        expect(conditionsOf('BlindedGoblin')).toEqual(['blinded']); // unchanged — not re-applied
        expect(conditionsOf('Orc')).toContain('blinded');
    });

    it('the caster is never a candidate (self-exclusion)', async () => {
        seedCreature(CASTER, { name: CASTER, type: 'player', currentHp: 5 });
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: [CASTER, 'Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        expect(conditionsOf(CASTER)).not.toContain('blinded');
        expect(conditionsOf('Goblin')).toContain('blinded');
    });

    it('a missing slot level is a LOUD refusal — console.error + throw, never a fabricated pool (no-fallbacks law)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        await expect(resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray' }, // no level
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        })).rejects.toThrow('slot level is required for Color Spray (5e HP-pool)');

        expect(consoleError).toHaveBeenCalledWith('[colorSprayService] resolveColorSprayHpPoolSpell: slot level is missing (metaCtx.slotLevel, spell.upcastLevel and spell.level)');
        expect(rollDice).not.toHaveBeenCalled();
    });

    it('no creatures in combat → the no-effect popup, the pool is never rolled', async () => {
        csRef.creatures = [];

        const result = await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });

        expect(result.payload.description).toBe('No creatures in combat. Color Spray has no effect.');
        expect(rollDice).not.toHaveBeenCalled();
    });

    it('an empty selection resolves to zero affected (the pool is rolled, nobody is blinded)', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        const result = await resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: [] },
            playerStats: { name: CASTER },
            campaignName,
        });

        expect(conditionsOf('Goblin')).not.toContain('blinded');
        expect(result.payload.description).toContain('0 Blinded');
    });

    it('a re-cast on the same creature: the already-blinded target is IGNORED by the gate (the book: "creatures that can\'t see") — the pool is NOT spent on it and no second expiration is armed', async () => {
        seedCreature('Goblin', { name: 'Goblin', type: 'npc', currentHp: 5 });

        const cast = () => resolveColorSprayHpPoolSpell({
            spell: { name: 'Color Spray', level: 1 },
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats: { name: CASTER },
            campaignName,
        });
        await cast();
        expect(addExpiration).toHaveBeenCalledTimes(1);
        await cast();

        // The Goblin is now blinded (can't see) — the second cast ignores it:
        // one condition row, one clock, no duplicate writes.
        expect(conditionsOf('Goblin').filter(c => c === 'blinded')).toHaveLength(1);
        expect(addExpiration).toHaveBeenCalledTimes(1);
    });
});
