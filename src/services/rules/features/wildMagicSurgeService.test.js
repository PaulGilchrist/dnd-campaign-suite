// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Wild Magic Surge trigger lane (post-cast seam). Condensed 2026-12-12:
// ONE row per DISTINCT branch — duplicate-variant rows (null vs undefined
// falsy shapes, per-class gate rows, synthetic fingerprints the disk census
// already rides) were removed; every kept behavior is pinned exactly once.
//
// OWNERSHIP / SIBLING SPLIT:
// - triggerWildMagicSurge is the ONLY live export; sole caller is
//   spellCastService/execution/index.js:779 (awaited post-cast seam).
//   d20RollComputation.feats-of-chaos.test.js:12 delegates "surge triggering
//   and re-arming" to this file. wildMagicSurgeHandler.test.js owns the
//   dice, d100→row table and modal bytes behind the mocked executeHandler;
//   execution-post-cast.test.js owns the caller seam with this service mocked.
// - NO dice/randomness here: fixed combat-context round stub, fixed
//   executeHandler stub queue (exhaustion THROWS), and an argument-keyed
//   runtime store fake that THROWS on unknown owner/key/campaign/arity.
//   No Date.now, no timers (no-clock policy).
// - #1433(a): finder accepts BOTH disk surge forms — 2024 type
//   'wild_magic_surge'; 2014 'auto_effect' + trigger 'roll_1_on_wild_magic_d20'
//   + effect 'wild_magic_surge_table' (Sorcerer class blocks;
//   automation/index.js resolveHandler routes that pair to handleWildMagicSurge).
// - #1433(b): RAW class gate — surge only when cast BY a Sorcerer; the
//   spell's class list is NOT the gate.
// - #1433(c): null/undefined spell loud-refuses '[wildMagicSurgeService]
//   Missing spell:' with ZERO dispatch for sorcerers; the class gate runs
//   FIRST, so non-sorcerers stay silent (the seam runs on every caster).
// - FT-082: markOncePerTurn stamps {round, playerStats.name}; the combat
//   mirror is deliberately stale in the stub and must never reach a write.
// - Producer arity quirk pinned by census: checkOncePerTurn reads
//   'surgeUsedRound' with a 2-arg getRuntimeValue (campaign omitted);
//   skipSync=true appears only at the service's own 5-arg writes; the latch
//   write (markOncePerTurn) is 4-arg.
// - Disk census (bottom describe): real bytes of both rulesets'
//   classes.json → REAL collector producer (core-handlers.js) → this public
//   seam. A finder that stops seeing a disk row flips the lane: zero
//   dispatch / no envelope / no double-roll stamp. Paths are cwd-relative:
//   vitest's jsdom rewrites import.meta.url to a non-file scheme.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { coreHandlers } from '../../combat/automation/automationInfoBuilder/core-handlers.js';
import { triggerWildMagicSurge } from './wildMagicSurgeService.js';

const H = vi.hoisted(() => {
    const CAMPAIGN = 'TestCampaign';
    const MAP = 'testMap';
    // exact (owner,key) -> allowed arity of producer reads / writes.
    // Non-Sorcerer owners are absent from the allowance maps (#1433(b)):
    // any read/write past the caster-class gate throws unexpected-read/write.
    const READERS = {
        'Sorcerer.tamedSurgeUses': 3,
        'Sorcerer.featsOfChaosActive': 3,
        'Sorcerer.surgeUsedRound': 2, // checkOncePerTurn: 2-arg read, no campaign
    };
    const WRITERS = {
        'Sorcerer.wildMagicDoubleRoll': 5, // skipSync=true
        'Sorcerer.featsOfChaosActive': 5, // skipSync=true
        'Sorcerer.featsOfChaosUses': 5, // skipSync=true
        'Sorcerer.surgeUsedRound': 4, // markOncePerTurn: no skipSync
    };
    const state = {
        store: new Map(),
        reads: [],
        writes: [],
        actions: [],
        statsPass: [],
        results: [],
        round: 1,
        mirror: 'StaleGoblin', // FT-082: mirror must never be stamped into writes
    };
    return {
        CAMPAIGN,
        MAP,
        READERS,
        WRITERS,
        state,
        reset() {
            state.store.clear();
            state.reads.length = 0;
            state.writes.length = 0;
            state.actions.length = 0;
            state.statsPass.length = 0;
            state.results.length = 0;
            state.round = 1;
            state.mirror = 'StaleGoblin';
        },
        seed(fullKey, value) {
            if (!(fullKey in READERS) && !(fullKey in WRITERS)) {
                throw new Error(`test store: unknown seed key ${fullKey}`);
            }
            state.store.set(fullKey, value);
        },
    };
});

