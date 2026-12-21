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
// - Barkskin enforcement-bucket routing (#8A, owner ruling SESSION 29 :2095) → "effects
//   tab - barkskin enforcement-bucket routing" below: the manual add writes the cast-lane
//   buff shape into the target's activeBuffs (the ONLY channel the AC-floor resolver and
//   the display lanes read) instead of a display-only te row. The enforcement-side
//   consumption of the source-less bytes is pinned in targetAcComputation.test.js (#8A).
// - #8A Class-C siblings (fixpass#900) → "effects tab - warding_bond enforcement-bucket
//   routing" + "effects tab - protection_from_evil_and_good enforcement-bucket routing"
//   below: same routing, per-sibling cast-lane shapes (warding_bond's target-side buff
//   with acBonus/saveBonus/resistanceTypes×13; PfE&G's buff + warded-types merged write
//   + badge te row). Enforcement-side consumption of the bucket bytes is pinned in
//   loggedDiceRollUtils.warding-bond.test.js (AC fold) + the saveProcessing saveBonus
//   fold lane + saveProcessing.pfeg-charm-immunity.test.js (immunity gate reads the
//   buff + warded-types pair).
// - #8A Class-C census twins (fixpass#902) → the dodge / death_ward /
//   protection_from_poison enforcement-bucket routing blocks below: same routing,
//   per-twin cast-lane shapes (dodge's buff-only mirror of the toggleBuff lane,
//   name 'Dodge'; death_ward's buff-only mirror of applyDeathWard; PfP's buff
//   carrying the enforcement marker pair resistanceTypes ['Poison'] +
//   saveAdvantageTypes ['poisoned'] PLUS the badge te row — the PfE&G shape, the
//   badge spec being te-driven). Enforcement-side consumption of the bucket
//   bytes is pinned in saveRollAdvantage.test.js (the dodge DEX-adv + the PfP
//   poison-save folds) + deathWardService.test.js (the 0-HP intercept keys
//   name+effect) + handlePlayerSaveDamage.targetEffects.test.js (the PfP buff
//   gate). The falling file's dodge witness (createEffectAdderHandlers.falling
//   .test.js) pins the same fixed bytes from the producer-boundary angle.
// - #8A Class-C census twins, second wave (fixpass#905) → the aura_of_life /
//   aura_of_purity enforcement-bucket routing blocks below: same routing,
//   per-twin cast-lane shapes (both buff-only resistance markers — aura_of_life's
//   resistanceTypes ['Necrotic'], aura_of_purity's authored-default ['Poison'] —
//   PLUS the badge te row, the #905 PfP shape, the badge spec being te-driven).
//   Enforcement-side consumption of the bucket bytes is pinned in
//   applyDamage.buffs.test.js (the addBuffResistances resistanceTypes merge).
//   wind_walk is deliberately NOT here — its cast lane writes three channels
//   (activeBuffs + windWalkForm + te row) behind a revert machine; not a clean
//   twin (held for a separate owner ruling).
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
    setRuntimeObject: vi.fn(),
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

    // #8A (owner ruling, SESSION 29 handoff :2095): barkskin is the one registry
    // effect whose enforcement lives in the target's activeBuffs bucket — the
    // manual-add routes it there instead of writing a display-only te row.
    describe('effects tab - barkskin enforcement-bucket routing (#8A)', () => {
        it('writes the cast-lane buff shape into the target activeBuffs bucket — zero te reads or writes', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'barkskin', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Bob' }],
                'test-campaign',
            );
            // The display-only te lane is retired for barkskin — neither leg runs.
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                expect.anything(),
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Barkskin',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'barkskin' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Barkskin', effect: 'barkskin' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing barkskin buff (even a cast one carrying a duration) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Barkskin', effect: 'barkskin', duration: 'Up to 1 hour', sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'barkskin', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // #8A Class-C sibling (fixpass#900): warding_bond enforces from the target's
    // activeBuffs — the AC fold (getWardingBondAcBonus), the saves fold
    // (resolveWardingBondSaveBonus), the resistance fold (addBuffResistances),
    // the damage-share leg (applyWardingBond reads the TARGET buff's
    // sourceCharacter), and the badge (the spec finds the buff) all read the
    // bucket; a manual-add te row enforced AND displayed nothing. The
    // enforcement-side consumption of the target-side bytes is pinned in
    // loggedDiceRollUtils.warding-bond.test.js + the saveProcessing saveBonus
    // fold lane + applyDamage.buffs.test.js (resistance merge).
    describe('effects tab - warding_bond enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane target-side buff shape into the target activeBuffs bucket — zero te reads or writes', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'warding_bond', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Warding Bond',
                    effect: 'warding_bond',
                    resistanceTypes: [
                        'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
                        'piercing', 'poison', 'slashing', 'thunder',
                        'necrotic', 'psychic', 'radiant'
                    ],
                    acBonus: 1,
                    saveBonus: 1,
                    sourceCharacter: 'Bob',
                }],
                'test-campaign',
            );
            // The display-only te lane is retired for warding_bond — neither leg runs
            // (the cast lane writes no te row either; the badge finds the buff).
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                expect.anything(),
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Warding Bond',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps sourceCharacter ONLY when the GM chose a source (the damage-share leg then refuses honestly)', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'warding_bond' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Warding Bond',
                    effect: 'warding_bond',
                    resistanceTypes: [
                        'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
                        'piercing', 'poison', 'slashing', 'thunder',
                        'necrotic', 'psychic', 'radiant'
                    ],
                    acBonus: 1,
                    saveBonus: 1,
                }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing bond (even a cast one carrying its 600-round clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Warding Bond', effect: 'warding_bond', duration: '1 hour', resistanceTypes: ['fire'], acBonus: 1, saveBonus: 1, sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'warding_bond', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // #8A Class-C sibling (fixpass#900): PfE&G enforces from TWO target runtime
    // keys — the activeBuffs buff (isProtectionFromEvilAndGoodActive keys
    // name+effect) AND the warded-types list (isCreatureWarded) — and both
    // refusal-log legs re-read the pair; a manual-add te row enforced nothing.
    // The badge spec is te-driven (findDirect), so the cast-lane te row stays
    // too (no badge = no × leg). The enforcement-side consumption of the
    // buff + warded-types pair is pinned in
    // saveProcessing.pfeg-charm-immunity.test.js.
    describe('effects tab - protection_from_evil_and_good enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff + warded-types in ONE merged write and keeps the badge te row — no duration anywhere', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_evil_and_good', source: 'Bob' });

            expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
                'Alice',
                {
                    activeBuffs: [{ name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good', sourceCharacter: 'Bob' }],
                    protectionFromEvilAndGoodWardedTypes: ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'],
                },
                'test-campaign',
            );
            // the badge/× leg — the cast lane's te row (minus duration)
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'protection_from_evil_and_good', source: 'Bob' }],
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Protection from Evil and Good',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps source/sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_evil_and_good' });

            expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
                'Alice',
                {
                    activeBuffs: [{ name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good' }],
                    protectionFromEvilAndGoodWardedTypes: ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'],
                },
                'test-campaign',
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'protection_from_evil_and_good' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing ward (even a cast one carrying its clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good', duration: 'Concentration, up to 10 minutes', sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_evil_and_good', source: 'Bob' });

            expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // fixpass#902 census (the #8A Class-C family extension): dodge enforces
    // from the target's activeBuffs — the DEX-save-advantage fold
    // (saveRollAdvantage.isDodgeDexAdvantage, 2014-only per BA-001), the
    // attacker-disadvantage folds (contextBuilder-sync.countDodgeDisadvantage
    // + MonsterCardModal.applyDodgePenalty) and the badge
    // (BUFF_EFFECT_HANDLERS.dodge) all read the bucket; the manual-add te row
    // enforced nothing. The cast lane (handleDodgeAction/patientDefenseHandler
    // via toggleBuff) writes no te row either — the buff-only mirror.
    describe('effects tab - dodge enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff shape into the target activeBuffs bucket — zero te reads or writes', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'dodge', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Dodge', effect: 'dodge', sourceCharacter: 'Bob' }],
                'test-campaign',
            );
            // The display-only te lane is retired for dodge — neither leg runs
            // (the cast lane writes no te row either; the badge is buff-driven).
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                expect.anything(),
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Disadvantage on attacks',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'dodge' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Dodge', effect: 'dodge' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing dodge buff (even a cast one carrying its until-start-of-next-turn clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Dodge', effect: 'dodge', duration: 'until_start_of_next_turn', sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'dodge', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // fixpass#902 census (the #8A Class-C family extension): death_ward
    // enforces from the target's activeBuffs — the 0-HP intercept
    // (deathWardService.checkDeathWard) keys name+effect off the bucket — and
    // the badge (CreatureCard's DeathWardBadge) finds the buff with its own ×
    // that clears it; the manual-add te row enforced nothing. (fixpass#890
    // removed the Death-Ward save-ADVANTAGE conflations from the census lanes
    // — Death Ward grants no save advantage; a different concern, and this
    // write-side fix does not disturb it.) The cast lane writes no te row.
    describe('effects tab - death_ward enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff shape into the target activeBuffs bucket — zero te reads or writes', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'death_ward', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Death Ward', effect: 'death_ward', sourceCharacter: 'Bob' }],
                'test-campaign',
            );
            // The display-only te lane is retired for death_ward — neither leg
            // runs (the cast lane writes no te row either; the badge finds the
            // buff and its × clears the bucket).
            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                expect.anything(),
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Death Ward',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'death_ward' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{ name: 'Death Ward', effect: 'death_ward' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing ward (even a cast one carrying its 8-hour clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Death Ward', effect: 'death_ward', duration: '8 hours', sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'death_ward', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // fixpass#902 census (the #8A Class-C family extension): PfP enforces from
    // the target's activeBuffs — the poison save-advantage gate
    // (handlePlayerSaveDamage's isProtectionFromPoisonActive, name+effect →
    // the 'protection_from_poison_active' saveModifiers gate), the RAW-scoped
    // save fold (saveRollAdvantage.isProtectionFromPoisonSaveAdvantage — name
    // + the buff's saveAdvantageTypes marker, Poisoned prompts only, owner
    // ruling #20(c)) and the resistance fold (applyDamage.addBuffResistances
    // reads resistanceTypes) — and the manual-add te row enforced nothing.
    // (fixpass#890 scoped the PfP save-ADVANTAGE census — a different concern;
    // the write side does not disturb it.) The badge spec is te-driven
    // (findDirect), so the cast-lane te row stays too (no badge = no × leg —
    // the #902 PfE&G shape); the buff carries the enforcement marker pair.
    describe('effects tab - protection_from_poison enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff (resistance + save-advantage markers) and keeps the badge te row — no duration anywhere', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_poison', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Protection from Poison',
                    effect: 'protection_from_poison',
                    resistanceTypes: ['Poison'],
                    saveAdvantageTypes: ['poisoned'],
                    sourceCharacter: 'Bob',
                }],
                'test-campaign',
            );
            // the badge/× leg — the cast lane's te row (minus duration)
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'protection_from_poison', source: 'Bob' }],
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Protection from Poison',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps source/sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_poison' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Protection from Poison',
                    effect: 'protection_from_poison',
                    resistanceTypes: ['Poison'],
                    saveAdvantageTypes: ['poisoned'],
                }],
                'test-campaign',
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'protection_from_poison' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing ward (even a cast one carrying its clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Protection from Poison', effect: 'protection_from_poison', duration: '1 hour', resistanceTypes: ['Poison'], saveAdvantageTypes: ['poisoned'], sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'protection_from_poison', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // fixpass#905 census (the #8A Class-C family extension, second wave):
    // aura_of_life enforces from the target's activeBuffs — the resistance fold
    // (applyDamage.addBuffResistances reads resistanceTypes off the bucket on
    // the attack lane resolveCreatureDefenses AND the save lane
    // resolveSaveLaneDefenses) and the active check (isAuraOfLifeActive keys
    // name+effect) read the bucket; a manual-add te row enforced nothing. The
    // badge spec is te-driven (findDirect), so the cast-lane te row stays too
    // (no badge = no × leg — the #902 PfE&G shape). The cast lane's other legs
    // (auraOfLifeHpMaxProtected, the turn-start heal row, the 100-round clock,
    // concentration) stay cast-lane-only.
    describe('effects tab - aura_of_life enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff (necrotic-resistance marker) and keeps the badge te row — no duration anywhere', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_life', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Aura of Life',
                    effect: 'aura_of_life',
                    resistanceTypes: ['Necrotic'],
                    sourceCharacter: 'Bob',
                }],
                'test-campaign',
            );
            // the badge/× leg — the cast lane's te row (minus duration)
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'aura_of_life', source: 'Bob' }],
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Aura of Life',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps source/sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_life' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Aura of Life',
                    effect: 'aura_of_life',
                    resistanceTypes: ['Necrotic'],
                }],
                'test-campaign',
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'aura_of_life' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing aura (even a cast one carrying its Concentration clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Aura of Life', effect: 'aura_of_life', duration: 'Concentration, up to 10 minutes', resistanceTypes: ['Necrotic'], sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_life', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });
    });

    // fixpass#905 census (the #8A Class-C family extension, second wave):
    // aura_of_purity enforces from the target's activeBuffs — the resistance
    // fold (applyDamage.addBuffResistances reads resistanceTypes off the
    // bucket on both damage lanes) and the save-advantage fold's active gate
    // (conditionSaveService's isAuraOfPurityActive keys name+effect) read the
    // bucket; a manual-add te row enforced nothing. The badge spec is te-driven
    // (findDirect), so the cast-lane te row stays too (the #902 PfE&G shape).
    // The cast lane's auraOfPuritySaveAdvantageConditions key (authored
    // automation data, default []) stays cast-lane-only — the registry entry
    // (fields ['source']) cannot carry the condition list.
    describe('effects tab - aura_of_purity enforcement-bucket routing (#8A sibling)', () => {
        it('writes the cast-lane buff (poison-resistance marker) and keeps the badge te row — no duration anywhere', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_purity', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Aura of Purity',
                    effect: 'aura_of_purity',
                    resistanceTypes: ['Poison'],
                    sourceCharacter: 'Bob',
                }],
                'test-campaign',
            );
            // the badge/× leg — the cast lane's te row (minus duration)
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'aura_of_purity', source: 'Bob' }],
                'test-campaign',
            );
            expect(combatLoggingService.logConditionEvent).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                action: 'target-effect-applied',
                creatureName: 'Alice',
                conditionLabel: 'Aura of Purity',
            });
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
        });

        it('stamps source/sourceCharacter ONLY when the GM chose a source', () => {
            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_purity' });

            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Alice',
                'activeBuffs',
                [{
                    name: 'Aura of Purity',
                    effect: 'aura_of_purity',
                    resistanceTypes: ['Poison'],
                }],
                'test-campaign',
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [{ target: 'Alice', effect: 'aura_of_purity' }],
                'test-campaign',
            );
        });

        it('re-application is a no-op — an existing aura (even a cast one carrying its Concentration clock) already enforces', () => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation(buffsFor('Alice', [
                { name: 'Aura of Purity', effect: 'aura_of_purity', duration: 'Concentration, up to 10 minutes', resistanceTypes: ['Poison'], sourceCharacter: 'Caster' },
            ]));

            handlers.handleApplyEffect('effects', { target: 'Alice', effectKey: 'aura_of_purity', source: 'Bob' });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
            // The modal still closes — the effect is already in force.
            expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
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
