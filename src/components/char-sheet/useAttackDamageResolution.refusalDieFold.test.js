// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// fixpass#332 — die fabrication on no-dice / not-found refusals (the die-fold
// lane's refusal face). The producer is the REAL executeAttackRider chain:
// only the DATA/IO boundaries are mocked (registry fetch, runtime store, log,
// combat context); the defect chain itself — handleAttackRiderManeuverUse →
// executeAttackRider.js → combatSuperiorityUtils.js refusal producers →
// applyRiderDieBonusToFormula → diceRoller → automationExpressions — runs its
// REAL code. The dice/automation seams are WRAPPED (real implementation
// recorded), never replaced — the masked-mock environment (rollExpression /
// evaluateAutoExpression stubbed to undefined/0) is exactly what hid this
// defect from the sibling suites.
// Lane ownership (do not duplicate here): ally-picker gate →
// .maneuveringAlly.test.js; size-gate refusal (MN-015) → .mn015SaveDc.test.js;
// fired-path die-fold → .maneuvers.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

// ── DATA/IO boundary mocks — the defect chain stays REAL ──────────────────
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));

vi.mock('../../services/combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(async () => {}),
}));

vi.mock('../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn(async () => null),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

// Faithful WRAPS: the REAL rollExpression / evaluateAutoExpression run; the
// spies only record which tokens reached the resolver (the chain's legs).
vi.mock('../../services/dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, rollExpression: vi.fn(actual.rollExpression) };
});

vi.mock('../../services/combat/automation/automationService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, evaluateAutoExpression: vi.fn(actual.evaluateAutoExpression) };
});

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { loadManeuvers } from '../../services/ui/dataLoader.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js';

const CHAR = 'TestFighter';
const CAMPAIGN = 'test-campaign';
const ATTACK = { name: 'Longsword', damage: '1d8+3', damageType: 'slashing', weaponType: 'melee' };
// PP103 census: NO producer ever stamped `isMiss` on popupHtmlData — the
// precision gate reads hit/isCrit/isAutoMiss only, so the fixture omits it.
const HIT_CONTEXT = { hit: true, targetName: 'Goblin' };
const CURRENT = { formula: '1d8+3', total: 8, rolls: [5, 3] };

// Real registry rows copied from public/data/2024/maneuvers.json — the producer
// looks maneuvers up by name through getManeuversForRules; these are the exact
// damageBonus shapes the gate reads.
const MANEUVERING_ATTACK = {
    name: 'Maneuvering Attack', actionType: 'attack_rider', trigger: 'weapon_attack_hit',
    effect: 'ally_movement', movement: true, damageBonus: true,
    dieExpression: 'superiority_die', range: '30_ft', duration: 'until_start_of_next_turn',
};
const GOADING_ATTACK = {
    name: 'Goading Attack', actionType: 'attack_rider', trigger: 'weapon_attack_hit',
    saveType: 'WIS', saveAbility: 'WIS', effect: 'goad', conditionInflicted: 'goaded',
    damageBonus: true, dieExpression: 'superiority_die', duration: 'until_end_of_user_next_turn',
};

// Level 5 → getSuperiorityDieSize resolves the d8 FACE (8, levels 1-9): the
// value the fabrication chain writes when no die was ever rolled.
function makeStats() {
    return {
        name: CHAR,
        level: 5,
        rules: '2024',
        proficiency: 3,
        abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 2 }],
        automation: { actions: [], passives: [], specialActions: [] },
    };
}

// Fresh deps per mount — no cross-test bleed of popup/modal/pause state.
function UseAttackDamageResolution(overrides = {}) {
    const playerStats = overrides.playerStats ?? makeStats();
    const setPopupHtml = vi.fn();
    const setModalState = vi.fn();
    const resume = vi.fn(async (_ctx, ref) => { if (ref) ref.current = null; });
    const stashCtx = { hit: true };
    const resumeRef = { current: { pipelineStash: { pipeline: { resume }, ctx: stashCtx }, _pausedStep: 'attackRiderManeuvers' } };
    const api = useAttackDamageResolution({
        playerStats,
        campaignName: CAMPAIGN,
        mapName: null,
        popupHtml: null,
        setPopupHtml,
        rollDamage: vi.fn(),
        buildCtx: vi.fn(),
        buildCtxSync: vi.fn(),
        setModalState,
        _modalState: {},
        setPendingDamage: vi.fn(),
        setTacticalMasterModal: vi.fn(),
        resumeRef,
        ...overrides,
    });
    return { api, playerStats, setPopupHtml, setModalState, resume, stashCtx, resumeRef };
}

