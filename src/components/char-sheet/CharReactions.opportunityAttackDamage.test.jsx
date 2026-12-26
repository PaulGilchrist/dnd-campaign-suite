// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// bug-sheet-oa-hit-deals-no-damage: both PC sheet OA press lanes rolled the
// attack WITHOUT the autoDamageFormula/autoDamageName/damageType trio the
// damage stage in useLoggedDiceRoll (buildAutoDamage) is gated on — an OA
// HIT printed "✓ HIT (N vs AC M)", logged a roll row with hit:true, and
// dealt ZERO damage. These two legs pin the fix's core: EACH lane's roll
// options carry the chosen melee row's damage trio (buildOpportunityAttack-
// RollOptions, same derivation as the attack_roll automation lane). The
// lanes' neighbours stay with their owners: marker economy/consumption/
// refusals/latch + free-press economy gate/denial →
// CharReactions.opportunityAttackTriggered.test.jsx; full-shape options for
// damageless rows, the weapon picker and the typeless-row refusal →
// CharReactions.opportunityAttack.test.jsx; Speedy faces →
// CharReactions.opportunityAttackSpeedy.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
// pendingOpportunityAttacks stays REAL: every export the marker lane touches
// is pure under this file's mocked runtime store (clearPendingOa finds no
// stored marker through the mocked getRuntimeValue and zeroes out — no write
// seam is reached).

import { useRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

const CAMPAIGN = 'test-campaign';
const DEFENDER = 'TestFighter';
const MOVER = 'EvasiveFighter';

const MARKER = { defender: DEFENDER, mover: MOVER, promptId: 'p-oa-dmg-1' };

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

let playerStats = statsWithAttacks([LONGSWORD]);
let pendingOasStore = null;

function renderSheet() {
    return render(<CharReactions
        playerStats={playerStats}
        campaignName={CAMPAIGN}
        cannotAct={false}
        mapName={null}
        characters={[]}
    />);
}

const boardWithMover = () => ({
    creatures: [
        { name: DEFENDER, type: 'player', currentHp: 10 },
        { name: MOVER, type: 'player', currentHp: 9 },
    ],
});

let rollAttackSpy;

beforeEach(() => {
    vi.clearAllMocks();
    rollAttackSpy = vi.fn();
    playerStats = statsWithAttacks([LONGSWORD]);
    pendingOasStore = null;
    useRuntimeValue.mockImplementation((_charKey, prop) => (prop === 'pendingOAs' ? pendingOasStore : []));
    getRuntimeValue.mockReturnValue(null);
    useLoggedDiceRoll.mockReturnValue({ rollAttack: rollAttackSpy, rollDamage: vi.fn() });
    getCombatContext.mockResolvedValue(null);
});

function clickOa() {
    fireEvent.click(screen.getByText('Opportunity Attack:'));
}

describe('CharReactions OA damage-trio transport (bug-sheet-oa-hit-deals-no-damage)', () => {
    it('pending-trigger marker lane: the press carries the chosen row\u2019s damage trio alongside the marker-pinned target', async () => {
        pendingOasStore = { [DEFENDER]: MARKER };
        getCombatContext.mockResolvedValue(boardWithMover());
        renderSheet();
        clickOa();

        await waitFor(() => expect(rollAttackSpy).toHaveBeenCalledWith(
            'Longsword',
            6,
            expect.objectContaining({
                targetName: MOVER,
                isOpportunityAttack: true,
                autoDamageFormula: '1d8+5',
                autoDamageName: 'Longsword',
                damageType: 'Slashing',
            })
        ));
    });

    it('legacy free-press lane: the gated press carries the chosen row\u2019s damage trio (non-null face — the damageless null face is pinned full-shape in CharReactions.opportunityAttack.test.jsx)', async () => {
        renderSheet();
        clickOa();

        await waitFor(() => expect(rollAttackSpy).toHaveBeenCalledWith(
            'Longsword',
            6,
            expect.objectContaining({
                isOpportunityAttack: true,
                autoDamageFormula: '1d8+5',
                autoDamageName: 'Longsword',
                damageType: 'Slashing',
            })
        ));
    });
});