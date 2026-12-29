// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:51:05
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsAutomation from './useCharActionsAutomation.js';

// OWNERSHIP (trimmed 2026-10-17): this file owns the Focus Point cost lane
// (spend / depletion refusal / skip-list / FP resolution fallbacks), the
// after_casting_action_spell refusal lane (CLA-399), the damage_bonus +
// defensive_tactics feature-choice gates, handleAutomationAction robustness,
// and the handleDivineInterventionCast executeSpellCast deps seam.
// Owned elsewhere — deleted here, verified stronger at owner:
//   after_attack_action read gate → useCharActionsAutomation.cla143-gate.test.js
//   Fleet Step grant → useCharActionsAutomation.fleetStep.test.js
//   Stunning Strike gate/mark → useCharActionsAutomation.stunning-strike.test.js
//   result-type dispatch shapes (popup/roll/attack_roll/logEntries/falsy) → useCharActionsAutomation.test.result-types.js
//   modal routing → .test.resource-modals.js / .test.condition-modals.js / .test.class-feature-modals.js
//   telepathicSpeech producer → .test.telepathic-speech.js (CLA-053)
//   handleDivineInterventionCast flows → .test.divine-intervention.js
//   falsy executeHandler guard → .test.result-types.js (its reached-guard
//   superset; the duplicate robustness arm here was cut 2026-11-28)
//   non-array activeBuffs arm cut 2026-11-28: the `|| []` fallback is
//   behaviorally indistinguishable (activeBuffs feeds ONLY the cloakActive
//   check, which is itself Array.isArray-guarded, and executeHandler's 5th
//   arg is deps.characters, not buffs) — no test can fail if it is removed.
//   guard passthroughs (non-monk MONK_KI-membership negative, empty-options damage_bonus,
//   omitted onBuffsChange dep) → .test.early-returns.js. (#330 whole-file-delete flag
//   CLOSED 2026-10-23: its FP-lane dups were deleted in the 2026-10-18 trim and are
//   verified stronger here (this file is the FP-lane owner); the three surviving arms are
//   grep-confirmed unique — cannotAct stays owned here at its test below, per
//   CharActions.automationHandler.test.jsx's header which delegates cannotAct gate
//   internals + featureChoice modals to this seam and owns only the click wiring.)
// Cut 2026-12-24 (improve-and-trim pass):
//   EA/FR chooser HEALTHY menu-threading arms → .test.condition-modals.js owns them
//   stronger (exact-match state pins incl. injected playerStats/campaignName; the
//   here-only arms used objectContaining over the same branch). This file keeps ONLY
//   the corrupt-payload arms — their loud console.error pin is unique here.
//   'threads campaignName as third argument' robustness arm: production
//   getRuntimeValue(characterKey, propertyName) takes TWO params (CharActions.jsx:4
//   injects it verbatim) — the hook's third arg is ignored everywhere, so the pin
//   guarded a no-op with zero behavioral consequence. Deleted as low value.

