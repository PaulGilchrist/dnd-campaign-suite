// @maintained-by-ai 2026-11-26
// L5-003 §8.1: token-move seam — default OFF keeps legacy prose byte-identical.
// Swap-with-illusion (CLA-366) coverage lives in tempTeleportHandler.cla366-transposition.test.js;
// this file owns the plain/shadow/moonlight main lane, slot economy, and extended-flag contract.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle, confirmTeleport, clearExtendedFlag, isExtendedAvailable } from './tempTeleportHandler.js';

// ── Mocks (no factory-baked impls — every default is re-seeded in beforeEach) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/teleportService.js', () => ({
    applyTeleportTokenMove: vi.fn(),
}));

// Ruling #34(i) (owner DECIDED, SESSION 34 wave 2 — ledger #34(i) deferred lane) —
// the 2024 GENERAL condition-immunity oracle (isConditionImmune2024) mocked
// wholesale: this lane owns the handler's CONSULTATION of the Blinded-immunity
// gate at the save seam (fixpass#1061), not the oracle's faces
// (charmImmunity.test.js owns those). importActual-spread keeps every other
// export real (the #990 / DURABLE-INFRA discipline); the false default keeps
// every pre-existing pin byte-identical (those pins thread no roster, so the
// real oracle would also resolve false — the mock makes the consultation
// explicit and deterministic).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { applyTeleportTokenMove } from '../../../combat/teleportService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Constants ──────────────────────────────────────────────────

const CAMPAIGN_NAME = 'test-campaign';
const PLAYER_NAME = 'TestHero';
const FROZEN_NOW = 1750000000000;

// ── Helpers ────────────────────────────────────────────────────

function makeAction(overrides = {}) {
    const { automation: autoOverrides, ...rest } = overrides;
    return {
        name: 'Shadow of Moil',
        description: 'Teleport ability.',
        automation: {
            type: 'teleport',
            distance: '60 ft',
            effect: 'teleport',
            ...autoOverrides,
        },
        ...rest,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: PLAYER_NAME,
        proficiency: 3,
        abilities: [{ name: 'Wisdom', bonus: 2 }],
        automation: { passives: [] },
        ...overrides,
    };
}

function setupMoonlightStepMocks(uses) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'moonlightStepUses') return uses;
        if (key === 'targetEffects') return [];
        if (key === 'spell_slots_level_2') return 3;
        if (key === 'spell_slots_level_3') return 2;
        return null;
    });
}

/** All `campaign/targetEffects` list writes made so far, newest last. */
function targetEffectWrites() {
    return setRuntimeValue.mock.calls
        .filter(c => c[0] === 'campaign' && c[1] === 'targetEffects')
        .map(c => c[2]);
}

/** All setRuntimeValue writes to a given key, as raw [name, key, value, campaign] rows. */
function writesFor(key) {
    return setRuntimeValue.mock.calls.filter(c => c[1] === key);
}

// ── Tests ──────────────────────────────────────────────────────

