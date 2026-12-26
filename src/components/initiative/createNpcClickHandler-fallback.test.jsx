// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// LANE: createNpcClickHandler.js :57-62 — external getMonsterData fallback ONLY
// ("fallback hit + no-statblock no-op", per the cite map in createNpcClickHandler-early-return.test.jsx:9).
// Cite map (siblings own the rest — do not duplicate here):
//   localhost guard truth table (blocked + obeyed)      → createNpcClickHandler-early-return.test.jsx:4-6
//   npc path / format-null fall-INTO fallback / skips   → createNpcClickHandler-npc-path.test.jsx (:107, :131)
//   wildshape / polymorph / shapechange form handlers    → createNpcClickHandler-{wildshape,polymorph,shapechange}.test.jsx
//   runtime monsterIndex merge path                      → createNpcClickHandler-monster-path.test.jsx
// 2026-12-24 pass: both tests KEPT (this file is the family-designated fallback lane —
//   polymorph.test.jsx:37 cut its own fallback test in favor of test 1 below). Fixed stale
//   source line refs (:40-45 → :57-62) and stated test 1's fixture rationale: the FORMLESS
//   RUNTIME CREATURE PRESENT is the discriminator — a regression that early-returned whenever
//   a runtimeCreature was found turns test 1 red, and no sibling pins that premise (every
//   other fallback-reach test arrives via npc-miss, format-null, or matcher-true-run-false).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNpcClickHandler } from './createNpcClickHandler.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { loadMonsters } from '../../services/ui/dataLoader.js';

vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(() => Promise.resolve(null)),
}));
// Zero-network guard: the real NPC_FORM_HANDLERS are NOT mocked here (the fallback must
// be reached through the genuine chain). Their run() bodies reach the network via
// dataLoader.loadMonsters, so the loader is stubbed empty — no fetch is possible, and a
// fixture that drifts into matching a form handler still lands on the fallback.
vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(() => Promise.resolve([])),
    fetchRaceData: vi.fn(() => Promise.resolve(null)),
}));

describe('createNpcClickHandler - fallback to getMonsterData', () => {
    let handler;
    let setViewingMonster;
    let setViewingMonsterCreatureName;

    beforeEach(() => {
        vi.clearAllMocks();
        setViewingMonster = vi.fn();
        setViewingMonsterCreatureName = vi.fn();
        // No NPC twin in campaignNpcs: this is the custom/combat-only creature
        // lane where the external bestiary lookup is the last resort.
        handler = createNpcClickHandler({
            isLocalhost: true,
            campaignNpcs: [],
            campaignName: 'test-campaign',
            characters: [],
            setViewingMonster,
            setViewingMonsterCreatureName,
        });
    });

    it('opens the popup from getMonsterData for a combat creature with no NPC twin and no form data, exactly once, verbatim', async () => {
        // Runtime creature present but formless: matches() false on every real
        // NPC_FORM_HANDLER (bisect: delete the fallback at :57-62 → red).
        vi.mocked(getCombatSummary).mockReturnValue({
            creatures: [{ name: 'UnknownCreature', type: 'npc' }],
        });
        const fallbackMonster = { index: 'ogre', name: 'Ogre' };
        vi.mocked(getMonsterData).mockResolvedValue(fallbackMonster);

        const result = await handler({ name: 'UnknownCreature' });

        expect(result).toBeUndefined();
        expect(loadMonsters).not.toHaveBeenCalled();
        expect(getMonsterData).toHaveBeenCalledTimes(1);
        expect(getMonsterData).toHaveBeenCalledWith('UnknownCreature');
        expect(setViewingMonster).toHaveBeenCalledTimes(1);
        // The popup receives the fetched monster object verbatim (identity,
        // not a merged/cloned block a form handler would have produced).
        expect(setViewingMonster.mock.calls[0][0]).toBe(fallbackMonster);
        expect(setViewingMonsterCreatureName).toHaveBeenCalledTimes(1);
        expect(setViewingMonsterCreatureName).toHaveBeenCalledWith('UnknownCreature');
    });

    it('is a silent no-op when the external lookup returns no statblock, having reached getMonsterData', async () => {
        // No statblock anywhere: no runtime summary at all, unknown name.
        vi.mocked(getCombatSummary).mockReturnValue(null);
        vi.mocked(getMonsterData).mockResolvedValue(null);

        const result = await handler({ name: 'Ghost' });

        expect(result).toBeUndefined();
        // Reached-and-null (not early-returned): without this the no-popup
        // assertions would pass for the wrong reason.
        expect(getMonsterData).toHaveBeenCalledWith('Ghost');
        expect(setViewingMonster).not.toHaveBeenCalled();
        expect(setViewingMonsterCreatureName).not.toHaveBeenCalled();
    });
});
