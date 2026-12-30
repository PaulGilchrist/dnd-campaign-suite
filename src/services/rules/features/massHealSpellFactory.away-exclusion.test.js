// bug-mass-heal-picker-includes-away-heroes — spellCast-trigger-lane regression pin.
//
// The sibling auto-resolve lane — massHealSpellFactory.createMassHealSpellTrigger
// (driven by massCureWoundsService.triggerMassCureWounds / triggerSpells.js) —
// picked its lawful targets in selectLawfulTargets with ONLY an undead/construct
// filter + isWithinRange. Because isWithinRange is FAIL-OPEN (owner law: maps
// are optional — an unplaced token always answers in-range), the range seam can
// never exclude an away hero, so a hero marked `away:true` was auto-healed with
// no picker in the loop. This lane pins the same split-party presence gate the
// picker lane (massHealUtils) now carries: the away hero is skipped BEFORE the
// (fail-open) range seam, present heroes and NPCs are unaffected.
//
// The factory is exercised DIRECTLY (createMassHealSpellTrigger) — this is the
// file the fix touched. Mock conventions mirror massCureWoundsService.test.js
// (the comprehensive factory pin); the away-exclusion assertion shape mirrors
// EffectAdder.creatures.test.jsx / MonsterCardModal.target-arm.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks (module boundaries only) ────────────────────────────

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
    hasHealingMaximization: vi.fn(),
    hasHealingMaximizationForTarget: vi.fn(),
    markFortifiedHealthUsed: vi.fn(),
}));

// rangeValidation.js stays REAL (rangeToFeet) but links isDistanceInRange from
// rangeCheck — keep that export live as a pure delegate (massCureWoundsService.test.js idiom).
vi.mock('../combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
    isDistanceInRange: vi.fn((dist, rangeFt) => rangeFt == null || dist == null || dist <= rangeFt),
}));

// ── Imports ────────────────────────────────────────────────────

import { createMassHealSpellTrigger } from './massHealSpellFactory.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget } from '../../combat/automation/automationService.js';
import { isWithinRange } from '../combat/rangeCheck.js';

// ── The factory under test (Mass Cure Wounds config, mirroring massCureWoundsService.js) ──

const trigger = createMassHealSpellTrigger({
    spellName: 'Mass Cure Wounds',
    defaultSlotLevel: 5,
    defaultMaxTargets: 6,
    serviceTag: '[massCureWoundsService]',
    logTag: '[massCureWounds]',
    // postCastSelfHeal intentionally omitted — the blessed-healer rider is a
    // service concern, not this lane's selection law.
});

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

const spell = {
    name: 'Mass Cure Wounds',
    level: 5,
    range: '60 feet',
    heal_at_slot_level: { 5: '5d8 + MOD' },
};

function stats(overrides = {}) {
    return {
        name: 'Cleric',
        hitPoints: 50,
        rules: '5e',
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        spellAbilities: { spellCastingAbility: 'Wisdom', modifier: 4 },
        proficiency: 3,
        level: 8,
        ...overrides,
    };
}

function cs(creatures) {
    return { creatures };
}

// ── Shared world ───────────────────────────────────────────────

beforeEach(() => {
    vi.resetAllMocks();
    // Suppress console noise (no leg in these tests refuses; a stray console.error
    // would be a lane defect, but pinning its absence here is the suite's job,
    // not this selection-law pin's).
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rollExpression.mockReturnValue({ total: 20, rolls: [4, 4, 4, 4, 4] });
    rollExpressionMaximized.mockReturnValue({ total: 40, rolls: [8, 8, 8, 8, 8] });
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    hasHealingMaximization.mockReturnValue(false);
    hasHealingMaximizationForTarget.mockReturnValue(false);
    addEntry.mockReturnValue(Promise.resolve());
    applyHealingToTarget.mockReturnValue({ actualHeal: 20, oldHp: 20, newHp: 40 });
    getRuntimeValue.mockImplementation((entity, key) => {
        if (key === 'hitPoints') return 50;
        if (key === 'currentHitPoints') return 20;
        return null;
    });
    isWithinRange.mockImplementation(async () => true);
});

afterEach(() => {
    vi.restoreAllMocks();
});

// ── Tests ──────────────────────────────────────────────────────

describe('massHealSpellFactory trigger lane — split-party presence gate (isCreaturePresent)', () => {
    // The away hero is skipped BEFORE the (fail-open) range seam: isWithinRange
    // is consulted ONLY for the present hero, and the away hero is never healed
    // or logged. This is the auto-resolve twin of the picker-lane gate.
    it('excludes the AWAY player from the lawful pool — never range-consulted, never healed', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Fighter', type: 'player', maxHp: 1 },
            { name: 'Rogue', type: 'player', maxHp: 1, away: true }, // ← away hero
        ]));

        const result = await trigger(spell, { slotLevel: 5 }, stats(), CAMPAIGN, MAP);

        // Only the present hero is a lawful target.
        expect(result.targets.map(t => t.targetName)).toEqual(['Fighter']);
        // The away hero received no heal write and no hp_change row.
        expect(applyHealingToTarget).not.toHaveBeenCalledWith(expect.anything(), 'Rogue', expect.anything(), CAMPAIGN);
        const logged = addEntry.mock.calls.filter(c => c[1].type === 'hp_change').map(c => c[1].targetName);
        expect(logged).not.toContain('Rogue');
        expect(logged).toContain('Fighter');
        // The presence gate PRECEDES the range seam: isWithinRange is consulted
        // once (the present hero) — the away hero is never range-consulted
        // (a fail-open range check could never exclude it anyway).
        expect(isWithinRange).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'Fighter', 60);
        // No store read for the away hero (excluded before any HP resolution).
        expect(getRuntimeValue).not.toHaveBeenCalledWith('Rogue', expect.anything(), expect.anything());
    });

    // An away-only board leaves ZERO lawful targets — the honest noTargets
    // envelope, zero dice, zero writes.
    it('an away-only board yields { noTargets: true } — zero dice, zero writes', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Rogue', type: 'player', maxHp: 1, away: true },
            { name: 'Druid', type: 'player', maxHp: 1, away: true },
        ]));

        const result = await trigger(spell, { slotLevel: 5 }, stats(), CAMPAIGN, MAP);

        expect(result).toEqual({ noTargets: true });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Control: a present player AND an NPC are both lawful (the away flag is
    // player-only — NPCs are always present) and both heal.
    it('control: present player + NPC are both healed (the gate is player+away-specific)', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Fighter', type: 'player', maxHp: 1 },
            { name: 'Goblin', type: 'npc', maxHp: 7 },
        ]));
        rollExpression.mockReturnValue({ total: 5, rolls: [5] });
        // Entity-aware store: the NPC's current HP sits UNDER its row max (7) so
        // it has headroom (a global currentHitPoints=20 would over-cap the 7-HP
        // row → negative actualHeal → no apply). Fighter resolves its max from
        // the runtime hitPoints bucket (player row), the Goblin from its row max.
        getRuntimeValue.mockImplementation((entity, key) => {
            if (key === 'hitPoints') return 50;
            if (key === 'currentHitPoints') return entity === 'Goblin' ? 2 : 20;
            return null;
        });

        const result = await trigger(spell, { slotLevel: 5 }, stats(), CAMPAIGN, MAP);

        expect(result.targets.map(t => t.targetName)).toEqual(['Fighter', 'Goblin']);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Fighter', 5, CAMPAIGN);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 5, CAMPAIGN);
        expect(isWithinRange).toHaveBeenCalledTimes(2);
    });
});