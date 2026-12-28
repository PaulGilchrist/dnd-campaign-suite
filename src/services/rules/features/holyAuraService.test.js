// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:37:08
// Producer lane for holyAuraService.js:18-55 (sole export triggerHolyAura; LIVE —
// handleHolyAura at spells/spellCastService/execution/triggerSpells.js:425-427 is its
// only production call site, and every spellCastService* lane MOCKS this service, so
// this file is the sole place the real body executes). Honors the reciprocal cite from
// holyAuraDamageService.test.js:16-18 ("The PRODUCER write of holyAuraSaveDc and the
// aura trigger belong to features/holyAuraService.test.js"). Pins: the saveDc PRODUCER
// chain (:19 composed spellAbilities.saveDc || 8+prof — upstream canon spellCalc.js:555
// composes WITH the CHA modifier, :551's fallback does NOT), the exact fire-and-forget
// store write tuple (:46, key bytes 'holyAuraSaveDc' camelCase — the SAME key the
// consumer reads 3-arg at holyAuraDamageService.js:30) and its ordering BEFORE
// executeHandler, the action envelope routed to executeHandler with automation.type
// 'holy_aura' (registry key targetEffectDefinitions.js:705; te stamp bytes owned by
// automation/handlers/buffs/holyAuraHandler.test.js), the spellSlotLevel ||-chain (:32),
// both loud refusal guards (:20-23 slot level, :27-31 duration), and the catch/log
// contract (:48-54).
// Casing verdict vs #1375 RED: this producer writes NO ability_score_modifiers key at
// all — its only persisted artifact is a NUMBER under 'holyAuraSaveDc' (byte-pinned
// below). #1375's uppercase ability_score_modifiers.CON read consults the attacker
// creature from loadCombatSummary/disk, not this lane's output; disk monsters.json is
// byte-verified lowercase ['cha','con','dex','int','str','wis'] — that RED is fully
// consumer-side, this lane is its innocent twin producer.
// NO-CLOCK audit: CLEAN — only runtime write is the numeric DC; duration strings are
// transient passthrough on the action object (removal owned by concentration/clear
// lanes: combat/concentration/concentrationService + hpMaxReduceService.aura-of-life
// #1289); no minutes arithmetic, no Date.now, no countdown stored.
// Quirks pinned honestly: :19 yields NaN when proficiency is missing (same unguarded
// formula as canon spellCalc.js:551; a dozen sibling feature services coerce
// '(proficiency || 2)' — baneService.js:112, animalFriendshipService.js:47 — this lane
// does not; JSON round-trip of NaN stores null, consumer falsy gate at
// holyAuraDamageService.js:31 then bails); :19/:46 sit OUTSIDE the try at :48
// (unguarded-deref class #1360); :32 ||-chain treats slotLevel 0 as absent.
// Class A #1078 (the #1062 duration sibling): the retired
// `spell.duration || 'Concentration, up to 1 minute'` fallback is DELETED — a
// duration-less or blank row now refuses LOUD (#1063 slot-guard sibling shape:
// console.error + throw, BEFORE any state write), pinned below.
// Mocked at seams only: executeHandler (handler/router internals owned by automation
// lanes) and setRuntimeValue (server transport owned elsewhere); real 5e+2024 disk
// spell rows fed verbatim as inputs (parity: passthrough, so both rows pinned).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerHolyAura } from './holyAuraService.js';
import { executeHandler } from '../../automation/index.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../automation/index.js', () => ({ executeHandler: vi.fn() }));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({ setRuntimeValue: vi.fn() }));

const CAMPAIGN = 'TestCampaign';
const MAP = 'testMap';
const STORE_KEY = 'holyAuraSaveDc'; // byte-identical to the consumer read (#1375, holyAuraDamageService.js:30)
const SENTINEL = { type: 'popup', payload: { automation: 'holy_aura' } };

function paladin({ saveDc, modifier, proficiency } = {}) {
    const stats = { name: 'Paladin' };
    if (proficiency !== undefined) stats.proficiency = proficiency;
    if (saveDc !== undefined || modifier !== undefined) {
        stats.spellAbilities = { spellCastingAbility: 'Charisma' };
        if (saveDc !== undefined) stats.spellAbilities.saveDc = saveDc;
        if (modifier !== undefined) stats.spellAbilities.modifier = modifier;
    }
    return stats;
}

