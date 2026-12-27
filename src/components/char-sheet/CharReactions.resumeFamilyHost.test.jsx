// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:54:24
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 DEFERRED resume
// family): the CharReactions HOST-side pin for the two RESUME-family pause
// subclasses the seam routes (tacticalMaster / shieldBash). Both fire
// POST-proceedToDamage on the CharReactions lanes (the weapon-OA face / the
// Reactive-Spell face), so while unwired they stranded the DOWNSTREAM chain
// (the mastery rider / Topple confirm, or the post-bash steps, never ran).
// Partition: the seam mechanics (pause routing + the wired confirm/close legs)
// live in useAttackDamageResolution.standaloneResumeFamily.test.js; the modal
// internals in modals/TacticalMasterModal.test.jsx +
// modals/ShieldBashChoiceModal.test.jsx; the CharActionModals host's own
// shieldBash close-lane in CharActionModals.shieldBash-resume.test.jsx. The
// sibling CharReactions host faces partition by modal key (pauseSubclassHost:
// divineFury/damageTypeChoice; cantripPickerHost: secondaryTargetModal) — this
// file is the ONLY lane mounting these two hosts. It pins the DOM leg: the
// hosts render the producer's wired payload WHOLE and the Apply/Skip faces
// fire the payload's onConfirm/onClose, plus the two host-only facts no other
// lane can see — the payload is parsed, never hardcoded (the non-canonical
// 'Cleave' replaceOptions head, the B4-8 pauseSubclassHost pattern) and the
// sheet's characters roster threads into the shieldBash skip dispatch
// (fixpass#1075 ruling #34(i), CharReactions.jsx:457).
// The REAL TacticalMasterModal + ShieldBashChoiceModal mount (no modal mocks) —
// the pins are DOM-level; their service boundaries (loadWeaponMasteries,
// applyShieldBashEffect, MASTERY_EFFECTS) are mocked.
// Harness: the #869/#819 cantripPickerHost recipe + the B4-8 pauseSubclassHost
// twin (render the sheet, fire the autoDamageRoll callback, drive the deps
// bag's REAL setModalState).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import CharReactions from './CharReactions.jsx';
import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

