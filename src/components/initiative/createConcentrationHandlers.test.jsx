// @maintained-by-ai 2026-10-19
// Lane split for createConcentrationHandlers.js (this file is the CANONICAL base lane):
//  - THIS lane — handleRollConcentrationSave ONLY: no-op early returns, exact success/
//    failure persist-popup-log bytes, static concentration_breaker disadvantage incl.
//    resolveSaveMode breaker-over-advantage precedence, the #969/6.2 advantage
//    census as it.each rows: the unconditional concentration_saving_throws face
//    THREADS to the dice (advantage:true on the roll), the 2014
//    concentration_spell_damage token is NOT collected (the GM tracker is
//    trigger-agnostic — stop-collecting per the ruling), and non-advantage effects
//    are ignored, PLUS the #1066 te-based Holy Aura ward source (ledger #17
//    family extension — the census's te class, same ward the player/NPC lanes
//    collect). te-driven disadvantage is NOT here.
//  - createConcentrationHandlers-2.test.jsx — handleBreakConcentration payloads/counts + SP-114.
//  - createConcentrationHandlers.te-disadvantage.test.jsx — MA-0038 concentration_disadvantage
//    te face (addEntry attribution + `|| !!te` breaker); pinned OFF here via mocks so the
//    static-breaker / advantage contract is the only variable.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createConcentrationHandlers } from './createConcentrationHandlers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import storage from '../../services/ui/storage.js';
import {
    rollConcentrationSave,
    buildConcentrationPopup,
    cleanupConcentrationEffects,
} from '../../services/combat/concentration/concentrationService.js';
import { logConcentrationSave } from '../../services/encounters/combatLoggingService.js';
import { addEntry } from '../../services/ui/logService.js';
import { getActiveTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(),
    breakConcentration: vi.fn(),
    buildConcentrationPopup: vi.fn(),
    cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConcentrationSave: vi.fn(),
    logConditionEvent: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// MA-0038 te face is owned by .te-disadvantage.test.jsx — pinned off here so this
// lane only ever exercises the STATIC concentration_breaker breaker.
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', () => ({
    getActiveTargetEffect: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const POPUP = { type: 'concentration-popup-sentinel' };

describe('createConcentrationHandlers — handleRollConcentrationSave', () => {
    let combatSummary;
    let characters;
    let campaignNpcs;
    let setConditionPopup;
    let setCombatSummary;

    beforeEach(() => {
        vi.clearAllMocks();
        // #1066: the ward-source census pins below set per-test te implementations;
        // re-pin the registry reader to null each test so no implementation leaks
        // across tests (clearAllMocks clears calls, not implementations).
        getActiveTargetEffect.mockReset();
        getActiveTargetEffect.mockReturnValue(null);
        // Fresh fixtures per test (#771) — tests mutate these in place.
        combatSummary = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        };
        characters = [
            { name: 'Alice', saveModifiers: [], computedStats: {} },
            { name: 'Goblin', saveModifiers: [], computedStats: {} },
        ];
        campaignNpcs = [];
        setConditionPopup = vi.fn();
        setCombatSummary = vi.fn();
        // Determinism pins (#827): no lastAttack stored (covers the optional-chain
        // default for every non-breaker case), successful d20 result, popup sentinel
        // so setConditionPopup's payload has an identifiable consumer-visible value.
        getRuntimeValue.mockResolvedValue(null);
        rollConcentrationSave.mockResolvedValue({
            roll: 15, success: true, bonus: 2, bonusDetail: undefined,
            starryDragonFloor: false, displayRolls: [15],
        });
        buildConcentrationPopup.mockReturnValue(POPUP);
    });

    function createHandlers(overrides = {}) {
        return createConcentrationHandlers({
            combatSummary,
            campaignName: 'test-campaign',
            characters,
            campaignNpcs,
            mapName: 'test-map',
            setConditionPopup,
            setCombatSummary,
            ...overrides,
        });
    }

    function giveAliceConcentration() {
        combatSummary.creatures[0].concentration = { spell: 'Fireball', dc: 13 };
    }

    it('does nothing when combatSummary is null, the creature is unknown, or it holds no concentration', async () => {
        await createConcentrationHandlers({
            combatSummary: null,
            campaignName: 'test-campaign',
            characters,
            campaignNpcs,
            mapName: 'test-map',
            setConditionPopup,
            setCombatSummary,
        }).handleRollConcentrationSave('Alice');
        await createHandlers().handleRollConcentrationSave('NonExistent');
        await createHandlers().handleRollConcentrationSave('Alice'); // fixture Alice has no concentration

        expect(rollConcentrationSave).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(buildConcentrationPopup).not.toHaveBeenCalled();
        expect(setConditionPopup).not.toHaveBeenCalled();
        expect(logConcentrationSave).not.toHaveBeenCalled();
        expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('successful save: exact roll/persist/popup/log payloads, concentration preserved, no cleanup', async () => {
        giveAliceConcentration();

        await createHandlers().handleRollConcentrationSave('Alice');

        // lastAttack pinned null → disadvantage:false arm of the breaker (twins collapsed).
        expect(rollConcentrationSave).toHaveBeenCalledTimes(1);
        expect(rollConcentrationSave).toHaveBeenCalledWith({
            creature: { name: 'Alice', type: 'player', concentration: { spell: 'Fireball', dc: 13 } },
            concentration: { spell: 'Fireball', dc: 13 },
            characters,
            campaignNpcs,
            campaignName: 'test-campaign',
            mapName: 'test-map',
            getName: expect.any(Function),
            disadvantage: false,
            advantage: false,
        });
        expect(storage.set).toHaveBeenCalledTimes(1);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, 'test-campaign');
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
        expect(setCombatSummary).toHaveBeenCalledWith({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', concentration: { spell: 'Fireball', dc: 13 } },
                { name: 'Goblin', type: 'npc' },
            ],
        });
        expect(buildConcentrationPopup).toHaveBeenCalledWith({
            roll: 15, bonus: 2, bonusDetail: undefined, spellName: 'Fireball', dc: 13,
            success: true, starryDragonFloor: false, displayRolls: [15],
        });
        expect(setConditionPopup).toHaveBeenCalledWith(POPUP);
        expect(logConcentrationSave).toHaveBeenCalledTimes(1);
        expect(logConcentrationSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: 15, bonus: 2,
            bonusDetail: undefined, spellName: 'Fireball', dc: 13, success: true, mode: 'normal',
        });
        expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(combatSummary.creatures[0].concentration).toEqual({ spell: 'Fireball', dc: 13 });
    });

    it('failed save: clears concentration, persists, exact popup/log bytes, cleanup once', async () => {
        giveAliceConcentration();
        rollConcentrationSave.mockResolvedValue({
            roll: 5, success: false, bonus: 2, bonusDetail: undefined,
            starryDragonFloor: false, displayRolls: [5],
        });

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(combatSummary.creatures[0].concentration).toBeNull();
        expect(storage.set).toHaveBeenCalledTimes(1);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, 'test-campaign');
        expect(setCombatSummary).toHaveBeenCalledWith({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', concentration: null },
                { name: 'Goblin', type: 'npc' },
            ],
        });
        expect(buildConcentrationPopup).toHaveBeenCalledWith({
            roll: 5, bonus: 2, bonusDetail: undefined, spellName: 'Fireball', dc: 13,
            success: false, starryDragonFloor: false, displayRolls: [5],
        });
        expect(setConditionPopup).toHaveBeenCalledWith(POPUP);
        expect(logConcentrationSave).toHaveBeenCalledTimes(1);
        expect(logConcentrationSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: 5, bonus: 2,
            bonusDetail: undefined, spellName: 'Fireball', dc: 13, success: false, mode: 'normal',
        });
        expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(1);
        expect(cleanupConcentrationEffects).toHaveBeenCalledWith('Alice', 'Fireball', 'test-campaign');
        expect(addEntry).not.toHaveBeenCalled();
    });

    // resolveSaveMode precedence owner (#834): static concentration_breaker on the
    // last attacker outranks the roller's own advantage sources; the static breaker
    // never writes a te attribution entry (that is MA-0038-only, te lane).
    // #969/6.2 census doctrine (saveRollAdvantage.js computeSaveAdvantage): an
    // effective disadvantage cancels the passive advantage sources — the dice
    // carry disadvantage ONLY (advantage:false), never both.
    it('static concentration_breaker on last attacker: disadvantage:true beats roller advantage, mode disadvantage, no te attribution', async () => {
        giveAliceConcentration();
        getRuntimeValue.mockImplementation((_scope, key) =>
            key === 'lastAttack' ? { attackerName: 'Goblin' } : null);
        characters[1].saveModifiers = [
            { condition: 'concentration_breaker', effect: 'disadvantage', source: 'Goblin' },
        ];
        characters[0].saveModifiers = [
            { source: 'Bard', target: 'concentration_saving_throws', condition: 'bless', effect: 'advantage' },
        ];

        await createHandlers().handleRollConcentrationSave('Alice');

        expect(rollConcentrationSave).toHaveBeenCalledTimes(1);
        expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: true, advantage: false }));
        expect(logConcentrationSave).toHaveBeenCalledTimes(1);
        expect(logConcentrationSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: 15, bonus: 2,
            bonusDetail: undefined, spellName: 'Fireball', dc: 13, success: true, mode: 'disadvantage',
        });
        expect(addEntry).not.toHaveBeenCalled();
    });

    // #969/6.2 (owner ruling 2026-12-21): the advantage census as threaded. The
    // unconditional concentration_saving_throws face reaches the DICE; the 2014
    // concentration_spell_damage token is NOT collected in this trigger-agnostic
    // lane (stop-collecting — no damage-trigger context exists on the GM tracker
    // roll); non-advantage effects never count as advantage sources.
    describe('advantage-source census (#969/6.2 threading)', () => {
        it.each([
            {
                name: 'concentration_saving_throws modifier (2024 War Caster face) threads to the dice',
                saveModifiers: [{ source: 'Bard', target: 'concentration_saving_throws', condition: 'bless', effect: 'advantage' }],
                mode: 'advantage',
                advantage: true,
            },
            {
                name: '2014 Constitution concentration_spell_damage token NOT collected — tracker cannot represent damage-triggered',
                saveModifiers: [{ source: 'Paladin', target: 'saving_throw', condition: 'concentration_spell_damage', effect: 'advantage', abilities: ['Constitution'] }],
                mode: 'normal',
                advantage: false,
            },
            {
                name: 'non-advantage concentration_saving_throws effect ignored',
                saveModifiers: [{ source: 'Bard', target: 'concentration_saving_throws', condition: 'bless', effect: 'disadvantage' }],
                mode: 'normal',
                advantage: false,
            },
            {
                name: 'missing saveModifiers defaults to normal',
                saveModifiers: undefined,
                mode: 'normal',
                advantage: false,
            },
        ])('$name → mode: $mode, dice advantage: $advantage', async ({ saveModifiers, mode, advantage }) => {
            giveAliceConcentration();
            characters[0].saveModifiers = saveModifiers;

            await createHandlers().handleRollConcentrationSave('Alice');

            expect(rollConcentrationSave).toHaveBeenCalledTimes(1);
            expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage }));
            expect(logConcentrationSave).toHaveBeenCalledTimes(1);
            expect(logConcentrationSave).toHaveBeenCalledWith({
                campaignName: 'test-campaign', creatureName: 'Alice', roll: 15, bonus: 2,
                bonusDetail: undefined, spellName: 'Fireball', dc: 13, success: true, mode,
            });
        });
    });

    // #1066 (ledger #17 family extension, owner ruling 2026-12-21 BOOK: the ward
    // protects EVERY warded creature): the census ALSO collects the TE-BASED
    // Holy Aura ward source — the IDENTICAL te class #1030 added to the NPC
    // damage leg (applyDamage.js collectConcentrationAdvantageSources). The
    // reader is getActiveTargetEffect (target+effect match — the same match the
    // player-lane getHolyAuraSaveAdvantage performs); unlike the saveModifiers
    // faces this one is LIVE for non-player holders today (applyHolyAura
    // registers holy_aura for EVERY chosen target).
    describe('te-based ward source census (#1066, ledger #17 family extension)', () => {
        it("Holy-Aura-warded roller with NO saveModifiers: the ward's advantage threads to the dice (te-based source, mode advantage, no extra log row)", async () => {
            giveAliceConcentration();
            // THE ruling face: a warded creature typically carries no saveModifiers
            // rows — the te check must run WITHOUT them (the #17 early-return fix).
            characters[0].saveModifiers = undefined;
            getActiveTargetEffect.mockImplementation((_campaign, name, key) =>
                (name === 'Alice' && key === 'holy_aura') ? { target: 'Alice', effect: 'holy_aura', source: 'Cleric' } : null);

            await createHandlers().handleRollConcentrationSave('Alice');

            expect(getActiveTargetEffect).toHaveBeenCalledWith('test-campaign', 'Alice', 'holy_aura');
            expect(rollConcentrationSave).toHaveBeenCalledTimes(1);
            expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: true }));
            expect(logConcentrationSave).toHaveBeenCalledTimes(1);
            expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'advantage' }));
            // Log honesty: the census stamps NO second row (the applyHolyAura
            // producer owns its own attribution line elsewhere).
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('holy_aura te on ANOTHER creature: the reader target match holds — no advantage', async () => {
            giveAliceConcentration();
            getActiveTargetEffect.mockImplementation((_campaign, name, key) =>
                (name === 'Goblin' && key === 'holy_aura') ? { target: 'Goblin', effect: 'holy_aura', source: 'Cleric' } : null);

            await createHandlers().handleRollConcentrationSave('Alice');

            expect(rollConcentrationSave).toHaveBeenCalledTimes(1);
            expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: false, advantage: false }));
            expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'normal' }));
        });

        it("ward advantage + static breaker: the effective disadvantage CANCELS the ward source (#834 precedence) — mode disadvantage", async () => {
            giveAliceConcentration();
            getRuntimeValue.mockImplementation((_scope, key) =>
                key === 'lastAttack' ? { attackerName: 'Goblin' } : null);
            characters[1].saveModifiers = [
                { condition: 'concentration_breaker', effect: 'disadvantage', source: 'Goblin' },
            ];
            getActiveTargetEffect.mockImplementation((_campaign, name, key) =>
                (name === 'Alice' && key === 'holy_aura') ? { target: 'Alice', effect: 'holy_aura', source: 'Cleric' } : null);

            await createHandlers().handleRollConcentrationSave('Alice');

            // Disadvantage wins: the dice carry disadvantage ONLY — the ward's
            // advantage stays false, the same precedence the saveModifiers faces hold.
            expect(rollConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ disadvantage: true, advantage: false }));
            expect(logConcentrationSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'disadvantage' }));
        });
    });
});
