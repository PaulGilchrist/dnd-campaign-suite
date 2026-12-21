// @maintained-by-ai 2026-12-12
// MA-0068: Adult Brass Dragon Sleep Breath — the staged-breath face of the
// DUAL-FACE sleepService (SP-107 Sleep spell owns the defaults; the breath
// rides the SAME seams via options: CON repeat save, concentrate:false, no
// caster concentration). Disk canon read PROGRAMMATICALLY from
// public/data/monsters.json (monsters are 5e-shared only — no
// public/data/2024/monsters.json exists, so there is no second-ruleset copy):
// Adult Brass Dragon Sleep Breath save_dc 18 / save_type "Constitution" /
// staged_sleep.unconscious_minutes 10 rides PICKER-ARM as the combat-duration
// transport { until: 'combat', unconsciousMinutes: 10 } (sleepStagingForAction,
// MonsterCardModal.jsx) through SaveAttackAoeModal VERBATIM — the retired
// `?? 100` fallback stays DELETED (lane-1 2026-11-29). Near-miss rows never
// stage through this lane (NO staged_sleep key): Brass Dragon Wyrmling DC 11,
// Young Brass Dragon DC 14; Ancient Brass Dragon DC 21 stages the identical
// shape (drives the coexistence legs below).
//
// OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — 1 round = 6 seconds):
// escalation arms addExpiration rounds = authored minutes × 10 (DERIVED, not
// laundered) + the until marker DERIVED via sweepClassForRounds from that
// count ('combat' for both current faces — fixpass#380); maturity OR
// sweepCombatScopedExpirations (new initiative roll, short/long rest),
// whichever seam hits first, drains it (`rounds: Infinity` RETIRED); the
// repeat saves mature at turn seams. This service carries only the derived
// finite count and stays grep-clean of Date.now/setTimeout/setInterval (seam-
// clear owners #1285/#1294).
//
// fix#343 (#1414 te-source collision class, reader half; fix#112
// weakeningBreath precedent): readers match effect+target+SOURCE (registry
// identity law registerTargetEffect target+effect+source). Writers always
// carried te.source (stageSleepEffect :108-census + expiration payload) —
// collision was PURELY reader-side: findSleepEffects returns ALL instances of
// the key on the target and every one adjudicates its OWN ladder at its OWN
// dc/saveType; stageSleepTargets dedups on target+effect+source (same-source
// re-cast resets ITS row; a second brass dragon COEXISTS — the pre-fix
// takeover pins flipped to coexistence); the turn-END mutation + strip
// triple-match; wake stays TARGET-wide BY RAW design ("ends early if the
// target takes damage" — any wake ends every ladder on the target; callers
// carry no effect-source and source-filtering would strand losing ladders),
// logging each retired instance under its OWN source. Same te key
// 'sleep_staged' fronts BOTH producers by design (#1378): the spell
// (WIS/concentration) and the breath (CON/staged_until_repeat_save) — source
// owns each ladder; saveType+duration stay the badge's FACE.
//
// Quirk pins preserved per-instance: STRICT lowercase stage gate
// (applySleepTurnEnd — capital-"Incapacitated" GM te handled:false fully
// inert, OPPOSITE of the paralyzing twin #1390 whose capital stage rides the
// escalate leg), condition filtering case-INsensitive (lower()); a sparse GM te
// with NO dc is REFUSED LOUDLY (F25 census 2026-12-21 — the retired `?? 10`
// fabricated a DC no book pins: the spell face's DC is the caster's spell save
// DC, the Brass breath faces author 18/21), while a dc-bearing sparse te still
// defaults saveType WIS / authored-minutes 1 + until:'combat'
// (the rule-defined SPELL duration — never a numeric-rounds fabrication) /
// logLabel "Sleep spell" — the SPELL shape onto a sparse te is
// REGISTRY-CONSISTENT (the GM adder field set for sleep_staged is
// ['source','dc'] under label 'Sleep', targetEffectDefinitions.js:533, and
// every in-game producer stamps the FULL CON shape); wakeSleepTarget's reason
// byte hardcodes "Sleep ends (...)" — the te label never appears in wake
// logs; PC prompt ??0-swallow logs "rolled 0 + 0 = 0". Turn-END returns
// { handled, results[] } — one row per source instance; navigationHandlers
// ignores it (fire-and-forget .catch). Key convention (test-maintain-bugs.md
// pass #235): combat-summary save bonuses are consumed under the ABBREVIATED
// saveBonuses.con key (saveTypeAbbr), never a full-word 'constitution' key.
//
// OWNERSHIP: base sleepService.test.js owns the plain-spell face (triggerSleep,
// isSleepImmune, WIS/concentration defaults incl. the concentrate-true
// staging + already-concentrating skip, the handled:false matrix INCLUDING the
// sourceless-te refusal — the casterName==null check is source-agnostic, NOT
// re-grown here, skipSync honour, wake array-target addressing + wake log
// catch). SaveAttackAoeModal.staged-sleep owns the picker call-args;
// MonsterCardModal.sleep-breath owns disk-row transport + recharge and
// EXPLICITLY delegates the "turn-END sleep ladder" here. This file owns ONLY
// the staged-breath service bytes: disk-driven staging envelope +
// coexistence/same-source replace, concentrate:false short-circuit, the NPC
// CON ladder walk (the >= tie rides the two-dragon leg), the PC prompt lane
// (envelope + two-ladder corollary), gate/sparse fallbacks, breath wake
// bytes, and log-failure robustness.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