// Real disk rows — public/data/spells.json and public/data/2024/spells.json.
const DISK_5E = { name: 'Holy Aura', level: 8, duration: 'Up to 1 minute', casting_time: '1 action', concentration: true };
const DISK_2024 = { name: 'Holy Aura', level: 8, duration: 'Concentration, up to 1 minute', casting_time: 'Action', concentration: true, dc: { dc_type: 'CON', dc_success: 'none' } };

let writes; // exact setRuntimeValue tuples, budget-enforced
let consoleSpy;

beforeEach(() => {
    vi.resetAllMocks(); // vitest-4 #1312: reset + explicit re-seed, never bare clear
    writes = [];
    setRuntimeValue.mockImplementation((name, key, value, campaign) => {
        if (campaign !== CAMPAIGN) throw new Error(`wrong-campaign write: ${campaign}`);
        if (key !== STORE_KEY) throw new Error(`unexpected store key: ${key}`);
        writes.push([name, key, value, campaign]);
    });
    executeHandler.mockResolvedValue(SENTINEL);
    consoleSpy = vi.spyOn(console, 'error');
});

afterEach(() => {
    consoleSpy.mockRestore();
});

const lastAction = () => executeHandler.mock.calls[0][0];

describe('triggerHolyAura', () => {
    describe('saveDc producer chain (:19) + store write tuple (:46)', () => {
        it('composed spellAbilities.saveDc passthrough (book-true tier)', async () => {
            const stats = paladin({ saveDc: 17, proficiency: 4 });
            await triggerHolyAura(DISK_5E, {}, stats, CAMPAIGN, MAP);
            // write budget: exactly one, exact tuple — toEqual is value-exact (NaN matches NaN,
            // '17' would NOT match 17), so it fully pins the persisted DC
            expect(writes).toEqual([[stats.name, STORE_KEY, 17, CAMPAIGN]]);
            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, statsArg, campaignArg, mapArg] = executeHandler.mock.calls[0];
            expect(action.dc).toBe(17);
            expect(statsArg).toBe(stats); // passthrough identity into the handler
            expect(campaignArg).toBe(CAMPAIGN);
            expect(mapArg).toBe(MAP);
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + proficiency` rung FABRICATED a DC on corrupt rows (11 / 13 /
        // NaN — dropping the spellcasting-ability modifier, and fabricating NaN
        // on a missing PB). The builder caches spellAbilities.saveDc for EVERY
        // spellcaster, so absence is corrupt-only → loud refusal, ZERO writes.
        it.each([
            ['no spellAbilities, proficiency 3 — the retired rung fabricated 11', paladin({ proficiency: 3 })],
            ['modifier 5 + proficiency 5 — the retired rung fabricated 13 (ignoring the ability)', paladin({ modifier: 5, proficiency: 5 })],
            ['missing proficiency — the retired rung fabricated NaN', paladin()],
        ])('%s refuses a fabricated DC (Class A, gated item 2)', async (_label, stats) => {
            await expect(triggerHolyAura(DISK_5E, {}, stats, CAMPAIGN, MAP))
                .rejects.toThrow('spell save DC is required for holy aura');
            expect(writes).toEqual([]);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalled();
        });
    });

    describe('action envelope — disk-canon passthrough, both rulesets (:33-:44)', () => {
        it.each([
            ['5e disk row', DISK_5E, { type: 'holy_aura', duration: 'Up to 1 minute', auraRange: 30, casting_time: '1 action' }],
            ['2024 disk row intact ("Action" not normalized)', DISK_2024, { type: 'holy_aura', duration: 'Concentration, up to 1 minute', auraRange: 30, casting_time: 'Action' }],
        ])('%s', async (_label, spell, expectedAutomation) => {
            const stats = paladin({ saveDc: 17, proficiency: 4 });
            const result = await triggerHolyAura(spell, {}, stats, CAMPAIGN, MAP);
            expect(lastAction()).toEqual({
                name: 'Holy Aura',
                automation: expectedAutomation, // exact — no extra/missing automation keys
                spell,
                dc: 17,
                spellSlotLevel: spell.level, // Class A B5-13: every row carries its real level
            });
            expect(lastAction().spell).toBe(spell); // passthrough identity, no clone/mutate
            expect(consoleSpy).not.toHaveBeenCalled(); // envelope rows are happy paths
            expect(result).toBe(SENTINEL); // handler result passes through unchanged
            // Ordering contract (former standalone test, folded here): the DC write (:46,
            // OUTSIDE the try at :48) lands BEFORE dispatch — consumer #1375 gates on
            // targetEffects first, so a stale DC alone is inert. resetAllMocks clears
            // invocationCallOrder (@vitest/spy mockClear), so [0] is this test's call.
            expect(setRuntimeValue.mock.invocationCallOrder[0]).toBeLessThan(executeHandler.mock.invocationCallOrder[0]);
        });

        // Class A #1078 (FLIPPED pin — the retired `|| 'Concentration, up to
        // 1 minute'` tail fabricated the duration onto the action envelope for a
        // duration-less row): the service now refuses LOUD with the #1063 slot-guard
        // sibling shape, BEFORE any state write (zero writes, zero dispatch). Two
        // corrupt shapes pin BOTH guard branches (:15): missing duration (typeof) and
        // whitespace-only (trim — a trim-less guard would silently ACCEPT '   ').
        it.each([
            ['no duration key', { name: 'Holy Aura', level: 8 }],
            ['whitespace-only duration', { name: 'Holy Aura', level: 8, duration: '   ' }],
        ])('throws (and logs exact prefix) when the spell row has %s', async (_label, corrupt) => {
            await expect(triggerHolyAura(corrupt, {}, paladin({ saveDc: 17, proficiency: 4 }), CAMPAIGN, MAP))
                .rejects.toThrow('duration is required for holy aura');
            expect(consoleSpy).toHaveBeenCalledWith('[holyAuraService] triggerHolyAura: spell row carries no duration — refusing (never fabricate):', corrupt);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(writes).toEqual([]); // refusal lands BEFORE the holyAuraSaveDc write
        });
    });

    describe('spellSlotLevel chain (:32 + guard :20-:23 — Class A B5-13)', () => {
        it.each([
            ['metaCtx.slotLevel overrides spell.level', { slotLevel: 9 }, { ...DISK_5E, level: 8 }, 9],
            ['slotLevel 0 is falsy -> falls through to spell.level 7', { slotLevel: 0 }, { ...DISK_5E, level: 7 }, 7],
        ])('%s', async (_label, metaCtx, spell, expectedSlot) => {
            await triggerHolyAura(spell, metaCtx, paladin({ saveDc: 17, proficiency: 4 }), CAMPAIGN, MAP);
            expect(lastAction().spellSlotLevel).toBe(expectedSlot);
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero
        // dispatch, zero writes (the retired `|| 8` tail fabricated the Holy Aura
        // canonical for a level-less row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            await expect(triggerHolyAura({ name: 'Holy Aura' }, undefined, paladin({ saveDc: 17, proficiency: 4 }), CAMPAIGN, MAP))
                .rejects.toThrow('slot level is required for holy aura');
            expect(consoleSpy).toHaveBeenCalledWith('[holyAuraService] triggerHolyAura: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(writes).toEqual([]); // refusal lands BEFORE the holyAuraSaveDc write
        });
    });

    it('handler resolves null: null out, no error log; handler throws: null out, one exact log; one DC write per invocation (:48-:54)', async () => {
        executeHandler.mockResolvedValue(null);
        expect(await triggerHolyAura(DISK_5E, {}, paladin({ saveDc: 17, proficiency: 4 }), CAMPAIGN, MAP)).toBeNull();
        expect(consoleSpy).not.toHaveBeenCalled(); // null result is not an error path

        const err = new Error('Holy Aura handler failed');
        executeHandler.mockRejectedValue(err);
        const stats = paladin({ saveDc: 17, proficiency: 4 });
        expect(await triggerHolyAura(DISK_5E, {}, stats, CAMPAIGN, MAP)).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[holyAura] Trigger failed:', err); // identical instance, exact prefix
        // One DC write per invocation (budget 2 over 2 calls); each write landed
        // BEFORE its executeHandler call because :46 sits outside the try — consumer
        // #1375 gates on targetEffects first, so a stale DC alone is inert.
        expect(writes).toEqual([
            ['Paladin', STORE_KEY, 17, CAMPAIGN],
            ['Paladin', STORE_KEY, 17, CAMPAIGN],
        ]);
        expect(executeHandler).toHaveBeenCalledTimes(2);
    });
});