// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Canonical pause-state matrix for the resolveAttackDamage seam (applyPauseState):
// which _modalType pause stashes WHAT — byte-exact stash shapes with key sets
// pinned (distinguishing key-absent from stashed-undefined). Invariants pinned
// for EVERY pause: pipeline.resume is never called, runtime store is never
// written, and the pause persists after task flush (prompts wait indefinitely —
// no auto-resolve timers, per no-game-timers policy).
// Consumer lanes own completion effects and are not restated here:
// ctxOverrides.test.js (invocation contract), maneuvers.test.js,
// cunningStrikeResume.test.js /
// tacticalMaster.test.js / shieldBashResume.test.js / stalkersFlurryResume.test.js
// (resume + roll payloads), automations.test.jsx (real-pipeline divineFury).
// The resume-family files explicitly delegate the pause-ENTRY matrix to THIS
// file (shieldBashResume.test.js:11, tacticalMaster.test.js:13,
// cantripTempHpResume.test.js:15) — one row per applyPauseState branch lives
// here; do not duplicate branch coverage back into them.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';
import { buildPipelineForAction } from '../../services/combat/steps/index.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Mock surface = the hook's DIRECT imports that need stubbing. steps/index is
// mocked wholesale, so its transitive subtree (buffToggle, applyDamage, attackCalc,
// damageUtils consumers) never loads. The remaining direct imports (savePrompt,
// elementalStrikesHandler, automationExpressions, critFormulaStamp, combatData,
// DiceRollResult.computed, persistConvertedAttackHit) are light leaves that load
// for real — mocking them is dead weight (the automationService mock was exactly
// that — not imported by the hook or any loaded leaf — and was removed 2026-12-24).
// The diceRoller factory carries BOTH roll exports the hook imports (:42) for
// mock-surface completeness.
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    // The hook imports BOTH roll exports (:42); the factory must carry both or
    // any future access to rollExpressionDoubled through this seam throws the
    // vitest missing-export error. These tests never roll the rider die, so the
    // fn stays unused — the export exists for mock-surface completeness.
    rollExpressionDoubled: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    executeAttackRiderManeuver: vi.fn(),
    applyManeuveringAllyGrant: vi.fn(),
}));

// B4-8 (2026-12-20) mock-completeness repair (cantripPicker template) — the seam's
// executeActionManeuvers import (B4-4b spend-on-confirm) transitively loads
// combatSuperiorityUtils → applyDamage → sleepService → automation/index, which
// reads `handle` off the combatSuperiorityHandler mock above (absent → vitest
// collection error). This test never confirms a Maneuvering Attack
// (spendSuperityDieOnConfirm), so the chain-root module is mocked at the boundary.
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
    spendSuperityDieOnConfirm: vi.fn(),
}));

// #38 (2026-12-21) mock-completeness repair — the seam's applyMasteryEffect import
// (weaponMasteryHandler.js — the tacticalMaster confirm lane, #38 resume-wiring)
// transitively loads executeManeuver → applyDamage → sleepService → automation/index,
// which reads `handle` off the combatSuperiorityHandler mock above (absent → vitest
// collection error). These tests never apply a mastery effect, so the chain-root
// module is mocked at the boundary (the executeActionManeuvers repair's twin; the
// cunningStrikeResume weaponMasteryHandler mock is the committed template).
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
    applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));
vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const ATTACK = { name: 'Longsword', damage: '1d8+3', damageType: 'slashing' };

const PLAYER_STATS = {
    name: 'TestFighter',
    level: 5,
    abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 2 }],
    proficiency: 3,
    class: { name: 'Barbarian', class_levels: [{ level: 5, rage_damage: 2 }] },
    automation: { actions: [], passives: [] },
};

const EMPOWERED_MOD = { name: 'Empowered Strikes', type: 'damage_type_modifier', trigger: 'unarmed_strike_hit' };

