// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-011 Maneuvering Attack ally picker — HOST lane (openManeuveringAllyModal
// in useAttackDamageResolution.js). Lane ownership (do not duplicate):
// - exact executeAttackRiderManeuver consumer args → .mn015SaveDc.test.js
//   (prop-distinct rows); non-ally_movement popup routing → .maneuvers.test.js;
//   refusal die-fold / ledger census → .refusalDieFold.test.js + .mn015SaveDc;
//   producer-side pre-roll ally gate (#27) → combatSuperiorityAttackRider.test.js;
//   the gate's own faces (spend-once / corrupt-bucket / drain) →
//   executeActionManeuvers.confirmSpend.test.js.
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4b): the executor's open
// leg rolls + displays the face but spends NOTHING; the spend intent transports
// via the result's expendedDie and the picker's confirm leg
// (spendSuperiorityDieOnConfirm — mocked here) is the ONE spend leg. Pins:
// confirm pays through the gate with the transported intent + the maneuver's own
// name; confirm-time drain refuses (popup + no grant + modal clears + zero
// spend); skip / no-allies / refusal faces never touch the gate — the rolled die
// dies with zero spend.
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

// W10(a) spend-on-confirm gate (B4-4b): the ally picker's confirm leg is the
// ONE spend leg — this suite pins the gate's CALL contract + refusal face; the
// gate's own faces live in executeActionManeuvers.confirmSpend.test.js.
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
    spendSuperiorityDieOnConfirm: vi.fn(),
}));

// #38 (2026-12-21) mock-completeness repair — the seam's applyMasteryEffect import
// (weaponMasteryHandler.js) transitively loads executeManeuver → applyDamage →
// sleepService → automation/index, which reads `handle` off the
// combatSuperiorityHandler mock above (absent → vitest collection error). These
// tests never apply a mastery effect, so the chain-root module is mocked at the
// boundary (the cunningStrikeResume weaponMasteryHandler mock is the template).
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
    applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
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
// spend to this picker's confirm leg). The refusal fixture below predates the
// roll (no-dice) and carries NEITHER dieValue NOR expendedDie.
const riderPopup = (dieValue, description, name = 'Maneuvering Attack') => ({
    type: 'popup',
    dieValue,
    expendedDie: true,
    payload: { type: 'automation_info', name, description },
});

