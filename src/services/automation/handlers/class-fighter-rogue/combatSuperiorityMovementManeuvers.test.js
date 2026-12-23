// @maintained-by-ai 2026-10-15: 2026-10-15
// executeActionManeuvers.js — executeMovementManeuver lane (the ONLY lane for the
// movement executor: Bait and Switch modal building on the executeActionManeuvers side,
// the unknown-movement-effect popup fallback, and the pre-roll dice gates).
// The executeManeuver.js baitAndSwitchChoice twin is pinned in
// combatSuperiorityHandlerManeuver-modals.test.js; the confirm side of this modal
// (executeBaitAndSwitchChoice) is owned by combatSuperiorityChoices.test.js.
// Source dup flags (continuation only, NOT fixed here): buildRallyModal /
// buildBaitAndSwitchModal twins in executeManeuver.js vs executeActionManeuvers.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeMovementManeuver } from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../../services/ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        { name: 'Bait and Switch', effect: 'ac_bonus_and_swap', actionType: 'movement' },
        { name: 'Roving Strike', effect: 'move_and_attack', actionType: 'movement' },
        // fixpass #1281 (S245): the 5e Evasive Footwork row — the 2014 mechanic
        // (movement-attached AC bonus, NO Disengage; the 2024 ac_bonus_disengage
        // twin is a different bonus-action mechanic owned by other lanes).
        { name: 'Evasive Footwork', effect: 'ac_bonus_while_moving', actionType: 'movement', dieExpression: 'superiority_die' },
    ]),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 4 }),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => {
        if (expr === 'superiority_die') return 8;
        if (expr === '1d6') return 6;
        return expr;
    }),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 5),
    rangeToFeet: vi.fn((range) => {
        if (range === '5_ft') return 5;
        if (range === '8_ft') return 8;
        return 5;
    }),
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 2 },
        { name: 'CON', bonus: 1 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 0 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 5,
    rules: '2024',
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

// Routes runtime reads by 'Name.key'; superiority Dice defaults to 4.
const mockRuntime = (overrides = {}) => {
    getRuntimeValue.mockImplementation((name, key) => {
        const routed = overrides[`${name}.${key}`];
        if (routed !== undefined) return routed;
        if (key === 'superiorityDice') return 4;
        return undefined;
    });
};

// ── executeMovementManeuver ──────────────────────────────────────────────

describe('executeMovementManeuver', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    // ── ac_bonus_and_swap → baitAndSwitchChoice modal (picker deferred to choices lane)

    it('builds baitAndSwitchChoice modal with self + ally options — ZERO spend at open (W10(a): the face + spend intent transport to confirm)', async () => {
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'TestFighter' }, { name: 'Ally1' }],
        });

        const result = await executeMovementManeuver(
            { name: 'Bait and Switch', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Bait and Switch'
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('baitAndSwitchChoice');
        expect(result.payload.dieValue).toBe(4);
        expect(result.payload.maneuverName).toBe('Bait and Switch');
        expect(result.payload.campaignName).toBe('test-campaign');
        expect(result.payload.options).toEqual([
            { label: 'Myself (TestFighter)', value: 'TestFighter' },
            { label: 'Ally1', value: 'Ally1' },
        ]);
        expect(result.payload.description).toBe('<b>Bait and Switch</b><br/>Rolled d8 for 4. You or an ally gains +4 AC until the start of your next turn.');
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].abilityName).toBe('Bait and Switch');
        // #26 honesty (owner ruling 2026-12-20 W-LOGFAMILY, the #866 precedent):
        // the OPEN row carries NO declarative effect claim — the row flushes
        // while the picker is open, before the maneuver resolves (a cancelled
        // pick gains nothing and spends nothing). The picker-instruction wording
        // mirrors the Commander's Strike open row; the confirm leg's grant row
        // (executeBaitAndSwitchChoice) records what landed.
        expect(result.logEntries[0].description).toBe('Used Bait and Switch. Rolled d8 for 4. Choose yourself or a willing ally to gain +4 AC until the start of your next turn.');
        // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4): the open leg
        // rolls + displays the face but spends NOTHING — a cancelled pick
        // (onSkip is a pure unmount) wastes nothing. The spend intent rides the
        // payload; the picker's confirm leg (spendSuperiorityDieOnConfirm) is
        // the ONE spend leg. AC application / swap belongs to
        // executeBaitAndSwitchChoice (choices lane), not this builder.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.payload.expendedDie).toBe(true);
    });

    it('builds baitAndSwitchChoice with self-only options when no allies are in combat', async () => {
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'TestFighter' }],
        });

        const result = await executeMovementManeuver(
            { name: 'Bait and Switch', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Bait and Switch'
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('baitAndSwitchChoice');
        expect(result.payload.options).toHaveLength(1);
        expect(result.payload.options[0]).toEqual({ label: 'Myself (TestFighter)', value: 'TestFighter' });
    });

    // ── unknown movement effect → automation_info popup fallback (Roving Strike)

    it('returns automation_info popup with AC wording tail for a movement effect with no modal branch', async () => {
        const result = await executeMovementManeuver(
            { name: 'Roving Strike', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Roving Strike'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Roving Strike');
        expect(result.payload.description).toBe('<b>Roving Strike</b><br/>Rolled d8 for 4. You or the ally gains +4 AC until the start of your next turn.');
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].description).toBe('Used Roving Strike. Rolled d8 for 4. You or the ally gains +4 AC until the start of your next turn.');
        // The popup fallback still rolls and pays for the maneuver.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
    });

    // ── S245 (#1281): 2014 Evasive Footwork (ac_bonus_while_moving) ────────
    // BOOK: "When you move, you can expend one superiority die, rolling the die
    // and adding the number rolled to your AC until you stop moving." The AC
    // bonus rides the app's canonical temporary-AC surface (the baitAndSwitch
    // trio) + the creature-anchored bait_and_switch_clear clock (the holder's
    // next turn start — the shortest observable automatic seam; the book's
    // "until you stop moving" boundary is GM-observed, no app observer). The
    // 2024 ac_bonus_disengage twin is a DIFFERENT mechanic (bonus action +
    // Disengage) — the CONTRAST pins below assert neither belongs here.

    it('S245: Evasive Footwork stamps the AC trio (source = the maneuver) + the creature-anchored clear clock, spends the die, and claims the BOOK duration wording', async () => {
        const result = await executeMovementManeuver(
            { name: 'Evasive Footwork', automation: { type: 'combat_superiority_movement', maneuverName: 'Evasive Footwork' } },
            makePlayerStats(),
            'test-campaign',
            'Evasive Footwork'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Evasive Footwork');
        // Book-true duration wording (the app's clock envelope is documented
        // on the executor leg + the fixpass record — the copy carries the BOOK).
        expect(result.payload.description).toBe('<b>Evasive Footwork</b><br/>Rolled d8 for 4. You add 4 to your AC until you stop moving.');

        // Face 1 — the canonical AC-bonus surface: the trio stamped with the
        // ROLLED face and the maneuver as the display source (the CharSummary
        // AC badge renders "(+4 from Evasive Footwork)" from baitAndSwitchSource).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchBonus', 4, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchSource', 'Evasive Footwork', 'test-campaign');

        // Face 2 — the single clear clock: bait_and_switch_clear, creature-
        // anchored on the HOLDER (byte-shape of the Bait and Switch 2024 leg —
        // the same surface, the same canonical clock).
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'TestFighter',
            effects: [{ type: 'bait_and_switch_clear' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
        expect(addExpiration).toHaveBeenCalledTimes(1);

        // Face 3 — the die economy: rolled + spent at handle time (not a
        // picker effect — the W10(a) deferral is the ac_bonus_and_swap picker).
        expect(rollExpression).toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');

        // Face 4 — the honest log row: the rolled face + the AC claim.
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].characterName).toBe('TestFighter');
        expect(result.logEntries[0].abilityName).toBe('Evasive Footwork');
        expect(result.logEntries[0].description).toBe('Used Evasive Footwork. Rolled d8 for 4. TestFighter adds 4 to their AC until they stop moving.');
    });

    it('S245 CONTRAST: Evasive Footwork stamps NO Disengage event/state and NO targetEffects row — the 2014 movement mechanic is not the 2024 ac_bonus_disengage twin', async () => {
        const result = await executeMovementManeuver(
            { name: 'Evasive Footwork', automation: { type: 'combat_superiority_movement', maneuverName: 'Evasive Footwork' } },
            makePlayerStats(),
            'test-campaign',
            'Evasive Footwork'
        );

        // The 2024 leg stamps the Disengage-action EVENT (campaign
        // lastDisengageAction — stampDisengageActionEvent) + the self
        // no_opportunity_attacks te + its remove_target_effect clock. NONE of
        // that belongs to the 2014 movement mechanic ("When you move…" — no
        // Disengage action in the book text). A mutant that copies the 2024
        // leg's stamps into this branch fails here.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastDisengageAction', expect.anything(), 'test-campaign');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'test-campaign');
        // The only expiration armed is the single trio-clear clock.
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0].effects).toStrictEqual([{ type: 'bait_and_switch_clear' }]);
        expect(result.payload.description).not.toContain('Disengage');
    });

    // ── pre-roll gates: refuse without rolling or spending (no-side-effect guards)

    it('returns maneuver-not-found popup before any roll or expenditure', async () => {
        const result = await executeMovementManeuver(
            { name: 'Nonexistent Maneuver', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Nonexistent Maneuver'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe('Maneuver "Nonexistent Maneuver" not found.');
        expect(result.logEntries).toBeUndefined();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns no-dice-remaining popup before any roll or expenditure', async () => {
        mockRuntime({ 'TestFighter.superiorityDice': 0 });

        const result = await executeMovementManeuver(
            { name: 'Bait and Switch', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Bait and Switch'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe('Bait and Switch: No Superiority Dice remaining. Recharges on a Short or Long Rest.');
        expect(result.logEntries).toBeUndefined();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S262 (refusal-row family closure): the press-time exhaustion gate is a
        // genuine Face-D denial (before the roll/spend) — it now carries the
        // fleet W13=A row (token 'no_dice_remaining' REUSED from the maneuver
        // lane's confirm-spend twin). The popup carries no logEntries, so the
        // row is the direct addEntry call.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'bait_and_switch_refused',
            reason: 'no_dice_remaining',
            characterName: 'TestFighter',
            abilityName: 'Bait and Switch',
            description: 'Bait and Switch refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });
});