vi.mock('../../automation/index.js', () => ({
    // producer arity (service): executeHandler(action, playerStats, campaignName, mapName)
    executeHandler: (action, playerStats, campaignName, mapName) => {
        if (campaignName !== H.CAMPAIGN || mapName !== H.MAP) {
            throw new Error(`surge stub: unexpected route args ${campaignName}/${mapName}`);
        }
        H.state.actions.push(action);
        H.state.statsPass.push(playerStats);
        if (H.state.results.length === 0) {
            throw new Error('surge stub: executeHandler queue exhausted — seed a fixed result');
        }
        const r = H.state.results.shift();
        return r && r.__reject ? Promise.reject(r.__reject) : Promise.resolve(r);
    },
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (owner, key, ...rest) => {
        const arity = rest.length + 2;
        const full = `${owner}.${key}`;
        if (!(full in H.READERS)) throw new Error(`test store: unexpected read ${full}`);
        if (arity === 2) {
            if (key !== 'surgeUsedRound') throw new Error(`test store: unexpected 2-arg read ${full}`);
        } else if (arity !== 3 || rest[0] !== H.CAMPAIGN) {
            throw new Error(`test store: unexpected arity ${arity}/campaign for ${full}`);
        }
        H.state.reads.push(`${key}/arity${arity}`);
        return H.state.store.has(full) ? H.state.store.get(full) : null;
    },
    setRuntimeValue: (owner, key, value, ...rest) => {
        const arity = rest.length + 3;
        const full = `${owner}.${key}`;
        if (!(full in H.WRITERS) || H.WRITERS[full] !== arity) {
            throw new Error(`test store: unexpected write ${full} arity ${arity}`);
        }
        if (rest[0] !== H.CAMPAIGN) {
            throw new Error(`test store: unexpected campaign ${rest[0]} for ${full}`);
        }
        if (arity === 5 && rest[1] !== true) {
            throw new Error(`test store: ${full} must carry skipSync=true`);
        }
        H.state.writes.push({ owner, key, value, arity, skipSync: arity === 5 ? rest[1] : undefined });
        H.state.store.set(full, value);
        return Promise.resolve();
    },
}));

// correct path (a previous suite mocked nonexistent src/rules/combat/damageUtils.js)
vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: (campaignName) => {
        if (campaignName !== H.CAMPAIGN) {
            throw new Error(`combat-context stub: unexpected campaign ${campaignName}`);
        }
        return Promise.resolve({ round: H.state.round, activeCreatureName: H.state.mirror });
    },
}));

const SURGE_TABLE = [
    { min: 1, max: 50, effect: 'Effect A' },
    { min: 51, max: 100, effect: 'Effect B' },
];
const WISH_ONLY_TABLE = [{ min: 1, max: 100, effect: 'Wish (final row — CLA-354 excluded from chooser)' }];

