// L5 Phase 3 — prompt builder + answer parsing tests.
import { describe, it, expect, vi } from 'vitest';
import { buildRefereeMessages, buildDirectorMessages, buildWorldMessages, buildRecapMessages, parseRecapAnswer, compactContext, compactActorStats, parseRulingAnswer, sanitizeNarrationLine, buildNarratorMessages, parseNarratorAnswer } from './promptBuilder.js';

// Drift pin: REFEREE_SYSTEM must enumerate the REAL registry keys. The
// registry imports client runtime hooks — stub that boundary so the server
// test can read the definitions the prompt is required to mirror.
vi.mock('../../../src/hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
import { TARGET_EFFECT_DEFINITIONS } from '../../../src/services/combat/conditions/targetEffectDefinitions.js';

describe('compactContext', () => {
    it('compacts combat state to scalars with caps', () => {
        const ctx = compactContext({
            combatSummary: {
                round: 3,
                activeCreatureName: 'Dragon',
                creatures: Array.from({ length: 40 }, (_, i) => ({
                    name: `C${i}`, type: 'npc', ac: 12, currentHp: 5, maxHp: 10,
                    conditions: ['prone'], targetName: null,
                })),
            },
            turnState: { Dragon: { actionsUsed: 1, bonusActionsUsed: 0, reactionsUsed: 1, movementUsedFeet: 20 } },
            enforcement: { mode: 'on', turnLock: true, zones: false },
        });
        expect(ctx.round).toBe(3);
        expect(ctx.activeCreature).toBe('Dragon');
        expect(ctx.creatures.length).toBe(30);            // capped
        expect(ctx.enforcementFlags).toEqual(['turnLock']); // only TRUE flags
        expect(ctx.creatures[0].economy).toBeNull();
    });

    it('survives empty/missing state', () => {
        expect(compactContext()).toMatchObject({ round: null, activeCreature: null, creatures: [] });
    });
});

describe('buildRefereeMessages', () => {
    it('carries system contract + action + compact state, never full secrets', () => {
        const msgs = buildRefereeMessages({
            action: 'I cast fire bolt at the goblin',
            characterName: 'HexWarlock',
            state: { combatSummary: { round: 1, creatures: [{ name: 'Goblin', currentHp: 7 }] } },
        });
        expect(msgs[0].role).toBe('system');
        expect(msgs[0].content).toContain('NEVER state dice results');
        expect(msgs[1].content).toContain('fire bolt');
        expect(msgs[1].content).toContain('HexWarlock');
        expect(msgs[1].content).toContain('"round":1');
    });

    it('hp_change schema line carries the required expression (matches the enforced check)', () => {
        const s = buildRefereeMessages({ action: 'x', characterName: null, state: {} })[0].content;
        expect(s).toContain('{"type":"hp_change","targetName":"...","expression":"2d6+3","amount":-7');
        expect(s).toMatch(/for type "hp_change", "expression" is REQUIRED/i);
        expect(s).toMatch(/never a bare number/i);
    });
});

// Backlog 2026-10-31 — referee dice rulings were stat-blind: the ask prompt
// must bake the actor's REAL modifiers in so checks aren't bare rolls.
describe('buildRefereeMessages — ACTOR STATS projection', () => {
    const STATS = {
        name: 'DivinationWizard',
        abilityMods: { str: -1, dex: -1, con: 0, int: 5, wis: 0, cha: -1 },
        proficiencyBonus: 6,
        skillProficiencies: ['Arcana', 'History'],
        expertSkills: ['Arcana'],
    };

    it('carries the modifiers and the check-composition instruction', () => {
        const u = buildRefereeMessages({ action: 'I study the rune', characterName: 'DivinationWizard', state: {}, actorStats: STATS })[1].content;
        expect(u).toContain('ACTOR STATS');
        expect(u).toContain('"int":5');
        expect(u).toContain('"proficiencyBonus":6');
        expect(u).toContain('Arcana');
        expect(u).toMatch(/never claim a modifier is unavailable/i);
        expect(u).toMatch(/1d20\+mod/);
    });

    it('stats-less asks keep the pre-projection prompt byte-identical', () => {
        const withNull = buildRefereeMessages({ action: 'x', characterName: 'Rakan', state: {}, actorStats: null })[1].content;
        const legacy = buildRefereeMessages({ action: 'x', characterName: 'Rakan', state: {} })[1].content;
        expect(withNull).toBe(legacy);
        expect(withNull).not.toContain('ACTOR STATS');
    });

    it('compactActorStats sanitizes untrusted payloads — clamps, drops junk, null when unusable', () => {
        expect(compactActorStats({ abilityMods: { int: 999, dex: -50 }, proficiencyBonus: 42 }))
            .toMatchObject({ abilityMods: { int: 15, dex: -5 }, proficiencyBonus: 8 });
        expect(compactActorStats({ name: 'n'.repeat(500), abilityMods: { int: '5', bogus: 1 } }).abilityMods).toEqual({ int: 5 });
        expect(compactActorStats(null)).toBeNull();
        expect(compactActorStats('stats')).toBeNull();
        expect(compactActorStats({ name: 'no mods here' })).toBeNull();
        const u = buildRefereeMessages({ action: 'x', characterName: null, state: {}, actorStats: { junk: true } })[1].content;
        expect(u).not.toContain('ACTOR STATS');
    });
});

// Roadmap Step 9 — the "STORY SO FAR" memory block. Every AI role receives
// the storyMemory slice; campaigns with an empty log keep prompts byte-
// identical (the section is absent, not blank).
describe('STORY SO FAR memory block — all three roles', () => {
    const STORY = '- narrative: The party fled the smugglers\' cave.\n- recap of “Session 1”: Mira struck a bargain.';
    const MONSTER = { speedFeet: 30, actions: [{ name: 'Scimitar', attack_bonus: 4, description: 'Melee.' }] };
    const ALLOW = { npcNames: [], settlementNames: [], factionNames: [], questNames: [] };

    const refereeUser = (story) => buildRefereeMessages({ action: 'I follow the blood trail', characterName: 'Rakan', state: {}, story })[1].content;
    const directorUser = (story) => buildDirectorMessages({ creatureName: 'Goblin', monster: MONSTER, targets: [], self: {}, economy: {}, allowedIntents: null, round: 1, story })[1].content;
    const worldUser = (story) => buildWorldMessages({ kind: 'rumor', focus: 'the docks', world: {}, allow: ALLOW, story })[1].content;

    it('referee prompt carries the story + the never-contradict law', () => {
        const u = refereeUser(STORY);
        expect(u).toContain('STORY SO FAR');
        expect(u).toContain('fled the smugglers');
        expect(u).toMatch(/never contradict it/i);
    });

    it('director prompt carries the story FIRST (continuity before tactics)', () => {
        const u = directorUser(STORY);
        expect(u.indexOf('STORY SO FAR')).toBe(0);
        expect(u).toContain('Mira struck a bargain');
    });

    it('world-keeper prompt carries the story between focus and ledger', () => {
        const u = worldUser(STORY);
        expect(u).toContain('STORY SO FAR');
        expect(u).toContain('fled the smugglers');
        expect(u.indexOf('STORY SO FAR')).toBeLessThan(u.indexOf('CAMPAIGN LEDGER'));
    });

    it.each([
        ['referee', refereeUser],
        ['director', directorUser],
        ['world-keeper', worldUser],
    ])('%s stays byte-identical with no story — null/blank and absent never mention it', async (_role, build) => {
        const absent = build(undefined);
        expect(absent).not.toContain('STORY SO FAR');
        expect(build(null)).toBe(absent);
        expect(build('   ')).toBe(absent);
    });
});

describe('parseRulingAnswer — hp_change provenance gate', () => {    it('bare-amount hp_change is rejected; amount + dice expression parses', () => {
        expect(parseRulingAnswer('{"type":"hp_change","targetName":"X","amount":-6,"explanation":"claws"}').ok).toBe(false);
        expect(parseRulingAnswer('{"type":"hp_change","targetName":"X","expression":"2d6","amount":-6,"explanation":"claws"}'))
            .toMatchObject({ ok: true, ruling: { type: 'hp_change', expression: '2d6', amount: -6 } });
    });
});

describe('REFEREE_SYSTEM — target_effect key allowlist', () => {
    const system = () => buildRefereeMessages({ action: 'x', characterName: null, state: {} })[0].content;

    it('enumerates known registry keys and forbids inventing them', () => {
        const s = system();
        expect(s).toContain('speed_half');
        expect(s).toContain('redirect_attack');
        expect(s).toContain('VALID_EFFECT_KEYS');
        expect(s).toMatch(/never invent one/i);
        expect(s).toMatch(/conditions like "poisoned" are NOT effect keys/i);
        // the old vague placeholder must be gone from the schema line
        expect(s).not.toContain('snake_case_key');
    });

    it('is derived from the registry — every real key appears (no hand-copied subset)', () => {
        const s = system();
        const missing = TARGET_EFFECT_DEFINITIONS.filter(d => !s.includes(d.effect));
        expect(missing.map(d => d.effect)).toEqual([]); // 100% coverage = single source of truth
    });
});

// Roadmap Step 8 — the recap chronicler prompt + answer contract.
describe('buildRecapMessages / parseRecapAnswer — the chronicler lane', () => {
    const TRANSCRIPT = 'STORY BEATS (narrative, encounters, milestones):\n[narrative] The cave mouth yawned.';

    it('system carries the grounding law, the narrator-not-referee law, and the JSON contract', () => {
        const [system, user] = buildRecapMessages({ session: 'Session 1: The Long Dark', transcript: TRANSCRIPT });
        expect(system.content).toMatch(/ground EVERY event/i);
        expect(system.content).toMatch(/never invent/i);
        expect(system.content).toMatch(/narrate them/i);
        expect(system.content).toMatch(/\{"text":"\.\.\."\}/);
        expect(user.content).toContain('Session 1: The Long Dark');
        expect(user.content).toContain('your ONLY source of truth');
        expect(user.content).toContain('The cave mouth yawned.');
    });

    it('parses a clean {"text":...} answer (fences tolerated like every other lane)', () => {
        expect(parseRecapAnswer('{"text":"The party delved deep."}')).toMatchObject({ ok: true, text: 'The party delved deep.' });
        expect(parseRecapAnswer('```json\n{"text":"Done."}\n```')).toMatchObject({ ok: true, text: 'Done.' });
    });

    it('fails closed on prose, empty text, non-string text, and oversize answers', () => {
        expect(parseRecapAnswer('Once upon a time…').ok).toBe(false);
        expect(parseRecapAnswer('{"text":"   "}').ok).toBe(false);
        expect(parseRecapAnswer('{"text":42}').ok).toBe(false);
        expect(parseRecapAnswer(JSON.stringify({ text: 'x'.repeat(2001) })).ok).toBe(false);
    });
});

describe('parseRulingAnswer', () => {
    it('accepts raw JSON and fenced JSON (small models love fences)', () => {
        const ok = JSON.stringify({ type: 'narrative', text: 'ok' });
        expect(parseRulingAnswer(ok)).toMatchObject({ ok: true, ruling: { type: 'narrative' } });
        expect(parseRulingAnswer('```json\n' + ok + '\n```')).toMatchObject({ ok: true });
        expect(parseRulingAnswer('Sure! Here you go:\n```json\n' + ok + '\n```\nEnjoy!')).toMatchObject({ ok: true });
    });

    it('rejects prose, malformed JSON, and invalid schemas — fails closed', () => {
        expect(parseRulingAnswer('The goblin dies.').ok).toBe(false);
        expect(parseRulingAnswer('{"type": ').ok).toBe(false);
        expect(parseRulingAnswer('{"type":"save_roll"}').ok).toBe(false);
        expect(parseRulingAnswer('').ok).toBe(false);
    });

    it('reasoning-model output survives: think out loud (with braces), answer last', () => {
        const reasoning = 'Let me reason: the player attacks. I could use {"type":"automation"} for a named action, or {"type":"narrative"} if no roll. AC matters here.';
        const answer = '{"type":"dice","expression":"1d20+5","targetName":"Goblin","explanation":"attack roll","confidence":0.9}';
        expect(parseRulingAnswer(`${reasoning}\n\n${answer}`)).toMatchObject({ ok: true, ruling: { type: 'dice', expression: '1d20+5' } });
        // fenced answer after reasoning
        expect(parseRulingAnswer(`${reasoning}\n\`\`\`json\n${answer}\n\`\`\``)).toMatchObject({ ok: true, ruling: { type: 'dice' } });
        // answer FIRST, reasoning tail (balanced scan tolerates prose after too)
        expect(parseRulingAnswer(`${answer}\nI hope that helps the referee!`)).toMatchObject({ ok: true, ruling: { type: 'dice' } });
        // last object invalid but first valid — fallback picks it up
        expect(parseRulingAnswer('{"type":"narrative","text":"ok"} trailing {"broken').ok).toBe(true);
    });
});

// Spoken narration lane (combat Phase 1 + travel, owner decision 2026-12-07):
// sanitizeNarrationLine is the server half of the two-sided sanitizer law —
// behavioral twin of sanitizeAiLine in src/services/ui/narrationService.js
// (the server cannot import from src/). The client copy is pinned in
// narrationService.test.js; this block pins the SAME contract here so a
// divergence between the two copies fails a suite. Sanitization is the
// owner-ratified safety mechanism of the ephemeral AI-words lane — these
// pins guard the design; the behavior itself is not up for change here.
describe('sanitizeNarrationLine — server half of the two-sided sanitizer law', () => {
    it('keeps a clean sentence verbatim', () => {
        expect(sanitizeNarrationLine('The goblin shrieks as your shield drinks the blow.')).toBe('The goblin shrieks as your shield drinks the blow.');
    });

    it('strips markdown, fences, wrapping quotes, narrator preambles, emoji, and ragged whitespace', () => {
        expect(sanitizeNarrationLine('```\n**Narrator:** "The goblin 🐲 falls!"\n```')).toBe('The goblin falls!');
        expect(sanitizeNarrationLine('  Round   3\n begins. ')).toBe('Round 3 begins.');
    });

    it('empty / non-string / fence-only ⇒ null (the template speaks)', () => {
        expect(sanitizeNarrationLine('')).toBeNull();
        expect(sanitizeNarrationLine('   ')).toBeNull();
        expect(sanitizeNarrationLine('```')).toBeNull();
        expect(sanitizeNarrationLine(null)).toBeNull();
        expect(sanitizeNarrationLine(42)).toBeNull();
        expect(sanitizeNarrationLine(undefined)).toBeNull();
        expect(sanitizeNarrationLine({})).toBeNull();
    });

    it('a ramble past the 220-char cap fails closed (never a truncated line)', () => {
        expect(sanitizeNarrationLine('word '.repeat(60))).toBeNull();
        expect(sanitizeNarrationLine('a'.repeat(220))).toBe('a'.repeat(220));
        expect(sanitizeNarrationLine('a'.repeat(221))).toBeNull();
    });

    it('the cap is measured AFTER sanitizing — a bloated raw that shrinks under 220 survives', () => {
        expect(sanitizeNarrationLine(`Narrator: ${'a'.repeat(215)}`)).toBe('a'.repeat(215));
    });

    it('fenced answers keep their inner prose (fence markers only are stripped)', () => {
        expect(sanitizeNarrationLine('```json\nThe goblin falls.\n```')).toBe('The goblin falls.');
    });

    it('the narrator preamble needs its colon — a sentence starting with the word survives', () => {
        expect(sanitizeNarrationLine("Narrator's tale begins.")).toBe("Narrator's tale begins.");
        expect(sanitizeNarrationLine('NARRATOR:  The goblin falls.')).toBe('The goblin falls.');
    });

    it('only WRAPPING quote runs are stripped — interior quotes stay', () => {
        expect(sanitizeNarrationLine('The "goblin" fell.')).toBe('The "goblin" fell.');
        expect(sanitizeNarrationLine('"The goblin fell."')).toBe('The goblin fell.');
        expect(sanitizeNarrationLine('“The goblin fell.”')).toBe('The goblin fell.');
    });

    it('the emoji belt strips pictographs and the standalone variation selector', () => {
        expect(sanitizeNarrationLine('The goblin ⚔️ charges!')).toBe('The goblin charges!');
    });

    it('markdown emphasis/heading/quote markers collapse to spaces', () => {
        expect(sanitizeNarrationLine('# **Bold** _and_ `quoted` > said')).toBe('Bold and quoted said');
    });
});

// Spoken narration lane — the two exports BEYOND the sanitizer, pinned as
// CONSUMED: askNarrator (server/services/ai/index.js) is the only caller —
// buildNarratorMessages feeds chat() the system+user pair, parseNarratorAnswer
// turns the raw answer into the {ok,text} / {ok:false,errors} shape the route
// maps to AI_EMPTY. The route-level tests (campaigns-ai-narrate.test.js)
// spot-check facts legs through HTTP; these unit pins lock the EXACT strings,
// the family pick, the serialization belt, and the fail-closed refusal shape.
// The lane's behavior is owner-ratified design (2026-12-07 exception) —
// tests only, no behavior change.
describe('buildNarratorMessages — combat facts, byte-exact', () => {
    const userOf = (event) => buildNarratorMessages({ event })[1].content;

    it('round + turn facts are byte-exact; a turn carries NO round clause (owner listen 2026-12-07)', () => {
        expect(userOf({ type: 'round', round: 3 })).toBe('Event: round start. Round: 3.');
        expect(userOf({ type: 'turn', creatureName: 'Goblin' })).toBe('Event: turn start. Creature whose turn begins: Goblin.');
    });

    it('a stray round field on a turn event never leaks into the facts (the builder reads only its legs)', () => {
        expect(userOf({ type: 'turn', creatureName: 'Goblin', round: 2 })).toBe('Event: turn start. Creature whose turn begins: Goblin.');
    });

    it('damage facts enumerate target + amount, the source optional', () => {
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 7 })).toBe('Event: damage. Target: Goblin. Amount: 7 damage.');
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 7, sourceName: 'ElderPaladin' }))
            .toBe('Event: damage. Target: Goblin. Amount: 7 damage. Source: ElderPaladin.');
    });

    it('the 0-HP vocabulary is TYPE-SPLIT — monsters are defeated, players fall unconscious', () => {
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 7, threshold: 'dead', currentHp: 0, maxHp: 12 }))
            .toBe('Event: damage. Target: Goblin. Amount: 7 damage. The target is down at 0 hit points — defeated. The target now has 0 of 12 hit points.');
        expect(userOf({ type: 'damage', targetName: 'Thorin', amount: 7, isPlayer: true, currentHp: 0 }))
            .toBe('Event: damage. Target: Thorin. Amount: 7 damage. The target has fallen unconscious at 0 hit points.');
        expect(userOf({ type: 'damage', targetName: 'Orc', amount: 4, isUnconscious: true }))
            .toBe('Event: damage. Target: Orc. Amount: 4 damage. The target is down at 0 hit points — defeated.');
    });

    it('bloodied outranks the 0-HP clause; fullyAbsorbed outranks tempHpAbsorbed', () => {
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 3, threshold: 'bloodied' }))
            .toBe('Event: damage. Target: Goblin. Amount: 3 damage. The target is bloodied.');
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 8, tempHpAbsorbed: 8, fullyAbsorbed: true }))
            .toBe("Event: damage. Target: Goblin. Amount: 8 damage. All of it was absorbed by temporary HP — the target's hit points did not change.");
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 9, tempHpAbsorbed: 3 }))
            .toBe('Event: damage. Target: Goblin. Amount: 9 damage. 3 of it was absorbed by temporary HP.');
    });

    it('the HP clause rides only when BOTH currentHp and maxHp are present', () => {
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 5, currentHp: 7, maxHp: 12 }))
            .toBe('Event: damage. Target: Goblin. Amount: 5 damage. The target now has 7 of 12 hit points.');
        expect(userOf({ type: 'damage', targetName: 'Goblin', amount: 5, currentHp: 7 }))
            .toBe('Event: damage. Target: Goblin. Amount: 5 damage.');
    });

    it('healing facts split recovered HP from temporary HP, the source optional', () => {
        expect(userOf({ type: 'healing', targetName: 'Thorin', amount: 5 }))
            .toBe('Event: healing. Target: Thorin. Amount: 5 hit points recovered.');
        expect(userOf({ type: 'healing', targetName: 'Thorin', amount: 5, temporary: true, sourceName: 'Clover' }))
            .toBe('Event: temporary HP gained. Target: Thorin. Amount: 5 temporary hit points. Source: Clover.');
    });

    it('spell facts carry caster + spell, the target only when present', () => {
        expect(userOf({ type: 'spell', casterName: 'Gandalf', spellName: 'Fire Bolt' }))
            .toBe('Event: spell cast. Caster: Gandalf. Spell: Fire Bolt.');
        expect(userOf({ type: 'spell', casterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' }))
            .toBe('Event: spell cast. Caster: Gandalf. Spell: Fire Bolt. Target: Goblin.');
    });

    it('the deathSave ladder: terminal results beat the roll phrasing, the roll beats a bare signal', () => {
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', result: 'stable' }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: stabilized — three death save successes.');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', result: 'dead', roll: 1, isNatural1: true }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: perished — three death save failures.');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', result: 'removed' }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: the dying condition removed.');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', isNatural20: true, roll: 20 }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: natural 20 on the save (rolled 20) — stabilized.');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', isNatural1: true, roll: 1 }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: natural 1 on the save (rolled 1) — double failure.');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', success: false, roll: 6 }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: failure (rolled 6).');
        expect(userOf({ type: 'deathSave', creatureName: 'Thorin', success: true }))
            .toBe('Event: death saving throw. Creature: Thorin. Result: success.');
    });

    it('encounter facts carry the action, the encounter name only when present', () => {
        expect(userOf({ type: 'encounter', action: 'started' })).toBe('Event: encounter started.');
        expect(userOf({ type: 'encounter', action: 'completed', encounterName: 'Orc Ambush' }))
            .toBe('Event: encounter completed. Encounter: Orc Ambush.');
    });
});

