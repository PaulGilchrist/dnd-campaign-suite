// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// EDGE-CASES lane. Sibling split (verified by headers):
//   revivifyService.test.js           — base: trigger/gates happy paths (PC + monster),
//                                       alive/not-found refusals, diamond-unavailable,
//                                       consumeMaterial keying, result envelopes, write census.
//   revivifyService.logging.test.js   — log-entry bytes for revivals (delta-1 rows, PC + monster).
//   revivifyService.stale-corpse.test.js — desynced-corpse locks (positive-HP refusals,
//                                       classic 0-HP contract incl. event dispatch).
//   revivifyService.condition-strip.test.js — unconscious strip at the revive crossing.
// THIS lane keeps only what no sibling pins: the no-clock round-99 revival, the
//   negative-HP (-8) heal boundary (finalHeal 9 vs literal total 1, log delta 9),
//   the missing-currentHp dead-gate arm, the validate-before-consume guards
//   (#1407a/b), the addEntry-rejection swallow, and the heal-blocked-after-spend
//   audit row.
// 2026-12-12 trim: the exact read-order census and the source-regex drift detector
//   were removed as brittle internals — the runtime fake THROWS on any unseeded
//   (time-like) key read, and the strict consumeMaterial fake throws on any key
//   drift, so both contracts are already pinned structurally by every trigger here.
//   The old stage-B retry refusal and stage-C monster -3 rows duplicate the base
//   lane's alive-refusal / monster-lane tests. Disk-canon rows pin data, not
//   service behavior (relocation candidate: a data-canon lane).
// NO-CLOCK law: no time-like key is seeded in the runtime fake, so a wall-clock
//   death-window read inside the service would THROW — compliance is structural.

const CAMPAIGN = 'TestCampaign';
const STAMP_MS = Date.UTC(2026, 9, 21, 12, 0, 0);

// ── Hoisted state ──────────────────────────────────────────────

const rt = vi.hoisted(() => ({
    owners: {},          // owner -> { key: value } (seeded per test)
    targetEffects: [],
    writes: [],          // exact [owner, key, value, campaign, skipSync] census
}));

const net = vi.hoisted(() => ({
    envelopes: [],       // queued full change-data bodies, consumed FIFO per trigger
    summaryPosts: [],    // storage.set('combatSummary', ...) payloads captured
    diamondChecks: [],   // consumeMaterial call census
}));

// ── Mocks ──────────────────────────────────────────────────────

// Argument-keyed STATEFUL runtime fake. Throws on unknown owner/key/campaign.
// NO time-like key is seeded ('deathTimestamp'/'diedAtRound' would THROW), so a
// wall-clock death-window comparison inside the service could not run: this file
// proves NO-CLOCK compliance for the RAW "died within the last minute" text by
// construction. The gate is state-only (isCreatureDead: runtime isDead/currentHitPoints
// for players, combatSummary.currentHp <= 0 for monsters — hpModifier.js:6-22).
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
    setRuntimeValue: vi.fn((owner, key, value, campaign, skipSync) => {
        if (campaign !== 'TestCampaign') {
            throw new Error(`runtime fake: unexpected campaign "${campaign}"`);
        }
        if (owner === 'campaign') {
            if (key !== 'targetEffects') {
                throw new Error(`runtime fake: unknown campaign key "${key}"`);
            }
            rt.writes.push([owner, key, value, campaign, skipSync]);
            rt.targetEffects = value;
            return Promise.resolve();
        }
        const entry = rt.owners[owner];
        if (!entry) throw new Error(`runtime fake: unknown owner "${owner}"`);
        if (!(key in entry)) throw new Error(`runtime fake: unknown key "${owner}.${key}"`);
        rt.writes.push([owner, key, value, campaign, skipSync]);
        entry[key] = value;
        return Promise.resolve();
    }),
    // CLA-092 revive fold: the player revive commits HP + death-reset in ONE
    // arity-3 batch. Emits the same ordered write tuples the old four sequential
    // setRuntimeValue calls produced (batch key order = commit literal order).
    setRuntimeBatch: vi.fn((owner, properties, campaign) => {
        if (campaign !== 'TestCampaign') {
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

// addEntry fake captures every log payload (never rejects unless a test overrides).
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn((campaign) => {
        if (campaign !== 'TestCampaign') {
            throw new Error(`log fake: unexpected campaign "${campaign}"`);
        }
        return Promise.resolve();
    }),
}));

