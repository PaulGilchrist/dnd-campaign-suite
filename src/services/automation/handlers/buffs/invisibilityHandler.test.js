// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// Invisibility handler: thin adapter over invisibilityShared.js.
// This suite pins the regular-Invisibility contract (popup type, buff name
// 'Invisibility', the '_activeInvisibility_' tracking key consumed by
// concentration/rest/initiative code) and is the CANONICAL home for the shared
// apply mechanics in invisibilityShared.js (dedupe branches, nullish-store
// guards, self pronoun, multi-target formatting, S311 marker-release, S73
// clock-replace-on-stamp) — the greater lane delegates them here via its own
// header (its S73 block is a duplicate of this lane's; removal queued).
// Class A #1078 (the #1062 duration sibling): the retired `spell.duration ||
// 'Concentration, up to 1 hour'` fabrication is DELETED — both faces refuse
// LOUD with zero writes when the spell row carries no duration (the disk rows
// author it on BOTH rulesets).
// Class A #1110 (the #1092 range-guard twin): the retired `spell.range ||
// 'Touch'` fabrication is DELETED — a duration-present/range-less row refuses
// with the refusal popup + loud console.error (console-only per the owner
// ruling 2026-12-29 W13-A alignment — no refusal row; the 'range_missing'
// machine token retired with the row).
// NOTE (fixpass#504 Face A): the attack-end log clause ("Spell ends if target
// attacks...") is regular-Invisibility-ONLY — invisibilityShared.js gates the
// clause on the passed spell identity; pinned here (exact string, presence)
// and in the greater lane (exact string, absence).
// Trim notes (2026-12-25): the duration-refusal it.each collapsed to ONE case
// per face — an empty spell object and an absent spell ride the identical
// `action.spell || {}` path; the single-target beneficiary popup folded into
// the full-stamp pin (description assertion); the S311 inert control folded
// into the full-stamp pin (one-log-row assertion — an inert grant writes no
// release row); the S311 2024/2014 shapes consolidated into one parameterized
// test (identical buff-write leg, differing only in the stored condition);
// isInvisibilityActive true/false faces consolidated into one it.each. Do not
// re-add the trimmed shapes here.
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
    it('refuses with zero writes when the spell object is absent', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(
            { name: 'Invisibility', automation: {} },
            makePlayerStats(),
            campaignName,
            null,
        );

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
    // developer data-hole guard — console-only, NO invisibility_refused row
    // (the 'range_missing' machine token retired with the row). Healthy
    // control: the picker tests above pin the authored range riding verbatim.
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
        // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
        // refusal row — console-only, NO invisibility_refused row (owner
        // ruling 2026-12-29; the 'range_missing' machine token retired with
        // the row).
        expect(logService.addEntry).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    // null summary exercises the whole `combatSummary?.creatures || []`
    // fallback chain (an empty-creatures object rides the same `|| []` tail).
    it('returns empty creature list when there is no combat summary', async () => {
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

// ── applyInvisibility ────────────────────────────────────────────
// targetNames null/empty guard: the handler returns null on the decline
// shape BEFORE the duration guard (family entry contract); the greater lane
// pins that guard (healthy row + empty/null targetNames → null) — not
// repeated here.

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
        // Single-target popup names the true BENEFICIARY (the ally target, not
        // the caster — a caster-naming popup misattributed the gain).
        expect(result.payload.description).toBe('Ally1 gained Invisibility from Invisibility.');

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
        // pin of the full description (identity-gated clause). ONE row only:
        // an inert grant (no Hide marker) writes NO marker-release row — the
        // S311 inert-control pin (never fabricate a release).
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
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
    // these rows): the apply face refuses LOUD with ZERO writes. One case per
    // face — an empty spell object rides the identical `action.spell || {}`
    // path as an absent one (trimmed 2026-12-25).
    it('refuses with zero writes when the spell object is absent', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const action = { name: 'Invisibility', automation: { type: 'invisibility' } };
        const result = await applyInvisibility(action, makePlayerStats(), campaignName, null, ['Ally1']);

        expect(result.payload.description).toBe("Invisibility refused: the spell row's duration could not be resolved — zero writes.");
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledWith(
            '[invisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            undefined,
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
    // predates the spell), so the grant side releases the marker here. The two
    // ruleset shapes differ ONLY in the stored condition (2024 Hide granted the
    // condition; 2014 Hide wrote none) — one parameterized test.

    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };

    it.each([
        { label: '2024 shape — Hide already wrote the condition', conditions: ['invisible'], restampExpected: false },
        { label: '2014 shape — Hide wrote no condition', conditions: [], restampExpected: true },
    ])('S311 marker-first ($label): the Hide marker is released in the grant write and the release row is logged', async ({ conditions, restampExpected }) => {
        useRuntimeState.getRuntimeValue
            .mockReturnValueOnce([HIDE_MARKER])    // activeBuffs carries the Hide marker
            .mockReturnValueOnce(conditions);      // the condition Hide left behind

        await applyInvisibility(
            makeAction(),
            makePlayerStats(),
            campaignName,
            null,
            ['Ally1'],
        );

        // ONE buff write: the marker is filtered out AND the grant buff stamped.
        // The marker is GONE — leg 2 can never fire on this creature again, so a
        // Hide terminator (attack / cast / damage taken) cannot cut the spell's
        // duration short.
        const buffCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeBuffs' && call[0] === 'Ally1',
        );
        expect(buffCalls).toHaveLength(1);
        expect(buffCalls[0][2]).toEqual([
            { name: 'Invisibility', effect: 'invisible', duration: 'Up to 1 hour', sourceCharacter: 'TestWizard' },
        ]);

        // The condition follows the marker's absence: the 2014 shape stamps the
        // grant's condition; the 2024 shape leaves the existing row untouched
        // (the grant owns it — never re-stamp).
        const condCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeConditions' && call[0] === 'Ally1',
        );
        if (restampExpected) {
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Ally1',
                'activeConditions',
                expect.arrayContaining(['invisible']),
                campaignName,
            );
        } else {
            expect(condCalls).toHaveLength(0);
        }

        // TWO rows: the grant + the marker release (the release names the TARGET).
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            characterName: 'Ally1',
            abilityName: 'Invisibility',
            description: expect.stringContaining('Hide reveal marker was released'),
        }));
    });
});

// ── isInvisibilityActive ─────────────────────────────────────────

describe('invisibilityHandler.isInvisibilityActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        { label: 'the Invisibility buff with invisible effect is active', buffs: [{ name: 'Invisibility', effect: 'invisible', duration: '1_hour' }], expected: true },
        { label: 'the effect is wrong', buffs: [{ name: 'Invisibility', effect: 'some_other_effect' }], expected: false },
        { label: 'only a GreaterInvisibility buff exists', buffs: [{ name: 'GreaterInvisibility', effect: 'invisible' }], expected: false },
        { label: 'buffs are empty', buffs: [], expected: false },
        { label: 'buffs are null', buffs: null, expected: false },
    ])('returns $expected when $label', ({ buffs, expected }) => {
        useRuntimeState.getRuntimeValue.mockReturnValue(buffs);

        expect(isInvisibilityActive('Ally1', campaignName)).toBe(expected);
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