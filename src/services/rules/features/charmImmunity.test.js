// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// charmImmunity — the 5e charm-clause oracle (B2-4 charm-immunity-service-law).
// Extracted from the W12(a) precedent (sleepService.js isSleepImmune charm
// face; owner ruling test-maintain-gated.md SESSION 25 Wave 12 :161). This lane
// owns the oracle's two faces + the rules-field branch; the FOUR consumer lanes
// (compulsionService / suggestionHandler / massSuggestionHandler /
// ottosDanceHandler) own their consultation of it (their test files mock this
// module wholesale — the auto-success gate shape is pinned there).
// Ledger #28 F-5.7-B (#1053, owner adjudication 2026-12-21) adds the
// FEATURE-SOURCED conditional channel (Mindless Rage's Rage-gated immunity) to
// BOTH faces — the comprehensive-sources recognition is pinned in the final
// describe below.
//
// Disk canon, programmatic (canary-tested below): the 5e charm-clause rows
// (Compulsion / Enthrall / Irresistible Dance / Mass Suggestion / Suggestion)
// each carry a charm-immunity sentence; the 2024 twins carry NONE (the 2024 PHB
// moved condition-immunity to a general rule). The monster face reads the
// canonical condition_immunities key on REAL mixed-case rows (the no-legacy
// sweep 2026-11-16 split every row into damage_immunities + condition_immunities).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

import { isCharmedImmune, is5eCharmContext, isConditionImmune2024 } from './charmImmunity.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { getStore, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';

const rosterOf = (p) => {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(j) ? j : (j.spells || j.monsters || Object.values(j));
};
const diskMonsters = rosterOf('public/data/monsters.json');
const monsterRow = (name) => diskMonsters.find(m => m.name === name) || null;
const ciHas = (row, cond) => ((row?.condition_immunities || []).map(s => String(s).toLowerCase()).includes(cond));

// Ledger #28 F-5.7-B disk canon (programmatic): Mindless Rage rides BOTH rulesets'
// Barbarian rows with the identical automation shape — 5e classes.json berserker
// subclass lv6 (subclasses/class_levels shape) + 2024 classes.json Path of the
// Berserker lv6 (majors/features shape — the 2024 "majors" == 2014 "subclasses"
// equivalence). The oracle consumes the PRE-EXTRACTED channel rules.js:518 builds
// (getConditionalImmunities → {name, immunities, requiresActive}); extractedMindlessRage
// below mirrors that extraction off the real disk rows.
const mindlessRageFeatures = (classes) => {
    const bar = classes.find(c => c?.name === 'Barbarian');
    const found = [];
    for (const sub of bar.subclasses || []) {
        for (const lv of sub.class_levels || []) {
            for (const f of lv.features || []) if (f.name === 'Mindless Rage') found.push(f);
        }
    }
    for (const maj of bar.majors || []) {
        for (const f of maj.features || []) if (f.name === 'Mindless Rage') found.push(f);
    }
    return found;
};
const MINDLESS_RAGE_5E = mindlessRageFeatures(rosterOf('public/data/classes.json'))[0];
const MINDLESS_RAGE_2024 = mindlessRageFeatures(rosterOf('public/data/2024/classes.json'))[0];
const extractedMindlessRage = (feature) => ({
    name: feature.name,
    immunities: feature.automation.immunities || [],
    requiresActive: feature.automation.requiresActive || '',
});

// Real charm-immune / charm-vulnerable disk rows (programmatic, invented nothing).
const CHARM_IMMUNE_MONSTER = diskMonsters.find(m => ciHas(m, 'charmed'));
const CHARM_VULNERABLE_MONSTER = monsterRow('Bard');  // Humanoid, no charmed immunity

describe('is5eCharmContext — the W12(a) rules-field branch (sleepService verbatim)', () => {
    it("'2024' skips the clause; explicit '5e' AND the absent-field default honor it", () => {
        expect(is5eCharmContext('2024')).toBe(false);
        expect(is5eCharmContext('5e')).toBe(true);
        expect(is5eCharmContext(undefined)).toBe(true);  // rulesFactory.js:27 `rules || '5e'` idiom
        expect(is5eCharmContext(null)).toBe(true);
        expect(is5eCharmContext('')).toBe(true);
    });
});

