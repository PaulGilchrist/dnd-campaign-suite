// @maintained-by-ai 2026-12-11
// Routing seam for the Flurry of Blows modals in useModalHandlers:
// confirm → exact applyFlurryOfBlows payload → popup / openHandFromFlurry handoff,
// plus the Flurry of Healing and Harm secondary-target branch (CLA-144: target
// pick, Heal-self skip, and no-ally fallback).
// Ki-spend / attack-grant internals are owned by bonusAttacksHandler tests;
// popup UI by FlurryOfBlowsTargetPopup tests — only this hook's routing is pinned here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useModalHandlers from './useModalHandlers.js';

// Only mock what these lanes call. diceRoller / starryForm / twinkling mocks removed —
// the flurry lanes never touch them and the real modules import cleanly (runtime-probed).
vi.mock('../../services/automation/handlers/combat/bonusAttacksHandler.js', () => ({
    // `handle` kept: automation/index.js destructures it as a feature registry key (runtime-probed).
    handle: vi.fn(),
    applyFlurryOfBlows: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js', () => ({
    // `handle` kept: automation/index.js:352 destructures it as the open_hand_technique registry key (runtime-probed).
    handle: vi.fn(),
    applyOpenHandTechnique: vi.fn(),
}));

// useModalHandlers.js imports buildSaveDc from savePrompt.js (the open-hand handoff);
// nothing in this lane's import graph reaches createSaveListener (runtime-probed).
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
}));

// handleFlurryOfBlowsConfirm reads getCombatSummary for the Healing-and-Harm branch.
vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
    getCombatSummary: vi.fn(),
}));

import { applyFlurryOfBlows } from '../../services/automation/handlers/combat/bonusAttacksHandler.js';
import { applyOpenHandTechnique } from '../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';
import { buildSaveDc } from '../../services/automation/common/savePrompt.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';

function createDeps(modalState = {}) {
    return {
        campaignName: 'test-campaign',
        modalState,
        setModalState: vi.fn(),
        setPopupHtml: vi.fn(),
    };
}

const OH_ACTION = { name: 'Open Hand Technique' };

const FLURRY_MODAL = {
    action: { name: 'Flurry of Blows' },
    playerStats: { name: 'TestMonk' },
    campaignName: 'test-campaign',
    mapName: 'test-map',
    numAttacks: 2,
};

const HEALING_HARM_MONK = { name: 'TestMonk', specialActions: [{ name: 'Flurry of Healing and Harm' }] };