vi.mock('../../services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js', () => ({
    onSpellSelected: vi.fn(),
    // CLA-053: the lane loads buffHandler (confirmTelepathicSpeech), whose
    // transitive chain pulls automation/index — extend the partial mock (§45).
    handle: vi.fn(),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
    executeSpellCast: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

import { onSpellSelected as mockOnDivineInterventionSpellSelected } from '../../services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js';
import { executeSpellCast } from '../../services/rules/spells/spellCastService.js';
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getClassFeatures } from '../../services/character/classFeatures.js';
import { CANNOT_ACT_REASON } from '../../services/combat/canTakeAction.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'TestFighter',
    level: 5,
    class: { class_levels: [{ level: 5, focus_points: 2 }] },
    abilities: [
        { name: 'Strength', bonus: 4 },
        { name: 'Dexterity', bonus: 2 },
        { name: 'Wisdom', bonus: 1 },
        { name: 'Constitution', bonus: 3 },
        { name: 'Intelligence', bonus: 0 },
        { name: 'Charisma', bonus: 0 },
    ],
    skills: [],
    feats: [],
    automation: { passives: [] },
};

function makeBaseGRV(activeBuffs, focusPoints) {
    return vi.fn((charKey, key, _cn) => {
        if (key === 'activeBuffs') return activeBuffs;
        if (key === 'focusPoints') return focusPoints;
        if (key === 'lastActionSpellCast') return null;
        return undefined;
    });
}

function pick(value, fallback) {
    return value || fallback;
}

function createDeps(overrides = {}) {
    const {
        cannotAct = false,
        playerStats = basePlayerStats,
        getRuntimeValue: customGRV,
        setRuntimeValue: customSRV,
        campaignName: cn = campaignName,
        activeBuffs = [],
        focusPoints = 3,
        rollDamage: customRollDamage,
        rollAttack: customRollAttack,
        executeHandler: customExecuteHandler,
        addEntry: customAddEntry,
        setPopupHtml: customSetPopupHtml,
        setModalState: customSetModalState,
        onBuffsChange: customOnBuffsChange,
        modalState: customModalState,
        mapName: customMapName,
        characters: customCharacters,
    } = overrides;

    return {
        cannotAct,
        getRuntimeValue: pick(customGRV, makeBaseGRV(activeBuffs, focusPoints)),
        setRuntimeValue: pick(customSRV, vi.fn()),
        rollDamage: pick(customRollDamage, vi.fn()),
        rollAttack: pick(customRollAttack, vi.fn()),
        executeHandler: pick(customExecuteHandler, vi.fn().mockResolvedValue(undefined)),
        addEntry: pick(customAddEntry, vi.fn().mockResolvedValue(undefined)),
        setPopupHtml: pick(customSetPopupHtml, vi.fn()),
        setModalState: pick(customSetModalState, vi.fn()),
        modalState: pick(customModalState, {}),
        playerStats,
        campaignName: cn,
        mapName: pick(customMapName, 'test-map'),
        characters: pick(customCharacters, []),
        onBuffsChange: pick(customOnBuffsChange, vi.fn()),
    };
}

function getHandlers(deps) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useCharActionsAutomation(deps);
}