vi.mock('../effects/tranceRules.js', () => ({
    hasTranceTrait: vi.fn(() => false),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

import storage from '../../ui/storage.js';
import {
    stageSleepTargets,
    applySleepTurnEnd,
    wakeSleepOnDamage,
    SLEEP_TE_EFFECT,
} from './sleepService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addConcentration } from '../../combat/concentration/concentrationService.js';
import { addEntry } from '../../ui/logService.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';

const campaignName = 'test-campaign';
const CASTER = 'Adult Brass Dragon 1';
const CASTER2 = 'Ancient Brass Dragon 2';
const T1 = 'Thug 1';
const T2 = 'Thug 2';
const PC = 'PlayerB';

// Disk canon, programmatic (drift-proof): the authored minutes the picker
// transports VERBATIM at arm time (#755 verdict, retired ×10 seam).
const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const roster = Array.isArray(monsters) ? monsters : (monsters.monsters || Object.values(monsters));
const breathOf = (name) => {
    const row = roster.find(m => m.name === name);
    return [...(row.multi_actions || []), ...(row.actions || [])].find(a => a.name === 'Sleep Breath');
};
const adultBreath = breathOf('Adult Brass Dragon');
const ancientBreath = breathOf('Ancient Brass Dragon');
const DISK_DC = adultBreath.save_dc; // 18
const ANC_DC = ancientBreath.save_dc; // 21
const DISK_MINUTES = Number(adultBreath.staged_sleep.unconscious_minutes); // 10

// Byte mirror of stageSleepEffect()'s producer envelope for the breath face —
// the real caller (SaveAttackAoeModal.applyStagedSleepSave) passes exactly
// these disk-driven values: disk save_type 'Constitution' → te 'CON'.
function breathTe(overrides = {}) {
    return {
        target: T1,
        effect: SLEEP_TE_EFFECT,
        source: CASTER,
        condition: 'incapacitated',
        stage: 'incapacitated',
        dc: DISK_DC,
        saveType: 'CON',
        duration: 'staged_until_repeat_save',
        label: 'Sleep Breath',
        logLabel: 'Sleep Breath',
        unconsciousMinutes: DISK_MINUTES,
        until: 'combat',
        ...overrides,
    };
}

// ── Strict argument-keyed STATEFUL runtime store fake ──────────────────────
// Throws on any unexpected campaign, owner/key pairing, unseeded save prompt,
// or unstubbed d20 roll — no silent undefined branches. Reads return
// structural clones (real store fidelity); writes land in the store so the
// ladder COMPOSES across invocations, and every write is budget-recorded with
// its skipSync POSITION (#1341). deleteRuntimeKey is load-bearing: the
// drain-to-evict law (targetEffectsBucket.js) DELETEs the campaign key when
// the bucket empties.
let store, cs, writes, reads, logs, prompts, expirations, rolls;

const jclone = (v) => JSON.parse(JSON.stringify(v)); // store values are JSON-safe

function assertScope(owner, key, campaign, op) {
    if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on ${op}`);
    const ok = owner === 'campaign' ? key === 'targetEffects' : key === 'activeConditions';
    if (!ok) throw new Error(`[test-fake] unexpected ${op} ${owner}.${key} (no concentration/damage reads allowed in this lane)`);
}

beforeEach(() => {
    vi.resetAllMocks();
    store = { campaign: { targetEffects: [] } };
    cs = { creatures: [] };
    writes = [];
    reads = [];
    logs = [];
    prompts = [];
    expirations = [];
    rolls = [];

    getRuntimeValue.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'read');
        reads.push([owner, key]);
        const bucket = store[owner];
        return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
    });
    setRuntimeValue.mockImplementation((owner, key, value, campaign, skipSync) => {
        assertScope(owner, key, campaign, 'write');
        if (!Array.isArray(value)) throw new Error(`[test-fake] write ${owner}.${key} must be an array, got ${typeof value}`);
        if (!store[owner]) store[owner] = {};
        store[owner][key] = jclone(value);
        writes.push({ owner, key, value: jclone(value), skipSync });
        return Promise.resolve();
    });
    // Drain-to-evict: the last-row drain DELETEs the key — the store mirror
    // faithfully loses the bucket (reads answer null; consumers guard with a
    // falsy fallback); the mutation census records the evict as an empty entry.
    deleteRuntimeKey.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'delete');
        if (store[owner]) delete store[owner][key];
        writes.push({ owner, key, value: [], skipSync: false });
        return Promise.resolve();
    });
    addEntry.mockImplementation((campaign, entry) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on addEntry`);
        logs.push(jclone(entry));
        return Promise.resolve();
    });
    getCombatSummary.mockImplementation((campaign) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCombatSummary`);
        return cs;
    });
    // Player legs must seed their prompt outcome explicitly — an unseeded
    // repeat-save prompt is a test bug, so THROW instead of hang.
    createSaveListener.mockImplementation(() => {
        throw new Error('[test-fake] unexpected save prompt — seed createSaveListener first');
    });
    // Raw reference (NOT jclone): the escalation clock rides a raw-arg
    // capture, so a missing until:'combat' byte can never slip through.
    addExpiration.mockImplementation((entry) => { expirations.push(entry); });
    // Fixed-natural d20 queue: roll = floor(((n-1)/20)*20)+1 = n exactly.
    // An unstubbed roll inside this lane is a test bug — THROW.
    vi.spyOn(Math, 'random').mockImplementation(() => {
        if (!rolls.length) throw new Error('[test-fake] unstubbed d20 roll — seed dice(n) first');
        return (rolls.shift() - 1) / 20;
    });
});

afterEach(() => {
    vi.restoreAllMocks(); // always release Math.random + console spies
});

const dice = (...naturals) => rolls.push(...naturals);
const tuples = (from = 0) => writes.slice(from).map(w => [w.owner, w.key, w.value, w.skipSync]);

describe('MA-0068 sleepService staged-breath face (Adult Brass Dragon Sleep Breath)', () => {
    it('stages a byte-exact disk-driven te per failed target (Constitution→CON live branch, concentrate:false short-circuits concentration + storage + combat-summary read); a same-target re-stage by ANOTHER dragon COEXISTS as its own ladder — Ancient Brass DC 21 no longer takes over the Adult ladder (fix#343 flips the #1295-class takeover pin)', async () => {
        // Disk canon canaries — invented nothing (#1362): these are the REAL rows.
        expect(adultBreath.save_dc).toBe(18);
        expect(adultBreath.save_type).toBe('Constitution');
        expect(DISK_MINUTES).toBe(10);
        expect(ancientBreath.staged_sleep.unconscious_minutes).toBe(10);
        for (const nearMiss of ['Brass Dragon Wyrmling', 'Young Brass Dragon']) {
            expect(breathOf(nearMiss).staged_sleep).toBeUndefined(); // never staged via this lane
        }

        store[T1] = { activeConditions: ['poisoned'] }; // pre-existing condition survives the append
        const options = {
            saveType: adultBreath.save_type, // disk 'Constitution' → saveTypeAbbr word lookup is the LIVE branch
            concentrate: false,
            label: adultBreath.name,
            logLabel: adultBreath.name,
            unconsciousMinutes: DISK_MINUTES,
            until: 'combat',
        };

        const staged = await stageSleepTargets(campaignName, CASTER, [T1, T2], DISK_DC, options);

        expect(staged).toEqual([T1, T2]);
        expect(options).toEqual({
            saveType: 'Constitution', concentrate: false, label: 'Sleep Breath',
            logLabel: 'Sleep Breath', unconsciousMinutes: 10, until: 'combat',
        }); // input purity (#1395): sleepStageSpec never mutates the caller's options
        expect(store[T1].activeConditions).toEqual(['poisoned', 'incapacitated']);
        expect(store[T2].activeConditions).toEqual(['incapacitated']);
        // Deep-equality pins the FULL te byte set per row (extra or missing keys fail here).
        expect(store.campaign.targetEffects).toEqual([breathTe(), breathTe({ target: T2 })]);
        // Write budget: per-target condition writes carry explicit skipSync:false
        // (applyCondition arg, sleepService.js:126); the single te write is 4-arg
        // → skipSync undefined (producer broadcasts, #1341 position-audited).
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['poisoned', 'incapacitated'], false],
            [T2, 'activeConditions', ['incapacitated'], false],
            ['campaign', 'targetEffects', [breathTe(), breathTe({ target: T2 })], undefined],
        ]);
        expect(getCombatSummary).not.toHaveBeenCalled(); // concentrate:false returns BEFORE the spell's concentration block
        expect(addConcentration).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(logs).toHaveLength(0);        // staging itself is silent (the modal lane owns roll/grant logs)
        expect(expirations).toHaveLength(0); // clocks register only at the escalation seam

        // fix#343 takeover leg FLIPPED: Ancient Brass DC 21 breathes the SAME
        // target — source-matched existingIdx (sleepIndex) misses CASTER2, so it
        // APPENDS its own ladder. CASTER1's DC 18 te on T2 survives UNTOUCHED;
        // two coexisting instances (two ladders, two DCs — registry law
        // registerTargetEffect target+effect+source, fix#112 precedent).
        const w0 = writes.length;
        const restaged = await stageSleepTargets(campaignName, CASTER2, [T2], ANC_DC, options);
        expect(restaged).toEqual([T2]);
        expect(store.campaign.targetEffects).toEqual([
            breathTe(),
            breathTe({ target: T2 }),
            breathTe({ target: T2, source: CASTER2, dc: ANC_DC }),
        ]);
        expect(tuples(w0)).toEqual([
            [T2, 'activeConditions', ['incapacitated'], false], // applyCondition always re-writes (lower()-filter, then append)
            ['campaign', 'targetEffects', [
                breathTe(),
                breathTe({ target: T2 }),
                breathTe({ target: T2, source: CASTER2, dc: ANC_DC }),
            ], undefined],
        ]);

        // Same-source re-stage still REPLACES its OWN row (ladder reset at the
        // new dc); the other dragon's row and the T1 row stay untouched.
        const w1 = writes.length;
        await stageSleepTargets(campaignName, CASTER, [T2], ANC_DC, options);
        expect(store.campaign.targetEffects).toEqual([
            breathTe(),
            breathTe({ target: T2, dc: ANC_DC }),
            breathTe({ target: T2, source: CASTER2, dc: ANC_DC }),
        ]);
        expect(tuples(w1).map(t => [t[0], t[2].length])).toEqual([
            [T2, 1], // condition write
            ['campaign', 3], // 3 tes total: T2's CASTER row replaced at idx 1, count unchanged
        ]);
    });

    it('NPC ladder walk COMPOSES on the live te across seams: CON consumes saveBonuses.con never wis; first fail escalates with ONE owner-law clock (rounds: 100 = authored 10 minutes × 10 + until:combat marker); later turn-ends are handled:false write-inert (no re-roll — rolls queue stays empty); damage 0 is read-inert, damage 4 wakes with the hardcoded "Sleep ends" reason (te label never surfaces)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 1, wis: 9 } }];
        const otherLadder = breathTe({ target: T2, source: CASTER2 });
        const weakening = { target: T1, effect: 'weakening_breath', source: 'Adult Gold Dragon 1' };
        store.campaign.targetEffects = [breathTe(), otherLadder, weakening];
        store[T1] = { activeConditions: ['incapacitated'] };

        // Turn-end 1 — failed stage-1 repeat save. A WIS-consuming bug would
        // tie 9 + 9 = 18 ≥ DC 18 and falsely END the ladder right here.
        dice(9);
        const r1 = await applySleepTurnEnd(campaignName, T1);
        expect(r1).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 9, total: 10 }] });
        const escalated = breathTe({ stage: 'unconscious', condition: 'unconscious' });
        // navigationHandlers.js:187 calls applySleepTurnEnd campaign-wide WITHOUT
        // options → skipSync === false on every write (5-arg form at :243-245).
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [escalated, otherLadder, weakening], false],
            [T1, 'activeConditions', [], false],            // Incapacitated stripped…
            [T1, 'activeConditions', ['unconscious'], false], // …then Unconscious applied (live-store order)
        ]);
        expect(expirations).toEqual([{
            attackerName: CASTER,
            targetName: T1,
            effects: [
                { type: 'condition', condition: 'unconscious' },
                { type: 'remove_target_effect', effectKey: SLEEP_TE_EFFECT, source: CASTER, target: T1 },
            ],
            campaignName,
            rounds: DISK_MINUTES * 10, // owner law: authored 10 minutes at 1 round = 6 seconds (derived, never laundered)
            until: 'combat',
        }]);
        expect(logs).toEqual([
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-sleep-repeat', targetName: T1,
                saveDc: DISK_DC, saveType: 'CON', success: false, roll: 9, total: 10, saveBonus: 1,
                description: `${T1} failed its repeat Constitution save (DC ${DISK_DC}, rolled 9 + 1 = 10) — falls Unconscious.`,
            },
            {
                type: 'condition', action: 'applied', characterName: T1, condition: 'Unconscious',
                reason: 'Sleep Breath (failed repeat save)', sourceName: CASTER,
                note: `${T1} falls Unconscious. The effect ends early if ${T1} takes damage or someone within 5 feet uses an action to shake it awake.`,
            },
        ]);
        expect(prompts).toHaveLength(0); // NPC auto-roll leg — never a player prompt

        // Turn-end 2 — escalated te composed straight from the store: the strict
        // stage gate sheds it handled:false BEFORE any cs read or roll — the
        // empty dice queue above would THROW if the ladder re-rolled.
        const w = writes.length, l = logs.length;
        const r2 = await applySleepTurnEnd(campaignName, T1);
        expect(r2).toEqual({ handled: false });
        expect(writes).toHaveLength(w);
        expect(logs).toHaveLength(l);
        expect(expirations).toHaveLength(1); // still the single escalation clock

        // Damage 0 never wakes — returns before touching the store.
        const rr = reads.length;
        expect(wakeSleepOnDamage(campaignName, T1, 0)).toBe(false);
        expect(reads).toHaveLength(rr);
        expect(writes).toHaveLength(w);

        // Damage 4 wakes via the applyDamage seam: te filtered out (both
        // bystanders survive), Unconscious stripped, and the reason byte is
        // HARDCODED 'Sleep ends (target took damage)' — 'Sleep Breath' label
        // asymmetry: wakeSleepTarget never reads te.label.
        expect(wakeSleepOnDamage(campaignName, T1, 4)).toBe(true);
        expect(tuples(w)).toEqual([
            ['campaign', 'targetEffects', [otherLadder, weakening], false],
            [T1, 'activeConditions', [], false], // removeCondition('incapacitated') is inert — ONE condition write
        ]);
        expect(logs.at(-1)).toEqual({
            type: 'condition', action: 'removed', characterName: T1, condition: 'Unconscious',
            reason: 'Sleep ends (target took damage)', sourceName: CASTER,
        });

        // Post-wake the ladder is fully shed: handled:false, nothing left to do.
        const r3 = await applySleepTurnEnd(campaignName, T1);
        expect(r3).toEqual({ handled: false });
        expect(expirations).toHaveLength(1);
    });

    // fixpass#380 law-false-marker regression (duration-ladder derivation
    // idiom): the escalation marker is DERIVED via sweepClassForRounds from
    // the authored minutes × 10 count, never a hand-written literal. SYNTHETIC
    // ≥1h / ≥24h authored faces — test-only fixtures; NO disk row exists at
    // ≥1h (monsters.json authors unconscious_minutes:10 only, canaried in the
    // staging test above), and both current faces pin until:'combat' through
    // the SAME derivation (walk test :rounds 100, sparse test :rounds 10 —
    // they stay GREEN unchanged; the ladder-equivalence IS the contract).
    // Law ladder (durationLadder.js): 60 min ⇒ 600 rounds ⇒ 'rest' (a new
    // initiative roll must NEVER drain an hour-scale stun); 1440 min ⇒ 14,400
    // rounds ⇒ 'longRest' (day-scale). Strongest form: exact toEqual on the
    // written entry. The te's own until:'combat' stamp (the staging transport
    // contract, sleepStageSpec) is untouched by the derivation — this test
    // pins the expiration entry only.
    it.each([
        ['60 minutes', 60, 600, 'rest'],
        ['1440 minutes', 1440, 14400, 'longRest'],
    ])('synthetic %s authored face escalates with the DERIVED sweep marker (rounds: %i ⇒ until:%s), never a law-false hand-written combat literal', async (_label, minutes, rounds, until) => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        store.campaign.targetEffects = [breathTe({ unconsciousMinutes: minutes })];
        store[T1] = { activeConditions: ['incapacitated'] };

        dice(5); // 5 + 0 < DC 18 → fail ⇒ escalate this source's ladder
        const r = await applySleepTurnEnd(campaignName, T1);
        expect(r).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 5, total: 5 }] });
        expect(expirations).toEqual([{
            attackerName: CASTER,
            targetName: T1,
            effects: [
                { type: 'condition', condition: 'unconscious' },
                { type: 'remove_target_effect', effectKey: SLEEP_TE_EFFECT, source: CASTER, target: T1 },
            ],
            campaignName,
            rounds,
            until,
        }]);
    });

    it('log-failure robustness: every addEntry rejection on the repeat-save SUCCESS path (17 + CON 1 = 18, the exact DC tie) fires both catch sites in call order with the exact prefix and the identical Error while the mechanical strip still commits (te spliced past the bystander, Incapacitated removed, no clock)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 1 } }];
        const weakening = { target: T1, effect: 'weakening_breath', source: 'Adult Gold Dragon 1' };
        store.campaign.targetEffects = [breathTe(), weakening];
        store[T1] = { activeConditions: ['incapacitated'] };

        const err = new Error('log-boom');
        addEntry.mockImplementation(() => Promise.reject(err));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        dice(17);
        const r = await applySleepTurnEnd(campaignName, T1);

        expect(r).toEqual({ handled: true, results: [{ source: CASTER, success: true, roll: 17, total: 18 }] });
        // The two catches on the success path (:367 save_result, :269 condition
        // removal) fire in call order; the strip commits regardless.
        expect(consoleSpy.mock.calls).toEqual([
            ['[sleepService] Error logging repeat save result:', err],
            ['[sleepService] Error logging condition removal:', err],
        ]);
        expect(consoleSpy.mock.calls[0][1]).toBe(err); // identical Error instance, not re-wrapped
        expect(store.campaign.targetEffects).toEqual([weakening]);
        expect(store[T1].activeConditions).toEqual([]);
        expect(expirations).toHaveLength(0); // success never registers a clock
    });

    it('PC leg: each sleep ladder on a player gets its OWN queued prompt at its own dc/source (dc_success "none", dragon-attributed condition label), adjudicated sequentially — a numeric-less success outcome ??0-swallows as "rolled 0 + 0 = 0" yet strips te + Incapacitated byte-identically to the NPC leg; a second ladder from ANOTHER dragon prompts again, FAILS → escalates its own row while the sibling guard HOLDS Incapacitated for the escalated sleeper', async () => {
        cs.creatures = [{ name: PC, type: 'player' }];
        const outcomes = [{ success: true }, { success: false }, { success: true }]; // phase 1 success; phase 2 fail then success
        let call = 0;
        createSaveListener.mockImplementation((campaign, opts) => {
            const o = outcomes[call];
            if (!o) throw new Error('[test-fake] unexpected extra save prompt — seed outcomes first');
            prompts.push({ campaign, opts });
            call += 1;
            return { promptId: `breath-repeat-${call}`, promise: Promise.resolve(o) };
        });

        // Phase 1 — single ladder: the full disk-shaped prompt envelope + the
        // ??0-swallow log bytes.
        store.campaign.targetEffects = [breathTe({ target: PC })];
        store[PC] = { activeConditions: ['incapacitated'] };

        const result = await applySleepTurnEnd(campaignName, PC);

        expect(prompts).toEqual([{
            campaign: campaignName,
            opts: {
                targetName: PC, saveType: 'CON', saveDc: DISK_DC,
                dcSuccess: 'none', sourceName: CASTER, condition: 'Sleep Breath (repeat save)',
            },
        }]);
        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: true, roll: 0, total: 0 }] });
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [], false],
            [PC, 'activeConditions', [], false],
        ]);
        expect(logs).toEqual([
            {
                type: 'ability_use', characterName: CASTER, abilityName: 'Sleep Breath',
                description: `${PC} repeats its Constitution save (DC ${DISK_DC}) at the end of its turn.`,
                promptId: 'breath-repeat-1',
            },
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-sleep-repeat', targetName: PC,
                saveDc: DISK_DC, saveType: 'CON', success: true, roll: 0, total: 0, saveBonus: 0, // ??0-swallow
                description: `${PC} succeeded on its repeat Constitution save (DC ${DISK_DC}, rolled 0 + 0 = 0) — Sleep Breath ends.`,
            },
            {
                type: 'condition', action: 'removed', characterName: PC, condition: 'Incapacitated',
                reason: 'Sleep Breath ends (repeat save succeeded)', // sourceName omitted — endSleepOnSaveSuccess quirk (the tie-test note)
            },
        ]);
        expect(expirations).toHaveLength(0); // a success never clocks

        // Phase 2 — fix#343 corollary: the SAME player under TWO dragons'
        // ladders gets TWO sequential prompts, each at its OWN dc/source, each
        // waiting indefinitely (turn-based, no-clock law). Ladder 1 FAILS and
        // escalates its own row; ladder 2 SUCCEEDS and strips only its own row
        // — the shared Incapacitated must stay held by the escalated sibling
        // (siblingSleepHoldsStage guard), not woken by the sibling's success.
        store.campaign.targetEffects = [breathTe({ target: PC }), breathTe({ target: PC, source: CASTER2, dc: ANC_DC })];
        store[PC] = { activeConditions: ['incapacitated'] };

        const r2 = await applySleepTurnEnd(campaignName, PC);

        expect(prompts.slice(1).map(p => [p.opts.saveDc, p.opts.sourceName])).toEqual([
            [DISK_DC, CASTER],
            [ANC_DC, CASTER2],
        ]);
        expect(r2).toEqual({
            handled: true,
            results: [
                { source: CASTER, success: false, roll: 0, total: 0 },
                { source: CASTER2, success: true, roll: 0, total: 0 },
            ],
        });
        const esc1 = breathTe({ target: PC, stage: 'unconscious', condition: 'unconscious' });
        expect(store.campaign.targetEffects).toEqual([esc1]); // ladder2 stripped; escalated ladder1 survives
        expect(store[PC].activeConditions).toEqual(['unconscious']); // guard held; ladder2's success must not wake the sibling's sleeper
        expect(expirations).toHaveLength(1); // ONLY the escalated ladder clocks
        expect(expirations[0].attackerName).toBe(CASTER);
    });

    it('strict lowercase stage gate vs case-INsensitive condition filter: a capital-"Incapacitated" GM te is handled:false FULLY inert (OPPOSITE of the paralyzing twin #1390, whose capital stage rides the escalate leg)', async () => {
        // Gate leg: capital stage never ladders (findIndex would have matched —
        // only the stage compare sheds it).
        store.campaign.targetEffects = [{ target: T1, effect: SLEEP_TE_EFFECT, source: CASTER, condition: 'Incapacitated', stage: 'Incapacitated' }];
        const gated = await applySleepTurnEnd(campaignName, T1);
        expect(gated).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(prompts).toHaveLength(0);
    });

    // F25 census 2026-12-21 FLIP (no-fallbacks law): the retired `?? 10` was a
    // FABRICATION — no book DC in this lane equals 10 (the Sleep spell's DC is
    // the caster's spell save DC; Adult/Ancient Brass Sleep Breath author
    // 18/21). A dc-less te is a data hole: REFUSE the ladder LOUDLY, zero
    // writes — the strongest form pins BOTH arms (refusal + the spell-face
    // defaults surviving on a dc-bearing te below).
    it('F25 flip: a sparse dc-less GM te is REFUSED LOUDLY — handled:false, ZERO writes/logs/expirations/prompts (no dice even rolled), te + conditions byte-untouched, loud console.error naming the missing dc', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const sparse = { target: T1, effect: SLEEP_TE_EFFECT, source: CASTER, stage: 'incapacitated' };
        store.campaign.targetEffects = [sparse];
        store[T1] = { activeConditions: ['Incapacitated'] };

        const result = await applySleepTurnEnd(campaignName, T1); // NO dice seeded — a refusal rolls nothing

        expect(result).toEqual({ handled: false }); // fully-refused pass adjudicated NOTHING
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(prompts).toHaveLength(0);
        expect(store.campaign.targetEffects).toEqual([sparse]); // te byte-untouched — no escalation
        expect(store[T1].activeConditions).toEqual(['Incapacitated']); // condition untouched
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[sleepService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO dc'))).toBe(true);
    });

    it('the SPELL-face defaults still ride a dc-BEARING sparse te (saveType WIS / logLabel "Sleep spell" / authored-minutes 1 ⇒ finite 10-round owner-law escalation clock) — adjudicated at the AUTHORED dc, combat-summary miss = +0, escalate spread preserves only authored keys (registry-consistent: the GM adder field set for sleep_staged is [\'source\',\'dc\'], targetEffectDefinitions.js:533)', async () => {
        const sparseWithDc = { target: T1, effect: SLEEP_TE_EFFECT, source: CASTER, stage: 'incapacitated', dc: 15 };
        store.campaign.targetEffects = [sparseWithDc];
        store[T1] = { activeConditions: ['incapacitated'] };

        dice(1); // 1 + 0 (cs miss ?? 0) < 15 authored → fail
        const result = await applySleepTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 1, total: 1 }] });
        const escalated = { ...sparseWithDc, stage: 'unconscious', condition: 'unconscious' };
        // Escalate spread preserves ONLY the authored keys — no fabricated
        // dc/saveType/label/unconsciousMinutes bytes.
        expect(store.campaign.targetEffects).toEqual([escalated]);
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [escalated], false],
            [T1, 'activeConditions', [], false],             // lower()-filter strips 'incapacitated'
            [T1, 'activeConditions', ['unconscious'], false],
        ]);
        expect(expirations).toEqual([{
            attackerName: CASTER,
            targetName: T1,
            effects: [
                { type: 'condition', condition: 'unconscious' },
                { type: 'remove_target_effect', effectKey: SLEEP_TE_EFFECT, source: CASTER, target: T1 },
            ],
            campaignName,
            rounds: 10, // sparse te = SPELL face (concentration, up to 1 minute) ⇒ 1 minute × 10 at 1 round = 6 seconds + marker
            until: 'combat',
        }]);
        expect(logs).toEqual([
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-sleep-repeat', targetName: T1,
                saveDc: 15, saveType: 'WIS', success: false, roll: 1, total: 1, saveBonus: 0, // authored dc + spell-face defaults
                description: `${T1} failed its repeat Wisdom save (DC 15, rolled 1 + 0 = 1) — falls Unconscious.`,
            },
            {
                type: 'condition', action: 'applied', characterName: T1, condition: 'Unconscious',
                reason: 'Sleep spell (failed repeat save)', sourceName: CASTER, // logLabel default leaks the spell face
                note: `${T1} falls Unconscious. The effect ends early if ${T1} takes damage or someone within 5 feet uses an action to shake it awake.`,
            },
        ]);
        expect(prompts).toHaveLength(0); // NPC auto-roll leg even with csCreature undefined
    });

    // fix#343 falsifiability arm (i): TWO dragons' breath ladders on the SAME
    // target — turn-end adjudicates each at its OWN dc; the dc18 ladder
    // SUCCEEDS on an EXACT DC tie (18 + 0 = 18 ≥ 18 — the >= boundary pin: a
    // > bug would stay staged) stripping only its own row while the guard
    // HOLDS Incapacitated for the sibling; the dc21 ladder FAILS and escalates
    // its OWN row with its OWN finite owner-law clock. Pre-fix: one
    // source-blind find meant a single adjudication on the FIRST row and the
    // sibling's ladder silently inherited/hijacked the outcome.
    it('fix#343 two-dragon same-target walk (ladder1 succeeds ON the exact DC-18 tie, stripping ONLY its row while the guard holds Incapacitated for the sibling; ladder2 fails and escalates its OWN row with its OWN clock)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        const ladder1 = breathTe(); // CASTER, DC 18 (disk Adult)
        const ladder2 = breathTe({ source: CASTER2, dc: ANC_DC }); // Ancient DC 21, SAME target
        store.campaign.targetEffects = [ladder1, ladder2];
        store[T1] = { activeConditions: ['incapacitated'] };

        const w0 = writes.length;
        dice(18, 10); // ladder1: 18+0=18 — exact tie, success on >=; ladder2: 10+0=10 <21 FAIL
        const r = await applySleepTurnEnd(campaignName, T1);
        expect(r).toEqual({
            handled: true,
            results: [
                { source: CASTER, success: true, roll: 18, total: 18 },
                { source: CASTER2, success: false, roll: 10, total: 10 },
            ],
        });
        const esc2 = breathTe({ source: CASTER2, dc: ANC_DC, stage: 'unconscious', condition: 'unconscious' });
        expect(store.campaign.targetEffects).toEqual([esc2]); // NO collateral — only ladder1 stripped
        expect(store[T1].activeConditions).toEqual(['unconscious']); // guard held Incapacitated through ladder1's end, then ladder2's escalate stripped it
        expect(expirations).toHaveLength(1); // ONLY the escalated ladder clocks
        expect(expirations[0]).toMatchObject({ attackerName: CASTER2, targetName: T1, rounds: DISK_MINUTES * 10, until: 'combat' });
        expect(tuples(w0)).toEqual([
            ['campaign', 'targetEffects', [ladder2], false], // ladder1 strip; guard holds the shared condition → NO condition write here
            ['campaign', 'targetEffects', [esc2], false],     // ladder2 escalates its own row
            ['Thug 1', 'activeConditions', [], false],         // guard released: strip Incapacitated
            ['Thug 1', 'activeConditions', ['unconscious'], false],
        ]);
        expect(logs.map(l => [l.type, l.characterName ?? null, l.saveDc ?? null, l.sourceName ?? 'OMIT'])).toEqual([
            ['save_result', CASTER, 18, 'OMIT'],
            ['condition', T1, null, 'OMIT'], // endSleepOnSaveSuccess quirk: no sourceName (mirrors the log-failure test's success-path note)
            ['save_result', CASTER2, 21, 'OMIT'],
            ['condition', T1, null, CASTER2], // escalate log carries ITS OWN source
        ]);
    });

    // fix#343 wake adjudication (cited :269 row): the effect+target-wide strip
    // STAYS — RAW "the effect ends early if the target takes damage" ends
    // EVERY sleep instance on the target simultaneously, and callers carry no
    // effect-source (applyDamage passes the sleeper only). Per-instance
    // consequence pinned: each retired te logs its OWN source + stage word.
    it('fix#343 wake stays TARGET-wide by RAW (any damage ends every sleep instance): multi-source strip in ONE te write, per-instance logs carry each te OWN source and stage word', async () => {
        const ladder1 = breathTe(); // CASTER, stage1
        const ladder2 = breathTe({ source: CASTER2, dc: ANC_DC, stage: 'unconscious', condition: 'unconscious' });
        const bystander = { target: T1, effect: 'weakening_breath', source: 'Adult Gold Dragon 1' };
        store.campaign.targetEffects = [ladder1, ladder2, bystander];
        store[T1] = { activeConditions: ['incapacitated', 'unconscious'] };

        expect(wakeSleepOnDamage(campaignName, T1, 5)).toBe(true);
        expect(store.campaign.targetEffects).toEqual([bystander]); // BOTH sleep ladders retired, bystander intact
        expect(store[T1].activeConditions).toEqual([]); // both conditions shed
        const wakeLogs = logs.filter(l => l.action === 'removed');
        expect(wakeLogs.map(l => [l.condition, l.sourceName])).toEqual([
            ['Incapacitated', CASTER],   // ladder1's stage word + ITS source
            ['Unconscious', CASTER2],    // ladder2's stage word + ITS source
        ]);
    });
});