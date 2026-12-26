// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// BASE lane (5 tests after the 2026-12-12 re-trim). Sibling split (headers verified):
//   THIS file — the faces no sibling pins:
//     1. PC revival happy path — ONE merged setRuntimeBatch (CLA-092 fold), zero
//        separate setRuntimeValue, spend-before-commit order, fetch census (players
//        NEVER POST the summary — runtime is the death truth), full success envelope.
//     2. Monster revival happy path — summary-canonical persistence: zero runtime
//        writes, exactly one summary POST, dead bystander byte-identical, spell-name
//        interpolation in the success payload.
//     3. Diamond-unavailable refusal — custom spell name interpolated into BOTH the
//        popup name and description; zero side-effects (target stays dead, no
//        writes/logs/POST past the gate).
//     4. Target-not-found gate — find() miss on a live roster + rejected fetch:
//        identical refusal bytes, never throws, zero side-effects.
//     5. Type gate — a creature entry with NO type field rides the MONSTER lane in
//        BOTH directions (dead revives summary-canonical, alive refuses pre-consume).
//   revivifyService.logging.test.js         — EXACT log-entry bytes for revivals.
//   revivifyService.edge-cases.test.js      — boundary deltas, dead-gate arms,
//        validate-before-consume guards, addEntry-rejection swallow, heal-blocked audit.
//   revivifyService.stale-corpse.test.js    — desynced-corpse locks (positive-HP
//        refusals; the classic 0-HP contract incl. the exact four-key write census).
//   revivifyService.condition-strip.test.js — unconscious strip at the revive crossing.
// 2026-12-12 trim (this pass):
//   - consumeMaterial-keying row REMOVED: its faces (exact diamond literal, single
//     call, consume-before-commit order, envelope, write budget) are all pinned by
//     row 1, and the strict consume fake THROWS on any key drift.
//   - alive-target refusal rows (monster + player) REMOVED: the gate arms are
//     unit-pinned by hpModifier.test.js's isCreatureDead truth table, and the
//     service-level refusal bytes + zero side-effects by edge-cases (monster
//     missing-currentHp) and stale-corpse/condition-strip (player, the same
//     runtime-vs-summary contradiction fixture). The alive-refusal console face
//     survives via row 5's second trigger.
//   - not-found arm 2 (envelope without a combatSummary key) REMOVED:
//     getCombatContext's null-context production is unit-pinned by damageUtils.test.js.
//   - payload key-order Object.keys assertion REMOVED: key order is not observable
//     behavior; the full-set toEqual already pins the exact key set (same call as
//     the logging lane's 2026-12-12 trim).
//   - happy-path rt.writes census + full-store mirror REMOVED: the writes array is
//     the strict fake's own expansion of the pinned batch call (toHaveBeenCalledWith
//     already pins owner/keys/values/campaign/arity), and the store mirror re-tests
//     the fake — the stale-corpse/edge lanes own those forms.
// NO-CLOCK: death-time stays UNMODELED state-only. The only Date.now() on this path
//   is the log timestamp (revivifyService.js:132); timers are frozen at STAMP_MS for
//   stamp determinism only, never for gating.
// ZERO-DICE: revivify heals via the static `1 - oldHp` expression
//   (revivifyService.js:118); popup rolls are [] — no dice stub needed.
// FIXTURE DISTINCTNESS: every name/number here is unique across the five revivify
//   lanes so no byte is accidentally re-pinned.

const CAMPAIGN = 'TestCampaign';
const STAMP_MS = Date.UTC(2026, 9, 21, 12, 0, 0);
const CHANGE_DATA_URL = `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`;
const SUMMARY_POST_URL = `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/combatSummary`;

// ── Hoisted fake state ─────────────────────────────────────────

const rt = vi.hoisted(() => ({
    owners: {},          // owner -> { key: value }; unseeded owner = stray-access trap
    targetEffects: [],  // campaign store: empty = heal never blocked, wound never open
    writes: [],         // exact [owner, key, value, campaign, skipSync] census
}));

const net = vi.hoisted(() => ({
    envelopes: [],       // queued change-data bodies, FIFO per getCombatContext
    summaryPosts: [],    // captured storage.set('combatSummary') payloads
    logs: [],            // structural log capture (bytes owned by the logging lane)
    diamondChecks: [],   // consumeMaterial call census [casterName, item]
    diamondAvailable: true,
    rejectNextChangeData: false, // explicit rejection arm (never-resolving floats banned)
}));

// ── Mocks (impls live in the factories; clearAllMocks keeps them, #1312-safe) ──

