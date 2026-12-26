// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// bug-speedy-oa-disadvantage-inert: the 2024 Speedy feat (Agile Movement —
// "Opportunity Attacks have Disadvantage against you") was consulted at OA
// resolution against the combatSummary creature ROW, which carries no
// `automation` key — the advisory was unreachable and both sheet OA press
// lanes rolled mode:'normal' silently. The fix consults the OA TARGET'S
// DERIVED stats through the characters list (the Initiative "OA Disadv"
// badge lookup) and, when the target holds the passive, rolls with forced
// Disadvantage carrying the Agile Movement attribution + a
// `speedy_opportunity_disadvantage` ledger row.
//
// Lane map: the free-press Speedy roll face is the minimal pin in
// CharReactions.opportunityAttack.test.jsx (exact options + exact ledger
// wording), and the free-press economy gate/charge pins live in
// CharReactions.opportunityAttackTriggered.test.jsx. THIS file owns the
// PENDING-TRIGGER marker-lane Speedy matrix (the only Speedy coverage that
// lane has anywhere) plus the consult-guard negative matrix: every shape
// where the fold must NOT fire stays byte-identical to the pre-fix options.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';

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
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'secondary-target-modal' }, null),
}));
vi.mock('./modals/BendFateModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'bend-fate-modal', onClick: () => {} }, null),
}));
vi.mock('./modals/BoonFateModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'boon-fate-modal', onClick: () => {} }, null),
}));
vi.mock('./modals/StepsOfTheFeyTauntModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'steps-of-fey-modal', onClick: () => {} }, null),
}));
vi.mock('./modals/SearingVengeanceModal.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'searing-vengeance-modal' }, null),
}));
vi.mock('../../services/ui/spellSectionUtils.js', () => ({
    getReactionSpellNames: vi.fn(() => new Set()),
    applyPotentSpellcasting: vi.fn((v) => v),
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
vi.mock('../../hooks/combat/DiceRollContext.js', () => {
    const mockSetPopupHtml = vi.fn();
    return {
        useDiceRollPopup: vi.fn(() => ({ setPopupHtml: mockSetPopupHtml })),
        _getMockSetPopupHtml: () => mockSetPopupHtml,
    };
});
vi.mock('../../services/combat/baseCombatActions.js', () => ({
    OPPORTUNITY_ATTACK: { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
    MELEE_REACH_FEET: 5,
}));
vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasAutomation: vi.fn(() => false),
    hasSpeedyOpportunityDisadvantage: vi.fn(() => false),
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
vi.mock('../../services/combat/assertCanAct.js', () => ({
    assertCanAct: vi.fn(() => ({ allowed: true, reason: null })),
    bucketForAction: vi.fn(() => 'action'),
}));
vi.mock('../../services/combat/chargeEconomy.js', () => ({
    chargeSlot: vi.fn(() => true),
    refundSlot: vi.fn(() => false),
    chargeMovement: vi.fn(() => 0),
}));
// Real liveness/shape math AND the real attribution builders; the bucket
// WRITE is spied.
vi.mock('../../services/combat/pendingOpportunityAttacks.js', async (importActual) => {
    const actual = await importActual();
    return { ...actual, clearPendingOa: vi.fn(() => true) };
});

import { useRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { hasSpeedyOpportunityDisadvantage } from '../../services/combat/automation/automationService.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { buildFeatureDetailHtml } from '../../hooks/combat/useActionPopup.js';
import { getCategories } from '../../services/character/featureCategories.js';
import { getReactionSpellNames } from '../../services/ui/spellSectionUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import * as pendingOas from '../../services/combat/pendingOpportunityAttacks.js';

const CAMPAIGN = 'test-campaign';
const DEFENDER = 'TestFighter';
const MOVER = 'EvasiveFighter';

const MARKER = { defender: DEFENDER, mover: MOVER, promptId: 'p-oa-speedy-1' };

const LONGSWORD = { name: 'Longsword', type: 'Action', range: 5, hitBonus: 6, damage: '1d8+5', damageType: 'Slashing' };

function statsWithAttacks(attacks) {
    return {
        name: DEFENDER,
        level: 5,
        class: { name: 'Fighter' },
        reactions: [
            { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
        ],
        attacks,
        spellAbilities: { modifier: 3, toHit: 6, saveDc: 13, spells: [] },
        abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Wisdom', bonus: 2 }],
        _trackedResources: {},
    };
}

// The cs row is feature-less by design; the Speedy passive lives ONLY on the
// derived characters entry (computedStats.automation.passives) — the exact
// shape the Initiative "OA Disadv" badge resolves.
const SPEEDY_CHARACTER = {
    name: MOVER,
    computedStats: {
        automation: { passives: [{ type: 'passive_rule', effect: 'opportunity_attacks_disadvantage', name: 'Agile Movement' }] },
    },
};

let playerStats = statsWithAttacks([LONGSWORD]);
let pendingOasStore = null;
let charactersProp = [];

function renderSheet() {
    return render(<CharReactions
        playerStats={playerStats}
        campaignName={CAMPAIGN}
        cannotAct={false}
        mapName={null}
        characters={charactersProp}
    />);
}

const boardWithMover = () => ({
    creatures: [
        { name: DEFENDER, type: 'player', currentHp: 10 },
        { name: MOVER, type: 'player', currentHp: 9 },
    ],
});

let rollAttackSpy;

function speedyRows() {
    return addEntry.mock.calls.map(c => c[1]).filter(e => e && e.automationType === 'speedy_opportunity_disadvantage');
}

beforeEach(() => {
    vi.clearAllMocks();
    rollAttackSpy = vi.fn();
    playerStats = statsWithAttacks([LONGSWORD]);
    pendingOasStore = null;
    charactersProp = [];
    useRuntimeValue.mockImplementation((_charKey, prop) => (prop === 'pendingOAs' ? pendingOasStore : []));
    getRuntimeValue.mockReturnValue(null);
    useLoggedDiceRoll.mockReturnValue({ rollAttack: rollAttackSpy, rollDamage: vi.fn() });
    buildFeatureDetailHtml.mockImplementation((r) => `<div>${r.name}</div>`);
    getCategories.mockReturnValue({ featuresToIgnore: [] });
    getReactionSpellNames.mockReturnValue(new Set());
    getCombatContext.mockResolvedValue(boardWithMover());
    getTargetFromAttacker.mockReturnValue(null);
    hasSpeedyOpportunityDisadvantage.mockReturnValue(false);
});

function clickOa() {
    fireEvent.click(screen.getByText('Opportunity Attack:'));
}

describe('Pending-trigger marker lane vs a Speedy mover', () => {
    beforeEach(() => {
        pendingOasStore = { [DEFENDER]: MARKER };
    });

    it('rolls the marked-mover OA with FORCED Disadvantage + Agile Movement attribution, the ledger row, the derived-stats consult and marker consumption', async () => {
        charactersProp = [SPEEDY_CHARACTER];
        hasSpeedyOpportunityDisadvantage.mockReturnValue(true);
        renderSheet();
        clickOa();

        await waitFor(() => expect(rollAttackSpy).toHaveBeenCalled());
        const [name, bonus, options] = rollAttackSpy.mock.calls[0];
        expect(name).toBe('Longsword');
        expect(bonus).toBe(6);
        expect(options.forcedMode).toBe('disadvantage');
        expect(options.advantageReason).toContain(MOVER);
        expect(options.advantageReason).toContain('Agile Movement');
        // The fold must not drop the marker-lane damage trio (484e45ec6).
        expect(options).toMatchObject({ targetName: MOVER, isOpportunityAttack: true, autoDamageFormula: '1d8+5' });
        // The consult resolves the DERIVED stats through the characters list,
        // never the feature-less cs row.
        expect(hasSpeedyOpportunityDisadvantage).toHaveBeenCalledWith(SPEEDY_CHARACTER.computedStats);
        // One Speedy ledger row naming attacker + mover (the exact wording is
        // builder-owned and pinned byte-exact in the free-press minimal pin).
        const rows = speedyRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'speedy_opportunity_disadvantage',
            creatureName: DEFENDER,
            targetName: MOVER,
        }));
        // The Speedy face consumes the marker exactly like a clean press.
        expect(pendingOas.clearPendingOa).toHaveBeenCalledWith(CAMPAIGN, DEFENDER);
    });
});

describe('Consult guards — shapes where the Speedy fold must NOT fire', () => {
    // [label, lane setup, characters, consult expected?, consult result]
    it.each([
        ['the target character lacks the passive', 'marker', [{ name: MOVER, computedStats: { automation: { passives: [] } } }], true, false],
        ['the mover is absent from the characters list (bestiary monster)', 'marker', [], false, false],
        ['the free press has no armed target despite an armed Speedy character', 'free', [SPEEDY_CHARACTER], false, true],
    ])('%s ⇒ roll options stay byte-identical and no Speedy ledger row', async (_label, lane, characters, consultExpected, consultResult) => {
        if (lane === 'marker') {
            pendingOasStore = { [DEFENDER]: MARKER };
        }
        // 'free' lane: pendingOasStore stays null (top-level default) and the
        // armed-target select resolves nothing (top-level default null).
        charactersProp = characters;
        hasSpeedyOpportunityDisadvantage.mockReturnValue(consultResult);
        renderSheet();
        clickOa();

        await waitFor(() => expect(rollAttackSpy).toHaveBeenCalled());
        const options = rollAttackSpy.mock.calls[0][2];
        expect(options.forcedMode).toBeUndefined();
        expect(options).not.toHaveProperty('advantageReason');
        expect(speedyRows()).toHaveLength(0);
        if (consultExpected) {
            expect(hasSpeedyOpportunityDisadvantage).toHaveBeenCalledTimes(1);
        } else {
            expect(hasSpeedyOpportunityDisadvantage).not.toHaveBeenCalled();
        }
    });
});