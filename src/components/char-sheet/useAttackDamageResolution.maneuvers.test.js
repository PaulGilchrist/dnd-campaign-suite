// @maintained-by-ai 2026-11-28
// Attack-rider maneuver dispatch lane (Fighter superiority): the hook-side seam
// between resolveAttackDamage's pause, handleAttackRiderManeuverUse/Skip, and the
// rider service — dispatch result shapes, die→damage folding, ledger flush, popup
// passthrough, and pipeline resume/strand semantics.
//
// Lane ownership (do not duplicate here):
// - attackRiderManeuvers step prompt gating (hit/miss channel routing, isMiss:true
//   payload bytes, chooser not-called canaries) → steps/attackRollRiders.test.js
//   (gate census + chooser routing). This file pins only that the hook wires the
//   prompt sink to setModalState verbatim and holds damage back — one channel.
// - Precision miss die consumption + spend-log flush → useAttackDamageResolution.mn014.test.js
// - MN-015 save-DC forwarding + size-gate refusal → .mn015SaveDc.test.js
// - MN-011 Maneuvering Attack ally picker + plain popup passthrough → .maneuveringAlly.test.js
// - Hook-lane converted-hit persisted-record rewrite + its before-the-resume
//   ordering (#788 follow-on, owner ruling 2026-12-19 :1104 — the standalone
//   twin's pins live in .missManeuver.test.js) → the precision section below.
// - Cunning Strike step gates/suppression → steps/attackRollRiders.test.js
// - Cunning Strike variant selection + resume-after-choice → .cunningStrikeResume.test.js
//   EXCEPT the three-variant highest-priority selection driven through the real
//   pipeline, which only this file pins.
// - Pipeline completes without pause → rollDamage → .pausedStates.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(),
    evaluateAutoExpression: vi.fn(),
    hasTwoWeaponFighting: vi.fn(),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getAttackRiderOptions: vi.fn(),
    getAttackRiderOptionsByContext: vi.fn(),
    executeAttackRiderManeuver: vi.fn(),
    applyManeuveringAllyGrant: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../services/automation/common/buffToggle.js';
import { hasTwoWeaponFighting, evaluateAutoExpression } from '../../services/combat/automation/automationService.js';
import { addEntry } from '../../services/ui/logService.js';
import { getAttackRiderOptions, getAttackRiderOptionsByContext, executeAttackRiderManeuver } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';

const CHAR = 'TestFighter';
const CAMPAIGN = 'test-campaign';

const ATTACK = {
    name: 'Longsword', damage: '1d8+3', damageType: 'slashing',
    weaponType: 'melee', properties: [],
};

const mockPlayerStats = {
    name: CHAR,
    level: 5,
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Dexterity', bonus: 2 },
    ],
    proficiency: 3,
    automation: { actions: [], passives: [] },
};

function tick() {
    return new Promise((r) => setTimeout(r, 0));
}

// Fresh deps per mount — no cross-test bleed of popup/modal/pause state.
function UseAttackDamageResolution(overrides = {}) {
    const setPopupHtml = vi.fn();
    const rollDamage = vi.fn();
    const defaultCtx = { targetName: 'Goblin', sneakAttackDice: 0 };
    const buildCtx = vi.fn(() => Promise.resolve(defaultCtx));
    const buildCtxSync = vi.fn(() => Promise.resolve(defaultCtx));
    const setModalState = vi.fn();
    const resumeRef = { current: null };
    const api = useAttackDamageResolution({
        playerStats: mockPlayerStats,
        campaignName: CAMPAIGN,
        mapName: null,
        popupHtml: null,
        setPopupHtml,
        rollDamage,
        buildCtx,
        buildCtxSync,
        setModalState,
        setPendingDamage: vi.fn(),
        resumeRef,
        ...overrides,
    });
    return { api, setPopupHtml, rollDamage, buildCtx, buildCtxSync, setModalState, resumeRef };
}

// A pipeline paused at attackRiderManeuvers with a live stash whose resume is spyable.
function pausedAtManeuvers(hit) {
    const resume = vi.fn(async (_ctx, ref) => { if (ref) ref.current = null; });
    const stashCtx = { hit };
    const resumeRef = {
        current: { pipelineStash: { pipeline: { resume }, ctx: stashCtx }, _pausedStep: 'attackRiderManeuvers' },
    };
    return { resume, stashCtx, resumeRef };
}

