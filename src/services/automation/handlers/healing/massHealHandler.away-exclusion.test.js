// bug-heal-candidate-builders-include-away-heroes — Mass Heal (lv9) opener-lane regression pin.
//
// massHealHandler.collectAlliesInRange built the Mass Heal (automation type
// 'mass_heal', level 9) candidate list with ONLY a name + undead/construct
// filter, so a hero marked `away:true` (Split Party — removed from the
// encounter) still appeared as a heal candidate in the massHealTarget picker,
// was selectable, and was actually healed. That violates the canonical
// split-party law the target collector getCsAndTargets carries ("Split-party
// law: away PCs hold no slot and are not valid targets") and every other
// target lane enforces (TargetSelect, EffectAdder, AreaEffectTargetModalBase,
// metamagic) via isCreaturePresent.
//
// This lane pins the OPENER (handle() → collectAlliesInRange): the away hero
// must never appear in the picker candidate list (creatureTargets) and is
// never range-consulted — the gate runs BEFORE the fail-open isWithinRange
// seam (owner law: maps are optional, so range can never be what excludes an
// unplaced away token). Present heroes (and NPCs — the flag is player-only)
// are unaffected. It mirrors the landed away-exclusion pins
// massHealUtils.away-exclusion.test.js (picker-lane twin) and
// massHealSpellFactory.away-exclusion.test.js (trigger-lane twin), commit
// 1c2006bc6.
//
// Harness conventions mirrored from massHealHandler.test.js (the sole lane
// for this handler): bare vi.fn factories with ALL defaults re-seeded in
// beforeEach after resetAllMocks.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
    markFortifiedHealthUsed: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './massHealHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { resolveHealingBonusesWithDetails } from '../../../combat/automation/automationService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

const casterStats = {
    name: 'Cleric',
    hitPoints: 50,
    proficiency: 3,
    level: 10,
};

const baseAction = {
    name: 'Mass Heal',
    spell: { name: 'Mass Heal', level: 9, heal_at_slot_level: { '9': '700' } },
    automation: { type: 'mass_heal' },
};

function makeCombatSummary(creatures) {
    return {
        players: [{ name: 'Cleric', gridX: 1, gridY: 1 }],
        creatures,
    };
}

// ── Shared world (re-seeded before every test) ──────────────────

beforeEach(() => {
    vi.resetAllMocks();
    getCombatContext.mockResolvedValue(makeCombatSummary([]));
    getAllyList.mockReturnValue([]);
    isWithinRange.mockResolvedValue(true);
    rangeToFeet.mockImplementation(range => (range === '100 feet' ? 100 : 60));
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    addEntry.mockResolvedValue(undefined);
});

// ── Tests ──────────────────────────────────────────────────────

describe('massHealHandler opener lane — split-party presence gate (isCreaturePresent)', () => {
    // The ally list still NAMES the away hero (relationships do not vanish
    // with presence), but the opener must never list them as a picker
    // candidate. This is the exact face the pre-fix lane shipped: the away
    // hero was a selectable checkbox in the massHealTarget modal.
    it('modal candidates exclude the AWAY player and keep every present hero (player + npc)', async () => {
        getCombatContext.mockResolvedValue(makeCombatSummary([
            { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
            { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player', away: true }, // ← away hero
            { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
            { name: 'Wizard', maxHp: 25, currentHp: 15, type: 'player' },
        ]));
        getAllyList.mockReturnValue(['Fighter', 'Rogue', 'Barbarian', 'Wizard']);

        const result = await handle(baseAction, casterStats, campaignName, null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('massHealTarget');
        // The away hero holds no slot and is not a valid target — never a candidate.
        expect(result.payload.creatureTargets).not.toContain('Rogue');
        // Present heroes (player + npc) are unaffected.
        expect(result.payload.creatureTargets).toEqual(['Fighter', 'Barbarian', 'Wizard']);
        // The presence gate PRECEDES the range seam: the away hero is never
        // range-consulted (a fail-open range check could never exclude it
        // anyway) — surviving probes run in ally-list order at 60 ft.
        expect(isWithinRange.mock.calls).toEqual([
            ['Cleric', 'Fighter', 60],
            ['Cleric', 'Barbarian', 60],
            ['Cleric', 'Wizard', 60],
        ]);
    });

    // An away-only ally list leaves ZERO valid targets — the honest no-allies
    // popup, zero range probes, zero writes.
    it('an away-only ally list yields the no-allies popup (no valid candidates)', async () => {
        getCombatContext.mockResolvedValue(makeCombatSummary([
            { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player', away: true },
            { name: 'Druid', maxHp: 35, currentHp: 10, type: 'player', away: true },
        ]));
        getAllyList.mockReturnValue(['Rogue', 'Druid']);

        const result = await handle(baseAction, casterStats, campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Mass Heal', description: 'Mass Heal: No allies within range.' },
        });
        expect(isWithinRange).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Control: a present player (away:false) and an npc are BOTH kept — the
    // gate excludes only away===true player rows, never a healthy present face.
    it('control: away:false player and npc rows are kept (the gate is player+away-specific)', async () => {
        getCombatContext.mockResolvedValue(makeCombatSummary([
            { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player', away: false },
            { name: 'Goblin', maxHp: 7, currentHp: 7, type: 'npc' },
        ]));
        getAllyList.mockReturnValue(['Fighter', 'Goblin']);

        const result = await handle(baseAction, casterStats, campaignName, null);

        expect(result.type).toBe('modal');
        expect(result.payload.creatureTargets).toEqual(['Fighter', 'Goblin']);
    });
});