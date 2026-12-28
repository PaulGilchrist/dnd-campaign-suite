// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * resilientSphereService — trigger-service lane for the Resilient Sphere spell.
 *
 * Source identity (READ FIRST): src/services/rules/features/resilientSphereService.js —
 * a 59-line cast-trigger envelope forwarder. NOT an HP-absorption interceptor (not on the
 * applyDamage ZERO_HP_INTERCEPTORS chain) and NOT a charge/uses latch artifact: it touches no
 * store, no charges, no dice. Disk fronting: 5e row public/data/spells.json:8706 "Resilient
 * Sphere" and 2024 row public/data/2024/spells.json:9696 "Otiluke's Resilient Sphere"; both
 * declare automation.type "resilient_sphere" (:8732 / :9726) -> HANDLER_MAP
 * (src/services/automation/index.js:582). Name split across rulesets is the disk truth.
 *
 * Export map: single export `triggerResilientSphere` — LIVE: imported and called at
 * src/services/rules/spells/spellCastService/execution/triggerSpells.js:14/:213
 * (handleResilientSphere), which duplicates the name gate inline (chokepoint dup) and always
 * injects spellSaveDc into metaCtx (so tier-1 of the DC ladder is the production path).
 * Caller-side dispatch is pinned in the spellCastService lanes (they mock this service); the
 * service's own gate/resolution stays pinned independently here so a future non-special-cased
 * caller is safe.
 *
 * OWNED HERE (the whole service body):
 *  - name gate: lowercase() then strict === against the two literals (no trim — trailing-space
 *    near-miss falls through; one trailing-space row subsumes the includes/startsWith and
 *    trim-regression classes); `(spell.name || '')` falsy guard; gate derefs spell.name and
 *    playerStats OUTSIDE the try (golden TypeErrors propagate, console untouched).
 *  - saveDc coercion ladder: metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc ||
 *    8 + (proficiency || 2) — pinned per tier (metaCtx wins, spellAbilities fall-through,
 *    8+proficiency math, +2 default). The || chain's 0-swallow quirk is deliberately NOT
 *    pinned (Class A candidate, reported to the orchestrator); producer of real DCs is the
 *    caller, the service owns only this fallback ladder.
 *  - slotLevel ladder: metaCtx?.slotLevel || spell.level — Class A B5-13: both-nullish is a
 *    LOUD refusal (the retired `|| 4` disk-canon fabrication is pinned as refusal); level 0
 *    is a real value (cantrips) and must pass the == null guard. The metaCtx-side 0-swallow
 *    remains unpinned in source (same Class A candidate family).
 *  - exact full-set action envelope + 4-arg tuple to executeHandler; result identity pass-thru.
 *  - metaCtx forwarding: verbatim shallow copy. Line 48's `...(targetName &&
 *    { resilientSphereTargetName })` is INERT inline duplication — targetName is re-read from
 *    the same metaCtx that line 46 already spreads verbatim, so the guard can never add,
 *    change, or REMOVE a key. Pinned as verbatim copy-forwarding; '' vs missing targetName is
 *    handler-equivalent (falsy check at resilientSphereHandler.js:65), so no ''-specific row.
 *  - reject -> null with exact console.error bytes.
 *
 * NOT OWNED HERE (owner lanes, cited):
 *  - barrier mechanics / toggle / condition log / save roll: src/services/automation/
 *    handlers/spells/resilientSphereHandler.test.js (consumes
 *    action.metaCtx.resilientSphereTargetName at resilientSphereHandler.js:62; falsy falls
 *    back to 5e resolveTarget at :65).
 *  - caller dispatch through triggerSpells: spellCastService.noformula-services.test.js (5e)
 *    + earlyReturns-noDamage.test.js (2024); featureTriggers delegates it there.
 *
 * N/A declarations (grep evidence on the source file):
 *  - Store fake N/A: zero getRuntimeValue/setRuntimeValue/useRuntimeState/useSyncedState —
 *    no writes at all, so the 5-arg inert skipSync house pattern (#1405) cannot occur here.
 *  - NO-CLOCK POLICY: no Date.now / setTimeout / setInterval / round counters in source
 *    (grep clean). 'Immune to all damage ... until the spell ends' duration lives purely in
 *    the handler lane; zero expiry numbers are stored here.
 *  - Dice N/A: zero dice rolled in this lane (the DEX save is rolled downstream in the
 *    handler lane).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerResilientSphere } from './resilientSphereService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const mockedExecuteHandler = vi.mocked(executeHandler);

const FULL_NAME = "Otiluke's Resilient Sphere"; // 2024 disk row (2024/spells.json:9696)
const SHORT_NAME = 'Resilient Sphere';          // 5e disk row (spells.json:8706)
const campaignName = 'TestCampaign';
const mapName = 'testMap';

const fullStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
    proficiency: 4,
};

const call = (spell = { name: SHORT_NAME, level: 4 }, metaCtx = {}, stats = fullStats) =>
    triggerResilientSphere(spell, metaCtx, stats, campaignName, mapName);

const lastAction = () => {
    expect(mockedExecuteHandler).toHaveBeenCalledTimes(1);
    return mockedExecuteHandler.mock.calls[0][0];
};

describe('resilientSphereService — triggerResilientSphere', () => {
    beforeEach(() => {
        // reset (not clear) so a stale mockResolvedValue from one test can never leak.
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('name gate: lowercase + strict ===, no trim, falsy guard', () => {
        it.each([
            // Real disk near-misses + structural regression classes, one row each:
            { label: '5e Freezing Sphere (same "Sphere" family)', spell: { name: 'Freezing Sphere', level: 6 } },
            { label: "2024 Otiluke's Freezing Sphere (shares the Otiluke's prefix)", spell: { name: "Otiluke's Freezing Sphere", level: 7 } },
            { label: 'trailing-space near-miss (strict === — no trim/includes/startsWith)', spell: { name: `${SHORT_NAME} `, level: 4 } },
            { label: 'missing name (falsy guard — no TypeError)', spell: { level: 4 } },
        ])('returns null and never calls executeHandler: $label', async ({ spell }) => {
            const result = await call(spell);

            expect(result).toBeNull();
            expect(mockedExecuteHandler).toHaveBeenCalledTimes(0);
        });

        it.each([
            { label: '2024 disk name', name: FULL_NAME },
            { label: '5e disk name', name: SHORT_NAME },
            { label: 'all-uppercase (lowercase() gate)', name: "OTILUKE'S RESILIENT SPHERE" },
        ])('matches $label and passes the handler result through by identity', async ({ name }) => {
            const sentinel = { success: true, via: name };
            mockedExecuteHandler.mockResolvedValue(sentinel);

            const result = await call({ name, level: 4 });

            expect(mockedExecuteHandler).toHaveBeenCalledTimes(1);
            // identity: same object, not a copy — pass-through pinned per row.
            expect(result).toBe(sentinel);
        });

        it('rejects with golden TypeErrors when spell or playerStats is undefined (deref runs outside try)', async () => {
            const consoleSpy = vi.spyOn(console, 'error');

            // bypass call()'s default param — must pass literal undefined/null to reach the deref
            await expect(triggerResilientSphere(undefined, {}, fullStats, campaignName, mapName))
                .rejects.toThrow(TypeError);
            await expect(triggerResilientSphere(null, {}, fullStats, campaignName, mapName))
                .rejects.toThrow(TypeError);
            await expect(
                triggerResilientSphere({ name: SHORT_NAME, level: 4 }, {}, undefined, campaignName, mapName)
            ).rejects.toThrow(TypeError);

            expect(mockedExecuteHandler).toHaveBeenCalledTimes(0);
            expect(consoleSpy).toHaveBeenCalledTimes(0);
        });
    });

    describe('action envelope and argument tuple', () => {
        it('hands executeHandler the exact full action object and exact argument tuple', async () => {
            // Class A #1089: the fixture carries the disk row's authored
            // automation block (2024 "Otiluke's Resilient Sphere" authors
            // duration 'Concentration, up to 1 minute') — the service threads
            // its duration onto the synthesized automation (the handler's
            // validate-first guard refuses a row without one).
            const spell = {
                name: FULL_NAME,
                level: 4,
                school: 'Abjuration',
                automation: { type: 'resilient_sphere', saveDc: 'ability', saveType: 'DEX', duration: 'Concentration, up to 1 minute' },
            };
            const sentinel = { type: 'popup' };
            mockedExecuteHandler.mockResolvedValue(sentinel);

            const result = await call(spell);

            // Full-set envelope: exact key sets (no objectContaining) pin that nothing extra
            // is smuggled onto action or automation, and metaCtx:{} is always present.
            expect(mockedExecuteHandler).toHaveBeenCalledWith(
                {
                    name: FULL_NAME,
                    automation: { type: 'resilient_sphere', saveDc: 15, saveType: 'DEX', duration: 'Concentration, up to 1 minute' },
                    spell,
                    spellSlotLevel: 4,
                    metaCtx: {},
                },
                fullStats,
                campaignName,
                mapName,
            );
            expect(lastAction().spell).toBe(spell);
            expect(result).toBe(sentinel);
        });

        it('threads a duration-less row honestly: automation.duration rides undefined (the handler guard owns refusal — the service never invents)', async () => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call({ name: SHORT_NAME, level: 4 });

            expect(lastAction().automation.duration).toBeUndefined();
        });

        it.each([
            { label: 'metaCtx.spellSaveDc wins over spellAbilities', metaCtx: { spellSaveDc: 18 }, stats: fullStats, expected: 18 },
            { label: 'no metaCtx DC: falls to spellAbilities.saveDc', metaCtx: {}, stats: fullStats, expected: 15 },
        ])('saveDc $label -> $expected', async ({ metaCtx, stats, expected }) => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call({ name: SHORT_NAME, level: 4 }, metaCtx, stats);

            expect(lastAction().automation.saveDc).toBe(expected);
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row —
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
        it.each([
            { label: 'corrupt row: no spellAbilities, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', metaCtx: {}, stats: { name: 'Wizard', proficiency: 3 } },
            { label: 'corrupt row: proficiency missing — the retired `8 + 2` rung fabricated 10', metaCtx: {}, stats: { name: 'Wizard' } },
        ])('saveDc $label refuses a fabricated DC (Class A, gated item 2)', async ({ metaCtx, stats }) => {
            mockedExecuteHandler.mockResolvedValue(null);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await expect(call({ name: SHORT_NAME, level: 4 }, metaCtx, stats))
                    .rejects.toThrow('spell save DC is required for resilient sphere');
                expect(mockedExecuteHandler).not.toHaveBeenCalled();
                expect(consoleSpy).toHaveBeenCalled();
            } finally {
                consoleSpy.mockRestore();
            }
        });

        it.each([
            { label: 'metaCtx.slotLevel wins over spell.level', spell: { name: SHORT_NAME, level: 4 }, metaCtx: { slotLevel: 6 }, expected: 6 },
            { label: 'falls back to spell.level', spell: { name: SHORT_NAME, level: 6 }, metaCtx: {}, expected: 6 },
            { label: 'spell.level 0 flows as the real level 0 (cantrip — the == null guard, not a falsy check)', spell: { name: SHORT_NAME, level: 0 }, metaCtx: {}, expected: 0 },
        ])('slotLevel $label -> $expected', async ({ spell, metaCtx, expected }) => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call(spell, metaCtx, fullStats);

            expect(lastAction().spellSlotLevel).toBe(expected);
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
        // (the retired `|| 4` tail fabricated the rules default for a corrupt row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            mockedExecuteHandler.mockResolvedValue(null);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            await expect(call({ name: SHORT_NAME })).rejects.toThrow('slot level is required for resilient sphere');
            expect(consoleSpy).toHaveBeenCalledWith('[resilientSphereService] triggerResilientSphere: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(mockedExecuteHandler).not.toHaveBeenCalled();
        });
    });

    describe('metaCtx forwarding — verbatim shallow copy', () => {
        it('forwards every metaCtx key verbatim as an untouched copy (the :48 targetName guard is inert dup)', async () => {
            mockedExecuteHandler.mockResolvedValue(null);
            const metaCtx = { resilientSphereTargetName: 'AllyPlayer', slotLevel: 5, fromModal: true };

            await call({ name: SHORT_NAME, level: 4 }, metaCtx);

            expect(lastAction().metaCtx).toEqual(metaCtx);
            // spread copy: new object identity, caller's input untouched (purity)
            const action = mockedExecuteHandler.mock.calls[0][0];
            expect(action.metaCtx).not.toBe(metaCtx);
            expect(metaCtx).toEqual({ resilientSphereTargetName: 'AllyPlayer', slotLevel: 5, fromModal: true });
        });

        it('tolerates undefined metaCtx -> exactly {}', async () => {
            mockedExecuteHandler.mockResolvedValue(null);

            // call()'s default param would mask undefined into {} — invoke with the literal
            // so the service's own nullish spread tolerance is what gets pinned.
            await triggerResilientSphere({ name: SHORT_NAME, level: 4 }, undefined, fullStats, campaignName, mapName);

            expect(lastAction().metaCtx).toEqual({});
        });
    });

    describe('failure lane', () => {
        it('returns null and logs the exact bytes with the identical error object when executeHandler rejects', async () => {
            const error = new Error('Handler failed');
            mockedExecuteHandler.mockRejectedValue(error);
            const consoleSpy = vi.spyOn(console, 'error');

            const result = await call();

            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                '[resilientSphereService] Failed to execute Resilient Sphere handler:',
                error,
            );
        });
    });
});