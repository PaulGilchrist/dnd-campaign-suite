// @maintained-by-ai
// Modal-open dispatch lane for useCharActionsAutomation's internal modalMap
// (handleAutomationAction → setModalState). Owns the modalName → stateKey
// routing table for condition/target routes plus the enriched-payload
// handlers (celestialResilienceModal, breathWeaponShape, fiendishResilience,
// elementalAffinity) that inject playerStats/campaignName and thread the
// row-authored damageTypes menu — honest absence on an absent menu [the
// chooser menu is NEVER fabricated: #1168/B5-13 retired the defaults]. Owns weaponKindMastery (cited by
// test.class-feature-modals.js).
// NOT covered here (owned by sibling lanes in this folder):
//   - class-feature/lineage/target passthrough + teleport routes: .class-feature-modals.js
//   - simpleModal resource/healing routes:                       .resource-modals.js
//   - summoning/creature routes:                                .summon-modals.js
//   - popup/roll/attack_roll/notify result dispatch:          .result-types.js
//   - telepathicSpeech confirm producer chain:                .telepathic-speech.js
//   - handleDivineInterventionCast half:                      .divine-intervention.js
// B2 (fixpass#1133 — EA fu1 row-economy re-route): the 'elementalAttunement'
// route DIED with the modalMap entry — the EA row is a start-of-turn
// activation hosted by CharSpecialActions now; its open/commit/close hosting
// is pinned by CharSpecialActions.elementalAttunement.test.jsx. No compat
// branch kept.
import { describe, it, expect } from 'vitest';
import useCharActionsAutomation from './useCharActionsAutomation.js';
import { createHooks, setupBeforeEach } from './useCharActionsAutomation.test.setup.js';

// Real modules (divineInterventionHandler, spellCastService) load cleanly in
// jsdom — proven by test.class-feature-modals.js / test.telepathic-speech.js
// running unmocked. No test here invokes a modal confirm callback, so the
// former handler mocks were dropped.

