// @maintained-by-ai 2026-12-19
// PP173/#402 Wave 19 — base Disengage lane for handleDisengageAction
// (useCharActionsBaseActions): the CharActions.jsx base-action row's
// Disengage span was tooltip-only pre-fix (base-action-info, no click
// handler), so the 2024 Sentinel Guardian disjunct ("takes the Disengage
// action") had NO event source. This lane stamps the campaign-level
// lastDisengageAction event (common/disengageEvent.js — the #398 lastSpellCast
// shape; the RECORD's shape — round source, timestamp — is pinned in
// disengageEvent.test.js, so this rig mocks the stamp module at the seam and
// pins the lane's contract: the right creature + source). OWNER-RIDER law
// (QUEUED, not implemented): the ruling's literal mandate is the EVENT SOURCE
// only — this lane must NOT write the no_opportunity_attacks state (the
// action's RAW OA-protection effect); the pinned census below proves the
// event-only shape (the injected createHooks setter is the lane's ONLY store
// channel — it stays untouched). L5 lane mirrors the verified Hide/Dodge/
// Grapple siblings (useCharActionsHideAction.test.js rig): cannotAct gate
// (zero charge/stamp/log) → action-slot charge → event stamp → popup +
// ability_use row.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsBaseActions from './useCharActionsBaseActions.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';
import { stampDisengageActionEvent } from '../../services/automation/common/disengageEvent.js';
import { createHooks, mockSetPopupHtml, mockAddEntry, campaignName } from './useCharActionsBaseActions.test-utils.js';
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
// store out of the stamp chain, so the injected createHooks setter is the
// ONLY store channel the lane could write (the owner-rider census below).
vi.mock('../../services/automation/common/disengageEvent.js', () => ({
    stampDisengageActionEvent: vi.fn(),
    LAST_DISENGAGE_ACTION_KEY: 'lastDisengageAction',
}));

describe('useCharActionsBaseActions — handleDisengageAction (base Disengage lane, PP173/#402)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cannotAct gate refuses without charging, stamping, or logging — and pops the shared reason (RB-1115)', async () => {
        const hooks = createHooks({ cannotAct: true });
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // L5-002: the gate refuses before the action is taken — no charge.
        expect(chargeSlot).not.toHaveBeenCalled();
        expect(stampDisengageActionEvent).not.toHaveBeenCalled();
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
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

    it('OWNER-RIDER law: the lane stamps the EVENT only — zero state writes through the store channel', async () => {
        const hooks = createHooks();
        await useCharActionsBaseActions(hooks).handleDisengageAction();

        // The ruling's literal mandate is the event source; the base-click
        // state write (the action's RAW OA protection) is the QUEUED owner
        // decision — until it rules, the lane writes NOTHING through the
        // component's store channel (no targetEffects / no no_opportunity_
        // attacks te), only the event.
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
        expect(hooks.getRuntimeValue).not.toHaveBeenCalled();
        expect(stampDisengageActionEvent).toHaveBeenCalledTimes(1);
    });
});