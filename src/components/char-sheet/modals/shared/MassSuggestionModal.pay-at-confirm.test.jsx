// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-079 pay-at-confirm lane of MassSuggestionModal: the chooser opens UNPAID and
// the lv6 slot is spent + the spell cast log produced ONLY at Confirm (exactly one
// each); a second confirm click never re-spends (re-entry latch); a refused payment
// (no slot) closes with the refusal row as its only log and no conditions — while a
// FREE CAST (freeCastUsed) is a completed payment and proceeds; Skip spends nothing. Sibling lanes (do not re-grow here): base render/NPC-dispatch →
// MassSuggestionModal.test.jsx; save-result events → MassSuggestionModal.saveResults
// .test.jsx; dismiss → MassSuggestionModal.save-dismissed.test.jsx; open-lane gate →
// useSpellMetamagicGates.sp079-*.test.js; payload producer →
// modalSpells.massSuggestion-pay-at-confirm.test.js.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
    addTargetResult: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// SP-079: the confirm lane is the ONLY place the lv6 slot is spent + the ONLY
// producer of the spell cast log. Mock it so the ledger is observable.
vi.mock('../../../../services/rules/spells/spellPreparationService.js', () => ({
    prepareSpellCast: vi.fn(),
    isFreeCastAuthorized: vi.fn(() => false),
    isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// B2-4 charm-immunity-service-law (#34): the modal consults the charm oracle
// per target on confirm; this lane owns pay-at-confirm, NOT the gate (the base
// lane's 'charm-immunity gate' describe owns the consultation pins). Mocked
// wholesale with a false default so the bestiary never loads and the lane's
// pins stay byte-identical; the beforeEach re-stub prevents leaks.
vi.mock('../../../../services/rules/features/charmImmunity.js', () => ({
    isCharmedImmune: vi.fn(() => Promise.resolve(false)),
}));

import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../../services/rules/spells/spellPreparationService.js';
import { isCharmedImmune } from '../../../../services/rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'DivinationWizard',
    level: 20,
    proficiency: 6,
    class: { name: 'Wizard' },
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    spellAbilities: { spell_slots_level_6: 2, saveDc: 19 },
};

const baseAction = {
    name: 'Mass Suggestion',
    automation: { type: 'mass_suggestion' },
};

const baseCombatSummary = {
    creatures: [
        { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, saveBonuses: { wis: 1 } },
        { name: 'Bandit 2', type: 'npc', currentHp: 11, maxHp: 11, saveBonuses: { wis: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'WIS',
        saveDc: 19,
        // SP-079 pay-at-confirm flags threaded from the open lane:
        deferSlotPayment: true,
        slotLevel: 6,
        castingTime: 'Action',
        onClose: vi.fn(),
        ...overrides,
    };
}

async function selectAndConfirm() {
    fireEvent.click(screen.getByRole('checkbox', { name: /Bandit 1/ }));
    await waitFor(() => {
        expect(screen.getByRole('button', { name: /Mass Suggestion \(1\)/ })).toBeEnabled();
    });
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Mass Suggestion \(1\)/ }));
    });
}

function spellLogs() {
    return addEntry.mock.calls.filter(c => c[1].type === 'spell');
}

