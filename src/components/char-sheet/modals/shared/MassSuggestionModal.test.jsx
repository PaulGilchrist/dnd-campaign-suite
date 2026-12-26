// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Base render / NPC-resolution / dispatch lane of MassSuggestionModal: chooser rendering,
// skip-to-close, the confirm dispatch trail (storeSpellLastAttack, ability_use log, local
// NPC save resolution incl. charmed dedup, persistAndNotify), and the B2-4 charm-immunity
// gate CONSULTATION (#34 — 'charm-immunity gate' describe below; mirrors the handler
// lane's gate pins, massSuggestionHandler.test.js).
// Sibling lanes (do not re-grow here): slot payment/re-entry → .pay-at-confirm.test.jsx,
// save-result answers → .saveResults.test.jsx, dismiss → .save-dismissed.test.jsx,
// retire-echo exit → .retire-echo.test.jsx. The charm hold's drain semantics are owned by
// expirationQueue.test.js — only the addExpiration payload (rounds/until) is pinned here;
// never re-add a drain matrix.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MassSuggestionModal from './MassSuggestionModal.jsx';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// B2-4 charm-immunity-service-law (#34): the oracle is mocked wholesale here —
// this file owns the modal's CONSULTATION of the gate (immune → auto-succeeds),
// not the oracle's two faces (charmImmunity.test.js owns those). The beforeEach
// re-stubs it to false so a gate test's true never leaks — the handler lane's
// idiom (massSuggestionHandler.test.js:85).
vi.mock('../../../../services/rules/features/charmImmunity.js', () => ({
    isCharmedImmune: vi.fn(() => Promise.resolve(false)),
}));

// Need to import after mocking
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { isCharmedImmune } from '../../../../services/rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Mass Suggestion',
    automation: { type: 'mass_suggestion' },
};

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { wis: 0 } },
        { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { wis: 2 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { wis: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'WIS',
        saveDc: 14,
        onClose: vi.fn(),
        ...overrides,
    };
}

function confirmButton() {
    return screen.getByRole('button', { name: /Mass Suggestion \(\d+\)/ });
}

function activeConditionWrites(targetName) {
    return setRuntimeValue.mock.calls.filter(
        call => call[0] === targetName && call[1] === 'activeConditions'
    );
}

// Shared lane: check a target's row, wait for the confirm button to arm with the
// selection count, then cast.
async function selectAndConfirm(targetName) {
    fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(targetName) }));
    await waitFor(() => {
        expect(confirmButton()).toBeEnabled();
        expect(confirmButton()).toHaveAccessibleName(expect.stringContaining('(1)'));
    });
    await act(async () => {
        fireEvent.click(confirmButton());
    });
}

beforeEach(() => {
    vi.resetAllMocks();
    // The gate lane's default posture: nobody immune (a gate test's true never
    // leaks across tests — the handler lane's re-seed idiom).
    isCharmedImmune.mockResolvedValue(false);
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    persistAndNotify.mockReturnValue(undefined);
});

