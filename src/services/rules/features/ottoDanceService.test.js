// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * ottoDanceService — trigger-service lane for Otto's Irresistible Dance.
 *
 * Source identity (READ FIRST): src/services/rules/features/ottoDanceService.js —
 * a 46-line spell-cast trigger shim (2024-style epic-boon name in the spell list;
 * not an item, not a class feature). Single export `triggerOttoDance`, LIVE:
 * called at src/services/rules/spells/spellCastService/execution/triggerSpells.js:205
 * (handleOttoDance), which duplicates the name gate inline (chokepoint dup) and always
 * injects spellSaveDc — the service's own gate/resolution stays pinned independently so a
 * future non-special-cased caller is safe.
 *
 * Coverage ownership (siblings verified — no overlap):
 *  - wrapper leg (wrapper spread → trigger metaCtx): triggerSpells.transport.test.js.
 *  - handler leg (dance compulsion, save roll, charm-immunity oracle):
 *    ottosDanceHandler.test.js; reroll decision createRollConditionSaveHandler.test.jsx;
 *    te registry row targetEffectDefinitions.test.js; clear side
 *    clearAllExpirationEffects_rest_cleanup.test.js. All spellCastService tests MOCK
 *    triggerOttoDance — the service body itself is owned HERE and only here.
 *
 * OWNED HERE (the whole service body):
 *  - name gate: strict lowercase === against the two literals, NO trim (trailing-space
 *    near-miss intentionally falls through), falsy-name `(spell.name || '')` guard,
 *    gate runs OUTSIDE the try (undefined spell = golden TypeError). Negative-gate rows
 *    cover distinct branches only: mismatch, falsy guard, no-trim (empty/null-name and
 *    typo variants are same-branch duplicates — trimmed).
 *  - saveDc resolution: metaCtx?.spellSaveDc || spellAbilities?.saveDc || 8+(prof||2)
 *    (|| chain swallows 0 — pinned).
 *  - slotLevel resolution: metaCtx?.slotLevel || spell.level — Class A B5-13:
 *    metaCtx-side 0-swallow into a real spell.level remains; both-nullish is a
 *    LOUD refusal (the retired `|| 6` tail is pinned as refusal).
 *  - exact action envelope + full argument tuple handed to executeHandler (CONSOLIDATED
 *    with the B2-4 roster transport: one it.each, two rows, differing only in the 5th
 *    arg — undefined when metaCtx carries no roster, the roster BY REFERENCE when it does).
 *  - result identity pass-through, reject -> null with exact console.error payload.
 *
 * N/A declarations (grep evidence on the source file):
 *  - Store fake N/A: ottoDanceService.js contains no getRuntimeValue/setRuntimeValue/
 *    useRuntimeState/useSyncedState — zero store access; only collaborator is
 *    executeHandler, stubbed below.
 *  - NO-CLOCK POLICY: no Date.now / setTimeout / setInterval in the source (grep clean).
 *    'Until save ends' duration lives purely in the handler lane; zero expiry numbers
 *    are stored here.
 *  - HP pair N/A: source performs no HP writes.
 *  - Dice N/A: no dice rolled in the service (saves are rolled downstream).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerOttoDance } from './ottoDanceService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const mockedExecuteHandler = vi.mocked(executeHandler);

const OTTO = "Otto's Irresistible Dance";
const campaignName = 'TestCampaign';
const mapName = 'testMap';

const fullStats = {
    name: 'Bard',
    spellAbilities: { saveDc: 16, modifier: 4, spellCastingAbility: 'Charisma', toHit: 10 },
    proficiency: 4,
};

const call = (spell = { name: OTTO, level: 6 }, metaCtx = {}, stats = fullStats) =>
    triggerOttoDance(spell, metaCtx, stats, campaignName, mapName);

const lastAction = () => {
    expect(mockedExecuteHandler).toHaveBeenCalledTimes(1);
    return mockedExecuteHandler.mock.calls[0][0];
};

