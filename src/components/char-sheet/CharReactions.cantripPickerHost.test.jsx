// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// #819 follow-on (owner ruling 2026-12-19 BATCH 4 — standalone-lane cantrip
// picker stranding): the CharReactions HOST-side pin. The Reactive-Spell lane
// is the one standalone lane where the cantrip temp-HP picker pause is
// REACHABLE (War Caster + lv14 Twilight Cleric Blessed Strikes — trace in
// useAttackDamageResolution.standaloneCantripPicker.test.js). This file pins
// the two host legs the fix added:
//   1. the autoDamageRoll lane hands the damage seam its REAL setModalState
//      (the pre-fix `() => {}` no-op rendered no picker at all);
//   2. the ReactionModals secondaryTargetModal host fulfills the config WHOLE
//      (owner ruling 2026-12-19 :1121 spread idiom — CharActions.jsx:218 twin):
//      the relabeled `Grant to self` commit face, the zero-write Cancel tier,
//      and Escape = Cancel all reach the DOM.
// The REAL SecondaryTargetModal mounts (no mock) — the pins are DOM-level.
// Harness: the CharReactions.rendering.test.jsx mock recipe + a hoisted
// useLoggedDiceRoll options capture (the autoDamageRoll callback) + a
// deps-capturing resolveAttackDamageStandalone mock. The seam mechanics
// (pause routing + resume + commit economy) are pinned seam-side in
// useAttackDamageResolution.standaloneCantripPicker.test.js; the producer
// config faces in steps/features/cantripBonuses.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';
import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

const { diceRollControls } = vi.hoisted(() => ({ diceRollControls: { options: null } }));

vi.mock('../../services/character/featureCategories.js', () => ({
    getCategories: vi.fn(() => ({ featuresToIgnore: [] })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: (html) => html }));
vi.mock('../../hooks/combat/useActionPopup.js', () => ({
    buildFeatureDetailHtml: vi.fn(),
}));
// Captures the lane's options object so the test can fire the autoDamageRoll
// callback the way the dice-roll-done event does.
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn((_characterName, _campaignName, options) => {
        diceRollControls.options = options;
        return { rollAttack: vi.fn(), rollDamage: vi.fn() };
    }),
}));
vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
    useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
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
    useRuntimeValue: vi.fn(() => []),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
    confirmSearingVengeance: vi.fn(),
    skipSearingVengeance: vi.fn(),
}));
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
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
// Deps-capturing seam mock: the test reads the deps bag the lane handed the
// seam and drives its setModalState — the host legs are the subject here.
vi.mock('./useAttackDamageResolution.js', () => ({
    normalizeAutoDamage: vi.fn((autoDamage) => ({
        attack: { name: autoDamage.name, damageType: autoDamage.damageType },
        ctxOverrides: { isCantrip: true },
    })),
    resolveAttackDamageStandalone: vi.fn(async () => {}),
}));
vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
    useSpellMetamagicFlow: vi.fn(() => ({ pendingMetamagic: null })),
}));
vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
    useSpellUpcastFlow: vi.fn(() => ({ buildUpcastLevels: () => [] })),
}));
vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
    useSpellPositionResolver: vi.fn(() => ({
        resolvePositions: () => {},
        cachedPosRef: { current: null },
    })),
}));

// NO mock of ./modals/shared/SecondaryTargetModal.jsx — the REAL picker mounts
// so the pins are DOM-level (the whole-config spread's faces reach the buttons).

const campaignName = 'test-campaign';

const playerStats = {
    name: 'TestFighter',
    level: 14,
    class: { name: 'Cleric' },
    reactions: [
        { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
    ],
    attacks: [
        { name: 'Longsword', type: 'Action', range: 5, hitBonus: 6 },
    ],
    spellAbilities: {
        modifier: 3,
        toHit: 6,
        saveDc: 13,
        spells: [],
    },
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Wisdom', bonus: 3 },
    ],
    _trackedResources: {},
};