describe('useCharActionsAutomation', () => {
    setupBeforeEach();

    describe('handleAutomationAction - condition/target modal routing (payload passthrough)', () => {
        // One row per distinct modalMap route owned by this lane: modalName
        // dispatched by executeHandler → exact stateKey opened. Locks the
        // table so an unregistered chooser silently drops its modal result
        // (CLA-384/MN-016 class of bug) and fails loudly here.
        const ROUTES = [
            ['setCondition', 'setConditionModal'],
            ['blindnessDeafness', 'blindnessDeafnessModal'],
            ['eyebiteEffect', 'eyebiteEffectModal'],
            ['symbolGlyph', 'symbolGlyphModal'], // THEME 3 (owner ruling 2026-12-21 — Symbol build)
            ['attackRider', 'attackRiderModal'],
            ['openHandTechnique', 'openHandTechniqueModal'],
            ['shieldBash', 'shieldBashModal'],
            ['quiveringPalm', 'quiveringPalmModal'],
            ['aoeCondition', 'aoeConditionModal'],
            ['hypnoticPatternShake', 'hypnoticPatternShakeModal'], // bespoke arrow fn, identical passthrough semantics
            ['sleepShake', 'sleepShakeModal'], // Q5-C sleep-shake door (2026-11-29), simpleModal passthrough
            ['moonlightStepResource', 'moonlightStepResourceModal'],
            ['moonlightStepFallback', 'moonlightStepFallbackModal'],
            ['arcaneCharge', 'arcaneChargeModal'],
            ['warMagicCantrip', 'warMagicCantripModal'],
            ['warMagicSpell', 'warMagicSpellModal'],
            ['stealthAttack', 'stealthAttackModal'],
            ['weaponKindMastery', 'weaponKindMasteryModal'], // owner of this route (cited by .class-feature-modals.js)
            ['celestialRevelation', 'celestialRevelationModal'],
        ];

        it.each(ROUTES)('%s opens %s with payload passthrough', async (modalName, stateKey) => {
            const hooks = createHooks();
            const payload = { probe: modalName };
            hooks.executeHandler.mockResolvedValue({ type: 'modal', modalName, payload });
            const { handleAutomationAction } = useCharActionsAutomation(hooks);
            await handleAutomationAction({ name: 'TestAction', automation: {} });

            expect(hooks.setModalState).toHaveBeenCalledTimes(1);
            expect(hooks.setModalState).toHaveBeenCalledWith({ [stateKey]: payload });
        });
    });

    describe('handleAutomationAction - enriched-payload modals', () => {
        // Handlers that rebuild the modal payload: playerStats/campaignName are
        // injected from the hook's own deps (identity-checked, stronger than
        // expect.any) and payload-specific fields are pinned per row.
        const ENRICHED_ROUTES = [
            {
                // Spread enrichment: arbitrary extra payload keys must survive.
                modalName: 'celestialResilienceModal',
                stateKey: 'celestialResilienceModal',
                payload: { resistance: 'fire', extra: 'kept' },
                expected: { resistance: 'fire', extra: 'kept' },
            },
            {
                // Rebuild: forwards only action/options — unregistered keys dropped.
                modalName: 'breathWeaponShape',
                stateKey: 'breathWeaponShapeModal',
                payload: { action: { name: 'Breath Weapon' }, options: ['cone', 'line'], unregistered: 'dropped' },
                expected: { action: { name: 'Breath Weapon' }, options: ['cone', 'line'] },
            },
            {
                modalName: 'fiendishResilience',
                stateKey: 'fiendishResilienceModal',
                payload: { action: { name: 'Fiendish Resilience' }, damageTypes: ['Fire'], existingType: 'Fire' },
                expected: { action: { name: 'Fiendish Resilience' }, damageTypes: ['Fire'], existingType: 'Fire' },
            },
            {
                // No payload damageTypes → HONEST ABSENCE [#1168/B5-13 — the
                // fabrication-blessing '12-type default list' contract is RETIRED:
                // the chooser menu is never fabricated; null + the loud console.error
                // thread to the modal, which renders the refusal view.
                modalName: 'fiendishResilience',
                stateKey: 'fiendishResilienceModal',
                payload: { action: { name: 'Fiendish Resilience' } },
                expected: { action: { name: 'Fiendish Resilience' }, damageTypes: null, existingType: undefined },
            },
            {
                modalName: 'elementalAffinity',
                stateKey: 'elementalAffinityModal',
                payload: { action: { name: 'Elemental Affinity' }, damageTypes: ['Fire', 'Cold'], existingType: 'Fire' },
                expected: { action: { name: 'Elemental Affinity' }, damageTypes: ['Fire', 'Cold'], existingType: 'Fire' },
            },
            {
                // No payload damageTypes → HONEST ABSENCE [#1168/B5-13 — the
                // fabrication-blessing '5-type default list' contract is RETIRED;
                // the same absence shape as the fiendish case above.
                modalName: 'elementalAffinity',
                stateKey: 'elementalAffinityModal',
                payload: { action: { name: 'Elemental Affinity' } },
                expected: { action: { name: 'Elemental Affinity' }, damageTypes: null, existingType: undefined },
            },
        ];

        it.each(ENRICHED_ROUTES)(
            '%modalName enriches %stateKey with injected dependencies',
            async ({ modalName, stateKey, payload, expected }) => {
                const hooks = createHooks();
                hooks.executeHandler.mockResolvedValue({ type: 'modal', modalName, payload });
                const { handleAutomationAction } = useCharActionsAutomation(hooks);
                await handleAutomationAction({ name: 'TestAction', automation: {} });

                expect(hooks.setModalState).toHaveBeenCalledTimes(1);
                // Exact-match (not objectContaining): breathWeaponShape's
                // `unregistered` key failing to appear proves the rebuild whitelist.
                expect(hooks.setModalState).toHaveBeenCalledWith({
                    [stateKey]: {
                        ...expected,
                        playerStats: hooks.playerStats,
                        campaignName: hooks.campaignName,
                    },
                });
            }
        );
    });
});
