// @maintained-by-ai 2026-12-19
// W10(a) SPEND ON CONFIRM transport pin (owner ruling 2026-12-19 BATCH 5 item
// 6 — the #821 fleet pattern): CharReactions' handleRedirectConfirm now
// surfaces the producer's confirm-leg refusal popup instead of dropping it
// (byte-twin of the adjacent handleEnergyRedirectionConfirm leg). The
// deflectRedirect producer (damageReductionHandler handleRedirect) re-gates
// the Focus/Ki bucket fresh at confirm — a picker-dwell drain / corrupt
// bucket returns {type:'popup', payload:{...}}; a dropped popup would make
// the refusal silent (the W13=A honesty contract + the #807 seam-drop class).
// The handler-level spend/refusal faces are pinned in
// damageReductionHandler.redirect.test.js — THIS file pins the HOST transport
// only: confirm → popup returned → setPopupHtml surfaces it; a void-returning
// (success) confirm leg surfaces nothing. Harness template: the
// CharReactions.skipLatch.test.jsx lane family (same component +
// SecondaryTargetModal mock shape, 1:1).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';

const { mockSetPopupHtml } = vi.hoisted(() => ({ mockSetPopupHtml: vi.fn() }));

vi.mock('../common/popup.jsx', () => ({
    default: ({ children }) => React.createElement('div', { 'data-testid': 'popup' }, children),
}));
vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'spell-detail-popup' }, null),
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
// (the picked target name); this mock mirrors that lane 1:1.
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
    // TRUE here (the handlers suite pins false): the row must route through
    // handleReactionClick → handleAutomationReaction → executeHandler → the
    // modal result this file controls.
    hasAutomation: vi.fn(() => true),
    hasSpeedyOpportunityDisadvantage: vi.fn(() => false),
}));
vi.mock('../../services/combat/chargeEconomy.js', () => ({
    chargeSlot: vi.fn(() => false),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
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
vi.mock('../../services/automation/handlers/reactions/reactionSpellHandler.js', () => ({
    applyWarCasterReaction: vi.fn(),
}));
vi.mock('../../services/automation/handlers/reactions/reactionBonusHandler.js', () => ({
    applyInspiringMovement: vi.fn(),
}));
vi.mock('./useAttackDamageResolution.js', () => ({
    normalizeAutoDamage: vi.fn(),
    resolveAttackDamageStandalone: vi.fn(),
}));
vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
    useSpellMetamagicFlow: vi.fn(() => ({
        pendingMetamagic: null,
        gateMetamagic: vi.fn(),
        handleConfirm: vi.fn(),
        handleSkip: vi.fn(),
    })),
}));
vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
    useSpellUpcastFlow: vi.fn(() => ({ buildUpcastLevels: vi.fn(() => []) })),
}));
vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
    useSpellPositionResolver: vi.fn(() => ({
        resolvePositions: vi.fn(),
        cachedPosRef: { current: null },
    })),
}));
vi.mock('../../hooks/combat/useSpellCastExecutor.js', () => ({
    useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));
vi.mock('../../services/rules/core/spellDamageUtils.js', () => ({
    resolveSpellDamageAtLevel: vi.fn(() => 0),
    isAutoHitSpell: vi.fn(() => false),
    resolveHealExpression: vi.fn(() => 0),
}));
vi.mock('../../services/ui/formatUtils.js', () => ({
    signFormatter: { format: (val) => (val >= 0 ? '+' : '') + val },
}));

import { useRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { executeHandler } from '../../services/automation/index.js';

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

// The deflectRedirect picker the host renders — onTargetSelected stands in
// for the producer's confirm leg (the real one lives in
// damageReductionHandler handleRedirect).
function wireRedirectPicker(onTargetSelected) {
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

async function openPicker() {
    render(<CharReactions {...createProps('Deflect Attacks')} />);
    fireEvent.click(screen.getByText('Deflect Attacks:'));
    await waitFor(() => {
        expect(screen.getByTestId('secondary-target-modal')).toBeInTheDocument();
    });
}

describe('CharReactions - deflectRedirect confirm-leg popup transport (W10(a))', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps mockReturnValue/mockImplementation (leak class)
        // — re-baseline EVERY overridable stub (the skipLatch-suite discipline).
        useRuntimeValue.mockImplementation(() => []);
        getRuntimeValue.mockReturnValue(null);
        useLoggedDiceRoll.mockReturnValue({ rollAttack: vi.fn(), rollDamage: vi.fn() });
    });

    it('a refusal-returning confirm leg surfaces its popup via setPopupHtml', async () => {
        const refusalPayload = {
            type: 'automation_info',
            name: 'Deflect Attacks',
            description: 'Deflect Attacks: You need 1 focus points to redirect force. You only have 0.',
        };
        const onTargetSelected = vi.fn(async () => ({ type: 'popup', payload: refusalPayload }));
        wireRedirectPicker(onTargetSelected);

        await openPicker();
        fireEvent.click(screen.getByTestId('confirm-btn'));

        await waitFor(() => {
            expect(mockSetPopupHtml).toHaveBeenCalledWith(refusalPayload);
        });
        expect(onTargetSelected).toHaveBeenCalledWith('Target1');
        // The picker closed on the confirm press.
        expect(screen.queryByTestId('secondary-target-modal')).not.toBeInTheDocument();
    });

    it('a void-returning (success) confirm leg surfaces no popup', async () => {
        const onTargetSelected = vi.fn(async () => undefined);
        wireRedirectPicker(onTargetSelected);

        await openPicker();
        fireEvent.click(screen.getByTestId('confirm-btn'));

        await waitFor(() => {
            expect(onTargetSelected).toHaveBeenCalledWith('Target1');
        });
        expect(mockSetPopupHtml).not.toHaveBeenCalled();
    });
});