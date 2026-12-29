// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
// Handler-only lane for zealousPresenceHandler.js (producer seam): handle() gating
// (already-active refusal, uses/rage resource management, 60-ft range-gated chooser
// modal) and confirmZealousPresence() (activation marker, toggleBuff producer shape,
// expiration registration, campaign-log entry, confirmation popup). Consumer seam
// (per-target buff attribution through the real buffToggle lookup) lives in
// handlePlayerSaveDamage.zealousPresence.test.js — not duplicated here.
// Refusal rows (W13=A): each exhausted leg logs exactly one campaign-log row via
// logFeatureRefusal (uses-exhausted vs uses+rage-pool-both-empty compound token) —
// censuses pinned below. The already-active popup remains unlogged, pinned by the
// zero-write census in the first test.
// 2026-12-24 trim pass: corrupt-bucket guard tables reduced to the two
// discriminating coercions per guard (NaN-producing input + Infinity); the finite
// numeric-string rage face folded into the resource flow table; the unset-uses
// baseline is pinned by the flow table's usesMax row (a guard mis-refusing the
// absent face returns a popup, failing the modal assertion); the FT-046 zero-target
// regression is pinned by the zero-write census + the already-active gate test
// (no stamp ⇒ no latch), with the tracked-resource spend face folded into that
// census; the exhausted-table 'on_long_rest' row removed (identical code path to
// the no-recharge row; the disk row authors long_rest_or_expend_rage).
// Duration policy: the handler forwards authored combat-scoped duration strings
// verbatim to toggleBuff (no minutes×10 clock); expiration carries no rounds field
// and is keyed to the barbarian's next turn via expireOnCreatureName.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({ id: 1 }),
}));

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, confirmZealousPresence } from './zealousPresenceHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const playerName = 'TestBarbarian';

function makeAction(overrides = {}) {
    return {
        name: 'Zealous Presence',
        automation: {
            type: 'passive_rule',
            effect: 'zealous_presence',
            targets: 10,
            duration: 'until_start_of_next_turn',
            // Class A #1115 (S43) fixture migration (disk shape): the 2024
            // Zealous Presence row authors range '60 ft' — the retired
            // `|| '60_ft'` tail is gone; a block without a range refuses
            // (corrupt pin below).
            range: '60 ft',
            ...overrides,
        },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 10,
        automation: { passives: [], actions: [] },
        ...overrides,
    };
}

// Runtime reads are keyed lookups; missing keys resolve undefined (falsy
// zealousPresenceActive, so handle() proceeds past the already-active gate).
function mockRuntime(values = {}) {
    useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => values[key]);
}

const EXHAUSTED_POPUP = (action) => ({
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Zealous Presence',
        description: 'Zealous Presence has been used and cannot be used again until a long rest.',
        automation: action.automation,
    },
});

// W13=A (unlogged-refusal fix 2026-12-15): each exhausted leg logs exactly
// one refusal row — the plain uses-exhausted leg vs. the compound
// uses+rage-pool-empty leg (illusorySelfHandler no_uses_remaining_no_slots
// token precedent). Module-level: both the handle-describe censuses and the
// confirm-describe W10(a) refusal pin read these.
const USES_EXHAUSTED_LOG = {
    reason: 'no_uses_remaining',
    description: 'Zealous Presence refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
};
const RAGE_POOL_ALSO_EMPTY_LOG = {
    reason: 'no_uses_remaining_no_rage_points',
    description: 'Zealous Presence refused: no uses remaining and no Rage points available to expend instead (recharges on a Long Rest). Nothing spent.',
};

// ── handle() ─────────────────────────────────────────────────────

