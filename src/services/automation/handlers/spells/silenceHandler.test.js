// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:18:13
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Silence automation seam map (re-verified 2026-12-27):
//   handle() is LIVE — registered in automation/index.js as `silence: handleSilence`
//   (index.js:249 import, :605 registration). On activation it opens the
//   `silence_target_selection` popup, which useSpellCastExecutor.js:148 maps to
//   the silenceModal state rendered by CharActionModals.SecondaryModals.jsx
//   (SilenceModal.jsx); the modal owns target-selection execution (point-model
//   center pick, outside-radius refusal, per-target Thunder immunity + VERBAL
//   gate) — covered by SilenceModal.test.jsx.
//   Expiry backstop clock: authored 'Up to 10 minutes' ⇒ clauseDurationClock ⇒
//   {rounds: 100, until: 'combat'}. The parser is pinned in zoneDurationClock.test.js
//   and the combat-class drain seams in concentrationBackstopDrainMatrix.test.js /
//   expirationQueue.test.js — so only the handler-level addExpiration wiring is
//   pinned here. Concentration remains the primary ender (untouched).
// RAW: Silence is cast on self or a point, NO saving throw — handle() never prompts
// one. Turn-based: expiry rides addExpiration seams (remove_active_buff +
// clear_silence_zone handled by clearExpirationEffects.js), never a wall-clock timer.

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(() => ({ wasActive: false })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

// silenceService is mocked because silenceHandler.js imports removeSilencedTargets
// at module load.
vi.mock('../../../rules/features/silenceService.js', () => ({
    removeSilencedTargets: vi.fn(() => []),
}));

import { handle } from './silenceHandler.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { removeSilencedTargets } from '../../../rules/features/silenceService.js';

const campaignName = 'test-campaign';
const casterName = 'ClericBoy';

function makePlayerStats(overrides = {}) {
    return {
        name: casterName,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Silence',
        automation: {
            type: 'silence',
            aoeRadius: 20,
            ...automationOverrides,
        },
        ...rest,
    };
}

describe('silenceHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        toggleBuff.mockReturnValue({ wasActive: false });
        getCombatContext.mockResolvedValue(null);
        removeSilencedTargets.mockReturnValue([]);
    });

    describe('activation (not previously active)', () => {
        it('returns the silence_target_selection popup, passing aoeRadius through and defaulting to 20 when the automation omits it', async () => {
            const explicit = await handle(makeAction({ automation: { aoeRadius: 30 } }), makePlayerStats(), campaignName, null);

            expect(explicit.type).toBe('popup');
            expect(explicit.payload.type).toBe('silence_target_selection');
            expect(explicit.payload.name).toBe('Silence');
            expect(explicit.payload.automationType).toBe('silence');
            expect(explicit.payload.automation).toEqual({ type: 'silence', aoeRadius: 30 });
            expect(explicit.payload.aoeRadius).toBe(30);

            const omitted = await handle({ name: 'Silence', automation: { type: 'silence' } }, makePlayerStats(), campaignName, null);
            expect(omitted.payload.aoeRadius).toBe(20);
        });

        it('toggles the Silence buff with the silence effect and resolved radius', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(toggleBuff).toHaveBeenCalledWith(
                casterName,
                'Silence',
                { type: 'silence', aoeRadius: 20, effect: 'silence' },
                campaignName,
            );
        });

        it('writes caster, center and radius runtime state from the combat context', async () => {
            getCombatContext.mockResolvedValue({
                players: [{ name: casterName, gridX: 5, gridY: 10 }],
            });

            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCaster', true, campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCenter', '{"gridX":5,"gridY":10}', campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceRadius', 20, campaignName,
            );
        });

        it('builds the target list from players and creatures, carrying HP info for creatures only', async () => {
            getCombatContext.mockResolvedValue({
                players: [
                    { name: 'WizardGirl', gridX: 3, gridY: 4 },
                    { name: casterName, gridX: 5, gridY: 5 },
                ],
                creatures: [
                    { name: 'Goblin', gridX: 6, gridY: 6, currentHp: 15, maxHp: 30 },
                    { name: 'Orc', gridX: 7, gridY: 7 },
                ],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.targets).toEqual([
                { name: 'WizardGirl', type: 'player' },
                { name: casterName, type: 'player' },
                { name: 'Goblin', type: 'creature', currentHp: 15, maxHp: 30 },
                { name: 'Orc', type: 'creature' },
            ]);
        });

        it('degrades to a null center — and empty targets with no context — when the caster is unplaced, absent, or the context is missing', async () => {
            // Caster on the board but unplaced (no grid coordinates)
            getCombatContext.mockResolvedValue({
                players: [{ name: casterName, gridX: null, gridY: null }],
            });
            setRuntimeValue.mockClear();
            await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCenter', null, campaignName,
            );

            // Caster absent from the board
            getCombatContext.mockResolvedValue({
                players: [{ name: 'OtherCleric', gridX: 3, gridY: 7 }],
            });
            setRuntimeValue.mockClear();
            await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCenter', null, campaignName,
            );

            // No combat context at all
            getCombatContext.mockResolvedValue(null);
            setRuntimeValue.mockClear();
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(result.payload.targets).toEqual([]);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCenter', null, campaignName,
            );
        });

        it('arms the backstop expiration exactly once: 100 rounds, combat-class (authored Up to 10 minutes)', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName, null);

            // fix#32-Hex backstop clock: authored 'Up to 10 minutes' parsed at
            // cast time through the REAL clauseDurationClock ⇒ 100 rounds +
            // DERIVED until:'combat'. Exact raw-arg pin at the handler
            // boundary; concentration stays the primary ender (untouched).
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith({ attackerName: casterName, targetName: casterName, effects: [
                    { type: 'remove_active_buff', buffName: 'Silence' },
                    { type: 'clear_silence_zone', casterName },
                ], campaignName, rounds: 100, until: 'combat' });
        });
    });

    describe('deactivation (previously active)', () => {
        beforeEach(() => {
            toggleBuff.mockReturnValue({ wasActive: true });
        });

        it('ends the zone: automation_info popup, caster/center/radius reset, and no re-armed backstop', async () => {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Silence');
            expect(result.payload.automationType).toBe('silence');
            expect(result.payload.description).toBe('Silence ended');
            expect(result.payload.automation).toEqual({ type: 'silence', aoeRadius: 20 });

            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCaster', false, campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceCenter', null, campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                casterName, 'silenceRadius', null, campaignName,
            );
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it('strips the deafened condition (case-insensitive) from every silenced target of this caster', async () => {
            removeSilencedTargets.mockReturnValue(['Goblin', 'WizardGirl']);
            getRuntimeValue.mockReturnValue(['Deafened', 'blinded']);

            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(removeSilencedTargets).toHaveBeenCalledWith(casterName, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Goblin', 'activeConditions', ['blinded'], campaignName,
            );
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'WizardGirl', 'activeConditions', ['blinded'], campaignName,
            );
        });
    });
});
