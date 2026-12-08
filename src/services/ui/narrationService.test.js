// Combat narration service (Phase 1) — the pure logic: log-entry → descriptor
// mapping, combatSummary seam diffs, template sentences (Log-view phrasing
// parity + the TYPE-SPLIT 0-HP vocabulary), the AI-line sanitizer (mirror of
// the server copy), and the serialized queue (order, depth cap, cancel).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    NARRATION_MODES,
    narrateEventFromLogEntry,
    narrateSeamsFromCombatSummary,
    buildTemplateSentence,
    sanitizeAiLine,
    createNarrationQueue,
    isBoardClearLogEntry,
} from './narrationService.js';

describe('narrationService — modes', () => {
    it('the canonical mode enum is exactly off/os/ai (no-legacy: one shape)', () => {
        expect(NARRATION_MODES).toEqual(['off', 'os', 'ai']);
    });
});

describe('narrateEventFromLogEntry — hp_change', () => {
    it('damage carries amount/source/threshold/hp legs', () => {
        expect(narrateEventFromLogEntry({
            type: 'hp_change', targetName: 'Thorin', delta: -8, currentHp: 12, maxHp: 20,
            sourceName: 'Goblin', threshold: 'bloodied', isPlayer: true,
        })).toEqual({
            type: 'damage', targetName: 'Thorin', amount: 8, sourceName: 'Goblin',
            threshold: 'bloodied', currentHp: 12, maxHp: 20, isPlayer: true,
        });
    });

    it('a player at 0 HP is flagged for the falls-unconscious vocabulary', () => {
        const d = narrateEventFromLogEntry({ type: 'hp_change', targetName: 'Thorin', delta: -12, currentHp: 0, maxHp: 12, threshold: 'dead', isPlayer: true });
        expect(d.threshold).toBe('dead');
        expect(d.isPlayer).toBe(true);
    });

    it('healing (delta > 0) maps to a healing descriptor', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'Goblin', delta: 7, isHealing: true }))
            .toEqual({ type: 'healing', targetName: 'Goblin', amount: 7 });
    });

    it('temporary HP gain is flagged temporary', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'Thorin', delta: 5, isTempHp: true }))
            .toEqual({ type: 'healing', targetName: 'Thorin', amount: 5, temporary: true });
    });

    it('partially absorbed hits disclose both legs (delta = real HP movement, logService law)', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'HexWarlock', delta: -3, tempHpAbsorbed: 5, tempHpBefore: 20, tempHpAfter: 15 }))
            .toMatchObject({ type: 'damage', amount: 3, tempHpAbsorbed: 5 });
    });

    it('a FULLY absorbed hit (delta 0 + absorption) is still a narratable blow', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'HexWarlock', delta: 0, tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17 }))
            .toMatchObject({ type: 'damage', amount: 8, tempHpAbsorbed: 8, fullyAbsorbed: true });
    });

    it('a true no-HP-change row narrates NOTHING', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'Thorin', delta: 0 })).toBeNull();
    });

    it('missing targetName or delta ⇒ null', () => {
        expect(narrateEventFromLogEntry({ type: 'hp_change', delta: -4 })).toBeNull();
        expect(narrateEventFromLogEntry({ type: 'hp_change', targetName: 'Thorin' })).toBeNull();
    });
});