// fixpass#332 pins. Pre-fix, BOTH rows fabricated: the gate passed the
// unmarked refusals and the value chain wrote the UNEVALUATED die face
// (level 5 → 8) to attackRiderDieValue + appended ' + 8 [slashing]' to the
// formula, with zero dice rolled/spent — proven empirically on this real
// chain before the gate fix (the masked-mock siblings could not see it).
describe('fixpass#332 — no-dice / not-found refusals never fold a die onto damage', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // Registry holds ONLY Maneuvering Attack: a Goading Attack prompt is a
        // stale/rules-mismatched entry → the producer's not-found branch.
        loadManeuvers.mockResolvedValue([MANEUVERING_ATTACK]);
        // Zero superiority dice in the pool → the producer's no-dice branch.
        getRuntimeValue.mockImplementation((name, key) => (key === 'superiorityDice' ? 0 : null));
        setRuntimeValue.mockImplementation(async () => {});
        getCurrentCombatRound.mockReturnValue(1);
        getCombatContext.mockResolvedValue(null);
    });

    it.each([
        {
            branch: 'no-dice refusal',
            maneuver: MANEUVERING_ATTACK,
            popup: {
                type: 'automation_info',
                name: 'Maneuvering Attack',
                description: 'Maneuvering Attack: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
            },
            // S262 (refusal-row family closure — Class C family extension): the
            // attack-rider press-time exhaustion gate is a genuine Face-D denial —
            // economy exhausted AT PRESS, above every roll/spend seam — and
            // carries the fleet W13=A '<feature-slug>_refused' row before the
            // unchanged popup (executeAttackRider.js:412). The original
            // fixpass#332 "ledger stays silent" pin predates S262 and flips to
            // the strongest form (precedent: the same-function sibling pin in
            // combatSuperiorityAttackRider.test.js + the knowEnemyHandler
            // "Flip the old not-called pin").
            refusalRow: {
                type: 'automation',
                automationType: 'maneuvering_attack_refused',
                reason: 'no_dice_remaining',
                characterName: CHAR,
                abilityName: 'Maneuvering Attack',
                description: 'Maneuvering Attack refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            },
        },
        {
            branch: 'not-found refusal',
            maneuver: GOADING_ATTACK,
            popup: {
                type: 'automation_info',
                name: 'Goading Attack',
                description: 'Maneuver "Goading Attack" not found.',
            },
            // Data-integrity face, not a rules-based denial: buildManeuverNotFoundPopup
            // is a pure popup builder — developer-only data holes stay
            // console-only (refusalLog.js header) — ledger silent.
            refusalRow: null,
        },
    ])('$branch: attackRiderDieValue unwritten, formula untouched, fabrication chain never ran', async ({ maneuver, popup, refusalRow }) => {
        const { api, setPopupHtml, setModalState, resume, stashCtx, resumeRef } = UseAttackDamageResolution();

        const result = await api.handleAttackRiderManeuverUse(maneuver, ATTACK, HIT_CONTEXT, CURRENT);

        // TRUE "no write" pin: the damage fold is byte-identical to the input —
        // no formula append, no total/rolls inflation.
        expect(result).toEqual(CURRENT);
        // The die-fold stash write never happened (and neither did the
        // producer's pool decrement — zero dice spent on a refusal).
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // The fabrication chain never started: neither the non-dice token roll
        // nor the unevaluated-face resolution was ever reached.
        expect(rollExpression).not.toHaveBeenCalled();
        expect(evaluateAutoExpression).not.toHaveBeenCalled();
        // Refusal-row hygiene (S262): the no-dice gate carries exactly ONE
        // fleet W13=A '<feature-slug>_refused' row — nothing spent, so the
        // row's "Nothing spent." claim is honest (the gate sits above every
        // roll/spend seam). The not-found branch stays silent (pure popup).
        if (refusalRow) {
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, { ...refusalRow, timestamp: expect.any(Number) });
        } else {
            expect(addEntry).not.toHaveBeenCalled();
        }
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(popup);
        // The prompt closes and base damage resumes unstranded.
        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });
});