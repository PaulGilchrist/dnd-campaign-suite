// @maintained-by-ai 2026-12-12
/**
 * massCureWoundsService lane — AoE PRODUCER (multi-target, per-target dice).
 *
 * ARCHITECTURE: the service is a THIN CONFIG WRAPPER over the shared
 * massHealSpellFactory.js (createMassHealSpellTrigger), shared with the Mass
 * Healing Word twin. The twin's suite (massHealingWordService.test.js,
 * trimmed 2026-12-12) pins ONLY MHW lane config; ALL shared factory behavior
 * is pinned comprehensively HERE (per its pointer) — this file must stay
 * comprehensive.
 *
 * Producer vs forwarder verdict (#1335): this lane computes its own heals via
 * the factory — resolveHealExpression ladder + MOD substitute, one dice roll
 * PER TARGET, clamped to (maxHp - storedHp) per target. It never calls
 * executeHandler. It OWNS its numbers; nothing here is opaque passthrough.
 *
 * LANE CONFIG (MCW side; the twin pins MHW's):
 *  - Gate string 'Mass Cure Wounds', case-folded BOTH sides (fix#349: the
 *    dispatcher triggerSpells.js:434 admits any casing via
 *    `spell.name.toLowerCase() === 'mass cure wounds'`).
 *  - defaultSlotLevel 5 (twin is 3): metaCtx > spell.level > 5.
 *  - CLA-038 postCastSelfHeal rider (maybeTriggerBlessedHealer) — the ONLY
 *    mass-heal lane that owns it; MHW omits the config key entirely. Fires
 *    when a non-caster healed > 0; the meta targetNames lists ALL results
 *    including zero-heal entries (quirk).
 *  - serviceTag '[massCureWoundsService]' (requireCreatures console pair),
 *    logTag '[massCureWounds]' (floating addEntry rejection catch).
 *
 * DISK DETERMINATION (both rulesets, imported below; cited by name —
 * spells.json line numbers drift):
 *  5e   'Mass Cure Wounds': lv5, range 60ft, sphere 30,
 *       heal_at_slot_level 5:'3d8 + MOD' ... 9:'7d8 + MOD'; automation null.
 *  2024 'Mass Cure Wounds': lv5, 60ft, sphere 30-foot-radius,
 *       heal_at_slot_level 5:'5d8 + MOD' ... 9:'9d8 + MOD'.
 *  Cross-ruleset divergence at the same slot (3d8 vs 5d8 at lv5) is pinned.
 *  Choice-clause verdict: 'Choose up to six CREATURES in a 30-foot-radius
 *  sphere centered on that point.' — no friendly/allies wording, so
 *  hostiles in range are RAW-legal; affiliation is deliberately NOT filtered.
 *  W15(a) ruling (test-maintain-gated.md SESSION 25 :179), as scoped by the
 *  Q13 item (4) ruling (owner, 2026-12-19): the 5e disk text "This spell has
 *  no effect on undead or constructs" is enforced in the shared factory for
 *  5e-context casters only (type gate precedes the range seam and the cap
 *  slice). The 2024 rows carry NO clause (SRD 5.2.1 / PHB 2024 p.296), so a
 *  2024 caster's undead/construct targets are RAW-legal candidates — the
 *  caster-rules-field branch (`rules || '5e'` idiom) is pinned in the
 *  selection-law describe below (5e / 2024 / unset-default faces).
 *  The disk row carries no automation.maxTargets, so the disk-text default 6
 *  ('up to six creatures') stands; a disk value would win (pinned). The
 *  sphere's point-of-origin selection stays upstream (SaveAttackAoeModal
 *  family #1345 / aoeHealingSpecial).
 *
 * QUIRKS PINNED (factory, verified against current source):
 *  - Over-log: every processed creature logs hp_change even with delta 0, and
 *    negative actualHeal (storedHp > maxHp) reaches the log and the returned
 *    totals unclamped. The isHealing sign-stamp law (healingRoll.js:88 MM)
 *    stamps isHealing from the delta sign; this file pins the true arm, the
 *    twin pins the false arms.
 *  - fixpass#394 (PP159 face 1): the retired "unresolved-MOD leak" quirk
 *    (ability found but bonus undefined → the literal '...+ MOD' reaching the
 *    dice) is now a LOUD refusal at the factory's validate-first guard.
 *  - Slot chain swallows :0 (metaCtx.slotLevel||spell.level||default) and
 *    prof||0 / level||1 coercion (#1374 — coerce, not NaN, not throw);
 *    stored-HP `!= null && !== ''` guard (stored 0 heals; '' = full HP;
 *    numeric strings coerce via Number); maxHp resolves per the landed
 *    resolver split (fixpass#470, the #378/#397 idiom): monster rows take
 *    the row max, player rows the runtime 'hitPoints' bucket (1/1
 *    placeholder rows never clamp — CLA-055); an unresolvable max refuses
 *    loudly (the healer-frame tail `|| playerStats.hitPoints || 0` is
 *    retired). Fortified-Health latch arms only with heal > 0 AND
 *    'Fortified Health' in details — both branches pinned.
 *
 * No clocks: heals are instantaneous; Date.now() stamps log payloads only,
 * frozen at 0 by fake timers; no expiry stored.
 *
 * Store audit: getRuntimeValue reads 'currentHitPoints' per target (#1371
 * canonical pair) + 'hitPoints' on player-type rows (fixpass#470, the landed
 * CLA-055 resolution) at CAMPAIGN — strict fake throws on any other
 * key/campaign. ZERO setRuntimeValue / setRuntimeObject calls: the mocked
 * useRuntimeState module exports getRuntimeValue only, so any write attempt is
 * a machine-checked TypeError. Dice is a fixed-stub single queue asserting
 * routing order: rollExpression / rollExpressionMaximized THROW if called with
 * no queued entry or the wrong mode (unstubbed die throws, #1380).
 *
 * LIVE export: triggerMassCureWounds — sole export, live caller
 * triggerSpells.js:433 (handleMassCureWounds, imported :36). No dead
 * exports. Caller lanes (aoeHealingSpecial.test.js, aoeSpells, noformula-*)
 * mock this module and own caller-side routing — not re-pinned here.
 * PRESERVED-CITED-BY: massHealingWordService.test.js cites this file as the
 * comprehensive factory pin (test files only; no src citations).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerMassCureWounds } from './massCureWoundsService.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

// ── Mocks (module boundaries only) ────────────────────────────

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
    hasHealingMaximization: vi.fn(),
    hasHealingMaximizationForTarget: vi.fn(),
    markFortifiedHealthUsed: vi.fn(),
}));

vi.mock('../spells/postCastHealService.js', () => ({
    triggerPostCastSelfHeals: vi.fn(),
}));

// #1384 range boundary: canonical isWithinRange (rules/combat/rangeCheck.js).
// Pre-fix the service imports NO range util and never reaches this module
// (capture arms prove selection ignores it). Post-fix the service imports it
// and every candidate must pass this seam; rangeValidation.js links through
// this mock via its own isDistanceInRange import, so provide both exports.
let outOfRange; // names the fixture map places beyond the disk range
vi.mock('../combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async (_source, targetName, ft) => {
        if (ft == null) return true; // canonical null = unrestricted
        return !outOfRange.has(targetName);
    }),
    isDistanceInRange: vi.fn((dist, rangeFt) => rangeFt == null || dist == null || dist <= rangeFt),
}));

import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget, markFortifiedHealthUsed } from '../../combat/automation/automationService.js';
import { triggerPostCastSelfHeals } from '../spells/postCastHealService.js';
import { isWithinRange } from '../combat/rangeCheck.js';

// ── Canon helpers ─────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

function diskRow(spells, name) {
    const spell = spells.find(s => s.name === name);
    if (!spell) throw new Error(`spell missing from disk: ${name}`);
    return spell;
}
const mcw5e = diskRow(spells5e, 'Mass Cure Wounds');
const mcw2024 = diskRow(spells2024, 'Mass Cure Wounds');

function stats(overrides = {}) {
    return {
        name: 'Cleric',
        hitPoints: 50,
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        spellAbilities: { spellCastingAbility: 'Wisdom', modifier: 4 },
        proficiency: 3,
        level: 8,
        ...overrides,
    };
}

// ── Shared fakes: single dice queue + strict store ────────────

let diceQ;      // [{ mode: 'normal'|'max', value: {total, rolls} | null }]
let store;      // 'entity|campaign' -> stored currentHitPoints
let reads;      // ordered store reads
let dispatchSpy;
let consoleSpy;

function roll(mode, total, rolls) {
    diceQ.push({ mode, value: { total, rolls } });
}
function rollNull() {
    diceQ.push({ mode: 'normal', value: null });
}
function seedHp(entity, value, campaign = CAMPAIGN) {
    store.set(`${entity}|${campaign}`, value);
}
function cs(creatures) {
    return { creatures };
}
function trigger(spell = mcw5e, metaCtx = { slotLevel: 5 }, casterStats = stats()) {
    return triggerMassCureWounds(spell, metaCtx, casterStats, CAMPAIGN, MAP);
}

function lastRollArg(mock) {
    return mock.mock.calls[mock.mock.calls.length - 1][0];
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(0);
    dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // explicit re-seed after reset (vitest-4 retains impls otherwise — #1312)
    diceQ = [];
    reads = [];
    store = new Map();
    outOfRange = new Set();
    const pop = (mode) => {
        const e = diceQ.shift();
        if (!e) throw new Error(`unstubbed dice: ${mode} roll has no queued entry`);
        if (e.mode !== mode) throw new Error(`dice routing drift: ${mode} called, queued ${e.mode}`);
        return e.value;
    };
    rollExpression.mockImplementation(() => pop('normal'));
    rollExpressionMaximized.mockImplementation(() => pop('max'));
    getRuntimeValue.mockImplementation((entity, key, campaign) => {
        // fixpass#470: 'currentHitPoints' per target (#1371 pair) + 'hitPoints'
        // on player-type rows (the landed CLA-055 resolution) — anything else throws.
        if (key !== 'currentHitPoints' && key !== 'hitPoints') {
            throw new Error(`unexpected store key read: ${key} (massCure reads currentHitPoints + player-row hitPoints only)`);
        }
        if (campaign !== CAMPAIGN) {
            throw new Error(`unexpected store read campaign: ${campaign}`);
        }
        reads.push(`${entity}|${key}`);
        return store.get(`${entity}|${campaign}`);
    });
    getCombatContext.mockImplementation(() => { throw new Error('unseeded combat context'); });
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    hasHealingMaximization.mockReturnValue(false);
    hasHealingMaximizationForTarget.mockReturnValue(false);
    markFortifiedHealthUsed.mockResolvedValue(undefined);
    addEntry.mockReturnValue(Promise.resolve());
    triggerPostCastSelfHeals.mockResolvedValue(null);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────

describe('massCureWoundsService.triggerMassCureWounds', () => {
    it.each([
        ['real-disk near-miss Cure Wounds (has heal tiers)', diskRow(spells5e, 'Cure Wounds')],
        ['real-disk family twin Mass Healing Word', diskRow(spells5e, 'Mass Healing Word')],
        ['real-disk near-miss Mass Heal', diskRow(spells5e, 'Mass Heal')],
        ['missing name', { level: 5, heal_at_slot_level: mcw5e.heal_at_slot_level }],
        ['null name', { name: null, level: 5 }],
    ])('name gate rejects %s before any engine work', async (_label, spell) => {
        expect(await trigger(spell)).toBeNull();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    // fix#349 #1384: the dispatcher at triggerSpells.js:434 admits any casing
    // (`spell.name.toLowerCase() === 'mass cure wounds'`); the gate folds case
    // on BOTH sides, so every casing the dispatcher admits must land the
    // service. Lowercase + canonical pin the folded gate (same parity the twin
    // pins for its own config string; the fold is one shared factory line).
    it.each(['mass cure wounds', 'Mass Cure Wounds'])(
        'name %s reaches the engine and heals (folded gate parity with dispatcher)', async (name) => {
            getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
            seedHp('Ally', 50);
            roll('normal', 20, [4, 4, 4, 4, 4]);

            const result = await trigger({ ...mcw5e, name });

            expect(result).not.toBeNull();
            expect(result.formula).toBe(mcw5e.heal_at_slot_level[5].replace('MOD', '4'));
            expect(applyHealingToTarget).toHaveBeenLastCalledWith(expect.anything(), 'Ally', 20, CAMPAIGN);
            expect(rollExpression).toHaveBeenCalledTimes(1);
        });

    it('short-circuits combat context: null context, missing creatures array (exact throw + log), empty creatures', async () => {
        getCombatContext.mockResolvedValueOnce(null);
        expect(await trigger()).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();

        // creatures absent: requireCreatures throws identically-shaped Error + exact console pair
        getCombatContext.mockResolvedValueOnce({});
        await expect(trigger()).rejects.toThrowError(new Error('Expected array, got undefined'));
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Missing array:', undefined);
        expect(rollExpression).not.toHaveBeenCalled();

        // empty creatures: exact noTargets envelope, nothing downstream
        getCombatContext.mockResolvedValueOnce(cs([]));
        expect(await trigger()).toEqual({ noTargets: true });
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(getCombatContext).toHaveBeenCalledTimes(3);
        expect(getCombatContext).toHaveBeenLastCalledWith(CAMPAIGN);
    });

    it('log rejection swallowed by floating catch with lane-unique logTag prefix; cast completes', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 1);
        roll('normal', 20, [20]);
        addEntry.mockRejectedValueOnce(new Error('boom'));
        const r = await trigger(mcw5e, { slotLevel: 5 });
        await Promise.resolve(); // let the floating .catch run
        expect(r.totalHealed).toBe(6); // clamp(20, 7-1)
        expect(dispatchSpy).toHaveBeenCalledTimes(1);
        // prefix '[massCureWounds]' (no 'Service') is this lane's logTag config
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWounds] Error:', new Error('boom'));
    });

    it('disk ladder, both rulesets: reached tiers substituted and mutually distinguishable', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        const ladder = [[5, '3d8 + 4'], [6, '4d8 + 4'], [7, '5d8 + 4'], [8, '6d8 + 4'], [9, '7d8 + 4']];
        for (const [slot, expr] of ladder) {
            roll('normal', 20, [4, 4, 4, 4, 4]);
            const result = await trigger(mcw5e, { slotLevel: slot });
            expect(lastRollArg(rollExpression)).toBe(expr);
            expect(result.formula).toBe(expr);
        }
        // 2024 divergence: same lv5 slot, different dice count than 5e
        for (const [slot, expr] of [[5, '5d8 + 4'], [9, '9d8 + 4']]) {
            roll('normal', 20, [4, 4, 4, 4, 4]);
            const result = await trigger(mcw2024, { slotLevel: slot });
            expect(lastRollArg(rollExpression)).toBe(expr);
            expect(result.formula).toBe(expr);
        }
        expect(rollExpression).toHaveBeenCalledTimes(7);
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
    });

    it('slot resolution chain: metaCtx > spell.level > 5 default, :0-swallow, null below ladder floor', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        const base = { name: 'Mass Cure Wounds', spellCastingAbility: 'Wisdom' };
        const full = { ...base, level: 5, heal_at_slot_level: { 5: '1d8 + MOD', 6: '2d8 + MOD', 7: '3d8 + MOD' } };
        const sparse = { ...base, level: 5, heal_at_slot_level: { 5: '4d8', 7: '6d8' } };

        roll('normal', 20, [20]);
        expect((await trigger(full, { slotLevel: 6 })).formula).toBe('2d8 + 4');       // metaCtx wins over spell.level 5
        roll('normal', 20, [20]);
        expect((await trigger({ ...full, level: 7 }, {})).formula).toBe('3d8 + 4');     // spell.level fallback
        roll('normal', 20, [20]);
        expect((await trigger({ ...full, level: undefined }, {})).formula).toBe('1d8 + 4'); // || 5 default
        roll('normal', 20, [20]);
        expect((await trigger({ ...full, level: 7 }, { slotLevel: 0 })).formula).toBe('3d8 + 4'); // :0 swallowed to spell.level
        // Below-floor slot: rung-less like every refused slot — null, no roll
        // (the loud refusal face is pinned standalone below, Class C #1223).
        expect(await trigger(sparse, { slotLevel: 4 })).toBeNull();
        expect(diceQ).toEqual([]);
    });

    // Class C #1223 (S199 — heal-ladder family completion phase 2): the
    // retired highestBelow adjacent read laundered rung '5' as slot 6's
    // expression and rung '7' as slot 9's on the sparse {5,7} ladder — the
    // former rows 'exact miss -> highest below (5)' / 'beyond top -> highest
    // (7)' blessed it → REMOVED per the family's landed idiom (fabrication-
    // pinning rows removed, replaced by the refusal pin below). Book-verified
    // census: every served row authors the COMPLETE ladder from the spell's
    // level through 9 (this file's own disk fixtures 5-9; the 5e MCW
    // higher_level is "+1d8 for each slot level above 5th") and a spell is
    // never cast below its level — corrupt-only face. FLIPPED to the refusal
    // (strongest form — exact-message toBe + zero reads/writes, per the
    // massCureWoundsHandler.test.js #1221 pin idiom): no rung → null + one
    // loud console.error per refusal, no combat read, no roll, no write.
    it('Class C #1223: a slot with no rung refuses the cast — null, loud console.error, no roll (no highestBelow adjacent read)', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        const sparse = { name: 'Mass Cure Wounds', spellCastingAbility: 'Wisdom', level: 5, heal_at_slot_level: { 5: '4d8', 7: '6d8' } };

        expect(await trigger(sparse, { slotLevel: 6 })).toBeNull(); // gap slot — the retired read laundered rung '5'
        expect(await trigger(sparse, { slotLevel: 9 })).toBeNull(); // above the top — the retired read laundered rung '7'
        expect(consoleSpy).toHaveBeenCalledTimes(2);
        expect(consoleSpy.mock.calls[0][0]).toBe('[massCureWoundsService] Refusing Mass Cure Wounds heal — heal_at_slot_level[6] carries no usable rung (authored keys: 5, 7); a fabricated adjacent rung is forbidden (developer/data issue — console-only per family law). No roll, no write, no log.');
        expect(consoleSpy.mock.calls[1][0]).toBe('[massCureWoundsService] Refusing Mass Cure Wounds heal — heal_at_slot_level[9] carries no usable rung (authored keys: 5, 7); a fabricated adjacent rung is forbidden (developer/data issue — console-only per family law). No roll, no write, no log.');
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(diceQ).toEqual([]);
    });

    it('spellcasting-mod sources: spell ability, negative sign-aware fold, spellAbilities ability, modifier fallback, zero, and the bonus-less refusal (fixpass#394)', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        // mcw5e's lv5 tier is '3d8 + MOD'; non-negative MOD replaced by String(bonus),
        // negative folds sign-aware (fixpass#388 — '3d8 + -3' would parse NULL)

        roll('normal', 20, [20]);
        expect((await trigger({ ...mcw5e, spellCastingAbility: 'Intelligence' }, { slotLevel: 5 },
            stats({ abilities: [{ name: 'Wisdom', bonus: 4 }, { name: 'Intelligence', bonus: -3 }] }))).formula)
            .toBe('3d8 - 3'); // fixpass#388: the authored '+' consumed, |mod| emitted — the verbatim '3d8 + -3' concat was unrollable (diceRoller.js:82-87)
        roll('normal', 20, [20]);
        expect((await trigger({ ...mcw5e, spellCastingAbility: undefined }, { slotLevel: 5 },
            stats({ abilities: [{ name: 'Charisma', bonus: 2 }], spellAbilities: { spellCastingAbility: 'Charisma', modifier: 9 } }))).formula)
            .toBe('3d8 + 2'); // spellAbilities.spellCastingAbility path
        roll('normal', 20, [20]);
        expect((await trigger(mcw5e, { slotLevel: 5 },
            stats({ abilities: [], spellAbilities: { spellCastingAbility: 'Wisdom', modifier: 3 } }))).formula)
            .toBe('3d8 + 3'); // lookup miss -> spellAbilities.modifier
        roll('normal', 20, [20]);
        expect((await trigger(mcw5e, { slotLevel: 5 },
            { name: 'Cleric', hitPoints: 50 })).formula)
            .toBe('3d8 + 0'); // no abilities at all -> 0
        // fixpass#394 (PP159 face 1): the retired "unresolved-MOD leak quirk"
        // is now a LOUD refusal — a bonus-less ability row (the RAW stored
        // shape; getAbilities computes `bonus`, the stored JSON does not carry
        // it) no longer survives the literal '3d8 + MOD' to the parser (NULL →
        // the whole-lane silent skip). The factory's validate-first guard
        // refuses: null result, NO roll fired, loud console.error naming the
        // defect. The #388/#393 real-parser contract still holds — '3d8 + MOD'
        // is unrollable, which is exactly why the literal could never heal.
        const rollsBefore = rollExpression.mock.calls.length;
        expect(await trigger(mcw5e, { slotLevel: 5 },
            stats({ abilities: [{ name: 'Wisdom' }] }))).toBeNull();
        expect(rollExpression.mock.calls.length).toBe(rollsBefore);
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('spellCastingMod is not a finite number'));
    });

    // fixpass#394 (PP159 face 2) — NaN-bonus leak regression: a corrupt stored
    // ability input coerces to a NaN bonus (getAbilities: Math.floor((NaN-10)/2));
    // `NaN < 0` is FALSE and String(NaN) would build '3d8 + NaN' → parse NULL →
    // the whole-lane silent skip. The validate-first guard refuses it LOUDLY —
    // null result, NO roll, NO log row, console.error. Real-parser contract:
    // '3d8 + NaN' is unrollable (the defect the guard now prevents).
    it('refuses a NaN spellcasting mod loudly — no roll, no silent skip (PP159 face 2)', async () => {
        const { rollExpression: realRollExpression } = await vi.importActual('../../dice/diceRoller.js');
        expect(realRollExpression('3d8 + NaN')).toBeNull(); // the pre-fix concat — unrollable (the defect)
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        expect(await trigger(mcw5e, { slotLevel: 5 },
            stats({ abilities: [{ name: 'Wisdom', bonus: NaN }] }))).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('spellCastingMod is not a finite number'));
    });

    // fixpass#388 regression — the #387 probe AS CONTRACT: the mocked lane above
    // pins the BUILT string; this pins the ROLLABILITY contract end-to-end
    // through the REAL parser (vi.importActual past this file's diceRoller
    // mock). RNG is page-stubbed (0.5 → d8=5); parse + arithmetic are the live
    // diceRoller. The pre-fix face is pinned NULL — the whole-lane silent
    // no-op's cause: '3d8 + -3' strips to '3d8+-3', whose '+-' can never match
    // the ([+-]\d+)+ tail (diceRoller.js:82-87) → NULL → every target skipped.
    it('negative-mod cast rolls the sign-aware formula through the REAL parser: per-target heal totals correct, maximize leg live, formula field carries the fold', async () => {
        const { rollExpression: realRollExpression, rollExpressionMaximized: realRollExpressionMaximized } =
            await vi.importActual('../../dice/diceRoller.js');
        expect(realRollExpression('3d8 + -3')).toBeNull(); // the pre-fix concat — unrollable (the defect)
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // d8 → 5 deterministically
        rollExpression.mockImplementation(realRollExpression);
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 0); // headroom 100 ≥ any 3d8−3 total → no clamp
        const caster = stats({ abilities: [{ name: 'Intelligence', bonus: -3 }] });

        const result = await trigger({ ...mcw5e, spellCastingAbility: 'Intelligence' }, { slotLevel: 5 }, caster);

        expect(result.formula).toBe('3d8 - 3');
        expect(rollExpression).toHaveBeenCalledWith('3d8 - 3');
        expect(result.targets).toEqual([{ targetName: 'Ally', healAmount: 12, rolls: [5, 5, 5], rawTotal: 12 }]);
        expect(result.totalHealed).toBe(12); // 3×5 − 3, applied in full

        // maximize leg — equally dead pre-fix (same parser): 3d8 max 24 − 3 = 21
        hasHealingMaximization.mockReturnValue(true);
        rollExpressionMaximized.mockImplementation(realRollExpressionMaximized);
        seedHp('Ally', 0);
        const maxed = await trigger({ ...mcw5e, spellCastingAbility: 'Intelligence' }, { slotLevel: 5 }, caster);
        expect(maxed.targets).toEqual([{ targetName: 'Ally', healAmount: 21, rolls: [8, 8, 8], rawTotal: 21 }]);
        randomSpy.mockRestore();
    });

    it('healing-bonus ctx tuple: identity stats, prof/level coercion census (prof||0, level||1), resolved once per cast not per target', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Ally1', maxHp: 100 }, { name: 'Ally2', maxHp: 100 }, { name: 'Ally3', maxHp: 100 },
        ]));
        seedHp('Ally1', 50); seedHp('Ally2', 50); seedHp('Ally3', 50);
        const caster = stats();
        roll('normal', 10, [10]); roll('normal', 10, [10]); roll('normal', 10, [10]);
        await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledTimes(1);
        const [statsArg, ctxArg] = resolveHealingBonusesWithDetails.mock.calls[0];
        expect(statsArg).toBe(caster);
        expect(ctxArg).toEqual({ prof: 3, level: 8, slotLevel: 5, campaignName: CAMPAIGN });

        const zeroed = stats({ proficiency: 0, level: 0 });
        roll('normal', 10, [10]); roll('normal', 10, [10]); roll('normal', 10, [10]);
        await trigger(mcw5e, { slotLevel: 5 }, zeroed);
        expect(resolveHealingBonusesWithDetails.mock.calls[1][1])
            .toEqual({ prof: 0, level: 1, slotLevel: 5, campaignName: CAMPAIGN });
    });

    it('flagship 3-target cast: per-target clamps, string/stored HP canon, full-HP zero-delta over-log, exact envelope, tuples, identities, single dispatch', async () => {
        const combatCtx = cs([
            { name: 'Goblin', maxHp: 7 },
            { name: 'Orc', maxHp: 15 },
            { name: 'Cleric', maxHp: 50 },
        ]);
        getCombatContext.mockResolvedValue(combatCtx);
        seedHp('Goblin', 5);
        seedHp('Orc', '9'); // string stored HP coerced by Number()
        // Cleric unseeded -> stored undefined -> current = maxHp

        roll('normal', 20, [4, 4, 4, 4, 4]);
        roll('normal', 8, [3, 3, 2]);
        roll('normal', 11, [5, 6]);
        const caster = stats();
        const result = await trigger(mcw5e, { slotLevel: 5 }, caster);

        expect(rollExpression).toHaveBeenCalledTimes(3); // one fixed roll per target
        expect(rollExpression).toHaveBeenCalledWith('3d8 + 4');
        expect(reads).toEqual(['Goblin|currentHitPoints', 'Orc|currentHitPoints', 'Cleric|currentHitPoints']);
        expect(hasHealingMaximization).toHaveBeenCalledWith(caster);
        expect(hasHealingMaximizationForTarget.mock.calls.map(c => [c[1], c[2]]))
            .toEqual([['Goblin', CAMPAIGN], ['Orc', CAMPAIGN], ['Cleric', CAMPAIGN]]);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(2);
        expect(applyHealingToTarget).toHaveBeenNthCalledWith(1, combatCtx, 'Goblin', 2, CAMPAIGN);
        expect(applyHealingToTarget).toHaveBeenNthCalledWith(2, combatCtx, 'Orc', 6, CAMPAIGN);

        // over-log quirk: full-HP Cleric logged with delta 0 although never applied
        expect(addEntry).toHaveBeenCalledTimes(3);
        expect(addEntry.mock.calls.map(c => [c[0], c[1].targetName, c[1].delta]))
            .toEqual([['test-campaign', 'Goblin', 2], ['test-campaign', 'Orc', 6], ['test-campaign', 'Cleric', 0]]);
        const goblinLog = addEntry.mock.calls[0][1];
        expect(goblinLog).toEqual({
            type: 'hp_change',
            targetName: 'Goblin',
            delta: 2,
            currentHp: 7,
            maxHp: 7,
            isHealing: true,
            sourceName: 'Cleric',
            note: 'Mass Cure Wounds',
            formula: '3d8 + 4',
            bonusDetails: undefined,
            timestamp: 0,
        });

        expect(result).toEqual({
            targets: [
                { targetName: 'Goblin', healAmount: 2, rolls: [4, 4, 4, 4, 4], rawTotal: 20 },
                { targetName: 'Orc', healAmount: 6, rolls: [3, 3, 2], rawTotal: 8 },
                { targetName: 'Cleric', healAmount: 0, rolls: [5, 6], rawTotal: 11 },
            ],
            formula: '3d8 + 4',
            totalHealed: 8,
            rolls: [4, 4, 4, 4, 4, 3, 3, 2, 5, 6],
            rawTotal: 39,
        });
        const events = dispatchSpy.mock.calls.map(c => c[0]);
        expect(events.map(e => e.type)).toEqual(['combat-summary-updated']);
    });

    // fixpass#470 (⚠ :398 — the fifth landing of the #378/#397 tail idiom):
    // the healer-frame tail `|| playerStats.hitPoints || 0` is RETIRED — a
    // maxHp-less row no longer borrows the caster's 50 as its ceiling. Armor
    // (no row max, finite stored 40) refuses LOUDLY on the max face BEFORE any
    // store read or roll — the finite-storedHp arm can no longer smuggle the
    // frame past the #361 currentHp guard into wrong clamped writes. Titan's
    // row-max negative-delta quirk stays byte-identical (the row leg is the
    // canonical face); the old totalHealed 0 was the fabricated Armor +10
    // cancelling the quirk — the honest sum now surfaces the -10 uncancelled.
    it('maxHp-less row refuses loudly — no healer-frame borrow, zero writes/reads/rolls; row-max negative delta quirk untouched (fixpass#470)', async () => {
        const combatCtx = cs([{ name: 'Armor' }, { name: 'Titan', maxHp: 50 }]);
        getCombatContext.mockResolvedValue(combatCtx);
        seedHp('Armor', 40);
        seedHp('Titan', '60');
        // ONE queued roll — Armor refuses before the dice; had it rolled, the
        // queue would drift (Titan's roll finds it empty and throws).
        roll('normal', 10, [10]);
        const q = await trigger(mcw5e, { slotLevel: 5 });
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Skipping Armor: unresolvable target maxHp (row maxHp=undefined). No roll, no write, no log row.');
        expect(reads).toEqual(['Titan|currentHitPoints']); // the max guard precedes the storedHp read
        expect(q).toEqual({
            targets: [{ targetName: 'Titan', healAmount: -10, rolls: [10], rawTotal: 10 }],
            formula: '3d8 + 4',
            totalHealed: -10,
            rolls: [10],
            rawTotal: 10,
        });
        expect(applyHealingToTarget).not.toHaveBeenCalled(); // Armor refused; Titan -10 fails the >0 gate
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1]).toEqual({
            type: 'hp_change',
            targetName: 'Titan',
            delta: -10,
            currentHp: 50,
            maxHp: 50,
            isHealing: false,
            sourceName: 'Cleric',
            note: 'Mass Cure Wounds',
            formula: '3d8 + 4',
            bonusDetails: undefined,
            timestamp: 0,
        });
    });

    // Aggravator (a) as filed (⚠ :398): the #361 guard checks currentHp, and
    // the ''/null-currentHp arm falls back to maxHp — pre-fix that fallback WAS
    // the healer frame for a corrupt row (finite → the guard PASSED → delta-0
    // lying hp_change row stamped with the caster's ceiling). Post-fix the max
    // face validates FIRST, so the '' arm can no longer route anywhere. Second
    // row: a corrupt (non-finite VALUE) row max — the free-write-lane corrupt
    // face #397 proved reachable — dies in the same guard ('abc' survives
    // `|| undefined`; the Number() kills it).
    it('maxHp-less row with empty stored HP + corrupt row-max value: both refuse on the max face before any read or roll (fixpass#470)', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Ghost' },                 // missing row max, stored '' — the filed ''/null arm
            { name: 'Rotted', maxHp: 'abc' },   // corrupt (non-finite VALUE) row max
        ]));
        seedHp('Ghost', ''); // the face is pinned by reads=[] below: the storedHp read never happens
        const result = await trigger(mcw5e, { slotLevel: 5 });
        expect(consoleSpy).toHaveBeenCalledTimes(2);
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Skipping Ghost: unresolvable target maxHp (row maxHp=undefined). No roll, no write, no log row.');
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Skipping Rotted: unresolvable target maxHp (row maxHp="abc"). No roll, no write, no log row.');
        expect(reads).toEqual([]); // the max guard precedes the storedHp read for BOTH rows
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(result).toEqual({ targets: [], formula: '3d8 + 4', totalHealed: 0, rolls: [], rawTotal: 0 });
        expect(triggerPostCastSelfHeals).not.toHaveBeenCalled(); // CLA-038 gate stays closed
    });

    // Aggravator (b) as filed (⚠ :398): selectLawfulTargets does NO
    // player/monster type split, so 1/1 placeholder player rows (App.jsx
    // campaign-select re-seed) resolved maxHp: 1 — a healed party member
    // clamped to the placeholder with a lying maxHp: 1 log row, while the
    // write chokepoint (hpModifier.js:132-135) resolved the player truth from
    // the runtime 'hitPoints' bucket. The landed CLA-055 canon
    // (massHealHandler.test.js 'heals player targets from runtime HP buckets
    // despite combatSummary stub maxHp:1') is the adjudicated shape, mirrored
    // here. The caster's hitPoints (50 — the retired tail's frame) appears
    // nowhere in the math.
    it('player row resolves max from the runtime hitPoints bucket, not the 1/1 placeholder (CLA-055 / fixpass#470)', async () => {
        const combatCtx = cs([
            { name: 'AasimarTest', type: 'player', maxHp: 1, currentHp: 1 },
        ]);
        getCombatContext.mockResolvedValue(combatCtx);
        getRuntimeValue.mockImplementation((entity, key, campaign) => {
            if (key !== 'currentHitPoints' && key !== 'hitPoints') {
                throw new Error(`unexpected store key read: ${key}`);
            }
            if (campaign !== CAMPAIGN) {
                throw new Error(`unexpected store read campaign: ${campaign}`);
            }
            reads.push(`${entity}|${key}`);
            if (key === 'hitPoints') return 33; // the player's real max — never the row's 1
            return 5;                           // currentHitPoints
        });
        roll('normal', 20, [4, 4, 4, 4, 4]);
        const result = await trigger(mcw5e, { slotLevel: 5 });
        expect(reads).toEqual(['AasimarTest|hitPoints', 'AasimarTest|currentHitPoints']);
        // headroom 33-5 = 28 ≥ roll 20 → heals in full against the runtime max
        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'AasimarTest', 20, CAMPAIGN);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            type: 'hp_change',
            targetName: 'AasimarTest',
            delta: 20,
            currentHp: 25,
            maxHp: 33,
            isHealing: true,
            sourceName: 'Cleric',
            note: 'Mass Cure Wounds',
            timestamp: 0,
        });
        expect(result.totalHealed).toBe(20);
    });

    it('player row with no max anywhere refuses loudly — no placeholder-1 clamp, no healer frame (fixpass#470)', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Nobody', type: 'player' }, // placeholder row stripped of BOTH sources
        ]));
        // default strict fake: both reads return undefined (unseeded store)
        const result = await trigger(mcw5e, { slotLevel: 5 });
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Skipping Nobody: unresolvable target maxHp (runtime \'hitPoints\'=undefined, row maxHp=undefined). No roll, no write, no log row.');
        expect(reads).toEqual(['Nobody|hitPoints']); // the player branch reads hitPoints; the currentHp read never happens
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(result).toEqual({ targets: [], formula: '3d8 + 4', totalHealed: 0, rolls: [], rawTotal: 0 });
    });

    // NaN-GATE family PART 2(3) (log-accuracy dispatch 2026-12-16): a corrupt
    // currentHitPoints bucket coerces to NaN through the stored-HP guard's
    // Number() — pre-fix every downstream leg carried NaN prose (the hp_change
    // delta/currentHp stamp; the `actualHeal > 0` HP write gate fail-closed,
    // the LOG row did not; the returned healAmount poisoned totalHealed). The
    // guard LOUD-SKIPS the target (prayerOfHealingService #1393 bad-row law):
    // console.error, no roll, no write, no log row, no result/totalHealed
    // contribution — the healthy ally still heals. FINITE faces byte-identical:
    // the negative-delta quirk + string coercion + '' = full HP pins above are
    // untouched (the guard fires on non-finite ONLY). Finiteness, not typeof.
    it('corrupt storedHp bucket: loud-skip — no roll, no write, no log row; healthy ally still heals', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'CorruptAlly', maxHp: 100 },
            { name: 'Ally', maxHp: 100 },
        ]));
        seedHp('CorruptAlly', 'abc');
        seedHp('Ally', 50);
        // ONE queued roll — a rolled skip would THROW past the queue (drift-proof).
        roll('normal', 20, [4, 4, 4, 4, 4]);

        const result = await trigger();

        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Skipping CorruptAlly: corrupt currentHitPoints bucket (stored="abc"). No roll, no write, no log row.');
        expect(result.targets.map(t => t.targetName)).toEqual(['Ally']);
        expect(result.totalHealed).toBe(20); // clamp(20, 100-50) — the corrupt target contributes NOTHING (never NaN)
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Ally', 20, CAMPAIGN);
        expect(addEntry.mock.calls.map(c => c[1].targetName)).toEqual(['Ally']);
    });

    it('dice routing: global maximization, per-target maximization, null-roll target skipped silently', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Goblin', maxHp: 7 }, { name: 'Orc', maxHp: 15 }]));
        seedHp('Goblin', 1);
        seedHp('Orc', 1);
        const caster = stats();

        hasHealingMaximization.mockReturnValueOnce(true);
        roll('max', 24, [8, 8, 8]);
        roll('max', 24, [8, 8, 8]);
        const g = await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).toHaveBeenNthCalledWith(1, '3d8 + 4');
        expect(g.totalHealed).toBe(20); // 6 + 14

        // per-target: only Goblin maximized (drift-proof queue asserts call order/mode)
        hasHealingMaximizationForTarget.mockImplementation((_s, name) => name === 'Goblin');
        roll('max', 24, [8, 8, 8]);
        roll('normal', 3, [3]);
        const p = await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(p.targets.map(t => t.healAmount)).toEqual([6, 3]);

        // null roll: target skipped — no result entry, no log for it, cast still dispatches
        hasHealingMaximizationForTarget.mockReturnValue(false);
        addEntry.mockClear();
        roll('normal', 4, [4]);
        rollNull();
        const n = await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(n.targets.map(t => t.targetName)).toEqual(['Goblin']);
        expect(addEntry.mock.calls.map(c => c[1].targetName)).toEqual(['Goblin']);
        expect(dispatchSpy).toHaveBeenCalledTimes(3);
    });

    it('healing bonuses: exact composed log formula, bonusDetails identity, Fortified-Health latch armed only on real heal', async () => {
        const details = [{ name: 'Inspiring Leader', amount: 2 }, { name: 'Fortified Health', amount: 1 }];
        resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 3, details });
        getCombatContext.mockResolvedValue(cs([{ name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 1);
        const caster = stats();

        roll('normal', 12, [4, 4, 4]);
        const r = await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(r.targets).toEqual([{ targetName: 'Goblin', healAmount: 6, rolls: [4, 4, 4], rawTotal: 15 }]);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            formula: '3d8 + 4 + (2 Inspiring Leader + 1 Fortified Health)',
            delta: 6,
            currentHp: 7,
        });
        expect(addEntry.mock.calls[0][1].bonusDetails).toBe(details);
        expect(markFortifiedHealthUsed).toHaveBeenCalledTimes(1);
        expect(markFortifiedHealthUsed).toHaveBeenCalledWith(caster, CAMPAIGN);

        // all full: zero heals must NOT arm the fortified latch (still over-logs delta 0)
        seedHp('Goblin', 7);
        roll('normal', 5, [5]);
        await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(markFortifiedHealthUsed).toHaveBeenCalledTimes(1);

        // fortified absent from details while healing happens: latch stays untouched
        resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: [{ name: 'Inspiring Leader', amount: 2 }] });
        seedHp('Goblin', 1);
        roll('normal', 4, [4]);
        await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(markFortifiedHealthUsed).toHaveBeenCalledTimes(1);
    });

    it('CLA-038 blessed healer fires on non-caster heal with exact meta; targetNames include zero-heal entries (quirk)', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Cleric', maxHp: 50 }, { name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 3); // Cleric unseeded -> full -> healAmount 0
        roll('normal', 20, [20]);
        roll('normal', 5, [5]);
        const caster = stats();
        await trigger(mcw5e, { slotLevel: 5 }, caster);
        expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1);
        expect(triggerPostCastSelfHeals).toHaveBeenCalledWith(mcw5e, { slotLevel: 5, targetNames: ['Cleric', 'Goblin'] }, caster, CAMPAIGN, MAP);
    });

    it('CLA-038 blessed healer stays silent when nothing healed or only the caster healed; rejection swallowed with exact log prefix', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 7);
        roll('normal', 20, [20]);
        await trigger(mcw5e, { slotLevel: 5 });
        expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();

        // caster-only healed: some(r.targetName !== casterName) fails
        getCombatContext.mockResolvedValueOnce(cs([{ name: 'Cleric', maxHp: 50 }]));
        seedHp('Cleric', 1);
        roll('normal', 20, [20]);
        await trigger(mcw5e, { slotLevel: 5 });
        expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();

        // rejection path: exact prefix + identical Error swallowed, cast completes
        getCombatContext.mockResolvedValueOnce(cs([{ name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 3);
        roll('normal', 5, [5]);
        triggerPostCastSelfHeals.mockRejectedValueOnce(new Error('boom'));
        const r = await trigger(mcw5e, { slotLevel: 5 });
        expect(r.totalHealed).toBe(4);
        expect(consoleSpy).toHaveBeenCalledWith('[massCureWoundsService] Post-cast self-heal failed:', new Error('boom'));
    });
});

// ── #1384 AoE selection law (range enforced, affiliation per disk verdict) ──
// DISK (public/data/spells.json 'Mass Cure Wounds', cited by name):
//   'A wave of healing energy washes out from a point of your choice within
//    range. Choose up to six creatures in a 30-foot-radius sphere centered on
//    that point.'  <- choice clause says CREATURES: no friendly/allies
//          wording -> hostiles in range are RAW-legal.
//   range '60 feet' (enforced here from caster via canonical isWithinRange;
//          the 30-ft sphere's point is picked upstream)
//   area_of_effect sphere size 30; no automation.maxTargets -> default 6.
describe('massCureWoundsService #1384 selection law', () => {
    it('hostile in range is selected (choice clause: creatures -> lawful); ally beyond the disk 60ft range is NEVER selected; range seam consulted per candidate', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Goblin', maxHp: 7 },   // hostile, 5ft inside AoE
            { name: 'FarAlly', maxHp: 50 }, // ally, 100ft out (beyond disk 60ft)
            { name: 'Cleric', maxHp: 50 },  // caster
        ]));
        seedHp('Goblin', 5);
        seedHp('FarAlly', 40);
        seedHp('Cleric', 10);
        outOfRange.add('FarAlly');
        roll('normal', 20, [20]);
        roll('normal', 20, [20]);
        roll('normal', 20, [20]); // 3rd stays queued: FarAlly is rejected by range before any dice
        const result = await trigger(mcw5e, { slotLevel: 5 });
        // FarAlly: out-of-range never selected.
        expect(result.targets.map(t => t.targetName)).toEqual(['Goblin', 'Cleric']);
        // range seam is consulted per candidate with the disk feet value, caster-centric
        expect(isWithinRange).toHaveBeenCalledTimes(3);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'FarAlly', 60);
        // affiliation arm: hostile in range stays eligible (disk-verdict lawful)
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 2, CAMPAIGN);
    });

    it('exactly-6 cap holds on the LAWFUL pool in array order (filter precedes slice); out-of-range candidates open no dice slot', async () => {
        // 9 candidates, 2 out-of-range (C4, Far) -> lawful pool of 7 EXCEEDS the
        // cap: slice(0,6) must take the first six lawful names. A slice-before-
        // filter defect would return C0..C5 including out-of-range C4; a missing
        // cap would return 7 targets.
        const many = Array.from({ length: 8 }, (_, i) => ({ name: `C${i}`, maxHp: 100 }));
        many.push({ name: 'Far', maxHp: 100 });
        getCombatContext.mockResolvedValue(cs(many));
        many.forEach(c => seedHp(c.name, 50));
        outOfRange.add('C4');
        outOfRange.add('Far');
        for (let i = 0; i < 6; i++) roll('normal', 10, [10]);
        const result = await trigger(mcw5e, { slotLevel: 5 });
        expect(result.targets.map(t => t.targetName)).toEqual(['C0', 'C1', 'C2', 'C3', 'C5', 'C6']);
        expect(rollExpression).toHaveBeenCalledTimes(6); // cap cuts C7; no roll for C4/Far
        expect(applyHealingToTarget).toHaveBeenCalledTimes(6);
    });

    it('#1348 single-target edges: one lawful target heals exactly it; sole candidate out-of-range -> noTargets, zero dice, zero dispatch', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Near', maxHp: 100 }]));
        seedHp('Near', 90);
        roll('normal', 15, [7, 8]);
        const one = await trigger(mcw5e, { slotLevel: 5 });
        expect(one.targets.map(t => t.targetName)).toEqual(['Near']);
        expect(one.totalHealed).toBe(10);

        getCombatContext.mockResolvedValueOnce(cs([{ name: 'Beyond', maxHp: 100 }]));
        seedHp('Beyond', 95);
        outOfRange.add('Beyond');
        roll('normal', 15, [7, 8]); // stays queued: Beyond is rejected by range before any dice
        const none = await trigger(mcw5e, { slotLevel: 5 });
        expect(none).toEqual({ noTargets: true });
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'Beyond', 60);
    });

    it('maxTargets reads disk automation.maxTargets when present (2 overrides disk-six default); disk row carries no automation.maxTargets', async () => {
        expect(mcw5e.automation?.maxTargets).toBeUndefined(); // default 6 stands for the disk row
        const spell = { ...mcw5e, automation: { type: 'mass_cure_wounds', maxTargets: 2 } };
        const many = Array.from({ length: 4 }, (_, i) => ({ name: `C${i}`, maxHp: 100 }));
        getCombatContext.mockResolvedValue(cs(many));
        many.forEach(c => seedHp(c.name, 50));
        // 6 queued as slack; only 2 consumed — the disk maxTargets override caps
        // before any dice (a default-6 path would heal all 4 candidates).
        for (let i = 0; i < 6; i++) roll('normal', 10, [10]);
        const result = await trigger(spell, { slotLevel: 5 });
        expect(result.targets.map(t => t.targetName)).toEqual(['C0', 'C1']); // disk override honored, no hardcode
    });

    // W15(a) ruling (test-maintain-gated.md SESSION 25 :179), Q13 item (4)
    // scope (owner, 2026-12-19): the 5e disk text "This spell has no effect
    // on undead or constructs" is enforced in the shared factory for 5e-
    // context casters — the lawful pool excludes them. Carrier-row shape per
    // the fleet census (encounterToInitiative.js:177-178: type:'npc' +
    // monsterType from monsters.json); case faces per the disk vocabulary
    // ('Undead'/'Construct' AND 'undead' — the gate folds consumer-side,
    // sleepService.test.js:389 idiom). The type gate PRECEDES the range seam
    // (an excluded creature is not a candidate at all — the range census
    // proves it) and precedes the cap slice (no store read, no dice, no
    // maxTargets slot consumed). The Humanoid control falsifies a blanket
    // npc-rejection misread. The rules branch is EXPLICIT here ('5e'); the
    // 2024 healed face + the unset-default arm are pinned below.
    it('5e caster: undead/construct in range are NEVER selected (type gate precedes range + cap); Humanoid control heals', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Zombie', type: 'npc', monsterType: 'Undead', maxHp: 50 },
            { name: 'Iron Golem', type: 'npc', monsterType: 'Construct', maxHp: 50 },
            { name: 'Skeleton', type: 'npc', monsterType: 'undead', maxHp: 50 },
            { name: 'Orc', type: 'npc', monsterType: 'Humanoid', maxHp: 100 },
        ]));
        seedHp('Zombie', 10);
        seedHp('Iron Golem', 10);
        seedHp('Skeleton', 10);
        seedHp('Orc', 50);
        // ONE queued roll — the three excluded rows must never reach the dice
        // (a stray second roll would throw past the queue: drift-proof).
        roll('normal', 20, [4, 4, 4, 4, 4]);
        const result = await trigger(mcw5e, { slotLevel: 5 }, stats({ rules: '5e' }));
        expect(result.targets.map(t => t.targetName)).toEqual(['Orc']);
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Orc', 20, CAMPAIGN);
        // the type gate precedes the range seam: excluded rows are never range-consulted
        expect(isWithinRange).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'Orc', 60);
        // zero store work for the excluded rows
        expect(reads).toEqual(['Orc|currentHitPoints']);
    });

    it('5e caster: excluded rows consume NO maxTargets slot — 6 lawful Humanoids + an undead still fills the cap-6 pool (filter precedes slice)', async () => {
        const many = Array.from({ length: 6 }, (_, i) => ({ name: `Ally${i}`, type: 'npc', monsterType: 'Humanoid', maxHp: 100 }));
        many.push({ name: 'Wraith', type: 'npc', monsterType: 'Undead', maxHp: 50 });
        getCombatContext.mockResolvedValue(cs(many));
        many.forEach(c => seedHp(c.name, 50));
        for (let i = 0; i < 6; i++) roll('normal', 10, [10]);
        const result = await trigger(mcw5e, { slotLevel: 5 }, stats({ rules: '5e' }));
        expect(result.targets.map(t => t.targetName)).toEqual(['Ally0', 'Ally1', 'Ally2', 'Ally3', 'Ally4', 'Ally5']);
        expect(rollExpression).toHaveBeenCalledTimes(6); // the undead never rolled; the cap cut nothing lawful
        expect(reads).not.toContain('Wraith|currentHitPoints');
    });

    // Q13 item (4) ruling (owner, 2026-12-19): the 2024 PHB/SRD 5.2 REMOVED
    // the "no effect on undead or constructs" clause (SRD 5.2.1 / PHB 2024
    // p.296 — the 2024 disk row carries no clause), so the W15(a) gate is
    // 5e-context ONLY: a 2024 caster's undead/construct targets are RAW-legal
    // candidates — never type-filtered, range-consulted, rolled and healed
    // like any other creature. The production-coupled face: the 2024 disk row
    // + the caster's '2024' rules field (dataLoader routes the row by rules).
    it('2024 caster: undead/construct targets are healed — NO type gate (2024 RAW removed the clause)', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Zombie', type: 'npc', monsterType: 'Undead', maxHp: 50 },
            { name: 'Iron Golem', type: 'npc', monsterType: 'Construct', maxHp: 50 },
            { name: 'Skeleton', type: 'npc', monsterType: 'undead', maxHp: 50 },
            { name: 'Orc', type: 'npc', monsterType: 'Humanoid', maxHp: 100 },
        ]));
        seedHp('Zombie', 10);
        seedHp('Iron Golem', 10);
        seedHp('Skeleton', 10);
        seedHp('Orc', 50);
        // FOUR queued rolls — every candidate reaches the dice (the 5e pin's
        // single-roll census above is the excluded face's mirror; a stray type
        // filter here would throw past the queue: drift-proof).
        for (let i = 0; i < 4; i++) roll('normal', 20, [4, 4, 4, 4, 4]);
        const result = await trigger(mcw2024, { slotLevel: 5 }, stats({ rules: '2024' }));
        expect(result.targets.map(t => t.targetName)).toEqual(['Zombie', 'Iron Golem', 'Skeleton', 'Orc']);
        expect(result.formula).toBe(mcw2024.heal_at_slot_level[5].replace('MOD', '4'));
        expect(result.totalHealed).toBe(80);
        expect(rollExpression).toHaveBeenCalledTimes(4);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(4);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Zombie', 20, CAMPAIGN);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Iron Golem', 20, CAMPAIGN);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Skeleton', 20, CAMPAIGN);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Orc', 20, CAMPAIGN);
        // no pre-range type filter: every candidate is range-consulted
        expect(isWithinRange).toHaveBeenCalledTimes(4);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'Zombie', 60);
        expect(reads).toEqual([
            'Zombie|currentHitPoints',
            'Iron Golem|currentHitPoints',
            'Skeleton|currentHitPoints',
            'Orc|currentHitPoints',
        ]);
    });

    // The rulesFactory.js:27 `rules || '5e'` idiom arm: an UNSET caster rules
    // field defaults to 5e — the W15(a) exclusion stands (fleet precedent:
    // combatSuperiorityHandler.test.js:484-485 pins its falsy-default arm;
    // "one pin suffices").
    it('unset caster rules defaults to 5e: the undead/construct exclusion stands', async () => {
        getCombatContext.mockResolvedValue(cs([
            { name: 'Wraith', type: 'npc', monsterType: 'Undead', maxHp: 50 },
            { name: 'Orc', type: 'npc', monsterType: 'Humanoid', maxHp: 100 },
        ]));
        seedHp('Wraith', 10);
        seedHp('Orc', 50);
        roll('normal', 20, [4, 4, 4, 4, 4]);
        const result = await trigger(mcw5e, { slotLevel: 5 }, stats()); // no rules field
        expect(result.targets.map(t => t.targetName)).toEqual(['Orc']);
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'Orc', 60);
        expect(reads).toEqual(['Orc|currentHitPoints']);
    });
});
