// @maintained-by-ai 2026-12-20
// charmImmunity — the 5e charm-clause oracle (B2-4 charm-immunity-service-law).
// Extracted from the W12(a) precedent (sleepService.js isSleepImmune charm
// face; owner ruling test-maintain-gated.md SESSION 25 Wave 12 :161). This lane
// owns the oracle's two faces + the rules-field branch; the FOUR consumer lanes
// (compulsionService / suggestionHandler / massSuggestionHandler /
// ottosDanceHandler) own their consultation of it (their test files mock this
// module wholesale — the auto-success gate shape is pinned there).
//
// Disk canon, programmatic (canary-tested below): the 5e charm-clause rows
// (Compulsion / Enthrall / Irresistible Dance / Mass Suggestion / Suggestion)
// each carry a charm-immunity sentence; the 2024 twins carry NONE (the 2024 PHB
// moved condition-immunity to a general rule). The monster face reads the
// canonical condition_immunities key on REAL mixed-case rows (the no-legacy
// sweep 2026-11-16 split every row into damage_immunities + condition_immunities).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

import { isCharmedImmune, is5eCharmContext } from './charmImmunity.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';

const rosterOf = (p) => {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(j) ? j : (j.spells || j.monsters || Object.values(j));
};
const diskMonsters = rosterOf('public/data/monsters.json');
const monsterRow = (name) => diskMonsters.find(m => m.name === name) || null;
const ciHas = (row, cond) => ((row?.condition_immunities || []).map(s => String(s).toLowerCase()).includes(cond));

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