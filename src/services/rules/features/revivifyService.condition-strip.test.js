// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Revive-crossing `unconscious` strip — Revivify SPELL-LANE end-to-end pin
// (QY backlog 2026-11-15; trimmed 2026-12-24). The lane commits through the
// CLA-092 heal choke (applyHealingToTarget), whose oldHp<=0 -> newHp>0 branch
// folds the interceptor-parity strip (shared/reviveTargetHp.stripUnconsciousOnRevive
// — sheds exactly `unconscious`, case-folded, prone rides through) into the ONE
// merged victim batch (players) or a single condition write (monsters). The
// strip primitive's verdict table is unit-pinned by reviveTargetHp.test.js and
// the choke's fold by applyHealing.test.js; THIS lane pins the composition
// through triggerRevivify (3 faces):
//   1. Player corpse crossing — the strip rides the ONE merged setRuntimeBatch
//      (zero separate setRuntimeValue/echo), and the audit row is still owed
//      exactly once (the fold must not corrupt the log).
//   2. Monster corpse crossing — a single activeConditions write, never a batch,
//      with the summary POST persisting the revived row.
//   3. Living divergent bucket (stale isDead:1 over 18 HP) — the REAL dead gate
//      refuses pre-consume: zero writes, bucket untouched, condition bucket
//      never read. (The stale-corpse lane delegates this face here by header.)
// 2026-12-24 trim (this pass):
//   - plain-revive four-key row REMOVED: the exact four-key merged batch is
//     pinned by revivifyService.test.js (PC happy path, seeded-empty bucket —
//     its exact toHaveBeenCalledWith rejects any materialised activeConditions
//     key), and the `['prone']` nothing-to-shed → zero condition bytes face is
//     pinned by applyHealing.test.js (both monster legs) + reviveTargetHp.test.js
//     (null contract) — the SAME applyHealing.js spread-of-null branch.
//   - row 1's rt.writes census + full store mirror REMOVED: the strict fake's
//     own expansion of the pinned batch call (toHaveBeenCalledWith already pins
//     owner/keys/values/campaign/arity; the mirror re-tests the fake) — same
//     brittleness call as revivifyService.test.js's 2026-12-12 trim. Its exact
//     addEntry bytes REMOVED: the logging lane owns success-row bytes incl. the
//     W11(a) resurrection stamp; the count-1 pin stays.
//   - row 2's finalHeal assertion REMOVED: the full success envelope is pinned
//     by revivifyService.test.js's monster row.
//   - fake-timer harness REMOVED: the only Date.now() on this path (the log
//     stamp, revivifyService.js:132) is no longer asserted anywhere in this file.
// Same strict owner-fake harness as revivifyService.stale-corpse.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const CAMPAIGN = 'TestCampaign';

const rt = vi.hoisted(() => ({
    owners: {},          // owner -> { key: value } (seeded per test)
    targetEffects: [],
    reads: [],           // exact ['owner','key'] census
    writes: [],          // exact [owner, key, value, campaign, skipSync] census
}));

