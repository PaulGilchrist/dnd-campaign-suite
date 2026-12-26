// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// beaconOfHopeHandler lane contract — Beacon of Hope (automation registry 'beacon_of_hope:' @ index.js:608).
// Live dispatch: spellCastService/execution/triggerSpells.js:157 → beaconOfHopeService.triggerBeaconOfHope →
// executeHandler → handle(). handle() side effects: one resolveMapPositions + one getCombatContext read;
// ZERO state writes here — the concentration 'beacon_of_hope' targetEffect is written by
// applyBeaconOfHopeEffect on the confirm lane (duration is a concentration latch, never a clock).
// Live apply caller: useSimpleSpellHandlers.js:470 (applySpell lane) via the pendingBeaconOfHope
// picker gate (pendingStates.js:10 → CreatureTargetPopups.jsx:130 → handleBeaconOfHopeConfirm).
// (confirmBeaconOfHope forwarder excised #1338 — zero callers.) Metamagic confirm-payload delegation
// is pinned in useSpellMetamagicFlow/confirm-payloads.test.js and the popup gate wiring in
// CharSpells.Popups.targetSelection.test.jsx — neither re-pinned here.
// Writes go through writeTargetEffectsBucket (canonical targetEffects seam, 2026-12-01) — the real
// module, deliberately unmocked; the setRuntimeValue assertions pin the handler's rows + skipSync=true
// through it. Its empty-rows → deleteRuntimeKey evict branch is unreachable from this lane (the write
// is gated on reasons.length > 0), so that mock key is declared but never exercised here.
// VESTIGIAL OUTPUT FLAG (bane/enhanceAbility SP-039 precedent): 'beacon_of_hope_target_selection'
// has ZERO renderer consumers (re-verified 2026-12-24) — the live picker is the pendingBeaconOfHope
// gate above. These exact-key pins preserve the dispatch contract should the popup lane be rewired;
// kept full-payload toEqual, not toHaveProperty walks.
// Downstream consumers of the written targetEffects rows (own lanes, not tested here):
// SavePromptModal WIS-advantage gate, automationPassives, conditionEffects/.Compute badges,
// concentrationService drain by te.caster, restRules short/long clear, useInitiativeEffects clear.
// Honest quirks pinned: the apply popup and logs always report the REQUESTED target count
// ('${targetNames.length} of ${targetNames.length}', 'N creature(s) affected'), never the fresh-added
// count; the cast log is skipped only when ALL targets were duplicates (reasons.length === 0).
// Log fields: spellLevel/castingTime read action.spell?.level / action.spell?.casting_time behind
// validate-first guards (#1183/S120, #1178/S112 — the retired `|| 3` / `|| '1 action'` fabrication
// tails; a corrupt row gets honest omission + loud console.error, pinned below). spellSlotLevel is
// deliberately NOT consulted on the log side (handle()'s payload slotLevel does consult it) — pinned below.
// bless mirror seam (#1877): bless/bane lanes closed; this lane keeps the merge-not-replace
// makeAction shape (automation overrides land INSIDE the { type: 'beacon_of_hope' } base).

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    // writeTargetEffectsBucket (real, unmocked) also imports deleteRuntimeKey; this lane's
    // write is gated on reasons.length > 0 so the evict branch never fires — declared only
    // so the mock covers the bucket module's full import surface.
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    getEffectDefinition: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn((r) => parseInt(r.replace(' feet', ''), 10)),
}));

import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as targetEffectDefs from '../../../combat/conditions/targetEffectDefinitions.js';
import * as targetResolver from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { handle, applyBeaconOfHopeEffect } from './beaconOfHopeHandler.js';

const campaignName = 'TestCampaign';
const casterName = 'Cleric1';

function makePlayerStats(overrides = {}) {
    // handle() consumes only playerStats.name (map-position seam); apply() reads .name too.
    return { name: casterName, ...overrides };
}

function makeAction(overrides = {}) {
    // Merge-not-replace: automation overrides land INSIDE the { type: 'beacon_of_hope' } base.
    return {
        name: 'Beacon of Hope',
        automation: { type: 'beacon_of_hope', ...overrides.automation },
        spell: { range: '30 feet', level: 3, casting_time: '1 action', ...overrides.spell },
        spellSlotLevel: overrides.spellSlotLevel,
    };
}

const baseCombatContext = {
    creatures: [{ name: 'Goblin' }, { name: 'Orc' }],
};

function beaconEntry(target, label = 'Beacon of Hope') {
    // Full written-row shape per handler L103-110: reasons[0] mirrors the entry identity fields.
    return {
        target,
        effect: 'beacon_of_hope',
        label,
        caster: casterName,
        duration: 'concentration',
        reasons: [
            {
                name: label,
                caster: casterName,
                timestamp: expect.any(Number),
                duration: 'concentration',
            },
        ],
    };
}