// fixpass#391: verbatim disk-row shape (2024 feats.json Unarmed Fighting →
// Enhanced Unarmed Strike) — the rider row the damageTypeModifiers step carries
// on its modal pause's data return.
const UNARMED_FIGHTING_RIDER = {
    name: 'Unarmed Fighting',
    type: 'attack_rider',
    trigger: 'unarmed_strike_hit',
    weaponTypes: ['unarmed'],
    chooseOne: true,
    maxEffects: 2,
    options: [
        { name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'Bludgeoning' },
        { name: '1d8 Damage (No Weapons)', effect: 'damage_bonus', damageExpression: '1d8 + STR modifier', damageType: 'Bludgeoning' },
    ],
};

// Builds deps + a fake pipeline whose run() ends paused with `pause` merged
// onto resumeRef.current (exactly how a real pausing step leaves the seam).
// PascalCase: factory calls the use* hook (react-hooks/rules-of-hooks).
function FakeResolution(pause) {
    const pipeline = { resume: vi.fn() };
    pipeline.run = vi.fn(async (_event, _ctx, ref) => {
        if (pause) ref.current = { ...pause, pipelineStash: { pipeline, ctx: {} } };
    });
    buildPipelineForAction.mockReturnValue(pipeline);

    const deps = {
        playerStats: PLAYER_STATS,
        campaignName: 'test-campaign',
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage: vi.fn(),
        buildCtx: vi.fn(() => Promise.resolve({ targetName: 'Goblin' })),
        buildCtxSync: vi.fn(() => Promise.resolve({ targetName: 'Goblin' })),
        setModalState: vi.fn(),
        setPendingDamage: vi.fn(),
        setTacticalMasterModal: vi.fn(),
        resumeRef: { current: null },
    };
    const hook = useAttackDamageResolution(deps);
    return { ...hook, deps, pipeline, resumeRef: deps.resumeRef };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('useAttackDamageResolution — paused-state matrix at the resolve seam', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    // One row per applyPauseState branch + containment rows. pendingStash is
    // pinned byte-exact: toEqual for values, exact ownKeys to distinguish
    // stashed-undefined (damageTypeChoice's oncePerTurnKey/_damageTypeModifier)
    // from key-absent (divineFury stash) — toEqual alone erases that line.
    it.each([
        {
            scenario: 'damageTypeChoice stashes full damage + oncePerTurnKey (keys present, _damageTypeModifier/_attackRider undefined)',
            pause: {
                _pausedStep: 'damageTypeChoice',
                _modalType: 'damageTypeChoice',
                _modalProps: { options: ['fire', 'cold'], featureName: 'Elemental Weapon' },
                attack: ATTACK,
                formula: '1d8+3 + 2d6',
                total: 12,
                rolls: [5, 3, 4],
                modifier: 3,
                bonusExpr: '2d6',
                bonusTotal: 6,
                bonusRolls: [4, 2],
                _weaponHitOnceKey: '_ElementalWeapon_usedRound',
                _damageTypeModifier: undefined,
            },
            modalKey: 'damageTypeChoice',
            pendingStash: {
                attack: ATTACK,
                formula: '1d8+3 + 2d6',
                total: 12,
                rolls: [5, 3, 4],
                modifier: 3,
                bonusExpr: '2d6',
                bonusTotal: 6,
                bonusRolls: [4, 2],
                oncePerTurnKey: '_ElementalWeapon_usedRound',
                _damageTypeModifier: undefined,
                _attackRider: undefined,
                // Owner ruling 2026-12-19 [10]: isCrit is stashed on EVERY
                // damageTypeChoice pause (stashed-undefined discipline — this
                // fixture's pause carries no crit).
                isCrit: undefined,
                // B3 (fixpass#1137): _elementalStrikes is stashed on EVERY
                // damageTypeChoice pause (same stashed-undefined discipline —
                // this fixture's pause is not an EA strike).
                _elementalStrikes: undefined,
            },
        },
        {
            scenario: 'damageTypeChoice via damageTypeModifiers step passes _damageTypeModifier through byte-exact (applyPauseState branches on _modalType, not _pausedStep)',
            pause: {
                _pausedStep: 'damageTypeModifiers',
                _modalType: 'damageTypeChoice',
                _modalProps: { title: 'Empowered Strikes — Damage Type', types: ['Force', 'Bludgeoning'] },
                attack: { name: 'Unarmed Strike', damage: '1d12+3', damageType: 'bludgeoning' },
                formula: '1d12+3',
                total: 10,
                rolls: [7],
                modifier: 3,
                _damageTypeModifier: EMPOWERED_MOD,
            },
            modalKey: 'damageTypeChoice',
            pendingStash: {
                attack: { name: 'Unarmed Strike', damage: '1d12+3', damageType: 'bludgeoning' },
                formula: '1d12+3',
                total: 10,
                rolls: [7],
                modifier: 3,
                bonusExpr: undefined,
                bonusTotal: undefined,
                bonusRolls: undefined,
                oncePerTurnKey: undefined,
                _damageTypeModifier: EMPOWERED_MOD,
                _attackRider: undefined,
                isCrit: undefined,
                _elementalStrikes: undefined,
            },
        },
        {
            // fixpass#391: the rider pause carries _attackRider byte-exact — the
            // wiring the pre-pipeline lane had and the Phase-1 migration dropped.
            // pendingDamage._attackRider is the routing key InlineChoiceModals
            // branches on (→ handleEnhancedUnarmedChoice); pre-fix the data-less
            // pause left it absent and clicks fell to the generic '+ undefined' face.
            // Owner ruling 2026-12-19 [10]: the rider pause ALSO carries the
            // attack's crit flag (the pipeline snapshot stamps isCrit on every
            // pause) — handleEnhancedUnarmedChoice crit-doubles the rider die
            // from pendingDamage.isCrit; pinned here as the true face.
            scenario: 'damageTypeChoice via the unarmed rider step carries _attackRider byte-exact AND the crit flag (fixpass#391 pause→click route + ruling [10] crit carry)',
            pause: {
                _pausedStep: 'damageTypeModifiers',
                _modalType: 'damageTypeChoice',
                _modalProps: { title: 'Unarmed Fighting — Enhanced Unarmed Strike', types: ['1d6 Damage', '1d8 Damage (No Weapons)'] },
                attack: { name: 'Unarmed Strike', damage: '1d4', damageType: 'bludgeoning' },
                formula: '1d4',
                total: 4,
                rolls: [4],
                modifier: 3,
                _attackRider: UNARMED_FIGHTING_RIDER,
                isCrit: true,
            },
            modalKey: 'damageTypeChoice',
            pendingStash: {
                attack: { name: 'Unarmed Strike', damage: '1d4', damageType: 'bludgeoning' },
                formula: '1d4',
                total: 4,
                rolls: [4],
                modifier: 3,
                bonusExpr: undefined,
                bonusTotal: undefined,
                bonusRolls: undefined,
                oncePerTurnKey: undefined,
                _damageTypeModifier: undefined,
                _attackRider: UNARMED_FIGHTING_RIDER,
                isCrit: true,
                _elementalStrikes: undefined,
            },
        },
        {
            scenario: 'divineFury stashes damage but its stash key-set excludes oncePerTurnKey/_damageTypeModifier (distinct from damageTypeChoice)',
            pause: {
                _pausedStep: 'divineFury',
                _modalType: 'divineFury',
                _modalProps: { options: ['fire', 'cold'], featureName: 'Divine Fury' },
                attack: ATTACK,
                formula: '1d8+3 + 2d6',
                total: 12,
                rolls: [5, 3, 4],
                modifier: 3,
                bonusExpr: '2d6',
                bonusTotal: 6,
                bonusRolls: [4, 2],
                _weaponHitOnceKey: '_shouldNotLeakIntoStash',
                _damageTypeModifier: EMPOWERED_MOD,
            },
            modalKey: 'divineFuryChoice',
            pendingStash: {
                attack: ATTACK,
                formula: '1d8+3 + 2d6',
                total: 12,
                rolls: [5, 3, 4],
                modifier: 3,
                bonusExpr: '2d6',
                bonusTotal: 6,
                bonusRolls: [4, 2],
            },
        },
        {
            scenario: 'secondaryTarget opens the chooser modal only — damage never enters pendingDamage',
            pause: {
                _pausedStep: 'secondaryTarget',
                _modalType: 'secondaryTarget',
                _modalProps: { title: 'Choose Target', targets: ['Orc', 'Goblin'] },
            },
            modalKey: 'secondaryTargetModal',
            pendingStash: null,
        },
        {
            scenario: 'shieldBash opens shieldBashModal only (seam-level; resume payload owned by shieldBashResume.test.js)',
            pause: {
                _pausedStep: 'shieldBash',
                _modalType: 'shieldBash',
                _modalProps: { title: 'Shield Bash', damageExpression: '1d6' },
            },
            modalKey: 'shieldBashModal',
            pendingStash: null,
        },
        {
            scenario: 'tacticalMaster routes through the synced setter with exact props (WM-003), never setModalState or runtime writes',
            pause: {
                _pausedStep: 'tacticalMaster',
                _modalType: 'tacticalMaster',
                _modalProps: { title: 'Tactical Choice', options: ['attack', 'defend'] },
            },
            modalKey: null,
            tacticalMasterProps: { title: 'Tactical Choice', options: ['attack', 'defend'] },
            pendingStash: null,
        },
        {
            scenario: 'cunningStrike is silent at the seam — the step opened attackRiderModal itself; hook stashes nothing (resume completion pinned in cunningStrikeResume.test.js)',
            pause: {
                _pausedStep: 'cunningStrike',
                _modalType: 'cunningStrike',
                _modalProps: { targetName: 'Goblin' },
            },
            modalKey: null,
            pendingStash: null,
        },
        {
            scenario: 'unknown _modalType pauses stay silent — new pause types must not leak into the wrong modal',
            pause: {
                _pausedStep: 'mysteryStep',
                _modalType: 'mysteryModal',
                _modalProps: { anything: true },
            },
            modalKey: null,
            pendingStash: null,
        },
    ])('$scenario', async ({ pause, modalKey, tacticalMasterProps, pendingStash }) => {
        const { resolveAttackDamage, deps, pipeline, resumeRef } = FakeResolution(pause);

        await resolveAttackDamage(ATTACK);
        await tick(); // flush any deferred side effects — there must be none

        // Modal lane: exactly one exact-payload open, or total silence.
        if (modalKey) {
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ [modalKey]: pause._modalProps });
        } else {
            expect(deps.setModalState).not.toHaveBeenCalled();
        }
        if (tacticalMasterProps) {
            expect(deps.setTacticalMasterModal).toHaveBeenCalledTimes(1);
            expect(deps.setTacticalMasterModal).toHaveBeenCalledWith(tacticalMasterProps);
        } else {
            expect(deps.setTacticalMasterModal).not.toHaveBeenCalled();
        }

        // Damage stash: byte-exact full object + exact key set (stashed
        // undefined vs key-absent), or never stashed at all.
        if (pendingStash) {
            expect(deps.setPendingDamage).toHaveBeenCalledTimes(1);
            const stash = deps.setPendingDamage.mock.calls[0][0];
            expect(stash).toEqual(pendingStash);
            expect(Object.keys(stash).sort()).toEqual(Object.keys(pendingStash).sort());
        } else {
            expect(deps.setPendingDamage).not.toHaveBeenCalled();
        }

        // Universal pause invariants.
        expect(pipeline.resume).not.toHaveBeenCalled(); // never auto-resume
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no runtime-store writes at the seam
        expect(resumeRef.current?._pausedStep).toBe(pause._pausedStep); // still paused — prompt waits indefinitely
    });

    it('a pipeline that completes without pausing opens no modal, stashes no damage, and leaves no pause marker', async () => {
        const { resolveAttackDamage, deps, pipeline, resumeRef } = FakeResolution(null);

        await resolveAttackDamage(ATTACK);
        await tick();

        expect(buildPipelineForAction).toHaveBeenCalledWith(ATTACK, PLAYER_STATS);
        expect(deps.setModalState).not.toHaveBeenCalled();
        expect(deps.setTacticalMasterModal).not.toHaveBeenCalled();
        expect(deps.setPendingDamage).not.toHaveBeenCalled();
        expect(pipeline.resume).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Hook seeds the stash before run; a clean completion leaves it
        // without any _pausedStep, so applyPauseState must not fire.
        expect(resumeRef.current).toEqual({ pipelineStash: { pipeline, ctx: expect.any(Object) } });
        expect(resumeRef.current?._pausedStep).toBeUndefined();
    });
});