// passive bytes verbatim from automationInfoBuilder/core-handlers.js producers
const SURGE_2024 = { type: 'wild_magic_surge', name: 'Wild Magic Surge', trigger: 'after_sorcerer_spell_slot', oncePerTurn: true, hasAutomation: true };
const SURGE_SECOND = { type: 'wild_magic_surge', name: 'Second Surge', trigger: 'after_sorcerer_spell_slot', oncePerTurn: true, hasAutomation: true };
const CONTROLLED_CHAOS = { type: 'auto_effect', effect: 'wild_magic_double_roll', name: 'Controlled Chaos', trigger: 'wild_magic_surge_roll' };
const FEATS = { type: 'feats_of_chaos', name: 'Feats of Chaos', target: 'd20', condition: 'feats_of_chaos_active', effect: 'advantage', abilities: [], hasAutomation: true };
const FEATS_WRONG_COND = { type: 'feats_of_chaos', name: 'Feats of Chaos', target: 'd20', condition: 'other', effect: 'advantage', abilities: [], hasAutomation: true };
const AUTO_NOISE = { type: 'auto_effect', effect: 'unrelated_auto_effect', name: 'Noise' };
const TAMED = { type: 'wild_magic_tamed', name: 'Tamed Surge', trigger: 'after_sorcerer_spell_slot', recharge: 'long_rest', uses: 1, hasAutomation: true };

const SPELL = { name: 'Burning Hands', level: 1 };
const SLOT = { slotLevel: 1 };

function mkStats(passives, over = {}) {
    return { name: 'Sorcerer', class: { name: 'Sorcerer' }, automation: { passives }, wildMagicSurgeTable: SURGE_TABLE, ...over };
}

const rollAutomation = (oncePerTurn, extra = {}) => ({ type: 'wild_magic_surge', trigger: 'after_sorcerer_spell_slot', oncePerTurn, ...extra });
const rollWrite = (owner = 'Sorcerer', round = 1) => ({ owner, key: 'surgeUsedRound', value: { round, activeCreature: owner }, arity: 4, skipSync: undefined });
const featWrite = (key, value) => ({ owner: 'Sorcerer', key, value, arity: 5, skipSync: true });
const ROLL_READS = ['featsOfChaosActive/arity3', 'surgeUsedRound/arity2'];
const TAMED_READ = 'tamedSurgeUses/arity3';
const MISS_GUARD = '[wildMagicSurgeService] Missing array:';
const SPELL_GUARD = '[wildMagicSurgeService] Missing spell:';