describe('buildNarratorMessages — travel facts, byte-exact', () => {
    const userOf = (event) => buildNarratorMessages({ event })[1].content;

    it('advance/terrain/weather legs (terrain absent ⇒ the known-value default "unknown")', () => {
        expect(userOf({ type: 'advance', terrain: 'plains' })).toBe('Event: travel advance. Terrain: plains.');
        expect(userOf({ type: 'advance' })).toBe('Event: travel advance. Terrain: unknown.');
        expect(userOf({ type: 'terrain', terrain: 'forest' })).toBe('Event: terrain change. New terrain: forest.');
        expect(userOf({ type: 'terrain', terrain: 'forest', fromTerrain: 'plains' }))
            .toBe('Event: terrain change. New terrain: forest. Previous terrain: plains.');
        expect(userOf({ type: 'weather' })).toBe('Event: weather — travel halted.');
        expect(userOf({ type: 'weather', weather: 'Extreme' })).toBe('Event: weather — travel halted. Weather: Extreme.');
    });

    it('event/route/challenge legs — every namedLeg clause empty when its leg is absent', () => {
        expect(userOf({ type: 'event', phase: 'accepted' })).toBe('Event: travel event accepted.');
        // Bug fix 2027-01-02: 'accepted' is the ONLY phase the lane carries —
        // the trigger seam is silent, so its facts shape is gone with it.
        expect(userOf({ type: 'event', phase: 'accepted', eventType: 'combat', eventTitle: 'Wolves on the Hunt', terrain: 'forest' }))
            .toBe('Event: travel event accepted. Type: combat. Title: Wolves on the Hunt. Terrain: forest.');
        expect(userOf({ type: 'route', routeName: 'High Pass' })).toBe('Event: route committed. Route: High Pass.');
        expect(userOf({ type: 'challenge', phase: 'resolved' })).toBe('Event: journey challenge resolved.');
        expect(userOf({ type: 'challenge', phase: 'opened', title: 'The Door of Three Minds' }))
            .toBe('Event: journey challenge opened. Title: The Door of Three Minds.');
        // The resolved outcome leg (owner ask 2027-01-02 — success and failure
        // speak different sentences).
        expect(userOf({ type: 'challenge', phase: 'resolved', title: 'Forage for the Party', outcome: 'success' }))
            .toBe('Event: journey challenge resolved. Title: Forage for the Party. Outcome: success.');
    });

    it('camp/arrival legs — a bare beat carries no trailing clause', () => {
        expect(userOf({ type: 'camp' })).toBe('Event: camp.');
        expect(userOf({ type: 'camp', terrain: 'plains', weather: 'Clear' })).toBe('Event: camp. Terrain: plains. Weather: Clear.');
        expect(userOf({ type: 'arrival' })).toBe('Event: arrival.');
        expect(userOf({ type: 'arrival', terrain: 'plains' })).toBe('Event: arrival. Terrain: plains.');
    });
});

