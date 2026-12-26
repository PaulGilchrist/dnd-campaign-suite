// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression pin (fixpass#564 — the #561 clear-first skip family, same-tick axis):
// CharReactions' four clear-first skip handlers (handleRedirectSkip /
// handleEnergyRedirectionSkip / handleSearingVengeanceSkip /
// handleCommandingPresenceSkip) guard a ref latch claimed SYNCHRONOUSLY before
// the first await and released at settle. Each skip IS a COMMIT face (the
// producer's onSkip writes an audit row), and the pickers' Skip/Escape lanes
// call onSkip RAW — so a same-tick double-press slips past a state-flag guard
// (the queued clear never lands before the second dispatch) and would duplicate
// the audit row (the #526 double-skip mutant class). The raw-dispatchEvent
// double-press shape is the reachable lane: React suppresses synthetic clicks
// on disabled re-rendered faces, and these skip faces are never disabled during
// the skip window. Mock fidelity: each lane's dispatch spy stands in for the
// real producer's onSkip 1:1 — one dispatch = one audit row — so the assertions
// below pin both latch legs: double-press → ONE dispatch, and a settled latch
// releases so a reopened picker skips again.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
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
// Mirrors the REAL SecondaryTargetModal skip lane 1:1: Skip/Escape call
// onSkip() RAW with no skip-window latch.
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
// Mirrors the REAL SearingVengeanceModal → CreatureSelectionModal skip lane:
// Skip/Escape call onSkip RAW, never disabled.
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
    resolveSpellDamageAtLevel: vi.fn(),
    isAutoHitSpell: vi.fn(() => false),
    resolveHealExpression: vi.fn(),
}));
vi.mock('../../services/ui/formatUtils.js', () => ({
    signFormatter: { format: (val) => (val >= 0 ? '+' : '') + val },
}));

import { useRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { executeHandler, skipSearingVengeance } from '../../services/automation/index.js';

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

// Runtime reads default to "nothing dynamic active" (the handlers-suite baseline).
function runtimeWith(overrides = {}) {
    useRuntimeValue.mockImplementation((_charKey, key) =>
        key in overrides ? overrides[key] : []);
}

// A hanging commit promise — the deferred-promise window (#553): the first
// press suspends inside the await, the queued clear has NOT flushed, and the
// same-tick second press re-enters the stale closure unless the ref latch
// stands it down.
function hangingCommit() {
    let resolveCommit;
    const promise = new Promise((r) => { resolveCommit = r; });
    return { promise, resolveCommit };
}

// The four family members. `wire(commitFn)` installs the lane's dispatch face
// and returns the spy whose call count = the real producer's audit-row count.
const lanes = [
    {
        label: 'handleRedirectSkip — Deflect Missiles (damageReductionHandler.js:405 onSkip commit)',
        reactionName: 'Deflect Missiles',
        pickerTestId: 'secondary-target-modal',
        skipTestId: 'skip-btn',
        wire: (commitFn) => {
            const onSkip = vi.fn(commitFn);
            executeHandler.mockResolvedValue({
                type: 'modal',
                modalName: 'deflectRedirect',
                payload: { title: 'Deflect Missiles — Redirect Force', targets: [{ name: 'Target1' }], onSkip },
            });
            return onSkip;
        },
    },
    {
        label: 'handleEnergyRedirectionSkip — Energy Redirection (reactionDamageHandler.js:1346 onSkip commit)',
        reactionName: 'Energy Redirection',
        pickerTestId: 'secondary-target-modal',
        skipTestId: 'skip-btn',
        wire: (commitFn) => {
            const onSkip = vi.fn(commitFn);
            executeHandler.mockResolvedValue({
                type: 'modal',
                modalName: 'energyRedirection',
                payload: { title: 'Energy Redirection — Redirect', targets: [{ name: 'Target1' }], onSkip },
            });
            return onSkip;
        },
    },
    {
        label: 'handleSearingVengeanceSkip — Searing Vengeance (skipSearingVengeance commit, searingVengeanceHandler.js:360)',
        reactionName: 'Searing Vengeance',
        pickerTestId: 'searing-vengeance-modal',
        skipTestId: 'sv-skip',
        wire: (commitFn) => {
            executeHandler.mockResolvedValue({
                type: 'modal',
                modalName: 'searingVengeance',
                payload: { name: 'Searing Vengeance', automation: { type: 'searing_vengeance' }, creatureTargets: [{ name: 'Enemy1' }] },
            });
            vi.mocked(skipSearingVengeance).mockImplementation(commitFn);
            return vi.mocked(skipSearingVengeance);
        },
    },
    {
        label: 'handleCommandingPresenceSkip — Commanding Presence (executeActionManeuvers.js:879 onSkip commit)',
        reactionName: 'Commanding Presence',
        pickerTestId: 'secondary-target-modal',
        skipTestId: 'skip-btn',
        wire: (commitFn) => {
            const onSkip = vi.fn(commitFn);
            executeHandler.mockResolvedValue({
                type: 'modal',
                modalName: 'commandingPresenceReaction',
                payload: { title: 'Commanding Presence — Choose Target', targets: [{ name: 'Target1' }], onSkip },
            });
            return onSkip;
        },
    },
];

describe('CharReactions - clear-first skip family ref latch (#564)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps mockReturnValue/mockImplementation (leak class) —
        // re-baseline EVERY overridable stub (the handlers-suite discipline).
        runtimeWith();
        getRuntimeValue.mockReturnValue(null);
        useLoggedDiceRoll.mockReturnValue({ rollAttack: vi.fn(), rollDamage: vi.fn() });
    });

    it.each(lanes)('$label — a same-tick double-skip is inert (ONE dispatch) and settle releases the latch so a reopened picker skips again', async ({ reactionName, pickerTestId, skipTestId, wire }) => {
        const { promise, resolveCommit } = hangingCommit();
        const dispatchSpy = wire(() => promise);

        render(<CharReactions {...createProps(reactionName)} />);
        fireEvent.click(screen.getByText(`${reactionName}:`));
        await waitFor(() => {
            expect(screen.getByTestId(pickerTestId)).toBeInTheDocument();
        });

        // LEG 1 — same-tick double-press: both clicks dispatch BEFORE React
        // re-renders — the queued clear never lands before the second dispatch,
        // so the second press re-enters the stale closure with the still-truthy
        // captured flag. The ref latch, claimed SYNCHRONOUSLY before the first
        // await, is the only guard in this window. Mutant (state-flag-only):
        // the dispatch face fires TWICE — the real producer would write TWO
        // audit rows for one skip (the #526 double-skip mutant class).
        const skipBtn = screen.getByTestId(skipTestId);
        await act(async () => {
            skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(dispatchSpy).toHaveBeenCalledTimes(1);

        // Settle: the single pending commit lands — picker closed, latch released.
        await act(async () => {
            resolveCommit();
        });
        expect(dispatchSpy).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId(pickerTestId)).not.toBeInTheDocument();

        // LEG 2 — reopen the same reaction lane and skip again: the released
        // latch re-arms. A forgotten release wedges this leg (the second skip
        // stands down and the dispatch count stays at 1) — a second skip is a
        // second, deliberate use, and it must commit its own audit row.
        fireEvent.click(screen.getByText(`${reactionName}:`));
        await waitFor(() => {
            expect(screen.getByTestId(pickerTestId)).toBeInTheDocument();
        });
        fireEvent.click(screen.getByTestId(skipTestId));
        await waitFor(() => {
            expect(dispatchSpy).toHaveBeenCalledTimes(2);
        });
        expect(screen.queryByTestId(pickerTestId)).not.toBeInTheDocument();
    });
});