describe('zealousPresenceHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
        getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Enemy1' }, { name: 'Enemy2' }, { name: 'Ally1' }],
        });
    });

    it('already active: returns the already-active popup and consults nothing else (no uses read, no write, no combat context, no log)', async () => {
        mockRuntime({ zealousPresenceActive: true });
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Zealous Presence',
                description: 'Zealous Presence is already active.',
                automation: action.automation,
            },
        });
        // Only the activation flag was read — the uses/rage lane never runs.
        expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
            [playerName, 'zealousPresenceActive', campaignName],
        ]);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        {
            label: 'decrements tracked uses (runtime hit)',
            automation: { uses: 1 },
            runtime: { zealousPresenceUses: 1 },
            expectedSpend: [playerName, 'zealousPresenceUses', 0, campaignName],
        },
        {
            label: 'defaults a missing runtime use counter to automation uses',
            automation: { uses: 1 },
            runtime: {},
            expectedSpend: [playerName, 'zealousPresenceUses', 0, campaignName],
        },
        {
            label: 'resolves maxUses from usesMax when uses is absent',
            automation: { usesMax: 2 },
            runtime: {},
            expectedSpend: [playerName, 'zealousPresenceUses', 1, campaignName],
        },
        {
            label: 'routes reads and writes through a custom resourceKey',
            automation: { uses: 1, resourceKey: 'customUsesKey' },
            runtime: { customUsesKey: 1 },
            expectedSpend: [playerName, 'customUsesKey', 0, campaignName],
        },
        {
            label: 'expend_rage recharge: spends rage when uses are exhausted',
            automation: { uses: 1, recharge: 'long_rest_or_expend_rage' },
            runtime: { zealousPresenceUses: 0, ragePoints: 3 },
            expectedSpend: [playerName, 'ragePoints', 2, campaignName],
        },
        {
            label: 'expend_rage recharge: falls back to _trackedResources.ragePoints when runtime rage is null',
            automation: { uses: 1, recharge: 'long_rest_or_expend_rage' },
            runtime: { zealousPresenceUses: 0, ragePoints: null },
            stats: { _trackedResources: { ragePoints: { current: 2 } } },
            expectedSpend: [playerName, 'ragePoints', 1, campaignName],
        },
        {
            // The finiteness gate checks finiteness, not typeof — '3' coerces
            // finite and must ride the historical path (no over-refusal).
            label: 'finite numeric-string ragePoints passes the finiteness gate (no over-refusal)',
            automation: { uses: 1, recharge: 'long_rest_or_expend_rage' },
            runtime: { zealousPresenceUses: 0, ragePoints: '3' },
            expectedSpend: [playerName, 'ragePoints', 2, campaignName],
        },
    ])('$label: opens the chooser modal with zero writes (W10(a)) and spends exactly once at confirm', async ({ automation, runtime, stats, expectedSpend }) => {
        mockRuntime(runtime);
        const action = makeAction(automation);

        const result = await handle(action, makePlayerStats(stats), campaignName, null);

        expect(result.type).toBe('modal');
        // W10(a) (artifact-678 rank 88 fleet audit): the picker-open leg is
        // zero-write — a cancelled pick (onSkip) wastes no use/rage point.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

        await confirmZealousPresence(action, makePlayerStats(stats), campaignName, ['Enemy1']);

        // The ONE spend for the press at confirm, then the activation flag.
        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
            expectedSpend,
            [playerName, 'zealousPresenceActive', true, campaignName],
        ]);
    });

    // W13=A (unlogged-refusal fix 2026-12-15): each exhausted leg logs exactly
    // one refusal row — the plain uses-exhausted leg vs. the compound
    // uses+rage-pool-empty leg (illusorySelfHandler no_uses_remaining_no_slots
    // token precedent). Popups and zero-write censuses unchanged.

    // Two branches of expendRageOrRefuse, one row each: a recharge value that
    // is NOT the rage token (the no-recharge face is pinned confirm-side by the
    // picker-dwell refusal test) and the rage-payment leg with an empty pool.
    it.each([
        { label: 'recharge on_long_rest', automation: { uses: 1, recharge: 'on_long_rest' }, runtime: { zealousPresenceUses: 0 }, refusalLog: USES_EXHAUSTED_LOG },
        {
            label: 'expend_rage recharge with zero rage (runtime and tracked)',
            automation: { uses: 1, recharge: 'long_rest_or_expend_rage' },
            runtime: { zealousPresenceUses: 0, ragePoints: 0 },
            refusalLog: RAGE_POOL_ALSO_EMPTY_LOG,
        },
    ])('exhausted ($label): returns the used-up popup with a zero-write census and exactly one refusal row', async ({ automation, runtime, refusalLog }) => {
        mockRuntime(runtime);
        const action = makeAction(automation);

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result).toEqual(EXHAUSTED_POPUP(action));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'zealous_presence_refused',
            characterName: playerName,
            abilityName: 'Zealous Presence',
            ...refusalLog,
        }));
    });

    // ── Corrupt ragePoints bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): the rage
    // payment leg coerces the stored bucket through Number(), and `NaN <= 0` is
    // FALSE — pre-fix the gate PASSED and the spend wrote NaN-1 (NaN) into the
    // runtime store. Validate-first: invalid bucket → loud console.error naming
    // the defect, the used-up popup, ZERO writes, no refusal-log row (a corrupt
    // store is NOT a uses-exhausted W13=A row). Finite faces (numeric strings
    // included) are untouched — this checks finiteness, not typeof; the finite-
    // string face is pinned in the flow table above. Two faces discriminate the
    // guard: a NaN-producing input and a non-finite number ({} / NaN literals
    // coerce exactly like 'abc' through Number()).
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when stored ragePoints is %s — NaN would sail past `<= 0` and be spent', async (_label, rage) => {
        mockRuntime({ zealousPresenceUses: 0, ragePoints: rage });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = makeAction({ uses: 1, recharge: 'long_rest_or_expend_rage' });
            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual(EXHAUSTED_POPUP(action));
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[zealousPresence] Refusing rage-point spend — stored ragePoints is not a finite number:',
                playerName, rage,
            );
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE TIER-2 (c)
    // defense-in-depth, census lane 1) ───
    // The uses read coerces through Number(); `NaN > 0` is FALSE and the face
    // falls THROUGH to the rage-payment leg — guarded only against a corrupt
    // ragePoints bucket, so a HEALTHY rage pool would MIS-CHARGE (the bounded
    // face: 1 rage point spent on a corrupt uses counter, then the activation
    // commits). TWO-operand presence form (default leg = data-authored maxUses,
    // not provably finite): only a PRESENT non-finite stored bucket is refused,
    // BEFORE the payment-leg fall-through. Defect-naming popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a uses-exhausted W13=A row).
    // Two faces discriminate the guard: a NaN-producing input and a non-finite
    // number ({} / NaN literals coerce exactly like 'abc' through Number()).
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when stored zealousPresenceUses is %s — the mis-charge leg (rage payment) never fires', async (_label, uses) => {
        // Healthy rage pool + expend_rage recharge: pre-fix the corrupt uses
        // counter fell through and PAID a rage point. The guard kills that face
        // at the entry read.
        mockRuntime({ zealousPresenceUses: uses, ragePoints: 3 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = makeAction({ uses: 1, recharge: 'long_rest_or_expend_rage' });
            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Zealous Presence',
                    description: 'Zealous Presence could not be used — its stored zealousPresenceUses counter is invalid. Nothing was spent.',
                    automation: action.automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[zealousPresence] Refusing uses gate — stored zealousPresenceUses is not a finite number:',
                playerName, uses,
            );
            // The bounded mis-charge face is DEAD: no rage spend, no activation,
            // no modal, no refusal-log row.
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('refuses at confirm with zero commit when the stored uses bucket is corrupt — the spend leg never runs', async () => {
        // The confirm leg re-reads the SAME bucket through expendUseOrRage; the
        // guard covers it too — no rage spend, no flag stamp, no buffs, no log.
        mockRuntime({ zealousPresenceUses: 'abc', ragePoints: 3 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = makeAction({ uses: 1, recharge: 'long_rest_or_expend_rage' });
            const result = await confirmZealousPresence(action, makePlayerStats(), campaignName, ['Enemy1']);

            expect(result.payload.description).toBe(
                'Zealous Presence could not be used — its stored zealousPresenceUses counter is invalid. Nothing was spent.',
            );
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(toggleBuff).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('opens the chooser modal with the full payload: untracked (maxUses 0) writes nothing, lenient non-self targets pass the 60-ft gate, default maxTargets 10', async () => {
        const action = makeAction();
        const playerStats = makePlayerStats();

        const result = await handle(action, playerStats, campaignName, null);

        expect(result).toEqual({
            type: 'modal',
            modalName: 'zealousPresenceTarget',
            payload: {
                action,
                playerStats,
                campaignName,
                // Gridless mode resolves lenient, but the gate is consulted
                // for every non-self creature (none of the default set is self).
                creatureTargets: [{ name: 'Enemy1' }, { name: 'Enemy2' }, { name: 'Ally1' }],
                maxTargets: 10,
            },
        });
        // No uses/usesMax configured → the resource lane reads and writes nothing.
        expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
            [playerName, 'zealousPresenceActive', campaignName],
        ]);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(isWithinRange.mock.calls).toEqual([
            [playerName, 'Enemy1', 60],
            [playerName, 'Enemy2', 60],
            [playerName, 'Ally1', 60],
        ]);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        { label: 'automation.targets passed through', targets: 5, expected: 5 },
        { label: 'missing automation.targets falls back to 10', targets: undefined, expected: 10 },
    ])('maxTargets ($label)', async ({ targets, expected }) => {
        const action = makeAction();
        if (targets === undefined) {
            delete action.automation.targets;
        } else {
            action.automation.targets = targets;
        }

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result.payload.maxTargets).toBe(expected);
    });

    it('CLA-394: range-gates chooser targets at 60 ft, excluding self before the gate is even consulted', async () => {
        getCombatContext.mockResolvedValue({
            creatures: [{ name: 'TestBarbarian' }, { name: 'AllyNear' }, { name: 'AllyFar' }],
        });
        isWithinRange.mockImplementation(async (_src, target) => target !== 'AllyFar');

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('modal');
        expect(result.payload.creatureTargets).toEqual([{ name: 'AllyNear' }]);
        // Self is never range-checked; every other creature is, exactly once, at 60 ft.
        expect(isWithinRange.mock.calls).toEqual([
            [playerName, 'AllyNear', 60],
            [playerName, 'AllyFar', 60],
        ]);
    });

    // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2): the
    // retired `auto.range || '60_ft'` tail is DELETED — a missing/blank range
    // refuses LOUD with the refusal popup, NO row (Class C W13-A alignment,
    // owner ruling 2026-12-29 — refusalLog.js:7-8 keeps developer data-hole
    // guards console-only; the 'range_missing' machine token retired with the
    // row; the rule-blocked no_uses faces keep theirs). The 2024 disk row
    // authors '60 ft', so this face only ever fired on corrupt rows. The
    // healthy control is the CLA-394 pin above (disk row range '60 ft' →
    // byte-identical chooser gate). handle() gates ONLY (W10(a) zero-write
    // picker-open leg) — the refusal costs nothing.
    it.each([
        { label: 'range is missing', overrides: { range: undefined } },
        { label: 'range is blank', overrides: { range: '  ' } },
    ])('refuses with zero writes when the $label (Class A #1115 — the fabricated 60-ft tail is DELETED)', async ({ overrides }) => {
        mockRuntime({});
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(makeAction(overrides), makePlayerStats(), campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Zealous Presence',
                description: "Zealous Presence refused: the automation block's range could not be resolved. Nothing spent.",
                automation: makeAction(overrides).automation,
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[zealousPresenceHandler] Automation block carries no range — refusing the chooser with zero writes (never fabricate):',
            makeAction(overrides).automation,
        );
        // W13-A (refusalLog.js:7-8): a corrupt automation range is NOT a
        // rules refusal row — console-only, NO zealous_presence_refused row
        // (owner ruling 2026-12-29; the 'range_missing' machine token retired
        // with the row). The addEntry mock stays so the zero-row pin is a
        // real falsifier.
        expect(addEntry).not.toHaveBeenCalled();
        // Zero writes + the chooser never opens: no spend, no combat read, no range gate.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(isWithinRange).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

// ── confirmZealousPresence() ─────────────────────────────────────

describe('zealousPresenceHandler.confirmZealousPresence', () => {
    const ACTIVE_WRITE = [playerName, 'zealousPresenceActive', true, campaignName];

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('commits two targets: exact activation write, per-target toggleBuff and expiration shapes, exact log entry, full confirmation popup', async () => {
        const action = makeAction();

        const result = await confirmZealousPresence(action, makePlayerStats(), campaignName, ['Enemy1', 'Enemy2']);

        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([ACTIVE_WRITE]);
        // CLA-394: barbarian is the source argument so buff attribution reads
        // sourceCharacter=<barbarian>, not the target.
        expect(toggleBuff.mock.calls).toEqual([
            [playerName, 'Zealous Presence', { effect: 'advantage_attacks_and_saves', duration: 'until_start_of_next_turn' }, campaignName, 'Enemy1'],
            [playerName, 'Zealous Presence', { effect: 'advantage_attacks_and_saves', duration: 'until_start_of_next_turn' }, campaignName, 'Enemy2'],
        ]);
        // No rounds field: expiration is keyed to the barbarian's next turn.
        expect(addExpiration.mock.calls).toEqual([
            [{
                attackerName: playerName,
                targetName: 'Enemy1',
                effects: [
                    { type: 'remove_active_buff', buffName: 'Zealous Presence' },
                    { type: 'clear_runtime_value', creatureName: playerName, key: 'zealousPresenceActive' },
                ],
                campaignName,
                expireOnCreatureName: playerName,
            }],
            [{
                attackerName: playerName,
                targetName: 'Enemy2',
                effects: [
                    { type: 'remove_active_buff', buffName: 'Zealous Presence' },
                    { type: 'clear_runtime_value', creatureName: playerName, key: 'zealousPresenceActive' },
                ],
                campaignName,
                expireOnCreatureName: playerName,
            }],
        ]);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Zealous Presence',
            description: `${playerName} activated Zealous Presence, granting Advantage on attack rolls and saving throws to Enemy1, Enemy2 until the start of their next turn.`,
            timestamp: expect.any(Number),
        });
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Zealous Presence',
                automationType: 'passive_rule',
                description: 'Zealous Presence activated! Granting Advantage on attack rolls and saving throws to 2 target(s) (Enemy1, Enemy2).',
                automation: action.automation,
            },
        });
    });

    it('caps the commit at automation.targets: first two survive, third is dropped everywhere', async () => {
        const action = makeAction({ targets: 2 });

        const result = await confirmZealousPresence(action, makePlayerStats(), campaignName, ['Enemy1', 'Enemy2', 'Enemy3']);

        expect(toggleBuff.mock.calls.map((c) => c[4])).toEqual(['Enemy1', 'Enemy2']);
        expect(addExpiration.mock.calls.map((c) => [c[0].targetName])).toEqual([['Enemy1'], ['Enemy2']]);
        expect(result.payload.description).toBe(
            'Zealous Presence activated! Granting Advantage on attack rolls and saving throws to 2 target(s) (Enemy1, Enemy2).',
        );
    });

    // FT-046 slice-then-gate (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the activation flag
    // stamp AND the per-target grants AND the resource spend gate on a
    // NON-EMPTY slice. Pre-fix a zero-target confirm stamped
    // zealousPresenceActive with its clear-expiration trapped inside the
    // per-target loop — the flag stuck TRUE forever and the handle()
    // already-active gate blocked every future use (the worst variant of the
    // family). The honest event record (log row + popup) stays unconditional.
    // The zero-write census here IS the regression pin: no stamp is possible
    // (setRuntimeValue is the only write path), and the already-active gate
    // behavior with a set flag is pinned by the first handle() test — so an
    // empty confirm can never brick future uses.
    it.each([
        ['empty array', []],
        ['undefined', undefined],
    ])('a commit with %s selected targets spends NOTHING, stamps no flag and grants nothing — zero-write census', async (_label, selected) => {
        // Tracked resource present: the spend leg sits INSIDE the non-empty
        // slice gate, so an empty selection burns no use either.
        mockRuntime({ zealousPresenceUses: 1 });
        const result = await confirmZealousPresence(makeAction({ uses: 1 }), makePlayerStats(), campaignName, selected);

        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(toggleBuff).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('to no one until the start of their next turn.'),
        }));
        expect(result.payload.description).toBe(
            'Zealous Presence activated! Granting Advantage on attack rolls and saving throws to 0 target(s) (none).',
        );
    });

    // ── W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit) ──
    // The ONE use/rage decrement for the whole press lives in confirm: the
    // picker-open leg (handle) is zero-write, a cancelled pick wastes
    // nothing, and a confirmed pick spends exactly once (pinned in the
    // handle-describe flow census above).

    it('refuses at confirm with the W13 row when uses are exhausted during picker dwell — ZERO spend, ZERO commit', async () => {
        mockRuntime({ zealousPresenceUses: 0 });
        const action = makeAction({ uses: 1 });

        const result = await confirmZealousPresence(action, makePlayerStats(), campaignName, ['Enemy1']);

        expect(result).toEqual(EXHAUSTED_POPUP(action));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(toggleBuff).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'zealous_presence_refused',
            characterName: playerName,
            abilityName: 'Zealous Presence',
            ...USES_EXHAUSTED_LOG,
        }));
    });

    it.each([
        { label: 'custom automation.duration is forwarded verbatim', patch: (a) => { a.automation.duration = 'one_round'; }, expected: 'one_round' },
        { label: 'missing automation.duration falls back to until_start_of_next_turn', patch: (a) => { delete a.automation.duration; }, expected: 'until_start_of_next_turn' },
    ])('duration policy ($label): no clock conversion, the string rides to toggleBuff untouched', async ({ patch, expected }) => {
        const action = makeAction();
        patch(action);

        await confirmZealousPresence(action, makePlayerStats(), campaignName, ['Enemy1']);

        expect(toggleBuff.mock.calls).toEqual([
            [playerName, 'Zealous Presence', { effect: 'advantage_attacks_and_saves', duration: expected }, campaignName, 'Enemy1'],
        ]);
    });

    it('a rejected campaign log is caught and error-logged without breaking the commit', async () => {
        const failure = new Error('Log service unavailable');
        addEntry.mockRejectedValueOnce(failure);
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);
        try {
            const result = await confirmZealousPresence(makeAction(), makePlayerStats(), campaignName, ['Enemy1']);

            expect(consoleSpy).toHaveBeenCalledWith('[zealousPresence] Error:', failure);
            expect(result.type).toBe('popup');
            expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([ACTIVE_WRITE]);
        } finally {
            consoleSpy.mockRestore();
        }
    });
});
