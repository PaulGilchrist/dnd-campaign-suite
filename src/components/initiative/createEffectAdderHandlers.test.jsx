// @maintained-by-ai 2026-12-13
// createEffectAdderHandlers base lane: GM add-effect tab dispatch (effects/conditions/
// concentration), the canonical early-return guard battery, exact te append bytes,
// per-tab log shapes, unknown-tab fall-through semantics, and the away-row presence gate.
//
// Lane owners cited, never duplicated here:
// - te registry definitions/completeness → services/combat/conditions/targetEffectDefinitions.test.js
//   (getEffectDefinition golden-once, #820). GM add UI reads that registry.
// - CLA-315 falling-chip delegate → createEffectAdderHandlers.falling.test.js (#838):
//   exact produceFallDamage payload, zero persistence, modal closes. That file also pins
//   the MINIMAL te entry bytes [{ target, effect }] (:89-98 there), so the omitted-
//   optional-fields case is NOT re-run here — only the present-field branches are.
// - Suppression NOTICE rendering → EffectAdder.suppression-notice.test.jsx (that lane
//   cites THIS file as the dispatch owner: args threaded, zero writes, modal stays
//   open, refusal detail returned).
// - Modal-open away gate → Initiative.effectAdder-away-gate.test.jsx (its write-side
//   half for all three tabs is delegated here, "away target refusal" below).
// - addCondition internals → conditionSaveService tests; addConcentration internals →
//   concentrationService tests; aura immunity computation → auraConditionImmunity tests.
//
// Old-line → current test map (pre-consolidation citations resolve here):
//   :73  null/undefined combatSummary guard battery        → KEPT BYTE-INTACT (#838 cites it;
//          returns before tab dispatch, so the falling producer is unreachable without a cs)
//   :94  truthy-but-empty combatSummary proceeds          → "truthy-but-empty ... proceeds"
//   :121 conditions success payload + :208 default dc/ability → it.each "full payload per shape"
//   :180 target absent from characters                     → folded into that it.each (playerStats undefined)
//   :150 suffix target match in characters                 → "resolves a shortened board target"
//          (rewritten 2026-11-28: the old test passed via the exact-match branch and never
//          exercised startsWith; now the board name is a strict prefix of the roster name)
//   :198 unknown condition key rejected                    → "unknown condition key ... zero side effects"
//   (new) CLA-019 suppressed addCondition → it.each "suppressed addCondition"
//          (2 cases: immunitySource rides back / missing → generic fallback):
//          aura args threaded, no writes, modal stays open, refusal detail returned
//   :233 effects all optional fields + :303 log shape    → it.each "exact te entry bytes" (full + honest saves
//          + unregistered key logs the raw key via the def?.label || key fallback)
//   :272 effects minimal fields                           → CUT, covered by falling.test.js :89-98
//   :285 dedupe/re-append existing te                     → "replaces the matching te" (exact array bytes)
//   :331 concentration success + :371 non-Rage buffs + :385 null/[] buffs + :399 default dc
//          → it.each "starts concentration" (2 cases: the null/[]/non-Rage-buff trio all
//             hit the one Array.isArray branch in isRaging, so it is covered once)
//   :354 Rage block + :411 suffix-target Rage block       → "blocks concentration while raging"
//          (suffix variant CUT: isRaging keys getRuntimeValue on data.target with zero
//           name matching — the identical code path under a longer string)
//   :427 unknown tab clears target, does nothing          → kept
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
