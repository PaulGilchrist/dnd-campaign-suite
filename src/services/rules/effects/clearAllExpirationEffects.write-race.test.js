// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Write-batch pin for the rest/initiative seam (bug-sheet-initiative-seam-
 * resurrects-rider-conditions, MA-0809 / playbook §5 family).
 *
 * The real setRuntimeValue/setRuntimeObject POST a FULL-REPLACE snapshot of
 * the character's change-data bucket, captured AT CALL TIME, to the same
 * /api/campaigns/:c/<Name> endpoint; same-endpoint requests can reorder
 * network-side, so a snapshot taken BEFORE the condition strip lands can win
 * the last-write race and resurrect purged conditions while the log honestly
 * records the removal (live-proved 2026-11-10: sheet-lane initiative re-roll
 * left ['poisoned','paralyzed'] settled after "10-round clock expired" rows).
 *
 * This harness reproduces the snapshot semantics (valuesEqual-gated mutations,
 * full-store capture at call time — useRuntimeState.js:85-97/:409-462). The
 * pinned laws:
 *   1. every issued snapshot of the victim's bucket is ALREADY stripped — the
 *      clock strip runs first, so even a full reverse-order arrival of every
 *      snapshot settles condition-free; the resurrection fingerprint
 *      ['poisoned','paralyzed'] never reaches the wire;
 *   2. the FINAL settled write carries the complete truth: stripped
 *      conditions/meta, 8-hour buffs preserved, owned flags nulled, outgoing
 *      queue stamped empty;
 *   3. a second seam run over the settled store issues ZERO writes — the
 *      equality gate suppresses every no-op, so nothing stale can re-POST.
 *
 * Neighbouring lanes are pinned elsewhere and NOT re-pinned here: the merged
 * self write's call count (clearAllExpirationEffects_additional.test.js),
 * the incoming-queue trim write incl. full-drain (same file), the condition-
 * removal log rows (clearExpirationEffects.condition-expiry-log.test.js),
 * the summon sweep and 8-hour preservation (clearAllExpirationEffects_rest_
 * cleanup.test.js).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const harness = vi.hoisted(() => {
    const stores = new Map();
    const issued = [];
    const norm = (v) => JSON.stringify(v === undefined ? null : v);
    const snap = (name) => JSON.parse(JSON.stringify(Object.fromEntries(stores.get(name) || [])));
    const store = (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return stores.get(name);
    };
    return {
        issued,
        seed(name, obj) { stores.set(name, new Map(Object.entries(obj))); },
        reset() { stores.clear(); issued.length = 0; },
        postsFor(name) { return issued.filter((p) => p.name === name); },
        getRuntimeValue: (name, key) => {
            const s = store(name);
            return s.has(key) ? s.get(key) : null;
        },
        setRuntimeValue(name, key, value) {
            const s = store(name);
            if (s.has(key) && norm(s.get(key)) === norm(value)) return;
            s.set(key, value);
            issued.push({ name, snapshot: snap(name) });
        },
        setRuntimeObject(name, obj) {
            const s = store(name);
            let changed = false;
            // KEY-presence parity with the real valuesEqual(undefined, null)
            // = false: null-stamping an absent key mutates the store.
            for (const [key, value] of Object.entries(obj)) {
                if (!s.has(key) || norm(s.get(key)) !== norm(value)) { s.set(key, value); changed = true; }
            }
            if (changed) issued.push({ name, snapshot: snap(name) });
        },
        getAllStoreKeys: () => Array.from(stores.keys()),
    };
});

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: harness.getRuntimeValue,
    setRuntimeValue: harness.setRuntimeValue,
    setRuntimeObject: harness.setRuntimeObject,
    getAllStoreKeys: harness.getAllStoreKeys,
}));

vi.mock('../../ui/utils.js', () => ({
    default: { getName: vi.fn((val) => String(val)) },
}));

vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 5),
    getActiveCreatureName: vi.fn(() => 'Goblin'),
    getCombatSummary: vi.fn(() => null),
    loadCombatSummary: vi.fn(),
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

// Stub the summon sweep (rest-lane semantics owned by
// clearAllExpirationEffects_rest_cleanup.test.js) so the seam's snapshot
// ledger reflects this file's race lane only.
vi.mock('../../combat/summons/summonedCreatureService.js', () => ({
    removeSummonedCreatures: vi.fn(),
}));

import { clearAllExpirationEffects } from './expirations.js';

