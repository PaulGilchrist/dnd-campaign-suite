// @maintained-by-ai 2026-12-21
// #24 (owner ruling 2026-12-20 — W-REACTION wave): the reaction-charge seam
// split in CharReactions.handleAutomationReaction. The pre-ruling host charged
// the reaction bucket at DISPATCH (`charge: true` on the gate) BEFORE any
// picker opened — cancelling a picker-opening reaction left it spent with
// actionEconomy ON. The ruling's end state, pinned here lane by lane:
//  - host-wired modal lanes (deflectRedirect et al — HOST_WIRED_CONFIRM_MODAL_
//    NAMES): the charge lands at the CONFIRM seam; skip/cancel = unspent;
//    confirm = exactly one charge with the exact reaction-bucket args.
//  - the Reactive-Spell picker: opening + dismissing = unspent; the cast
//    confirm charges exactly once; a REFUSED cast (applyWarCasterReaction
//    !ok) stays unspent.
//  - picker-less faces: the attack_roll charges at RESOLVE (the roll IS the
//    reaction firing — the Stand/OA idiom, ORDERED charge BEFORE rollAttack);
//    the popup automation_info charges at RESOLVE **only on the handler-stamped
//    resolution marker** (`resolved: true`) — see ledger #21 below.
//  - self-applying modal lanes (bendFateChoice et al — confirm lives inside
//    the modal component, no host callback): charge at open (= today), pinned
//    as the documented follow-on boundary.
// ledger #21 (owner ruling 2026-12-21 — Design I, resolution-marked + F-980-B):
// the picker-less popup face used to charge on EVERY non-picker result, refusals
// included (counterSpellHandler's "Nothing spent."-class refusals burned the
// reaction). The ruling: "refusals do NOT charge" = RAW → the popup face charges
// ONLY if the handler stamped `resolved: true` (the committed-use verdict rides
// the result — the SP-005 precedent). "Refusals do NOT charge" is the DEFAULT by
// construction (an unmarked popup = a refusal). F-980-B folds in the data-hole
// faces: the degenerate (null) + unrecognized shapes committed nothing → charge
// NOTHING. The 7 monster reaction lanes + the handler-side cost resources are
// UNCHANGED (out of this lane's fence).
// Harness template: the CharReactions.redirectConfirm.test.jsx lane family
// (same component + SecondaryTargetModal mock shape, 1:1) + the
// CharReactions.reactiveSpell.test.jsx picker wiring (SpellDetailPopup cast
// button, applyWarCasterReaction, getTargetFromAttacker).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';

const { mockSetPopupHtml } = vi.hoisted(() => ({ mockSetPopupHtml: vi.fn() }));

