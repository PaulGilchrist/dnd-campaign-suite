// @maintained-by-ai 2026-12-10
// Celestial Revelation dispatcher contract: shared level/uses gates, option
// storage, buff arming + per-option flags, expiration clock, and exact popup
// copy. Deterministic — all collaborators mocked, no timers, no DOM.
// Callee halves owned elsewhere: setCondition internals → conditionHandler
// (see conditionHandler-necroticShroud.test.js), rest re-arm constants →
// restRules-constants.cla048-celestial.test.js, rider consumption →
// attackRollBonuses-cla048-celestial-rider.test.js, modal UI →
// CelestialRevelationModal.test.jsx (mocks this handler).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, confirmCelestialRevelation } from './celestialRevelationHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as logService from '../../../ui/logService.js';
import * as conditionHandler from '../buffs/conditionHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    applyAuraDamage: vi.fn(),
}));

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(() => ({ wasActive: false, buffs: [], isActive: false })),
}));

vi.mock('../buffs/buffHandler.js', () => ({
    handle: vi.fn(() => null),
}));

vi.mock('../buffs/conditionHandler.js', () => ({
    handle: vi.fn(() => ({
        type: 'modal',
        modalName: 'setCondition',
        payload: {
            conditionName: 'frightened',
            saveType: 'CHA',
            rangeFeet: 10,
        },
    })),
}));

vi.mock('../combat/attackRiderHandler.js', () => ({
    handle: vi.fn(() => null),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const playerName = 'SorcererBoy';
const defaultUsesKey = '_celestialRevelationUses';

beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
});

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 3,
        proficiency: 2,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Celestial Revelation',
        automation: {
            type: 'celestial_revelation',
            minLevel: 3,
            ...overrides.automation,
        },
        ...overrides,
    };
}