describe('buildNarratorMessages — the system-prompt family pick + the serialization belt', () => {
    const COMBAT_TYPES = ['round', 'turn', 'damage', 'healing', 'spell', 'deathSave', 'encounter'];
    const TRAVEL_TYPES = ['advance', 'terrain', 'weather', 'event', 'route', 'challenge', 'camp', 'arrival'];
    const FAMILIES = [
        ...COMBAT_TYPES.map((type) => [type, 'narrator of a D&D combat tracker', 'road-worn chronicler']),
        ...TRAVEL_TYPES.map((type) => [type, 'road-worn chronicler', 'narrator of a D&D combat tracker']),
    ];

    it.each(FAMILIES)('%s rides the %s voice and NEVER the other', (type, wanted, forbidden) => {
        const msgs = buildNarratorMessages({ event: { type } });
        expect(msgs.map((m) => m.role)).toEqual(['system', 'user']);
        expect(msgs[0].content).toContain(wanted);
        expect(msgs[0].content).not.toContain(forbidden);
    });

    it('an event with no facts builder serializes honestly under the combat voice, capped at 400 chars (direct-caller belt — the route 400s unknown types first)', () => {
        const event = { type: 'mystery', blob: 'y'.repeat(600) };
        const msgs = buildNarratorMessages({ event });
        expect(msgs[0].content).toContain('narrator of a D&D combat tracker');
        expect(msgs[1].content).toBe(`Event: ${JSON.stringify(event).slice(0, 400)}`);
        expect(msgs[1].content.length).toBe('Event: '.length + 400);
    });

    it('a typeless event falls to the same belt', () => {
        expect(buildNarratorMessages({ event: {} })[1].content).toBe('Event: {}');
    });
});