describe('tempTeleportHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockResolvedValue(undefined);
        evaluateAutoExpression.mockReturnValue(3);
        buildSaveDc.mockReturnValue(13);
        createSaveListener.mockReturnValue({ promptId: 'test-id' });
        // fixpass#1061: re-seed the oracle default (resetAllMocks strips the
        // factory impl) — false keeps every pre-existing pin on the non-immune
        // (save-arms) face.
        isConditionImmune2024.mockResolvedValue(false);
        resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
        addEntry.mockResolvedValue(undefined);
        applyTeleportTokenMove.mockResolvedValue({ moved: false, reason: 'token-moving-off' });
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    });

    afterEach(() => {
        // Drain any save-result listener still registered by the handler so a
        // mock-promptId match cannot leak into a later test (success:true skips
        // the write leg and only unsubscribes).
        window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'test-id', success: true } }));
        document.dispatchEvent(new Event('cleanup'));
        vi.restoreAllMocks();
    });

    describe('handle', () => {
        it('returns the teleport modal with the exact payload and touches nothing', async () => {
            const action = makeAction();
            const stats = makePlayerStats();
            // fixpass#1061 (ledger #34(i) deferred lane): the executeHandler
            // `characters` roster rides the payload through the modal hosts to
            // confirmTeleport — pinned here at the producer seam.
            const roster = [{ name: 'Goblin', rules: '2024', immunities: ['blinded'] }];

            const result = await handle(action, stats, CAMPAIGN_NAME, 'test-map', roster);

            expect(result).toEqual({
                type: 'modal',
                modalName: 'teleport',
                payload: { action, playerStats: stats, campaignName: CAMPAIGN_NAME, characters: roster },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it('opens the teleport modal for a null action', async () => {
            const result = await handle(null, makePlayerStats(), CAMPAIGN_NAME, 'test-map');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('teleport');
            expect(result.payload.action).toBeNull();
        });

        it('refuses moonlight_step at zero uses with no slots: info popup, zero writes', async () => {
            getRuntimeValue.mockReturnValue(0);
            const result = await handle(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                'test-map'
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Shadow of Moil',
                    automationType: 'teleport',
                    description: 'Shadow of Moil has no uses remaining. Recharges on a Long Rest.',
                    automation: { type: 'teleport', distance: '60 ft', effect: 'moonlight_step_teleport' },
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it.each([
            ['both levels open at runtime', { 2: 3, 3: 2 }, 2],
            ['level 2 exhausted at runtime, level 3 live', { 2: 0, 3: 1 }, 3],
        ])('opens moonlightStepFallback at slot level %i when %s', async (_label, slots, expectedLevel) => {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'moonlightStepUses') return 0;
                const match = /^spell_slots_level_(\d)$/.exec(key);
                return match ? slots[match[1]] ?? 0 : null;
            });
            const stats = makePlayerStats({
                spellAbilities: { spell_slots_level_2: 3, spell_slots_level_3: 2 },
            });
            const action = makeAction({ automation: { effect: 'moonlight_step_teleport' } });

            const result = await handle(action, stats, CAMPAIGN_NAME, 'test-map');

            expect(result).toEqual({
                type: 'modal',
                modalName: 'moonlightStepFallback',
                payload: { action, playerStats: stats, campaignName: CAMPAIGN_NAME, slotLevel: expectedLevel },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it.each([
            ['uses remaining', 1],
            ['uses never initialised (falls back to WIS-modifier max of 3)', null],
        ])('lets moonlight_step through to the plain teleport modal with %s', async (_label, uses) => {
            getRuntimeValue.mockImplementation((_name, key) => (key === 'moonlightStepUses' ? uses : null));
            const action = makeAction({ automation: { effect: 'moonlight_step_teleport' } });

            const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'test-map');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('teleport');
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ─────
        // fixpass#842 census FENCE W lane 5: 'abc' coerces to NaN through
        // Number(), `NaN <= 0` is FALSE — pre-fix the gate PASSED, the teleport
        // modal opened, and the confirm leg executed the teleport while the
        // spend's `> 0` skip consumed NOTHING = FREE TELEPORT. The corrupt face
        // refuses HERE — and the spell-slot fallback must NOT open either (a
        // corrupt store is NOT an exhaustion face). Finiteness, not typeof.
        it('refuses moonlight_step on a corrupt uses bucket even with open slots: full-shape popup, zero writes, no fallback modal', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'moonlightStepUses') return 'abc';
                const match = /^spell_slots_level_(\d)$/.exec(key);
                return match ? 3 : null;
            });
            const stats = makePlayerStats({
                spellAbilities: { spell_slots_level_2: 3, spell_slots_level_3: 2 },
            });
            const action = makeAction({ automation: { effect: 'moonlight_step_teleport' } });

            const result = await handle(action, stats, CAMPAIGN_NAME, 'test-map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Shadow of Moil',
                    automationType: 'teleport',
                    description: 'Shadow of Moil could not be used — its stored moonlightStepUses counter is invalid. Nothing was spent.',
                    automation: action.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('confirmTeleport', () => {
        it('returns the exact plain-teleport popup and writes no state or expirations', async () => {
            const action = makeAction();
            const result = await confirmTeleport(action, makePlayerStats(), CAMPAIGN_NAME, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Shadow of Moil',
                    automationType: 'teleport',
                    description: 'Shadow of Moil: Teleported 60 ft to an unoccupied space you can see.',
                    automation: action.automation,
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it.each([
            ['authored extendedDistance', { extendedDistance: '120 ft' }, true, '120 ft'],
            ['default extended range', {}, true, '150 ft'],
            ['default base range', { distance: undefined }, false, '60 ft'],
        ])('distance lane — %s (useExtended %s) resolves to %s', async (_label, auto, useExtended, feet) => {
            const result = await confirmTeleport(
                makeAction({ automation: auto }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                useExtended
            );

            expect(result.payload.description).toBe(
                `Shadow of Moil: Teleported ${feet} to an unoccupied space you can see.`
            );
            const latch = writesFor('_teleportExtendedUsed');
            if (useExtended) {
                expect(latch).toEqual([[PLAYER_NAME, '_teleportExtendedUsed', true, CAMPAIGN_NAME]]);
            } else {
                expect(latch).toEqual([]);
            }
        });

        it('grants the caster an exact next_attack_advantage te row on moonlight_step', async () => {
            // S246: the main lane pays a use at confirm time — the fixture
            // carries one (0 uses at confirm now refuses).
            setupMoonlightStepMocks(3);
            await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            const writes = targetEffectWrites();
            expect(writes).toHaveLength(1);
            expect(writes[0]).toContainEqual({
                target: PLAYER_NAME,
                source: 'Shadow of Moil',
                effect: 'next_attack_advantage',
                value: null,
                duration: 'until_end_of_turn',
            });
        });

        it('CLA-230: replaces the same-source advantage te without stacking and preserves unrelated rows', async () => {
            const bless = { effect: 'blessed', target: PLAYER_NAME, source: 'Bless' };
            const stale = {
                effect: 'next_attack_advantage',
                target: PLAYER_NAME,
                source: 'Moonlight Step',
                value: 'stale',
                duration: 'until_end_of_turn',
            };
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'moonlightStepUses') return 2; // S246: main lane pays a use at confirm (0 uses refuses)
                if (key === 'targetEffects') return [bless, stale];
                return null;
            });

            await confirmTeleport(
                makeAction({ name: 'Moonlight Step', automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            const writes = targetEffectWrites();
            expect(writes).toHaveLength(1);
            const advantage = writes[0].filter(
                te => te.effect === 'next_attack_advantage' && te.target === PLAYER_NAME
            );
            // Exactly one row, and it is the FRESH one (value: null proves the
            // stale row was replaced, not kept alongside).
            expect(advantage).toEqual([{
                target: PLAYER_NAME,
                source: 'Moonlight Step',
                effect: 'next_attack_advantage',
                value: null,
                duration: 'until_end_of_turn',
            }]);
            expect(writes[0]).toContainEqual(bless);
        });

        it('Improved Shadow Step: exact perception te row, WIS save dispatch and prose', async () => {
            setupMoonlightStepMocks(0);
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Improved Shadow Step' }] },
            });
            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'shadow_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false
            );

            expect(result.payload.description).toContain(
                'Improved Shadow Step: Goblin has perception disadvantage and must make a WIS save (DC 13) or be Blinded.'
            );
            expect(targetEffectWrites().at(-1)).toContainEqual({
                target: 'Goblin',
                source: 'Improved Shadow Step',
                effect: 'disadvantage_perception_checks',
                value: null,
                duration: 'until_start_of_next_turn',
            });
            expect(resolveTarget).toHaveBeenCalledWith(CAMPAIGN_NAME, PLAYER_NAME);
            expect(buildSaveDc).toHaveBeenCalledWith({ saveDc: 'ability', saveAbility: 'WIS' }, stats);
            expect(createSaveListener).toHaveBeenCalledWith(
                CAMPAIGN_NAME,
                { targetName: 'Goblin', saveType: 'WIS', saveDc: 13 }
            );
        });

        it('Lunar Form: Shared Moonlight grants the ally the advantage te and prose', async () => {
            // S246: the main lane pays a use at confirm time — the fixture
            // carries one (0 uses at confirm now refuses).
            setupMoonlightStepMocks(3);
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Lunar Form' }] },
            });
            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false
            );

            expect(result.payload.description).toContain(
                'Shared Moonlight: Goblin also gains Advantage on their next attack roll.'
            );
            expect(targetEffectWrites().at(-1)).toContainEqual({
                target: 'Goblin',
                source: 'Shared Moonlight',
                effect: 'next_attack_advantage',
                value: null,
                duration: 'until_end_of_turn',
            });
        });

        it('Lunar Form with no resolved ally: no Shared Moonlight prose, only the self expiration', async () => {
            // S246: the main lane pays a use at confirm time — the fixture
            // carries one (0 uses at confirm now refuses).
            setupMoonlightStepMocks(3);
            resolveTarget.mockResolvedValue({ target: null });
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Lunar Form' }] },
            });
            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false
            );

            expect(result.payload.description).not.toContain('Shared Moonlight');
            expect(addExpiration).toHaveBeenCalledTimes(1); // caster self-row only
        });

        // S246: the main lane PAYS at confirm time (the gate re-validates
        // against the confirming state); the old '0 uses left → no write'
        // case pinned the pre-ruling silent-skip free face — it is flipped
        // to the strongest refusal falsifier in the S246 block below.
        it.each([
            ['3 uses left', 3, 2],
            ['uses never initialised (WIS-modifier max 3)', null, 2],
        ])('moonlight_step pays uses exactly once when %s', async (_label, uses, expected) => {
            setupMoonlightStepMocks(uses);
            await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            expect(writesFor('moonlightStepUses')).toEqual([[PLAYER_NAME, 'moonlightStepUses', expected, CAMPAIGN_NAME]]);
        });

        it.each([
            ['3 allies, authored range', { bringAllies: true, allyCount: 3, teleportRange: '5 ft' }, true, 'up to 3 willing creatures within 5 ft'],
            ['2 allies, default range', { bringAllies: true, allyCount: 2 }, true, 'up to 2 willing creatures within 10 ft'],
            ['allyCount zero', { bringAllies: true, allyCount: 0 }, true, null],
            ['allies configured but base (non-extended) teleport', { bringAllies: true, allyCount: 3, teleportRange: '5 ft' }, false, null],
        ])('bring-allies prose with %s', async (_label, auto, useExtended, suffix) => {
            const result = await confirmTeleport(
                makeAction({ automation: { extendedDistance: '150 ft', ...auto } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                useExtended
            );

            if (suffix) {
                expect(result.payload.description).toBe(
                    `Shadow of Moil: Teleported 150 ft to an unoccupied space you can see. Also brought ${suffix} of your destination.`
                );
            } else {
                expect(result.payload.description).not.toContain('willing creatures');
            }
        });

        it.each([
            ['level 3 with runtime 2 of max 3', 3, 2, 1],
            ['level 3 with runtime unset (falls back to max 3)', 3, null, 2],
            ['level 3 with no slots left', 3, 0, null],
            ['no consumedSlotLevel requested', undefined, 2, null],
        ])('slot economy — %s', async (_label, slotLevel, runtime, expected) => {
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'spell_slots_level_3' ? runtime : null
            );
            const stats = makePlayerStats({ spellAbilities: { spell_slots_level_3: 3 } });

            await confirmTeleport(makeAction(), stats, CAMPAIGN_NAME, false, slotLevel);

            const writes = writesFor('spell_slots_level_3');
            if (expected === null) {
                expect(writes).toEqual([]);
            } else {
                expect(writes).toEqual([[PLAYER_NAME, 'spell_slots_level_3', expected, CAMPAIGN_NAME]]);
            }
        });

        // The default applyTeleportTokenMove mock reports moved:false, so the
        // exact-one-call pin here ALSO guards the moved:false no-double-row
        // exemption: these three effects log their own cast row and must NOT
        // additionally write the plain leg's teleport_no_token_move row.
        // The moonlight row's fixture must ACTUALLY pay (run2#1795): the old
        // makePlayerStats() carried no spellAbilities, so consumeSpellSlot's
        // fold was min(0, 2) = 0 — it consumed nothing while the pin claimed
        // an expenditure. The row now carries the max and pins the economy
        // write alongside the log claim.
        it.each([
            ['shadow_step', { effect: 'shadow_step_teleport' }, undefined, undefined,
                `${PLAYER_NAME} used Shadow of Moil to teleport 60 ft. Gains Advantage on next attack roll.`],
            ['bonus_teleport', { effect: 'bonus_teleport' }, undefined, undefined,
                `${PLAYER_NAME} used Shadow of Moil to teleport 60 ft.`],
            ['moonlight_step spending a level 3 slot', { effect: 'moonlight_step_teleport' }, 3, { spellAbilities: { spell_slots_level_3: 3 } },
                `${PLAYER_NAME} used Shadow of Moil to teleport 60 ft. Gains Advantage on next attack roll. Expend a level 3 spell slot.`],
        ])('logs one full-shape ability_use row for %s', async (_label, auto, slotLevel, statsOverrides, description) => {
            setupMoonlightStepMocks(0);
            await confirmTeleport(
                makeAction({ automation: auto }),
                makePlayerStats(statsOverrides),
                CAMPAIGN_NAME,
                false,
                slotLevel
            );

            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'ability_use',
                characterName: PLAYER_NAME,
                abilityName: 'Shadow of Moil',
                description,
                timestamp: FROZEN_NOW,
            });
            if (slotLevel) {
                // The claim stands on a real write: runtime 2 of max 3 pays to 1.
                expect(writesFor('spell_slots_level_3')).toEqual([
                    [PLAYER_NAME, 'spell_slots_level_3', 1, CAMPAIGN_NAME],
                ]);
            }
        });

        // PP120 owner ruling (test-maintain-gated.md, SESSION 25 wave 1)
        // flips the run2#1795 zero-slot face: the slot fallback REQUIRES a
        // spent pool slot, so an empty pool at confirm time REFUSES — the
        // fontOfInspiration/warMagic confirm-refusal idiom (popup +
        // logFeatureRefusal row, gate BEFORE the spend). The pre-ruling
        // free execution (honest zero-claim cast row + full teleport) is
        // gone; strongest-form pin: exact popup, exact refusal row, and a
        // zero-execution census (no writes, no expiration, no token move).
        it('moonlight_step with an exhausted level 3 pool refuses: popup + refusal row, zero execution and zero writes', async () => {
            setupMoonlightStepMocks(0);
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'moonlightStepUses') return 0;
                if (key === 'spell_slots_level_3') return 0;
                return null;
            });
            const stats = makePlayerStats({ spellAbilities: { spell_slots_level_3: 3 } });

            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false,
                3
            );

            // Refusal popup — this file's popup shape (automation_info + the
            // auto row), warMagic confirm-refusal voice.
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Shadow of Moil',
                    automationType: 'teleport',
                    description: 'No level 3 spell slots available to use Shadow of Moil.',
                    automation: { type: 'teleport', distance: '60 ft', effect: 'moonlight_step_teleport' },
                },
            });

            // ONE log row — the logFeatureRefusal row (W13=A shape:
            // '<feature-slug>_refused' + machine reason + "Nothing spent."),
            // never an ability_use cast row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'automation',
                automationType: 'shadow_of_moil_refused',
                reason: 'no_spell_slots',
                characterName: PLAYER_NAME,
                abilityName: 'Shadow of Moil',
                description: 'Shadow of Moil refused: No level 3 spell slots available to use Shadow of Moil. Nothing spent.',
                timestamp: FROZEN_NOW,
            });

            // ZERO execution: no slot write, no uses decrement, no advantage
            // te, no expiration, no token move — nothing touched.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(applyTeleportTokenMove).not.toHaveBeenCalled();
        });

        // ── S246 (#1265 F2) — Moonlight Step spend atomicity ──────────────
        // The book's law: every execution spends. handle() gates uses at
        // DISPATCH; the shared runtime store can change between dispatch and
        // confirm (cross-tab echo / manual TrackedResourceInput edit / GM
        // counter adjust). The pre-fix post-execution decrement silently
        // skipped at 0 — a mid-modal drain executed the teleport UNSPENT.
        // The confirm-time gate now re-validates against the confirming state
        // and pays atomically (the spend IS the validator — mirror of the #692
        // slot-face guard + consumeSpellSlot seam). Strongest-form falsifiers:
        // the mid-modal-change sequences with exact assertions.
        it('S246 falsifier: a use drained between dispatch and confirm REFUSES — the stale dispatch-era read never pays (popup + refusal row, zero execution, zero writes)', async () => {
            let storedUses = 2;
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'moonlightStepUses') return storedUses;
                if (key === 'targetEffects') return [];
                return null;
            });
            const action = makeAction({ automation: { effect: 'moonlight_step_teleport' } });
            const stats = makePlayerStats();

            // Dispatch: the pool has a use → the uses-paid teleport modal opens.
            const dispatch = await handle(action, stats, CAMPAIGN_NAME, 'test-map');
            expect(dispatch.type).toBe('modal');
            expect(dispatch.modalName).toBe('teleport');

            // Mid-modal external drain (cross-tab echo / GM counter adjust).
            storedUses = 0;

            // Confirm: refuses against the CONFIRMING state — popup + W13=A
            // row (no_uses_remaining fleet token, darkOnesLuckHandler:78 twin).
            const result = await confirmTeleport(action, stats, CAMPAIGN_NAME, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Shadow of Moil',
                    automationType: 'teleport',
                    description: 'Shadow of Moil has no uses remaining. Recharges on a Long Rest.',
                    automation: action.automation,
                },
            });
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'automation',
                automationType: 'shadow_of_moil_refused',
                reason: 'no_uses_remaining',
                characterName: PLAYER_NAME,
                abilityName: 'Shadow of Moil',
                description: 'Shadow of Moil refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
                timestamp: FROZEN_NOW,
            });
            // ZERO execution and ZERO writes — the free face is gone.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(applyTeleportTokenMove).not.toHaveBeenCalled();
        });

        it('S246 falsifier: a PARTIAL mid-modal drain spends the correct remainder — 3 at dispatch, 1 consumed elsewhere → pays 2→1, never the stale 3→2', async () => {
            let storedUses = 3;
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'moonlightStepUses') return storedUses;
                if (key === 'targetEffects') return [];
                return null;
            });
            const action = makeAction({ automation: { effect: 'moonlight_step_teleport' } });

            const dispatch = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'test-map');
            expect(dispatch.modalName).toBe('teleport');

            // One use consumed elsewhere mid-modal.
            storedUses = 2;

            await confirmTeleport(action, makePlayerStats(), CAMPAIGN_NAME, false);

            // The spend is atomic with the confirm-time read: 2 − 1 = 1. A
            // stale dispatch-era read would have written 3 − 1 = 2.
            expect(writesFor('moonlightStepUses')).toEqual([[PLAYER_NAME, 'moonlightStepUses', 1, CAMPAIGN_NAME]]);
        });

        it('S246 falsifier: a corrupt uses bucket at confirm time refuses loudly (defect-naming popup + console.error, NO refusal row, zero writes) — the #842 dispatch fence mirrored at the confirm seam', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'moonlightStepUses') return 'not-a-number';
                if (key === 'targetEffects') return [];
                return null;
            });

            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(result.payload.description).toBe(
                'Shadow of Moil could not be used — its stored moonlightStepUses counter is invalid. Nothing was spent.'
            );
            // Data-hole guard: console-only, no W13=A row; nothing spent.
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(applyTeleportTokenMove).not.toHaveBeenCalled();
        });

        it('S246 mirror: the slot-fallback lane pays the SLOT only — a use raised mid-modal is never double-charged', async () => {
            // Fallback lane = confirmTeleport with a slotLevel. A mid-modal
            // Long-Rest re-arm (uses raised > 0) must not add a second
            // charge: the slot pays (the book's regain economy — slot →
            // regain a use → spend it — implemented as slot → teleport).
            setupMoonlightStepMocks(2);
            const stats = makePlayerStats({ spellAbilities: { spell_slots_level_3: 3 } });

            await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false,
                3
            );

            expect(writesFor('spell_slots_level_3')).toEqual([[PLAYER_NAME, 'spell_slots_level_3', 1, CAMPAIGN_NAME]]);
            expect(writesFor('moonlightStepUses')).toEqual([]);
        });

        it('a rejected log write surfaces console.error once without breaking the popup', async () => {
            addEntry.mockRejectedValueOnce(new Error('log down'));
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'bonus_teleport' } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            expect(result.type).toBe('popup');
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledTimes(1);
        });
    });

    // fixpass#1269 (S234 census) — the book's Circle of the Moon face grants
    // Moonlight Step "a number of times equal to your Wisdom modifier
    // (minimum of once)" [#1265 8-mirror verification]. The handler's default
    // leg (absent/null runtime bucket — a fresh character, or any post-Long-Rest
    // character whose bucket the null re-arm cleared) must carry that floor. The
    // mock below mirrors the evaluator's pinned _min_1 rewrite
    // (automationExpressions.js:466-469; automationExpressions.test.js
    // "honouring the min-1 floor": bonus -2 → usesMax 1) — the falsifier fails
    // on the bare expression (raw ≤ 0 → exhaustion) and passes on
    // 'WIS modifier_min_1' (floored 1 → the use is granted).
    describe('moonlightStep uses floor — book minimum-of-once (fixpass#1269)', () => {
        const floorFaithfulExpression = (expr, stats) => {
            const wis = stats.abilities.find(a => a.name === 'Wisdom')?.bonus ?? 0;
            return expr === 'WIS modifier_min_1' ? Math.max(1, wis) : wis;
        };

        it('falsifier: a negative-WIS-modifier Moon druid with an uninitialised bucket gets the book minimum-of-once use at the dispatch gate', async () => {
            evaluateAutoExpression.mockImplementation(floorFaithfulExpression);
            getRuntimeValue.mockReturnValue(null); // absent bucket — fresh / post-LR
            const stats = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] });

            const result = await handle(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                'test-map'
            );

            // The book's one use is available: the uses-paid teleport modal —
            // NOT the "no uses remaining" popup / slot fallback.
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('teleport');
            // The handler requested the FLOORED idiom (the bare 'WIS modifier'
            // would compute -1 here and refuse).
            expect(evaluateAutoExpression).toHaveBeenCalledWith('WIS modifier_min_1', stats);
        });

        it('falsifier: the spend leg floors the same default — the minimum-of-once use is consumed (decremented to 0), never skipped', async () => {
            evaluateAutoExpression.mockImplementation(floorFaithfulExpression);
            getRuntimeValue.mockReturnValue(null); // absent bucket
            const stats = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] });

            await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false
            );

            // 1 use consumed (1 − 1 = 0). Pre-fix the spend leg computed −1 and
            // skipped the write — the bucket stayed absent and the dispatch gate
            // re-granted the use forever (free-teleport loop).
            expect(writesFor('moonlightStepUses')).toEqual([[PLAYER_NAME, 'moonlightStepUses', 0, CAMPAIGN_NAME]]);
        });

        it('control: a positive-WIS-modifier character is unchanged — the floor does not clamp (WIS +3 → decrement 3→2)', async () => {
            evaluateAutoExpression.mockImplementation(floorFaithfulExpression);
            getRuntimeValue.mockReturnValue(null); // absent bucket
            const stats = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 3 }] });

            await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                stats,
                CAMPAIGN_NAME,
                false
            );

            // The raw modifier (3) flows through the floor untouched → 3 − 1 = 2.
            // A clamping floor would have written 0.
            expect(writesFor('moonlightStepUses')).toEqual([[PLAYER_NAME, 'moonlightStepUses', 2, CAMPAIGN_NAME]]);
        });
    });

    // CLA-191 regression: cloud effects must enqueue pendingExpirations so they
    // clear at the start of the caster's next turn instead of persisting forever.
    describe('CLA-191 expiration enforcement', () => {
        it.each([
            ['shadow_step', 'shadow_step_teleport'],
            ['moonlight_step', 'moonlight_step_teleport'],
        ])('enqueues the caster-advantage expiration keyed by action name on %s teleports', async (_label, effect) => {
            setupMoonlightStepMocks(2);
            await confirmTeleport(
                makeAction({ name: 'Blink', automation: { effect } }),
                makePlayerStats(),
                CAMPAIGN_NAME,
                false
            );

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: PLAYER_NAME,
                targetName: PLAYER_NAME,
                effects: [{ type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: 'Blink', target: PLAYER_NAME }],
                campaignName: CAMPAIGN_NAME,
                rounds: undefined,
                expireOnCreatureName: PLAYER_NAME,
            });
        });

        it('enqueues expirations for Improved Shadow Step perception te and blinded condition', async () => {
            setupMoonlightStepMocks(null);
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Improved Shadow Step' }] },
            });
            const action = makeAction({ name: 'Shadow Step', automation: { effect: 'shadow_step_teleport' } });
            await confirmTeleport(action, stats, CAMPAIGN_NAME, false);

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: PLAYER_NAME,
                targetName: 'Goblin',
                effects: [
                    { type: 'remove_target_effect', effectKey: 'disadvantage_perception_checks', source: 'Improved Shadow Step', target: 'Goblin' },
                    { type: 'condition', condition: 'blinded' },
                ],
                campaignName: CAMPAIGN_NAME,
                rounds: undefined,
                expireOnCreatureName: PLAYER_NAME,
            });
        });

        it('enqueues expiration for Shared Moonlight ally advantage te', async () => {
            setupMoonlightStepMocks(2);
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Lunar Form' }] },
            });
            const action = makeAction({ name: 'Blink', automation: { effect: 'moonlight_step_teleport' } });
            await confirmTeleport(action, stats, CAMPAIGN_NAME, false);

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: PLAYER_NAME,
                targetName: 'Goblin',
                effects: [{ type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: 'Shared Moonlight', target: 'Goblin' }],
                campaignName: CAMPAIGN_NAME,
                rounds: undefined,
                expireOnCreatureName: PLAYER_NAME,
            });
        });

        it('applies Blinded once on a failed save, then unsubscribes (repeat saves are ignored)', async () => {
            setupMoonlightStepMocks(null);
            const stats = makePlayerStats({
                automation: { passives: [{ name: 'Improved Shadow Step' }] },
            });
            const action = makeAction({ name: 'Shadow Step', automation: { effect: 'shadow_step_teleport' } });
            await confirmTeleport(action, stats, CAMPAIGN_NAME, false);

            const expirationsBeforeSave = addExpiration.mock.calls.length;

            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-id', success: false },
            }));

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Goblin',
                'activeConditions',
                ['blinded'],
                CAMPAIGN_NAME,
            );
            expect(addExpiration.mock.calls.length).toBe(expirationsBeforeSave);

            // The listener must be one-shot: a second event changes nothing.
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-id', success: false },
            }));
            expect(writesFor('activeConditions')).toHaveLength(1);
        });
    });

    // fixpass#1061 (ledger #34(i) deferred lane) — Ruling 5.7 (owner ruling
    // 2026-12-21): the 2024 GENERAL condition-immunity rule (2024 PHB p.28).
    // Strongest-form pins: the Blinded-immune face auto-succeeds (no prompt,
    // zero condition writes, the save_result row names the immunity, the
    // blinded expiration entry is skipped, the teleport + perception te rider
    // STILL resolve); the non-immune face is byte-identical to the pre-fix
    // lane WITH the roster threaded to the oracle; the moonlight-step-only
    // legs never consult the oracle at all.
    describe('Improved Shadow Step — Blinded-immunity gate (fixpass#1061)', () => {
        const IMMUNE_ROSTER = [{ name: 'Goblin', rules: '2024', immunities: ['blinded'] }];
        const PLAIN_2024_ROSTER = [{ name: 'Goblin', rules: '2024' }];

        function makeShadowStepAction() {
            return makeAction({ name: 'Shadow Step', automation: { effect: 'shadow_step_teleport' } });
        }

        function makeShadowStepStats() {
            return makePlayerStats({
                automation: { passives: [{ name: 'Improved Shadow Step' }] },
            });
        }

        it('immune target: no save armed, auto-success save_result row, zero condition writes, blinded expiration entry skipped, teleport + perception te still resolve', async () => {
            setupMoonlightStepMocks(0);
            isConditionImmune2024.mockResolvedValue(true);

            const result = await confirmTeleport(
                makeShadowStepAction(),
                makeShadowStepStats(),
                CAMPAIGN_NAME,
                false,
                undefined,
                IMMUNE_ROSTER
            );

            // The oracle was consulted with the THREADED roster at the save seam.
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, IMMUNE_ROSTER, 'blinded');
            // NO prompt armed — the save never existed.
            expect(createSaveListener).not.toHaveBeenCalled();
            // Auto-success save_result row naming the Blinded immunity (the
            // fearHandler :150-159 face — success, null-roll ledger, immunity named).
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'save_result',
                characterName: PLAYER_NAME,
                rollType: 'save-improved-shadow-step',
                targetName: 'Goblin',
                saveDc: 13,
                saveType: 'WIS',
                success: true,
                description: 'Goblin automatically succeeds on the save against Shadow Step (immune to the Blinded condition).',
            });
            // ZERO activeConditions writes — Blinded was never applied (and a
            // late save-result echo for the un-armed prompt changes nothing).
            expect(writesFor('activeConditions')).toEqual([]);
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-id', success: false },
            }));
            expect(writesFor('activeConditions')).toEqual([]);
            // The blinded expiration entry is SKIPPED — no addExpiration call
            // carries a condition entry; the perception te expiration still arms.
            const allExpirationEffects = addExpiration.mock.calls.flatMap(c => c[0].effects);
            expect(allExpirationEffects).not.toContainEqual({ type: 'condition', condition: 'blinded' });
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: PLAYER_NAME,
                targetName: 'Goblin',
                effects: [
                    { type: 'remove_target_effect', effectKey: 'disadvantage_perception_checks', source: 'Improved Shadow Step', target: 'Goblin' },
                ],
                campaignName: CAMPAIGN_NAME,
                rounds: undefined,
                expireOnCreatureName: PLAYER_NAME,
            });
            // The teleport STILL resolves and the perception te rider is
            // written (#34(iv) all-or-nothing applies to the CONDITION only).
            expect(result.payload.description).toContain('Shadow Step: Teleported 60 ft to an unoccupied space you can see.');
            expect(result.payload.description).toContain(
                'Improved Shadow Step: Goblin has perception disadvantage — immune to the Blinded condition, automatically succeeds on the save.'
            );
            expect(targetEffectWrites().at(-1)).toContainEqual({
                target: 'Goblin',
                source: 'Improved Shadow Step',
                effect: 'disadvantage_perception_checks',
                value: null,
                duration: 'until_start_of_next_turn',
            });
        });

        it('non-immune target with a threaded roster: the oracle is consulted and the save arms + failed save applies Blinded unchanged', async () => {
            setupMoonlightStepMocks(0);
            isConditionImmune2024.mockResolvedValue(false);

            await confirmTeleport(
                makeShadowStepAction(),
                makeShadowStepStats(),
                CAMPAIGN_NAME,
                false,
                undefined,
                PLAIN_2024_ROSTER
            );

            // The oracle saw the THREADED roster — and said no.
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, PLAIN_2024_ROSTER, 'blinded');
            // The save arms exactly as the pre-fix lane.
            expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                targetName: 'Goblin',
                saveType: 'WIS',
                saveDc: 13,
            });
            // A failed save still applies Blinded (unchanged strongest form).
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'test-id', success: false },
            }));
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['blinded'], CAMPAIGN_NAME);
        });

        it('moonlight_step legs never consult the oracle (the gate is shadow-step-only)', async () => {
            // S246: the main lane pays a use at confirm time — the fixture
            // carries one (0 uses at confirm now refuses).
            setupMoonlightStepMocks(3);

            const result = await confirmTeleport(
                makeAction({ automation: { effect: 'moonlight_step_teleport' } }),
                makePlayerStats({
                    automation: { passives: [{ name: 'Lunar Form' }] },
                }),
                CAMPAIGN_NAME,
                false,
                undefined,
                IMMUNE_ROSTER
            );

            expect(isConditionImmune2024).not.toHaveBeenCalled();
            expect(result.payload.description).toContain(
                'Shared Moonlight: Goblin also gains Advantage on their next attack roll.'
            );
        });
    });

    describe('extended flag', () => {
        it('clearExtendedFlag resets the latch to false', () => {
            clearExtendedFlag(PLAYER_NAME, CAMPAIGN_NAME);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                PLAYER_NAME,
                '_teleportExtendedUsed',
                false,
                CAMPAIGN_NAME,
            );
        });

        it.each([
            [false, 'a used latch', true],
            [true, 'an unset latch', null],
            [true, 'a cleared latch', false],
        ])('isExtendedAvailable is %s when %s', (expected, _label, flag) => {
            getRuntimeValue.mockReturnValue(flag);
            expect(isExtendedAvailable(PLAYER_NAME, CAMPAIGN_NAME)).toBe(expected);
        });
    });

    describe('§8.1 teleport token-move seam', () => {
        it.each([
            ['a resolved combat target', { target: { name: 'Goblin' } }, 'Goblin'],
            ['no selected target (degrades to a null anchor)', { target: null }, null],
        ])('passes the exact 5-field seam args when the lane has %s', async (_label, resolved, anchorName) => {
            resolveTarget.mockResolvedValue(resolved);

            await confirmTeleport(makeAction(), makePlayerStats(), CAMPAIGN_NAME, false);

            expect(applyTeleportTokenMove).toHaveBeenCalledWith({
                campaignName: CAMPAIGN_NAME,
                mapName: null,
                creatureName: PLAYER_NAME,
                anchorName,
                maxFeet: 60,
            });
        });

        it('seam OFF leaves the legacy prose byte-identical and logs one no-move cast row', async () => {
            applyTeleportTokenMove.mockResolvedValue({ moved: false, reason: 'no-target-selected' });
            const result = await confirmTeleport(makeAction(), makePlayerStats(), CAMPAIGN_NAME, false);

            expect(result.payload.description).toBe(
                'Shadow of Moil: Teleported 60 ft to an unoccupied space you can see.'
            );
            // Every-automation-logs regression (run2#1795): the moved:false
            // face must still leave a campaign log trace — exactly one row,
            // never a second token-move row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'automation',
                characterName: PLAYER_NAME,
                automationType: 'teleport_no_token_move',
                name: 'Shadow of Moil',
                description: 'Shadow of Moil: teleport resolved without token movement (no-target-selected).',
                timestamp: FROZEN_NOW,
            });
        });

        it('moved:false with a consumed slot still logs the cast row and the slot write is unchanged', async () => {
            applyTeleportTokenMove.mockResolvedValue({ moved: false, reason: 'token-moving-off' });
            getRuntimeValue.mockImplementation((_name, key) =>
                key === 'spell_slots_level_3' ? 2 : null
            );
            const stats = makePlayerStats({ spellAbilities: { spell_slots_level_3: 3 } });

            await confirmTeleport(makeAction(), stats, CAMPAIGN_NAME, false, 3);

            expect(writesFor('spell_slots_level_3')).toEqual([
                [PLAYER_NAME, 'spell_slots_level_3', 1, CAMPAIGN_NAME],
            ]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'automation',
                characterName: PLAYER_NAME,
                automationType: 'teleport_no_token_move',
                name: 'Shadow of Moil',
                description: 'Shadow of Moil: teleport resolved without token movement (token-moving-off).',
                timestamp: FROZEN_NOW,
            });
        });

        it('seam ON appends rounded coordinates to the prose and logs a full-shape token-move row', async () => {
            applyTeleportTokenMove.mockResolvedValue({
                moved: true,
                from: { gridX: 4, gridY: 4 },
                to: { gridX: 6, gridY: 2 },
                distanceFeet: 19.6,
            });
            const result = await confirmTeleport(makeAction(), makePlayerStats(), CAMPAIGN_NAME, false);

            expect(result.payload.description).toBe(
                'Shadow of Moil: Teleported 60 ft to an unoccupied space you can see. Token moved (4,4) → (6,2) — 20 ft.'
            );
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'automation',
                characterName: PLAYER_NAME,
                automationType: 'teleport_token_move',
                name: 'Shadow of Moil',
                description: 'Shadow of Moil: token relocated (4,4) → (6,2) within 60 ft.',
                timestamp: FROZEN_NOW,
            });
        });
    });
});
