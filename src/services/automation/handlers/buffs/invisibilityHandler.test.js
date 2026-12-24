// @maintained-by-ai 2026-12-22
// Invisibility handler: thin adapter over invisibilityShared.js.
// This suite pins the regular-Invisibility contract (popup type, buff name
// 'Invisibility', the '_activeInvisibility_' tracking key consumed by
// concentration/rest/initiative code) and is the CANONICAL home for the shared
// apply mechanics in invisibilityShared.js (dedupe branches, nullish-store
// guards, self pronoun, multi-target formatting) — the greater lane delegates
// them here via its own header. Class A #1078 (the #1062 duration sibling):
// the retired `spell.duration || 'Concentration, up to 1 hour'` fabrication
// is DELETED — both faces refuse LOUD with zero writes when the spell row
// carries no duration (the disk rows author it on BOTH rulesets); the former
// "1-hour concentration default" pins are FLIPPED to refusal pins below. The
// greater lane pins only greater-specific constants plus the shared
// targetNames null-guard, so that guard is not repeated here.
// NOTE (fixpass#504 Face A — RESOLVED): the attack-end log clause ("Spell
// ends if target attacks...") is regular-Invisibility-ONLY — Greater
// Invisibility does not end on attack; invisibilityShared.js now gates the
// clause on the passed spell identity, pinned here (exact string, presence)
// and in the greater lane (exact string, absence).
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

import { handle, applyInvisibility, isInvisibilityActive } from './invisibilityHandler.js';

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
        name: 'Invisibility',
        spell: { range: 'Touch', duration: 'Up to 1 hour', ...overrides.spell },
        automation: { type: 'invisibility', ...overrides.automation },
    };
}

/** Fresh empty-list answers for every runtime read (buffs/conditions/targetEffects). */
function emptyStores() {
    useRuntimeState.getRuntimeValue.mockReturnValue([]);
}

// ── handle ───────────────────────────────────────────────────────