describe('narrateEventFromLogEntry — spell / death_save / encounter / others', () => {
    it('spell maps caster+spell (+target when the SP-127 stamp exists)', () => {
        expect(narrateEventFromLogEntry({ type: 'spell', characterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' }))
            .toEqual({ type: 'spell', casterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' });
        expect(narrateEventFromLogEntry({ type: 'spell', characterName: 'Gandalf', spellName: 'Shield' }))
            .toEqual({ type: 'spell', casterName: 'Gandalf', spellName: 'Shield' });
    });

    it('a spell row without caster or spell name narrates NOTHING (never invents an actor)', () => {
        expect(narrateEventFromLogEntry({ type: 'spell', spellName: 'Fire Bolt' })).toBeNull();
        expect(narrateEventFromLogEntry({ type: 'spell', characterName: 'Gandalf' })).toBeNull();
    });

    it('death_save maps the outcome legs', () => {
        expect(narrateEventFromLogEntry({ type: 'death_save', characterName: 'Thorin', success: false, roll: 6 }))
            .toEqual({ type: 'deathSave', creatureName: 'Thorin', success: false, roll: 6 });
        expect(narrateEventFromLogEntry({ type: 'death_save', characterName: 'Thorin', result: 'stable', totalSuccesses: 3 }))
            .toEqual({ type: 'deathSave', creatureName: 'Thorin', result: 'stable' });
    });

    it('a death_save row with no outcome signal narrates NOTHING', () => {
        expect(narrateEventFromLogEntry({ type: 'death_save', characterName: 'Thorin' })).toBeNull();
    });

    it('only encounter started/completed are seams (joined/loot_awarded are plumbing)', () => {
        expect(narrateEventFromLogEntry({ type: 'encounter', action: 'started', encounterName: 'Orc Ambush' }))
            .toEqual({ type: 'encounter', action: 'started', encounterName: 'Orc Ambush' });
        expect(narrateEventFromLogEntry({ type: 'encounter', action: 'completed' }))
            .toEqual({ type: 'encounter', action: 'completed' });
        expect(narrateEventFromLogEntry({ type: 'encounter', action: 'joined' })).toBeNull();
        expect(narrateEventFromLogEntry({ type: 'encounter', action: 'loot_awarded' })).toBeNull();
    });

    it('every other log type is silence (rolls, conditions, notes, ai rows…)', () => {
        for (const entry of [
            { type: 'roll', rollType: 'attack', characterName: 'Thorin', total: 17 },
            { type: 'condition', action: 'applied', characterName: 'Thorin', condition: 'Poisoned' },
            { type: 'note', message: 'table chatter' },
            { type: 'ai_ruling' },
            null,
            undefined,
            'not-an-object',
        ]) {
            expect(narrateEventFromLogEntry(entry)).toBeNull();
        }
    });
});

describe('isBoardClearLogEntry — the board-wipe retire predicate', () => {
    // The three real producers, verbatim shapes (createCreatureHandlers.js:201,
    // oncePerTurn.js:250, zoneDurationClock.js:167) — ALL retire honestly.
    it('matches all three board-wipe audit rows (eviction / latch sweep / clock sweep)', () => {
        expect(isBoardClearLogEntry({
            type: 'automation',
            automationType: 'new_combat_board_clear',
            characterName: 'Campaign',
            description: 'Combat board cleared: 1 monster evicted.',
        })).toBe(true);
        expect(isBoardClearLogEntry({
            type: 'automation',
            automationType: 'new_combat_latch_reset',
            characterName: 'Campaign',
            description: 'Combat board cleared: 3 once-per-turn latches from the previous combat evicted.',
        })).toBe(true);
        expect(isBoardClearLogEntry({
            type: 'automation',
            automationType: 'enforcement_clock_expired',
            characterName: 'Campaign',
            description: 'Combat board cleared: 2 combat-scoped effects ended (enforcement: zones).',
        })).toBe(true);
    });

    it('a non-clear automation row NEVER matches (silent pass-through, no retire)', () => {
        expect(isBoardClearLogEntry({
            type: 'automation',
            automationType: 'attack_of_opportunity',
            characterName: 'Goblin',
            description: 'Goblin takes an opportunity attack.',
        })).toBe(false);
        // Copy containing the phrase NOT at the start is not a board-clear row.
        expect(isBoardClearLogEntry({
            type: 'automation',
            description: 'Zones note: Combat board cleared: yesterday.',
        })).toBe(false);
    });

    it('other log types with a board-clear-shaped description NEVER match', () => {
        expect(isBoardClearLogEntry({
            type: 'note',
            message: 'Combat board cleared: 1 monster evicted.',
        })).toBe(false);
        expect(isBoardClearLogEntry({
            type: 'automation',
            description: 42,
        })).toBe(false);
        expect(isBoardClearLogEntry(null)).toBe(false);
        expect(isBoardClearLogEntry(undefined)).toBe(false);
        expect(isBoardClearLogEntry('Combat board cleared: 1 monster evicted.')).toBe(false);
    });
});

describe('narrateSeamsFromCombatSummary', () => {
    const creature = (name) => ({ name, currentHp: 10, maxHp: 10 });

    it('a round advance is a round seam', () => {
        expect(narrateSeamsFromCombatSummary(
            { round: 2, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] },
            { round: 3, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] },
        )).toEqual([{ type: 'round', round: 3 }]);
    });

    it('a round RESET (new initiative roll → 1) announces too', () => {
        expect(narrateSeamsFromCombatSummary(
            { round: 7, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] },
            { round: 1, activeCreatureName: 'Orc', creatures: [creature('Orc')] },
        )).toEqual([
            { type: 'round', round: 1 },
            { type: 'turn', creatureName: 'Orc' },
        ]);
    });

    it('an active-creature change is a turn seam (round first, then turn — board order)', () => {
        expect(narrateSeamsFromCombatSummary(
            { round: 2, activeCreatureName: 'Goblin', creatures: [creature('Goblin'), creature('Orc')] },
            { round: 2, activeCreatureName: 'Orc', creatures: [creature('Goblin'), creature('Orc')] },
        )).toEqual([{ type: 'turn', creatureName: 'Orc' }]);
    });

    it('the turn seam NEVER carries a round leg (owner listen 2026-12-07 — the round seam owns round announcements)', () => {
        const seams = narrateSeamsFromCombatSummary(
            { round: 2, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] },
            { round: 3, activeCreatureName: 'Orc', creatures: [creature('Goblin'), creature('Orc')] },
        );
        expect(seams).toEqual([
            { type: 'round', round: 3 },
            { type: 'turn', creatureName: 'Orc' },
        ]);
        expect(seams.find(s => s.type === 'turn')).not.toHaveProperty('round');
    });

    it('a null/empty active name never narrates a turn', () => {
        expect(narrateSeamsFromCombatSummary(
            { round: 2, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] },
            { round: 2, activeCreatureName: null, creatures: [creature('Goblin')] },
        )).toEqual([]);
    });

    it('no change ⇒ no seams', () => {
        const doc = { round: 2, activeCreatureName: 'Goblin', creatures: [creature('Goblin')] };
        expect(narrateSeamsFromCombatSummary(doc, doc)).toEqual([]);
    });

    it('a missing/invalid next doc is silence', () => {
        expect(narrateSeamsFromCombatSummary({ round: 1 }, null)).toEqual([]);
        expect(narrateSeamsFromCombatSummary({ round: 1 }, undefined)).toEqual([]);
    });
});