// Argument-keyed STATEFUL strict runtime fake: unknown owner/key/campaign/arity
// THROWS (standard: zero-side-effect censuses stay honest, no silent holes).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key, campaign) => {
        if (campaign !== undefined && campaign !== 'TestCampaign') {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (owner === 'campaign') {
            if (key !== 'targetEffects') {
                throw new Error(`runtime fake: unknown campaign key "${key}"`);
            }
            return rt.targetEffects;
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        return entry[key];
    }),
    setRuntimeValue: vi.fn((...args) => {
        const [owner, key, value, campaign, skipSync] = args;
        if (campaign !== 'TestCampaign') {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (args.length !== 4) {
            throw new Error(`runtime fake: unexpected write arity ${args.length}`);
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        rt.writes.push([owner, key, value, campaign, skipSync]);
        entry[key] = value;
        return Promise.resolve();
    }),
    // CLA-092 revive fold: one arity-3 batch call commits HP + death-reset
    // together. Emits the SAME ordered write tuples as the old four sequential
    // setRuntimeValue calls (batch key order = commit object key order), so the
    // zero-write censuses below stay honest on both lanes.
    setRuntimeBatch: vi.fn((owner, properties, campaign) => {
        if (campaign !== 'TestCampaign') {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (Object.values(properties).some((v) => v === undefined)) {
            throw new Error('runtime fake: batch payload carries undefined');
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        for (const [key, value] of Object.entries(properties)) {
            if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
            rt.writes.push([owner, key, value, campaign, undefined]); // skipSync slot: batch has no 4th arg
            entry[key] = value;
        }
        return Promise.resolve();
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn((campaign, entry) => {
        if (campaign !== 'TestCampaign') {
            throw new Error(`log fake: unexpected campaign "${campaign}"`);
        }
        net.logs.push([campaign, entry]); // sync capture before resolve (no flush race)
        return Promise.resolve();
    }),
}));

// consumeMaterial fake: exact diamond literal or THROWS (drift guard on the
// hardcoded key in revivifyService.js:97; byte-vs-disk comparison owned by the
// edge lane's disk canon).
vi.mock('../spells/materialComponents.js', () => ({
    consumeMaterial: vi.fn(async (stats, item, campaign) => {
        if (campaign !== 'TestCampaign') {
            throw new Error(`material fake: unexpected campaign "${campaign}"`);
        }
        if (item !== 'Diamond (300 gp)') {
            throw new Error(`material fake: unexpected item "${item}"`);
        }
        if (!stats || typeof stats.name !== 'string') {
            throw new Error('material fake: playerStats must be a real named caster');
        }
        net.diamondChecks.push([stats.name, item]);
        return net.diamondAvailable;
    }),
}));

// Route-aware fetch fake: change-data serves the FIFO queue, the storage
// combatSummary POST is captured, anything else REJECTS explicitly — no
// never-resolving floats anywhere on this path.
global.fetch = vi.fn((url, init) => {
    if (url === CHANGE_DATA_URL) {
        if (net.rejectNextChangeData) {
            net.rejectNextChangeData = false;
            return Promise.reject(new Error('offline'));
        }
        const envelope = net.envelopes.shift();
        if (!envelope) {
            return Promise.reject(new Error('fetch fake: no change-data envelope queued'));
        }
        return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: async () => envelope });
    }
    if (url === SUMMARY_POST_URL && init && init.method === 'POST') {
        net.summaryPosts.push(JSON.parse(init.body).value);
        return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: async () => ({}) });
    }
    return Promise.reject(new Error(`fetch fake: unexpected route ${init?.method ?? 'GET'} ${url}`));
});

// ── Imports ──────────────────────────────────────────────────────

