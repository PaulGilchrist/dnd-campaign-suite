// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-069 wiring lane ONLY: handleCreatureHpChange → breakHypnoticPatternOnDamage.
// Rules lock — public/data/spells.json "hypnotic-pattern" (verbatim): "The spell ends
// for an affected creature if it takes any damage." A GM HP-input reduction is
// adjudicated damage (createCreatureHandlers.js `if (delta < 0 && !isMaxEdit)`); this
// lane pins which commits wake the break call, and with what args — nothing else.
// Owned by sibling lanes (do NOT duplicate here):
//   - hypnoticPatternService.test.js — break internals (per-creature charm/targetEffect release, logging)
//   - applyDamage.hypnotic-break.test.js — pipeline damage wake
//   - createCreatureHandlers.test.jsx — per-lane HP store writes, death-save resets, max-edit
//     persistence; createCreatureHandlers.hp-clamp.test.js — clamps + hp_change audit shape
//     + delta-0 zero-writes (zero writes AND zero log — took the law 2026-12-12)
// Mock set bisected to the four modules this path actually reaches (the former
// savePrompt/initiativeService/thiefsReflexes/summonedCreature factories are never
// touched by handleCreatureHpChange lanes without a 0-crossing or spawn).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { breakHypnoticPatternOnDamage } from '../../services/rules/features/hypnoticPatternService.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({
    breakHypnoticPatternOnDamage: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

const campaignName = 'test-campaign';

function makeHandlers(creatures) {
    const combatSummary = { round: 1, creatures };
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters: [],
        isLocalhost: true,
    });
    return { handlers, combatSummary };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('handleCreatureHpChange — SP-069 hypno damage-break wiring', () => {
    it.each([
        { desc: 'GM HP-input reduction on an NPC card is adjudicated damage', type: 'npc', name: 'Bandit 1', cardHp: 11, committed: 5, storeHp: null, breaks: true },
        // Stale card (1) vs runtime store (82): break on commit 70 proves oldHp is read
        // from currentHitPoints; a card-read regression would see delta +69 = heal.
        { desc: 'player reduction adjudicates oldHp from the runtime store, not the card', type: 'player', name: 'DivinationWizard', cardHp: 1, committed: 70, storeHp: 82, breaks: true },
        { desc: 'heal / revive via HP increase is not damage', type: 'npc', name: 'Bandit 1', cardHp: 5, committed: 11, storeHp: null, breaks: false },
    ])('$desc ⇒ hypno break: $breaks', ({ type, name, cardHp, committed, storeHp, breaks }) => {
        getRuntimeValue.mockImplementation((_key, prop) => (prop === 'currentHitPoints' ? storeHp : null));
        const { handlers } = makeHandlers([{ name, type, currentHp: cardHp, maxHp: 20 }]);

        handlers.handleCreatureHpChange(name, committed);

        if (breaks) {
            expect(breakHypnoticPatternOnDamage).toHaveBeenCalledTimes(1);
            expect(breakHypnoticPatternOnDamage).toHaveBeenCalledWith(name, campaignName);
        } else {
            expect(breakHypnoticPatternOnDamage).not.toHaveBeenCalled();
        }
    });

    it('max-HP edit clamping current down (#854 third arg) is NOT adjudicated damage', () => {
        const { handlers, combatSummary } = makeHandlers([
            { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 20 },
        ]);

        handlers.handleCreatureHpChange('Bandit 1', 7, 7); // max lowered to 7, current clamped to it

        expect(breakHypnoticPatternOnDamage).not.toHaveBeenCalled();
        // liveness: the edit did persist (otherwise "no break" would be vacuous —
        // an early return never reaches the damage branch either)
        expect(combatSummary.creatures[0].maxHp).toBe(7);
        expect(combatSummary.creatures[0].currentHp).toBe(7);
    });
});
