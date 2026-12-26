// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// createEffectAdderHandlers base lane: GM add-effect tab dispatch (effects/
// conditions/concentration), the canonical early-return guard, exact te append
// bytes, per-tab log shapes, unknown-tab fall-through semantics, the #8A
// enforcement-bucket census family, and the away-row presence gate.
//
// The eight #8A enforcement-bucket twins (barkskin, warding_bond,
// protection_from_evil_and_good, dodge, death_ward, protection_from_poison,
// aura_of_life, aura_of_purity) are ONE table-driven family — "effects tab -
// enforcement-bucket routing (#8A family)" below. Per-twin differences (buff
// bytes, write channel, te-row retention) are table rows, not separate
// describes; adding a sibling effect means adding a table row. wind_walk is
// deliberately NOT in the family — its cast lane writes three channels
// (activeBuffs + windWalkForm + te row) behind a revert machine; not a clean
// twin (held for a separate owner ruling).
//
// Lane owners cited, never duplicated here:
// - te registry definitions/completeness → services/combat/conditions/
//   targetEffectDefinitions.test.js (getEffectDefinition golden-once, #820).
//   The GM add UI reads that registry.
// - CLA-315 falling-chip delegate → createEffectAdderHandlers.falling.test.js
//   (#838): exact produceFallDamage payload, zero persistence, modal closes.
//   That file also pins the MINIMAL te entry bytes [{ target, effect }], so
//   the omitted-optional-fields case is NOT re-run here — only the
//   present-field branches are. Its dodge witness pins the same fixed bytes
//   from the producer-boundary angle.
// - #8A enforcement-side consumption of the bucket bytes →
//   targetAcComputation.test.js (barkskin AC floor),
//   loggedDiceRollUtils.warding-bond.test.js (warding_bond AC fold), the
//   saveProcessing saveBonus fold + pfeg-charm-immunity lanes,
//   saveRollAdvantage.test.js (dodge DEX-adv + PfP poison-save folds),
//   deathWardService.test.js (0-HP intercept keys name+effect),
//   handlePlayerSaveDamage.targetEffects.test.js (PfP buff gate),
//   applyDamage.buffs.test.js (addBuffResistances resistanceTypes merge).
// - Suppression NOTICE rendering → EffectAdder.suppression-notice.test.jsx
//   (that lane cites THIS file as the dispatch owner: args threaded, zero
//   writes, modal stays open, refusal detail returned).
// - Modal-open away gate → Initiative.effectAdder-away-gate.test.jsx (its
//   write-side half for all three tabs is delegated here, "away target
//   refusal" below).
// - addCondition internals → conditionSaveService tests; addConcentration
//   internals → concentrationService tests; aura immunity computation →
//   auraConditionImmunity tests.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEffectAdderHandlers } from './createEffectAdderHandlers.js';
import * as conditionSaveService from '../../services/combat/conditions/conditionSaveService.js';
import * as concentrationService from '../../services/combat/concentration/concentrationService.js';
import * as combatLoggingService from '../../services/encounters/combatLoggingService.js';
import * as useRuntimeState from '../../hooks/runtime/useRuntimeState.js';
import storage from '../../services/ui/storage.js';
import { cloneDeep } from 'lodash';

vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    // writeTargetEffectsBucket imports deleteRuntimeKey (empty-bucket evict);
    // mocked so the module surface stays honest instead of TypeError-ing on a
    // missing export if a future case ever writes an empty bucket.
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn().mockResolvedValue({ immunities: [], immunitySources: {} }),
}));