vi.mock('../common/popup.jsx', () => ({
    // onClickOrKeyDown is wired so the ReactiveSpellPicker's dismiss leg is
    // exercisable (its rows stopPropagation, so the spell rows never bubble).
    default: ({ children, onClickOrKeyDown }) =>
        React.createElement('div', { 'data-testid': 'popup', onClick: onClickOrKeyDown }, children),
}));
vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
    default: ({ spell, onCast }) =>
        React.createElement('div', { 'data-testid': 'spell-detail-popup' },
            React.createElement('span', null, spell.name),
            React.createElement('button', { 'data-testid': 'detail-cast-btn', onClick: () => onCast(spell, {}) }, 'Cast'),
        ),
}));
vi.mock('./popups/MetamagicPopup.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'metamagic-popup' }, null),
}));
vi.mock('./modals/arcane/ArcaneWardRestoreModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'arcane-ward-restore' }, null),
}));
vi.mock('./modals/divine/BastionOfLawSpendModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'bastion-of-law-spend' }, null),
}));
// The REAL SecondaryTargetModal confirm face is onClick → onTargetSelected
// (the picked target name); this mock mirrors that lane 1:1 (redirectConfirm
// template).
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
    default: ({ title, onTargetSelected, onSkip }) =>
        React.createElement('div', { 'data-testid': 'secondary-target-modal' },
            React.createElement('span', { 'data-testid': 'modal-title' }, title),
            React.createElement('button', { 'data-testid': 'confirm-btn', onClick: () => onTargetSelected('Target1') }, 'Confirm'),
            React.createElement('button', { 'data-testid': 'skip-btn', onClick: () => onSkip() }, 'Skip'),
        ),
}));
vi.mock('./modals/BendFateModal.jsx', () => ({
    default: ({ onClose }) =>
        React.createElement('div', { 'data-testid': 'bend-fate-modal', onClick: onClose }, null),
}));
vi.mock('./modals/BoonFateModal.jsx', () => ({
    default: ({ onClose }) =>
        React.createElement('div', { 'data-testid': 'boon-fate-modal', onClick: onClose }, null),
}));
vi.mock('./modals/StepsOfTheFeyTauntModal.jsx', () => ({
    default: ({ onClose }) =>
        React.createElement('div', { 'data-testid': 'steps-of-fey-modal', onClick: onClose }, null),
}));
vi.mock('./modals/SearingVengeanceModal.jsx', () => ({
    default: ({ onConfirm, onSkip }) =>
        React.createElement('div', { 'data-testid': 'searing-vengeance-modal' },
            React.createElement('button', { 'data-testid': 'sv-confirm', onClick: () => onConfirm([{ name: 'Enemy1' }]) }, 'Confirm'),
            React.createElement('button', { 'data-testid': 'sv-skip', onClick: onSkip }, 'Skip'),
        ),
}));
vi.mock('../../services/ui/spellSectionUtils.js', () => ({
    getReactionSpellNames: vi.fn(() => new Set()),
    applyPotentSpellcasting: vi.fn((s) => s),
}));
vi.mock('../../services/character/featureCategories.js', () => ({
    getCategories: vi.fn(() => ({ featuresToIgnore: [] })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: (html) => html }));
vi.mock('../../hooks/combat/useActionPopup.js', () => ({
    buildFeatureDetailHtml: vi.fn((reaction) => `<div>${reaction.name}</div>`),
}));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn(),
}));
vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
    useDiceRollPopup: vi.fn(() => ({ setPopupHtml: mockSetPopupHtml })),
}));
vi.mock('../../services/combat/baseCombatActions.js', () => ({
    OPPORTUNITY_ATTACK: { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
    MELEE_REACH_FEET: 5,
}));
vi.mock('../../services/combat/automation/automationService.js', () => ({
    // TRUE here: the row routes through handleReactionClick →
    // handleAutomationReaction → executeHandler (redirectConfirm template).
    hasAutomation: vi.fn(() => true),
    hasSpeedyOpportunityDisadvantage: vi.fn(() => false),
}));
vi.mock('../../services/combat/chargeEconomy.js', () => ({
    // The pin target: this file owns the charge SEAM census (call count +
    // exact args + ordering) for every result shape.
    chargeSlot: vi.fn(() => false),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ round: 1, creatures: [{ name: 'Thug 1' }] }),
    getTargetFromAttacker: vi.fn(() => ({ name: 'Thug 1' })),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
    confirmSearingVengeance: vi.fn(),
    skipSearingVengeance: vi.fn(),
}));
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id' })),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));
const mockApplyWarCasterReaction = vi.fn();
vi.mock('../../services/automation/handlers/reactions/reactionSpellHandler.js', () => ({
    applyWarCasterReaction: (...args) => mockApplyWarCasterReaction(...args),
}));
vi.mock('../../services/automation/handlers/reactions/reactionBonusHandler.js', () => ({
    applyInspiringMovement: vi.fn(),
}));
vi.mock('./useAttackDamageResolution.js', () => ({
    normalizeAutoDamage: vi.fn(),
    resolveAttackDamageStandalone: vi.fn(),
}));
const mockGateMetamagic = vi.fn();
vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
    useSpellMetamagicFlow: vi.fn(() => ({
        pendingMetamagic: null,
        gateMetamagic: (...args) => mockGateMetamagic(...args),
        handleConfirm: vi.fn(),
        handleSkip: vi.fn(),
    })),
}));
vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
    useSpellUpcastFlow: vi.fn(() => ({ buildUpcastLevels: vi.fn(() => []) })),
}));
vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
    useSpellPositionResolver: vi.fn(() => ({
        resolvePositions: vi.fn().mockResolvedValue(null),
        cachedPosRef: { current: null },
    })),
}));
vi.mock('../../hooks/combat/useSpellCastExecutor.js', () => ({
    useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));
vi.mock('../../services/rules/core/spellDamageUtils.js', () => ({
    resolveSpellDamageAtLevel: vi.fn(() => 0),
    isAutoHitSpell: vi.fn(() => false),
    resolveHealExpression: vi.fn(),
}));
vi.mock('../../services/ui/formatUtils.js', () => ({
    signFormatter: { format: (val) => (val >= 0 ? '+' : '') + val },
}));

import { useRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';
import { executeHandler } from '../../services/automation/index.js';
import { addEntry } from '../../services/ui/logService.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'TestFighter',
    level: 5,
    class: { name: 'Fighter' },
    reactions: [],
    attacks: [],
    spellAbilities: {
        modifier: 3,
        toHit: 6,
        saveDc: 13,
        spells: [],
    },
    abilities: [
        { name: 'Strength', bonus: 3 },
    ],
    _trackedResources: {},
};

function createProps(reactionName) {
    const playerStats = {
        ...basePlayerStats,
        automation: {
            reactions: [{ name: reactionName, description: `${reactionName} reaction.`, automation: { type: 'test_lane' } }],
        },
    };
    return {
        playerStats,
        campaignName,
        cannotAct: false,
        mapName: null,
        characters: [],
    };
}

// The exact reaction-bucket charge args every seam must produce.
const REACTION_CHARGE_ARGS = { creatureName: 'TestFighter', bucket: 'reaction', campaignName };

function wireRedirectPicker(onTargetSelected = vi.fn(async () => undefined)) {
    executeHandler.mockResolvedValue({
        type: 'modal',
        modalName: 'deflectRedirect',
        payload: {
            title: 'Deflect Attacks — Redirect Force',
            targets: [{ name: 'Target1' }],
            onTargetSelected,
            onSkip: vi.fn(),
        },
    });
}

async function pressAndOpenModal(reactionName) {
    render(<CharReactions {...createProps(reactionName)} />);
    fireEvent.click(screen.getByText(`${reactionName}:`));
    await waitFor(() => {
        expect(screen.getByTestId('secondary-target-modal')).toBeInTheDocument();
    });
}

describe('CharReactions - #24 reaction charge seam split', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps mockReturnValue/mockImplementation (leak class)
        // — re-baseline EVERY overridable stub (the skipLatch-suite discipline).
        useRuntimeValue.mockImplementation(() => []);
        getRuntimeValue.mockReturnValue(null);
        useLoggedDiceRoll.mockReturnValue({ rollAttack: vi.fn(), rollDamage: vi.fn() });
        chargeSlot.mockReturnValue(false); // honest enforcement-off value
        mockApplyWarCasterReaction.mockResolvedValue({ ok: true });
    });

    describe('host-wired modal lane (deflectRedirect)', () => {
        it('opening the picker charges NOTHING (the pre-ruling dispatch charge is gone)', async () => {
            wireRedirectPicker();
            await pressAndOpenModal('Deflect Attacks');

            expect(chargeSlot).not.toHaveBeenCalled();
        });

        it('skip charges NOTHING — cancel leaves the reaction unspent', async () => {
            wireRedirectPicker();
            await pressAndOpenModal('Deflect Attacks');
            fireEvent.click(screen.getByTestId('skip-btn'));

            await waitFor(() => {
                expect(screen.queryByTestId('secondary-target-modal')).not.toBeInTheDocument();
            });
            expect(chargeSlot).not.toHaveBeenCalled();
        });

        it('confirm charges exactly once with the exact reaction-bucket args', async () => {
            wireRedirectPicker();
            await pressAndOpenModal('Deflect Attacks');
            expect(chargeSlot).not.toHaveBeenCalled();

            fireEvent.click(screen.getByTestId('confirm-btn'));

            await waitFor(() => {
                expect(chargeSlot).toHaveBeenCalledTimes(1);
            });
            expect(chargeSlot).toHaveBeenCalledWith(REACTION_CHARGE_ARGS);
        });
    });

    // ledger #21 (owner ruling — Design I, resolution-marked + F-980-B): the
    // picker-less popup face charges ONLY on the handler-stamped resolution
    // marker (`resolved: true`). "Refusals do NOT charge" is the DEFAULT by
    // construction (an unmarked popup is a refusal — nothing committed), and the
    // degenerate/unrecognized data-hole faces charge NOTHING (F-980-B: a data
    // hole committed nothing). The attack_roll lane is unchanged (the roll IS
    // the reaction firing — it charges at resolve).
    describe('picker-less lanes (charge at resolve ONLY on the resolution marker — ledger #21)', () => {
        it('attack_roll charges at resolve, ORDERED before the roll', async () => {
            const events = [];
            chargeSlot.mockImplementation(() => { events.push('charge'); return false; });
            useLoggedDiceRoll.mockReturnValue({
                rollAttack: vi.fn(() => { events.push('roll'); }),
                rollDamage: vi.fn(),
            });
            executeHandler.mockResolvedValue({
                type: 'attack_roll',
                payload: {
                    attack: { name: 'Reactive Strike', hitBonus: 5, damage: '1d6', damageType: 'Thunder' },
                    targetName: 'Goblin 1',
                },
            });

            render(<CharReactions {...createProps('Reactive Strike')} />);
            fireEvent.click(screen.getByText('Reactive Strike:'));

            await waitFor(() => {
                expect(events).toEqual(['charge', 'roll']);
            });
            expect(chargeSlot).toHaveBeenCalledTimes(1);
            expect(chargeSlot).toHaveBeenCalledWith(REACTION_CHARGE_ARGS);
        });

        // Class A corrupt-face refusal pin (#1098 attack-lane family — the
        // searingVengeanceHandler data-hole twin): a reaction attack_roll
        // payload whose attack carries no damageType is corrupt (every reaction
        // handler's payload derives from sheet rows — equipment.json census) —
        // refuse LOUDLY with the press-facing data-hole shape (console.error +
        // refusal row + popup) BEFORE the charge: #24 "no charge unless the
        // use committed" — a corrupt payload commits nothing, so it charges
        // NOTHING. The retired `|| 'Slashing'` tail would have fabricated a
        // type into the roll options.
        it('attack_roll with a typeless payload attack charges NOTHING and refuses loudly (row + popup)', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const rollAttackSpy = vi.fn();
            useLoggedDiceRoll.mockReturnValue({ rollAttack: rollAttackSpy, rollDamage: vi.fn() });
            executeHandler.mockResolvedValue({
                type: 'attack_roll',
                payload: {
                    attack: { name: 'Reactive Strike', hitBonus: 5, damage: '1d6' },
                    targetName: 'Goblin 1',
                },
            });

            render(<CharReactions {...createProps('Reactive Strike')} />);
            fireEvent.click(screen.getByText('Reactive Strike:'));

            await waitFor(() => {
                expect(mockSetPopupHtml).toHaveBeenCalledTimes(1);
            });
            expect(chargeSlot).not.toHaveBeenCalled();
            expect(rollAttackSpy).not.toHaveBeenCalled();
            expect(mockSetPopupHtml).toHaveBeenCalledWith({
                type: 'automation_info',
                name: 'Reactive Strike',
                description: 'Reactive Strike refused: the attack row carries no damage type. Nothing spent.',
            });
            const refusal = addEntry.mock.calls
                .map(c => c[1]).find(e => e.automationType === 'reactive_strike_refused');
            expect(refusal).toBeTruthy();
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(String(errSpy.mock.calls[0][0])).toContain('no damageType');
            errSpy.mockRestore();
        });

        it('popup automation_info WITH the resolution marker charges at resolve (ledger #21 Design I)', async () => {
            // The committed-use face: the handler stamped `resolved: true` (the
            // verdict-rides-the-result contract idiom).
            executeHandler.mockResolvedValue({
                type: 'popup',
                payload: { type: 'automation_info', name: 'Defensive Duelist', description: 'activated' },
                resolved: true,
            });

            render(<CharReactions {...createProps('Defensive Duelist')} />);
            fireEvent.click(screen.getByText('Defensive Duelist:'));

            await waitFor(() => {
                expect(chargeSlot).toHaveBeenCalledTimes(1);
            });
            expect(chargeSlot).toHaveBeenCalledWith(REACTION_CHARGE_ARGS);
        });

        it('popup automation_info WITHOUT the marker (a refusal) charges NOTHING — "refusals do NOT charge" is the default (ledger #21)', async () => {
            // counterSpellHandler's "Nothing spent."-class refusal shape: a
            // shape-identical automation_info popup with NO resolution marker.
            // Pre-fix this charged the reaction; the ruling makes no-charge the
            // default for every unmarked (refusal) popup.
            executeHandler.mockResolvedValue({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Counterspell',
                    description: 'Counterspell — Reaction already used this round. Spell slot level 3 returned. Nothing spent.',
                    automation: { type: 'reaction_counterspell' },
                },
            });

            render(<CharReactions {...createProps('Counterspell')} />);
            fireEvent.click(screen.getByText('Counterspell:'));

            // The refusal popup still surfaces (honest denial), but the reaction
            // is NOT charged.
            await waitFor(() => {
                expect(mockSetPopupHtml).toHaveBeenCalled();
            });
            expect(chargeSlot).not.toHaveBeenCalled();
        });

        it('degenerate null result (a data hole) charges NOTHING — F-980-B', async () => {
            // The handler returned null (no automation / no actionable entry / no
            // registered handler) — the feature committed NOTHING, so the reaction
            // is not charged (the pre-fix degenerate face burned it).
            executeHandler.mockResolvedValue(null);

            render(<CharReactions {...createProps('No Handler Feature')} />);
            fireEvent.click(screen.getByText('No Handler Feature:'));

            // The feature-detail popup still renders (informational), no charge.
            await waitFor(() => {
                expect(mockSetPopupHtml).toHaveBeenCalled();
            });
            expect(chargeSlot).not.toHaveBeenCalled();
        });

        it('unrecognized result shape (a data hole) charges NOTHING — F-980-B', async () => {
            // An unknown handler shape committed nothing provable — no charge.
            executeHandler.mockResolvedValue({ type: 'some_unknown_shape', payload: {} });

            render(<CharReactions {...createProps('Mystery Feature')} />);
            fireEvent.click(screen.getByText('Mystery Feature:'));

            await waitFor(() => {
                expect(mockSetPopupHtml).toHaveBeenCalled();
            });
            expect(chargeSlot).not.toHaveBeenCalled();
        });
    });

    describe('Reactive-Spell picker lane (charge at the cast confirm)', () => {
        async function openReactivePicker() {
            executeHandler.mockResolvedValue({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Reactive Spell',
                    description: 'info',
                    eligibleSpells: [{ name: 'Fire Bolt', level: 0, casting_time: '1 action', range: '120 feet', prepared: 'Always' }],
                },
            });
            render(<CharReactions {...createProps('Reactive Spell')} />);
            fireEvent.click(screen.getByText('Reactive Spell:'));
            await waitFor(() => {
                expect(screen.getByText('Fire Bolt')).toBeInTheDocument();
            });
        }

        it('opening the picker charges NOTHING; dismissing it keeps the reaction unspent', async () => {
            await openReactivePicker();
            expect(chargeSlot).not.toHaveBeenCalled();

            fireEvent.click(screen.getByTestId('popup'));

            await waitFor(() => {
                expect(screen.queryByText('Fire Bolt')).not.toBeInTheDocument();
            });
            expect(chargeSlot).not.toHaveBeenCalled();
        });

        it('the cast confirm charges exactly once with the exact reaction-bucket args', async () => {
            await openReactivePicker();
            expect(chargeSlot).not.toHaveBeenCalled();

            fireEvent.click(screen.getByText('Fire Bolt'));
            fireEvent.click(await screen.findByTestId('detail-cast-btn'));

            await waitFor(() => {
                expect(chargeSlot).toHaveBeenCalledTimes(1);
            });
            expect(chargeSlot).toHaveBeenCalledWith(REACTION_CHARGE_ARGS);
            await waitFor(() => expect(mockGateMetamagic).toHaveBeenCalled());
        });

        it('a refused cast (applyWarCasterReaction !ok) leaves the reaction unspent', async () => {
            mockApplyWarCasterReaction.mockResolvedValue({ ok: false, refused: 'Once per round.' });
            await openReactivePicker();

            fireEvent.click(screen.getByText('Fire Bolt'));
            fireEvent.click(await screen.findByTestId('detail-cast-btn'));

            await waitFor(() => expect(mockApplyWarCasterReaction).toHaveBeenCalled());
            expect(mockGateMetamagic).not.toHaveBeenCalled();
            expect(chargeSlot).not.toHaveBeenCalled();
        });
    });

    describe('self-applying modal lane (the documented follow-on boundary)', () => {
        it('bendFateChoice charges at OPEN (= today) — its confirm lives inside the modal component', async () => {
            executeHandler.mockResolvedValue({
                type: 'modal',
                modalName: 'bendFateChoice',
                payload: { d4Roll: { total: 3 }, lastAttack: { d20: 15, bonus: 5 } },
            });

            render(<CharReactions {...createProps('Bend Luck')} />);
            fireEvent.click(screen.getByText('Bend Luck:'));

            await waitFor(() => {
                expect(screen.getByTestId('bend-fate-modal')).toBeInTheDocument();
            });
            // The #24 deferral applies ONLY to host-wired confirm lanes; the
            // self-applying modals keep the charge at open until a follow-on
            // wires their confirm seams (the modal files are outside the
            // ruling's fence — see HOST_WIRED_CONFIRM_MODAL_NAMES).
            expect(chargeSlot).toHaveBeenCalledTimes(1);
            expect(chargeSlot).toHaveBeenCalledWith(REACTION_CHARGE_ARGS);
        });
    });
});
