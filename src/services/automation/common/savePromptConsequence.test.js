// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Regression lane for bug-replayed-save-prompt-resolves-with-zero-consequences.
// A condition-AoE stacker (Blindness/Deafness) arms player saves via a DIRECT
// sendSavePrompt; the consequence (addCondition + attacker-owned expiry clock +
// honest save/condition rows) lived ONLY in the mounted modal's page-local
// `save-result` listener. Reload mid-stack and the replayed prompt adjudicated
// honestly (verdict face, arrival key drained, slot paid) while the outcome
// landed NOWHERE. The fix rides a serialized `consequence` contract on the
// prompt payload (stored under the savePrompt-<Target>-<promptId> arrival key,
// so it survives the reload) and the SavePromptModal resolve seam applies it
// through this module. Locks:
//  • failed replayed save → the FULL mounted-consumer commit: addCondition
//    (exact service-lane args, immunity-aware), attacker-owned 10-round
//    until:'combat' clock, the `condition applied` row, then the honest
//    `roll`/save row — same order the modal wrote them;
//  • successful replayed save → the save row only, no condition writes;
//  • un-rolled Dismiss of a replayed contract prompt → the honest
//    save_dismissed refusal row, zero outcome writes;
//  • registry suppression: a live same-page consumer (registerLiveSaveListener)
//    makes the lane byte-inert — mounted stackers never double-apply;
//  • prompts without a contract (the entire non-stacker save fleet) short-
//    circuit with zero writes.
// Sibling convention (savePrompt.test.js family): the REAL savePrompt.js module
// (registry + logSaveDismissed) and the REAL pure durationLadder; the rule
// services and the log lane are mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    buildConditionConsequence,
    applyConditionConsequence,
    applyReplayedSaveConsequence,
} from './savePromptConsequence.js';
import { registerLiveSaveListener, unregisterLiveSaveListener } from './savePrompt.js';

// ── Dependency mocks ──────────────────────────────────────────────

vi.mock('../../combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(() => ({ suppressed: false })),
}));

vi.mock('../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const { addCondition } = await import('../../combat/conditions/conditionSaveService.js');
const { addExpiration } = await import('../../rules/effects/expirations.js');
const { addEntry } = await import('../../ui/logService.js');

const CAMPAIGN = 'test-campaign';

const combatSummary = { creatures: [{ name: 'Elf Mage', type: 'player' }] };
const characters = [{ name: 'Elf Mage', computedStats: { con: 2 } }];

// The armed-payload contract shape the BlindnessDeafnessModal producer stamps.
function consequenceOf(overrides = {}) {
    return buildConditionConsequence({
        featureName: 'Blindness/Deafness',
        effect: { key: 'blinded', label: 'Blinded', condition: 'blinded' },
        dc: 19,
        ability: 'CON',
        attackerName: 'Witch1',
        expiryRounds: 10,
        ...overrides,
    });
}

function replayedPrompt(promptId, overrides = {}) {
    return {
        promptId,
        targetName: 'Elf Mage',
        saveType: 'CON',
        saveDc: 19,
        sourceName: 'Witch1',
        consequence: consequenceOf(),
        ...overrides,
    };
}

const FAILED_DETAIL = { success: false, roll: 1, total: 6, saveBonus: 5 };

beforeEach(() => {
    vi.clearAllMocks();
});

describe('buildConditionConsequence', () => {
    it('serializes the plain-data outcome contract that rides the arrival key', () => {
        expect(consequenceOf()).toEqual({
            kind: 'condition',
            featureName: 'Blindness/Deafness',
            condition: 'blinded',
            conditionLabel: 'Blinded',
            dc: 19,
            ability: 'CON',
            attackerName: 'Witch1',
            expiryRounds: 10,
        });
    });
});

describe('applyConditionConsequence — shared commit', () => {
    it('writes addCondition + the attacker-owned ladder clock + the applied row', () => {
        applyConditionConsequence(CAMPAIGN, {
            consequence: consequenceOf(),
            conditionDef: { key: 'blinded', label: 'Blinded', condition: 'blinded' },
            targetName: 'Elf Mage',
            characters,
            combatSummary,
        });

        expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
            combatSummary,
            creatureName: 'Elf Mage',
            conditionDef: { key: 'blinded', label: 'Blinded', condition: 'blinded' },
            dc: 19,
            ability: 'CON',
            campaignName: CAMPAIGN,
            playerStats: { con: 2 },
        }));
        // Owner duration ladder: FINITE 10 rounds ⇒ 'combat' sweep class.
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            effects: [{ type: 'condition', condition: 'blinded' }],
            campaignName: CAMPAIGN,
            rounds: 10,
            until: 'combat',
        });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: 'Elf Mage',
            condition: 'Blinded',
            dc: 19,
            ability: 'CON',
            sourceName: 'Witch1',
        }));
    });

    it('sub-minute clocks carry NO sweep marker (durationLadder law)', () => {
        applyConditionConsequence(CAMPAIGN, {
            consequence: consequenceOf({ expiryRounds: 2 }),
            conditionDef: { key: 'blinded', label: 'Blinded', condition: 'blinded' },
            targetName: 'Elf Mage',
            characters,
            combatSummary,
        });
        expect(addExpiration).toHaveBeenCalledWith(
            expect.objectContaining({ rounds: 2, until: undefined })
        );
    });
});