describe('ottoDanceService — triggerOttoDance', () => {
    beforeEach(() => {
        // reset (not clear) so a stale mockResolvedValue from one test can never leak.
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('name gate: strict lowercase ===, no trim, falsy guard', () => {
        it.each([
            { label: 'different spell', spell: { name: 'Vicious Mockery', level: 0 } },
            { label: 'missing name (falsy guard)', spell: { level: 6 } },
            { label: 'trailing-space near-miss (strict ===, no trim)', spell: { name: `${OTTO} `, level: 6 } },
        ])('returns null and never calls executeHandler: $label', async ({ spell }) => {
            const result = await call(spell);

            expect(result).toBeNull();
            expect(mockedExecuteHandler).not.toHaveBeenCalled();
        });

        it.each([
            { label: 'canonical name', name: OTTO },
            { label: 'all-uppercase (case-insensitive gate)', name: "OTTO'S IRRESISTIBLE DANCE" },
            { label: 'alternate short name', name: 'irresistible dance' },
        ])('matches $label and passes the handler result through by identity', async ({ name }) => {
            const sentinel = { success: true, via: name };
            mockedExecuteHandler.mockResolvedValue(sentinel);

            const result = await call({ name, level: 6 });

            expect(mockedExecuteHandler).toHaveBeenCalledTimes(1);
            // identity: same object, not a copy — pass-through pinned per row.
            expect(result).toBe(sentinel);
        });

        it('rejects with TypeError when spell is undefined (gate deref runs outside try)', async () => {
            // bypass call()'s default param — must pass literal undefined to reach the gate
            await expect(triggerOttoDance(undefined, {}, fullStats, campaignName, mapName))
                .rejects.toThrow(TypeError);
            expect(mockedExecuteHandler).not.toHaveBeenCalled();
        });
    });

    describe('action envelope, argument tuple, and roster transport', () => {
        const spell = { name: OTTO, level: 6, school: 'Enchantment' };
        const roster = [{ name: 'Bard' }, { name: 'Goblin', computedStats: { immunities: ['charmed'] } }];

        // B2-4: the 5th arg is metaCtx?.characters (the roster transport for the
        // handler's charm-immunity gate). Two rows: no roster -> undefined (never
        // fabricated); roster present -> forwarded BY REFERENCE.
        it.each([
            { label: 'no roster in metaCtx: 5th arg stays undefined', metaCtx: {}, characters: undefined },
            { label: 'B2-4 roster transport: metaCtx.characters rides as the 5th arg by reference', metaCtx: { characters: roster }, characters: roster },
        ])('hands executeHandler the exact full action object and exact argument tuple ($label)', async ({ metaCtx, characters }) => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call(spell, metaCtx);

            // Full-set envelope: exact key sets (no objectContaining) pin that nothing
            // extra is smuggled onto action or automation.
            expect(mockedExecuteHandler).toHaveBeenCalledWith(
                {
                    name: OTTO,
                    automation: { type: 'ottos_dance', saveDc: 16, saveType: 'WIS' },
                    spell,
                    spellSlotLevel: 6,
                },
                fullStats,
                campaignName,
                mapName,
                characters,
            );
            expect(lastAction().spell).toBe(spell);
        });

        it.each([
            { label: 'metaCtx.spellSaveDc wins over spellAbilities', metaCtx: { spellSaveDc: 19 }, stats: fullStats, expected: 19 },
            { label: 'metaCtx.spellSaveDc 0 swallowed by ||, falls to spellAbilities', metaCtx: { spellSaveDc: 0 }, stats: fullStats, expected: 16 },
        ])('saveDc $label -> $expected', async ({ metaCtx, stats, expected }) => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call({ name: OTTO, level: 6 }, metaCtx, stats);

            expect(lastAction().automation.saveDc).toBe(expected);
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row —
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
        it.each([
            { label: 'corrupt row: no spellAbilities, proficiency 5 — the retired `8 + proficiency` rung fabricated 13', metaCtx: {}, stats: { name: 'Bard', proficiency: 5 } },
            { label: 'corrupt row: no spellAbilities, proficiency missing — the retired `8 + 2` rung fabricated 10', metaCtx: {}, stats: { name: 'Bard' } },
        ])('saveDc $label refuses a fabricated DC (Class A, gated item 2)', async ({ metaCtx, stats }) => {
            mockedExecuteHandler.mockResolvedValue(null);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await expect(call({ name: OTTO, level: 6 }, metaCtx, stats))
                    .rejects.toThrow('spell save DC is required for irresistible dance');
                expect(mockedExecuteHandler).not.toHaveBeenCalled();
                expect(consoleSpy).toHaveBeenCalled();
            } finally {
                consoleSpy.mockRestore();
            }
        });

        it.each([
            { label: 'metaCtx.slotLevel wins over spell.level', metaCtx: { slotLevel: 9 }, level: 6, expected: 9 },
            { label: 'falls back to spell.level', metaCtx: {}, level: 8, expected: 8 },
            { label: 'spell.level 0 flows as the real level 0 (no fabricated default)', metaCtx: {}, level: 0, expected: 0 },
        ])('slotLevel $label -> $expected', async ({ metaCtx, level, expected }) => {
            mockedExecuteHandler.mockResolvedValue(null);

            await call({ name: OTTO, level }, metaCtx);

            expect(lastAction().spellSlotLevel).toBe(expected);
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
        // (the retired `|| 6` tail fabricated the disk canon for a corrupt row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            await expect(call({ name: OTTO })).rejects.toThrow('slot level is required for irresistible dance');
            expect(consoleSpy).toHaveBeenCalledWith('[ottoDanceService] triggerOttoDance: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(mockedExecuteHandler).not.toHaveBeenCalled();
        });
    });

    describe('failure lane', () => {
        it('returns null and logs the exact prefix with the identical error object when executeHandler rejects', async () => {
            const error = new Error('Handler failed');
            mockedExecuteHandler.mockRejectedValue(error);
            const consoleSpy = vi.spyOn(console, 'error');

            const result = await call();

            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                `[ottoDanceService] Failed to execute ${OTTO} handler:`,
                error,
            );
        });
    });
});