// fixpass#331 producer-mirroring refusal shape: the no-dice refusal returns
// from executeAttackRider.js BEFORE rollManeuverDie, so it carries no dieValue
// (the producer's own W13=A refusal row is written producer-side via
// logFeatureRefusal — not via result.logEntries, which stays absent here).
const NO_DICE_POPUP = {
    type: 'popup',
    payload: { type: 'automation_info', name: 'Maneuvering Attack', description: 'Maneuvering Attack: No Superiority Dice remaining. Recharges on a Short or Long Rest.' },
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

    it('opens an ally picker with the exact offer set (self and enemies excluded) and resumes the paused pipeline while the picker stays open', async () => {
        // The exact executeAttackRiderManeuver consumer args are owned by
        // .mn015SaveDc.test.js (prop-distinct rows) — this suite pins the
        // picker lane only.
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.'));
        const { api, modalState, setPopupHtml, resume, resumeRef, stashCtx } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());

        const picker = modalState.secondaryTargetModal;
        // fixpass#330: the title derives from the payload name.
        expect(picker.title).toBe('Maneuvering Attack — Choose Ally');
        expect(picker.confirmLabel).toBe('Grant Movement');
        expect(picker.description).toBe(PICKER_DESC);
        // self and enemies excluded; ally HP carried through for the picker UI
        expect(picker.targets).toEqual([{ name: 'HeroesFeastBard', currentHp: 30, maxHp: 30, type: 'player' }]);
        // the picker REPLACES the prose-only popup on open
        expect(setPopupHtml).not.toHaveBeenCalled();
        // base+die damage is never stranded: the pipeline resumes while the
        // ally selection remains pending (the grant resolves independently).
        expect(resume).toHaveBeenCalledTimes(1);
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
        expect(resumeRef.current).toBeNull();
        expect(modalState.secondaryTargetModal).toBeTruthy();
    });

    // fixpass#327/#329/#330: the maneuver's OWN name must reach every surface
    // verbatim (picker title, gate, grant service, grant popup) — pinned with a
    // CUSTOM-named maneuver so a hard-coded stock name fails. The stock-name
    // faces are the same template with identity strings (the picker title is
    // pinned stock in the open test; the gate call is pinned stock in the drain
    // test below), so this single custom-name flow subsumes them.
    it('confirm spends the transported die through the gate and carries a custom-named maneuver verbatim to the gate, the grant service, and the grant popup', async () => {
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(6, 'Rolled d8 for 6.', 'Custom Maneuvering'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse({ ...maneuvering, name: 'Custom Maneuvering' }, attack, hitContext());
        // fixpass#330: the picker title carries the custom maneuver name.
        expect(modalState.secondaryTargetModal.title).toBe('Custom Maneuvering — Choose Ally');

        await modalState.secondaryTargetModal.onTargetSelected('HeroesFeastBard');

        // W10(a) B4-4b: the gate is the ONE spend leg — transported spend
        // intent + the maneuver's own name (fixpass#327).
        expect(spendSuperiorityDieOnConfirm).toHaveBeenCalledWith(mockPlayerStats, mockCampaignName, true, 'Custom Maneuvering');
        // fixpass#327: the 5th arg carries the rider payload's maneuver name
        // into the grant service.
        expect(applyManeuveringAllyGrant).toHaveBeenCalledWith('HeroesFeastBard', 'GoliathFireGiant', ENEMY, mockCampaignName, 'Custom Maneuvering');
        // fixpass#329: the popup title derives from the same payload name.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Custom Maneuvering', description: GRANT_DESC });
        expect(modalState.secondaryTargetModal).toBeNull();
    });

    // W10(a) B4-4b: the picker opened while dice remained; the pool drained
    // during the picker dwell; the confirm re-read refuses honestly — popup +
    // ZERO spend + the grant service never called + the modal still clears.
    // The rolled die dies with the pick. (The gate's own row/pool faces live in
    // executeActionManeuvers.confirmSpend.test.js — this suite pins the HOST
    // leg's contract.)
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

        // W10(a) B4-4b: cancel is a pure unmount — the gate (the ONE spend
        // leg) never runs, so the rolled die is discarded with zero spend.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(applyManeuveringAllyGrant).not.toHaveBeenCalled();
        expect(modalState.secondaryTargetModal).toBeNull();
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ description: 'Rolled d8 for 2. No ally received the movement grant.' }));
    });

    // Owner ruling 2026-12-20 W-MISC #27: the executor's OWN no-allies gate
    // (executeAttackRider.js gateManeuveringAllies) refuses BEFORE the roll —
    // covered producer-side in combatSuperiorityAttackRider.test.js. This pins
    // the HOST's backstop branch: allies leaving between the executor's read
    // and the host's re-read still pops an honest tail — no picker, no confirm
    // seam, zero spend.
    it('ally_movement with no willing allies at host-open time pops an honest no-grant tail instead of a picker', async () => {
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'GoliathFireGiant', type: 'player' }] });
        executeAttackRiderManeuver.mockResolvedValue(riderPopup(4, 'Rolled d8 for 4.'));
        const { api, modalState, setPopupHtml } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext('Goblin'));

        expect(modalState.secondaryTargetModal).toBeFalsy();
        expect(getCombatContext).toHaveBeenCalledWith(mockCampaignName);
        // W10(a) B4-4b: no picker opens — no confirm seam, so the gate (the ONE
        // spend leg) never runs and the rolled die is discarded with zero spend.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(setPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Maneuvering Attack', description: 'Rolled d8 for 4. No willing allies are within range to receive the movement grant.' });
    });

    // fixpass#331: refusals never open the picker. The picker is the FIRED
    // maneuver's grant lane — a refusal must route to the plain-popup branch:
    // the refusal payload is the terminal face, no grant is ever offered, base
    // damage is never stranded. Two faces pin the gate's full conjunction:
    // the producer-faithful no-dice refusal (the #331 regression shape — no
    // dieValue, kills the finite-die conjunct) and a falsification fixture
    // (refused marker WITH a stamped die — no producer emits this today, but it
    // kills the !refused conjunct; the .mn015SaveDc.test.js size-gate row is
    // the same falsification precedent for the fold gate). The not-found and
    // size-gate refusals route identically at THIS gate (neither stamps a
    // dieValue); their ledger census is owned by .refusalDieFold/.mn015SaveDc.
    it.each([
        {
            branch: 'no-dice refusal (the fixpass#331 regression shape)',
            payload: NO_DICE_POPUP,
        },
        {
            branch: 'refused marker with a stamped die (falsification fixture — falsifies the !refused conjunct)',
            payload: {
                type: 'popup',
                refused: true,
                dieValue: 6,
                payload: { type: 'automation_info', name: 'Maneuvering Attack', description: 'Maneuvering Attack: refused — nothing spent.' },
            },
        },
    ])('$branch never opens the ally picker — the refusal popup is the terminal face', async ({ payload }) => {
        executeAttackRiderManeuver.mockResolvedValue(payload);
        const { api, modalState, setPopupHtml, resume, stashCtx, resumeRef } = UseAttackDamageResolution();

        await api.handleAttackRiderManeuverUse(maneuvering, attack, hitContext());

        // Picker lane never ran: combat context unconsulted, no grant offered
        // or writable for a maneuver that never fired.
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyManeuveringAllyGrant).not.toHaveBeenCalled();
        // W10(a) B4-4b: no picker, no confirm seam — the gate (the ONE spend
        // leg) never runs for a refusal.
        expect(spendSuperiorityDieOnConfirm).not.toHaveBeenCalled();
        expect(modalState.secondaryTargetModal).toBeFalsy();
        // The refusal payload itself is the terminal face (exact bytes).
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(payload.payload);
        // Base damage is never stranded by a refusal.
        expect(resume).toHaveBeenCalledWith(stashCtx, resumeRef);
    });
});
