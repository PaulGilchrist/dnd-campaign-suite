// @maintained-by-ai 2026-12-22
// Greater Invisibility handler: thin adapter over invisibilityShared.js.
// This suite pins ONLY the greater-specific contract: popup type, the
// 'GreaterInvisibility' buff identity, the '_activeGreaterInvisibility_'
// tracking key (consumed by concentration/rest/initiative code), and the
// 1-minute backstop clock (rounds 10, until 'combat'). Class A #1078 (the
// #1062 duration sibling): the retired `spell.duration || 'Concentration, up
// to 1 minute'` fabrication is DELETED — both faces refuse LOUD with zero
// writes when the spell row carries no duration (the disk rows author it on
// BOTH rulesets); the former "1-minute concentration defaults" pins are
// FLIPPED to refusal pins below. Shared apply mechanics (dedupe, condition/
// targetEffect writes, self/other pronouns, multi-target formatting) live in
// invisibilityHandler.test.js (canonical home) and are NOT repeated here —
// the only shared branch pinned here is the targetNames null-guard, which
// the sibling header delegates to this lane.
// NOTE (fixpass#504 Face A — RESOLVED): the attack-end log clause ("Spell
// ends if target makes an attack roll...") is regular-Invisibility-ONLY —
// Greater Invisibility does not end on attack (spells.json descriptions, both
// rulesets); invisibilityShared.js gates the clause on the passed spell
// identity and the apply pin below asserts its ABSENCE by exact string.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn((r) => (r === 'Touch' ? 5 : 30)),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, applyGreaterInvisibility, isGreaterInvisibilityActive } from './greaterInvisibilityHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestWizard',
        level: 5,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Greater Invisibility',
        spell: { range: 'Touch', duration: 'Up to 1 minute', ...overrides.spell },
        automation: { type: 'greater_invisibility', ...overrides.automation },
    };
}

/** Fresh empty-list answers for every runtime read (buffs/conditions/targetEffects). */
function emptyStores() {
    useRuntimeState.getRuntimeValue.mockReturnValue([]);
}

// ── handle ───────────────────────────────────────────────────────

describe('greaterInvisibilityHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns greater-invisibility target selection popup with creature list', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [
                { name: 'Ally1', type: 'player' },
                { name: 'TestWizard', type: 'player' },
                { name: 'Enemy1', type: 'npc' },
            ],
        });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('greater_invisibility_target_selection');
        expect(result.payload.name).toBe('Greater Invisibility');
        expect(result.payload.creatureTargets).toEqual(['Ally1', 'TestWizard', 'Enemy1']);
        expect(result.payload.duration).toBe('Up to 1 minute');
        expect(result.payload.range).toBe('Touch');
        expect(result.payload.rangeFt).toBe(5);
        expect(result.payload.attackerPos).toBeNull();
    });

    // Class A #1078 (FLIPPED pin — the retired `|| 'Concentration, up to 1
    // minute'` tail fabricated the duration for exactly these rows): a
    // duration-less row refuses LOUD with the refusal popup + refusal row.
    it('refuses with zero writes when the spell object is absent', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(
            { name: 'Greater Invisibility', automation: {} },
            makePlayerStats(),
            campaignName,
            null,
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Greater Invisibility',
                description: "Greater Invisibility refused: the spell row's duration could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[greaterInvisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'greater_invisibility_refused',
            reason: 'duration_missing',
        }));
        errSpy.mockRestore();
    });

    // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the refusal popup + refusal row (the disk rows
    // author 'Touch' on BOTH rulesets, so this face only ever fired on corrupt
    // rows). Healthy control: the picker tests above pin the authored range
    // riding verbatim.
    it('refuses with zero writes when the spell row carries no range', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const action = { name: 'Greater Invisibility', spell: { duration: 'Concentration, up to 1 minute' }, automation: {} };
        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Greater Invisibility',
                description: "Greater Invisibility refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[greaterInvisibilityHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'greater_invisibility_refused',
            reason: 'range_missing',
        }));
        errSpy.mockRestore();
    });

    it('returns empty creature list when no combat summary', async () => {
        combatData.getCombatSummary.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.creatureTargets).toEqual([]);
    });

    it.each([
        { label: 'provided', mapName: mapName },
        { label: 'absent', mapName: null },
    ])('resolves attacker position only when mapName is $label', async ({ mapName: map }) => {
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Ally1' }] });
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, map);

        expect(targetResolver.resolveMapPositions).toHaveBeenCalledTimes(map ? 1 : 0);
        expect(result.payload.attackerPos).toEqual(map ? { x: 1, y: 2 } : null);
    });
});

