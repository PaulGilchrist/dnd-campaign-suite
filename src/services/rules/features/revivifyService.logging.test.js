// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// LOGGING lane (2 tests): successful-revival LOG BYTES only — the two faces no
// sibling pins:
//   1. PC row: maxHp provenance distinguishability — the runtime `hitPoints`
//      seed (47) != the summary placeholder (30). Every sibling byte-pin
//      (stale-corpse, condition-strip, edge's -8 row) seeds both sources EQUAL,
//      so a summary-fed PC maxHp regression is caught ONLY here. Also: note
//      from a custom spell name kills a hardcoded 'Revivify' (#1348/#1296),
//      caster != target kills a sourceName swap, and frozen spell/caster inputs
//      pin purity (#1395 — a mutation attempt would THROW).
//   2. Monster row: summary-canonical bytes — maxHp straight off the summary
//      creature (9). The strict runtime fake THROWS on any runtime read of the
//      monster; the exact-bytes census rejects a `?? 0`-style drift (0, not 9).
// W11(a) ruling (2026-12-18): both success rows pin the resurrection:true
//   discriminator — this lane owns the success-row stamp pin (the
//   condition-strip audit test defers its exact bytes here explicitly).
// Sibling map (verified 2026-12-25): base pins the revival happy paths, the
//   refusal-zero-log census and the summary-POST bytes, but its LOG assertions
//   are STRUCTURAL ONLY (toHaveLength(1)); edge pins the delta-9/delta-0 rows,
//   the addEntry-rejection swallow and the validate-before-consume guards;
//   stale-corpse + condition-strip pin the classic 0-HP row bytes with both
//   maxHp sources seeded equal (30/30).
// 2026-12-12 trim (do not re-add): key-order Object.keys assertion (log-JSON
//   key order is not observable; the full-set toEqual pins the key set),
//   mixed-refusal census (base owns refusal zero-logs + bystander silence),
//   summaryPosts capture (base pins the monster POST bytes exactly).
// NO-CLOCK: Revivify's RAW "last minute" text is UNMODELED state-only; this fake
//   seeds no time-like key, so a wall-clock read would THROW. The only Date.now()
//   on this path is the log timestamp (revivifyService.js:132), frozen at
//   STAMP_MS and asserted as an exact byte — never expect.any on time fields.
// ZERO-DICE: revivify heals via the static `1 - oldHp` expression
//   (revivifyService.js:118); popup rolls are [] — no dice stub needed.
// The addEntry mock captures the exact entry revivifyService hands the log
// funnel; the real logService's audit-message stamping (owner ruling 2026-11-20)
// is out of this lane's scope.

const CAMPAIGN = 'TestCampaign';
const STAMP_MS = Date.UTC(2026, 9, 21, 12, 0, 0);

// ── Hoisted fake state ─────────────────────────────────────────

