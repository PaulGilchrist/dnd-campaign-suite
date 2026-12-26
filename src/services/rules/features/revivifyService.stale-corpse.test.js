// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// STALE-CORPSE lane (trimmed 2026-12-13): the service's SECOND line of defense —
// the pre-consume oldHp guard (revivifyService.validateBeforeConsume ->
// reviveTargetIsLiving). A desynced player bucket (isDead:1 over POSITIVE
// currentHitPoints, e.g. left by a writer that resurrected without resetting the
// latch) must never be "revived" DOWNWARD: the old `1 - oldHp` heal went negative,
// drained the target toward 1 HP, and still billed the 300 gp diamond + spell slot
// (bug-revivify-stale-isdead-negative-heal). Even when a stale/cached corpse census
// slips the dead gate open, the service's own validate-before-consume assert must
// refuse BEFORE consumeMaterial — zero spend, zero writes, zero log, no drain.
//
// 2026-12-13 trim — removed faces, each verified as owned by a sibling first:
//   - "18-HP zombie refused through the REAL dead gate" row: the divergent
//     fixture + service-level refusal lives in revivifyService.condition-strip
//     .test.js (living-18-HP row); the gate's HP-consistent verdict is
//     unit-pinned by hpModifier.test.js's isCreatureDead truth table ("player
//     with stale isDead latch but 7 HP is ALIVE"); the refusal console bytes are
//     pinned by revivifyService.test.js (type-gate row) and the zero-spend /
//     zero-POST refusal faces by revivifyService.edge-cases.test.js
//     (missing-currentHp row).
//   - "classic 0-HP corpse contract" row: the success envelope + diamond spend +
//     ONE merged setRuntimeBatch are pinned by revivifyService.test.js (PC happy
//     path), the exact PC log bytes by revivifyService.logging.test.js, the
//     four-key write census by revivifyService.condition-strip.test.js (plain
//     revive + strip rows), and the combat-summary-updated dispatch by
//     applyHealing.test.js (the heal seam this service delegates the commit to).
// RIG: the dead gate is forced OPEN by the hpModifier mock factory below, so this
//   lane exercises ONLY the service's own guard — no per-test mock override.
// NO-CLOCK: the refusal path reads no time and the only Date.now() on the module
//   (the log stamp, revivifyService.js:132) is never reached here — no timer
//   fake needed.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const CAMPAIGN = 'TestCampaign';

// ── Hoisted state ──────────────────────────────────────────────

const rt = vi.hoisted(() => ({
    owners: {},          // owner -> { key: value } (seeded per test)
    targetEffects: [],
    writes: [],          // exact [owner, key, value, campaign, skipSync] census
}));

const net = vi.hoisted(() => ({
    envelopes: [],       // queued full change-data bodies, consumed FIFO per trigger
}));

// ── Mocks ───────────────────────────────────────────────────────

// Argument-keyed STATEFUL strict runtime fake: unknown owner/key/campaign THROWS
// (no silent holes). The gate's and the guard's reads of the victim bucket are
// answered from the seeded divergent state.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key, campaign) => {
        if (campaign !== undefined && campaign !== CAMPAIGN) {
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
        if (campaign !== CAMPAIGN) {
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
    // CLA-092 revive fold: one arity-3 batch commits HP + death-reset. Never
    // legitimately reached by this lane — a stray batch write still lands in the
    // zero-write census above and fails the test.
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

// Bare truthy responder: the rig never legitimately reaches the spend. Returning
// true (not undefined) means a guard-removal regression proceeds into the heal
// path, where the write/log/envelope censuses below catch it with the honest
// failure faces (drained HP, stray audit row) instead of a confusing refusal.
vi.mock('../spells/materialComponents.js', () => ({
    consumeMaterial: vi.fn(async () => true),
}));

// SLIP-THROUGH RIG: the dead gate is forced OPEN so this lane exercises ONLY the
// service's own pre-consume oldHp guard. The gate's real HP-consistent verdict is
// unit-pinned by hpModifier.test.js and service-pinned by condition-strip's
// living-18-HP row — re-pinning it here would duplicate those. The importOriginal
// spread keeps the heal seam's other exports (modifyHitPoints et al.) resolvable.
vi.mock('../../../services/shared/hpModifier.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, isCreatureDead: vi.fn(() => true) };
});

// ── Imports ────────────────────────────────────────────────────

import { triggerRevivify } from './revivifyService.js';
import { consumeMaterial } from '../spells/materialComponents.js';
import { addEntry } from '../../../services/ui/logService.js';

// Player-lane refusal fetch fake: change-data serves the queued envelope FIFO;
// ANY other URL THROWS — players are runtime-canonical and never POST the
// summary, so a stray POST fails loudly instead of being silently captured.
global.fetch = vi.fn(async (url) => {
    if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`) {
        const envelope = net.envelopes.shift();
        if (!envelope) throw new Error('fetch fake: no change-data envelope queued');
        return { ok: true, status: 200, statusText: 'OK', json: async () => envelope };
    }
    throw new Error(`fetch fake: unexpected URL ${url}`);
});

const spell = { name: 'Revivify' };
const caster = { name: 'Cleric' };

// The divergent bucket: the exact desynced byte-state (stale isDead over living
// HP). The combatSummary player row is the usual 0/placeholder snapshot.
function seedDivergent(name, currentHitPoints) {
    rt.owners[name] = {
        currentHitPoints,
        isDead: 1,
        hitPoints: 30,
        deathSaves: [false, false, true],
        deathFailures: [true, false, false],
        // The revive crossing reads the victim's conditions (seeded-empty —
        // nothing shed; this lane refuses before the crossing anyway).
        activeConditions: [],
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

// ── Tests ──────────────────────────────────────────────────────

describe('triggerRevivify — desynced corpse (stale isDead over positive HP)', () => {
    let consoleError;

    beforeEach(() => {
        rt.owners = {};
        rt.targetEffects = [];
        rt.writes = [];
        net.envelopes = [];
        vi.clearAllMocks(); // clears call records; vi.fn(impl) impls persist
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('a stale corpse census that slips the dead gate still refuses pre-spend: no diamond, no writes, no drain, no log', async () => {
        // The rig (mock factory above) forces the dead gate OPEN — the service's
        // validate-before-consume invariant must catch the divergent bucket on its
        // own: oldHp 18 > 0 means there is no resurrection to perform, so the
        // `1 - oldHp` negative-heal drain can never run.
        seedDivergent('Ally', 18);
        queuePlayerRow('Ally');
        const events = [];
        const listener = (e) => events.push(e);
        window.addEventListener('combat-summary-updated', listener);

        const result = await triggerRevivify(spell, {}, caster, CAMPAIGN, 'Ally');
        await flush();
        window.removeEventListener('combat-summary-updated', listener);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Revivify',
                automationType: 'revivify',
                description: 'Ally is not at 0 Hit Points. Revivify was refused and no diamond was consumed.',
            },
        });
        expect(consumeMaterial).not.toHaveBeenCalled(); // never billed
        expect(rt.writes).toEqual([]);                  // nothing committed at all
        expect(rt.owners.Ally.currentHitPoints).toBe(18); // never drained toward 1
        expect(addEntry).not.toHaveBeenCalled();        // no spend -> no spend audit owed
        expect(events).toEqual([]);                     // no dispatch on a refusal
        expect(consoleError.mock.calls).toEqual([
            ['[revivify] Ally sits at 18 HP despite the dead gate — refused, no diamond consumed'],
        ]);
    });
});