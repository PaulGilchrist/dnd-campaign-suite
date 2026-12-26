// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// LANE: createNpcClickHandler.js :30-43 campaign-NPC lookup + hit (case-folded roster
// find, verbatim popup, early return), the :36-43 format-null fall-INTO-fallback seam,
// and the #843 presence law on both lookup seams (:32-35 roster, :47-50 runtime).
// The chain under test is NOT mocked (#791/#841 discipline): NPC_FORM_HANDLERS runs its
// real matchers against an absent runtimeCreature; dataLoader/monsterUtils are stubbed
// only as a zero-network guard.
// Cite map (siblings own the rest — do not duplicate here):
//   localhost guard truth table (blocked + obeyed)    → createNpcClickHandler-early-return.test.jsx
//   fallback hit + no-statblock no-op                 → createNpcClickHandler-fallback.test.jsx
//   runtime monsterIndex merge bytes + retention      → createNpcClickHandler-monster-path.test.jsx
//   wildshape / polymorph / shapechange form handlers → createNpcClickHandler-{wildshape,polymorph,shapechange}.test.jsx
//   npcToMonsterFormat output bytes                   → src/services/encounters/npcStatBlockUtils.test.js
// Old -> new map (2026-12-11 pass, 5 tests -> 3):
//   'should format NPC via npcToMonsterFormat ...' + 'case-insensitive name matching'
//     → test 1 (kept; absorbed the old positive control's nameless sibling into the
//        roster so the named-match-beside-a-nameless-entry intersection stays pinned
//        at zero test cost)
//   'should fall through to getMonsterData when npcToMonsterFormat returns null ...'
//     → test 2 (kept verbatim: the family's only pin of the hit-but-formats-null branch)
//   'should skip npcToMonsterFormat ... when NPC lookup fails' + '#843 presence law'
//     → test 3 (consolidated into ONE armed sweep: 7 miss shapes under a truthy
//        npcToMonsterFormat mock — any wrong bind detonates a WRONG-NPC popup; both
//        predecessors ran under a null stub that could not detonate)
//   'named-match lane stays byte-intact beside the presence guard'
//     → REMOVED (redundant with test 1: same case-folded hit, verbatim popup,
//        clicked-bytes label; its only unique byte — the nameless sibling — folded
//        into test 1's roster)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNpcClickHandler } from './createNpcClickHandler.js';
import { loadMonsters } from '../../services/ui/dataLoader.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { npcToMonsterFormat } from '../../services/encounters/npcStatBlockUtils.js';

// Zero-network guard: dataLoader and monsterUtils are stubbed. The real NPC_FORM_HANDLERS
// are NOT mocked (~#841) — they run unharmed here only to prove none of them intercepts
// a plain-NPC click (all matches() are false without a runtimeCreature).
vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(() => Promise.resolve([])),
    fetchRaceData: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(() => Promise.resolve(null)),
}));
// Routing seam only — the formatter's output bytes are pinned in npcStatBlockUtils.test.js.
vi.mock('../../services/encounters/npcStatBlockUtils.js', () => ({
    npcToMonsterFormat: vi.fn(() => null),
}));