describe('useModalHandlers - flurry of blows', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        buildSaveDc.mockReturnValue(15);
    });

    describe('handleFlurryOfBlowsConfirm', () => {
        it('clears the modal once, calls applyFlurryOfBlows with the exact payload, and shows the popup', async () => {
            applyFlurryOfBlows.mockResolvedValue({ type: 'popup', payload: 'Flurry hit 1d6!' });
            const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ flurryOfBlowsModal: null });
            // S288 (fixpass — Flurry of Blows EA per-strike extension): the host
            // threads the per-strike Elemental Strikes chooser callback into every
            // flurry dispatch (the EA-active monk's strikes pause on it; the
            // validate-first guard inside the lane refuses loudly when a host
            // ever stops threading it).
            expect(applyFlurryOfBlows).toHaveBeenCalledWith({
                action: { name: 'Flurry of Blows' },
                playerStats: { name: 'TestMonk' },
                campaignName: 'test-campaign',
                _mapName: 'test-map',
                distribution: 'target1',
                numAttacks: 2,
                requestElementalChoice: expect.any(Function),
            });
            expect(deps.setPopupHtml).toHaveBeenCalledWith('Flurry hit 1d6!');
        });

        it('opens the open-hand queue instead of a popup when openHandTargets are returned', async () => {
            const targets = [{ action: OH_ACTION, targetName: 'Goblin' }];
            applyFlurryOfBlows.mockResolvedValue({
                type: 'popup',
                payload: 'Flurry with knockdown!',
                openHandTargets: targets,
            });
            const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            expect(deps.setModalState).toHaveBeenNthCalledWith(1, { flurryOfBlowsModal: null });
            expect(deps.setModalState).toHaveBeenNthCalledWith(2, {
                openHandFromFlurry: { targets, saveDc: 15, currentIndex: 0, popupHtml: 'Flurry with knockdown!' },
            });
            expect(buildSaveDc).toHaveBeenCalledWith(OH_ACTION, { name: 'TestMonk' });
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        // The real callee returns null on its gate checks (missing distribution /
        // no combat summary). The modal is cleared before the await, so a gated
        // flurry must surface nothing else.
        it('surfaces no popup when applyFlurryOfBlows gates (returns null)', async () => {
            applyFlurryOfBlows.mockResolvedValue(null);
            const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ flurryOfBlowsModal: null });
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it('refuses to act when the flurry modal key is absent (other modals stay untouched)', async () => {
            const deps = createDeps({ flurryOfBlowsModal: null, divineFuryChoice: { pending: true } });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            expect(applyFlurryOfBlows).not.toHaveBeenCalled();
            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it('CLA-144: with Healing and Harm and an ally present, opens the secondary target modal and only executes on selection with healingTarget', async () => {
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'TestMonk', currentHp: 10, maxHp: 20 },
                    { name: 'Goblin', currentHp: 7, maxHp: 9 },
                ],
            });
            applyFlurryOfBlows.mockResolvedValue({ type: 'popup', payload: 'Healing flurry!' });
            const deps = createDeps({
                flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK },
            });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            // Defers execution until a heal target is chosen.
            expect(applyFlurryOfBlows).not.toHaveBeenCalled();
            const secondary = deps.setModalState.mock.calls[1][0].secondaryTargetModal;
            expect(deps.setModalState).toHaveBeenNthCalledWith(2, {
                secondaryTargetModal: {
                    title: 'Select Target for Hand of Healing',
                    // Allies only — the monk itself is filtered out of the picker.
                    targets: [{ name: 'Goblin', currentHp: 7, maxHp: 9 }],
                    description: 'Choose a creature to heal with Hand of Healing. Subsequent strikes will use Hand of Harm.',
                    confirmLabel: 'Heal',
                    confirmIcon: 'fa-heart',
                    showHp: true,
                    onTargetSelected: expect.any(Function),
                    onSkip: expect.any(Function),
                },
            });

            await secondary.onTargetSelected('Goblin');
            expect(deps.setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
            expect(applyFlurryOfBlows).toHaveBeenCalledWith({
                action: { name: 'Flurry of Blows' },
                playerStats: HEALING_HARM_MONK,
                campaignName: 'test-campaign',
                _mapName: 'test-map',
                distribution: 'target1',
                numAttacks: 2,
                healingTarget: 'Goblin',
                requestElementalChoice: expect.any(Function),
            });
            expect(deps.setPopupHtml).toHaveBeenCalledWith('Healing flurry!');
        });

        it('CLA-144: onSkip commits the flurry without healingTarget (skip is a commit lane, not a dismiss)', async () => {
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'TestMonk', currentHp: 10, maxHp: 20 },
                    { name: 'Goblin', currentHp: 7, maxHp: 9 },
                ],
            });
            applyFlurryOfBlows.mockResolvedValue({ type: 'popup', payload: 'Harm flurry!' });
            const deps = createDeps({
                flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK },
            });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            const secondary = deps.setModalState.mock.calls[1][0].secondaryTargetModal;
            // onSkip is fire-and-forget; the await flushes its already-resolved mock chain.
            await secondary.onSkip();

            expect(deps.setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
            expect(applyFlurryOfBlows).toHaveBeenCalledTimes(1);
            expect(applyFlurryOfBlows).toHaveBeenCalledWith({
                action: { name: 'Flurry of Blows' },
                playerStats: HEALING_HARM_MONK,
                campaignName: 'test-campaign',
                _mapName: 'test-map',
                distribution: 'target1',
                numAttacks: 2,
                requestElementalChoice: expect.any(Function),
            });
            expect(deps.setPopupHtml).toHaveBeenCalledWith('Harm flurry!');
        });

        // fixpass#567 skip-lane scan (LATCH-GAP FAMILY): the HoH picker's Skip
        // is a COMMIT lane identical in exposure to the CONFIRM lane #547
        // proved — SecondaryTargetModal's Skip/Escape calls onSkip RAW
        // (:444/:295; its dispatched latch tracks the CONFIRM dispatch only,
        // the Skip face is never disabled during the skip window). The landed
        // guard is a per-lane closure claim (set SYNCHRONOUSLY before the
        // fire-and-forget dispatch; #519 HOLD verdict — unmount-first, the
        // dispatch settles only after the instance is gone).
        it('CLA-144: a same-tick double-skip on the HoH picker is inert — ONE flurry dispatch', async () => {
            let resolveApply;
            applyFlurryOfBlows.mockImplementation(() => new Promise((resolve) => { resolveApply = resolve; }));
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'TestMonk', currentHp: 10, maxHp: 20 },
                    { name: 'Goblin', currentHp: 7, maxHp: 9 },
                ],
            });
            const deps = createDeps({
                flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK },
            });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            const secondary = deps.setModalState.mock.calls[1][0].secondaryTargetModal;
            // Same-tick double-press (deferred-promise window, #553): both
            // presses run BEFORE React's unmount flush of the queued clear —
            // the second press re-enters the same onSkip closure. Mutant (no
            // claim): the strike chain fires TWICE — double rolls/damage/
            // Open-Hand prompts (the #547 double-apply class).
            const first = secondary.onSkip();
            const second = secondary.onSkip();
            expect(applyFlurryOfBlows).toHaveBeenCalledTimes(1);
            // The picker clear is queued once (confirm's flurry-clear + picker-
            // open + the skip's clear) — the blocked press adds no second close.
            expect(deps.setModalState).toHaveBeenCalledTimes(3);

            resolveApply({ type: 'popup', payload: 'Harm flurry!' });
            await Promise.all([first, second]);

            expect(applyFlurryOfBlows).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledTimes(3);
            expect(deps.setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
        });

        it('CLA-144: the claim is per-lane — a second HoH picker skips again (no wedge)', async () => {
            // A fresh flurry confirm builds a FRESH picker config closure (free
            // by construction — the scan's #570 rationale). A cross-lane or
            // never-released claim would stand this second — second, deliberate
            // — skip down: the dispatch count would stay at 1.
            applyFlurryOfBlows.mockResolvedValue({ type: 'popup', payload: 'Harm flurry!' });
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'TestMonk', currentHp: 10, maxHp: 20 },
                    { name: 'Goblin', currentHp: 7, maxHp: 9 },
                ],
            });
            const deps1 = createDeps({
                flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK },
            });
            const { handleFlurryOfBlowsConfirm: confirm1 } = useModalHandlers(deps1);
            await confirm1({ distribution: 'target1' });
            const picker1 = deps1.setModalState.mock.calls[1][0].secondaryTargetModal;
            await picker1.onSkip();
            expect(applyFlurryOfBlows).toHaveBeenCalledTimes(1);

            const deps2 = createDeps({
                flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK },
            });
            const { handleFlurryOfBlowsConfirm: confirm2 } = useModalHandlers(deps2);
            await confirm2({ distribution: 'target1' });
            const picker2 = deps2.setModalState.mock.calls[1][0].secondaryTargetModal;
            await picker2.onSkip();

            expect(applyFlurryOfBlows).toHaveBeenCalledTimes(2);
        });

        it('CLA-144: with Healing and Harm but no heal targets, executes the flurry directly without healingTarget', async () => {
            getCombatSummary.mockReturnValue({ creatures: [{ name: 'TestMonk', currentHp: 10, maxHp: 20 }] });
            applyFlurryOfBlows.mockResolvedValue({ type: 'popup', payload: 'Damage only' });
            const deps = createDeps({ flurryOfBlowsModal: { ...FLURRY_MODAL, playerStats: HEALING_HARM_MONK } });
            const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
            await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

            // The single state write is the initial modal clear — the picker never opens.
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ flurryOfBlowsModal: null });
            expect(applyFlurryOfBlows).toHaveBeenCalledWith({
                action: { name: 'Flurry of Blows' },
                playerStats: HEALING_HARM_MONK,
                campaignName: 'test-campaign',
                _mapName: 'test-map',
                distribution: 'target1',
                numAttacks: 2,
                requestElementalChoice: expect.any(Function),
            });
            expect(deps.setPopupHtml).toHaveBeenCalledWith('Damage only');
        });
    });

    describe('handleFlurryOfBlowsSkip', () => {
        // Source is an unconditional one-liner — single pin, and skip must never execute.
        it('clears the flurry modal without executing anything', () => {
            const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL, divineFuryChoice: { pending: true } });
            const { handleFlurryOfBlowsSkip } = useModalHandlers(deps);
            handleFlurryOfBlowsSkip();
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ flurryOfBlowsModal: null });
            expect(applyFlurryOfBlows).not.toHaveBeenCalled();
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });
    });
});