function createProps() {
    return {
        playerStats,
        campaignName,
        cannotAct: false,
        mapName: null,
        characters: [],
    };
}

// The producer config shape (cantripBonuses.js grantCantripTempHp — the W4
// wired faces; pinned producer-side in cantripBonuses.test.js).
function pickerConfig() {
    return {
        title: 'Improved Blessed Strikes — Potent Spellcasting',
        targets: [
            { name: 'Thorin', currentHp: 30, maxHp: 32, size: 'M', type: 'player' },
            { name: 'Ally1', currentHp: 8, maxHp: 10, size: 'M', type: 'player' },
        ],
        confirmLabel: 'Grant Temp HP',
        featureDescription: 'Grant 7 temporary hit points to a creature within 60 feet.',
        description: 'Choose a creature to grant temporary hit points from Potent Spellcasting.',
        onTargetSelected: vi.fn(),
        onSkip: vi.fn(),
        skipLabel: 'Grant to self',
        onDismiss: vi.fn(),
    };
}

// Renders the sheet, fires the lane's autoDamageRoll callback (the cantrip Done
// commit), and hands the test the deps bag the lane gave the damage seam.
async function fireCantripDone() {
    await act(async () => {
        render(<CharReactions {...createProps()} />);
    });
    await act(async () => {
        await diceRollControls.options.autoDamageRoll(
            { name: 'Fire Bolt', formula: '1d10', damageType: 'Fire', isCantrip: true }, false,
        );
    });
    expect(resolveAttackDamageStandalone).toHaveBeenCalledTimes(1);
    return resolveAttackDamageStandalone.mock.calls[0][2];
}

describe('CharReactions — standalone cantrip picker host (#819 follow-on BATCH 4)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        diceRollControls.options = null;
    });

    it('the autoDamageRoll lane hands the damage seam its REAL setModalState — the picker config renders through it', async () => {
        const deps = await fireCantripDone();

        // Mutant (the pre-fix `setModalState: () => {}`): the handed setter is
        // still a function, but driving it renders NOTHING — the DOM pins below
        // are what make this leg falsifiable.
        expect(typeof deps.setModalState).toBe('function');

        const config = pickerConfig();
        act(() => {
            deps.setModalState({ secondaryTargetModal: config });
        });

        // The pause config reaches the REAL picker host.
        expect(screen.getByText('Improved Blessed Strikes — Potent Spellcasting')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grant Temp HP' })).toBeInTheDocument();
        expect(screen.getByText('Thorin')).toBeInTheDocument();
        expect(screen.getByText('Ally1')).toBeInTheDocument();
    });

    it('the host fulfills the config WHOLE (:1121 spread idiom) — relabeled commit face + zero-write Cancel tier, never the raw Skip', async () => {
        const deps = await fireCantripDone();
        const config = pickerConfig();
        act(() => {
            deps.setModalState({ secondaryTargetModal: config });
        });

        // Mutant (a per-field hand list dropping skipLabel/onDismiss): the raw
        // `Skip` face renders and the Cancel tier never mounts.
        expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grant to self' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('the DOM faces fire the config callbacks: Cancel is the zero-write dismiss, Grant to self is the skip commit', async () => {
        const deps = await fireCantripDone();
        const config = pickerConfig();
        act(() => {
            deps.setModalState({ secondaryTargetModal: config });
        });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(config.onDismiss).toHaveBeenCalledTimes(1);
        expect(config.onSkip).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Grant to self' }));
        expect(config.onSkip).toHaveBeenCalledTimes(1);
    });

    it('Escape = Cancel — Escape answers the zero-write onDismiss, never the onSkip commit', async () => {
        const deps = await fireCantripDone();
        const config = pickerConfig();
        act(() => {
            deps.setModalState({ secondaryTargetModal: config });
        });

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(config.onDismiss).toHaveBeenCalledTimes(1);
        expect(config.onSkip).not.toHaveBeenCalled();
        expect(config.onTargetSelected).not.toHaveBeenCalled();
    });
});