describe('isCharmedImmune — player face (roster rules field + immunities key)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('a 5e-context charm-immune character is immune; the clause reads the immunities key case-insensitively', async () => {
        const roster = [
            { name: 'PC5e', rules: '5e', computedStats: { immunities: ['charmed'] } },
            { name: 'PCAbsent', computedStats: { immunities: ['Charmed'] } },  // absent rules → 5e default
        ];
        expect(await isCharmedImmune({ name: 'PC5e', type: 'player' }, roster)).toBe(true);
        expect(await isCharmedImmune({ name: 'PCAbsent', type: 'player' }, roster)).toBe(true);
        expect(getMonsterData).not.toHaveBeenCalled();  // players never hit the bestiary lane
    });

    it('a 2024-context character SKIPS the clause even with charm immunity (2024 behavior UNCHANGED — W12(a))', async () => {
        // NOTE (ruling 5.7, 2026-12-21): this pins the 5e CLAUSE oracle's 2024
        // face (isCharmedImmune still returns false for 2024 — the per-spell
        // clause model is untouched). The 2024 GENERAL-rule enforcement is the
        // ADDITIVE isConditionImmune2024 oracle below — consumers consult both.
        const roster = [{ name: 'PC2024', rules: '2024', computedStats: { immunities: ['charmed'] } }];
        expect(await isCharmedImmune({ name: 'PC2024', type: 'player' }, roster)).toBe(false);
        expect(getMonsterData).not.toHaveBeenCalled();
    });

    it('a 5e character WITHOUT charm immunity is not immune; the computedStats-less fallback identity reads the row immunities', async () => {
        const roster = [
            { name: 'Plain', rules: '5e', computedStats: { immunities: ['poisoned'] } },
            { name: 'NoStats', rules: '5e', immunities: ['charmed'] },  // fallback identity
        ];
        expect(await isCharmedImmune({ name: 'Plain', type: 'player' }, roster)).toBe(false);
        expect(await isCharmedImmune({ name: 'NoStats', type: 'player' }, roster)).toBe(true);
    });

    it('an explicit player row with a roster MISS falls through false WITHOUT consulting monsters.json', async () => {
        expect(await isCharmedImmune({ name: 'Ghost', type: 'player' }, [])).toBe(false);
        expect(await isCharmedImmune({ name: 'Ghost', type: 'player' }, undefined)).toBe(false);
        expect(getMonsterData).not.toHaveBeenCalled();
    });
});

describe('isCharmedImmune — monster face (monsters.json condition_immunities, 5e-shared)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('a real charm-immune disk row is immune (canonical condition_immunities key, case-insensitive)', async () => {
        expect(CHARM_IMMUNE_MONSTER, 'disk canon: at least one charm-immune monster row must exist').toBeTruthy();
        getMonsterData.mockResolvedValue(CHARM_IMMUNE_MONSTER);
        // type-less row (the Compulsion `{ name }` shape) falls to the bestiary.
        expect(await isCharmedImmune({ name: CHARM_IMMUNE_MONSTER.name }, undefined)).toBe(true);
        expect(await isCharmedImmune({ name: CHARM_IMMUNE_MONSTER.name, type: 'npc' }, [])).toBe(true);
    });

    it('a real charm-VULNERABLE disk row is not immune', async () => {
        expect(CHARM_VULNERABLE_MONSTER, 'disk canon: a Humanoid row without charmed immunity must exist').toBeTruthy();
        expect(ciHas(CHARM_VULNERABLE_MONSTER, 'charmed')).toBe(false);
        getMonsterData.mockResolvedValue(CHARM_VULNERABLE_MONSTER);
        expect(await isCharmedImmune({ name: CHARM_VULNERABLE_MONSTER.name, type: 'npc' }, [])).toBe(false);
    });

    it('a monster row with NO condition_immunities key, and a name that resolves to NO monster, are both not immune', async () => {
        getMonsterData.mockResolvedValue({ name: 'NoImmunes' });
        expect(await isCharmedImmune({ name: 'NoImmunes', type: 'npc' }, [])).toBe(false);
        getMonsterData.mockResolvedValue(null);
        expect(await isCharmedImmune({ name: 'Not A Monster', type: 'npc' }, [])).toBe(false);
    });
});