describe('buildTemplateSentence — Log-view phrasing parity', () => {
    it('round / turn / encounter seams', () => {
        expect(buildTemplateSentence({ type: 'round', round: 3 })).toBe('Round 3.');
        expect(buildTemplateSentence({ type: 'turn', creatureName: 'Goblin' })).toBe("Goblin's turn.");
        expect(buildTemplateSentence({ type: 'encounter', action: 'started' })).toBe('The encounter begins.');
        expect(buildTemplateSentence({ type: 'encounter', action: 'completed' })).toBe('The encounter is over.');
    });

    it('damage lines carry source + bloodied like describeHpChange', () => {
        expect(buildTemplateSentence({ type: 'damage', targetName: 'Thorin', amount: 8, sourceName: 'Goblin' }))
            .toBe('Thorin takes 8 damage from Goblin.');
        expect(buildTemplateSentence({ type: 'damage', targetName: 'Thorin', amount: 8, threshold: 'bloodied' }))
            .toBe('Thorin takes 8 damage. Bloodied.');
    });

    it('the 0-HP callout is TYPE-SPLIT (ZA 2026-11-23 vocabulary law)', () => {
        expect(buildTemplateSentence({ type: 'damage', targetName: 'Goblin', amount: 12, threshold: 'dead', isPlayer: false }))
            .toBe('Goblin is Defeated!');
        expect(buildTemplateSentence({ type: 'damage', targetName: 'Thorin', amount: 12, threshold: 'dead', isPlayer: true }))
            .toBe('Thorin falls unconscious!');
        expect(buildTemplateSentence({ type: 'damage', targetName: 'Thorin', amount: 12, currentHp: 0, isPlayer: true }))
            .toBe('Thorin falls unconscious!');
    });

    it('temp-HP legs speak the honest split', () => {
        expect(buildTemplateSentence({ type: 'damage', targetName: 'HexWarlock', amount: 3, tempHpAbsorbed: 5 }))
            .toBe('HexWarlock takes 3 damage — 5 absorbed by temp HP.');
        expect(buildTemplateSentence({ type: 'damage', targetName: 'HexWarlock', amount: 8, tempHpAbsorbed: 8, fullyAbsorbed: true }))
            .toBe('HexWarlock takes 8 damage — all absorbed by temp HP.');
    });

    it('healing / temporary HP / spell / death-save lines', () => {
        expect(buildTemplateSentence({ type: 'healing', targetName: 'Thorin', amount: 7 })).toBe('Thorin recovers 7 hit points.');
        expect(buildTemplateSentence({ type: 'healing', targetName: 'Thorin', amount: 5, temporary: true })).toBe('Thorin gains 5 temporary HP.');
        expect(buildTemplateSentence({ type: 'spell', casterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' }))
            .toBe('Gandalf casts Fire Bolt on Goblin.');
        expect(buildTemplateSentence({ type: 'spell', casterName: 'Gandalf', spellName: 'Shield' })).toBe('Gandalf casts Shield.');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', success: true })).toBe('Thorin passes the death saving throw.');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', success: false })).toBe('Thorin fails the death saving throw.');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', result: 'stable' })).toBe('Thorin is Stabilized.');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', result: 'dead' })).toBe('Thorin has Perished!');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', isNatural20: true })).toBe('Thorin rolls a natural 20 — Stabilized!');
        expect(buildTemplateSentence({ type: 'deathSave', creatureName: 'Thorin', isNatural1: true })).toBe('Thorin rolls a natural 1 — double failure!');
    });

    it('an unknown event type is silence', () => {
        expect(buildTemplateSentence({ type: 'telepathy' })).toBeNull();
        expect(buildTemplateSentence(null)).toBeNull();
    });
});