describe('celestialRevelationHandler', () => {
    // The level + uses gates are shared by handle and confirmCelestialRevelation
    // (celestialRevelationGates), so each gate is pinned once across both
    // entry points rather than once per entry point.
    it('level gate refuses below minimum level on BOTH entry points, with no side effects', async () => {
        const lowLevel = makePlayerStats({ level: 1 });

        const fromHandle = await handle(makeAction(), lowLevel, campaignName, null);
        const fromConfirm = await confirmCelestialRevelation(lowLevel, 'Heavenly Wings', campaignName);

        for (const result of [fromHandle, fromConfirm]) {
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Revelation');
            expect(result.payload.description).toBe(
                'Celestial Revelation requires character level 3. You are currently level 1.'
            );
            expect(result.payload.automation).toBeDefined();
        }
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // W13=A (unlogged-refusal fix 2026-12-15): the prerequisite refusal now
        // leaves a campaign-log row on BOTH entry points (popup unchanged).
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'celestial_revelation_refused',
            reason: 'insufficient_level',
            characterName: playerName,
            abilityName: 'Celestial Revelation',
            description: 'Celestial Revelation refused: requires character level 3 (you are currently level 1). Nothing spent.',
        }));
    });

    // NaN-GATE FENCE S lane 2: the shared uses gate guards a corrupt stored
    // bucket on BOTH entry legs (handle + confirmCelestialRevelation) — the
    // gate is pinned once across both, like the level gate above.
    it('corrupt stored uses: the shared gate refuses loudly on BOTH entry points with zero writes and no refusal row', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        runtimeState.getRuntimeValue.mockReturnValue('abc');

        const fromHandle = await handle(makeAction(), makePlayerStats(), campaignName, null);
        const fromConfirm = await confirmCelestialRevelation(makePlayerStats(), 'Heavenly Wings', campaignName);

        for (const result of [fromHandle, fromConfirm]) {
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Revelation');
            expect(result.payload.description).toBe(
                'Celestial Revelation could not be used — its stored _celestialRevelationUses counter is invalid. Nothing was spent.'
            );
        }
        expect(consoleError).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        // Developer guard: a corrupt store is NOT an exhaustion face — no
        // no_uses_remaining refusal row on either leg.
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    describe('handle', () => {
        it('passes the gates and opens the choice modal, reading the default uses key (null runtime value defaults to maxUses)', async () => {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, defaultUsesKey, campaignName);
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('celestialRevelation');
            expect(result.payload.action).toEqual(makeAction());
            expect(result.payload.playerStats).toEqual(makePlayerStats());
            expect(result.payload.campaignName).toBe(campaignName);
        });

        // Runtime storage can hand back the string '0' — the Number() coercion
        // in the gate must still see it as depleted.
        it.each([[0], ['0']])('refuses with the Long Rest popup when uses are depleted (stored value %j)', async (storedUses) => {
            const action = makeAction({ automation: { uses: 1, usesMax: 1 } });
            runtimeState.getRuntimeValue.mockReturnValue(storedUses);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Revelation');
            expect(result.payload.description).toBe(
                'Celestial Revelation has been used and cannot be used again until a Long Rest.'
            );
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): exactly one refusal row.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'celestial_revelation_refused',
                reason: 'no_uses_remaining',
                characterName: playerName,
                abilityName: 'Celestial Revelation',
                description: 'Celestial Revelation refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
        });

        it('treats maxUses of 0 as unlimited (skips the uses check)', async () => {
            const action = makeAction({ automation: { uses: 0, usesMax: 0 } });
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('celestialRevelation');
        });

        it('uses usesMax over uses when both are provided', async () => {
            // maxUses must read from usesMax (1), not uses (0): the depletion
            // check stays active and refuses. If uses won, maxUses would be 0,
            // the check would be skipped, and the modal would wrongly open.
            const action = makeAction({ automation: { uses: 0, usesMax: 1 } });
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Celestial Revelation has been used and cannot be used again until a Long Rest.'
            );
        });

        it('reads a custom resourceKey when provided', async () => {
            const action = makeAction({ automation: { resourceKey: 'customUsesKey', uses: 1 } });
            runtimeState.getRuntimeValue.mockReturnValue(1);

            await handle(action, makePlayerStats(), campaignName, null);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'customUsesKey', campaignName);
        });
    });

    describe('confirmCelestialRevelation', () => {
        it('consumes one use and stores the chosen option in runtime state', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            await confirmCelestialRevelation(makePlayerStats(), 'Heavenly Wings', campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, defaultUsesKey, 0, campaignName);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                '_celestialRevelationOption',
                'Heavenly Wings',
                campaignName
            );
        });

        it('skips decrement and side effects when uses are depleted', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await confirmCelestialRevelation(makePlayerStats(), 'Heavenly Wings', campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Celestial Revelation');
            expect(result.payload.description).toBe(
                'Celestial Revelation has been used and cannot be used again until a Long Rest.'
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): the confirm-leg refusal
            // runs the same shared gate — one row, same shape as handle()'s.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'celestial_revelation_refused',
                reason: 'no_uses_remaining',
                characterName: playerName,
                abilityName: 'Celestial Revelation',
                description: 'Celestial Revelation refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
        });

        // Known options map to their named buff effects; an unknown option falls
        // back to the option name itself as the effect.
        it.each([
            ['Heavenly Wings', 'fly_speed_equals_walk_speed'],
            ['Inner Radiance', 'inner_radiance'],
            ['Necrotic Shroud', 'necrotic_shroud'],
            ['Astral Mantle', 'Astral Mantle'],
        ])('toggleBuff maps option "%s" to buff effect "%s"', async (option, effect) => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            await confirmCelestialRevelation(makePlayerStats(), option, campaignName);

            expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
                playerName,
                option,
                { effect, duration: '1_minute' },
                campaignName,
                playerName
            );
        });

        it('CLA-048 (2026-11-29 OWNER-LAW reversion): arms the finite 10-round combat-scoped clock for the 1-minute transformation', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            await confirmCelestialRevelation(makePlayerStats(), 'Necrotic Shroud', campaignName);

            // Disk RAW (2024 races.json): "lasts for 1 minute" — finite at
            // 1 round = 6 seconds ⇒ rounds: 10 + until:'combat' sweep marker
            // (drained early at initiative/rest; the fix#24-era
            // rounds:Infinity sentinel is RETIRED). Full-payload pin: a
            // missing until key or a bare Infinity round would fail this.
            expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: playerName, targetName: playerName, effects: [{ type: 'remove_active_buff', buffName: 'Necrotic Shroud' }], campaignName, rounds: 10, until: 'combat' });
        });

        it('returns the transformation popup with the option-specific description', async () => {
            const cases = [
                {
                    option: 'Heavenly Wings',
                    expectedTexts: [
                        'Transforming into Heavenly Wings',
                        'Two spectral wings sprout from your back',
                        '1 minute or until you end it',
                    ],
                },
                {
                    option: 'Inner Radiance',
                    expectedTexts: [
                        'Transforming into Inner Radiance',
                        'shed Bright Light in a 10-foot radius',
                        '1 minute or until you end it',
                    ],
                },
                {
                    option: 'Unknown Option',
                    expectedTexts: [
                        'Transforming into Unknown Option',
                        '1 minute or until you end it',
                    ],
                },
            ];

            for (const { option, expectedTexts } of cases) {
                runtimeState.getRuntimeValue.mockReturnValue(1);
                const result = await confirmCelestialRevelation(
                    makePlayerStats(),
                    option,
                    campaignName
                );
                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Celestial Revelation');
                for (const text of expectedTexts) {
                    expect(result.payload.description).toContain(text);
                }
            }
        });

        it('CLA-239: Necrotic Shroud dispatches the full set_condition automation with explicit CHA save and relays the setCondition modal', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            const result = await confirmCelestialRevelation(
                makePlayerStats(),
                'Necrotic Shroud',
                campaignName
            );

            // Dispatcher side: the exact automation shape conditionHandler must
            // receive (the callee half is pinned in
            // conditionHandler-necroticShroud.test.js).
            expect(conditionHandler.handle).toHaveBeenCalled();
            const [action, , , mapName] = conditionHandler.handle.mock.calls.at(-1);
            expect(action.name).toBe('Necrotic Shroud');
            expect(action.automation).toEqual({
                type: 'set_condition',
                saveType: 'CHA',
                saveAbility: 'CHA',
                saveDc: 'ability',
                condition: 'frightened',
                range: '10 ft',
                duration: 'until_end_of_next_turn',
                casting_time: '1 bonus action',
            });
            expect(mapName).toBeNull();
            // Relay: conditionHandler's modal becomes the dispatcher's setCondition result.
            expect(result.type).toBe('setCondition');
            expect(result.payload).toEqual({ conditionName: 'frightened', saveType: 'CHA', rangeFeet: 10 });
        });

        // BUG fix 2026-12-03 (heavenly-wings-refusal-row-embedded-in-success):
        // a successful commit used to re-dispatch its own buff into buffHandler's
        // generic temp_buff lane, where the `buffActive && !used` fall-through
        // wrote a FALSE `heavenly_wings_refused` chronicle row and laundered the
        // refusal copy into the success popup. The CR handler is the ONE owner
        // of the buff; the success path must stay honest end-to-end.
        it('BUG fix 2026-12-03: success commit is honest — one ability_use row, no buffHandler/rider dispatch, RAW popup copy', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);
            const { handle: buffHandle } = await import('../buffs/buffHandler.js');
            const { handle: riderHandle } = await import('../combat/attackRiderHandler.js');

            const result = await confirmCelestialRevelation(
                makePlayerStats(),
                'Heavenly Wings',
                campaignName
            );

            expect(buffHandle).not.toHaveBeenCalled();
            expect(riderHandle).not.toHaveBeenCalled();
            // Chronicle honesty: exactly one row and it is the honest
            // ability_use entry — no `*_refused` automation row.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: 'Heavenly Wings',
                    description: 'Heavenly Wings used',
                })
            );
            // Popup carries the RAW TRANSFORMATION_EFFECTS copy — no refusal
            // sentence, no '. ' join, no '..' artifact.
            expect(result.payload.description).toBe(
                'Transforming into Heavenly Wings. Two spectral wings sprout from your back. You gain a Fly Speed equal to your Speed. The transformation lasts for 1 minute or until you end it.'
            );
        });

        it('option-specific flags: each transformation arms ONLY its own flag (CLA-096 / CLA-198)', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            // Inner Radiance: arms the aura flag only — the recurring Radiant
            // tick belongs to applyTurnStartEffects at the turn boundary, never
            // a burst at activation (BUG CLA-198).
            await confirmCelestialRevelation(makePlayerStats(), 'Inner Radiance', campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'innerRadianceActive', true, campaignName);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'heavenlyWingsUsed', expect.anything(), campaignName);
            expect(expirations.applyAuraDamage).not.toHaveBeenCalled();

            runtimeState.setRuntimeValue.mockClear();

            // Heavenly Wings: stamps the CLA-096 once-per-LR flag directly
            // (re-armed by LONG_REST_RESOURCES), never the radiance flag.
            await confirmCelestialRevelation(makePlayerStats(), 'Heavenly Wings', campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'heavenlyWingsUsed', true, campaignName);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'innerRadianceActive', expect.anything(), campaignName);

            runtimeState.setRuntimeValue.mockClear();

            // Necrotic Shroud: its branch dispatches the save modal and stamps
            // neither option-specific flag.
            await confirmCelestialRevelation(makePlayerStats(), 'Necrotic Shroud', campaignName);

            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'heavenlyWingsUsed', expect.anything(), campaignName);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(playerName, 'innerRadianceActive', expect.anything(), campaignName);
        });

        it('handles addEntry rejection gracefully', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);
            logService.addEntry.mockRejectedValueOnce(new Error('log fail'));

            const result = await confirmCelestialRevelation(
                makePlayerStats(),
                'Heavenly Wings',
                campaignName
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
        });
    });
});