// @maintained-by-ai 2026-10-18: 2026-12-16
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4b — the B4-4 shape
// extended to the host-opened Maneuvering Attack ally picker): the executor's
// open leg rolls + displays the face but spends NOTHING; the spend intent
// transports via the result's expendedDie and the picker's confirm leg
// (spendSuperiorityDieOnConfirm — mocked here; the gate's own faces live in
// executeActionManeuvers.confirmSpend.test.js) is the ONE spend leg. Pins:
// confirm pays through the gate (transported intent + the maneuver's own
// name), confirm-time drain refuses (popup + no grant + modal clears + zero
// spend), cancel/no-picker faces (skip, no-allies, non-ally, refusals) never
// touch the gate — the rolled die dies with zero spend.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    executeAttackRiderManeuver: vi.fn(),
    applyManeuveringAllyGrant: vi.fn(),
}));

// W10(a) spend-on-confirm gate (owner ruling 2026-12-20 B4-4b): the ally
// picker's confirm leg is the ONE spend leg — this routing suite pins the
// gate's CALL contract + refusal face; the gate's own faces (spend-once /
// corrupt-bucket / Relentless-free / default-max / drain) live in
// executeActionManeuvers.confirmSpend.test.js.
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
    spendSuperiorityDieOnConfirm: vi.fn(),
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

import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { executeAttackRiderManeuver, applyManeuveringAllyGrant } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';
import { spendSuperiorityDieOnConfirm } from '../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js';

const mockPlayerStats = { name: 'GoliathFireGiant', level: 5, proficiency: 3, automation: {} };
const mockCampaignName = 'test-campaign';
const ENEMY = 'Animated Rug of Smothering 1';

const maneuvering = {
    name: 'Maneuvering Attack',
    effect: 'ally_movement',
    damageBonus: true,
    dieExpression: 'superiority_die',
};
const attack = { name: 'Longsword', damage: '1d8+3', damageType: 'slashing', weaponType: 'melee' };

const GRANT_DESC = `Maneuvering Attack: HeroesFeastBard can move up to half their Speed (15 ft) using their Reaction without provoking Opportunity Attacks from ${ENEMY}.`;
const PICKER_DESC = `Choose a willing creature within 30 feet who can see or hear you. That creature can use its Reaction to move up to half its Speed without provoking Opportunity Attacks from ${ENEMY}.`;

const hitContext = (targetName = ENEMY) => ({ isMiss: false, hit: true, targetName });
// W10(a) producer-mirroring shape (B4-4b): the FIRED ally_movement result
// carries the transported spend intent (expendedDie — the executor defers the
// spend to this picker's confirm leg). The refusal fixtures below predate the
// roll (not-found / no-dice / size-gate) and carry NEITHER dieValue NOR
// expendedDie — the producer-mirroring invariant.
const riderPopup = (dieValue, description, name = 'Maneuvering Attack') => ({
    type: 'popup',
    dieValue,
    expendedDie: true,
    payload: { type: 'automation_info', name, description },
});

// fixpass#331: producer-mirroring refusal shapes. All three return from
// executeAttackRider.js BEFORE rollManeuverDie (not-found / no-dice /
// size-gate), so NONE carries dieValue; the size-gate row carries the
// MN-015 refused marker + its refusal log entry, and the description bytes
// mirror validateSizeLimit's format.
const SIZE_GATE_DESC = 'Maneuvering Attack: Target is Huge (too large — only Large or smaller affected).';
const NO_DICE_POPUP = {
    type: 'popup',
    payload: { type: 'automation_info', name: 'Maneuvering Attack', description: 'Maneuvering Attack: No Superiority Dice remaining. Recharges on a Short or Long Rest.' },
};
const SIZE_GATE_POPUP = {
    type: 'popup',
    refused: true,
    payload: { type: 'automation_info', name: 'Maneuvering Attack', description: SIZE_GATE_DESC },
    logEntries: [{ type: 'ability_use', characterName: 'GoliathFireGiant', abilityName: 'Maneuvering Attack', description: SIZE_GATE_DESC }],
};
const NOT_FOUND_POPUP = {
    type: 'popup',
    payload: { type: 'automation_info', name: 'Maneuvering Attack', description: 'Maneuver "Maneuvering Attack" not found.' },
};