import { triggerRevivify } from './revivifyService.js';
import { setRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js';
import { consumeMaterial } from '../spells/materialComponents.js';

// ── Helpers ──────────────────────────────────────────────────────

function makeSpell(name) {
    return { name };
}

function makeCaster(name = 'Brother Aldous') {
    return { name };
}

function queueSummary(round, creatures) {
    net.envelopes.push({ combatSummary: { round, creatures } });
}

function seedDeadPC(name, currentHitPoints, isDead, hitPoints) {
    rt.owners[name] = {
        currentHitPoints,
        isDead,
        hitPoints,
        deathSaves: [true, true, false],
        deathFailures: [true, false, true],
        // The CLA-092 revive branch reads the victim bucket's conditions at the
        // death→life crossing (stripUnconsciousOnRevive). Empty array = the
        // helper sheds nothing, the batch keeps its exact four-key bytes.
        activeConditions: [],
    };
}

const flush = async (n = 6) => {
    for (let i = 0; i < n; i += 1) await Promise.resolve();
};

// ── Tests ────────────────────────────────────────────────────────

describe('triggerRevivify', () => {
    let consoleError;

    beforeEach(() => {
        rt.owners = {};
        rt.targetEffects = [];
        rt.writes = [];
        net.envelopes = [];
        net.summaryPosts = [];
        net.logs = [];
        net.diamondChecks = [];
        net.diamondAvailable = true;
        net.rejectNextChangeData = false;
        vi.clearAllMocks(); // clears call records/order; factory impls persist
        vi.useFakeTimers();
        vi.setSystemTime(STAMP_MS); // freezes the only Date.now(): the log timestamp
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
        vi.useRealTimers();
    });

    it('revives the PC in ONE merged setRuntimeBatch (CLA-092 fold): exact merged payload, zero separate setRuntimeValue, spend-before-commit order, players never POST the summary, full success envelope', async () => {
        // The old four sequential POSTs (HP + 3 resets = 4 SSE echoes) collapse
        // into ONE full-store batch POST carrying the same four merged keys.
        // Death detected by the HP arm (isDead null) — edge seeds isDead 1 instead.
        const caster = makeCaster('Brother Aldous');
        seedDeadPC('Dorn', 0, null, 26);
        queueSummary(5, [{ name: 'Dorn', maxHp: 19, currentHp: 1, type: 'player' }]);

        const result = await triggerRevivify(makeSpell('Revivify'), {}, caster, CAMPAIGN, 'Dorn');
        await flush();

        // Exactly ONE batch call with the full merged payload; the old per-field
        // setRuntimeValue churn is gone. toHaveBeenCalledWith pins owner, the exact
        // four keys/values, campaign AND arity (a stray 4th arg fails the match).
        expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
        expect(setRuntimeBatch).toHaveBeenCalledWith('Dorn', {
            currentHitPoints: 1,
            deathSaves: [false, false, false],
            deathFailures: [false, false, false],
            isDead: 0,
        }, CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Canonical order: context fetch -> diamond -> merged runtime commit.
        expect(consumeMaterial).toHaveBeenCalledTimes(1);
        expect(consumeMaterial).toHaveBeenCalledWith(caster, 'Diamond (300 gp)', CAMPAIGN); // identity, not objectContaining
        expect(consumeMaterial.mock.invocationCallOrder[0])
            .toBeLessThan(setRuntimeBatch.mock.invocationCallOrder[0]);
        // Players never POST the summary (runtime-canonical): the only fetch is the GET.
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([CHANGE_DATA_URL]);
        // Full success envelope + exact key set (#1400 order, folded ≡ result rows).
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'heal',
                name: 'Revivify',
                targetName: 'Dorn',
                finalHeal: 1,
                total: 1,
                formula: '1 HP (revived)',
                rolls: [],
                rawTotal: 1,
            },
        });
        // Log: structural count only here (exact bytes owned by the logging lane).
        expect(net.logs).toHaveLength(1);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('revives a dead monster summary-canonical: zero runtime writes, exactly one summary POST, dead bystander byte-identical, full envelope with interpolated spell name', async () => {
        // The monster revive crossing CONSULTS the victim's condition bucket (one
        // read, zero writes when nothing is shed). Hrolg is seeded-empty; Vex stays
        // UNSEEDED — any stray owner access of the bystander still THROWS.
        rt.owners.Hrolg = { activeConditions: [] };
        queueSummary(2, [
            { name: 'Hrolg', maxHp: 13, currentHp: 0, type: 'monster' },
            { name: 'Vex', maxHp: 23, currentHp: 0, type: 'monster' },
        ]);

        const result = await triggerRevivify(makeSpell('Restore the Fallen'), {}, makeCaster('Brother Aldous'), CAMPAIGN, 'Hrolg');
        await flush(); // drain the queued storage.set('combatSummary') POST

        // Monster lane writes NOTHING to the runtime store (the seeded-empty
        // strip read sheds nothing); persistence is the summary POST.
        expect(rt.writes).toEqual([]);
        expect(net.summaryPosts).toHaveLength(1);
        expect(net.summaryPosts[0].creatures).toEqual([
            { name: 'Hrolg', maxHp: 13, currentHp: 1, type: 'monster' },
            { name: 'Vex', maxHp: 23, currentHp: 0, type: 'monster' }, // bystander untouched
        ]);
        expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([CHANGE_DATA_URL, SUMMARY_POST_URL]);
        expect(consumeMaterial).toHaveBeenCalledTimes(1);
        // Spell-name interpolation distinguishability (#1348): payload.name follows
        // the spell argument, not a hardcoded literal.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'heal',
                name: 'Restore the Fallen',
                targetName: 'Hrolg',
                finalHeal: 1,
                total: 1,
                formula: '1 HP (revived)',
                rolls: [],
                rawTotal: 1,
            },
        });
        expect(net.logs).toHaveLength(1); // structural only
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('refuses when the diamond is unavailable: nothing consumed past the gate, zero writes/logs/POST, refusal text interpolates the custom spell name (#1409d)', async () => {
        net.diamondAvailable = false;
        seedDeadPC('Mourne', 0, null, 24);
        queueSummary(1, [{ name: 'Mourne', maxHp: 24, currentHp: 1, type: 'player' }]);

        const result = await triggerRevivify(makeSpell('Ghostly Revival'), {}, makeCaster('Brother Aldous'), CAMPAIGN, 'Mourne');
        await flush();

        // Full refusal envelope: BOTH name and description interpolate the custom
        // spell (#1409d fixed: description was a hardcoded 'Revivify requires...'
        // literal). With a disk-stamped 'Revivify' the bytes equal the old literal.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Ghostly Revival',
                automationType: 'revivify',
                description: 'Ghostly Revival requires a diamond worth 300+ GP, which the spell consumes.',
            },
        });
        expect(net.diamondChecks).toEqual([['Brother Aldous', 'Diamond (300 gp)']]);
        expect(rt.writes).toEqual([]);
        expect(rt.owners.Mourne.currentHitPoints).toBe(0); // stays dead
        expect(net.logs).toEqual([]);
        expect(net.summaryPosts).toEqual([]);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('target-not-found refusals across two lookup-miss arms (find() miss on a live roster, rejected fetch): identical gate bytes, never throws, zero side effects', async () => {
        // Arm 1: live summary, empty roster -> the not-found gate fires on find() miss.
        queueSummary(1, []);
        const ref1 = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Wisp');
        expect(ref1).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Wisp is not present in combat. Revivify can only target a creature that has died within the last minute.',
            },
        });

        // Arm 2: rejected fetch -> caught inside getCombatContext -> refuses, never throws.
        net.rejectNextChangeData = true;
        const ref2 = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Corin');

        expect(ref2).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Corin is not present in combat. Revivify can only target a creature that has died within the last minute.',
            },
        });
        expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([CHANGE_DATA_URL, CHANGE_DATA_URL]); // one GET per arm, no POSTs
        expect(net.envelopes).toEqual([]); // queue fully drained
        expect(net.diamondChecks).toEqual([]);
        expect(rt.writes).toEqual([]);
        expect(net.logs).toEqual([]);
        expect(net.summaryPosts).toEqual([]);
        expect(consoleError.mock.calls).toEqual([
            ['[revivify] Target Wisp not found in combat summary'],
            ['[getCombatContext] Error fetching change-data:', 'offline'],
            ['[revivify] Target Corin not found in combat summary'],
        ]);
    });

    it('a creature entry with no type field rides the monster lane: dead revives summary-canonical, alive refuses', async () => {
        // Type-gate split (#1406 form): service :40 `type === 'player'` — absent type
        // falls to the monster arm in BOTH directions, folded into one row.
        // Seeded-empty condition bucket: the monster revive crossing READS it
        // (stripUnconsciousOnRevive) and sheds nothing — still zero writes.
        rt.owners.Mosslump = { activeConditions: [] };
        queueSummary(1, [{ name: 'Mosslump', maxHp: 17, currentHp: 0 }]);
        queueSummary(1, [{ name: 'Mosslump', maxHp: 17, currentHp: 9 }]);

        const revived = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Mosslump');
        expect(revived).toEqual({
            type: 'popup',
            payload: {
                type: 'heal',
                name: 'Revivify',
                targetName: 'Mosslump',
                finalHeal: 1,
                total: 1,
                formula: '1 HP (revived)',
                rolls: [],
                rawTotal: 1,
            },
        });
        expect(rt.writes).toEqual([]); // monster lane: zero runtime writes

        const refused = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Mosslump');
        expect(refused.payload).toEqual({
            type: 'automation_info',
            name: 'Revivify',
            automationType: 'revivify',
            description: 'Mosslump is not dead. Revivify can only target a creature that has died within the last minute.',
        });
        await flush();

        expect(net.diamondChecks).toHaveLength(1); // second trigger refused pre-consume
        expect(net.logs).toHaveLength(1); // structural only
        expect(net.summaryPosts).toHaveLength(1);
        expect(net.summaryPosts[0].creatures[0].currentHp).toBe(1);
        expect(consoleError.mock.calls).toEqual([['[revivify] Living target refused: Mosslump']]);
    });
});