// ─── handle ───

describe('handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
        targetResolver.resolveMapPositions.mockResolvedValue({});
    });

    it('returns the automation_info popup when combat context is missing', async () => {
        damageUtils.getCombatContext.mockResolvedValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, 'main-map');

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Beacon of Hope',
                description: 'No combat context found. Cannot apply Beacon of Hope.',
            },
        });
    });

    it('returns the beacon_of_hope_target_selection popup with the exact full payload', async () => {
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 5, y: 10 } });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, 'main-map');

        expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, 'main-map', casterName);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'beacon_of_hope_target_selection',
                name: 'Beacon of Hope',
                creatureTargets: ['Goblin', 'Orc'],
                range: '30 feet',
                rangeFt: 30,
                slotLevel: 3,
                attackerPos: { x: 5, y: 10 },
                automation: { type: 'beacon_of_hope' },
            },
        });
        // This default-row pin also covers the spell.range / spell.level legs of the
        // precedence chains below (makeAction's spell carries '30 feet' / level 3).
    });

    it('lets automation.range override spell.range and forwards the automation object verbatim', async () => {
        const result = await handle(
            makeAction({ automation: { range: '60 feet', customField: 'value' } }),
            makePlayerStats(),
            campaignName,
            null,
        );
        expect(result.payload.range).toBe('60 feet');
        expect(result.payload.rangeFt).toBe(60);
        expect(result.payload.automation).toEqual({ type: 'beacon_of_hope', range: '60 feet', customField: 'value' });
        // The spell.range leg is pinned by the full-payload test above; the literal
        // '30 feet' fallback by the minimal-row test below.
    });

    it('lets spellSlotLevel override spell.level for the payload slotLevel', async () => {
        const result = await handle(makeAction({ spellSlotLevel: 5 }), makePlayerStats(), campaignName, null);
        expect(result.payload.slotLevel).toBe(5);
        // The spell.level leg is pinned by the full-payload test above; the slotless
        // refusal by the minimal-row test below (Class A #1072 — the retired `|| 3`
        // default never fabricates a slot).
    });

    it('refuses a minimal slotless action (Class A #1072) and defaults automation/range on an honest row', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // The bare { name } action carries NO slot source — the retired `|| 3`
            // tail fabricated Beacon of Hope's base slot into the payload; now the
            // cast refuses loudly (null, console-only per the B3-1/A5 family shape).
            const refused = await handle({ name: 'Beacon of Hope' }, makePlayerStats(), campaignName, null);
            expect(refused).toBeNull();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('beaconOfHopeHandler');

            // An honest row (disk-true level 3, no automation, no range) still defaults
            // automation {} + range '30 feet' + null attackerPos without a mapName.
            const result = await handle({ name: 'Beacon of Hope', spell: { level: 3 } }, makePlayerStats(), campaignName, null);
            expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
            expect(result.payload).toEqual({
                type: 'beacon_of_hope_target_selection',
                name: 'Beacon of Hope',
                creatureTargets: ['Goblin', 'Orc'],
                range: '30 feet',
                rangeFt: 30,
                slotLevel: 3,
                attackerPos: null,
                automation: {},
            });
        } finally {
            errorSpy.mockRestore();
        }
    });
});

// ─── applyBeaconOfHopeEffect ───