// S288 (fixpass — Flurry of Blows EA per-strike extension): the Flurry lane's
// per-strike Elemental Strikes chooser lane. The strike loop (applyFlurryOfBlows)
// PAUSES on each hit of an EA-active monk: requestElementalChoice arms the
// module carrier's resolver + opens the chooser modal; the answer faces resolve
// it and the loop resumes with the typed damage BEFORE the strike lands. The
// hook is called as a plain function (no React render), so the answering
// generation is a second useModalHandlers instance that sees the request in its
// modalState — the production flow's re-rendered closure, reproduced.
describe('useModalHandlers - flurry elemental strikes chooser (S288)', () => {
    // A FRESH request object per test — the carrier is a module-level WeakMap
    // keyed on the request (the openHandFromFlurryInFlight idiom), so shared
    // keys would leak resolvers across tests.
    const makeRequest = () => ({ targetName: 'Goblin', attackNumber: 1, numAttacks: 2, types: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] });

    // Captures the chooser callback the host threads into applyFlurryOfBlows
    // (the double-skip test's mockImplementation idiom above).
    function captureChooserDispatch() {
        let capturedChoice = null;
        applyFlurryOfBlows.mockImplementation((args) => {
            capturedChoice = args.requestElementalChoice;
            return Promise.resolve({ type: 'popup', payload: 'Flurry hit 1d6!' });
        });
        return () => capturedChoice;
    }

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('the choice face resolves the paused strike with { chosenType } and unmounts the chooser first', async () => {
        const readCaptured = captureChooserDispatch();
        const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
        const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
        await handleFlurryOfBlowsConfirm({ distribution: 'target1' });
        const requestElementalChoice = readCaptured();
        expect(typeof requestElementalChoice).toBe('function');

        const request = makeRequest();
        const promise = requestElementalChoice(request);
        // The request opens the chooser modal with its own payload (the modal
        // names the strike + target + the book type set).
        expect(deps.setModalState).toHaveBeenLastCalledWith({ flurryElementalChoice: request });

        // The answering generation (sees the request in modalState) commits it.
        const answerDeps = createDeps({ flurryElementalChoice: request });
        const { handleFlurryElementalStrikesChoice } = useModalHandlers(answerDeps);
        handleFlurryElementalStrikesChoice('Fire');

        await expect(promise).resolves.toEqual({ chosenType: 'Fire' });
        expect(answerDeps.setModalState).toHaveBeenCalledWith({ flurryElementalChoice: null });
    });

    it('the Skip face resolves the paused strike with { skipped: true } (the decline)', async () => {
        const readCaptured = captureChooserDispatch();
        const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
        const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
        await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

        const request = makeRequest();
        const promise = readCaptured()(request);
        const answerDeps = createDeps({ flurryElementalChoice: request });
        const { handleFlurryElementalStrikesSkip } = useModalHandlers(answerDeps);
        handleFlurryElementalStrikesSkip();

        await expect(promise).resolves.toEqual({ skipped: true });
        expect(answerDeps.setModalState).toHaveBeenCalledWith({ flurryElementalChoice: null });
    });

    it('a same-tick double-press is inert — the resolver is deleted on the first answer (one resolve, one close)', async () => {
        const readCaptured = captureChooserDispatch();
        const deps = createDeps({ flurryOfBlowsModal: FLURRY_MODAL });
        const { handleFlurryOfBlowsConfirm } = useModalHandlers(deps);
        await handleFlurryOfBlowsConfirm({ distribution: 'target1' });

        const request = makeRequest();
        const promise = readCaptured()(request);
        const answerDeps = createDeps({ flurryElementalChoice: request });
        const { handleFlurryElementalStrikesChoice } = useModalHandlers(answerDeps);
        // Both presses run before any re-render flush — the second finds no
        // resolver (deleted) and adds NOTHING (the carrier-idiom claim).
        handleFlurryElementalStrikesChoice('Fire');
        handleFlurryElementalStrikesChoice('Cold');

        await expect(promise).resolves.toEqual({ chosenType: 'Fire' });
        expect(answerDeps.setModalState).toHaveBeenCalledTimes(1);
        expect(answerDeps.setModalState).toHaveBeenCalledWith({ flurryElementalChoice: null });
    });

    it('the answer faces are no-ops with no open request (stale closure / already answered)', () => {
        const deps = createDeps({});
        const { handleFlurryElementalStrikesChoice, handleFlurryElementalStrikesSkip } = useModalHandlers(deps);
        handleFlurryElementalStrikesChoice('Fire');
        handleFlurryElementalStrikesSkip();
        expect(deps.setModalState).not.toHaveBeenCalled();
    });
});