const fake = vi.hoisted(() => ({
    owners: {},          // targeted PC owner -> { key: value }; unseeded owner = stray-read trap
    targetEffects: [],  // campaign store: empty = heal never blocked, infernal wound never open
    logs: [],          // EVERY addEntry call [campaign, entry] from any lane — full census
    envelopes: [],     // queued change-data bodies, FIFO per getCombatContext

    reset() {
        this.owners = {};
        this.targetEffects = [];
        this.logs = [];
        this.envelopes = [];
    },

    rtGet(owner, key, campaign) {
        if (campaign !== undefined && campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (owner === 'campaign') {
            if (key !== 'targetEffects') {
                throw new Error(`runtime fake: unknown campaign key "${key}"`);
            }
            return this.targetEffects;
        }
        const entry = this.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        return entry[key];
    },

    rtSet(owner, key, value, campaign) {
        // Arity + campaign strictness; write budgets are pinned in the base/edge
        // lanes, but arity drift must not pass silently.
        if (campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (arguments.length !== 4) {
            throw new Error(`runtime fake: unexpected write arity ${arguments.length}`);
        }
        const entry = this.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        entry[key] = value;
        return Promise.resolve();
    },

    // CLA-092 revive fold: the merged HP + death-reset commit arrives as ONE
    // batch; same owner/key strictness as rtSet.
    rtBatch(owner, properties, campaign) {
        if (campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        const entry = this.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        for (const [key, value] of Object.entries(properties)) {
            if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
            entry[key] = value;
        }
        return Promise.resolve();
    },

    addEntry(campaign, entry) {
        if (campaign !== CAMPAIGN) {
            throw new Error(`log fake: unexpected campaign "${campaign}"`);
        }
        // Sync capture BEFORE the resolved promise: census is visible the moment the
        // trigger returns, no flush races on log visibility.
        this.logs.push([campaign, entry]);
        return Promise.resolve();
    },

    consume(stats, item, campaign) {
        if (campaign !== CAMPAIGN) {
            throw new Error(`material fake: unexpected campaign "${campaign}"`);
        }
        if (item !== 'Diamond (300 gp)') {
            throw new Error(`material fake: unexpected item "${item}"`);
        }
        if (!stats || typeof stats.name !== 'string') {
            throw new Error('material fake: playerStats must be a real named caster');
        }
        return Promise.resolve(true);
    },

    fetch(url) {
        if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`) {
            const envelope = this.envelopes.shift();
            if (!envelope) throw new Error('fetch fake: no change-data envelope queued');
            return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: async () => envelope });
        }
        if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/combatSummary`) {
            // Monster-lane summary persistence — the POST BYTES are the base
            // lane's face; this fake only needs to answer the call.
            return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: async () => ({}) });
        }
        throw new Error(`fetch fake: unexpected URL ${url}`);
    },
}));

// ── Mocks (thin delegates; impls re-seeded every beforeEach below) ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key, campaign) => fake.rtGet(owner, key, campaign)),
    setRuntimeValue: vi.fn((owner, key, value, campaign) => fake.rtSet(owner, key, value, campaign)),
    setRuntimeBatch: vi.fn((owner, properties, campaign) => fake.rtBatch(owner, properties, campaign)),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn((campaign, entry) => fake.addEntry(campaign, entry)),
}));

vi.mock('../spells/materialComponents.js', () => ({
    consumeMaterial: vi.fn((stats, item, campaign) => fake.consume(stats, item, campaign)),
}));

// ── Imports ──────────────────────────────────────────────────────

import { triggerRevivify } from './revivifyService.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { consumeMaterial } from '../spells/materialComponents.js';

// ── Helpers ──────────────────────────────────────────────────────

global.fetch = vi.fn((url) => fake.fetch(url));

function queueSummary(creatures, round = 1) {
    fake.envelopes.push({ combatSummary: { round, creatures } });
}

function seedPlayer(name, currentHitPoints, isDead, hitPoints) {
    fake.owners[name] = {
        currentHitPoints,
        isDead,
        hitPoints,
        deathSaves: [true, false, false],
        deathFailures: [false, true, false],
        // 2026-11-15 improve (revive-crossing-unconscious-strip): the CLA-092
        // revive branch reads the victim bucket's conditions at the death→life
        // crossing (stripUnconsciousOnRevive). Seeded-empty = nothing shed.
        activeConditions: [],
    };
}

const flush = async (n = 6) => {
    for (let i = 0; i < n; i += 1) await Promise.resolve();
};

// ── Tests ────────────────────────────────────────────────────────

