// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census): the
// CharReactions HOST-side pin for the two SYNTHESIS-family pause subclasses the
// seam now routes (divineFury / damageTypeChoice). Both fire PRE-proceedToDamage
// on the CharReactions opportunity-attack lane, so while unwired they stranded
// the ENTIRE OA damage. The seam mechanics (pause routing + synthesis + latch
// stamps) are pinned seam-side in
// useAttackDamageResolution.standalonePauseSubclasses.test.js; this file pins
// the DOM leg — the ReactionModals choosers render the producer's data-driven
// payload and the wired onChoose/onSkip faces fire from the buttons.
// Harness: the #869 cantripPickerHost recipe (render the sheet, fire the
// autoDamageRoll callback, drive the deps bag's REAL setModalState).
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
vi.mock('./useAttackDamageResolution.js', () => ({
    normalizeAutoDamage: vi.fn((autoDamage) => ({
        attack: { name: autoDamage.name, damageType: autoDamage.damageType },
        ctxOverrides: {},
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

const campaignName = 'test-campaign';

const playerStats = {
    name: 'TestBarbarian',
    level: 5,
    class: { name: 'Barbarian' },
    reactions: [
        { name: 'Opportunity Attack', description: 'Can attack creature that moves out of your reach' },
    ],
    attacks: [
        { name: 'Longsword', type: 'Action', range: 5, hitBonus: 6 },
    ],
    spellAbilities: { modifier: 3, toHit: 6, saveDc: 13, spells: [] },
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Wisdom', bonus: 3 },
    ],
    _trackedResources: {},
};

function createProps() {
    return { playerStats, campaignName, cannotAct: false, mapName: null, characters: [] };
}

// Render the sheet, fire the lane's autoDamageRoll callback (the OA Done commit),
// and hand the test the deps bag the lane gave the damage seam (its REAL
// setModalState).
async function fireOaDone() {
    await act(async () => {
        render(<CharReactions {...createProps()} />);
    });
    await act(async () => {
        await diceRollControls.options.autoDamageRoll(
            { name: 'Longsword', formula: '1d8', damageType: 'Slashing' }, false,
        );
    });
    expect(resolveAttackDamageStandalone).toHaveBeenCalledTimes(1);
    return resolveAttackDamageStandalone.mock.calls[0][2];
}

describe('CharReactions — B4-8 synthesis-pause hosts (divineFury / damageTypeChoice)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        diceRollControls.options = null;
    });

    it('the divineFury chooser renders the data-driven type buttons + Skip', async () => {
        const deps = await fireOaDone();
        const onChoose = vi.fn();
        const onSkip = vi.fn();
        act(() => {
            deps.setModalState({ divineFuryChoice: { damageType: 'Necrotic or Radiant', onChoose, onSkip } });
        });

        expect(screen.getByText('Divine Fury — Damage Type')).toBeInTheDocument();
        // The buttons parse the producer's 'Necrotic or Radiant' — data-driven,
        // never a hardcoded pair (the hook lane's InlineChoiceModals hardcode).
        expect(screen.getByRole('button', { name: 'Necrotic' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Radiant' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    });

    it('the divineFury type button fires onChoose(type); Skip fires onSkip', async () => {
        const deps = await fireOaDone();
        const onChoose = vi.fn();
        const onSkip = vi.fn();
        act(() => {
            deps.setModalState({ divineFuryChoice: { damageType: 'Necrotic or Radiant', onChoose, onSkip } });
        });

        fireEvent.click(screen.getByRole('button', { name: 'Radiant' }));
        expect(onChoose).toHaveBeenCalledTimes(1);
        expect(onChoose).toHaveBeenCalledWith('Radiant');
        expect(onSkip).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onSkip).toHaveBeenCalledTimes(1);
    });

    it('the damageTypeChoice chooser renders the producer title + type buttons', async () => {
        const deps = await fireOaDone();
        const onChoose = vi.fn();
        const onSkip = vi.fn();
        act(() => {
            deps.setModalState({ damageTypeChoice: { title: 'Blessed Strikes — Damage Type', types: ['Necrotic', 'Radiant'], onChoose, onSkip } });
        });

        expect(screen.getByText('Blessed Strikes — Damage Type')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Necrotic' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Radiant' })).toBeInTheDocument();
    });

    it('the damageTypeChoice type button fires onChoose(type)', async () => {
        const deps = await fireOaDone();
        const onChoose = vi.fn();
        act(() => {
            deps.setModalState({ damageTypeChoice: { title: 'Empowered Strikes — Damage Type', types: ['Force', 'Bludgeoning'], onChoose, onSkip: vi.fn() } });
        });

        fireEvent.click(screen.getByRole('button', { name: 'Force' }));
        expect(onChoose).toHaveBeenCalledTimes(1);
        expect(onChoose).toHaveBeenCalledWith('Force');
    });

    it('neither chooser renders when its modal key is absent — no stray overlay', async () => {
        const deps = await fireOaDone();
        act(() => {
            deps.setModalState({});
        });
        expect(screen.queryByText('Divine Fury — Damage Type')).not.toBeInTheDocument();
        expect(screen.queryByText('Blessed Strikes — Damage Type')).not.toBeInTheDocument();
    });
});