describe('useModalHandlers - open hand from flurry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        buildSaveDc.mockReturnValue(15);
    });

    const queue = (overrides = {}) => ({
        targets: [
            { action: OH_ACTION, targetName: 'Goblin', playerStats: { name: 'TestMonk' }, campaignName: 'test-campaign' },
            { action: OH_ACTION, targetName: 'Orc', playerStats: { name: 'TestMonk' }, campaignName: 'test-campaign' },
        ],
        saveDc: 15,
        currentIndex: 0,
        popupHtml: 'Flurry result',
        ...overrides,
    });

    describe('handleOpenHandFromFlurryConfirm', () => {
        it('applies the technique to the current target with its exact payload and advances the queue', async () => {
            applyOpenHandTechnique.mockResolvedValue({ type: 'popup', payload: 'Open Hand pushed!' });
            const state = queue();
            const deps = createDeps({ openHandFromFlurry: state });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);
            await handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

            expect(applyOpenHandTechnique).toHaveBeenCalledWith({
                action: OH_ACTION,
                playerStats: { name: 'TestMonk' },
                campaignName: 'test-campaign',
                targetName: 'Goblin',
                selectedOptionName: 'Push',
                saveDc: 15,
            });
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({
                openHandFromFlurry: { ...state, currentIndex: 1 },
            });
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        // fixpass#1073 — ruling #34(i): the characters roster rides the confirm
        // argument (the CharActionModals host has `characters`; this hook has no
        // such prop) and forwards into applyOpenHandTechnique's Topple→Prone
        // immunity gate.
        it('threads the characters roster from the confirm argument into applyOpenHandTechnique', async () => {
            applyOpenHandTechnique.mockResolvedValue({ type: 'popup', payload: 'Open Hand pushed!' });
            const roster = [{ name: 'Goblin', rules: '2024', immunities: ['Prone'] }];
            const deps = createDeps({ openHandFromFlurry: queue({ targets: [queue().targets[0]] }) });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);
            await handleOpenHandFromFlurryConfirm({ optionName: 'Topple', characters: roster });

            expect(applyOpenHandTechnique).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Goblin',
                selectedOptionName: 'Topple',
                saveDc: 15,
                characters: roster,
            }));
        });

        // Real callee returns null (unknown option) or type:'popup' — only those two shapes.
        it.each([
            { name: 'popup result', result: { type: 'popup', payload: 'Open Hand pushed!' }, expectPopup: true },
            { name: 'null result', result: null, expectPopup: false },
        ])('clears the queue on the last target ($name)', async ({ result, expectPopup }) => {
            applyOpenHandTechnique.mockResolvedValue(result);
            const deps = createDeps({
                openHandFromFlurry: queue({ targets: [queue().targets[0]] }),
            });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);
            await handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

            expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: null });
            if (expectPopup) expect(deps.setPopupHtml).toHaveBeenCalledWith('Open Hand pushed!');
            else expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it.each([
            { name: 'no open hand state exists', modalState: { openHandFromFlurry: null, flurryOfBlowsModal: FLURRY_MODAL } },
            { name: 'the current index points past the end of the queue', modalState: { openHandFromFlurry: queue({ targets: [] }), flurryOfBlowsModal: FLURRY_MODAL } },
        ])('does nothing when $name (other modals stay untouched)', async ({ modalState }) => {
            const deps = createDeps(modalState);
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);
            await handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

            expect(applyOpenHandTechnique).not.toHaveBeenCalled();
            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it('propagates handler failure without advancing or clearing the queue', async () => {
            applyOpenHandTechnique.mockRejectedValue(new Error('handler error'));
            const deps = createDeps({
                openHandFromFlurry: queue({ targets: [queue().targets[0]] }),
            });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);

            await expect(handleOpenHandFromFlurryConfirm({ optionName: 'Push' })).rejects.toThrow('handler error');
            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        // fixpass#481 sibling 2 — HOST-LANE re-dispatch: the modal's own
        // dispatchedRef is NO LONGER bypassed here — handleApply commits it
        // BEFORE the onConfirm branch (fixpass#488R Face 1 / #492), and the
        // host latch (openHandFromFlurryInFlight, keyed on the lane state
        // object) stands beside it across the host-side await. A re-click
        // during the await must not dispatch a second technique against the
        // same target.
        it('blocks a re-click during the host-side await — one dispatch per confirm', async () => {
            let resolveApply;
            applyOpenHandTechnique.mockImplementation(() => new Promise((resolve) => { resolveApply = resolve; }));
            const state = queue({ targets: [queue().targets[0]] });
            const deps = createDeps({ openHandFromFlurry: state });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);

            const first = handleOpenHandFromFlurryConfirm({ optionName: 'Push' });
            const second = handleOpenHandFromFlurryConfirm({ optionName: 'Push' });
            resolveApply({ type: 'popup', payload: 'Open Hand pushed!' });
            await Promise.all([first, second]);

            expect(applyOpenHandTechnique).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: null });
        });

        it('releases the latch on resolve — the next target dispatches freely (the modal re-renders in place)', async () => {
            applyOpenHandTechnique.mockResolvedValue({ type: 'popup', payload: 'Open Hand pushed!' });
            const state = queue();
            const deps = createDeps({ openHandFromFlurry: state });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);
            await handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

            // The host's advance writes a NEW state object (currentIndex+1) —
            // the next generation's confirm reads it and is NOT latched.
            const advancedDeps = createDeps({ openHandFromFlurry: { ...state, currentIndex: 1 } });
            const { handleOpenHandFromFlurryConfirm: confirmNext } = useModalHandlers(advancedDeps);
            await confirmNext({ optionName: 'Push' });

            expect(applyOpenHandTechnique).toHaveBeenCalledTimes(2);
            expect(applyOpenHandTechnique).toHaveBeenLastCalledWith({
                action: OH_ACTION,
                playerStats: { name: 'TestMonk' },
                campaignName: 'test-campaign',
                targetName: 'Orc',
                selectedOptionName: 'Push',
                saveDc: 15,
            });
        });

        it('releases the latch on reject — the same target stays retryable, never wedged', async () => {
            applyOpenHandTechnique.mockRejectedValueOnce(new Error('handler error'));
            const state = queue({ targets: [queue().targets[0]] });
            const deps = createDeps({ openHandFromFlurry: state });
            const { handleOpenHandFromFlurryConfirm } = useModalHandlers(deps);

            await expect(handleOpenHandFromFlurryConfirm({ optionName: 'Push' })).rejects.toThrow('handler error');
            // The failed dispatch committed nothing — a retry on the same
            // target dispatches again (honest unlatch, #481/#485 doctrine).
            applyOpenHandTechnique.mockResolvedValue({ type: 'popup', payload: 'Open Hand pushed!' });
            await handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

            expect(applyOpenHandTechnique).toHaveBeenCalledTimes(2);
            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: null });
        });
    });

    describe('handleOpenHandFromFlurrySkip', () => {
        it('advances to the next target without touching popup', async () => {
            const state = queue();
            const deps = createDeps({ openHandFromFlurry: state });
            const { handleOpenHandFromFlurrySkip } = useModalHandlers(deps);
            await handleOpenHandFromFlurrySkip();

            expect(deps.setModalState).toHaveBeenCalledTimes(1);
            expect(deps.setModalState).toHaveBeenCalledWith({
                openHandFromFlurry: { ...state, currentIndex: 1 },
            });
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it.each([
            { name: 'carried popup', popupHtml: 'Final popup', expectPopup: true },
            { name: 'null popupHtml', popupHtml: null, expectPopup: false },
        ])('on the last target ($name)', async ({ popupHtml, expectPopup }) => {
            const deps = createDeps({
                openHandFromFlurry: queue({ targets: [queue().targets[0]], popupHtml }),
            });
            const { handleOpenHandFromFlurrySkip } = useModalHandlers(deps);
            await handleOpenHandFromFlurrySkip();

            expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: null });
            if (expectPopup) expect(deps.setPopupHtml).toHaveBeenCalledWith(popupHtml);
            else expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });

        it('does nothing when no open hand state exists (flurry modal still open)', async () => {
            const deps = createDeps({ openHandFromFlurry: null, flurryOfBlowsModal: FLURRY_MODAL });
            const { handleOpenHandFromFlurrySkip } = useModalHandlers(deps);
            await handleOpenHandFromFlurrySkip();

            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
        });
    });
});