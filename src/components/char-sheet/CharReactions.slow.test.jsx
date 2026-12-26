// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 SP-109 slow-gate lane, consolidated 5→3 ordered censuses: (1) feature-row presses — plain OA + automated Parry in ONE render, ordered 2x exact popup/log, rollAttack AND executeHandler never fire (the isSlowed-before-hasAutomation precedence pin survives the merge: Parry carries a truthy `automation` so a gate-after-automation mutant reaches executeHandler); (2) reaction-spell row presses — name cell + hit chip + damage chip in ONE render, ordered 3x exact popup/log, detail popup never opens, rollAttack and gateMetamagic never fire; the Shield save-DC-row variant was DROPPED — its name-cell gate is the same single line as the attack row's, no unique coverage; (3) the un-slowed damage-chip control KEPT (unique gateMetamagic reference-identity pin, delegated here by CharReactions.spells.test.jsx). Un-slowed OA-press positive in CharReactions.opportunityAttack.test.jsx, un-slowed hit-chip positive + detail-popup-open control in CharReactions.spells.test.jsx, Stand-row dispatch + feature-row RB-1115 denial in CharReactions.handlers.test.jsx, triggered-OA slow re-refusal in CharReactions.opportunityAttackTriggered.test.jsx.
// SP-109: a slowed creature can't take Reactions. Every reaction row click
// (feature rows AND reaction-spell rows/cells) is refused with one exact
// 'Reaction Blocked' popup and one 'automation' log entry, with zero
// downstream dice/cast/selection side effects.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';

// Hoisted, render-stable spies (handlers #1910 idiom): inline factories that
// rebuild the inner vi.fn per hook call would blind the refusal censuses.
const { mockSetPopupHtml, mockGateMetamagic } = vi.hoisted(() => ({
    mockSetPopupHtml: vi.fn(),
    mockGateMetamagic: vi.fn(),
}));