function UseAttackDamageResolution() {
    const setPopupHtml = vi.fn();
    const modalState = {};
    const setModalState = vi.fn((updates) => Object.assign(modalState, updates));
    const resume = vi.fn(async (_ctx, ref) => { if (ref) ref.current = null; });
    const stashCtx = { hit: true };
    const resumeRef = { current: { pipelineStash: { pipeline: { resume }, ctx: stashCtx }, _pausedStep: 'attackRiderManeuvers' } };
    const api = useAttackDamageResolution({
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        popupHtml: null,
        setPopupHtml,
        rollDamage: vi.fn(),
        buildCtx: vi.fn(),
        buildCtxSync: vi.fn(),
        setModalState,
        _modalState: modalState,
        setPendingDamage: vi.fn(),
        resumeRef,
    });
    return { api, setPopupHtml, setModalState, modalState, resumeRef, resume, stashCtx };
}

describe('MN-011 Maneuvering Attack ally grant', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // W10(a): the confirm-leg gate pays the spend — default OK face for
        // the routing tests (the drain refusal face is pinned separately).
        spendSuperiorityDieOnConfirm.mockResolvedValue({ ok: true });
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'GoliathFireGiant', type: 'player', currentHp: 49, maxHp: 49 },
                { name: 'HeroesFeastBard', type: 'player', currentHp: 30, maxHp: 30 },
                { name: ENEMY, type: 'npc', currentHp: 21, maxHp: 27 },
            ],
        });
        applyManeuveringAllyGrant.mockResolvedValue({ halfSpeed: 15, description: GRANT_DESC });
    });

    it('opens an ally picker with exact rider-service args instead of prose-only popup', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());

        expect(executeAttackRiderManeuver).toHaveBeenCalledWith(
            { automation: { type: 'combat_superiority', saveDc: 'ability', saveAbility: ['STR', 'DEX'] } },
            mockPlayerStats,
            mockCampaignName,
            'Maneuvering Attack',
            { weaponType: 'melee', isUnarmedStrike: false, targetName: ENEMY },
        );
        const picker = modalState.secondaryTargetModal;
        // fixpass#330: the title now derives from the payload name — the stock
        // fixture renders the identical stock bytes, so the pin stands.
        expect(picker.title).toBe('Maneuvering Attack — Choose Ally');
        expect(picker.confirmLabel).toBe('Grant Movement');
        expect(picker.description).toBe(PICKER_DESC);
        // self and enemies excluded; ally HP carried through for the picker UI
        expect(picker.targets).toEqual([{ name: 'HeroesFeastBard', currentHp: 30, maxHp: 30, type: 'player' }]);
        expect(setPopupHtml).not.toHaveBeenCalled();
    });

    it('confirming the picker closes it, spends the transported die through the gate, writes the grant via the service verbatim, and pops the grant description', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());
        await modalState.secondaryTargetModal.onTargetSelected('HeroesFeastBard');

        // W10(a) SPEND ON CONFIRM (B4-4b): the gate is the ONE spend leg —
        // called with the transported spend intent + the maneuver's own name.
        expect(spendSuperiorityDieOnConfirm).toHaveBeenCalledWith(mockPlayerStats, mockCampaignName, true, 'Maneuvering Attack');
        // fixpass#327: the 5th arg carries the rider payload's maneuver name
        // (result.payload.name = maneuver.name) into the grant service.
        // fixpass#329: the popup title derives from the same payload name — the
        // stock fixture renders the identical stock bytes, so the pin stands.
        expect(applyManeuveringAllyGrant).toHaveBeenCalledWith('HeroesFeastBard', 'GoliathFireGiant', ENEMY, mockCampaignName, 'Maneuvering Attack');
        expect(modalState.secondaryTargetModal).toBeNull();
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Maneuvering Attack', description: GRANT_DESC });
    });

    // fixpass#327: a custom-named maneuver's name must reach the grant service
    // verbatim (the caller seam of the PP96 deferral's end-to-end lane).
    // fixpass#329: the grant-confirm popup TITLE was the last stock-name
    // surface in the flow — it must carry the custom name too (exact bytes).
    // fixpass#330: the ALLY-PICKER title was the remaining stock surface —
    // pinned exact below.
    it('carries a custom-named maneuver name verbatim to the grant service and the grant popup', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.', 'Custom Maneuvering'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse({ ...maneuvering, name: 'Custom Maneuvering' }, attack, hitContext());
        // fixpass#330: the picker title carries the custom maneuver name (exact bytes).
        expect(modalState.secondaryTargetModal.title).toBe('Custom Maneuvering — Choose Ally');
        await modalState.secondaryTargetModal.onTargetSelected('HeroesFeastBard');

        // W10(a) (B4-4b): the gate carries the CUSTOM name too — the refusal
        // row + popup name the maneuver the player actually picked.
        expect(spendSuperiorityDieOnConfirm).toHaveBeenCalledWith(mockPlayerStats, mockCampaignName, true, 'Custom Maneuvering');
        expect(applyManeuveringAllyGrant).toHaveBeenCalledWith('HeroesFeastBard', 'GoliathFireGiant', ENEMY, mockCampaignName, 'Custom Maneuvering');
        expect(setPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Custom Maneuvering', description: GRANT_DESC });
    });

    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4b): the picker
    // opened while dice remained; the pool drained during the picker dwell;
    // the confirm re-read refuses honestly — popup + ZERO spend + the grant
    // service never called + the modal still clears. The rolled die dies with
    // the pick. (The gate's own W13=A row/pool faces live in
    // executeActionManeuvers.confirmSpend.test.js — this suite pins the HOST
    // leg's contract: refusal stops the grant, clears the modal, spends
    // nothing.)
    it('confirm-time pool drain refuses at the gate — popup, no grant, modal clears, zero spend', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.'));
        spendSuperiorityDieOnConfirm.mockResolvedValue({
            ok: false,
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Maneuvering Attack',
                    description: 'Maneuvering Attack: No Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
                },
            },
        });
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());
        await modalState.secondaryTargetModal.onTargetSelected('HeroesFeastBard');

        // The gate ran with the transported spend intent + the maneuver name.
        expect(spendSuperiorityDieOnConfirm).toHaveBeenCalledWith(mockPlayerStats, mockCampaignName, true, 'Maneuvering Attack');
        // Zero spend on this lane's channel: the host never writes the pool
        // bucket itself (the gate owns the write) — nothing decremented.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('GoliathFireGiant', 'superiorityDice', expect.anything(), mockCampaignName);
        // The grant service is never called — the effect does not apply.
        expect(applyManeuveringAllyGrant).not.toHaveBeenCalled();
        // Honest popup on the lane's own channel; the modal cleared (the dead
        // pick does not linger).
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
            type: 'automation_info',
            description: expect.stringContaining('Nothing spent.'),
        }));
        expect(modalState.secondaryTargetModal).toBeNull();
    });

    it('skipping the picker closes it, never writes the grant, spends NOTHING through the gate, and pops an honest no-grant tail', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(2, 'Rolled d8 for 2.'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());
        modalState.secondaryTargetModal.onSkip();

        // W10(a) (B4-4b): cancel is a pure unmount — the gate (the ONE spend
        // leg) never runs, so the rolled die is discarded with zero spend.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(applyManeuveringAllyGrant).not.toHaveBeenCalled();
        expect(modalState.secondaryTargetModal).toBeNull();
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ description: 'Rolled d8 for 2. No ally received the movement grant.' }));
    });

    it('resumes the paused pipeline with the stashed ctx while the picker stays open, so base+die damage is never stranded', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.'));
        const { api, modalState, resume, resumeRef, stashCtx } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());

        expect(resume).toHaveBeenCalledTimes(1);
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        expect(resumeRef.current).toBeNull();
        // ally selection remains pending — the grant resolves independently of damage
        expect(modalState.secondaryTargetModal).toBeTruthy();
    });

    it.each([
        {
            branch: 'a non-ally_movement rider never consults combat context or opens the picker',
            maneuver: { name: 'Goading Attack', damageBonus: true },
            payload: riderPopup(5, 'Goading.', 'Goading Attack'),
            noAllies: false,
            expectedPopup: { type: 'automation_info', name: 'Goading Attack', description: 'Goading.' },
        },
        {
            branch: 'ally_movement with no willing allies pops an honest no-grant message',
            maneuver: maneuvering,
            payload: riderPopup(4, 'Rolled d8 for 4.'),
            noAllies: true,
            expectedPopup: { type: 'automation_info', name: 'Maneuvering Attack', description: 'Rolled d8 for 4. No willing allies are within range to receive the movement grant.' },
        },
    ])('$branch', async ({ maneuver, payload, noAllies, expectedPopup }) => {
        if (noAllies) {
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'GoliathFireGiant', type: 'player' }] });
        }
        executeAttackRiderManeuver.mockResolvedValue(payload);
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuver, attack, hitContext('Goblin'));

        expect(modalState.secondaryTargetModal).toBeFalsy();
        // W10(a) (B4-4b): no picker opens on either face — no confirm seam, so
        // the gate (the ONE spend leg) never runs and the rolled die is
        // discarded with zero spend.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(setPopupHtml).toHaveBeenCalledWith(expectedPopup);
        if (noAllies) {
            expect(getCombatContext).toHaveBeenCalledWith(mockCampaignName);
        } else {
            expect(getCombatContext).not.toHaveBeenCalled();
        }
    });

    // fixpass#331: refusals never open the picker. The picker is the FIRED
    // maneuver's grant lane — a no-dice / size-gate / not-found refusal
    // (none stamps dieValue; the maneuver never spent a die) must route to
    // the plain-popup branch instead: the refusal payload is the terminal
    // face, no grant is ever offered, base damage is never stranded.
    it.each([
        {
            branch: 'no-dice refusal',
            payload: NO_DICE_POPUP,
            expectedLogEntries: [],
        },
        {
            branch: 'size-gate refusal',
            payload: SIZE_GATE_POPUP,
            expectedLogEntries: SIZE_GATE_POPUP.logEntries,
        },
        {
            branch: 'not-found refusal',
            payload: NOT_FOUND_POPUP,
            expectedLogEntries: [],
        },
    ])('$branch never opens the ally picker — the refusal popup is the terminal face', async ({ payload, expectedLogEntries }) => {
        executeAttackRiderManeuver.mockResolvedValue(payload);
        addEntry.mockResolvedValue(undefined);
        const { api, modalState, setPopupHtml, resume, stashCtx, resumeRef } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());

        // Picker lane never ran: combat context unconsulted, no grant offered
        // or writable for a maneuver that never fired.
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyManeuveringAllyGrant).not.toHaveBeenCalled();
        // W10(a) (B4-4b): no picker, no confirm seam — the gate (the ONE spend
        // leg) never runs for a refusal.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(modalState.secondaryTargetModal).toBeFalsy();
        // The refusal payload itself is the terminal face (exact bytes).
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(payload.payload);
        // Ledger flush is producer-driven: only the size-gate refusal logs.
        expect(addEntry.mock.calls.map(c => c[1])).toEqual(expectedLogEntries);
        // Base damage is never stranded by a refusal.
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });
});