const ROWS = [
    // ---- gate lane: silent null, zero dispatch/read/write ----------
    { lane: 'gate', label: 'playerStats null → silent null, zero IO', stats: null },
    { lane: 'gate', label: 'cantrip (slotLevel 0, level 0) → silent before any feature read', stats: mkStats([SURGE_2024, TAMED]), spell: { name: 'Fire Bolt', level: 0 }, metaCtx: { slotLevel: 0 } },
    { lane: 'gate', label: '#1433(b): Wizard casting a Sorcerer-listed spell → silent (caster-class gate; spell.classes is NOT the gate)', stats: mkStats([SURGE_2024], { name: 'Zosime', class: { name: 'Wizard' } }), spell: { ...SPELL, classes: ['Sorcerer'] } },
    { lane: 'gate', label: '#1433(c): Wizard + null spell → class-gate silent BEFORE spell deref (no console noise)', stats: mkStats([SURGE_2024], { class: { name: 'Wizard' } }), spell: null },
    { lane: 'gate', label: '#1433(c): Sorcerer + null spell + slotLevel:1 → loud refuse, ZERO dispatch (was phantom surge)', stats: mkStats([SURGE_2024]), spell: null, errByte: SPELL_GUARD, errArg: null },
    { lane: 'gate', label: 'executeHandler resolves null → null normalized, latch NOT stamped (result && markOnce)', stats: mkStats([SURGE_2024]), result: null, reads: ROLL_READS, writes: [], dispatches: 1 },
    { lane: 'gate', label: 'surgeUsedRound stamped at current round → null, no dispatch, no re-stamp', stats: mkStats([SURGE_2024]), seed: [['Sorcerer.surgeUsedRound', { round: 1, activeCreature: 'Sorcerer' }]], reads: ROLL_READS },
    // ---- guards: loud throws, exact console bytes, nothing stamped ----------
    { lane: 'reject', label: 'automation missing → first finder guard throws before any read', stats: { name: 'Sorcerer', class: { name: 'Sorcerer' }, wildMagicSurgeTable: SURGE_TABLE }, msg: 'Expected array, got undefined', errByte: MISS_GUARD, errArg: undefined },
    { lane: 'reject', label: 'wildMagicSurgeTable null → guard throws after latch read, never stamped', stats: mkStats([SURGE_2024], { wildMagicSurgeTable: null }), reads: ROLL_READS, writes: [], msg: 'Expected array, got null', errByte: MISS_GUARD, errArg: null },
    { lane: 'reject', label: 'executeHandler rejects → rethrow + exact log byte, latch NOT stamped', stats: mkStats([SURGE_2024]), reject: new Error('Handler failed'), reads: ROLL_READS, writes: [], actions: 1, msg: 'Handler failed', errByte: '[wildMagicSurge] Failed to execute surge for Wild Magic Surge:', errArgOwn: true },
    // ---- dispatch lanes: exact action envelope + full read/write censuses ----------
    { lane: 'dispatch', label: 'metaCtx without slotLevel falls back to spell.level (usesSpellSlot OR gate)', stats: mkStats([SURGE_2024]), metaCtx: {}, spell: { ...SPELL, level: 3 }, action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: SURGE_TABLE }, reads: ROLL_READS, writes: [rollWrite()] },
    { lane: 'dispatch', label: 'near-miss passives skipped; first wild_magic_surge wins ([0]); no double-roll write without the exact effect key', stats: mkStats([AUTO_NOISE, FEATS_WRONG_COND, SURGE_2024, SURGE_SECOND]), action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: SURGE_TABLE }, reads: ROLL_READS, writes: [rollWrite()] },
    { lane: 'dispatch', label: 'feats latch strict ===true: string "true" stays unarmed → normal roll lane', stats: mkStats([SURGE_2024, FEATS]), seed: [['Sorcerer.featsOfChaosActive', 'true']], action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: SURGE_TABLE }, reads: ROLL_READS, writes: [rollWrite()] },
    { lane: 'dispatch', label: 'round wrap re-arm: stale mirror never stamped, holder name stamped (FT-082)', stats: mkStats([SURGE_2024]), seed: [['Sorcerer.surgeUsedRound', { round: 1, activeCreature: 'Sorcerer' }]], round: 2, action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: SURGE_TABLE }, reads: ROLL_READS, writes: [rollWrite('Sorcerer', 2)] },
    { lane: 'dispatch', label: 'CLA-134: feats armed at runtime → autoSurge, latch consumed, short-circuit before latch read', stats: mkStats([SURGE_2024, FEATS]), seed: [['Sorcerer.featsOfChaosActive', true]], action: { name: 'Wild Magic Surge', automation: rollAutomation(true, { autoSurge: true }), wildMagicSurgeTable: SURGE_TABLE }, reads: ['featsOfChaosActive/arity3'], writes: [featWrite('featsOfChaosActive', false), featWrite('featsOfChaosUses', 1)] },
    { lane: 'dispatch', label: 'CLA-134: runtime latch consumed → cast-time metaCtx stamp re-arms autoSurge', stats: mkStats([SURGE_2024, FEATS]), metaCtx: { slotLevel: 1, featsOfChaosArmedAtCast: true }, action: { name: 'Wild Magic Surge', automation: rollAutomation(true, { autoSurge: true }), wildMagicSurgeTable: SURGE_TABLE }, reads: ['featsOfChaosActive/arity3'], writes: [featWrite('featsOfChaosActive', false), featWrite('featsOfChaosUses', 1)] },
    { lane: 'dispatch', label: 'CLA-354: tamed available (uses unset→1) → chooser INSTEAD of roll; precedence beats Controlled Chaos (no doubleRoll write)', stats: mkStats([SURGE_2024, CONTROLLED_CHAOS, TAMED]), result: { type: 'modal', modalName: 'wildMagicSurge', payload: { mode: 'tamedSurge' } }, action: { name: 'Tamed Surge', automation: { ...TAMED } }, reads: [TAMED_READ], writes: [] },
    { lane: 'dispatch', label: 'CLA-354: tamedSurgeUses:0 → falls through to roll lane', stats: mkStats([SURGE_2024, TAMED]), seed: [['Sorcerer.tamedSurgeUses', 0]], action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: SURGE_TABLE }, reads: [TAMED_READ, ...ROLL_READS], writes: [rollWrite()] },
    { lane: 'dispatch', label: 'CLA-354: wish-only table (slice(0,-1) empty) → no chooser, roll lane keeps full table', stats: mkStats([SURGE_2024, TAMED], { wildMagicSurgeTable: WISH_ONLY_TABLE }), action: { name: 'Wild Magic Surge', automation: rollAutomation(true), wildMagicSurgeTable: WISH_ONLY_TABLE }, reads: [TAMED_READ, ...ROLL_READS], writes: [rollWrite()] },
];

