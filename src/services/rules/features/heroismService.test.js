// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
/**
 * heroismService lane — PRODUCER of the cast-time stamps for 'Heroism'
 * (Concentration, up to 1 minute); per-turn grant, expiry dispatch and
 * concentration internals are delegated (sibling files below).
 *
 * LIVE-vs-DEAD: all four exports have production callers — handle via the
 * automation/index.js type dispatch (:511), applyHeroism + isHeroismActive
 * re-exported there (:627-628), removeHeroismBuff via the concentration
 * break (concentrationService.js:13 import, :411 call). Spell lanes that
 * vi.mock this module (spellCastService.*) never cover the body — this
 * file is its only behavioral owner.
 *
 * PRODUCER verdict: disk 'Heroism' rows, both rulesets, stamp temp HP =
 * spellcasting ability modifier (tempHpExpression ===
 * 'spellcasting_ability_modifier'). resolveHeroismTempHpAmount's ladder:
 * known expression → modifier, unknown expression → 0 (never-executed else
 * branch pinned in the 'expr 2d4' row), missing modifier → 0 via the ||
 * coercion, negative modifier stamped faithfully (downstream clamps). Class A
 * #1131: a MISSING expression refuses with zero writes — the retired
 * `|| 'spellcasting_ability_modifier'` tail fabricated the grant onto corrupt
 * rows (the 'Class A #1131' refusal pin owns that face).
 *
 * DELEGATIONS (owned elsewhere — not re-pinned here):
 *  - Per-turn grant + replace-bigger temp-HP math:
 *    turnStartEffects_additional.test.js ('Heroism 5 replaces tempHp 3' /
 *    'no Heroism buff — zero writes' / 'Heroism without a positive amount
 *    — zero writes').
 *  - remove_heroism_buff queue dispatch and expiry:
 *    clearAllExpirationEffects_additional.test.js ('remove_heroism_buff
 *    strips the matching heroism targetEffect in one exact write'). This
 *    lane pins only its own addExpiration call tuple.
 *  - targetEffects bucket write law (drain-to-evict, normalizeTeRow):
 *    targetEffectsBucket.test.js. This lane pins only that its writes — and
 *    its last-row-empty concentration break — route through the helper.
 *  - Concentration internals: concentrationService.js — only the
 *    addConcentration call tuple is pinned.
 *
 * STORE: strict argument-keyed fake — unknown composite reads and
 * wrong-campaign reads THROW (machine proof of read scoping and of zero
 * reads in handle/guards). Reads are asserted as unordered tuples: WHICH
 * keys were read is behavior (campaignName carried on per-target reads,
 * omitted on the 'campaign.targetEffects' read); read ORDER is not. The
 * useRuntimeState mock also exports deleteRuntimeKey (the bucket helper's
 * evict leg). skipSync audit: only setRuntimeValue writes — no
 * setRuntimeObject and no SSE-echo path in this lane.
 *
 * CLOCK POLICY: clean — 'Concentration, up to 1 minute' is combat-scoped
 * per repo MANDATE: the addExpiration backstop tuple {rounds: 10,
 * until: 'combat'} is produced by the REAL clauseDurationClock (1 round =
 * 6 seconds), concentration remains the primary ender, no scheduled
 * callbacks. Date.now() appears only in the log payload timestamp — fake
 * timers freeze it at TS.
 *
 * #1373 regression pins (still live, retuned by owner ruling #21
 * 2026-12-20): re-cast leaves exactly one fresh heroism te (no stale
 * resurrection, single merged write); cleanup strips the heroism te; the
 * former wisdom_save_advantage companion key is RETIRED (neither edition's
 * Heroism grants a save advantage) — a pre-fix stale row is inert (no census
 * handler) and the consumer-side twin in clearExpirationEffects.js
 * (handleRemoveHeroismBuff) still filters both keys (its second disjunct is
 * inert post-retirement); turnStart dedup reads the TARGET's stored array
 * (caster playerStats inert, target-owned neighbors preserved).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
import { handle, applyHeroism, removeHeroismBuff, isHeroismActive } from './heroismService.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

import { setRuntimeValue, getRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../effects/expirations.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addConcentration } from '../../../services/combat/concentration/concentrationService.js';

const CAM = 'test-campaign';
const MAP = 'testMap';
const TS = Date.UTC(2026, 9, 20, 12, 0, 0);
const DUR = 'Concentration, up to 1 minute';

// ── Strict store fake: throws on unknown reads and wrong-campaign reads;
// clones on every read/write so recorded call-payloads never alias later
// mutations (faithful round-trip between targets, stable assertions). ──
function strictStore(seed = {}) {
    const state = {};
    for (const [k, v] of Object.entries(seed)) state[k] = cloneDeep(v);
    getRuntimeValue.mockImplementation((characterKey, propertyName, campaignName) => {
        if (campaignName !== undefined && campaignName !== CAM) {
            throw new Error(`wrong-campaign read: ${String(campaignName)}`);
        }
        const composite = `${characterKey}.${propertyName}`;
        if (!(composite in state)) {
            throw new Error(`unexpected read: ${composite}`);
        }
        return cloneDeep(state[composite]);
    });
    setRuntimeValue.mockImplementation((characterKey, propertyName, value) => {
        state[`${characterKey}.${propertyName}`] = cloneDeep(value);
    });
}

const STATS = (over = {}) => ({
    name: 'Bard',
    spellAbilities: { modifier: 3, saveDc: 13 },
    proficiency: 3,
    ...over,
});

const action = (spellOver = {}, name = 'Heroism') => ({
    name,
    spell: {
        name: 'Heroism',
        level: 1,
        casting_time: 'Action',
        range: 'Touch',
        automation: { type: 'heroism', tempHpExpression: 'spellcasting_ability_modifier', duration: DUR, ...spellOver },
    },
});

const buffStamp = amount => ({
    name: 'Heroism',
    effect: 'heroism',
    duration: DUR,
    sourceCharacter: 'Bard',
    tempHpAmount: amount,
    conditionImmunity: ['Frightened'],
});
const tsStamp = amount => ({ type: 'heroism_temp_hp', name: 'Heroism', tempHpAmount: amount });
const teHeroism = target => ({ target, effect: 'heroism', source: 'Heroism', duration: 'concentration' });
const logEntry = (target, amount) => ({
    type: 'ability_use',
    characterName: 'Bard',
    abilityName: 'Heroism',
    description: `Bard cast Heroism on ${target}. Target is immune to Frightened and gains ${amount} temp HP per turn.`,
    timestamp: TS,
});

describe('heroismService', () => {
    let dispatchSpy;

    beforeEach(() => {
        vi.clearAllMocks(); // vitest 4: RETAINS implementations — re-seed everything explicitly
        vi.useFakeTimers();
        vi.setSystemTime(TS);
        strictStore({}); // deny-by-default
        getCombatSummary.mockReturnValue(null);
        addEntry.mockImplementation(() => Promise.resolve());
        dispatchSpy = vi.spyOn(window, 'dispatchEvent').mockReturnValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe('handle — target-selection popup (pure builder)', () => {
        it('handle: full spell + 3-creature summary — the picker payload carries the authored duration', () => {
            getCombatSummary.mockReturnValue({ creatures: [{ name: 'Bard' }, { name: 'Fighter' }, { name: 'Rogue' }] });

            const result = handle(action(), STATS(), CAM, MAP);

            expect(result).toEqual({ type: 'popup', payload: {
                type: 'heroism_target_selection',
                name: 'Heroism',
                creatureTargets: ['Bard', 'Fighter', 'Rogue'],
                range: 'Touch',
                duration: DUR,
            } });
            expect(getCombatSummary.mock.calls).toEqual([[CAM]]);
            // machine proof: handle touches no store, no queue, no log
            expect(getRuntimeValue.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('handle: S66/#1119 re-shape — a bare/corrupt action (no duration) REFUSES console-only before any work, zero writes (the post-spend "Nothing spent." row is DELETED)', () => {
            // The 'bare action {} + null summary' shape used to launder the
            // fabricated 'Concentration, up to 1 minute' into the picker payload.
            // The validate-first guard refuses FIRST — before getCombatSummary —
            // console-only per the #1119/S66 post-spend doctrine (the shared
            // refuseMissingHeroismDuration, re-shaped): loud console.error +
            // honest popup with NO spend claim + NO logFeatureRefusal row (a
            // "Nothing spent." W13=A row is a false claim once the slot is paid);
            // no picker, no store, no queue, no cast log, no refusal log.
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const result = handle({}, STATS(), CAM, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Heroism');
            // Exact copy pins the POST-SPEND doctrine: the refusal carries NO
            // spend claim ("Nothing spent." absent) — one row class → one shape.
            expect(result.payload.description).toBe("Heroism refused: the spell row's duration could not be resolved — zero writes.");
            expect(getCombatSummary.mock.calls).toEqual([]);
            expect(getRuntimeValue.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledWith(
                '[heroismService] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
                {}
            );
            consoleSpy.mockRestore();
        });

        // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
        // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
        // range refuses LOUD with the refusal popup, NO row (Class C W13-A
        // alignment, owner ruling 2026-12-29 — refusalLog.js:7-8 keeps
        // developer data-hole guards console-only; the 'range_missing' machine
        // token retired with the row). The disk rows author 'Touch' on BOTH
        // rulesets, so this face only ever fired on corrupt rows. Healthy
        // control: the picker test above pins the authored range riding
        // verbatim.
        it('handle: Class A #1110 — a row with duration but no range REFUSES before any work, zero writes', () => {
            const corrupt = action();
            delete corrupt.spell.range;

            const result = handle(corrupt, STATS(), CAM, MAP);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Heroism');
            expect(result.payload.description).toContain("range could not be resolved");
            expect(getCombatSummary.mock.calls).toEqual([]);
            expect(getRuntimeValue.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            // W13-A: console-only — NO heroism_refused row (owner ruling
            // 2026-12-29; the 'range_missing' machine token retired with the
            // row). The addEntry mock stays so the zero-row pin is a real
            // falsifier.
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('applyHeroism', () => {
        it.each([[[]], [null]])('invalid targets %s — null, zero side effects', async targets => {
            const result = await applyHeroism(action(), STATS(), CAM, MAP, targets);

            expect(result).toBeNull();
            expect(getCombatSummary.mock.calls).toEqual([]);
            expect(getRuntimeValue.mock.calls).toEqual([]); // strict fake would throw on any read
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
        });

        it('S66/#1119 re-shape: refuses console-only with zero writes when the spell row carries no duration (the post-spend "Nothing spent." row is DELETED)', async () => {
            // The validate-first guard in applyHeroism refuses BEFORE any store
            // read/write, concentration registration, or log. POST-SPEND SITE —
            // applyHeroism runs AFTER the gated confirm lane pays the slot
            // (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE
            // applyFn), so the console-only shape per the #1119/S66 doctrine:
            // loud console.error + honest popup with NO spend claim + NO
            // logFeatureRefusal row (a "Nothing spent." W13=A row is a false
            // claim post-spend). The fabricated 'Concentration, up to 1 minute'
            // never launders onto the buff row / {10,'combat'} backstop clock.
            const corrupt = action();
            delete corrupt.spell.automation;
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await applyHeroism(corrupt, STATS(), CAM, MAP, ['Fighter']);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            // Exact copy pins the POST-SPEND doctrine: the refusal carries NO
            // spend claim ("Nothing spent." absent) — one row class → one shape.
            expect(result.payload.description).toBe("Heroism refused: the spell row's duration could not be resolved — zero writes.");
            expect(getRuntimeValue.mock.calls).toEqual([]); // refuses before any read
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addConcentration.mock.calls).toEqual([]);
            expect(getCombatSummary.mock.calls).toEqual([]);
            expect(addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledWith(
                '[heroismService] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
                corrupt
            );
            consoleSpy.mockRestore();
        });

        it('single target — read-key set, exact write budget, stamps, queue, log, popup', async () => {
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [],
            });

            const result = await applyHeroism(action(), STATS(), CAM, MAP, ['Fighter']);

            expect(getCombatSummary.mock.calls).toEqual([[CAM]]);
            // WHICH keys were read is behavior (campaignName carried on
            // per-target reads, omitted on the campaign te read); the strict
            // fake throws on any unseeded/wrong-campaign read. Read ORDER is
            // not asserted — an implementation detail.
            expect(getRuntimeValue.mock.calls).toEqual(expect.arrayContaining([
                ['Fighter', 'activeBuffs', CAM],
                ['Fighter', 'turnStartEffects', CAM],
                ['campaign', 'targetEffects'],
            ]));
            // full write budget in exact source order: buffs -> turnStart -> te
            // (#21: ONE te row — the wisdom_save_advantage companion is retired)
            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [buffStamp(3)], CAM],
                ['Fighter', 'turnStartEffects', [tsStamp(3)], CAM],
                ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
            ]);
            expect(addExpiration.mock.calls).toEqual([
                [{ attackerName: 'Bard', targetName: 'Fighter', effects: [{ type: 'remove_heroism_buff', buffName: 'Heroism' }], campaignName: CAM, rounds: 10, until: 'combat' }],
            ]);
            expect(addEntry.mock.calls).toEqual([[CAM, logEntry('Fighter', 3)]]);
            expect(addConcentration.mock.calls).toEqual([]); // summary null — concentration skipped
            expect(dispatchSpy.mock.calls.map(c => c[0].type)).toEqual([]);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Heroism',
                    description: "Fighter gained Heroism from Bard's cast: immune to Frightened, 3 temp HP at start of each turn.",
                    automation: {},
                },
            });
        });

        it.each([
            { label: 'saveDc 13 passthrough', spellAbilities: { modifier: 3, saveDc: 13 }, proficiency: 3, dc: 13 },
        ])('concentration: $label', async ({ spellAbilities, proficiency, dc }) => {
            const summary = { creatures: [{ name: 'Bard' }] };
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [],
            });
            getCombatSummary.mockReturnValue(summary);

            await applyHeroism(action(), STATS({ spellAbilities, proficiency }), CAM, MAP, ['Fighter']);

            expect(addConcentration.mock.calls).toEqual([[summary, 'Bard', 'Heroism', dc, 'Fighter']]);
            expect(dispatchSpy.mock.calls.map(c => c[0].type)).toEqual(['combat-summary-updated']);
        });

        // Class A (gated item 2 — spell/concentration DC formula family): the
        // retired `|| (8 + (proficiency || 0))` tail FABRICATED the
        // concentration DC on corrupt rows — the builder caches saveDc for EVERY
        // spellcaster, so absence is corrupt-only → loud refusal with ZERO writes
        // (the #1131 idiom).
        it.each([
            { label: 'no saveDc, proficiency 3 — the retired rung fabricated 11', spellAbilities: { modifier: 3 }, proficiency: 3 },
            { label: 'no saveDc, no proficiency — the retired floor fabricated 8', spellAbilities: { modifier: 3 }, proficiency: undefined },
        ])('concentration: $label refuses the cast with zero writes (Class A, gated item 2)', async ({ spellAbilities, proficiency }) => {
            const summary = { creatures: [{ name: 'Bard' }] };
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [],
            });
            getCombatSummary.mockReturnValue(summary);
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyHeroism(action(), STATS({ spellAbilities, proficiency }), CAM, MAP, ['Fighter']);

                expect(result).toBeNull();
                expect(addConcentration).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(errorSpy).toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        it.each([
            { label: 'mod -1 stamped faithfully — downstream clamps (#1324)', stats: STATS({ spellAbilities: { modifier: -1, saveDc: 8 } }), act: action(), amount: -1 },
            { label: 'spellAbilities without a modifier — ?. || 0 coercion', stats: STATS({ spellAbilities: { saveDc: 13 } }), act: action(), amount: 0 },
            { label: 'expr 2d4 — unknown-expression else branch, 0, no dice rolled', stats: STATS(), act: action({ tempHpExpression: '2d4' }), amount: 0 },
        ])('temp-HP producer ladder: $label', async ({ stats, act, amount }) => {
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [],
            });

            await applyHeroism(act, stats, CAM, MAP, ['Fighter']);

            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [buffStamp(amount)], CAM],
                ['Fighter', 'turnStartEffects', [tsStamp(amount)], CAM],
                ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
            ]);
            expect(addEntry.mock.calls).toEqual([[CAM, logEntry('Fighter', amount)]]);
        });

        // Class A #1131 (S46 — the #1082 duration-guard twin on the
        // tempHpExpression face): the retired `|| 'spellcasting_ability_modifier'`
        // tail FABRICATED the temp-HP grant onto a corrupt row (amount 3 = the
        // caster's modifier, laundered onto the buff row + per-turn queue + log).
        // A missing expression now REFUSES before any work — console-only per the
        // post-spend confirm-lane law (refusalLog.js:7-8: applyHeroism runs after
        // prepareSpellCast consumed the slot, so a "Nothing spent." W13=A row
        // would be a false claim). strictStore({}) deny-by-default: any leaked
        // read throws.
        it('applyHeroism: Class A #1131 — a row with duration but no tempHpExpression REFUSES before any work, zero writes (the retired default-expression tail is DELETED)', async () => {
            const corrupt = action();
            delete corrupt.spell.automation.tempHpExpression;
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await applyHeroism(corrupt, STATS(), CAM, MAP, ['Fighter']);

            expect(result).toBeNull();
            expect(getCombatSummary.mock.calls).toEqual([]);
            expect(getRuntimeValue.mock.calls).toEqual([]);
            expect(setRuntimeValue.mock.calls).toEqual([]);
            expect(addExpiration.mock.calls).toEqual([]);
            expect(addConcentration.mock.calls).toEqual([]);
            expect(addEntry.mock.calls).toEqual([]);
            expect(consoleSpy).toHaveBeenCalledWith(
                '[heroismService] Spell row carries no tempHpExpression — refusing the cast with zero writes (never fabricate the temp-HP grant):',
                corrupt.spell
            );
        });

        it('multiple targets — per-target writes in order, cumulative te, batch popup', async () => {
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'Rogue.activeBuffs': [],
                'Rogue.turnStartEffects': [],
                'campaign.targetEffects': [],
            });

            const result = await applyHeroism(action(), STATS(), CAM, MAP, ['Fighter', 'Rogue']);

            // Both targets' keys read; the campaign te bucket re-read per
            // target (campaignName-omitted quirk). Order not asserted.
            expect(getRuntimeValue.mock.calls).toEqual(expect.arrayContaining([
                ['Fighter', 'activeBuffs', CAM],
                ['Fighter', 'turnStartEffects', CAM],
                ['Rogue', 'activeBuffs', CAM],
                ['Rogue', 'turnStartEffects', CAM],
                ['campaign', 'targetEffects'],
            ]));
            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [buffStamp(3)], CAM],
                ['Fighter', 'turnStartEffects', [tsStamp(3)], CAM],
                ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
                ['Rogue', 'activeBuffs', [buffStamp(3)], CAM],
                ['Rogue', 'turnStartEffects', [tsStamp(3)], CAM],
                // store round-trip: Rogue's sync re-reads Fighter's te (no Rogue
                // match → no dedup write) and appends, overwriting with the
                // cumulative list
                ['campaign', 'targetEffects', [teHeroism('Fighter'), teHeroism('Rogue')], CAM],
            ]);
            expect(addExpiration.mock.calls).toEqual([
                [{ attackerName: 'Bard', targetName: 'Fighter', effects: [{ type: 'remove_heroism_buff', buffName: 'Heroism' }], campaignName: CAM, rounds: 10, until: 'combat' }],
                [{ attackerName: 'Bard', targetName: 'Rogue', effects: [{ type: 'remove_heroism_buff', buffName: 'Heroism' }], campaignName: CAM, rounds: 10, until: 'combat' }],
            ]);
            expect(addEntry.mock.calls).toEqual([
                [CAM, logEntry('Fighter', 3)],
                [CAM, logEntry('Rogue', 3)],
            ]);
            expect(result.payload.description).toBe('2 targets gained Heroism: Fighter, Rogue.');
        });

        it('re-cast leaves exactly one fresh heroism te — merged write onto the filtered base (#1373a, #21)', async () => {
            const staleHeroismTe = teHeroism('Fighter');
            // #21: a PRE-FIX stale wisdom_save_advantage row is no longer the
            // stamper's concern — the companion filter matches the 'heroism'
            // key only, so the stale row survives the re-cast untouched (it is
            // inert: no census handler folds it, and the clearExpirationEffects
            // remove_heroism_buff sweep still strips it on the spell's clock).
            const staleWisdomTe = { target: 'Fighter', effect: 'wisdom_save_advantage', source: 'Heroism', duration: 'concentration' };
            strictStore({
                'Fighter.activeBuffs': [
                    { name: 'Heroism', effect: 'heroism', tempHpAmount: 2 },
                    { name: 'Bardic Inspiration', effect: 'bardic_inspiration' },
                ],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [staleHeroismTe, staleWisdomTe],
            });

            await applyHeroism(action(), STATS(), CAM, MAP, ['Fighter']);

            // buffs: old Heroism spliced out, fresh appended after the neighbor
            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [{ name: 'Bardic Inspiration', effect: 'bardic_inspiration' }, buffStamp(3)], CAM],
                ['Fighter', 'turnStartEffects', [tsStamp(3)], CAM],
                // ONE merged write onto the filtered base: the stale heroism te
                // is replaced by exactly one fresh row — no intermediate write,
                // no stale resurrection; the retired-key stale row rides through.
                ['campaign', 'targetEffects', [staleWisdomTe, teHeroism('Fighter')], CAM],
            ]);
            expect(addExpiration.mock.calls).toEqual([
                [{ attackerName: 'Bard', targetName: 'Fighter', effects: [{ type: 'remove_heroism_buff', buffName: 'Heroism' }], campaignName: CAM, rounds: 10, until: 'combat' }],
            ]);
        });

        it.each([
            {
                label: 'caster-local entries never land AND target-owned neighbor preserved (#1373c/#1348)',
                tsStore: [{ type: 'aura_of_life', name: 'Aura of Life' }],
                casterTs: [{ type: 'mage_hand_legerdemain', name: 'Mage Hand Legerdemain' }],
                writes: [
                    ['Fighter', 'activeBuffs', [buffStamp(3)], CAM],
                    ['Fighter', 'turnStartEffects', [{ type: 'aura_of_life', name: 'Aura of Life' }, tsStamp(3)], CAM],
                    ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
                ],
            },
            {
                label: 'target already has heroism_temp_hp — guard hits, zero turnStartEffects writes',
                tsStore: [tsStamp(3)],
                casterTs: [],
                writes: [
                    ['Fighter', 'activeBuffs', [buffStamp(3)], CAM],
                    ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
                ],
            },
        ])('turnStart dedup reads TARGET store, caster playerStats inert: $label', async ({ tsStore, casterTs, writes }) => {
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': tsStore,
                'campaign.targetEffects': [],
            });

            await applyHeroism(action(), STATS({ turnStartEffects: casterTs }), CAM, MAP, ['Fighter']);

            expect(getRuntimeValue.mock.calls).toContainEqual(['Fighter', 'turnStartEffects', CAM]);
            expect(setRuntimeValue.mock.calls).toEqual(writes);
        });

        it('log rejection is caught — buffs unaffected, identical Error + exact prefix to console.error', async () => {
            strictStore({
                'Fighter.activeBuffs': [],
                'Fighter.turnStartEffects': [],
                'campaign.targetEffects': [],
            });
            const err = new Error('log down');
            addEntry.mockImplementation(() => Promise.reject(err));
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await applyHeroism(action(), STATS(), CAM, MAP, ['Fighter']);

            expect(errorSpy.mock.calls).toEqual([['[heroism] Error logging:', err]]);
            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [buffStamp(3)], CAM],
                ['Fighter', 'turnStartEffects', [tsStamp(3)], CAM],
                ['campaign', 'targetEffects', [teHeroism('Fighter')], CAM],
            ]);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Heroism',
                    description: "Fighter gained Heroism from Bard's cast: immune to Frightened, 3 temp HP at start of each turn.",
                    automation: {},
                },
            });
        });
    });

    describe('removeHeroismBuff (concentration-break lane, live caller concentrationService.js:13)', () => {
        it('strips heroism buff and heroism te, keeps neighbors (#1373b, #21)', () => {
            strictStore({
                'Fighter.activeBuffs': [
                    { name: 'Heroism', effect: 'heroism' },
                    { name: 'Bardic Inspiration', effect: 'bardic_inspiration' },
                ],
                'campaign.targetEffects': [
                    teHeroism('Fighter'),
                    { target: 'Fighter', effect: 'bless_bonus', source: 'Bard', duration: 'concentration' },
                ],
            });

            removeHeroismBuff('Fighter', CAM);

            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [{ name: 'Bardic Inspiration', effect: 'bardic_inspiration' }], CAM],
                // #21: the filter strips the heroism te — the companion key is
                // retired (no wisdom_save_advantage row is ever stamped now);
                // unscoped by target by design (concentration-break passes the
                // caster's name; one break ends Heroism on every sustained target)
                ['campaign', 'targetEffects', [{ target: 'Fighter', effect: 'bless_bonus', source: 'Bard', duration: 'concentration' }], CAM],
            ]);
            expect(addEntry.mock.calls).toEqual([]); // silent remover — no log by design
        });

        it('nothing to remove — zero writes (guarded conditional writes)', () => {
            strictStore({
                'Fighter.activeBuffs': [{ name: 'Bless', effect: 'bless' }],
                'campaign.targetEffects': [{ target: 'Fighter', effect: 'bless_bonus', source: 'Bard', duration: 'concentration' }],
            });

            removeHeroismBuff('Fighter', CAM);

            expect(setRuntimeValue.mock.calls).toEqual([]);
        });

        it('last heroism rows gone — bucket evicted via deleteRuntimeKey, never an [] POST', () => {
            strictStore({
                'Fighter.activeBuffs': [{ name: 'Heroism', effect: 'heroism' }],
                'campaign.targetEffects': [teHeroism('Fighter')],
            });

            removeHeroismBuff('Fighter', CAM);

            // Drain-to-evict producer law (owner ruling 2026-12-01): bucket
            // emptied ⇒ the KEY is deleted outright, no [] ghost in
            // change-data. The helper's own law is owned by
            // targetEffectsBucket.test.js — this pins that the
            // concentration-break lane routes through it.
            expect(setRuntimeValue.mock.calls).toEqual([
                ['Fighter', 'activeBuffs', [], CAM],
            ]);
            expect(deleteRuntimeKey.mock.calls).toEqual([['campaign', 'targetEffects', CAM]]);
        });
    });

    describe('isHeroismActive', () => {
        it.each([
            { label: 'exact name+effect match', buffs: [{ name: 'Heroism', effect: 'heroism' }], expected: true },
            { label: 'heroism effect but foreign name — false (name half of the &&)', buffs: [{ name: 'Bardic Inspiration', effect: 'heroism' }], expected: false },
            { label: 'right name wrong effect — false (effect half of the &&)', buffs: [{ name: 'Heroism', effect: 'concentration_sustenance' }], expected: false },
            { label: 'null store — false (Array.isArray guard)', buffs: null, expected: false },
        ])('$label -> $expected', ({ buffs, expected }) => {
            strictStore({ 'Fighter.activeBuffs': buffs });

            expect(isHeroismActive('Fighter', CAM)).toBe(expected);
        });
    });
});