describe('applyBeaconOfHopeEffect', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        targetEffectDefs.getEffectDefinition.mockReturnValue({ label: 'Beacon of Hope' });
        runtimeState.getRuntimeValue.mockReturnValue([]);
    });

    it.each([
        ['null', null],
        ['an empty array', []],
        ['a non-array string', 'Goblin'],
    ])('returns null and writes nothing when targetNames is %s', async (_label, targetNames) => {
        const result = await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            targetNames,
        );

        expect(result).toBeNull();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('writes the exact full targetEffects rows and returns the exact popup payload', async () => {
        const result = await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin', 'Orc'],
        );

        expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
        expect(targetEffectDefs.getEffectDefinition).toHaveBeenCalledWith('beacon_of_hope');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [beaconEntry('Goblin'), beaconEntry('Orc')],
            campaignName,
            true, // skipSync=true — server-first write, no SSE echo re-POST
        );
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Beacon of Hope',
                description: '2 of 2 target(s) affected by Beacon of Hope.',
            },
        });
    });

    it('dedupes same-target beacon_of_hope while preserving unrelated existing rows verbatim', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([
            { target: 'Goblin', effect: 'faerie_fire', label: 'Faerie Fire' },
            { target: 'Goblin', effect: 'beacon_of_hope', label: 'Old Beacon' },
        ]);

        const result = await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin', 'Orc'],
        );

        // Exact write: both existing rows kept untouched (same field sets), ONE new Orc row.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [
                { target: 'Goblin', effect: 'faerie_fire', label: 'Faerie Fire' },
                { target: 'Goblin', effect: 'beacon_of_hope', label: 'Old Beacon' },
                beaconEntry('Orc'),
            ],
            campaignName,
            true,
        );
        // Quirk: popup reports requested counts even though only ONE row was fresh-added.
        expect(result.payload.description).toBe('2 of 2 target(s) affected by Beacon of Hope.');
    });

    it.each([
        [{ label: 'Custom Beacon Label' }, 'Custom Beacon Label'],
        [null, 'Beacon of Hope'],
    ])('sources the row label from the registry definition %j (fallback when absent)', async (def, label) => {
        targetEffectDefs.getEffectDefinition.mockReturnValue(def);

        await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin'],
        );

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [beaconEntry('Goblin', label)],
            campaignName,
            true,
        );
    });

    it('logs the cast entry and summary entry with full strings and fields', async () => {
        await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin', 'Orc'],
        );

        expect(addEntry).toHaveBeenCalledTimes(2);
        const [campaignArg, castEntry] = addEntry.mock.calls[0];
        expect(campaignArg).toBe(campaignName);
        expect(castEntry).toEqual({
            type: 'spell',
            characterName: casterName,
            targetName: 'Goblin',
            targets: ['Goblin', 'Orc'],
            spellName: 'Beacon of Hope',
            spellLevel: 3,
            castingTime: '1 action',
            description: 'Cleric1 casts Beacon of Hope on Goblin, Orc. Targets gain advantage on WIS saves and death saves, and regain maximum HP from healing.',
            timestamp: expect.any(Number),
        });
        const [summaryCampaignArg, summaryEntry] = addEntry.mock.calls[1];
        expect(summaryCampaignArg).toBe(campaignName);
        expect(summaryEntry.description).toBe('Beacon of Hope cast: 2 creature(s) affected.');
        expect(summaryEntry.spellName).toBe('Beacon of Hope');
    });

    it('reads spell.level for the log spellLevel — spellSlotLevel is ignored on the log side', async () => {
        await applyBeaconOfHopeEffect(
            makeAction({ spell: { level: 5, casting_time: '1 bonus action' } }),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin'],
        );
        expect(addEntry.mock.calls[0][1].spellLevel).toBe(5);
        expect(addEntry.mock.calls[0][1].castingTime).toBe('1 bonus action');

        // #1178 (S112) FLIP — old evidence: this leg expected castingTime '1 action'
        // from a spell-less action, satisfied ONLY by the retired `|| '1 action'`
        // tail (a fabrication blessing). New truth: the log rows honestly OMIT
        // castingTime (loud guard, exact message pinned).
        // #1183 (S120) FLIP — the spellLevel leg of this same corrupt row: old
        // evidence expected spellLevel 3, satisfied ONLY by the retired `|| 3` tail
        // (a fabrication blessing). New truth: the log rows honestly OMIT spellLevel
        // (loud guard, exact message pinned) — and the field-read contract still
        // holds: spellSlotLevel: 5 with no spell object is NOT consulted (the log
        // shows undefined, never 5).
        addEntry.mockClear();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await applyBeaconOfHopeEffect(
                { name: 'Beacon of Hope', spellSlotLevel: 5 },
                makePlayerStats(),
                campaignName,
                null,
                ['Goblin'],
            );
            // Asserted INSIDE the try — mockRestore() clears the spy ledger.
            // Both log-face guards fire on the spell-less row, in read order:
            // the level guard first, the casting_time guard second.
            expect(errorSpy).toHaveBeenCalledTimes(2);
            expect(errorSpy.mock.calls[0][0]).toContain('carries no level');
            expect(errorSpy.mock.calls[1][0]).toContain('carries no casting_time');
        } finally {
            errorSpy.mockRestore();
        }
        expect(addEntry.mock.calls[0][1].spellLevel).toBeUndefined();
        expect(addEntry.mock.calls[0][1].castingTime).toBeUndefined();
    });

    it('writes nothing and logs nothing when every target already has beacon_of_hope, still returning the N-of-N popup', async () => {
        runtimeState.getRuntimeValue.mockReturnValue([
            { target: 'Goblin', effect: 'beacon_of_hope' },
            { target: 'Orc', effect: 'beacon_of_hope' },
        ]);

        const result = await applyBeaconOfHopeEffect(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Goblin', 'Orc'],
        );

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        // Quirk: the popup always reports requested counts, even with zero fresh effects.
        expect(result.payload.description).toBe('2 of 2 target(s) affected by Beacon of Hope.');
    });
});