const LANES = {
    gate: ROWS.filter(r => r.lane === 'gate'),
    reject: ROWS.filter(r => r.lane === 'reject'),
    dispatch: ROWS.filter(r => r.lane === 'dispatch'),
};

let errSpy;

function setup(row) {
    row.__stats = 'stats' in row ? row.stats : mkStats([SURGE_2024]);
    (row.seed || []).forEach(([k, v]) => H.seed(k, v));
    if (row.round !== undefined) H.state.round = row.round;
    if (row.reject) {
        row.__first = row.reject;
        H.state.results.push({ __reject: row.reject });
    } else {
        row.__first = 'result' in row ? row.result : { type: 'popup', payload: {} };
        H.state.results.push(row.__first);
    }
}

function call(row) {
    return triggerWildMagicSurge(
        'spell' in row ? row.spell : SPELL,
        'metaCtx' in row ? row.metaCtx : SLOT,
        row.__stats,
        H.CAMPAIGN,
        H.MAP,
    );
}

function assertConsole(row) {
    if (row.errByte === undefined) {
        expect(errSpy).not.toHaveBeenCalled();
        return;
    }
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toBe(row.errByte);
    if (row.errArgOwn) {
        expect(errSpy.mock.calls[0][1]).toBe(row.reject);
    } else if ('errArg' in row) {
        expect(errSpy.mock.calls[0][1]).toBe(row.errArg);
    }
}

