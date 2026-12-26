// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-018: executeManeuver (the LIVE pending-prompt executor for Sweeping Attack)
// must open a secondary-target chooser, stash pendingSweepingAttack (RAW combatants),
// and never claim phantom damage on the second creature. The damageType chain's
// second leg reads maneuver.automation?.damageType (the #1150[a]/#1164 disk read
// shape — fixpass#1165/S101), pinned by the authored-face read-shape test below
// (the #1164 authored-fixture lesson).
// Lane seam: this file owns the executeManeuver.js runSweepingAttack chooser/stash/
// payload-name/anti-phantom-damage pins. The no-candidates popup exact string contract lives in
// combatSuperiorityHandlerManeuver-attack.test.js; the confirm-side hit/miss/gate
// pins live in combatSuperiorityUtils.sweeping.test.js; the executeAttackRider.js
// #1106 TWIN producer (same pendingSweepingAttack contract, DIFFERENT source
// module) is pinned in combatSuperiorityAttackRider.test.js — its near-identical
// pins are not duplicates of this file's. Do not absorb any of them here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeManeuver } from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        { name: 'Sweeping Attack', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit', effect: 'secondary_damage', damageBonus: false, dieExpression: 'superiority_die' },
        // fixpass#327: custom-named sibling row — proves the chooser payload
        // carries the maneuver's OWN name end-to-end (PP95 reader contract).
        { name: 'Custom Sweep', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit', effect: 'secondary_damage', damageBonus: false, dieExpression: 'superiority_die' },
        // fixpass#1165 (S101 — the #1164 authored-fixture lesson): a row that
        // authors damageType at the DISK shape (automation.damageType) — the
        // read-shape pin below is the only proof the nested read exists at
        // runSweepingAttack; every other fixture here is typeless (the disk
        // census authors none), so a revert to the retired top-level read
        // would pass all other pins silently.
        { name: 'Sweeping Authored', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit', effect: 'secondary_damage', damageBonus: false, dieExpression: 'superiority_die', automation: { damageType: 'piercing' } },
    ]),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({
        creatures: [
            { name: 'EvasiveFighter', type: 'player', ac: 18 },
            { name: 'Thug 1', type: 'monster', ac: 11 },
            { name: 'Thug 2', type: 'monster', ac: 11 },
        ],
    }),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 12, newHp: 20 })),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 12, rolls: [12] })),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue({ target: { name: 'Thug 1' } }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => (expr === 'superiority_die' ? 12 : expr)),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 10),
    createSaveListener: vi.fn(() => ({ promise: Promise.resolve({ success: false }) })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(async () => null),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const CAMPAIGN = 'test-campaign';

const stats = () => ({
    name: 'EvasiveFighter',
    level: 18,
    rules: '2024',
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
});

// The pipeline-stamped hit row — the census's authored source for the reused
// roll and the original type. The typeless variant is the SAME row minus
// damageType: corrupt-only (the attack pipeline stamps damageType beside the
// roll; maneuvers.json census authors none).
const LAST_ATTACK = { hit: true, damageType: 'slashing', targetName: 'Thug 1', d20Roll: 15, bonus: 7, total: 22 };
const LAST_ATTACK_TYPELESS = { hit: true, targetName: 'Thug 1', d20Roll: 15, bonus: 7, total: 22 };

describe('executeManeuver — MN-018 Sweeping Attack chooser + stash', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'lastAttack') return { ...LAST_ATTACK };
            return undefined;
        });
    });

    it('open leg opens a spend-free conditional chooser carrying the maneuver OWN name — no phantom damage claim', async () => {
        // fixpass#327: the chooser payload must carry the maneuver's OWN name
        // (maneuverName) so handleSweepingAttackConfirm can forward it to
        // executeSweepingAttack — pinned on a CUSTOM-named row so a hardcoded
        // stock name cannot pass.
        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            stats(), CAMPAIGN, 'Custom Sweep'
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.maneuverName).toBe('Custom Sweep');
        // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4): the open leg
        // rolls + displays the face but spends NOTHING — the spend intent rides
        // the payload to the picker's confirm leg (spendSuperiorityDieOnConfirm);
        // a cancelled pick wastes nothing. The open log row makes NO spend
        // claim (it flushes while the picker is open and the die is not yet
        // spent — the #866 Commander's Strike precedent).
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), CAMPAIGN);
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
        // The chooser says "would hit" (conditional), NOT a definitive past-tense
        // claim, and applies NO damage at selection time (the confirm leg's
        // executeSweepingAttack does).
        expect(result.payload.description).toMatch(/would hit/i);
        expect(result.payload.description).toMatch(/Choose a creature within 5 feet/i);
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('stashes pendingSweepingAttack with original roll + raw combatants + real damageType', async () => {
        await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            stats(), CAMPAIGN, 'Sweeping Attack'
        );

        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash).toBeTruthy();
        const pending = stash[2];
        expect(pending.primaryTarget).toBe('Thug 1');
        expect(pending.damageType).toBe('slashing');
        expect(pending.originalTotal).toBe(22);
        // Consumer fallback fields (executeSweepingAttack reconstructs the roll
        // from originalTotal, or originalD20Roll + attackBonus).
        expect(pending.originalD20Roll).toBe(15);
        expect(pending.attackBonus).toBe(7);
        expect(pending.dieValue).toBe(12);
        expect(pending.secondaryTargets.map(t => t.name)).toEqual(['Thug 2']);
        // RAW combatants (no [undefined] — CLA-326 crash lesson)
        expect(pending.secondaryTargets[0].ac).toBe(11);
    });

    it('does not open a chooser or stash pendingSweepingAttack when no creature is within 5 feet', async () => {
        // Thug 2 is a candidate but fails the 5 ft gate — runSweepingAttack must
        // not open the chooser and must not leave phantom pending state behind.
        // The popup itself (exact wording) is pinned by the -attack lane.
        isWithinRange.mockResolvedValueOnce(false);
        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            stats(), CAMPAIGN, 'Sweeping Attack'
        );
        // The gate measures 5 ft FROM the original target to the candidate.
        expect(isWithinRange).toHaveBeenCalledWith('Thug 1', 'Thug 2', 5);
        expect(result.type).toBe('popup');
        expect(result.modalName).toBeUndefined();
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash).toBeFalsy();
    });

    // Class A corrupt-face refusal pin (#1098 attack-lane family, MN-018):
    // lastAttack carries NO damageType and the maneuver row authors none —
    // corrupt-only (the attack pipeline stamps damageType beside the roll;
    // maneuvers.json census: zero damageType authoring). The retired tail
    // `(console.error(...), 'Slashing')` was LOUD-BUT-FABRICATING — it logged
    // the defect and then still fabricated a type into the stash + chooser
    // payload. The guard refuses LOUDLY (console.error + refusal row +
    // popup), ZERO fabricated writes (no stash, no chooser, no damage; the
    // die stays unspent — 'secondary_damage' ∈ PICKER_EFFECTS, spend-on-
    // confirm).
    it('refuses loudly when neither lastAttack nor the maneuver row carries a damageType — no stash, no chooser, no spend', async () => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'lastAttack') return { ...LAST_ATTACK_TYPELESS };
            return undefined;
        });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            stats(), CAMPAIGN, 'Sweeping Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.modalName).toBeUndefined();
        expect(result.payload.description).toContain('damage type could not be resolved');
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash).toBeFalsy();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), CAMPAIGN);
        // The W13=A refusal row landed (logFeatureRefusal → the mocked addEntry).
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'sweeping_attack_refused');
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
        errSpy.mockRestore();
    });

    // fixpass#1165 (S101 — the #1164 authored-fixture lesson): the read-shape
    // pin. A row that authors damageType at the DISK shape
    // (maneuver.automation.damageType) + a TYPELESS lastAttack hit row → the
    // nested read is the chain's resolver → the chooser + stash carry the
    // authored type instead of the loud refusal. Every other fixture in this
    // file is typeless (the disk census authors none), so a revert to the
    // retired top-level read (or a deletion of the leg) would pass all other
    // pins silently — this pin is the only proof the nested read exists at
    // the site (executeManeuver.js runSweepingAttack).
    it('resolves the maneuver automation.damageType leg when lastAttack is typeless (read-shape pin)', async () => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'lastAttack') return { ...LAST_ATTACK_TYPELESS };
            return undefined;
        });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            stats(), CAMPAIGN, 'Sweeping Authored'
        );

        // The nested leg resolved — the authored type rides the chooser + stash.
        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.damageType).toBe('piercing');
        expect(result.payload.description).toContain('12 piercing damage');
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash).toBeTruthy();
        expect(stash[2].damageType).toBe('piercing');
        // No refusal fired — the belt carried the type.
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});