describe('useCharActionsAutomation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handleAutomationAction', () => {
        it('pops the shared reason and runs no side effects when cannotAct is true (RB-1115)', async () => {
            const deps = createDeps({ cannotAct: true });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Test Feature', automation: { type: 'test' } });

            // RB-1115: the automation-row lane surfaces the canTakeAction copy
            // through the assertCanAct setPopupHtml lane — UI-only denial.
            expect(deps.setPopupHtml).toHaveBeenCalledWith(CANNOT_ACT_REASON);
            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.executeHandler).not.toHaveBeenCalled();
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
        });

        // 'returns the two handler functions' typeof-only test cut (#245 sharpen):
        // handleAutomationAction is invoked with asserted side-effect channels by the
        // cannotAct early-return test above and the feature-choice gates below;
        // handleDivineInterventionCast is invoked+asserted by the deps-seam suite
        // below ('handleDivineInterventionCast deps seam') and by
        // useCharActionsAutomation.test.divine-intervention.js.
    });

    describe('feature-choice gates (damage_bonus / defensive_tactics)', () => {
        const choiceGates = [
            {
                label: 'damage_bonus',
                automation: { type: 'damage_bonus', options: ['Option A', 'Option B'] },
                options: ['Option A', 'Option B'],
                optionKey: '_Test_Feature_option',
            },
            {
                label: 'defensive_tactics',
                automation: { type: 'defensive_tactics' },
                options: ['Escape the Horde', 'Multiattack Defense'],
                optionKey: '_Test_Feature_choice',
            },
        ];

        it.each(choiceGates)('opens the featureChoice modal for $label while no choice is stored', async ({ automation, options, optionKey }) => {
            const action = { name: 'Test Feature', automation };
            const deps = createDeps();
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setModalState).toHaveBeenCalledWith({
                featureChoice: { action, options, optionKey },
            });
            expect(deps.executeHandler).not.toHaveBeenCalled();
        });

        it.each(choiceGates)('dispatches directly for $label once the choice is stored', async ({ automation, optionKey }) => {
            const action = { name: 'Test Feature', automation };
            const grv = vi.fn((charKey, key, _cn) => {
                if (key === 'activeBuffs') return [];
                if (key === 'focusPoints') return 3;
                if (key === 'lastActionSpellCast') return null;
                if (key === optionKey) return 'Option A';
                return undefined;
            });
            const deps = createDeps({ getRuntimeValue: grv });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setModalState).not.toHaveBeenCalled();
            expect(deps.executeHandler).toHaveBeenCalledWith(
                action, basePlayerStats, campaignName, 'test-map', []
            );
        });
    });

    // Class A #1168 (S68 — the chooser-menu fabrication tail, dispatch-lane
    // shape): the corrupt-payload arm lives here for its UNIQUE loud
    // console.error pin — a corrupt payload must thread honest absence (null)
    // and log loudly, never fabricate a menu. (The healthy menu-threading
    // arms are owned, stronger, by .test.condition-modals.js — exact-match
    // state pins incl. injected playerStats/campaignName; the weaker
    // objectContaining duplicates here were cut 2026-12-24. Census: every
    // feeding row authors damageTypes in both editions → corrupt-only.)
    describe('chooser-menu corrupt dispatch (Class A #1168 / S68 — loud-absence pin)', () => {
        it.each([
            { modalName: 'elementalAffinity', stateKey: 'elementalAffinityModal', featureName: 'Elemental Affinity' },
            { modalName: 'fiendishResilience', stateKey: 'fiendishResilienceModal', featureName: 'Fiendish Resilience' },
        ])('$modalName: a corrupt payload (no usable damageTypes) threads honest absence null + loud console.error — never a fabricated menu', async ({ modalName, stateKey, featureName }) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const deps = createDeps({
                executeHandler: vi.fn().mockResolvedValue({
                    type: 'modal',
                    modalName,
                    payload: { action: { name: featureName } },
                }),
            });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: featureName, automation: { type: 'damage_type_choice' } });

            expect(deps.setModalState).toHaveBeenCalledWith({
                [stateKey]: expect.objectContaining({ damageTypes: null }),
            });
            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining(`${modalName} modal dispatch carries no usable damageTypes`),
                expect.objectContaining({ action: { name: featureName } }),
            );
            errorSpy.mockRestore();
        });
    });

    describe('Focus Point cost lane (owner)', () => {
        // Mirrors MONK_KI_FEATURES in the source. 'Stunning Strike' here carries no
        // automation.trigger, so the CLA-342 gate stays inert — the armed/blocked
        // branches live in useCharActionsAutomation.stunning-strike.test.js.
        // 'Hand of Healing' is in MONK_KI_FEATURES for the exhausted-pool GATE but
        // never pre-spends: the commit lane (healingHandler.performMonkHeal) is the
        // sole FP writer (HoH pre-spend-at-full-HP improve) — pinned separately.
        const monkActions = [
            'Flurry of Blows', 'Patient Defense', 'Step of the Wind',
            'Heightened Flurry of Blows', 'Heightened Patient Defense',
            'Heightened Step of the Wind', 'Stunning Strike',
        ];

        it.each(monkActions)('spends exactly 1 focus point for %s when FP is available', async (actionName) => {
            const deps = createDeps({ focusPoints: 2 });
            const action = { name: actionName, automation: {} };
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            // exactly-once: a double-write (double-charge) fails the count pin.
            expect(deps.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(deps.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'focusPoints', 1, campaignName
            );
        });

        // Refusal convention (§5): popup + <feature>_refused log with no_focus_points,
        // zero spend, no dispatch — ruleset wording byte-exact per lane map.
        it.each([
            { rules: '5e', wording: 'No ki points remaining.' },
            { rules: '2024', wording: 'No Focus Points remaining.' },
        ])('refuses a depleted Ki feature at FP=0 with byte-exact popup and refusal log ($rules)', async ({ rules, wording }) => {
            const playerStats = { ...basePlayerStats, rules };
            const action = { name: 'Flurry of Blows', automation: {} };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], 0), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setPopupHtml).toHaveBeenCalledWith(`<b>Flurry of Blows</b><br/>${wording}`);
            expect(deps.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                characterName: 'TestFighter',
                automationType: 'flurry_of_blows_refused',
                name: 'Flurry of Blows',
                description: `Flurry of Blows refused — no_focus_points: ${wording}`,
                timestamp: expect.any(Number),
            });
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).not.toHaveBeenCalled();
        });

        // CLA-159 skip list: flurry rows only, via either exemption source, at FP=0
        // (a skip must dispatch, not refuse). Both names × both sources is a cross
        // product over one boolean expression — the 4th arm (Heightened × cloak)
        // added no branch and was cut 2026-11-28.
        it.each([
            { name: 'Flurry of Blows', source: 'fhh' },
            { name: 'Heightened Flurry of Blows', source: 'fhh' },
            { name: 'Flurry of Blows', source: 'cloak' },
        ])('skips FP cost for $name at FP=0 when $source exemption applies', async ({ name, source }) => {
            const playerStats = source === 'fhh'
                ? { ...basePlayerStats, specialActions: [{ name: 'Flurry of Healing and Harm' }] }
                : basePlayerStats;
            const activeBuffs = source === 'cloak' ? [{ effect: 'cloak_of_shadows' }] : [];
            const action = { name, automation: {} };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV(activeBuffs, 0), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setPopupHtml).not.toHaveBeenCalled();
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).toHaveBeenCalledWith(
                action, playerStats, campaignName, 'test-map', []
            );
        });

        it('does NOT skip FP cost for Patient Defense when Cloak of Shadows is active', async () => {
            const action = { name: 'Patient Defense', automation: {} };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([{ effect: 'cloak_of_shadows' }], 0) });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setPopupHtml).toHaveBeenCalledWith(
                '<b>Patient Defense</b><br/>No ki points remaining.'
            );
            expect(deps.executeHandler).not.toHaveBeenCalled();
        });

        // CLA-247 / CLA-333: patientDefenseHandler and stepOfTheWindHandler are the
        // sole FP writers — the row lane never pre-spends and never blocks the
        // plain-Disengage fallback, even at FP=0. One arm per automation type at
        // FP=0 (the strongest value: removing the type guard would refuse AND
        // popup here, so a positive-FP arm would pin strictly less); the surviving
        // arms mix a base and a Heightened name to pin that the exclusion keys on
        // automation.type, not on the row name.
        it.each([
            { name: 'Patient Defense', type: 'patient_defense' },
            { name: 'Heightened Step of the Wind', type: 'step_of_the_wind' },
        ])('never pre-spends or blocks for $name ($type) at FP=0', async ({ name, type }) => {
            const action = {
                name,
                automation: { type, cost: { resource: 'focus_points', amount: 1 } },
            };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], 0) });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setPopupHtml).not.toHaveBeenCalled();
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).toHaveBeenCalledWith(
                action, basePlayerStats, campaignName, 'test-map', []
            );
        });

        // CLA-159 INVERTED (then re-seamed by the HoH pre-spend-at-full-HP improve):
        // the old pin "standalone Hand of Healing is free when holding Flurry of
        // Healing and Harm" was the bug — the FP-free exemption is only for HoH used
        // AS PART of Flurry (bonusAttacksHandler, CLA-144/CLA-158). The standalone
        // sheet lane STILL always charges 1 Focus Point, but the write moved to the
        // commit lane (performMonkHeal, sole FP writer) so a full-HP target can be
        // refused zero-spend. Row click: no pre-spend, exemptions never change that,
        // dispatch always proceeds.
        it('never pre-spends for standalone Hand of Healing, even with Flurry of Healing and Harm active (CLA-159 + commit-lane spend)', async () => {
            const playerStats = {
                ...basePlayerStats,
                specialActions: [{ name: 'Flurry of Healing and Harm' }],
            };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], 2), playerStats });
            const action = { name: 'Hand of Healing', automation: {} };
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            // No row-lane write AT ALL at FP=2 (a regression to pre-spend would
            // write 1 here) and dispatch always proceeds.
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).toHaveBeenCalledWith(
                action, playerStats, campaignName, 'test-map', []
            );
        });

        it('refuses Hand of Healing at 0 FP with refusal log and zero spend (CLA-159)', async () => {
            const playerStats = {
                ...basePlayerStats,
                rules: '2024',
                specialActions: [{ name: 'Flurry of Healing and Harm' }],
            };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], 0), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Hand of Healing', automation: {} });

            expect(deps.setPopupHtml).toHaveBeenCalledWith(
                '<b>Hand of Healing</b><br/>No Focus Points remaining.'
            );
            expect(deps.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                characterName: 'TestFighter',
                automationType: 'hand_of_healing_refused',
                name: 'Hand of Healing',
                description: 'Hand of Healing refused — no_focus_points: No Focus Points remaining.',
                timestamp: expect.any(Number),
            });
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).not.toHaveBeenCalled();
        });

        it('falls back to _trackedResources.focusPoints when stored FP is null', async () => {
            const playerStats = {
                ...basePlayerStats,
                _trackedResources: { focusPoints: { current: 1 } },
            };
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], null), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Flurry of Blows', automation: {} });

            expect(deps.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'focusPoints', 0, campaignName
            );
        });

        it('falls back to getClassFeatures maxFocusPoints when class levels lack focus_points', async () => {
            const playerStats = { ...basePlayerStats, class: undefined, _trackedResources: undefined };
            getClassFeatures.mockReturnValueOnce({ maxFocusPoints: 2 });
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], null), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Flurry of Blows', automation: {} });

            expect(getClassFeatures).toHaveBeenCalledWith(playerStats);
            expect(deps.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'focusPoints', 1, campaignName
            );
        });

        it('dispatches exactly one focus-points-updated CustomEvent after spending', async () => {
            const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
            const deps = createDeps({ focusPoints: 2 });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Flurry of Blows', automation: {} });

            expect(dispatchSpy).toHaveBeenCalledTimes(1);
            const event = dispatchSpy.mock.calls[0][0];
            expect(event).toBeInstanceOf(CustomEvent);
            expect(event.type).toBe('focus-points-updated');
            dispatchSpy.mockRestore();
        });

        // fixpass#480 twin family (CLASS C — the healingHandler
        // gateMonkHealCommit spend-chokepoint finiteness idiom extended to
        // THIS lane's own spend writer): a corrupt focus face must refuse
        // loudly with ZERO spend — never launder NaN−1 into the runtime
        // store (the exhaustion gate's `<= 0` is FALSE for NaN/'abc'). Two
        // corrupt faces — the stored bucket via Number() (NaN) and the
        // corrupt-TRUTHY class face through the `||` ladder. Strongest form:
        // loud console.error + defect-naming popup + zero writes + no
        // dispatch + NO refusal-log row (a corrupt store is NOT the
        // exhaustion face — family law PP143).
        it.each([
            {
                face: 'corrupt stored bucket (Number → NaN)',
                playerStats: { ...basePlayerStats, rules: '2024' },
                focusPoints: 'abc',
                counterWord: 'focus',
                loggedFace: NaN,
            },
            {
                face: 'corrupt-TRUTHY class face (the `||` ladder)',
                playerStats: { ...basePlayerStats, rules: '5e', class: { class_levels: [{ level: 5, focus_points: 'abc' }] } },
                focusPoints: null,
                counterWord: 'ki',
                loggedFace: 'abc',
            },
        ])('refuses a $face — loud console.error + defect-naming popup, zero spend, no dispatch', async ({ playerStats, focusPoints, counterWord, loggedFace }) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const deps = createDeps({ getRuntimeValue: makeBaseGRV([], focusPoints), playerStats });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Flurry of Blows', automation: {} });

            expect(errorSpy).toHaveBeenCalledWith(
                expect.stringContaining('focusPoints is not a finite number'),
                'TestFighter',
                loggedFace,
            );
            expect(deps.setPopupHtml).toHaveBeenCalledWith(
                `<b>Flurry of Blows</b><br/>Flurry of Blows could not be used — its ${counterWord} counter is invalid. Nothing was spent.`
            );
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).not.toHaveBeenCalled();
            expect(deps.addEntry).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('after_casting_action_spell trigger lane (CLA-399 owner)', () => {
        it('proceeds and zeroes lastActionSpellCast when an action spell was cast', async () => {
            const grv = vi.fn((charKey, key, _cn) => {
                if (key === 'activeBuffs') return [];
                if (key === 'focusPoints') return 3;
                if (key === 'lastActionSpellCast') return 'Firebolt';
                return undefined;
            });
            const action = {
                name: 'War Caster',
                automation: { trigger: 'after_casting_action_spell' },
            };
            const deps = createDeps({ getRuntimeValue: grv });
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'lastActionSpellCast', 0, campaignName
            );
            expect(deps.executeHandler).toHaveBeenCalledWith(
                action, basePlayerStats, campaignName, 'test-map', []
            );
            // Positive leg dispatched, so the absence of the refusal is real gating.
            expect(deps.setPopupHtml).not.toHaveBeenCalled();
            expect(deps.addEntry).not.toHaveBeenCalled();
        });

        it('refuses with byte-exact popup and battle_magic_refused log when the gate fails (CLA-399)', async () => {
            const action = {
                name: 'Battle Magic',
                automation: {
                    type: 'bonus_action_attack',
                    trigger: 'after_casting_action_spell',
                    action: 'bonus_action',
                    weaponAttack: true,
                },
            };
            const deps = createDeps();
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction(action);

            expect(deps.setPopupHtml).toHaveBeenCalledWith(
                '<b>Battle Magic</b><br/>You must cast a spell with a casting time of an action first.'
            );
            expect(deps.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                characterName: 'TestFighter',
                automationType: 'battle_magic_refused',
                name: 'Battle Magic',
                description: 'Battle Magic refused — no_action_spell_cast: You must cast a spell with a casting time of an action first.',
                timestamp: expect.any(Number),
            });
            expect(deps.setRuntimeValue).not.toHaveBeenCalled();
            expect(deps.executeHandler).not.toHaveBeenCalled();
        });

        it('skips the trigger check for an empty-string or absent trigger', async () => {
            const deps = createDeps();
            const { handleAutomationAction } = getHandlers(deps);

            await handleAutomationAction({ name: 'Test Feature A', automation: { trigger: '' } });
            await handleAutomationAction({ name: 'Test Feature B', automation: {} });

            expect(deps.setPopupHtml).not.toHaveBeenCalled();
            expect(deps.executeHandler).toHaveBeenCalledTimes(2);
        });
    });

    describe('robustness', () => {
        it('completes the action despite a rejecting addEntry (logEntries leg swallows)', async () => {
            const executeHandler = vi.fn().mockResolvedValue({
                type: 'popup',
                payload: '<p>Done</p>',
                logEntries: [{ type: 'test' }],
            });
            const addEntry = vi.fn().mockRejectedValue(new Error('log failed'));
            const deps = createDeps({ executeHandler, addEntry });
            const { handleAutomationAction } = getHandlers(deps);

            // The finalize leg's .catch is the pin: without it the rejected
            // addEntry promise would surface as an unhandled rejection.
            await expect(handleAutomationAction({ name: 'Test Feature', automation: {} })).resolves.toBeUndefined();
            expect(addEntry).toHaveBeenCalled();
            // The dispatch leg completed before finalize — the action ran to
            // the end, not aborted at the log failure.
            expect(deps.setPopupHtml).toHaveBeenCalledWith('<p>Done</p>');
        });

        // falsy executeHandler guard cut 2026-11-28 — owned by the
        // reached-guard superset in .test.result-types.js.
        // 'threads campaignName as third argument' arm cut 2026-12-24 — the
        // production getRuntimeValue takes two params; the third arg is a
        // no-op pin (see header note).
    });

    describe('handleDivineInterventionCast deps seam (flows owned by .test.divine-intervention.js)', () => {
        it('hands executeSpellCast the full deps payload, including a working getTargetInfo', async () => {
            const action = { name: 'Divine Intervention' };
            const grv = vi.fn((charKey, key, _cn) => (key === 'divineInterventionAction' ? action : undefined));
            mockOnDivineInterventionSpellSelected.mockResolvedValue({
                type: 'spell_selected',
                spell: { name: 'Fireball' },
                name: 'Divine Intervention',
                rechargeMessage: 'after a long rest',
            });
            getCombatContext.mockResolvedValue({ creatures: [] });
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
            executeSpellCast.mockResolvedValue({});

            const deps = createDeps({
                getRuntimeValue: grv,
                modalState: { divineInterventionAction: action },
            });
            const { handleDivineInterventionCast } = getHandlers(deps);

            await handleDivineInterventionCast({ name: 'Fireball' });

            expect(executeSpellCast).toHaveBeenCalledWith(
                { name: 'Fireball' },
                {},
                {
                    rollAttack: deps.rollAttack,
                    rollDamage: deps.rollDamage,
                    playerStats: basePlayerStats,
                    campaignName,
                    mapName: 'test-map',
                    characters: [],
                    getTargetInfo: expect.any(Function),
                }
            );

            const { getTargetInfo } = executeSpellCast.mock.calls[0][2];
            await expect(getTargetInfo()).resolves.toEqual({ name: 'Goblin' });
            expect(getCombatContext).toHaveBeenCalledWith(campaignName);
            expect(getTargetFromAttacker).toHaveBeenCalledWith({ creatures: [] }, 'TestFighter');
        });

        it('falls back to modalState.divineInterventionAction when runtime returns null', async () => {
            const action = { name: 'Divine Intervention' };
            const grv = vi.fn((charKey, key, _cn) => (key === 'divineInterventionAction' ? null : undefined));
            // force an abort after the fallback resolves: a falsy handler result
            // must stop the chain before executeSpellCast. (clearAllMocks does not
            // reset implementations, so the sibling test's resolved value is neutralized.)
            mockOnDivineInterventionSpellSelected.mockReturnValueOnce(null);

            const deps = createDeps({
                getRuntimeValue: grv,
                modalState: { divineInterventionAction: action },
            });
            const { handleDivineInterventionCast } = getHandlers(deps);

            await handleDivineInterventionCast({ name: 'Fireball' });

            expect(mockOnDivineInterventionSpellSelected).toHaveBeenCalledWith(
                action, basePlayerStats, campaignName, { name: 'Fireball' }
            );
            // the resolved action's result is falsy (cleared mock) → chain stops there
            expect(executeSpellCast).not.toHaveBeenCalled();
        });
    });
});
