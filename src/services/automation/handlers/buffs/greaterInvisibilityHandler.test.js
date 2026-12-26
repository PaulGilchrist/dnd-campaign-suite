// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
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

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its backstop clock entry rides on in the caster's store; a
// re-cast arms a SECOND clock and the older one matures first — stripping the
// fresh buff. The fix lands in the SHARED apply (invisibilityShared.js —
// Invisibility AND Greater Invisibility ride it): drop the (buff, target) entry
// BEFORE arming (the foresight re-grant-hygiene shape). This lane arms its
// clock on EVERY cast (the buff stamp is the skip-if-exists face), so the drop
// rides the arm unconditionally — one live clock per (buff, target) at all
// times, never a stacked twin. Ruling pins: re-grant after early consumption →
// exactly ONE live clock; FULL duration (Greater 'Up to 1 minute' ⇒
// {10,'combat'}); foreign (other buff name — HERE the SISTER spell Invisibility's
// own clock, proving the shared drop is keyed on the passed buffName) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (idempotent).
describe('greaterInvisibilityHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + the sister spell\'s clock survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's backstop clock still rides the caster's store.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'GreaterInvisibility' }], appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'GreaterInvisibility' }], appliedRound: 2, expiryRounds: 10, until: 'combat', expireOnCreatureName: null };
        const INVIS_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Invisibility' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === 'TestWizard') return [OLD_CLOCK, SIBLING_CLOCK, INVIS_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyGreaterInvisibility(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock AND the sister spell Invisibility's clock (a
        // FOREIGN buff name to this cast — the shared drop is keyed on the
        // passed buffName) survive byte-identical in ONE kept-list write.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestWizard', 'pendingExpirations', [SIBLING_CLOCK, INVIS_CLOCK], campaignName);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration
        // (owner law: 'Up to 1 minute' ⇒ 10 rounds + 'combat' ladder class).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestWizard',
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'GreaterInvisibility' }],
            campaignName,
            rounds: 10,
            until: 'combat',
        });
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === 'TestWizard') return stored;
                return [];
            });

            await applyGreaterInvisibility(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'TestWizard', 'pendingExpirations', expect.any(Array), campaignName);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});