beforeEach(() => {
    vi.resetAllMocks();
    isCharmedImmune.mockResolvedValue(false);
    getCombatSummary.mockReturnValue(baseCombatSummary);
    addEntry.mockResolvedValue(undefined);
    prepareSpellCast.mockResolvedValue({ modifiedSpell: { level: 6 }, metaCtx: {}, slotConsumed: true });
    isFreeCastAuthorized.mockReturnValue(false);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('SP-079 MassSuggestionModal pay-at-confirm', () => {
    it('OPEN then SKIP: spends nothing, emits no log at all, just closes', async () => {
        const onClose = vi.fn();
        render(<MassSuggestionModal {...makeProps({ onClose })} />);

        // Merely opening the chooser must not spend the deferred slot.
        expect(prepareSpellCast).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Skip' })); });

        expect(prepareSpellCast).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('CONFIRM: pays exactly one lv6 slot, logs one spell entry, resolves saves normally — and a second confirm click never re-spends', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.26); // save roll 6 + 1 = 7 < DC 19 → fail
        render(<MassSuggestionModal {...makeProps()} />);
        await selectAndConfirm();

        await waitFor(() => {
            expect(prepareSpellCast).toHaveBeenCalledTimes(1);
        });
        expect(prepareSpellCast).toHaveBeenCalledWith(
            { name: 'Mass Suggestion', level: 6 },
            {},
            expect.objectContaining({ playerName: 'DivinationWizard', campaignName }),
        );

        await waitFor(() => {
            expect(spellLogs()).toHaveLength(1);
        });
        expect(spellLogs()[0][1]).toEqual(expect.objectContaining({
            type: 'spell',
            characterName: 'DivinationWizard',
            spellName: 'Mass Suggestion',
            spellLevel: 6,
            saveDC: 19,
            castingTime: 'Action',
            concentration: false,
        }));

        // Paying at confirm must not short-circuit the normal save/charmed lane.
        await waitFor(() => {
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'DivinationWizard',
                targetName: 'Bandit 1',
                effects: [{ type: 'charmed', condition: 'charmed' }],
                campaignName,
                rounds: 14400,
                until: 'longRest',
            });
        });

        // Re-entry latch: a repeated confirm click must never re-spend the slot.
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Mass Suggestion \(1\)/ }));
        });
        expect(prepareSpellCast).toHaveBeenCalledTimes(1);
        expect(spellLogs()).toHaveLength(1);
    });

    // #1171 (S91 F2): the corrupt-payload face of the retired `castingTime || 'Action'`
    // tail. The producer (modalSpells.js handleMassSuggestion) always stamps the prop
    // from the cast row's disk casting_time, so a healthy payload carries it (the CONFIRM
    // test above is the byte-identity control); this face proves the consumer boundary is
    // honest when the prop is ABSENT: loud guard + the cast log row omits castingTime
    // (no fabricated "Action") + the slot spend and saves still proceed (the field is
    // display-only — the #1151[b] bane valve).
    it('CORRUPT payload (no castingTime): loud guard, the cast log row omits castingTime, slot spend + saves proceed — no fabricated "Action"', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.26); // save roll 6 + 1 = 7 < DC 19 → fail
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            render(<MassSuggestionModal {...makeProps({ castingTime: undefined })} />);
            await selectAndConfirm();

            // The slot spend proceeds despite the missing display field.
            await waitFor(() => {
                expect(prepareSpellCast).toHaveBeenCalledTimes(1);
            });

            await waitFor(() => {
                expect(spellLogs()).toHaveLength(1);
            });
            // The guard fired loudly, naming the defect + the honest absence...
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('carries no castingTime'));
            // ...and the cast log row honestly omits castingTime (no fabricated "Action").
            const logRow = spellLogs()[0][1];
            expect(logRow.castingTime).toBeUndefined();
            expect(logRow).toEqual(expect.objectContaining({
                type: 'spell',
                characterName: 'DivinationWizard',
                spellName: 'Mass Suggestion',
                spellLevel: 6,
            }));

            // The save/charmed lane still resolves — the cast is unaffected by the
            // missing display field.
            await waitFor(() => {
                expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                    targetName: 'Bandit 1',
                    effects: [{ type: 'charmed', condition: 'charmed' }],
                }));
            });
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('NO SLOT: refused cast — closes with the refusal row as its only log, spends nothing, applies no conditions', async () => {
        prepareSpellCast.mockResolvedValue({ modifiedSpell: { level: 6 }, metaCtx: {}, slotConsumed: false, freeCastUsed: false });
        const onClose = vi.fn();
        render(<MassSuggestionModal {...makeProps({ onClose })} />);
        await selectAndConfirm();

        await waitFor(() => { expect(onClose).toHaveBeenCalledTimes(1); });
        expect(prepareSpellCast).toHaveBeenCalledTimes(1);
        // The refusal row is the ONLY log the cast produces — no spell cast,
        // no ability_use: an exact call count subsumes the spell-log absence.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'mass_suggestion_refused',
            reason: 'no_slot',
            characterName: 'DivinationWizard',
        }));
        expect(addExpiration).not.toHaveBeenCalled();
    });

    // The refusal boundary's other face: a free cast IS a completed payment.
    // prepareSpellCast returning { slotConsumed: false, freeCastUsed: true } must
    // PROCEED (spell log + saves) — NOT take the no_slot refusal. Falsifier:
    // tightening the gate to !slotConsumed alone would fail this test.
    it('FREE CAST (no slot, freeCastUsed): the cast PROCEEDS — spell log + saves, no refusal row', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.26); // save roll fails → charmed lane runs
        prepareSpellCast.mockResolvedValue({ modifiedSpell: { level: 6 }, metaCtx: {}, slotConsumed: false, freeCastUsed: true });
        render(<MassSuggestionModal {...makeProps()} />);
        await selectAndConfirm();

        await waitFor(() => {
            expect(spellLogs()).toHaveLength(1);
        });
        await waitFor(() => {
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Bandit 1',
                effects: [{ type: 'charmed', condition: 'charmed' }],
            }));
        });
        // The ONLY log the cast produces beyond the spell row + ability_use is never
        // a refusal: no_slot never fires when a free cast paid.
        expect(addEntry.mock.calls.some(c => c[1].automationType === 'mass_suggestion_refused')).toBe(false);
    });

    // fixpass#1254 (B5-13 S207 batch 4 — #1248 §8.3(b), the consumer-side twin
    // of #1080's producer guard in modalSpells.js): the retired `slotLevel || 6`
    // tail FABRICATED Mass Suggestion's base level onto a falsy slotLevel prop
    // and PAID the slot at confirm. Producer census: modalSpells.js authors the
    // slot level — its #1080 `== null` guard refuses the both-null face but
    // lets a 0 through, and the disk row authors level 6 (2024/spells.json:8799)
    // — so the remaining falsy face (a 0/'' level row) is corrupt-only for a
    // 6th-level spell. The guard refuses LOUDLY — no slot spent, no saves (the
    // #1171 display-only valve does NOT apply — the slot is a game resource).
    // Falsifier: reverting the guard laundries 0 → 6 and pays a lv6 slot → the
    // prepareSpellCast-not-called assertion fails.
    it('CORRUPT payload (slotLevel 0): loud guard, refuses the cast — no slot spent, no saves (B5-13, fixpass#1254)', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        try {
            render(<MassSuggestionModal {...makeProps({ slotLevel: 0, onClose })} />);
            await selectAndConfirm();

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledTimes(1);
            });
            // The guard fired loudly, naming the defect.
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('carries no valid slotLevel'));
            // No slot spent, no saves, no log rows — the cast is refused.
            expect(prepareSpellCast).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });
});