describe('parseNarratorAnswer — the fail-closed shape askNarrator consumes', () => {
    // askNarrator maps !ok to { ok:false, code:'AI_EMPTY', error: result.errors.join('; ') } —
    // the refusal shape below is the exact string the table's template fallback rides on.
    const REFUSAL = { ok: false, errors: ['narration line empty or unusable after sanitizing'] };

    it('a clean answer parses to {ok:true, text} verbatim', () => {
        expect(parseNarratorAnswer('The goblin shrieks as your shield drinks the blow.')).toEqual({
            ok: true,
            text: 'The goblin shrieks as your shield drinks the blow.',
        });
    });

    it('the returned text is the SANITIZED line — the table never hears raw model output', () => {
        expect(parseNarratorAnswer('```\n**Narrator:** "The goblin 🐲 falls!"\n```')).toEqual({ ok: true, text: 'The goblin falls!' });
    });

    it('the 220-char cap gates the parse, measured AFTER sanitizing (boundary pair)', () => {
        expect(parseNarratorAnswer('a'.repeat(220))).toEqual({ ok: true, text: 'a'.repeat(220) });
        expect(parseNarratorAnswer('a'.repeat(221))).toEqual(REFUSAL);
        // a bloated raw that shrinks under the cap survives
        expect(parseNarratorAnswer(`Narrator: ${'a'.repeat(215)}`)).toEqual({ ok: true, text: 'a'.repeat(215) });
    });

    it.each([
        ['empty string', ''],
        ['whitespace only', '   '],
        ['fence only', '```'],
        ['null', null],
        ['number', 42],
        ['object', {}],
        ['undefined', undefined],
        ['ramble past the cap', 'word '.repeat(60)],
    ])('unusable answer (%s) ⇒ the exact refusal — the errors array stays joinable for the AI_EMPTY message', (_label, raw) => {
        expect(parseNarratorAnswer(raw)).toEqual(REFUSAL);
    });
});