describe('createEffectAdderHandlers', () => {
    let handlers;
    let campaignName;
    let characters;
    let combatSummary;
    let setEffectAdderTarget;
    let setCombatSummary;

    const mockCombatSummary = {
        round: 1,
        creatures: [
            { name: 'Alice', type: 'player', computedStats: { hitPoints: 20 } },
            { name: 'Bob', type: 'player', computedStats: { hitPoints: 15 } },
            { name: 'Goblin', type: 'npc' },
        ],
    };

    const buffsFor = (target, buffs) => (key, prop, campaign) =>
        key === target && prop === 'activeBuffs' && campaign === campaignName ? buffs : null;

    beforeEach(() => {
        vi.clearAllMocks(); // clears calls but NOT implementations/returnValues —
        // reset the ones tests override below so an override never leaks across tests.
        vi.mocked(conditionSaveService.addCondition).mockReturnValue(undefined);
        vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue(undefined);
        campaignName = 'test-campaign';
        characters = [
            { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20 } },
            { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15 } },
        ];
        combatSummary = cloneDeep(mockCombatSummary);
        setEffectAdderTarget = vi.fn();
        setCombatSummary = vi.fn();

        handlers = createEffectAdderHandlers({
            campaignName,
            characters,
            combatSummary,
            setEffectAdderTarget,
            setCombatSummary,
        });
    });

    describe('early return - no combatSummary', () => {
        it('returns early without side effects when combatSummary is null or undefined', () => {
            [null, undefined].forEach((cs) => {
                const handlersNoCs = createEffectAdderHandlers({
                    campaignName,
                    characters,
                    combatSummary: cs,
                    setEffectAdderTarget,
                    setCombatSummary,
                });

                handlersNoCs.handleApplyEffect('conditions', { conditionKey: 'blinded', target: 'Alice' });
                expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
                expect(storage.set).not.toHaveBeenCalled();
                expect(setCombatSummary).not.toHaveBeenCalled();
                expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
                expect(setEffectAdderTarget).not.toHaveBeenCalled();
                expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            });
        });

        it('proceeds with empty object combatSummary (truthy but no creatures)', () => {
            const handlersEmpty = createEffectAdderHandlers({
                campaignName,
                characters,
                combatSummary: {},
                setEffectAdderTarget,
                setCombatSummary,
            });

            handlersEmpty.handleApplyEffect('concentration', { spellName: 'Shield', target: 'Alice' });
            expect(concentrationService.addConcentration).toHaveBeenCalled();
            expect(storage.set).toHaveBeenCalledWith('combatSummary', {}, 'test-campaign');
        });
    });

    describe('conditions tab', () => {
        it.each([
            {
                name: 'full dc and ability',
                data: { conditionKey: 'blinded', target: 'Alice', dc: 15, ability: 'wis' },
                playerStats: expect.objectContaining({ hitPoints: 20 }),
            },
            {
                name: 'dc and ability omitted pass through as undefined',
                data: { conditionKey: 'blinded', target: 'Alice' },
                playerStats: expect.objectContaining({ hitPoints: 20 }),
            },
            {
                name: 'target absent from characters receives undefined playerStats',
                data: { conditionKey: 'blinded', target: 'Goblin', dc: 10, ability: 'con' },
                playerStats: undefined,
            },
        ])('delegates to addCondition, persists, logs, and clears target — $name', async ({ data, playerStats }) => {
            await handlers.handleApplyEffect('conditions', data);

            expect(conditionSaveService.addCondition).toHaveBeenCalledWith(
                expect.objectContaining({
                    combatSummary,
                    creatureName: data.target,
                    conditionDef: expect.objectContaining({ key: 'blinded' }),
                    dc: data.dc,
                    ability: data.ability,
                    getRuntimeValue: useRuntimeState.getRuntimeValue,
                    setRuntimeValue: useRuntimeState.setRuntimeValue,
                    campaignName: 'test-campaign',
                    playerStats,
                }),
            );
            expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, 'test-campaign');
            expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'applied',
                creatureName: data.target,
                conditionLabel: 'Blinded',
                dc: data.dc,
                ability: data.ability,
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('resolves a shortened board target to the full roster name and carries its stats', async () => {
            // Board row is 'Grizzla'; the roster entry is 'Grizzla the Shaved', so only
            // the startsWith(target + ' ') branch can thread its stats to addCondition.
            characters.push({ name: 'Grizzla the Shaved', computedStats: { hitPoints: 25 } });
            const cs = cloneDeep(mockCombatSummary);
            cs.creatures.push({ name: 'Grizzla', type: 'npc' });

            const handlersAlt = createEffectAdderHandlers({
                campaignName,
                characters,
                combatSummary: cs,
                setEffectAdderTarget,
                setCombatSummary,
            });

            await handlersAlt.handleApplyEffect('conditions', { conditionKey: 'blinded', target: 'Grizzla', dc: 10, ability: 'con' });

            expect(conditionSaveService.addCondition).toHaveBeenCalledWith(
                expect.objectContaining({
                    combatSummary: cs,
                    creatureName: 'Grizzla',
                    dc: 10,
                    ability: 'con',
                    campaignName: 'test-campaign',
                    playerStats: expect.objectContaining({ hitPoints: 25 }),
                }),
            );
        });

        it('unknown condition key is rejected with zero side effects', async () => {
            await handlers.handleApplyEffect('conditions', { conditionKey: 'nonexistent', target: 'Alice', dc: 10, ability: 'con' });

            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setCombatSummary).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            expect(setEffectAdderTarget).not.toHaveBeenCalled();
        });

        it.each([
            { name: 'the immunity source rides back', addResult: { suppressed: true, immunitySource: 'Aura of Courage from Alice' }, expectedSource: 'Aura of Courage from Alice' },
            { name: 'a missing immunity source falls back to the generic label', addResult: { suppressed: true }, expectedSource: 'condition immunity' },
        ])('CLA-019: suppressed addCondition ($name) — zero writes, modal stays open, refusal returned to EffectAdder', async ({ addResult, expectedSource }) => {
            vi.mocked(conditionSaveService.addCondition).mockReturnValue(addResult);

            const outcome = await handlers.handleApplyEffect('conditions', { conditionKey: 'frightened', target: 'Alice', dc: 12, ability: 'wis' });

            // immunity data is threaded to addCondition, which owns the suppression decision
            expect(conditionSaveService.addCondition).toHaveBeenCalledWith(
                expect.objectContaining({ auraImmunities: [], auraImmunitySources: {} }),
            );
            expect(storage.set).not.toHaveBeenCalled();
            expect(setCombatSummary).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // refusal must be visible: the target is NOT cleared (modal stays open) and
            // the condition label + immunity source ride back to EffectAdder's inline notice
            expect(setEffectAdderTarget).not.toHaveBeenCalled();
            expect(outcome).toEqual({ suppressed: true, conditionLabel: 'Frightened', immunitySource: expectedSource });
        });
    });

    describe('effects tab', () => {
        it.each([
            {
                name: 'every optional field maps onto the entry',
                data: { target: 'Alice', effectKey: 'goad', source: 'Bob', value: 5, ability: 'str', dc: 15, notes: 'GM note' },
                entry: { target: 'Alice', effect: 'goad', source: 'Bob', value: 5, ability: 'str', saveDc: 15, saveAbility: 'str', notes: 'GM note' },
                logLabel: 'Goad',
            },
            {
                // improve leaked-saveAbility (2026-11-19): the old `|| 'wis'`
                // fabrication is retired — a dc with no chosen ability persists
                // saveDc ONLY (definitions like Grease (Zone) never ask for one).
                name: 'dc without ability persists no saveAbility',
                data: { target: 'Alice', effectKey: 'goad', dc: 12 },
                entry: { target: 'Alice', effect: 'goad', saveDc: 12 },
                logLabel: 'Goad',
            },
            {
                // Ability-bearing payloads stamp ability AND saveAbility with the
                // chosen value (and keep working without a dc).
                name: 'ability stamps ability + saveAbility, dc optional',
                data: { target: 'Alice', effectKey: 'goad', ability: 'dex' },
                entry: { target: 'Alice', effect: 'goad', ability: 'dex', saveAbility: 'dex' },
                logLabel: 'Goad',
            },
            {
                // FT 2026-11-09: an UNREGISTERED key still persists and logs —
                // the audit row falls back to the raw key (def?.label || key),
                // byte-agreeing with the badge-× removal lane.
                name: 'unregistered key logs the raw key as label',
                data: { target: 'Alice', effectKey: 'homebrew_zone', source: 'GM' },
                entry: { target: 'Alice', effect: 'homebrew_zone', source: 'GM' },
                logLabel: 'homebrew_zone',
            },
        ])('appends the exact te entry bytes — $name', ({ data, entry, logLabel }) => {
            handlers.handleApplyEffect('effects', data);

            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [entry],
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: logLabel,
                dc: data.dc,
                ability: data.ability,
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('replaces the te matching target+effect, preserving the others in order', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue([
                { target: 'Alice', effect: 'goad', source: 'Old Source' },
                { target: 'Bob', effect: 'goad', source: 'Bob' },
            ]);

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'goad', source: 'New Source' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [
                    { target: 'Bob', effect: 'goad', source: 'Bob' },
                    { target: 'Alice', effect: 'goad', source: 'New Source' },
                ],
                'test-campaign',
            );
        });
    });

    // #8A family (owner ruling SESSION 29 handoff :2095 + fixpass#900/#902/#905
    // census): these eight registry effects enforce from the TARGET's
    // activeBuffs — every enforcement leg (AC floor, saves fold, resistance
    // merge, 0-HP intercept, attacker-disadvantage folds) reads the bucket, so
    // a display-only te row enforced NOTHING. The manual-add door mirrors each
    // cast lane's buff shape MINUS duration (no-fallback law B5-13 never
    // fabricates a clock). Per-twin differences live in the table:
    // - buff bytes (e.g. warding_bond's 13-type resistance set + acBonus/
    //   saveBonus; PfP/auras' enforcement marker pairs),
    // - writeChannel: 'buff' = setRuntimeValue(target,'activeBuffs',…);
    //   'merged' = ONE setRuntimeObject (PfE&G's buff + warded-types pair,
    //   SP-094 single-write discipline),
    // - keepsTeRow: the badge spec is te-driven (findDirect) for
    //   PfE&G/PfP/aura_of_life/aura_of_purity, so the cast-lane te row stays
    //   (no badge = no × leg); barkskin/warding_bond/dodge/death_ward badges
    //   are buff-driven → the te lane is retired for them.
    // Re-application is a NO-OP for every twin: an existing cast buff already
    // enforces, and replacing it would orphan its expiry clock.
    const ENFORCEMENT_BUCKET_EFFECTS = [
        {
            effectKey: 'barkskin',
            logLabel: 'Barkskin',
            buff: { name: 'Barkskin', effect: 'barkskin' },
            writeChannel: 'buff',
            keepsTeRow: false,
        },
        {
            effectKey: 'warding_bond',
            logLabel: 'Warding Bond',
            buff: {
                name: 'Warding Bond',
                effect: 'warding_bond',
                resistanceTypes: [
                    'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
                    'piercing', 'poison', 'slashing', 'thunder',
                    'necrotic', 'psychic', 'radiant',
                ],
                acBonus: 1,
                saveBonus: 1,
            },
            writeChannel: 'buff',
            keepsTeRow: false,
        },
        {
            effectKey: 'protection_from_evil_and_good',
            logLabel: 'Protection from Evil and Good',
            buff: { name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good' },
            writeChannel: 'merged',
            mergedKeys: { protectionFromEvilAndGoodWardedTypes: ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'] },
            keepsTeRow: true,
        },
        {
            effectKey: 'dodge',
            logLabel: 'Disadvantage on attacks',
            buff: { name: 'Dodge', effect: 'dodge' },
            writeChannel: 'buff',
            keepsTeRow: false,
        },
        {
            effectKey: 'death_ward',
            logLabel: 'Death Ward',
            buff: { name: 'Death Ward', effect: 'death_ward' },
            writeChannel: 'buff',
            keepsTeRow: false,
        },
        {
            effectKey: 'protection_from_poison',
            logLabel: 'Protection from Poison',
            buff: {
                name: 'Protection from Poison',
                effect: 'protection_from_poison',
                resistanceTypes: ['Poison'],
                saveAdvantageTypes: ['poisoned'],
            },
            writeChannel: 'buff',
            keepsTeRow: true,
        },
        {
            effectKey: 'aura_of_life',
            logLabel: 'Aura of Life',
            buff: { name: 'Aura of Life', effect: 'aura_of_life', resistanceTypes: ['Necrotic'] },
            writeChannel: 'buff',
            keepsTeRow: true,
        },
        {
            effectKey: 'aura_of_purity',
            logLabel: 'Aura of Purity',
            buff: { name: 'Aura of Purity', effect: 'aura_of_purity', resistanceTypes: ['Poison'] },
            writeChannel: 'buff',
            keepsTeRow: true,
        },
    ];

    describe('effects tab - enforcement-bucket routing (#8A family)', () => {
        it.each(ENFORCEMENT_BUCKET_EFFECTS)(
            'manual add routes $effectKey to the enforcement bucket — cast-lane buff shape minus duration, sourceCharacter only when chosen',
            ({ effectKey, logLabel, buff, writeChannel, mergedKeys, keepsTeRow }) => {
                const assertBucketWrite = (sourced) => {
                    const buffs = [sourced ? { ...buff, sourceCharacter: 'Bob' } : { ...buff }];
                    if (writeChannel === 'merged') {
                        expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
                            'Alice',
                            { activeBuffs: buffs, ...mergedKeys },
                            'test-campaign',
                        );
                    } else {
                        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                            'Alice',
                            'activeBuffs',
                            buffs,
                            'test-campaign',
                        );
                    }
                    if (keepsTeRow) {
                        // the badge/× leg — the cast lane's te row (minus duration)
                        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                            'campaign',
                            'targetEffects',
                            [sourced ? { target: 'Alice', effect: effectKey, source: 'Bob' } : { target: 'Alice', effect: effectKey }],
                            'test-campaign',
                        );
                    } else {
                        // the display-only te lane is retired for this twin — neither leg runs
                        expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
                        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                            'campaign',
                            'targetEffects',
                            expect.anything(),
                            'test-campaign',
                        );
                    }
                };

                // pass 1 — the GM chose a source
                handlers.handleApplyEffect('effects', { target: 'Alice', effectKey, source: 'Bob' });
                assertBucketWrite(true);
                expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                    campaignName: 'test-campaign',
                    action: 'target-effect-applied',
                    creatureName: 'Alice',
                    conditionLabel: logLabel,
                });
                // the modal closes — the effect is in force
                expect(setEffectAdderTarget).toHaveBeenCalledWith(null);

                // pass 2 — no source: the sourceCharacter stamp is OMITTED (the
                // no-fallback law never fabricates one), everything else identical
                vi.clearAllMocks();
                handlers.handleApplyEffect('effects', { target: 'Alice', effectKey });
                assertBucketWrite(false);
            },
        );

        it.each(ENFORCEMENT_BUCKET_EFFECTS)(
            're-application is a no-op for $effectKey — an existing cast buff (even one carrying its clock) already enforces',
            ({ effectKey }) => {
                vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(
                    buffsFor('Alice', [{ name: 'Cast', effect: effectKey, duration: 'a clock', sourceCharacter: 'Caster' }]),
                );

                handlers.handleApplyEffect('effects', { target: 'Alice', effectKey, source: 'Bob' });

                expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
                expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
                // The modal still closes — the effect is already in force.
                expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
            },
        );
    });

    describe('concentration tab', () => {
        it.each([
            { name: 'buffs present without Rage', buffs: [{ name: 'Bless' }, { name: 'Heroism' }], data: { target: 'Alice', spellName: 'Shield', dc: 13 } },
            { name: 'buffs-store miss and omitted dc pass through as undefined', buffs: null, data: { target: 'Alice', spellName: 'Shield' } },
        ])('starts concentration, persists, logs, and clears target — $name', ({ buffs, data }) => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor(data.target, buffs));

            handlers.handleApplyEffect('concentration', data);

            expect(concentrationService.addConcentration).toHaveBeenCalledWith(
                combatSummary,
                data.target,
                data.spellName,
                data.dc,
            );
            expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, 'test-campaign');
            expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'concentration-started',
                creatureName: data.target,
                conditionLabel: `Concentration: ${data.spellName}`,
                dc: data.dc,
                ability: 'con',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('blocks concentration while raging: zero writes, zero logs, flag closes', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [{ name: 'Bless' }, { name: 'Rage' }]));

            handlers.handleApplyEffect('concentration', { target: 'Alice', spellName: 'Shield', dc: 13 });

            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setCombatSummary).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    describe('invalid tab', () => {
        it('does nothing for unknown tab and still clears effect adder target', () => {
            handlers.handleApplyEffect('unknownTab', { some: 'data' });

            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // Owner ruling 2026-11-10 (improve gate-away-condition-add): the manual door
    // never WRITES onto an AWAY row — honest refusal (zero writes, zero rows)
    // across every tab, including the stale-modal race (opened present, split
    // away before Apply). Since QA run CH 2026-12-09 the refusal is VISIBLE:
    // the modal stays open with an inline notice (return shape below).
    // Initiative.effectAdder-away-gate.test.jsx delegates the
    // write-side half for all three tabs here. Present targets keep the lanes
    // above byte-intact; the control below proves the gate does not over-block
    // the present row next door on the same mixed board, nor a target with no
    // board row at all (source law: only an EXPLICITLY-away row refuses).
    describe('away target refusal (presence gate)', () => {
        const awaySummary = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', computedStats: { hitPoints: 20 } },
                { name: 'Bo', type: 'player', away: true },
                { name: 'Goblin', type: 'npc' },
            ],
        };
        let awayHandlers;
        beforeEach(() => {
            awayHandlers = createEffectAdderHandlers({
                campaignName,
                characters,
                combatSummary: cloneDeep(awaySummary),
                setEffectAdderTarget,
                setCombatSummary,
            });
        });

        it.each([
            { name: 'conditions', tab: 'conditions', data: { target: 'Bo', conditionKey: 'blinded', dc: 10 } },
            { name: 'effects', tab: 'effects', data: { target: 'Bo', effectKey: 'goad' } },
            { name: 'concentration', tab: 'concentration', data: { target: 'Bo', spellName: 'Shield', dc: 13 } },
        ])('$name tab on an away target: zero writes, zero logs, visible refusal keeps the modal open', async ({ tab, data }) => {
            const outcome = await awayHandlers.handleApplyEffect(tab, data);

            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setCombatSummary).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // QA run CH 2026-12-09: the silent close became a visible refusal —
            // the flag is NOT cleared (modal stays open) and the outcome arms
            // EffectAdder's inline away notice.
            expect(setEffectAdderTarget).not.toHaveBeenCalled();
            expect(outcome).toEqual({ awayRefusal: true, targetName: 'Bo' });
        });

        it('control: a present holder next door AND a target with no board row both apply — only an explicit away row refuses', async () => {
            // 'Stranger' is in neither creatures nor characters: the gate's
            // `targetRow &&` leg skips it, so a cleared-board/roster-only target
            // keeps the normal apply lanes (source comment, 2026-11-10 ruling).
            await awayHandlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'goad' });
            await awayHandlers.handleApplyEffect('effects', { target: 'Stranger', effectKey: 'goad' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects', [{ target: 'Alice', effect: 'goad' }], 'test-campaign',
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign', 'targetEffects', [{ target: 'Stranger', effect: 'goad' }], 'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledTimes(2);
        });
    });

});