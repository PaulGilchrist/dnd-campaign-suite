// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:05:46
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
// Trim notes (2026-12-27): the S73 clock-replace-on-stamp block was REMOVED —
// it was a duplicate of invisibilityHandler.test.js's canonical S73 lane (that
// header queues this removal); the shared drop/arm mechanics are invisibility-
// agnostic (invisibilityShared.js keys on the passed buffName) and the greater
// identity + {10,'combat'} arm are pinned by the full-stamp test below. The
// isGreaterInvisibilityActive true/false faces consolidated into one it.each
// (sibling-lane precedent). Do not re-add the trimmed shapes here.
// Trim notes (2026-12-29): the attacker-position it.each's mapName-ABSENT face
// was REDUNDANT with the picker test (same mapName-null scenario, same pinned
// output) — its unique assertion (resolveMapPositions NOT called) folded into
// the picker test; the provided face stands alone with the resolver
// call-argument pin. The empty-summary test now also pins the picker contract
// survives a null combat summary. The full-stamp buff pin includes
// effect: 'invisible' — the isGreaterInvisibilityActive read key (write→read
// loop closed in-lane). Do not re-add the removed face here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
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
        // mapName null ⇒ the position resolver is NEVER consulted (theater-of-
        // the-mind: no map, no resolution) — this is the mapName-ABSENT face.
        expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired `|| 'Concentration,
    // up to 1 minute'` tail fabricated the duration for exactly these rows): a
    // duration-less row refuses LOUD with the honest popup (NO spend claim —
    // POST-spend site: the W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine). Strongest form: addEntry NOT called.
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
                description: "Greater Invisibility refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[greaterInvisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
        // guard writes NOTHING (cast log AND refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the refusal popup + loud console.error (the
    // disk rows author 'Touch' on BOTH rulesets, so this face only ever fired
    // on corrupt rows). Class C W13-A alignment (owner ruling 2026-12-29):
    // developer data-hole guard — console-only, NO greater_invisibility_refused
    // row (the 'range_missing' machine token retired with the row). Healthy
    // control: the picker tests above pin the authored range riding verbatim.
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
        // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
        // refusal row — console-only, NO greater_invisibility_refused row
        // (owner ruling 2026-12-29; the 'range_missing' machine token
        // retired with the row).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('returns empty creature list when no combat summary', async () => {
        combatData.getCombatSummary.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        // A null summary degrades the LIST, never the picker contract itself.
        expect(result.payload.type).toBe('greater_invisibility_target_selection');
        expect(result.payload.creatureTargets).toEqual([]);
    });

    // The mapName-ABSENT face is pinned by the picker test above (mapName null
    // ⇒ resolver NOT called + attackerPos null — trimmed 2026-12-29); only the
    // provided face needs its own run.
    it('resolves the attacker position exactly once and rides it when mapName is provided', async () => {
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Ally1' }] });
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(targetResolver.resolveMapPositions).toHaveBeenCalledTimes(1);
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestWizard');
        expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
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
                    // effect is the isGreaterInvisibilityActive read key (the
                    // write→read loop closes in-lane: stamp it, read it back).
                    effect: 'invisible',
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

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired fabrication launders
    // the duration into the shared-lane buff row + backstop clock for exactly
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

        expect(result.payload.description).toBe("Greater Invisibility refused: the spell row's duration could not be resolved — zero writes.");
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledWith(
            '[greaterInvisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        // Post-spend site (the confirm lane pays BEFORE applyFn): the false
        // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
        // refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

// ── isGreaterInvisibilityActive ──────────────────────────────────

describe('greaterInvisibilityHandler.isGreaterInvisibilityActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        { label: 'the GreaterInvisibility buff with invisible effect is active', buffs: [{ name: 'GreaterInvisibility', effect: 'invisible', duration: '1_minute' }], expected: true },
        { label: 'the effect is wrong', buffs: [{ name: 'GreaterInvisibility', effect: 'some_other_effect' }], expected: false },
        { label: 'only regular Invisibility buff', buffs: [{ name: 'Invisibility', effect: 'invisible' }], expected: false },
        { label: 'buffs are empty', buffs: [], expected: false },
        { label: 'buffs are null', buffs: null, expected: false },
    ])('returns $expected when $label', ({ buffs, expected }) => {
        useRuntimeState.getRuntimeValue.mockReturnValue(buffs);

        expect(isGreaterInvisibilityActive('Ally1', campaignName)).toBe(expected);
    });
});