describe('sanitizeAiLine — client half of the two-sided sanitizer law', () => {
    it('keeps a clean sentence verbatim', () => {
        expect(sanitizeAiLine('The goblin shrieks as your shield drinks the blow.')).toBe('The goblin shrieks as your shield drinks the blow.');
    });

    it('strips markdown, fences, wrapping quotes, narrator preambles, emoji, and ragged whitespace', () => {
        expect(sanitizeAiLine('```\n**Narrator:** "The goblin 🐲 falls!"\n```')).toBe('The goblin falls!');
        expect(sanitizeAiLine('  Round   3\n begins. ')).toBe('Round 3 begins.');
    });

    it('empty / non-string / fence-only ⇒ null (the template speaks)', () => {
        expect(sanitizeAiLine('')).toBeNull();
        expect(sanitizeAiLine('   ')).toBeNull();
        expect(sanitizeAiLine('```')).toBeNull();
        expect(sanitizeAiLine(null)).toBeNull();
        expect(sanitizeAiLine(42)).toBeNull();
    });

    it('a ramble past the 220-char cap fails closed (never a truncated line)', () => {
        expect(sanitizeAiLine('word '.repeat(60))).toBeNull();
        expect(sanitizeAiLine('a'.repeat(220))).toBe('a'.repeat(220));
        expect(sanitizeAiLine('a'.repeat(221))).toBeNull();
    });
});