describe('isCharmedImmune — guard rails', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('a null creature or a nameless creature is not immune and consults nothing', async () => {
        expect(await isCharmedImmune(null, [])).toBe(false);
        expect(await isCharmedImmune(undefined, [])).toBe(false);
        expect(await isCharmedImmune({}, [])).toBe(false);
        expect(await isCharmedImmune({ name: 'X' }, [])).toBe(false);  // name present, no roster/bestiary hit
        expect(getMonsterData).toHaveBeenCalledWith('X');
    });
});

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// rule (2024 PHB p.28: "Immunity to a condition means you aren't affected by
// it"). The B2-4 charm gate SKIPS 2024 targets (isCharmedImmune's 2024 face —
// pinned above, UNCHANGED: the 5e clause oracle stays byte-identical); this
// oracle is the additive 2024 enforcement the ruling requires. Source
// discipline mirrors the charm gate's player face: roster lookup, the
// creature's OWN rules field decides ('2024' only), both declared-immunity
// surfaces read (the row's own `immunities` key — the sheet-declared channel
// every character JSON carries, e.g. the immunities field on the campaign
// character rows — AND the computedStats channel). The bestiary is NEVER
// consulted here (the 5e-shared monsters.json has no rules field; the charm
// gate's monster face already owns charmed immunity for monsters).
describe('isConditionImmune2024 — the ruling-5.7 2024 general condition-immunity oracle', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('a 2024 character with sheet-declared charmed immunity is immune (the row immunities channel — real face)', async () => {
        const roster = [{ name: 'PC2024', rules: '2024', immunities: ['charmed'] }];
        expect(await isConditionImmune2024({ name: 'PC2024', type: 'player' }, roster, 'charmed')).toBe(true);
        expect(getMonsterData).not.toHaveBeenCalled();  // players never hit the bestiary lane
    });

    it('the computedStats channel reads case-insensitively (synthetic face)', async () => {
        const roster = [{ name: 'PC2024', rules: '2024', computedStats: { immunities: ['Charmed'] } }];
        expect(await isConditionImmune2024({ name: 'PC2024', type: 'player' }, roster, 'charmed')).toBe(true);
    });

    it('the oracle is GENERAL — any declared condition, not just charmed', async () => {
        const roster = [{ name: 'PC2024', rules: '2024', immunities: ['frightened', 'poisoned'] }];
        expect(await isConditionImmune2024({ name: 'PC2024', type: 'player' }, roster, 'frightened')).toBe(true);
        expect(await isConditionImmune2024({ name: 'PC2024', type: 'player' }, roster, 'poisoned')).toBe(true);
        expect(await isConditionImmune2024({ name: 'PC2024', type: 'player' }, roster, 'charmed')).toBe(false);
    });

    it('a 2024 character WITHOUT the declared immunity is not immune (normal save)', async () => {
        const roster = [
            { name: 'Plain', rules: '2024', immunities: ['poisoned'] },
            { name: 'NoDecls', rules: '2024' },  // no immunity declared on either surface
        ];
        expect(await isConditionImmune2024({ name: 'Plain', type: 'player' }, roster, 'charmed')).toBe(false);
        expect(await isConditionImmune2024({ name: 'NoDecls', type: 'player' }, roster, 'charmed')).toBe(false);
    });

    it('the 2024 gate does NOT fire for 5e or absent-rules characters (the 5e clause lane owns them)', async () => {
        const roster = [
            { name: 'PC5e', rules: '5e', immunities: ['charmed'] },
            { name: 'PCAbsent', immunities: ['charmed'] },  // absent rules → 5e default
        ];
        expect(await isConditionImmune2024({ name: 'PC5e', type: 'player' }, roster, 'charmed')).toBe(false);
        expect(await isConditionImmune2024({ name: 'PCAbsent', type: 'player' }, roster, 'charmed')).toBe(false);
    });

    it('a roster MISS — including an explicit player row — is not immune and never consults the bestiary', async () => {
        expect(await isConditionImmune2024({ name: 'Ghost', type: 'player' }, [], 'charmed')).toBe(false);
        expect(await isConditionImmune2024({ name: 'Ghost', type: 'player' }, undefined, 'charmed')).toBe(false);
        expect(getMonsterData).not.toHaveBeenCalled();
    });

    it('a monster (no roster hit) is not immune here — the bestiary stays the 5e-clause lane (zero fetches)', async () => {
        expect(CHARM_IMMUNE_MONSTER, 'disk canon: at least one charm-immune monster row must exist').toBeTruthy();
        expect(await isConditionImmune2024({ name: CHARM_IMMUNE_MONSTER.name, type: 'npc' }, [], 'charmed')).toBe(false);
        expect(getMonsterData).not.toHaveBeenCalled();
    });

    it('guard rails: null/nameless creature, missing condition — false, consults nothing', async () => {
        expect(await isConditionImmune2024(null, [], 'charmed')).toBe(false);
        expect(await isConditionImmune2024(undefined, [], 'charmed')).toBe(false);
        expect(await isConditionImmune2024({}, [], 'charmed')).toBe(false);
        expect(await isConditionImmune2024({ name: 'PC2024' }, [], 'charmed')).toBe(false);  // roster miss
        const roster = [{ name: 'PC2024', rules: '2024', immunities: ['charmed'] }];
        expect(await isConditionImmune2024({ name: 'PC2024' }, roster, null)).toBe(false);  // no condition
        expect(await isConditionImmune2024({ name: 'PC2024' }, roster, '')).toBe(false);
        expect(getMonsterData).not.toHaveBeenCalled();
    });
});