describe('MassSuggestionModal', () => {
    it('renders the chooser with every combat target; Skip closes without dispatching anything', async () => {
        const onClose = vi.fn();
        render(<MassSuggestionModal {...makeProps({ onClose })} />);

        expect(screen.getByText('Mass Suggestion')).toBeInTheDocument();
        for (const name of ['Goblin', 'Orc', 'PlayerAlly']) {
            expect(screen.getByRole('checkbox', { name: new RegExp(name) })).toBeInTheDocument();
        }
        expect(confirmButton()).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(addEntry).not.toHaveBeenCalled();
        expect(storeSpellLastAttack).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(persistAndNotify).not.toHaveBeenCalled();
    });

    describe.each([
        {
            label: 'failed save dedupes an already-charmed target without dropping other conditions',
            random: 0.01, // roll 1 < DC 14
            existingConditions: ['charmed', 'frightened'],
            expectedConditions: ['frightened', 'charmed'],
        },
        {
            label: 'succeeded save applies nothing',
            random: 0.76, // roll 16 + 0 >= DC 14
            existingConditions: [],
            expectedConditions: null,
        },
    ])('NPC save resolution — $label', ({ random, existingConditions, expectedConditions }) => {
        it('runs the full confirm dispatch trail for an NPC target', async () => {
            getRuntimeValue.mockImplementation((key, subKey) =>
                key === 'Goblin' && subKey === 'activeConditions' ? existingConditions : []);
            vi.spyOn(Math, 'random').mockReturnValue(random);
            try {
                render(<MassSuggestionModal {...makeProps()} />);
                await selectAndConfirm('Goblin');

                // persistAndNotify is the last call in the resolution chain — waiting on
                // it means the whole trail has landed.
                await waitFor(() => {
                    expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
                });

                // Attack stamp + cast log happen regardless of save outcome.
                expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
                    casterName: 'Wizard1',
                    spellName: 'Mass Suggestion',
                    saveType: 'WIS',
                    saveDc: 14,
                    attackScope: 'aoe',
                });
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'Wizard1',
                    abilityName: 'Mass Suggestion',
                    description: 'Mass Suggestion: Selecting 1 target(s) for save (DC 14 WIS)',
                }));
                // NPCs resolve locally — no player save prompt on this lane.
                expect(sendSavePrompt).not.toHaveBeenCalled();

                const charmedWrites = activeConditionWrites('Goblin');
                if (expectedConditions) {
                    expect(charmedWrites).toHaveLength(1);
                    expect(charmedWrites[0][2]).toEqual(expectedConditions);
                    expect(addExpiration).toHaveBeenCalledTimes(1);
                    expect(addExpiration).toHaveBeenCalledWith({
                        attackerName: 'Wizard1',
                        targetName: 'Goblin',
                        effects: [{ type: 'charmed', condition: 'charmed' }],
                        campaignName,
                        // LANE G1 (owner ruling D4=A 2026-11-29): disk
                        // authors '24 hours' c:false ⇒ day-scale ladder:
                        // FINITE 14,400 rounds + DERIVED until:'longRest'
                        // (only a long rest sweeps it early; pre-fix this
                        // was a no-rounds/no-until ghost hold).
                        rounds: 14400,
                        until: 'longRest',
                    });
                    // The rolled save is logged with its numbers (log law: every
                    // automation logs its event details to the campaign log).
                    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                        type: 'save_result',
                        targetName: 'Goblin',
                        success: false,
                        roll: expect.any(Number),
                        total: expect.any(Number),
                    }));
                    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                        targetName: 'Goblin',
                        saveResult: 'failure',
                        conditions: ['charmed'],
                        appliedDamage: 0,
                    }));
                } else {
                    expect(charmedWrites).toHaveLength(0);
                    expect(addExpiration).not.toHaveBeenCalled();
                    // The rolled save is logged with its numbers even on success.
                    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                        type: 'save_result',
                        targetName: 'Goblin',
                        success: true,
                        roll: expect.any(Number),
                        total: expect.any(Number),
                    }));
                    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                        targetName: 'Goblin',
                        saveResult: 'success',
                        conditions: [],
                        appliedDamage: 0,
                    }));
                }
            } finally {
                vi.restoreAllMocks();
            }
        });
    });

    // B4-1 fleet sweep (fixpass#728 PLAYER-check canon, ruling 2026-12-20):
    // ONLY an exact 'player' type takes the player-prompt branch. The former
    // `type === 'npc'` allowlist misrouted 'monster'-typed AND type-less
    // creatures into the PLAYER prompt (the #560-traced quirk) — these two
    // arms pin the fixed routing: both auto-roll on the MONSTER branch (the
    // seeded roll fails DC 14) and NO prompt is sent. The type-less arm also
    // falsifies a truthy-type guard (`target.type && target.type !== 'player'`).
    it.each([
        { label: 'a "monster"-typed creature', creature: { name: 'Monster M', type: 'monster', currentHp: 11, maxHp: 11, saveBonuses: { wis: 0 } } },
        { label: 'a type-less creature', creature: { name: 'Mystery M', currentHp: 11, maxHp: 11, saveBonuses: { wis: 0 } } },
    ])('routing: $label auto-rolls on the MONSTER branch — charmed lands, no prompt', async ({ creature }) => {
        getCombatSummary.mockReturnValue({ creatures: [creature] });
        vi.spyOn(Math, 'random').mockReturnValue(0.01); // roll 1 < DC 14 → fails
        try {
            render(<MassSuggestionModal {...makeProps()} />);
            await selectAndConfirm(creature.name);

            // persistAndNotify is the last call in the resolution chain.
            await waitFor(() => {
                expect(persistAndNotify).toHaveBeenCalledWith({ creatures: [creature] }, campaignName);
            });

            // The monster branch fired: charmed + the day-scale expiry landed
            // locally, and NO player prompt was sent.
            expect(sendSavePrompt).not.toHaveBeenCalled();
            expect(activeConditionWrites(creature.name)[0][2]).toEqual(['charmed']);
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: creature.name }));
            expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                targetName: creature.name,
                saveResult: 'failure',
                conditions: ['charmed'],
            }));
        } finally {
            vi.restoreAllMocks();
        }
    });

    // B2-4 charm-immunity-service-law (#34 — mirrors the handler lane's gate
    // pins, massSuggestionHandler.test.js 'charm-immunity gate'): the modal
    // path must enforce the same 5e charm clause as the registered service
    // handler. Before #34 the gate lived ONLY on the handler lane while the
    // dominant PLAYER-cast path resolved saves inline here with no check.
    describe('charm-immunity gate', () => {
        it('a charm-immune target AUTOMATICALLY SUCCEEDS (no local roll, no prompt, null-roll success ledger + immune save_result row, NO charmed) while non-immune targets take the normal save', async () => {
            // Only Goblin is charm-immune; the oracle is consulted per target
            // with the combat row. #34(ii) roster transport (the #1002 shape):
            // the App roster now rides the payload, so the oracle's PLAYER face
            // is consultable — the roster reaches isCharmedImmune BY REFERENCE
            // (the second argument), the strongest form of the threading pin.
            const roster = [{ name: 'PlayerAlly', rules: '5e', immunities: [] }];
            isCharmedImmune.mockImplementation(async (csCreature) => csCreature?.name === 'Goblin');
            const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.01); // roll 1 + 2 bonus = 3 < DC 14 → Orc fails
            try {
                render(<MassSuggestionModal {...makeProps({ characters: roster })} />);

                // Select BOTH the immune (Goblin) and the non-immune (Orc)
                // targets, then one confirm resolves the pair.
                fireEvent.click(screen.getByRole('checkbox', { name: /Goblin/ }));
                fireEvent.click(screen.getByRole('checkbox', { name: /Orc/ }));
                await waitFor(() => {
                    expect(confirmButton()).toBeEnabled();
                    expect(confirmButton()).toHaveAccessibleName(expect.stringContaining('(2)'));
                });
                await act(async () => {
                    fireEvent.click(confirmButton());
                });

                // persistAndNotify is the last call in the resolution chain.
                await waitFor(() => {
                    expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
                });

                // The oracle ran for the immune target with the combat row AND
                // the threaded roster (by reference — the #34(ii) transport).
                expect(isCharmedImmune).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), roster);

                // The immune target consumed ZERO rolls — the single Math.random
                // call belongs to Orc's normal local roll (no player targets are
                // selected, so no promptId generation competes for it).
                expect(randomSpy).toHaveBeenCalledTimes(1);

                // Goblin (immune) auto-succeeds: null-roll success ledger...
                expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    targetName: 'Goblin',
                    saveResult: 'success',
                    roll: null,
                    total: null,
                    conditions: [],
                    appliedDamage: 0,
                }));
                // ...and the immune save_result row with the handler's exact
                // description (no rolled numbers — it never rolled).
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'save_result',
                    targetName: 'Goblin',
                    success: true,
                    description: 'Goblin automatically succeeds on the save against Mass Suggestion (immune to being charmed).',
                }));
                // NO charmed write, NO expiration for Goblin.
                expect(activeConditionWrites('Goblin')).toHaveLength(0);
                expect(addExpiration).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));

                // The non-immune target still takes the normal save and fails
                // (stubbed roll) → charmed + day-scale expiry.
                expect(activeConditionWrites('Orc')[0][2]).toEqual(['charmed']);
                expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'save_result',
                    targetName: 'Orc',
                    success: false,
                    roll: expect.any(Number),
                }));
            } finally {
                vi.restoreAllMocks();
            }
        });

        it('a player-type target with NO roster supplied: the gate consults the oracle (undefined roster → not immune), the normal prompt is dispatched + tracked, nothing resolves locally', async () => {
            // #34(ii) UNSUPPLIED face — the direct render passes no characters
            // prop, so the oracle's 2nd arg is undefined; its player face with no
            // roster is not immune (charmImmunity.js roster-miss law), so the
            // player-type target degrades to the prompt. The SUPPLIED face (roster
            // threaded by reference) is pinned by the gate test above.
            render(<MassSuggestionModal {...makeProps()} />);
            await selectAndConfirm('PlayerAlly');

            expect(isCharmedImmune).toHaveBeenCalledWith(expect.objectContaining({ name: 'PlayerAlly', type: 'player' }), undefined);

            expect(sendSavePrompt).toHaveBeenCalledTimes(1);
            const [promptCampaign, payload] = sendSavePrompt.mock.calls[0];
            expect(promptCampaign).toBe(campaignName);
            expect(payload).toEqual(expect.objectContaining({
                targetName: 'PlayerAlly',
                saveType: 'WIS',
                saveDc: 14,
                sourceName: 'Wizard1',
            }));
            expect(typeof payload.promptId).toBe('string');

            // The exact dispatched promptId is the one tracked for the listener.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'pendingSaveListenerPrompts',
                [payload.promptId],
                campaignName,
            );

            // The player's save answer belongs to the save-result lane, not the cast lane.
            expect(activeConditionWrites('PlayerAlly')).toHaveLength(0);
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addTargetResult).not.toHaveBeenCalled();
        });
    });
});