describe('createNpcClickHandler - NPC stat block path', () => {
    let setViewingMonster;
    let setViewingMonsterCreatureName;

    beforeEach(() => {
        vi.clearAllMocks();
        setViewingMonster = vi.fn();
        setViewingMonsterCreatureName = vi.fn();
        vi.mocked(loadMonsters).mockResolvedValue([]);
        vi.mocked(getCombatSummary).mockReturnValue(null);
        vi.mocked(getMonsterData).mockResolvedValue(null);
        vi.mocked(npcToMonsterFormat).mockReturnValue(null);
    });

    const makeHandler = (campaignNpcs) => createNpcClickHandler({
        isLocalhost: true,
        campaignNpcs,
        campaignName: 'test-campaign',
        characters: [], // inert in this lane: no form handler run() executes (#841 discipline)
        setViewingMonster,
        setViewingMonsterCreatureName,
    });

    it('opens the popup with the formatted campaign NPC verbatim, exactly once, and never reaches the chain', async () => {
        const goblinNpc = {
            name: 'Goblin Warrior',
            armorClass: 15,
            hitPoints: 7,
            abilityScores: { str: 8, dex: 14, con: 10, int: 8, wis: 8, cha: 8 },
        };
        const formatted = { name: 'Goblin Warrior', armor_class: 15 };
        vi.mocked(npcToMonsterFormat).mockReturnValue(formatted);

        // Click differs in case from the roster entry: pins the case-insensitive find
        // (:32-35). The nameless sibling must never be bound or derail the named match.
        const result = await makeHandler([goblinNpc, { armorClass: 12 }])({ name: 'GOBLIN WARRIOR' });

        expect(result).toBeUndefined();
        expect(npcToMonsterFormat).toHaveBeenCalledTimes(1);
        expect(npcToMonsterFormat).toHaveBeenCalledWith(goblinNpc); // nameless sibling skipped, not bound
        expect(setViewingMonster).toHaveBeenCalledTimes(1);
        // Verbatim object identity — no merge, no clone, no re-format (#829).
        expect(setViewingMonster.mock.calls[0][0]).toBe(formatted);
        expect(setViewingMonsterCreatureName).toHaveBeenCalledTimes(1);
        // The popup label is the CLICKED bytes, not the roster's casing.
        expect(setViewingMonsterCreatureName).toHaveBeenCalledWith('GOBLIN WARRIOR');
        // Early-return attribution (:36-43): a hit never falls through to the chain or the
        // bestiary fallback — bisect: delete the return at :41 → red.
        expect(getCombatSummary).not.toHaveBeenCalled();
        expect(loadMonsters).not.toHaveBeenCalled();
        expect(getMonsterData).not.toHaveBeenCalled();
    });

    it('falls INTO the fallback via the real form chain when a matched NPC formats to null, looking up the clicked name', async () => {
        const goblinNpc = { name: 'Goblin Warrior', armorClass: 15 };
        const fallbackMonster = { index: 'goblin', name: 'Goblin' };
        vi.mocked(getMonsterData).mockResolvedValue(fallbackMonster);

        // Click bytes differ in case from the roster: the fallback must be keyed on
        // creature.name (:58), not the matched npc's casing.
        await makeHandler([goblinNpc])({ name: 'goblin warrior' });

        expect(npcToMonsterFormat).toHaveBeenCalledTimes(1);
        expect(npcToMonsterFormat).toHaveBeenCalledWith(goblinNpc);
        // Reached attribution: format-null did NOT early-return (bisect: return
        // unconditionally inside `if (npc)` → red); the click fell through the
        // unmocked matcher loop.
        expect(getCombatSummary).toHaveBeenCalledTimes(1);
        expect(loadMonsters).not.toHaveBeenCalled(); // real matchers: none matched, none ran
        expect(getMonsterData).toHaveBeenCalledTimes(1);
        expect(getMonsterData).toHaveBeenCalledWith('goblin warrior');
        expect(setViewingMonster).toHaveBeenCalledTimes(1);
        expect(setViewingMonster.mock.calls[0][0]).toBe(fallbackMonster);
        expect(setViewingMonsterCreatureName).toHaveBeenCalledTimes(1);
        expect(setViewingMonsterCreatureName).toHaveBeenCalledWith('goblin warrior');
    });

    it('never binds an absent name on either side: every lookup miss skips the formatter, runs no form handler, and reaches the fallback with the raw clicked bytes (#843 presence law)', async () => {
        // Armed mock: any miss shape that wrongly binds detonates a WRONG-NPC popup
        // (pre-#843 `n.name?.toLowerCase() === creature.name?.toLowerCase()` let
        // undefined === undefined bind a nameless roster entry to a nameless click).
        // RED pre-fix, GREEN post-fix. Skip-at-seam, not short-circuit: the chain still
        // runs and the raw clicked bytes still reach the fallback (:58).
        vi.mocked(npcToMonsterFormat).mockReturnValue({ name: 'WRONG-NPC POPUP' });

        // [campaignNpcs, clicked creature, expected getMonsterData argument]
        const misses = [
            [[], { name: 'Goblin' }, 'Goblin'],                               // empty roster
            [[{ armorClass: 15, hitPoints: 7 }], { name: 'Goblin' }, 'Goblin'], // nameless roster entry
            [[{ name: null, armorClass: 15 }], { name: 'Goblin' }, 'Goblin'],  // null-named roster entry
            [[{ name: 'Goblin', armorClass: 15 }], { name: null }, null],      // null clicked name vs named entry
            [[{ armorClass: 15, hitPoints: 7 }], { name: null }, null],        // undefined === undefined corner
            [[{ armorClass: 15, hitPoints: 7 }], {}, undefined],               // lightweight row, no name key
            [[{ name: '', armorClass: 15 }], { name: '' }, ''],                // empty string is not identity
        ];
        for (const [campaignNpcs, creature] of misses) {
            await makeHandler(campaignNpcs)(creature);
        }

        expect(npcToMonsterFormat).not.toHaveBeenCalled();
        expect(setViewingMonster).not.toHaveBeenCalled();
        expect(setViewingMonsterCreatureName).not.toHaveBeenCalled();
        expect(loadMonsters).not.toHaveBeenCalled(); // real matchers: no runtimeCreature, none ran
        // Reached attribution: every miss fell through the chain (no early return) …
        expect(getCombatSummary).toHaveBeenCalledTimes(misses.length);
        // … with exactly one fallback lookup each, in order, keyed on the raw clicked bytes.
        expect(getMonsterData.mock.calls.map(call => call[0])).toEqual(misses.map(m => m[2]));
    });
});