describe('useAttackDamageResolution — attack rider maneuver dispatch', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
        rollExpressionDoubled.mockReturnValue({ total: 10, rolls: [5, 5], modifier: 0 });
        evaluateAutoExpression.mockReturnValue(0);
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockReturnValue(undefined);
        getActiveBuffs.mockReturnValue([]);
        hasTwoWeaponFighting.mockReturnValue(false);
        getAttackRiderOptions.mockResolvedValue([]);
        getAttackRiderOptionsByContext.mockResolvedValue([]);
        executeAttackRiderManeuver.mockResolvedValue(undefined);
        getCurrentCombatRound.mockReturnValue(1);
        getCombatContext.mockResolvedValue(null);
    });

    // ── resolveAttackDamage → maneuver prompt seam (real pipeline) ────────

    it('resolveAttackDamage wires the prompt sink to setModalState verbatim and holds damage back', async () => {
        // The hit/miss channel split and the miss payload's isMiss:true bytes are
        // owned by steps/attackRollRiders.test.js — here only ONE channel proves the
        // hook-side wiring (one setter line serves both channels).
        const maneuvers = [{ name: 'Gouging Attack', effect: 'damage_bonus' }];
        getAttackRiderOptions.mockResolvedValue(maneuvers);
        const popupHtml = { hit: true, isCrit: false, targetName: 'Goblin' };
        const { api, setModalState, rollDamage } = UseAttackDamageResolution({ popupHtml });

        await api.resolveAttackDamage(ATTACK);
        await tick();

        expect(setModalState).toHaveBeenCalledWith({
            attackRiderManeuverPrompt: { maneuvers, attack: ATTACK, popupHtml },
        });
        expect(rollDamage).not.toHaveBeenCalled();
    });

    // ── Precision Attack (miss dispatch) — consumed-die math lives in mn014 ─

    // PP103: the fixtures carry the PRODUCER popup shape (buildPopupData —
    // rolls/bonus/targetAc/isCrit/hit; NO isMiss key — no producer ever
    // stamped it, the PP103 falsification). The re-gated precision branch
    // (attackRollRiders.js:34 idiom) reads hit/isCrit/isAutoMiss only.
    it.each([
        {
            branch: 'conversion to a natural-20 crit hit',
            popupData: { hit: false, rolls: [20], bonus: 2, targetAc: 25, isCrit: false },
            dieValue: 4,
            expectedPopup: { hit: true, rolls: [20], bonus: 2, targetAc: 25, isCrit: true, total: 26, isNatural20: true, superiorityDieAdded: 4, originalTotal: 22, originalD20: 20 },
            expectedDescription: 'Precision Attack: Added 4 to the attack roll (20 + 2 + 4 = 26). The attack now hits!',
            shouldResume: true,
        },
        {
            branch: 'still-miss leaves damage stranded for the skip lane',
            popupData: { hit: false, rolls: [8], bonus: 2, targetAc: 20, isCrit: false },
            dieValue: 4,
            expectedPopup: { hit: false, rolls: [8], bonus: 2, targetAc: 20, isCrit: false, total: 14, isNatural20: false, superiorityDieAdded: 4, originalTotal: 10, originalD20: 8 },
            expectedDescription: 'Precision Attack: Added 4 to the attack roll (8 + 2 + 4 = 14). The attack still misses.',
            shouldResume: false,
        },
    ])('Precision Attack dispatch closes the prompt, pops the recalculated popup, and logs on $branch', async ({ popupData, dieValue, expectedPopup, expectedDescription, shouldResume }) => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue, logEntries: [] });
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(false);
        const { api, setModalState, setPopupHtml } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' };

        const result = await api.handleAttackRiderManeuverUse(
            maneuver, ATTACK, popupData,
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        expect(result).toEqual({
            formula: '1d8+3', total: 8, rolls: [5, 3],
            isMissResult: true, hit: expectedPopup.hit, description: expectedDescription,
        });
        expect(setPopupHtml).toHaveBeenCalledWith(expectedPopup);
        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: CHAR,
            name: 'Precision Attack',
            description: expectedDescription,
        });
        // Hit conversion rewires the stash before resuming; a still-miss must not resume.
        if (shouldResume) {
            expect(stashCtx.hit).toBe(true);
            expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        } else {
            expect(stashCtx.hit).toBe(false);
            expect(resume).not.toHaveBeenCalled();
        }
    });

    // ── #788 follow-on (owner ruling 2026-12-19 :1104 — EXTEND Q3 fix 1):
    // the hook-lane converted-hit persisted-record rewrite — the twin shape of
    // .missManeuver.test.js's standalone pins, plus the hook-lane ORDERING leg:
    // the resumed chain's hit-condition gates (the cunningStrike sneak-dice gate
    // + the charger gate — attackRollRiders.js:93/:128) read campaign.lastAttack
    // DURING the resume, and the pipeline never re-stamps it, so the rewrite
    // must land BEFORE the resume.

    it('a hook-lane converted hit rewrites the stale hit:false records with the exact conversion shape BEFORE the pipeline resumes', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 5, logEntries: [] });
        const staleCampaign = { attackerName: CHAR, targetName: 'Goblin', d20: 12, bonus: 3, total: 15, hit: false };
        const staleRoll = { attackerName: CHAR, targetName: 'Goblin', d20: 12, hit: false };
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return staleCampaign;
            if (name === CHAR && key === 'lastAttackRoll') return staleRoll;
            return null;
        });
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(false);
        const { api } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' };

        const result = await api.handleAttackRiderManeuverUse(
            maneuver, ATTACK, { hit: false, rolls: [12], bonus: 3, targetAc: 20, isCrit: false },
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        // 12 + 3 + 5 = 20 = AC → flipped hit → both records rewritten with the
        // exact conversion shape (hit:true + missConverted marker + the converting
        // feature — the original honest d20/total fields stay).
        expect(result.hit).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', {
            ...staleCampaign, hit: true, missConverted: true, convertedBy: 'Precision Attack',
        }, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(CHAR, 'lastAttackRoll', {
            ...staleRoll, hit: true, missConverted: true, convertedBy: 'Precision Attack',
        }, CAMPAIGN);
        // The flip still resumes (the ONLY resume face) —
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        // — and the rewrite lands BEFORE the resume: the resumed chain's gates
        // read the record during it, so a resume-first order would re-create the
        // denial the ruling exists to remove.
        const rewriteOrder = setRuntimeValue.mock.invocationCallOrder[
            setRuntimeValue.mock.calls.findIndex(([bucket, key]) => bucket === 'campaign' && key === 'lastAttack')
        ];
        expect(rewriteOrder).toBeLessThan(resume.mock.invocationCallOrder[0]);
    });

    it('a FAILED hook-lane conversion keeps the standing miss record — no rewrite, no resume', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 3, logEntries: [] });
        // The stale record IS present — the gate must still refuse to launder it
        // (12 + 3 + 3 = 18 < AC 20: the attack still misses, the record stays honest).
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return { attackerName: CHAR, hit: false };
            return undefined;
        });
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(false);
        const { api } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' };

        const result = await api.handleAttackRiderManeuverUse(
            maneuver, ATTACK, { hit: false, rolls: [12], bonus: 3, targetAc: 20, isCrit: false },
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        expect(result.hit).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(resume).not.toHaveBeenCalled();
        expect(stashCtx.hit).toBe(false);
    });

    // ── Popup rider dispatch on hit (goading/brutal family) ───────────────

    const goadingPopup = () => ({
        type: 'popup',
        dieValue: 6,
        payload: { type: 'automation_info', name: 'Goading Attack', description: 'Goading Attack: Rolled d8 for 6. Added 6 to the damage roll.' },
        logEntries: [{ type: 'ability_use', characterName: CHAR, abilityName: 'Goading Attack', description: 'Goading Attack: Rolled d8 for 6. Added 6 to the damage roll.' }],
    });

    it.each([
        {
            branch: 'full roll context rides the die onto the formula',
            current: { formula: '1d8+3', total: 8, rolls: [5, 3] },
            expectedResult: { formula: '1d8+3 + 6 [slashing]', total: 14, rolls: [5, 3, 6] },
        },
        {
            branch: 'MN-009 three-arg prompt (no roll context) still spends the die without crashing',
            current: undefined,
            expectedResult: { formula: null, total: 0, rolls: [] },
        },
    ])('popup rider dispatch $branch: ledger flushes, popup shows, pipeline resumes', async ({ current, expectedResult }) => {
        const result = goadingPopup();
        executeAttackRiderManeuver.mockResolvedValue(result);
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(true);
        const { api, setModalState, setPopupHtml } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Goading Attack', damageBonus: true, dieExpression: 'superiority_die' };

        const call = current === undefined
            ? api.handleAttackRiderManeuverUse(maneuver, ATTACK, { isMiss: false, hit: true, targetName: 'Goblin' })
            : api.handleAttackRiderManeuverUse(maneuver, ATTACK, { isMiss: false, hit: true, targetName: 'Goblin' }, current);
        const resolved = await call;

        expect(resolved).toEqual(expectedResult);
        expect(setRuntimeValue).toHaveBeenCalledWith(CHAR, 'attackRiderDieValue', 6, CAMPAIGN);
        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, result.logEntries[0]);
        expect(setPopupHtml).toHaveBeenCalledWith(result.payload);
        expect(resume).toHaveBeenCalledTimes(1);
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });

    // ── fixpass#1159 (S87) — the die-fold label gate on THIS lane ─────────
    // The retired `|| 'same_as_weapon'` tail FABRICATED the declaration token as
    // the folded maneuver die's formula label whenever the attack row lacked a
    // damageType (corrupt-only: attack rows derive damage_type from equipment.json
    // — #1123 census). #1154 ruled the attackRiderDieValue sticky family a
    // CONTEXT-TYPE source with NO authored legs — both unresolvable faces
    // (absent + declared) refuse loud: zero formula bytes, zero total/rolls
    // mutation, ZERO setRuntimeValue writes (the sticky stays untouched/re-armable,
    // #1148 doctrine). The typed ATTACK pins above are the byte-identity controls.

    it('refuses the die fold on a TYPELESS attack row — byte-identical pass-through, attackRiderDieValue unwritten, loud err', async () => {
        const result = goadingPopup();
        executeAttackRiderManeuver.mockResolvedValue(result);
        const { resumeRef } = pausedAtManeuvers(true);
        const { api } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Goading Attack', damageBonus: true, dieExpression: 'superiority_die' };
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const resolved = await api.handleAttackRiderManeuverUse(
                maneuver,
                { name: 'Longsword', damage: '1d8+3', weaponType: 'melee', properties: [] },
                { isMiss: false, hit: true, targetName: 'Goblin' },
                { formula: '1d8+3', total: 8, rolls: [5, 3] },
            );
            // The fold refused: byte-identical pass-through (no append, no inflation).
            expect(resolved).toEqual({ formula: '1d8+3', total: 8, rolls: [5, 3] });
            // validate-first: the sticky write never happens on a refusal face.
            expect(setRuntimeValue).not.toHaveBeenCalledWith(CHAR, 'attackRiderDieValue', expect.anything(), CAMPAIGN);
            expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
        } finally {
            errSpy.mockRestore();
        }
    });

    it('refuses the die fold on a DECLARED same_as_weapon attack row — no authored legs on this sticky family (#1154), zero writes', async () => {
        // The declared-token face is hand-built-runtime-only (equipment rows never
        // carry the token) — #1154's no-legs ruling applies verbatim: refusal.
        const result = goadingPopup();
        executeAttackRiderManeuver.mockResolvedValue(result);
        const { resumeRef } = pausedAtManeuvers(true);
        const { api } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: 'Goading Attack', damageBonus: true, dieExpression: 'superiority_die' };
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const resolved = await api.handleAttackRiderManeuverUse(
                maneuver,
                { name: 'Longsword', damage: '1d8+3', damageType: 'same_as_weapon', weaponType: 'melee', properties: [] },
                { isMiss: false, hit: true, targetName: 'Goblin' },
                { formula: '1d8+3', total: 8, rolls: [5, 3] },
            );
            expect(resolved).toEqual({ formula: '1d8+3', total: 8, rolls: [5, 3] });
            expect(setRuntimeValue).not.toHaveBeenCalledWith(CHAR, 'attackRiderDieValue', expect.anything(), CAMPAIGN);
            expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
        } finally {
            errSpy.mockRestore();
        }
    });

    // ── Modal-returning rider dispatch ──────────────────────────────────────

    it.each([
        {
            branch: 'sweepingAttackTarget opens the chooser and resumes damage immediately',
            serviceResult: { type: 'modal', modalName: 'sweepingAttackTarget', payload: { title: 'Select Target' } },
            expectedResult: { formula: '1d8+3', total: 8, rolls: [5, 3], chooserOpened: true },
            expectedModalState: { sweepingAttackTargetModal: { title: 'Select Target' } },
            shouldResume: true,
        },
        {
            branch: 'attackRiderOptions opens the option chooser and keeps damage stashed',
            serviceResult: { type: 'modal', modalName: 'attackRiderOptions', payload: { options: ['Option A', 'Option B'] } },
            expectedResult: { formula: '1d8+3', total: 8, rolls: [5, 3], pendingOptions: true },
            expectedModalState: { attackRiderOptionsModal: { options: ['Option A', 'Option B'] } },
            shouldResume: false,
        },
    ])('modal rider dispatch $branch', async ({ serviceResult, expectedResult, expectedModalState, shouldResume }) => {
        executeAttackRiderManeuver.mockResolvedValue(serviceResult);
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(true);
        const { api, setModalState, setPopupHtml } = UseAttackDamageResolution({ resumeRef });
        const maneuver = { name: serviceResult.modalName === 'attackRiderOptions' ? 'Brutal Strike' : 'Sweeping Attack' };

        const result = await api.handleAttackRiderManeuverUse(
            maneuver, ATTACK, { isMiss: false, hit: true, targetName: 'Goblin' },
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        expect(result).toEqual(expectedResult);
        expect(setModalState).toHaveBeenCalledWith(expectedModalState);
        expect(setPopupHtml).not.toHaveBeenCalled();
        if (shouldResume) {
            expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        } else {
            expect(resume).not.toHaveBeenCalled();
        }
    });

    // ── Passthrough: unresolvable riders must still land base damage ───────
    // (An undefined maneuver takes the identical hook path — both fail the
    // precision gate the same way and the service mock never sees the difference.)

    it('unresolvable rider passes damage through unchanged, closes the prompt, and resumes', async () => {
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(true);
        const { api, setModalState, setPopupHtml } = UseAttackDamageResolution({ resumeRef });

        const result = await api.handleAttackRiderManeuverUse(
            { name: 'Unbound Maneuver' }, ATTACK, { isMiss: false },
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        expect(result).toEqual({ formula: '1d8+3', total: 8, rolls: [5, 3] });
        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        expect(setRuntimeValue).not.toHaveBeenCalledWith(CHAR, 'attackRiderDieValue', expect.anything(), CAMPAIGN);
        expect(setPopupHtml).not.toHaveBeenCalled();
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });

    // ── Skip lane (guard matrix lives in .skipManeuver.test.js) ────────────

    it.each([
        { branch: 'hit resumes so base damage lands', hit: true, shouldResume: true },
        { branch: 'miss never resumes (no damage on a miss)', hit: false, shouldResume: false },
    ])('handleAttackRiderManeuverSkip closes the prompt and $branch', ({ hit, shouldResume }) => {
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(hit);
        const { api, setModalState } = UseAttackDamageResolution({ resumeRef });

        api.handleAttackRiderManeuverSkip();

        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        if (shouldResume) {
            expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        } else {
            expect(resume).not.toHaveBeenCalled();
        }
    });

    // ── Cunning Strike variant selection (step owns the gates) ──────────────

    it('selects the highest Cunning Strike variant, opens attackRiderModal with exact args, and holds all damage back', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return { hit: true, targetName: 'Goblin' };
            return null;
        });
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'TestFighter', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        });
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });

        const csPassives = [
            { name: 'Cunning Strike', type: 'attack_rider' },
            { name: 'Improved Cunning Strike', type: 'attack_rider' },
            { name: 'Devious Strikes', type: 'attack_rider' },
        ];
        const stats = { ...mockPlayerStats, name: 'TestRogue', automation: { actions: [], passives: csPassives } };
        const ctx = { targetName: 'Goblin', sneakAttackDice: 2 };
        const popupHtml = { hit: true, isCrit: false, targetName: 'Goblin' };
        const { api, setModalState, rollDamage, resumeRef } = UseAttackDamageResolution({
            playerStats: stats,
            popupHtml,
            buildCtx: vi.fn(() => Promise.resolve(ctx)),
            buildCtxSync: vi.fn(() => Promise.resolve(ctx)),
        });

        await api.resolveAttackDamage(ATTACK);
        await tick();

        expect(setModalState).toHaveBeenCalledWith({
            attackRiderModal: {
                action: { name: 'Devious Strikes', type: 'attack_rider' },
                playerStats: stats,
                campaignName: CAMPAIGN,
                targetName: 'Goblin',
            },
        });
        expect(rollDamage).not.toHaveBeenCalled();
        expect(resumeRef.current).toEqual(expect.objectContaining({
            _cunningStrike: true,
            attack: ATTACK,
            popupHtml,
        }));
    });

    // ── run2#307 fix #1348 — two-carrier gate: popupHtmlData ARG is law ─────
    // The precision-miss gate and die-math must read popupHtmlData (this action's
    // popup payload, passed back verbatim by AttackRiderManeuverPrompt from the
    // attackRollRiders pause). The popupHtml prop is useDiceRollPopup's global UI
    // state — null when no popup is open, stale when another popup replaced it.
    // A STALE prop is the strictest carrier to mount: a null-prop case would also
    // pass under a `popupHtmlData ?? popupHtml` fallback, a stale-prop one cannot.
    // PP103: the fixtures carry the PRODUCER popup shape (no isMiss key — the
    // re-gated branch reads hit/isCrit/isAutoMiss, the step's own idiom).

    const PRECISION = { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' };

    it('fires the precision-miss branch from popupHtmlData over a STALE popupHtml prop — exact spend ledger, arg-derived popup, no die→damage fold', async () => {
        // Pre-fix this fell through to applyRiderManeuverPostResolution: executor had
        // already spent the die, but no conversion, no Precision Attack ledger entry —
        // or, with a stale popup open, converted the WRONG dice.
        executeAttackRiderManeuver.mockResolvedValue({
            type: 'popup',
            dieValue: 6,
            logEntries: [
                { description: 'Rolled d8 for 6' },
                { description: 'Expend 1 Superiority Die' },
            ],
        });
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(false);
        // Global UI popup is stale: different dice from an earlier roll — never consulted.
        const popupData = { hit: false, rolls: [10], bonus: 5, targetAc: 20, isCrit: false };
        const { api, setModalState, setPopupHtml } = UseAttackDamageResolution({
            popupHtml: { rolls: [1], bonus: 0, targetAc: 99, isCrit: false, hit: false },
            resumeRef,
        });

        const result = await api.handleAttackRiderManeuverUse(
            PRECISION, ATTACK, popupData,
            { formula: '1d8+3', total: 8, rolls: [5, 3] },
        );

        expect(result).toEqual({
            formula: '1d8+3', total: 8, rolls: [5, 3],
            isMissResult: true, hit: true,
            description: 'Precision Attack: Added 6 to the attack roll (10 + 5 + 6 = 21). The attack now hits!',
        });
        // Popup rebuilt from the ARG's dice — stale prop rolls/bonus/targetAc never touched.
        expect(setPopupHtml).toHaveBeenCalledWith({
            ...popupData,
            total: 21, hit: true, isCrit: false, isNatural20: false,
            superiorityDieAdded: 6, originalTotal: 15, originalD20: 10,
        });
        // Resource-spend ledger exact: executor spends flush first, then the ability_use recalculation.
        expect(addEntry.mock.calls.map(c => c[1].description)).toEqual([
            'Rolled d8 for 6',
            'Expend 1 Superiority Die',
            'Precision Attack: Added 6 to the attack roll (10 + 5 + 6 = 21). The attack now hits!',
        ]);
        expect(setModalState).toHaveBeenCalledWith({ attackRiderManeuverPrompt: null });
        // Precision boosts the attack roll, never the pending damage formula.
        expect(setRuntimeValue).not.toHaveBeenCalledWith(CHAR, 'attackRiderDieValue', expect.anything(), CAMPAIGN);
        // Conversion rewired the stash before resuming.
        expect(stashCtx.hit).toBe(true);
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });

    it.each([
        { branch: 'hit popupHtmlData', popupData: { rolls: [17], bonus: 5, targetAc: 20, isCrit: false, hit: true } },
        { branch: 'null popupHtmlData', popupData: null },
    ])('routes $branch to post-resolution even when the popupHtml prop holds a miss popup — no precision conversion', async ({ popupData }) => {
        executeAttackRiderManeuver.mockResolvedValue({
            type: 'popup',
            dieValue: 4,
            payload: { type: 'automation_info', name: 'Precision Attack', description: 'Maneuver applied.' },
            logEntries: [],
        });
        const { resume, stashCtx, resumeRef } = pausedAtManeuvers(true);
        const { api, setPopupHtml } = UseAttackDamageResolution({
            popupHtml: { rolls: [4], bonus: 2, targetAc: 20, isCrit: false, hit: false },
            resumeRef,
        });

        const result = await api.handleAttackRiderManeuverUse(PRECISION, ATTACK, popupData, { formula: '1d8+3', total: 8, rolls: [5, 3] });

        expect(result).toEqual({ formula: '1d8+3', total: 8, rolls: [5, 3] });
        // Post-resolution dispatch pops the service payload — never a recalculated attack popup.
        expect(setPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Precision Attack', description: 'Maneuver applied.' });
        const precisionEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.name === 'Precision Attack' && e.type === 'ability_use');
        expect(precisionEntry?.description ?? '').not.toMatch(/Added .* to the attack roll/);
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });
});