describe('invisibilityHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns invisibility target selection popup with creature list', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [
                { name: 'Ally1', type: 'player' },
                { name: 'TestWizard', type: 'player' },
                { name: 'Enemy1', type: 'npc' },
            ],
        });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('invisibility_target_selection');
        expect(result.payload.name).toBe('Invisibility');
        expect(result.payload.creatureTargets).toEqual(['Ally1', 'TestWizard', 'Enemy1']);
        expect(result.payload.duration).toBe('Up to 1 hour');
        expect(result.payload.range).toBe('Touch');
        expect(result.payload.rangeFt).toBe(5);
        expect(result.payload.attackerPos).toBeNull();
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired `|| 'Concentration,
    // up to 1 hour'` tail fabricated the duration for exactly these rows): a
    // duration-less row refuses LOUD with the honest popup (NO spend claim —
    // this is a POST-spend site: the W13=A "Nothing spent." refusal row would
    // be a FALSE claim, #1119/#1157/#1163 doctrine); the picker popup never
    // carries a fabricated duration. Strongest form: addEntry NOT called +
    // exact console.error.
    it.each([
        { label: 'spell object is empty', spell: {} },
        { label: 'spell object is absent', spell: undefined },
    ])('refuses with zero writes when the $label', async ({ spell }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const action = { name: 'Invisibility', automation: {} };
        if (spell !== undefined) action.spell = spell;

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Invisibility',
                description: "Invisibility refused: the spell row's duration could not be resolved — zero writes.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[invisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            spell,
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

        const action = { name: 'Invisibility', spell: { duration: 'Concentration, up to 1 hour' }, automation: {} };
        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Invisibility',
                description: "Invisibility refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[invisibilityHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'invisibility_refused',
            reason: 'range_missing',
        }));
        errSpy.mockRestore();
    });

    it.each([
        { label: 'no combat summary', summary: null },
        { label: 'summary has no creatures', summary: { creatures: [] } },
    ])('returns empty creature list when $label', async ({ summary }) => {
        combatData.getCombatSummary.mockReturnValue(summary);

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

// ── applyInvisibility ────────────────────────────────────────────
// targetNames null/empty guard: the handler now returns null on the decline
// shape BEFORE the duration guard (family entry contract), and the shared
// applyInvisibilityToTargets branch keeps its own guard — asserted in the
// greater lane (healthy row + empty targetNames → null).

describe('invisibilityHandler.applyInvisibility', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('stamps Invisibility buff, condition, tracking key, targetEffect, expiration and log', async () => {
        emptyStores();

        const result = await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        expect(result).not.toBeNull();
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');

        // Buff carries the regular-Invisibility identity and duration
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({
                    name: 'Invisibility',
                    effect: 'invisible',
                    duration: 'Up to 1 hour',
                    sourceCharacter: 'TestWizard',
                }),
            ]),
            campaignName,
        );

        // Condition was added
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeConditions',
            expect.arrayContaining(['invisible']),
            campaignName,
        );

        // Tracking key (consumed by concentration/rest/initiative code)
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            '_activeInvisibility_Ally1',
            'TestWizard',
            campaignName,
        );

        // Campaign-level targetEffects was set
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([
                expect.objectContaining({
                    target: 'Ally1',
                    effect: 'invisible',
                    source: 'TestWizard',
                }),
            ]),
            campaignName,
        );

        // Expiration removes the regular buff by name
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestWizard',
            targetName: 'Ally1',
            effects: expect.arrayContaining([
                expect.objectContaining({
                    type: 'remove_active_buff',
                    buffName: 'Invisibility',
                }),
            ]),
            campaignName,
            rounds: 600,
            until: 'rest',
        });

        // Log entry — regular Invisibility DOES end on attack: exact-string
        // pin of the full description (identity-gated clause)
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestWizard',
            abilityName: 'Invisibility',
            description: 'TestWizard cast Invisibility on Ally1. Target gains the Invisible condition. Spell ends if target makes an attack roll, deals damage, casts a spell, or rolls initiative.',
        }));
    });

    it('applies invisibility to self with themself pronoun', async () => {
        emptyStores();

        const result = await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['TestWizard'],
        );

        expect(result).not.toBeNull();
        // Self-cast popup: the beneficiary IS the caster (target === caster)
        expect(result.payload.description).toBe('TestWizard gained Invisibility from Invisibility.');
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('themself'),
        }));
    });

    it('single-target popup names the true beneficiary: the ally target, not the caster', async () => {
        emptyStores();

        const result = await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        expect(result).not.toBeNull();
        expect(result.payload.description).toBe('Ally1 gained Invisibility from Invisibility.');
    });

    it('skips duplicate buff/condition writes but still stamps tracking key, targetEffect, expiration and log', async () => {
        useRuntimeState.getRuntimeValue
            .mockReturnValueOnce([{ name: 'Invisibility', effect: 'invisible' }]) // buff already present
            .mockReturnValueOnce(['Invisible']); // condition present, different case

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        const buffCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeBuffs' && call[0] === 'Ally1',
        );
        const condCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeConditions' && call[0] === 'Ally1',
        );
        expect(buffCalls).toHaveLength(0);
        expect(condCalls).toHaveLength(0);

        // Campaign-level stamps happen regardless of dedupe
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            '_activeInvisibility_Ally1',
            'TestWizard',
            campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([
                expect.objectContaining({ target: 'Ally1', effect: 'invisible' }),
            ]),
            campaignName,
        );
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
    });

    it('applies invisibility to multiple targets with plural description', async () => {
        emptyStores();

        const result = await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1', 'Enemy1'],
        );

        expect(result).not.toBeNull();
        expect(result.payload.description).toContain('2 targets');
        expect(result.payload.description).toContain('Ally1');
        expect(result.payload.description).toContain('Enemy1');
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
    });

    it('stamps the buff with the authored duration verbatim', async () => {
        emptyStores();

        const action = { name: 'Invisibility', automation: { type: 'invisibility' }, spell: { duration: 'Custom duration' } };

        await applyInvisibility(action, makePlayerStats(), campaignName, null, ['Ally1']);

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            expect.arrayContaining([
                expect.objectContaining({ duration: 'Custom duration' }),
            ]),
            campaignName,
        );
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired fabrication launders
    // the duration into the shared-lane buff row + backstop clock for exactly
    // these rows): the apply face refuses LOUD with ZERO writes.
    it.each([
        { label: 'spell object is absent', action: { name: 'Invisibility', automation: { type: 'invisibility' } } },
        { label: 'spell object is empty', action: { name: 'Invisibility', automation: { type: 'invisibility' }, spell: {} } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await applyInvisibility(action, makePlayerStats(), campaignName, null, ['Ally1']);

        expect(result.payload.description).toBe("Invisibility refused: the spell row's duration could not be resolved — zero writes.");
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledWith(
            '[invisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            action.spell,
        );
        // Post-spend site (the confirm lane pays BEFORE applyFn): the false
        // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
        // refusal log both absent).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('survives null runtime stores and still stamps buff, condition and targetEffects', async () => {
        // Every read (buffs, conditions, campaign targetEffects) returns null
        useRuntimeState.getRuntimeValue.mockReturnValue(null);

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeBuffs',
            expect.arrayContaining([expect.objectContaining({ name: 'Invisibility' })]),
            campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeConditions',
            expect.arrayContaining(['invisible']),
            campaignName,
        );
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([expect.objectContaining({ target: 'Ally1' })]),
            campaignName,
        );
    });

    // ── S311 — the marker-FIRST ordering (the mirror of S309/S310's invisible-first stamp gate) ──
    // A creature that Hid FIRST carries the reveal marker; a spell invisibility
    // landing on it LATER must retire the marker ("Hide owns the invisibility" is
    // no longer true) so hiddenRevealService leg 2 can never fire on the grant's
    // condition. The stamp-time gates cannot cover this ordering (the marker
    // predates the spell), so the grant side releases the marker here.

    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };

    it('S311 marker-first (2024 shape): the Hide marker is released and the condition is NOT re-stamped — the grant owns it', async () => {
        useRuntimeState.getRuntimeValue
            .mockReturnValueOnce([HIDE_MARKER])    // activeBuffs carries the Hide marker
            .mockReturnValueOnce(['invisible']);   // condition already present (Hide granted it)

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        // ONE buff write: the marker is filtered out AND the grant buff stamped.
        const buffCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeBuffs' && call[0] === 'Ally1',
        );
        expect(buffCalls).toHaveLength(1);
        expect(buffCalls[0][2]).toEqual([
            { name: 'Invisibility', effect: 'invisible', duration: 'Up to 1 hour', sourceCharacter: 'TestWizard' },
        ]);
        // The marker is GONE — leg 2 can never fire on this creature again, so a
        // Hide terminator (attack / cast / damage taken) cannot cut the spell's
        // duration short.
        expect(buffCalls[0][2].some(b => b.name === 'Hide')).toBe(false);

        // The condition was already present → NOT re-stamped (the grant owns it).
        const condCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeConditions' && call[0] === 'Ally1',
        );
        expect(condCalls).toHaveLength(0);

        // TWO rows: the grant + the marker release (the release names the TARGET).
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            characterName: 'Ally1',
            abilityName: 'Invisibility',
            description: expect.stringContaining('Hide reveal marker was released'),
        }));
    });

    it('S311 marker-first (2014 shape): the Hide marker is released and the condition IS stamped (Hide wrote no condition)', async () => {
        useRuntimeState.getRuntimeValue
            .mockReturnValueOnce([HIDE_MARKER])    // activeBuffs carries the Hide marker
            .mockReturnValueOnce([]);              // 2014 Hide wrote NO invisible condition

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        const buffCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeBuffs' && call[0] === 'Ally1',
        );
        expect(buffCalls).toHaveLength(1);
        expect(buffCalls[0][2].some(b => b.name === 'Hide')).toBe(false);

        // The condition was absent → stamped (the grant's condition).
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Ally1',
            'activeConditions',
            expect.arrayContaining(['invisible']),
            campaignName,
        );

        expect(logService.addEntry).toHaveBeenCalledTimes(2);
    });

    it('S311 inert control: a grant with NO Hide marker writes no release row (one log row, byte-unchanged grant)', async () => {
        emptyStores();

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        // Exactly ONE row — the grant. No marker → no release row (never fabricate).
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            characterName: 'TestWizard',
            description: expect.stringContaining('cast Invisibility on Ally1'),
        }));
    });
});