// Only surfaces this lane can reach are mocked (#1931/#1911 idiom). The seven
// modal mocks + MetamagicPopup were dead harness: hasAutomation is stubbed
// false and gateMetamagic is a spy, so modalState/pendingMetamagic can never
// populate — none of them can mount here. SpellDetailPopup STAYS: the
// name-cell refusal leg proves the gate blocks setSelectedSpell by asserting
// this lazily-mounted child (#1931/#1932) never appears. The baseCombatActions
// and formatUtils mocks were byte-for-byte mirrors of the real constants /
// Intl signFormatter and were purged — the lane rides the REAL values.
vi.mock('../common/popup.jsx', () => ({
    default: ({ children }) => React.createElement('div', { 'data-testid': 'popup' }, children),
}));
vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
    default: () => React.createElement('div', { 'data-testid': 'spell-detail-popup' }, null),
}));
vi.mock('../../services/ui/spellSectionUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getReactionSpellNames: vi.fn(() => new Set()),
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
vi.mock('../../services/combat/automation/automationService.js', () => ({
    // CharReactions.jsx:23 imports exactly these two; hasTacticalShift was a
    // phantom exported-but-never-imported key (#1910/#1964).
    hasAutomation: vi.fn(() => false),
    hasSpeedyOpportunityDisadvantage: vi.fn(() => false),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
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
        gateMetamagic: mockGateMetamagic,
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
// useSpellCastExecutor mock purged (#1931): castAction is unreachable here —
// the damage chip's single entry point is the gateMetamagic spy.
// importOriginal: the REAL isHealOnlySpell (fixpass#300 #22 — the heal-vs-
// damage row rule the component now imports); the stubs below keep their
// exact per-test behavior.
vi.mock('../../services/rules/core/spellDamageUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    resolveSpellDamageAtLevel: vi.fn(),
    isAutoHitSpell: vi.fn(() => false),
    resolveHealExpression: vi.fn(),
}));

import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { getReactionSpellNames } from '../../services/ui/spellSectionUtils.js';
import { hasAutomation } from '../../services/combat/automation/automationService.js';
import { executeHandler } from '../../services/automation/index.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { resolveSpellDamageAtLevel } from '../../services/rules/core/spellDamageUtils.js';

const campaignName = 'test-campaign';

const playerStats = {
    name: 'AberrantSorcerer',
    level: 20,
    reactions: [{ name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' }],
    attacks: [{ name: 'Mace', type: 'Action', range: 5, hitBonus: 3 }],
    spellAbilities: { spells: [], toHit: 9, saveDc: 17 },
};

// Byte-verified against CharReactions.jsx refuseSlowedReaction (:782-791):
// one popup, one full-shape log. If either string drifts, every refusal pin
// below FAILS (#1962).
const SLOW_POPUP = '<b>Reaction Blocked</b><br/>AberrantSorcerer is Slowed and can\'t take Reactions.';
const slowLog = (reactionName) => ({
    type: 'automation',
    creatureName: 'AberrantSorcerer',
    name: 'Slow',
    description: `${reactionName} blocked — AberrantSorcerer is Slowed and can't take Reactions.`,
    timestamp: expect.any(Number),
});

beforeEach(() => {
    vi.clearAllMocks();
    // Re-baseline EVERY per-test override (#1965): clearAllMocks keeps
    // implementations, so each mockReturnValue here is the fresh floor.
    vi.mocked(useLoggedDiceRoll).mockReturnValue({ rollAttack: vi.fn(), rollDamage: vi.fn() });
    getRuntimeValue.mockReturnValue(null);
    getReactionSpellNames.mockReturnValue(new Set());
    resolveSpellDamageAtLevel.mockReturnValue(null);
    // The precedence test overrides hasAutomation to true; clearAllMocks keeps
    // implementations, so this is the fresh false floor for every other test.
    vi.mocked(hasAutomation).mockReturnValue(false);
});

function setConditions(conditions) {
    getRuntimeValue.mockImplementation((name, key) => (key === 'activeConditions' ? conditions : null));
}

function renderReactions(stats = playerStats) {
    return render(<CharReactions playerStats={stats} campaignName={campaignName} cannotAct={false} mapName={null} characters={[]} />);
}

describe('CharReactions — SP-109 slow reaction gate', () => {
    // Feature-row refusals in ONE ordered census: the plain OA row pins the
    // dice lane never fires, and the automated Parry row pins the gate
    // PRECEDENCE — isSlowed runs BEFORE the hasAutomation dispatch, so an
    // order swap (automation first) would fire executeHandler. The Parry
    // fixture carries a truthy `automation` object on purpose: without one
    // handleAutomationReaction returns before executeHandler and the
    // gate-removed mutant slips past. A gate dropped at either row breaks
    // the ordered popup/log census.
    it('slowed: feature-row presses (plain OA + automated Parry) both refused loudly — ordered 2x exact popup/log census, OA dice lane and executeHandler never fire', async () => {
        setConditions(['slow']);
        vi.mocked(hasAutomation).mockReturnValue(true);
        const rollAttack = vi.fn();
        vi.mocked(useLoggedDiceRoll).mockReturnValue({ rollAttack, rollDamage: vi.fn() });
        renderReactions({
            ...playerStats,
            reactions: [
                { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
                { name: 'Parry', description: 'Roll with the blow.', automation: { type: 'custom' } },
            ],
        });

        fireEvent.click(screen.getByText('Opportunity Attack:'));
        fireEvent.click(screen.getByText('Parry:'));

        expect(mockSetPopupHtml.mock.calls).toEqual([[SLOW_POPUP], [SLOW_POPUP]]);
        expect(addEntry.mock.calls).toEqual([
            [campaignName, slowLog('Opportunity Attack')],
            [campaignName, slowLog('Parry')],
        ]);
        // A gate-deleted mutant would continue into the async dispatch lanes —
        // flush microtasks so the not-called pins cannot race past them.
        await act(async () => {});
        expect(rollAttack).not.toHaveBeenCalled();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // fix#344(a): the reaction-spell name cell (setSelectedSpell), HIT chip
    // (rollAttack) and DAMAGE chip (gateMetamagic) all route through the SAME
    // canonical isSlowed/refuseSlowedReaction gate (CharReactions.jsx :508,
    // :481, :520). One render, three presses, ordered census (no mid-test
    // mockClear): each site's refusal is pinned by index, the lazily-mounted
    // detail child proves the name-cell gate blocks setSelectedSpell, and a
    // gate dropped at any site fires rollAttack/gateMetamagic or opens the
    // detail popup and breaks the census. (The save-DC row variant was
    // dropped: its name-cell gate is the same single line as the attack
    // row's — no unique coverage.)
    const REBUKE_ATK = { name: 'Hellish Rebuke', level: 1, range: '60 ft.', attack_type: 'Ranged Spell Attack', damage: '2d12', damage_type: 'fire' };

    function renderRebukeRow() {
        getReactionSpellNames.mockReturnValue(new Set([REBUKE_ATK.name]));
        resolveSpellDamageAtLevel.mockReturnValue('2d12');
        return renderReactions({ ...playerStats, spellAbilities: { ...playerStats.spellAbilities, spells: [REBUKE_ATK] } });
    }

    it('slowed: name-cell, hit-chip then damage-chip presses all refused loudly — ordered 3x exact popup/log census, detail popup never opens, rollAttack and gateMetamagic never fire', () => {
        setConditions(['slow']);
        const rollAttack = vi.fn();
        vi.mocked(useLoggedDiceRoll).mockReturnValue({ rollAttack, rollDamage: vi.fn() });
        renderRebukeRow();

        fireEvent.click(screen.getByText('Hellish Rebuke'));
        fireEvent.click(screen.getByText('+9'));
        fireEvent.click(screen.getByText('2d12'));

        expect(mockSetPopupHtml.mock.calls).toEqual([[SLOW_POPUP], [SLOW_POPUP], [SLOW_POPUP]]);
        expect(addEntry.mock.calls).toEqual([
            [campaignName, slowLog('Hellish Rebuke')],
            [campaignName, slowLog('Hellish Rebuke')],
            [campaignName, slowLog('Hellish Rebuke')],
        ]);
        expect(screen.queryByTestId('spell-detail-popup')).toBeNull();
        expect(rollAttack).not.toHaveBeenCalled();
        expect(mockGateMetamagic).not.toHaveBeenCalled();
    });

    // Falsifiability control: the un-slowed counterpart proves the SAME chip
    // lanes still dispatch when the gate is honest — a mutant that always-
    // refuses fails here. The reference-identity pin is the unique increment
    // (the spells file pins deep-equal cast args only, and delegates this
    // stronger pin here). The un-slowed hit-chip control was trimmed as
    // redundant: CharReactions.spells.test.jsx pins that lane stronger
    // (accessible-named chip, exact rollAttack args, no cast, no popup), and
    // the un-slowed OA-press positive lives in CharReactions.opportunityAttack
    // .test.jsx (exact oaOptions), the name-cell detail-open control in
    // CharReactions.spells.test.jsx.
    it('control: un-slowed damage-chip click casts the SAME spell object via gateMetamagic — no popup at all, no log', () => {
        setConditions([]);
        renderRebukeRow();

        fireEvent.click(screen.getByText('2d12'));

        expect(mockGateMetamagic).toHaveBeenCalledTimes(1);
        // Reference identity (#1890/#1963): row assembly is a plain filter, so
        // the cast entry point must receive the exact fixture object, not a copy.
        expect(mockGateMetamagic.mock.calls[0][0]).toBe(REBUKE_ATK);
        expect(mockGateMetamagic).toHaveBeenCalledWith(REBUKE_ATK, {});
        expect(mockSetPopupHtml).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});
