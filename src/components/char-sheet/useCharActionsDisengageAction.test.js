// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:02:05
// Base Disengage lane for handleDisengageAction (useCharActionsBaseActions).
// PP173/#402: the CharActions.jsx base-action row's Disengage span was
// tooltip-only pre-fix, so the 2024 Sentinel Guardian disjunct ("takes the
// Disengage action") had NO event source; this click stamps the campaign-
// level lastDisengageAction event (common/disengageEvent.js — the record's
// round/timestamp shape is pinned in disengageEvent.test.js, so this rig
// mocks the stamp module at the seam and pins the lane's contract: the right
// creature + source). OWNER-RIDER (ruled YES 2026-12-19, supersedes the #794
// event-only pin): the click writes BOTH faces — the event AND the
// no_opportunity_attacks state (self-target te via the canonical
// writeTargetEffectsBucket seam — bucket mechanics own-pinned there — plus
// the single until-start-of-next-turn expiry clock on the lane's injected
// addExpiration channel, byte-shape per bonusActionChoiceHandler.grantDisengage).
// L5 lane mirrors the verified Hide/Dodge/Grapple siblings: cannotAct gate
// (zero read/charge/write/stamp/log) → action-slot charge → te append +
// expiry clock → event stamp → popup + ability_use row. Click-handler wiring
// is owned by CharActions.baseActions.test.jsx — not restated here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsBaseActions from './useCharActionsBaseActions.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';
import { stampDisengageActionEvent } from '../../services/automation/common/disengageEvent.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js';
import { createHooks, mockSetPopupHtml, mockAddEntry, mockAddExpiration, campaignName } from './useCharActionsBaseActions.test-utils.js';
import { CANNOT_ACT_REASON } from '../../services/combat/canTakeAction.js';

// Pin the L5-002 seam the same way the Hide (#2066), Dodge (#2066) and
// Grapple (#2067) sites do: a live-returning stub so charge/never-charge is
// observable.
vi.mock('../../services/combat/chargeEconomy.js', () => ({
    chargeSlot: vi.fn(() => true),
}));

// The event-stamp module is mocked AT THE SEAM — the lane's contract is "stamp
// with the right creature/source"; the record's shape lives in
// disengageEvent.test.js. Mocking here also keeps the real runtime store out of
// the stamp chain, so the store writes below are observable at their own seams.
vi.mock('../../services/automation/common/disengageEvent.js', () => ({
    stampDisengageActionEvent: vi.fn(),
}));

// The canonical te bucket write seam (targetEffectsBucket.js — the 2026-12-01
// owner ruling's canonical home for every targetEffects write) is mocked AT THE
// SEAM: the lane's contract is "append the self no_opportunity_attacks te
// row"; the bucket mechanics live in targetEffectsBucket's own tests.
vi.mock('../../services/combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(),
}));

// The self-target te row this lane appends — byte-shape per
// bonusActionChoiceHandler.grantDisengage.
const DISENGAGE_TE_ROW = { target: 'TestFighter', source: 'Disengage', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' };

describe('useCharActionsBaseActions — handleDisengageAction (base Disengage lane, PP173/#402)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cannotAct gate refuses without reading state, charging, writing, stamping, or logging — and pops the shared reason (RB-1115)', async () => {
        const hooks = createHooks({ cannotAct: true });
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // The gate precedes every face of the lane: no state read, no charge,
        // no te write, no expiry clock, no event stamp.
        expect(hooks.getRuntimeValue).not.toHaveBeenCalled();
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(writeTargetEffectsBucket).not.toHaveBeenCalled();
        expect(mockAddExpiration).not.toHaveBeenCalled();
        expect(stampDisengageActionEvent).not.toHaveBeenCalled();
        // RB-1115: silent gate → assertCanAct reason popup (UI-only feedback).
        expect(mockSetPopupHtml).toHaveBeenCalledWith(CANNOT_ACT_REASON);
        expect(mockAddEntry).not.toHaveBeenCalled();
    });

    // Both faces in one run: the event (Guardian disjunct's read path) AND the
    // state (owner-rider 2026-12-19). Parameterized over the stored-bucket
    // face — the lane's only non-trivial logic is the append: an absent bucket
    // reads as empty, a stored bucket is appended to, never clobbered.
    it.each([
        {
            name: 'an absent stored bucket reads as empty — the row is written alone',
            storedEffects: undefined,
            expectedRows: [DISENGAGE_TE_ROW],
        },
        {
            name: 'a stored bucket appends — existing rows survive',
            storedEffects: [{ target: 'Ally Mage', source: 'Heroism', effect: 'temp_hp', value: 5, duration: 'until_start_of_next_turn' }],
            expectedRows: [
                { target: 'Ally Mage', source: 'Heroism', effect: 'temp_hp', value: 5, duration: 'until_start_of_next_turn' },
                DISENGAGE_TE_ROW,
            ],
        },
    ])('takes the action once — charges the slot, appends the no_opportunity_attacks te ($name), arms the expiry clock, stamps the event, pops, and logs', async ({ storedEffects, expectedRows }) => {
        const hooks = createHooks({ getRuntimeValue: vi.fn(() => storedEffects) });
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // L5-002: taking the Disengage action spends the action slot — once.
        expect(chargeSlot).toHaveBeenCalledTimes(1);
        expect(chargeSlot).toHaveBeenCalledWith({ creatureName: 'TestFighter', bucket: 'action', campaignName });
        // Face 2 — the state: the self-target te row appended through the
        // canonical writeTargetEffectsBucket seam, then the single
        // until-start-of-next-turn expiry clock on the lane's injected
        // addExpiration channel (the Dodge lane's own channel —
        // remove_target_effect at turn start).
        expect(hooks.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(writeTargetEffectsBucket).toHaveBeenCalledWith(expectedRows, campaignName);
        expect(mockAddExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'TestFighter',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Disengage', target: 'TestFighter' }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
        // Face 1 — the event (the Guardian disjunct's own read path): the
        // disengager is the clicking character, the source is the base action.
        expect(stampDisengageActionEvent).toHaveBeenCalledTimes(1);
        expect(stampDisengageActionEvent).toHaveBeenCalledWith({
            creatureName: 'TestFighter',
            sourceName: 'Disengage',
            campaignName,
        });
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Disengage',
            description: 'TestFighter takes the Disengage action. Your movement does not provoke opportunity attacks for the rest of the turn.',
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Disengage',
            description: 'TestFighter takes the Disengage action. Their movement does not provoke opportunity attacks for the rest of the turn.',
        });
    });
});