const { diceRollControls, applyShieldBashEffect } = vi.hoisted(() => ({
    diceRollControls: { options: null },
    applyShieldBashEffect: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/character/featureCategories.js', () => ({
    getCategories: vi.fn(() => ({ featuresToIgnore: [] })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: (html) => html }));
// CharReactions imports buildFeatureDetailHtml; the REAL TacticalMasterModal
// imports loadWeaponMasteries from the same module — the mock supplies both.
vi.mock('../../hooks/combat/useActionPopup.js', () => ({
    buildFeatureDetailHtml: vi.fn(),
    loadWeaponMasteries: vi.fn(() => Promise.resolve([])),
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
// #38 boundary mocks — the REAL modals mount, their service legs do not:
// TacticalMasterModal renders MASTERY_EFFECTS labels ({} → raw names); the
// shieldBash skip leg's applyShieldBashEffect dispatch is the modal's OWN
// boundary (pinned in modals/ShieldBashChoiceModal.test.jsx). The weaponMastery-
// Handler mock ALSO cuts the chain-root graph (executeManeuver → applyDamage →
// sleepService → automation/index).
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
    applyMasteryEffect: vi.fn(() => Promise.resolve()),
    MASTERY_EFFECTS: {},
}));
vi.mock('../../services/combat/steps/features/shieldBash.js', () => ({
    applyShieldBashEffect: (...args) => applyShieldBashEffect(...args),
}));
// Deps-capturing seam mock: the test reads the deps bag the lane handed the
// seam and drives its setModalState — the host legs are the subject here.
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

// The sheet's characters roster — the HOST threads it into
// ShieldBashChoiceModal (CharReactions.jsx:457, fixpass#1075 ruling #34(i));
// the shieldBash skip-dispatch assertion proves the host forwards ITS roster,
// never undefined. Inert for the tacticalMaster host (that modal imposes no
// condition and stays unthreaded) and the negative test.
const ROSTER = [{ name: 'Ally 1' }];

const playerStats = {
    name: 'TestFighter',
    level: 5,
    class: { name: 'Fighter' },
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
    return { playerStats, campaignName, cannotAct: false, mapName: null, characters: ROSTER };
}

// The seam's buildTacticalMasterPayload output shape (the step's props + the
// lane's playerStats/campaignName + the wired legs) — the host fulfills it WHOLE.
// The non-canonical 'Cleave' head proves the modal renders the payload's
// replaceOptions and defaults to ITS head, never a hardcoded trio (the
// B4-8 pauseSubclassHost non-canonical-payload pattern).
function tacticalMasterConfig() {
    return {
        attackName: 'Longsword',
        baseMastery: 'Nick',
        replaceOptions: ['Cleave', 'Push', 'Slow'],
        targetName: 'Goblin 1',
        isChoiceMode: true,
        featureName: null,
        playerStats,
        campaignName,
        onConfirm: vi.fn(async () => null),
        onClose: vi.fn(),
    };
}

// The seam's buildShieldBashPayload output shape (the shieldBashRider step's
// props — shieldBash.js:199-211 — + the wired onClose).
function shieldBashConfig() {
    return {
        action: {
            name: 'Shield Bash',
            options: [
                { name: 'Push', effect: 'push', value: 5 },
                { name: 'Prone', effect: 'prone' },
            ],
        },
        playerStats,
        campaignName,
        targetName: 'Goblin 1',
        saveDc: 15,
        onClose: vi.fn(),
    };
}

// Renders the sheet, fires the lane's autoDamageRoll callback (the OA Done commit),
// and hands the test the deps bag the lane gave the damage seam (its REAL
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

describe('CharReactions — #38 resume-pause hosts (tacticalMaster / shieldBash)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        diceRollControls.options = null;
    });

    it('the tacticalMaster host renders the wired payload — Apply fires onConfirm with the payload-head default, Skip fires onClose', async () => {
        const deps = await fireOaDone();
        const config = tacticalMasterConfig();
        act(() => {
            deps.setModalState({ tacticalMasterPending: config });
        });

        // The REAL modal mounted from the whole-config spread (header = the
        // feature title + the weapon-row name the producer stamped).
        expect(screen.getByText(/Tactical Master — Longsword/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();

        // The option list is the payload's replaceOptions — the non-canonical
        // 'Cleave' head renders (a hardcoded-trio modal could never show it).
        expect(screen.getByText('Cleave')).toBeInTheDocument();

        // Skip = the dismiss leg (the seam's onClose: close + resume).
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(config.onClose).toHaveBeenCalledTimes(1);
        expect(config.onConfirm).not.toHaveBeenCalled();

        // Apply = the confirm leg; the isChoiceMode default selection is
        // replaceOptions[0] ('Cleave' — the payload head, not a hardcoded row).
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
        });
        expect(config.onConfirm).toHaveBeenCalledTimes(1);
        expect(config.onConfirm).toHaveBeenCalledWith('Cleave');
    });

    it('the shieldBash host renders the wired payload — Skip dispatches the skip leg with the host roster + fires onClose (the resume leg)', async () => {
        const deps = await fireOaDone();
        const config = shieldBashConfig();
        act(() => {
            deps.setModalState({ shieldBashModal: config });
        });

        expect(screen.getByText('Shield Bash')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Apply Effect' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Skip (do not consume use)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Skip (do not consume use)' }));
        expect(applyShieldBashEffect).toHaveBeenCalledWith(expect.objectContaining({
            chosenOption: 'skip',
            targetName: 'Goblin 1',
            // fixpass#1075 ruling #34(i): the HOST threads its own characters
            // roster into the modal (CharReactions.jsx:457) — the skip dispatch
            // carries it, never undefined. (The modal's own forward of its
            // prop is pinned in modals/ShieldBashChoiceModal.test.jsx; this
            // leg is the host side only this file can see.)
            characters: ROSTER,
        }));
        expect(config.onClose).toHaveBeenCalledTimes(1);
    });

    it('neither host renders when its modal key is absent — no stray overlay', async () => {
        const deps = await fireOaDone();
        act(() => {
            deps.setModalState({});
        });
        expect(screen.queryByText(/Tactical Master — Longsword/)).not.toBeInTheDocument();
        expect(screen.queryByText('Shield Bash')).not.toBeInTheDocument();
    });
});