// ── applyGreaterInvisibility ─────────────────────────────────────
// The decline shape returns null at the HANDLER entry (family contract —
// before the Class A #1078 duration guard); the shared
// applyInvisibilityToTargets branch keeps its own guard for the lane.

describe('greaterInvisibilityHandler.applyGreaterInvisibility', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        { label: 'empty array', targets: [] },
        { label: 'null', targets: null },
    ])('returns null when targetNames is $label', async ({ targets }) => {
        const result = await applyGreaterInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            targets,
        );
        expect(result).toBeNull();
    });

    it('stamps the GreaterInvisibility identity: buff, tracking key, 10-round combat clock and log', async () => {
        emptyStores();

        const result = await applyGreaterInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        expect(result).not.toBeNull();

        // Buff carries the greater identity, authored duration and caster
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'GreaterInvisibility',
                    duration: 'Up to 1 minute',
                    sourceCharacter: 'TestWizard',
                }),
            ]),
            campaignName,
        );

        // Tracking key (consumed by concentration/rest/initiative code)
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            '_activeGreaterInvisibility_Ally1',
            'TestWizard',
            campaignName,
        );

        // Expiration removes the greater buff by name with the 1-minute clock
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestWizard',
            targetName: 'Ally1',
            effects: expect.arrayContaining([
                expect.objectContaining({
                    type: 'remove_active_buff',
                    buffName: 'GreaterInvisibility',
                }),
            ]),
            campaignName,
            rounds: 10,
            until: 'combat',
        });

        // Log names the greater spell and the target — exact-string pin of
        // the full description: NO attack-end clause (Greater Invisibility
        // does not end on attack; ends on spell cast / concentration loss)
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            abilityName: 'Greater Invisibility',
            description: 'TestWizard cast Greater Invisibility on Ally1. Target gains the Invisible condition.',
        }));
    });

    // Class A #1078 (FLIPPED pin — the retired fabrication launders the
    // duration into the shared-lane buff row + backstop clock for exactly
    // these rows): the apply face refuses LOUD with ZERO writes.
    it('refuses with zero writes when the spell object is absent', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyGreaterInvisibility(
            { name: 'Greater Invisibility', automation: { type: 'greater_invisibility' } },
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        expect(result.payload.description).toBe("Greater Invisibility refused: the spell row's duration could not be resolved. Nothing spent.");
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // The ONLY log row is the refusal row (no ability_use cast row).
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'greater_invisibility_refused',
            reason: 'duration_missing',
        }));
        errSpy.mockRestore();
    });
});

// ── isGreaterInvisibilityActive ──────────────────────────────────

describe('greaterInvisibilityHandler.isGreaterInvisibilityActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns true when GreaterInvisibility buff with invisible effect is active', () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([
            { name: 'GreaterInvisibility', effect: 'invisible', duration: '1_minute' },
        ]);

        expect(isGreaterInvisibilityActive('Ally1', campaignName)).toBe(true);
    });

    it.each([
        { label: 'wrong effect', buffs: [{ name: 'GreaterInvisibility', effect: 'some_other_effect' }] },
        { label: 'only regular Invisibility buff', buffs: [{ name: 'Invisibility', effect: 'invisible' }] },
        { label: 'empty buffs', buffs: [] },
        { label: 'null buffs', buffs: null },
    ])('returns false when activeBuffs is $label', ({ buffs }) => {
        useRuntimeState.getRuntimeValue.mockReturnValue(buffs);

        expect(isGreaterInvisibilityActive('Ally1', campaignName)).toBe(false);
    });
});