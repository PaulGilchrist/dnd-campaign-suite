// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// PP173/#402 Wave 19 — base Disengage lane for handleDisengageAction
// (useCharActionsBaseActions): the CharActions.jsx base-action row's
// Disengage span was tooltip-only pre-fix (base-action-info, no click
// handler), so the 2024 Sentinel Guardian disjunct ("takes the Disengage
// action") had NO event source. This lane stamps the campaign-level
// lastDisengageAction event (common/disengageEvent.js — the #398 lastSpellCast
// shape; the RECORD's shape — round source, timestamp — is pinned in
// disengageEvent.test.js, so this rig mocks the stamp module at the seam and
// pins the lane's contract: the right creature + source). OWNER-RIDER (ruled
// YES 2026-12-19, supersedes the #794 event-only pin): the base click writes
// BOTH faces — the event AND the no_opportunity_attacks state (self-target te
// via the canonical writeTargetEffectsBucket seam + the single
// until-start-of-next-turn expiry clock — the same shape the verified
// bonusActionChoiceHandler.grantDisengage lane writes; the te module is mocked
// at the seam here, the clock rides the lane's injected addExpiration channel,
// the Dodge lane's own channel). L5 lane mirrors the verified Hide/Dodge/
// Grapple siblings (useCharActionsHideAction.test.js rig): cannotAct gate
// (zero charge/write/stamp/log) → action-slot charge → state write → event
// stamp → popup + ability_use row.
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

// PP173/#402: the event-stamp module is mocked AT THE SEAM — the lane's
// contract is "stamp with the right creature/source"; the record's shape
// lives in disengageEvent.test.js. Mocking here also keeps the real runtime
// store out of the stamp chain, so the store writes below are observable at
// their own seams.
vi.mock('../../services/automation/common/disengageEvent.js', () => ({
    stampDisengageActionEvent: vi.fn(),
    LAST_DISENGAGE_ACTION_KEY: 'lastDisengageAction',
}));

// Owner-rider 2026-12-19: the canonical te bucket write seam
// (targetEffectsBucket.js — the 2026-12-01 owner ruling's canonical home for
// every targetEffects write) is mocked AT THE SEAM: the lane's contract is
// "append the self no_opportunity_attacks te row" — the row shape is pinned
// below, the bucket mechanics live in targetEffectsBucket's own tests.
vi.mock('../../services/combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(),
}));

describe('useCharActionsBaseActions — handleDisengageAction (base Disengage lane, PP173/#402)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cannotAct gate refuses without charging, writing, stamping, or logging — and pops the shared reason (RB-1115)', async () => {
        const hooks = createHooks({ cannotAct: true });
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // L5-002: the gate refuses before the action is taken — no charge.
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(stampDisengageActionEvent).not.toHaveBeenCalled();
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
        // Owner-rider 2026-12-19: the refusal precedes the state faces too —
        // no te bucket write, no expiry clock.
        expect(writeTargetEffectsBucket).not.toHaveBeenCalled();
        expect(mockAddExpiration).not.toHaveBeenCalled();
        // RB-1115: silent gate → assertCanAct reason popup (UI-only feedback).
        expect(mockSetPopupHtml).toHaveBeenCalledWith(CANNOT_ACT_REASON);
        expect(mockAddEntry).not.toHaveBeenCalled();
    });

    it('charges the action slot, stamps the campaign lastDisengageAction event, pops, and logs the ability_use row', async () => {
        const hooks = createHooks();
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // L5-002: taking the Disengage action spends the action slot.
        expect(chargeSlot).toHaveBeenCalledWith({ creatureName: 'TestFighter', bucket: 'action', campaignName });
        // The event source — the Guardian disjunct's read path: the disengager
        // is the clicking character, the source is the base action itself.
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

    it('OWNER-RIDER ruled YES (2026-12-19): the click writes BOTH faces — the event stamp AND the no_opportunity_attacks state (te + expiry clock)', async () => {
        const hooks = createHooks();
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // Face 1 — the event (the Guardian disjunct's own read path): exactly
        // one stamp, the clicking character as creature, the base action as
        // source (pinned above in the happy-path test).
        expect(stampDisengageActionEvent).toHaveBeenCalledTimes(1);
        // Face 2 — the state: the canonical self-target te row appended through
        // writeTargetEffectsBucket (the rig's getter returns undefined → the
        // bucket starts empty), byte-shape per bonusActionChoiceHandler.grantDisengage.
        expect(hooks.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(writeTargetEffectsBucket).toHaveBeenCalledWith([
            { target: 'TestFighter', source: 'Disengage', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        // The single expiry clock on the lane's injected addExpiration channel
        // (the Dodge lane's own channel — remove_target_effect at turn start).
        expect(mockAddExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'TestFighter',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Disengage', target: 'TestFighter' }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
    });
});