// ── isInvisibilityActive ─────────────────────────────────────────

describe('invisibilityHandler.isInvisibilityActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns true when Invisibility buff with invisible effect is active', () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([
            { name: 'Invisibility', effect: 'invisible', duration: '1_hour' },
        ]);

        expect(isInvisibilityActive('Ally1', campaignName)).toBe(true);
    });

    it.each([
        { label: 'wrong effect', buffs: [{ name: 'Invisibility', effect: 'some_other_effect' }] },
        { label: 'only GreaterInvisibility buff', buffs: [{ name: 'GreaterInvisibility', effect: 'invisible' }] },
        { label: 'empty buffs', buffs: [] },
        { label: 'null buffs', buffs: null },
    ])('returns false when activeBuffs is $label', ({ buffs }) => {
        useRuntimeState.getRuntimeValue.mockReturnValue(buffs);

        expect(isInvisibilityActive('Ally1', campaignName)).toBe(false);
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
// exactly ONE live clock; FULL duration (Invisibility 'Up to 1 hour' ⇒
// {600,'rest'}); foreign (other buff name) AND sibling-target clocks survive
// byte-identical; no lingering entry ⇒ zero-write no-op (idempotent).
describe('invisibilityHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's backstop clock still rides the caster's store.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Invisibility' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Invisibility' }], appliedRound: 2, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Greater Invisibility' }], appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null };
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === 'TestWizard') return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyInvisibility(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock (the SISTER spell's
        // clock — the shared lane is keyed on the passed buffName) survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestWizard', 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], campaignName);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration
        // (owner law: 'Up to 1 hour' ⇒ 600 rounds + 'rest' ladder class).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestWizard',
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Invisibility' }],
            campaignName,
            rounds: 600,
            until: 'rest',
        });
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === 'TestWizard') return stored;
                return [];
            });

            await applyInvisibility(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'TestWizard', 'pendingExpirations', expect.any(Array), campaignName);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});