// consumeMaterial fake: exact diamond literal or THROWS — the live drift trap for
// the hardcoded consume key in revivifyService.js (:97). Every successful trigger
// in this lane passes through it, so a key drift fails loudly here. The caster
// guard runs BEFORE consume (validateBeforeConsume, #1407a), so a malformed caster
// never reaches this fake.
vi.mock('../spells/materialComponents.js', () => ({
    consumeMaterial: vi.fn(async (stats, item, campaign) => {
        if (item !== 'Diamond (300 gp)') {
            throw new Error(`material fake: unexpected item "${item}"`);
        }
        if (campaign !== 'TestCampaign') {
            throw new Error(`material fake: unexpected campaign "${campaign}"`);
        }
        net.diamondChecks.push([stats?.name ?? null, item]);
        return true;
    }),
}));

// ── Imports ────────────────────────────────────────────────────

import { triggerRevivify } from './revivifyService.js';
import { consumeMaterial } from '../spells/materialComponents.js';
import { addEntry } from '../../ui/logService.js';

// ── Fakes / helpers ────────────────────────────────────────────

// Route-aware fetch fake: change-data serves the queued envelope FIFO; the
// storage combatSummary POST is captured; anything else THROWS (no silent holes,
// no never-resolving floats).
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

function makeSpell(name) {
    return { name };
}

function makeCaster(name) {
    return { name: name || 'Cleric' };
}

function queueCombat(round, creatures) {
    const envelope = { combatSummary: { round, creatures } };
    net.envelopes.push(envelope);
    return envelope;
}

function seedPlayer(name, currentHitPoints, isDead, hitPoints) {
    rt.owners[name] = {
        currentHitPoints,
        isDead,
        hitPoints,
        deathSaves: [false, false, true], // pre-existing failures cleared by revival
        deathFailures: [true, false, false],
        // The CLA-092 revive branch reads the victim bucket's conditions at the
        // death→life crossing (stripUnconsciousOnRevive). Seeded-empty = nothing
        // shed, the batch keeps its exact four-key bytes.
        activeConditions: [],
    };
}

function trackSummaryEvents() {
    const events = [];
    const listener = (e) => events.push(e);
    window.addEventListener('combat-summary-updated', listener);
    return { events, stop: () => window.removeEventListener('combat-summary-updated', listener) };
}

const flush = async (n = 4) => {
    for (let i = 0; i < n; i += 1) await Promise.resolve();
};

// ── Tests ──────────────────────────────────────────────────────