describe('wildMagicSurgeService.triggerWildMagicSurge', () => {
    beforeEach(() => {
        H.reset();
        errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('gate lanes (silent null / normalized passthrough)', () => {
        it.each(LANES.gate)('$label', async (row) => {
            setup(row);
            const result = await call(row);
            expect(result).toBeNull();
            expect(H.state.actions).toHaveLength(row.dispatches || 0);
            expect(H.state.reads).toEqual(row.reads || []);
            expect(H.state.writes).toEqual(row.writes || []);
            assertConsole(row);
        });
    });

    describe('crash sites + guard throws (exact bytes, nothing stamped)', () => {
        it.each(LANES.reject)('$label', async (row) => {
            setup(row);
            await expect(call(row)).rejects.toThrow(row.msg);
            expect(H.state.actions).toHaveLength(row.actions || 0);
            expect(H.state.reads).toEqual(row.reads || []);
            expect(H.state.writes).toEqual(row.writes || []);
            assertConsole(row);
        });
    });

    describe('dispatch lanes (exact action envelope + result identity + full read/write censuses)', () => {
        it.each(LANES.dispatch)('$label', async (row) => {
            setup(row);
            const result = await call(row);
            expect(H.state.actions).toHaveLength(1);
            expect(H.state.actions[0]).toEqual(row.action);
            expect(H.state.statsPass[0]).toBe(row.__stats); // playerStats passed through by identity
            expect(result).toBe(row.__first);
            expect(H.state.reads).toEqual(row.reads);
            expect(H.state.writes).toEqual(row.writes);
            assertConsole(row);
        });
    });
});

// #1433(a): DISK TRIGGER-VOCABULARY CENSUS — reads the REAL bytes of both
// ruleset classes.json files, pushes every Sorcerer wild-magic feature
// through the REAL collector producer (automationInfoBuilder/core-handlers.js)
// and RIDES THE PUBLIC SEAM triggerWildMagicSurge (the finders are
// module-local, so disk rows are pinned by what the seam DISPATCHES and
// WRITES). A row the finders stop seeing flips this lane: ZERO dispatch /
// no envelope name / no double-roll stamp.
describe('wildMagicSurgeService #1433 disk trigger census (real disk bytes → public seam)', () => {
    const DISK = {
        legacy: {
            file: 'public/data/classes.json',
            surgeTuple: { type: 'auto_effect', trigger: 'roll_1_on_wild_magic_d20', effect: 'wild_magic_surge_table' },
            rawQuote: 'immediately after you cast a sorcerer spell of 1st level or higher',
        },
        current: {
            file: 'public/data/2024/classes.json',
            surgeTuple: { type: 'wild_magic_surge', trigger: 'after_sorcerer_spell_slot' },
            rawQuote: 'immediately after you cast a Sorcerer spell with a spell slot',
        },
    };

    function sorcererWildMagicPassives(file) {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const sorcerer = (Array.isArray(data) ? data : data.classes || Object.values(data))
            .find(c => c && (c.index === 'sorcerer' || c.name === 'Sorcerer'));
        if (!sorcerer) throw new Error('no Sorcerer row on disk — census fixture drifted');
        const features = [];
        const walk = o => {
            if (Array.isArray(o)) return o.forEach(walk);
            if (o && typeof o === 'object') {
                if (o.name && o.automation && /wild_magic/.test(JSON.stringify(o.automation))) features.push(o);
                Object.values(o).forEach(walk);
            }
        };
        walk(sorcerer);
        // Collector producer fidelity: core-handlers dispatches on automation.type.
        return {
            passives: features.map(f => coreHandlers[f.automation.type](f)),
            features,
        };
    }

    // One public-seam run: fresh store, one queued executeHandler result.
    async function runSeam(stats, seeds = []) {
        H.reset();
        seeds.forEach(([k, v]) => H.seed(k, v));
        const expected = { type: 'popup', payload: {} };
        H.state.results.push(expected);
        const result = await triggerWildMagicSurge(SPELL, SLOT, stats, H.CAMPAIGN, H.MAP);
        expect(result).toBe(expected); // result identity passthrough
        return expected;
    }

    let diskErrSpy;
    beforeEach(() => { diskErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => { vi.restoreAllMocks(); });

    for (const [ruleset, spec] of Object.entries(DISK)) {
        it(`${ruleset}: disk surge row rides the roll-lane seam — exact envelope + full read/write census; RAW 'you cast' quote present`, async () => {
            const { passives, features } = sorcererWildMagicPassives(spec.file);
            expect(passives.length).toBeGreaterThan(0);
            // Collector-fidelity byte census (disk bytes, not memory): names
            // and the surge type/trigger/effect triple ride every passive.
            const surgeRow = passives.find(p => p.name === 'Wild Magic Surge');
            const chaosRow = passives.find(p => p.effect === 'wild_magic_double_roll');
            expect(surgeRow).toBeDefined();
            expect(chaosRow).toBeDefined();
            expect({ type: surgeRow.type, trigger: surgeRow.trigger, effect: surgeRow.effect })
                .toEqual(spec.surgeTuple);
            // RAW law byte-check: the surge feature text is second-person,
            // living INSIDE the Sorcerer class block — 'you' is the Sorcerer.
            const surgeFeature = features.find(f => /wild_magic_surge|roll_1_on_wild_magic/.test(JSON.stringify(f.automation)) && !/double_roll/.test(JSON.stringify(f.automation)));
            expect(surgeFeature.description).toContain(spec.rawQuote);

            // Roll-lane run on the FULL disk passive set. legacy: no tamed
            // row → the tamed clause short-circuits BEFORE any store read
            // (the reads census below is the byte-order proof).
            // current: tamedSurgeUses=0 seed defuses the chooser so BOTH
            // rulesets ride the same surge+chaos finder seam. oncePerTurn is
            // derived from the disk passive byte, never hardcoded.
            await runSeam(mkStats(passives), ruleset === 'current' ? [['Sorcerer.tamedSurgeUses', 0]] : []);
            expect(H.state.actions).toHaveLength(1);
            expect(H.state.actions[0]).toEqual({
                name: 'Wild Magic Surge',
                automation: rollAutomation(surgeRow.oncePerTurn || false),
                wildMagicSurgeTable: SURGE_TABLE,
            });
            // Controlled Chaos rides its own finder → wildMagicDoubleRoll
            // (skipSync=true) stamped BEFORE the latch write; the chaos row is
            // NEVER the dispatched feature (envelope name pin above).
            expect(H.state.reads).toEqual([...(ruleset === 'current' ? [TAMED_READ] : []), ...ROLL_READS]);
            expect(H.state.writes).toEqual([featWrite('wildMagicDoubleRoll', true), rollWrite()]);
            expect(diskErrSpy).not.toHaveBeenCalled();
        });
    }

    it('near-miss keep-out — Controlled Chaos alone (both rulesets\' disk rows) NEVER fires the surge lane (zero dispatch, zero IO)', async () => {
        // The chaos rows are the same shape on both disks (auto_effect +
        // wild_magic_double_roll); were the surge finder ever widened to
        // swallow them, this seam would dispatch.
        const chaosRows = Object.values(DISK).map(spec => {
            const { passives } = sorcererWildMagicPassives(spec.file);
            const row = passives.find(p => p.effect === 'wild_magic_double_roll');
            expect(row).toBeDefined();
            return row;
        });
        H.reset();
        const result = await triggerWildMagicSurge(SPELL, SLOT, mkStats(chaosRows), H.CAMPAIGN, H.MAP);
        expect(result).toBeNull();
        expect(H.state.actions).toHaveLength(0);
        expect(H.state.reads).toEqual([]);
        expect(H.state.writes).toEqual([]);
        expect(diskErrSpy).not.toHaveBeenCalled();
    });

    it('current: disk Tamed Surge row rides the chooser lane with its full disk bytes spread into the envelope', async () => {
        const { passives } = sorcererWildMagicPassives(DISK.current.file);
        const tamedRow = passives.find(p => p.type === 'wild_magic_tamed');
        expect(tamedRow).toBeDefined(); // 2024-only row: disk bytes verbatim
        // Default store: tamedSurgeUses unset → null normalized 1 (CLA-354).
        await runSeam(mkStats(passives));
        expect(H.state.actions).toHaveLength(1);
        expect(H.state.actions[0].name).toBe('Tamed Surge');
        expect(H.state.actions[0].automation).toMatchObject({
            type: 'wild_magic_tamed',
            trigger: 'after_sorcerer_spell_slot',
            recharge: 'long_rest',
            uses: 1,
        });
        expect(H.state.reads).toEqual([TAMED_READ]);
        expect(H.state.writes).toEqual([]); // chooser short-circuits before chaos/latch
        expect(diskErrSpy).not.toHaveBeenCalled();
    });
});