// Ledger #28 F-5.7-B (owner adjudication 2026-12-21, #1053) — comprehensive
// SOURCES: the BOOK's "immune to a condition" covers ALL declared sources, so the
// oracle must recognize Mindless Rage's Rage-gated charm immunity while the rage
// is active (a raging barbarian unprotected against Suggestion's charm is a RAW
// violation). The feature channel rides computedStats.automationConditionalImmunities
// (the rules.js:518 pre-extraction) + the runtime activeBuffs requiresActive gate
// (the automationImmunities.conditionalImmunityMatches mirror). Fixtures are
// DISK-HONEST: the automation shape is read off both rulesets' real Barbarian rows
// (canary-asserted below). The Suggestion-lane auto-success face is pinned in
// suggestionHandler.test.js (the oracle mocked wholesale per lane discipline — the
// consultation shape is owned there); this file owns the RECOGNITION.
describe('feature-sourced conditional immunity (ledger #28 F-5.7-B) — Mindless Rage', () => {
    const PC = 'RagingBerserker';
    const rosterWith = (rules, conditional) => [
        { name: PC, rules, computedStats: { automationConditionalImmunities: conditional } },
    ];
    const seedBuffs = (buffs) => getStore(PC).set('activeBuffs', buffs);

    beforeEach(() => {
        vi.resetAllMocks();
    });
    afterEach(() => {
        clearRuntimeState(PC);
    });

    it('disk canary: both rulesets carry Mindless Rage with the Rage-gated charmed/frightened immunity', () => {
        expect(MINDLESS_RAGE_5E?.automation, '5e disk canon: berserker lv6 Mindless Rage must exist').toBeTruthy();
        expect(MINDLESS_RAGE_2024?.automation, '2024 disk canon: Path of the Berserker lv6 Mindless Rage must exist').toBeTruthy();
        for (const feature of [MINDLESS_RAGE_5E, MINDLESS_RAGE_2024]) {
            const immunities = feature.automation.immunities.map(s => String(s).toLowerCase());
            expect(immunities).toContain('charmed');
            expect(immunities).toContain('frightened');
            expect(feature.automation.requiresActive).toBe('Rage');
        }
    });

    it('RAW pin: a RAGING barbarian with Mindless Rage IS charm-immune (5e clause face — the Suggestion auto-success source)', async () => {
        seedBuffs([{ name: 'Rage' }]);
        const roster = rosterWith('5e', [extractedMindlessRage(MINDLESS_RAGE_5E)]);
        expect(await isCharmedImmune({ name: PC, type: 'player' }, roster)).toBe(true);
        expect(getMonsterData).not.toHaveBeenCalled();  // the player face never hits the bestiary lane
    });

    it('the 2024 face agrees: raging grants BOTH declared Mindless Rage conditions, nothing else', async () => {
        seedBuffs([{ name: 'Rage' }]);
        const roster = rosterWith('2024', [extractedMindlessRage(MINDLESS_RAGE_2024)]);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster, 'charmed')).toBe(true);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster, 'frightened')).toBe(true);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster, 'poisoned')).toBe(false);
    });

    it('a NON-raging barbarian is NOT immune (the gate is Rage-conditional) — empty list or absent key', async () => {
        const roster = rosterWith('5e', [extractedMindlessRage(MINDLESS_RAGE_5E)]);
        const roster2024 = rosterWith('2024', [extractedMindlessRage(MINDLESS_RAGE_2024)]);
        seedBuffs([]);
        expect(await isCharmedImmune({ name: PC, type: 'player' }, roster)).toBe(false);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster2024, 'charmed')).toBe(false);
        // absent activeBuffs key entirely (never seeded) — getRuntimeValue returns null
        clearRuntimeState(PC);
        expect(await isCharmedImmune({ name: PC, type: 'player' }, roster)).toBe(false);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster2024, 'charmed')).toBe(false);
    });

    it('a raging barbarian WITHOUT Mindless Rage is NOT immune (no feature channel)', async () => {
        seedBuffs([{ name: 'Rage' }]);
        expect(await isCharmedImmune({ name: PC, type: 'player' }, rosterWith('5e', []))).toBe(false);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, rosterWith('2024', []), 'charmed')).toBe(false);
        // computedStats present but the channel key absent — same honest false
        const noChannel = [{ name: PC, rules: '2024', computedStats: { immunities: [] } }];
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, noChannel, 'charmed')).toBe(false);
    });

    it('requiresActive mismatch — the named buff absent keeps the gate closed', async () => {
        seedBuffs([{ name: 'Rage' }]);
        const roster = rosterWith('5e', [{ name: 'Synthetic Ward', immunities: ['charmed'], requiresActive: 'Reckless Attack' }]);
        expect(await isCharmedImmune({ name: PC, type: 'player' }, roster)).toBe(false);
    });

    it('empty requiresActive grants unconditionally (the automationImmunities.conditionalImmunityMatches mirror)', async () => {
        const unconditional = { name: 'Synthetic Ward', immunities: ['charmed'], requiresActive: '' };
        expect(await isCharmedImmune({ name: PC, type: 'player' }, rosterWith('5e', [unconditional]))).toBe(true);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, rosterWith('2024', [unconditional]), 'charmed')).toBe(true);
    });

    it('case-insensitive on both sides — the buff name and the declared conditions', async () => {
        seedBuffs([{ name: 'rage' }]);
        const roster = rosterWith('2024', [{ name: 'Mindless Rage', immunities: ['Charmed'], requiresActive: 'RAGE' }]);
        expect(await isConditionImmune2024({ name: PC, type: 'player' }, roster, 'charmed')).toBe(true);
    });

    it('an unhydrated row (computedStats-less fallback identity) has no feature channel — declared-only', async () => {
        seedBuffs([{ name: 'Rage' }]);
        const roster = [{ name: PC, rules: '5e', immunities: ['poisoned'] }];
        expect(await isCharmedImmune({ name: PC, type: 'player' }, roster)).toBe(false);
    });
});