describe('createNarrationQueue — serialized, capped, cancellable', () => {
    let errorSpy;
    beforeEach(() => {
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        errorSpy.mockRestore();
    });

    it('resolves and speaks ONE slot at a time, in board order', async () => {
        const resolvers = [];
        const spoken = [];
        const queue = createNarrationQueue({
            resolveLine: (event) => new Promise((resolve) => resolvers.push(() => resolve(`line-${event.id}`))),
            speakLine: async (text) => { spoken.push(text); },
        });
        queue.push({ id: 1 });
        queue.push({ id: 2 });
        queue.push({ id: 3 });
        // Serialized: only the first slot is in flight; the rest wait.
        expect(resolvers).toHaveLength(1);
        resolvers[0]();
        await vi.waitFor(() => expect(resolvers).toHaveLength(2));
        resolvers[1]();
        await vi.waitFor(() => expect(resolvers).toHaveLength(3));
        resolvers[2]();
        await vi.waitFor(() => expect(spoken).toEqual(['line-1', 'line-2', 'line-3']));
    });

    it('drops the OLDEST pending slot past the depth cap (freshness beats completeness)', async () => {
        const resolvedOrder = [];
        const queue = createNarrationQueue({
            resolveLine: async (event) => { resolvedOrder.push(event.id); return `line-${event.id}`; },
            speakLine: async () => {},
            depthCap: 2,
        });
        // Synchronous pushes: slot 1 goes in-flight at the first await; the
        // next pushes pile up in `pending` — the cap applies THERE, oldest
        // first, so slot 2 is the one dropped (the in-flight slot never is).
        queue.push({ id: 1 });
        queue.push({ id: 2 });
        queue.push({ id: 3 });
        queue.push({ id: 4 });
        await vi.waitFor(() => expect(resolvedOrder).toEqual([1, 3, 4]));
    });

    it('cancelAll drops pending slots AND voids an in-flight resolve', async () => {
        let resolveFirst;
        const spoken = [];
        const queue = createNarrationQueue({
            resolveLine: (event) => event.id === 1
                ? new Promise((resolve) => { resolveFirst = () => resolve('late-line'); })
                : Promise.resolve(`line-${event.id}`),
            speakLine: async (text) => { spoken.push(text); },
        });
        queue.push({ id: 1 });
        queue.push({ id: 2 });
        queue.cancelAll();
        resolveFirst(); // the in-flight call answers AFTER the cancel
        await new Promise((r) => setTimeout(r, 0));
        expect(spoken).toEqual([]); // nothing spoken — pending dropped, in-flight voided
    });

    it('a throwing resolveLine skips its line (logged) and the queue moves on', async () => {
        const spoken = [];
        const queue = createNarrationQueue({
            resolveLine: async (event) => {
                if (event.id === 1) throw new Error('boom');
                return `line-${event.id}`;
            },
            speakLine: async (text) => { spoken.push(text); },
        });
        queue.push({ id: 1 });
        queue.push({ id: 2 });
        await vi.waitFor(() => expect(spoken).toEqual(['line-2']));
        expect(errorSpy).toHaveBeenCalled();
    });

    it('a throwing speakLine moves on (logged) — one bad line never stalls the queue', async () => {
        const spoken = [];
        const queue = createNarrationQueue({
            resolveLine: async (event) => `line-${event.id}`,
            speakLine: async (text) => {
                if (text === 'line-1') throw new Error('voice broken');
                spoken.push(text);
            },
        });
        queue.push({ id: 1 });
        queue.push({ id: 2 });
        await vi.waitFor(() => expect(spoken).toEqual(['line-2']));
        expect(errorSpy).toHaveBeenCalled();
    });

    it('falsy events are ignored', () => {
        const queue = createNarrationQueue({ resolveLine: async () => 'x', speakLine: async () => {} });
        queue.push(null);
        queue.push(undefined);
        expect(queue.pendingCount).toBe(0);
    });
});