const VICTIM = 'AberrantSorcerer';
const ATTACKER = 'Thri-Kreen';
const CAMPAIGN = 'MyCampaign';
const KEY = 'pendingExpirations';
const DIAL_BUFF = { name: 'Warding Bond', effect: 'warding_bond', saveBonus: -25, sourceCharacter: 'ElderPaladin' };

// The live repro bytes: one finite-round rider clock carrying BOTH conditions,
// meta stamped at grant, and the warding_bond dial buff in activeBuffs. The
// clock carries the until:'combat' class marker (owner duration law
// 2026-11-29: combat-duration rider clocks are finite count + marker) — the
// seam dispatches exactly its class; the §5 write-order law this file owns is
// unchanged.
function seedReproState() {
    harness.seed(VICTIM, {
        activeConditions: ['poisoned', 'paralyzed'],
        activeConditionMeta: { poisoned: { dc: 11 }, paralyzed: { dc: 11, source: ATTACKER } },
        activeBuffs: [DIAL_BUFF],
        currentHitPoints: 40,
    });
    harness.seed(ATTACKER, {
        [KEY]: [{
            target: VICTIM,
            effects: [{ type: 'condition', condition: 'poisoned' }, { type: 'condition', condition: 'paralyzed' }],
            appliedRound: 1,
            expiryRounds: 10,
            expireOnCreatureName: null,
            until: 'combat',
        }],
    });
}

describe('clearAllExpirationEffects — same-endpoint snapshot race (§5 MA-0809)', () => {
    beforeEach(() => {
        harness.reset();
        vi.clearAllMocks();
    });

    it('every issued victim-bucket snapshot is already stripped — no arrival order can resurrect the pair', () => {
        seedReproState();

        clearAllExpirationEffects(VICTIM, CAMPAIGN);

        const victimPosts = harness.postsFor(VICTIM);
        // Sanity: the seam really wrote to the victim bucket, so the loop
        // below cannot pass vacuously.
        expect(victimPosts.length).toBeGreaterThan(0);
        // The atomic per-entry strip + merged self write mean EVERY snapshot
        // of the victim bucket already carries the stripped state — asserting
        // every element covers every arrival order, including the pathological
        // full-REVERSE permutation: no wire frame can carry the
        // ['poisoned','paralyzed'] fingerprint or its meta.
        for (const post of victimPosts) {
            expect(post.snapshot.activeConditions).toEqual([]);
            expect(post.snapshot.activeConditionMeta).toEqual({});
        }
    });

    it('settles: final write strips conditions AND meta, preserves 8-hour buffs, nulls owned flags, empties the queue', () => {
        harness.seed(VICTIM, {
            activeConditions: ['poisoned', 'paralyzed', 'blinded'],
            activeConditionMeta: { poisoned: { dc: 11 }, paralyzed: { dc: 11 } },
            activeBuffs: [DIAL_BUFF, { name: 'Mage Armor' }],
            mantleOfMajestyActive: true,
        });
        harness.seed(ATTACKER, {
            [KEY]: [{
                target: VICTIM,
                effects: [{ type: 'condition', condition: 'poisoned' }, { type: 'condition', condition: 'paralyzed' }],
                appliedRound: 1,
                expiryRounds: 10,
                expireOnCreatureName: null,
                until: 'combat',
            }],
        });

        clearAllExpirationEffects(VICTIM, CAMPAIGN);

        // The complete truth in the bucket's LAST wire frame: the unrelated
        // condition survives, the drained pair and its meta are gone, the
        // 8-hour buff is preserved while the dial buff drops, the owned flag
        // is null-stamped, and the outgoing queue is stamped empty.
        const settled = harness.postsFor(VICTIM).at(-1).snapshot;
        expect(settled.activeConditions).toEqual(['blinded']);
        expect(settled.activeConditionMeta).toEqual({});
        expect(settled.activeBuffs).toEqual([{ name: 'Mage Armor' }]);
        expect(settled.mantleOfMajestyActive).toBeNull();
        expect(settled[KEY]).toEqual([]);
    });

    it('second seam run over the settled store issues zero writes (valuesEqual no-op gate)', () => {
        seedReproState();

        clearAllExpirationEffects(VICTIM, CAMPAIGN);
        expect(harness.issued.length).toBeGreaterThan(0); // run 1 really wrote
        harness.issued.length = 0;

        clearAllExpirationEffects(VICTIM, CAMPAIGN);

        // Everything is already at rest: the strip finds nothing, the incoming
        // queue is empty, the merged self write is byte-identical, and the
        // coverRefresh gate stays closed — the equality gate suppresses every
        // no-op, so not one stale frame can re-POST.
        expect(harness.issued).toHaveLength(0);
    });
});