describe('applyReplayedSaveConsequence — the reload-replayed stacker resolve', () => {
    it('a failed replayed save lands the FULL commit: condition, clock, applied row, save row', () => {
        applyReplayedSaveConsequence(
            CAMPAIGN,
            replayedPrompt('replay-fail-1'),
            FAILED_DETAIL,
            { characters, combatSummary }
        );

        expect(addCondition).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            rounds: 10,
            until: 'combat',
        }));

        const rows = addEntry.mock.calls.map(([, e]) => e);
        // Mounted-consumer order: the condition row lands before the save row.
        expect(rows.map(e => e.type)).toEqual(['condition', 'roll']);
        expect(rows[1]).toEqual(expect.objectContaining({
            type: 'roll',
            name: 'Blindness/Deafness',
            characterName: 'Elf Mage',
            rollType: 'save',
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            saveDc: 19,
            saveType: 'CON',
            saveResult: 'failure',
            total: 6,
            rolls: [1],
            bonus: 5,
        }));
    });

    it('a successful replayed save chronicles the save row only (no condition commit)', () => {
        applyReplayedSaveConsequence(
            CAMPAIGN,
            replayedPrompt('replay-success-1'),
            { success: true, roll: 20, total: 25, saveBonus: 5 },
            { characters, combatSummary }
        );

        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        const rows = addEntry.mock.calls.map(([, e]) => e);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({
            type: 'roll',
            rollType: 'save',
            saveResult: 'success',
            total: 25,
        }));
    });

    it('an un-rolled Dismiss of a replayed contract prompt leaves the honest refusal row', () => {
        applyReplayedSaveConsequence(CAMPAIGN, replayedPrompt('replay-dismiss-1'), null, { characters, combatSummary });

        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        const rows = addEntry.mock.calls.map(([, e]) => e);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'save_dismissed',
            characterName: 'Witch1',
            abilityName: 'Blindness/Deafness',
            targetName: 'Elf Mage',
            saveDc: 19,
            saveType: 'CON',
        }));
        expect(rows[0].description).toContain('was dismissed before rolling — no effect.');
    });

    it('a live same-page consumer suppresses the apply side (mounted stackers never double-apply)', () => {
        const promptId = 'live-stack-1';
        registerLiveSaveListener(promptId);
        try {
            applyReplayedSaveConsequence(
                CAMPAIGN,
                replayedPrompt(promptId),
                FAILED_DETAIL,
                { characters, combatSummary }
            );
            applyReplayedSaveConsequence(CAMPAIGN, replayedPrompt(promptId), null, { characters, combatSummary });
            expect(addCondition).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            unregisterLiveSaveListener(promptId);
        }
    });

    it('is byte-inert for prompts without a consequence contract (the whole non-stacker fleet)', () => {
        const plain = { promptId: 'plain-1', targetName: 'Elf Mage', saveType: 'CON', saveDc: 19 };
        applyReplayedSaveConsequence(CAMPAIGN, plain, FAILED_DETAIL, { characters, combatSummary });
        applyReplayedSaveConsequence(CAMPAIGN, plain, null, { characters, combatSummary });
        applyReplayedSaveConsequence(CAMPAIGN, null, FAILED_DETAIL, {});
        expect(addCondition).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});