describe('triggerRevivify - edge cases', () => {
    let consoleError;

    beforeEach(() => {
        rt.owners = {};
        rt.targetEffects = [];
        rt.writes = [];
        net.envelopes = [];
        net.summaryPosts = [];
        net.diamondChecks = [];
        vi.clearAllMocks(); // clears call records; vi.fn(impl) impls persist
        vi.useFakeTimers();
        vi.setSystemTime(STAMP_MS); // freezes the only Date.now(): the log timestamp
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
        vi.useRealTimers();
    });

    it('death window is not modeled: a round-99 corpse still revives at 1 HP — round never consulted, no time-key read possible (fake throws on unseeded keys)', async () => {
        seedPlayer('Ally', 0, 1, null); // dead at 0 HP; hitPoints null -> maxHp from summary
        const envelope = queueCombat(99, [{ name: 'Ally', maxHp: 30, currentHp: 0, type: 'player' }]);

        const result = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Ally');

        // combatSummary.round is never consulted — a dead-but-long-dead corpse revives.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'heal',
                name: 'Revivify',
                targetName: 'Ally',
                finalHeal: 1,
                total: 1,
                formula: '1 HP (revived)',
                rolls: [],
                rawTotal: 1,
            },
        });
        // Dead->alive latch flip in the canonical runtime store; the player summary
        // placeholder stays 0 (players are runtime-canonical, not summary-canonical).
        expect(rt.owners.Ally.currentHitPoints).toBe(1);
        expect(rt.owners.Ally.isDead).toBe(0);
        expect(envelope.combatSummary.creatures[0].currentHp).toBe(0);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('negative-HP boundary: revive from -8 heals the honest 9 (finalHeal 9 vs literal total 1) and logs delta 9 at 1 HP', async () => {
        seedPlayer('Ally', -8, 1, 30);
        queueCombat(4, [{ name: 'Ally', maxHp: 30, currentHp: 0, type: 'player' }]);

        // Heal expression is 1 - oldHp = 9, landing exactly at the RAW "1 hit point"
        // floor; popup total/rawTotal stay the literal 1 while finalHeal reports the
        // honest 9 (documented contradiction).
        const result = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster('Cleric'), CAMPAIGN, 'Ally');
        await flush();

        expect(result.payload).toEqual({
            type: 'heal',
            name: 'Revivify',
            targetName: 'Ally',
            finalHeal: 9,
            total: 1,
            formula: '1 HP (revived)',
            rolls: [],
            rawTotal: 1,
        });
        expect(rt.owners.Ally.currentHitPoints).toBe(1);
        // The audit row echoes the honest delta (the logging lane owns the delta-1 rows).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0]).toEqual(['TestCampaign', {
            type: 'hp_change', targetName: 'Ally', delta: 9, currentHp: 1, maxHp: 30,
            isHealing: true, sourceName: 'Cleric', note: 'Revivify', timestamp: STAMP_MS,
            // W11(a) ruling (2026-12-18): the -8 corpse-revive stamped the
            // discriminator (dove/badge face, not a plain 'Healed' heart row).
            resurrection: true,
        }]);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('dead-gate arm: a monster entry with missing currentHp cannot be confirmed dead — refuses pre-consume, exact bytes, zero side effects', async () => {
        // currentHp undefined -> the monster dead-gate verdict (`currentHp != null &&
        // <= 0`) is NOT dead -> refuse BEFORE any diamond/HP/log work.
        queueCombat(2, [{ name: 'Unknown', maxHp: 50, type: 'monster' }]);

        const result = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster(), CAMPAIGN, 'Unknown');

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Unknown is not dead. Revivify can only target a creature that has died within the last minute.',
            },
        });
        expect(consumeMaterial).not.toHaveBeenCalled();
        expect(rt.writes).toEqual([]);
        expect(addEntry).not.toHaveBeenCalled();
        expect(net.summaryPosts).toEqual([]);
        expect(consoleError.mock.calls).toEqual([
            ['[revivify] Living target refused: Unknown'],
        ]);
    });

    it('validate-before-consume guards (#1407a/b): undefined caster, then unresolvable maxHp — both refuse BEFORE the diamond with zero writes/log/POST', async () => {
        // Arm 1: playerStats undefined — the caster guard fires first, even though
        // every other value would resolve (hitPoints 30 seeded).
        seedPlayer('Ally', 0, 1, 30);
        queueCombat(1, [{ name: 'Ally', maxHp: 30, currentHp: 0, type: 'player' }]);
        const ref1 = await triggerRevivify(makeSpell('Revivify'), {}, undefined, CAMPAIGN, 'Ally');
        expect(ref1).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Revivify cannot run: the caster is unknown. No diamond was consumed.',
            },
        });

        // Arm 2: named caster but maxHp unresolvable (runtime hitPoints null AND no
        // summary maxHp) — #1407b: the old post-consume ternary shipped
        // maxHp:undefined in the stamped log after the diamond was spent; the fix
        // refuses pre-consume instead (never stamp undefined, never fabricate 0).
        seedPlayer('Ally', 0, 1, null);
        queueCombat(1, [{ name: 'Ally', currentHp: 0, type: 'player' }]); // no maxHp field
        const ref2 = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster('Cleric'), CAMPAIGN, 'Ally');
        expect(ref2).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Could not determine max HP for Ally. Revivify was refused and no diamond was consumed.',
            },
        });
        await flush();

        // Shared zero-side-effect tail: nothing spent, nothing half-committed.
        expect(consumeMaterial).not.toHaveBeenCalled();
        expect(net.diamondChecks).toEqual([]);
        expect(rt.writes).toEqual([]);
        expect(rt.owners.Ally.currentHitPoints).toBe(0); // stays dead
        expect(addEntry).not.toHaveBeenCalled(); // no spend, no spend-audit owed
        expect(net.summaryPosts).toEqual([]);
        expect(consoleError.mock.calls).toEqual([
            ['[revivify] Caster name missing (playerStats=undefined) — refused, no diamond consumed'],
            ['[revivify] Cannot determine maxHp for Ally (summary.maxHp=undefined, isPlayer=true) — refused, no diamond consumed'],
        ]);
    });

    it('addEntry rejection is swallowed — exact console prefix + same Error instance, revival persists, success envelope intact', async () => {
        seedPlayer('Ally', 0, 1, null);
        queueCombat(1, [{ name: 'Ally', maxHp: 30, currentHp: 0, type: 'player' }]);
        const logError = new Error('log down');
        vi.mocked(addEntry).mockRejectedValueOnce(logError);

        const result = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster('Cleric'), CAMPAIGN, 'Ally');
        await flush();

        expect(consoleError).toHaveBeenCalledWith('[revivify] Error logging heal:', logError);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'heal',
                name: 'Revivify',
                targetName: 'Ally',
                finalHeal: 1,
                total: 1,
                formula: '1 HP (revived)',
                rolls: [],
                rawTotal: 1,
            },
        });
        // The failed log did NOT roll back the revive nor consume a second diamond:
        // the death→life latch flipped and stayed flipped despite the log failure.
        // (The exact four-key batch bytes are pinned by revivifyService.test.js;
        // re-census-ing the fake's own writes expansion here would re-test it.)
        expect(rt.owners.Ally.currentHitPoints).toBe(1);
        expect(rt.owners.Ally.isDead).toBe(0);
        expect(consumeMaterial).toHaveBeenCalledTimes(1);
    });

    it('spend-log-never-lost: heal-blocked after the diamond is spent — the degraded store still lands the hp_change audit row (delta 0, isHealing false)', async () => {
        // Degraded-store fixture: 'no_healing' te blocks the revive HEAL but the
        // diamond IS consumed — the audit row must still land. Post-consume there
        // are zero fallible derefs: every log slot is a pre-validated local or a
        // proven-truthy applied row.
        seedPlayer('Ally', 0, 1, 30);
        rt.targetEffects = [{ target: 'Ally', effect: 'no_healing', source: 'Slaad' }];
        queueCombat(1, [{ name: 'Ally', maxHp: 30, currentHp: 0, type: 'player' }]);
        const { events, stop } = trackSummaryEvents();

        const result = await triggerRevivify(makeSpell('Revivify'), {}, makeCaster('Cleric'), CAMPAIGN, 'Ally');
        await flush();
        stop();

        expect(consumeMaterial).toHaveBeenCalledTimes(1); // spend is REAL
        // addEntry census: healingBlock's refusal row, then revivify's audit row —
        // the spend is never unlogged even though the heal was zeroed.
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry.mock.calls[0][1].type).toBe('automation');
        expect(addEntry.mock.calls[0][1].automationType).toBe('healing_blocked');
        expect(addEntry.mock.calls[1]).toEqual(['TestCampaign', {
            type: 'hp_change', targetName: 'Ally', delta: 0, currentHp: 0, maxHp: 30,
            // Sign-stamp law: the honest delta-0 rescue row never carries isHealing:true.
            isHealing: false, sourceName: 'Cleric', note: 'Revivify', timestamp: STAMP_MS,
            // W11(a) honest value: the blocked crossing never landed — the corpse
            // STAYS dead at 0 HP, so the discriminator is false and the row keeps
            // the neutral 'No HP Change' face (a true stamp would render the dove
            // + 'Brought Back to Life' copy on a creature that did not revive).
            resurrection: false,
        }]);
        // Blocked path: modifyHitPoints never runs -> no dispatch, no runtime writes.
        expect(events).toEqual([]);
        expect(rt.writes).toEqual([]);
        expect(result.payload.type).toBe('heal'); // success-shape popup with honest 0 heal
        expect(result.payload.finalHeal).toBe(0);
    });
});