const net = vi.hoisted(() => ({
    envelopes: [],       // queued full change-data bodies, consumed FIFO per trigger
    summaryPosts: [],    // storage.set('combatSummary', ...) payloads captured
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key, campaign) => {
        if (campaign !== undefined && campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (owner === 'campaign') {
            if (key !== 'targetEffects') {
                throw new Error(`runtime fake: unknown campaign key "${key}"`);
            }
            rt.reads.push([owner, key]);
            return rt.targetEffects;
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        rt.reads.push([owner, key]);
        return entry[key];
    }),
    setRuntimeValue: vi.fn((owner, key, value, campaign, skipSync) => {
        if (campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        rt.writes.push([owner, key, value, campaign, skipSync]);
        entry[key] = value;
        return Promise.resolve();
    }),
    setRuntimeBatch: vi.fn((owner, properties, campaign) => {
        if (campaign !== CAMPAIGN) {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        for (const [key, value] of Object.entries(properties)) {
            if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
            rt.writes.push([owner, key, value, campaign, undefined]);
            entry[key] = value;
        }
        return Promise.resolve();
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../spells/materialComponents.js', () => ({
    consumeMaterial: vi.fn(async () => true),
}));

import { triggerRevivify } from './revivifyService.js';
import { setRuntimeBatch, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

global.fetch = vi.fn(async (url, init) => {
    if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`) {
        const envelope = net.envelopes.shift();
        if (!envelope) throw new Error('fetch fake: no change-data envelope queued');
        return { ok: true, status: 200, statusText: 'OK', json: async () => envelope };
    }
    if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/combatSummary`) {
        net.summaryPosts.push(JSON.parse(init.body).value);
        return { ok: true, status: 200, statusText: 'OK', json: async () => ({}) };
    }
    throw new Error(`fetch fake: unexpected URL ${url}`);
});

const spell = { name: 'Revivify' };
const caster = { name: 'Cleric' };

// QY-seeded corpse byte-state: 0 HP, isDead latch, stale saves AND the
// unconscious+prone conditions a dead creature rides (the backlog face:
// pre-improve the revive passed activeConditions through unchanged).
function seedCorpse(name, conditions) {
    rt.owners[name] = {
        currentHitPoints: 0,
        isDead: 1,
        hitPoints: 30,
        deathSaves: [true, true, false],
        deathFailures: [true, false, false],
        activeConditions: [...conditions],
    };
}

function queuePlayerRow(name) {
    net.envelopes.push({
        combatSummary: { round: 1, creatures: [{ name, type: 'player', maxHp: 30, currentHp: 0 }] },
    });
}

const flush = async (n = 4) => {
    for (let i = 0; i < n; i += 1) await Promise.resolve();
};

describe('triggerRevivify — death→life crossing sheds unconscious', () => {
    let consoleError;

    beforeEach(() => {
        rt.owners = {};
        rt.targetEffects = [];
        rt.reads = [];
        rt.writes = [];
        net.envelopes = [];
        net.summaryPosts = [];
        vi.clearAllMocks(); // clears call records; vi.fn(impl) impls persist
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('player corpse carrying unconscious+prone: the strip rides the ONE merged batch — unconscious shed, prone kept, zero extra writes, audit row still owed once', async () => {
        seedCorpse('Ally', ['unconscious', 'prone']);
        queuePlayerRow('Ally');

        await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Ally');
        await flush();

        // ONE merged batch carrying the folded strip; zero separate
        // setRuntimeValue — no second victim write, no echo pair.
        expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeBatch).toHaveBeenCalledWith('Ally', {
            currentHitPoints: 1,
            deathSaves: [false, false, false],
            deathFailures: [false, false, false],
            isDead: 0,
            activeConditions: ['prone'],
        }, CAMPAIGN);
        // The fold happens INSIDE the heal choke, after which the service still
        // owes its audit row — exactly one, unharmed (exact bytes + the W11(a)
        // resurrection stamp are owned by revivifyService.logging.test.js).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('monster corpse crossing sheds unconscious from its condition bucket: single write, never a batch, summary POST persists the revived row', async () => {
        rt.owners.Goblin = { activeConditions: ['unconscious'] };
        net.envelopes.push({
            combatSummary: { round: 1, creatures: [{ name: 'Goblin', type: 'monster', maxHp: 7, currentHp: 0 }] },
        });

        await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Goblin');
        await flush();

        expect(setRuntimeBatch).not.toHaveBeenCalled();
        expect(rt.writes).toEqual([
            ['Goblin', 'activeConditions', [], CAMPAIGN, undefined],
        ]);
        expect(net.summaryPosts).toHaveLength(1);
        expect(net.summaryPosts[0].creatures[0].currentHp).toBe(1);
    });

    it('living 18-HP unconscious target: refusal through the REAL dead gate sheds nothing and never reads the condition bucket', async () => {
        seedCorpse('Ally', ['unconscious']);
        rt.owners.Ally.currentHitPoints = 18; // stale isDead over living HP
        queuePlayerRow('Ally');

        const result = await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Ally');
        await flush();

        expect(result.payload.description).toBe(
            'Ally is not dead. Revivify can only target a creature that has died within the last minute.');
        expect(rt.writes).toEqual([]);
        expect(rt.owners.Ally.activeConditions).toEqual(['unconscious']); // untouched
        const condReads = rt.reads.filter(([, key]) => key === 'activeConditions');
        expect(condReads).toEqual([]); // zero-behaviour-change on refusal lanes
    });
});