describe('triggerRevivify - log bytes', () => {
    let consoleError;

    beforeEach(() => {
        vi.resetAllMocks();
        fake.reset();
        vi.mocked(getRuntimeValue).mockImplementation((owner, key, campaign) => fake.rtGet(owner, key, campaign));
        vi.mocked(setRuntimeValue).mockImplementation((owner, key, value, campaign) => fake.rtSet(owner, key, value, campaign));
        vi.mocked(setRuntimeBatch).mockImplementation((owner, properties, campaign) => fake.rtBatch(owner, properties, campaign));
        vi.mocked(addEntry).mockImplementation((campaign, entry) => fake.addEntry(campaign, entry));
        vi.mocked(consumeMaterial).mockImplementation((stats, item, campaign) => fake.consume(stats, item, campaign));
        vi.mocked(global.fetch).mockImplementation((url) => fake.fetch(url));
        vi.useFakeTimers();
        vi.setSystemTime(STAMP_MS); // freezes the only Date.now() on this path (revivifyService.js:132)
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
        vi.useRealTimers();
    });

    it('PC revival logs EXACTLY one full-set hp_change row: maxHp from the runtime bucket (47, not the summary 30), note/sourceName interpolated from distinct inputs, resurrection:true stamp, frozen timestamp, clean console', async () => {
        // Every slot mutually distinguishable (#1348/#1296): note 'Astral Renewal'
        // kills a hardcoded 'Revivify', sourceName != targetName kills a swap,
        // maxHp 47 (runtime hitPoints seed) != 30 (summary placeholder) kills a
        // summary-fed PC maxHp — no sibling byte-pin distinguishes those sources.
        const spell = Object.freeze({ name: 'Astral Renewal' });
        const caster = Object.freeze({ name: 'Seraphina' });
        seedPlayer('Torvin', 0, 1, 47);
        // Bram: alive PC bystander, deliberately UNSEEDED — any stray runtime read
        // of a non-target owner THROWS, and the one-row census below proves he
        // never generates log bytes.
        queueSummary([
            { name: 'Torvin', maxHp: 30, currentHp: 0, type: 'player' },
            { name: 'Bram', maxHp: 22, currentHp: 11, type: 'player' },
        ], 3);

        await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Torvin');
        await flush();

        expect(fake.logs).toEqual([[CAMPAIGN, {
            type: 'hp_change',
            targetName: 'Torvin',
            delta: 1,
            currentHp: 1,
            maxHp: 47,
            isHealing: true,
            sourceName: 'Seraphina',
            note: 'Astral Renewal',
            timestamp: STAMP_MS,
            // W11(a) ruling (2026-12-18): the resurrection discriminator —
            // the dove/badge render contract, not a plain 'Healed' heart row.
            resurrection: true,
        }]]);
        // Frozen caster/spell inputs survived the call untouched (#1395 purity — a
        // mutation attempt on these frozen args would itself have thrown).
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('monster revival logs its own summary-canonical row: maxHp straight off the summary creature (9), exactly one row, clean console', async () => {
        // Gribble revives at delta 1 / maxHp 9 — monsters are summary-canonical
        // (CLA-303): the strict runtime fake THROWS on any runtime hitPoints read
        // of him, and the exact-bytes census rejects a `?? 0`-style drift (0, not 9).
        const spell = Object.freeze({ name: 'Revivify' });
        const caster = Object.freeze({ name: 'Seraphina' });
        queueSummary([
            { name: 'Gribble', maxHp: 9, currentHp: 0, type: 'monster' },
        ], 2);
        // The revive crossing consults the victim's condition bucket (seeded-empty
        // — sheds nothing); Gribble is the ONLY owner, so any stray read throws.
        fake.owners.Gribble = { activeConditions: [] };

        await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Gribble');
        await flush(); // drain the queued storage.set('combatSummary') POST

        expect(fake.logs).toEqual([[CAMPAIGN, {
            type: 'hp_change',
            targetName: 'Gribble',
            delta: 1,
            currentHp: 1,
            maxHp: 9,
            isHealing: true,
            sourceName: 'Seraphina',
            note: 'Revivify',
            timestamp: STAMP_MS,
            // W11(a) ruling (2026-12-18): the monster corpse-revive stamps the
            // same discriminator — the face is family-wide, not player-only.
            resurrection: true,
        }]]);
        // The monster lane's own applyHealingToTarget branch must stay silent on
        // success too (the fake answers its summary POST; any swallowed error
        // would otherwise pass unnoticed).
        expect(consoleError).not.toHaveBeenCalled();
    });
});