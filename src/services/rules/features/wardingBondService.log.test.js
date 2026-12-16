// @maintained-by-ai 2026-12-12
// LANE: this .log file owns ONLY the SUCCESS-path (settled) hp_change log payload of
// wardingBondService.js (envelope :75-94) — the family's designated payload-byte owner:
// .damage.test.js's pruned header delegates the full-mirror payload and the player
// store-read path here. Two rows, both non-terminal — no Date.now() on this face (the
// only stamp is the break log's :29, owned by .test.js/.concentration):
//   1) NPC caster (Seraphine wards Grix): full payload byte-for-byte — arity-2 call
//      shape with the campaign byte, exact key-set (NO timestamp/description keys, so
//      full-set toEqual is deterministic with no fake-timer freeze), the counterintuitive
//      targetName slot carrying the CASTER's name, never the struck creature's, and the
//      maxHp slot sourced from the in-summary creature.
//   2) Player caster (Kestrel wards Harsk): store bytes beat stale combatSummary decoys
//      (decoy 77/21 vs store 19/23 — decoy arithmetic would give 64, the payload says 6),
//      the canonical isPlayer:true stamp, the 4-key read census, and the store write
//      tuple (currentHitPoints).
// Success never fires the floating .catch arms (:30/:64/:94/:116): a bounded 10-tick
// microtask flush settles the REAL resolved addEntry Promise, then the empty
// console.error census is the proof. Rejection-console ownership is .errors — cited.
// CITED, never re-grown here: buff gates / distance gate / SP-125 end envelopes ->
//   .test.js; HP arithmetic, maxHp-10 fallback, terminal isUnconscious byte, dead-caster
//   gate -> .damage.test.js; dc stamp values -> .concentration.test.js; -0 artifact,
//   negative/NaN loud-refusal, multi-buff first-match -> .edgeCases.test.js; addEntry
//   rejection console arms -> .errors.test.js; end-to-end chokepoint mirror ->
//   applyDamage.warding-bond.test.js.
// STUBS: argument-keyed STATEFUL store fake THROWS on unknown owner|key, wrong campaign,
//   arity drift (get=3/set=4) — unseeded keys make every census non-vacuous; addEntry
//   re-seeded mockResolvedValue(undefined) per test (vitest 4 resetAllMocks strips
//   retained implementations); console.error spy restored afterEach; full-set toEqual +
//   exact key-set arrays (no objectContaining/expect.any/bare toHaveBeenCalled on
//   payload claims); input-purity snapshot on the struck target; zero dice (damage
//   arrives pre-rolled as wardDamage). FIXTURES are lane-distinct (18/24 dmg 9, 19/23/
//   77/21 dmg 13, distance 42; names Seraphine/Grix/Kestrel/Harsk) so cross-lane byte
//   collisions are impossible and distinct caster/target names cannot pass by coincidence.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { applyWardingBond } from './wardingBondService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getDistanceFeet } from '../../rules/combat/rangeValidation.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
}));

const campaignName = 'TestCampaign';

// Settled-path hp_change payload key-set, copied from the service envelope :75-94.
// No timestamp/description/detail keys exist on this entry — exact-set census.
const HP_KEYS = ['type', 'targetName', 'delta', 'currentHp', 'maxHp', 'isHealing', 'isUnconscious', 'abilityName'];

// Argument-keyed STATEFUL store fake. Throws on unknown owner|key, wrong campaign,
// or arity drift at this service's call sites (getRuntimeValue/3, setRuntimeValue/4).
// Same fake shape as the sibling .damage/.concentration lanes so the family behaves
// identically under audit.
function seedStore(initial) {
    const data = new Map(Object.entries(initial));
    const reads = [];
    const writes = [];
    getRuntimeValue.mockImplementation(function (owner, key, campaign) {
        if (arguments.length !== 3) {
            throw new Error(`getRuntimeValue arity drift: ${arguments.length} args`);
        }
        if (campaign !== campaignName) {
            throw new Error(`getRuntimeValue wrong campaign: ${campaign}`);
        }
        const k = `${owner}|${key}`;
        reads.push(k);
        if (!data.has(k)) {
            throw new Error(`unexpected read getRuntimeValue('${owner}', '${key}')`);
        }
        return data.get(k);
    });
    setRuntimeValue.mockImplementation(function (owner, key, value, campaign) {
        if (arguments.length !== 4) {
            throw new Error(`setRuntimeValue arity drift: ${arguments.length} args`);
        }
        if (campaign !== campaignName) {
            throw new Error(`setRuntimeValue wrong campaign: ${campaign}`);
        }
        writes.push([owner, key, value]);
        data.set(`${owner}|${key}`, value);
    });
    return { reads, writes, data };
}

function bondBuff(casterName) {
    return [{ effect: 'warding_bond', sourceCharacter: casterName }];
}

// Bounded microtask flush: the service is synchronous; only the floating .catch arms
// (addEntry :94, store writes :64/:116, break log :30) are async, and a REAL resolved
// Promise settles its .catch in one microtask. Ten fixed ticks — no timers, no polling.
const flushMicrotasks = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('wardingBondService log lane — settled hp_change payload bytes', () => {
    let consoleError;

    beforeEach(() => {
        // vitest 4: resetAllMocks strips implementations retained by clearAllMocks —
        // every fake is re-seeded explicitly (no stub leakage across rows).
        vi.resetAllMocks();
        // REAL Promise semantics: resolves — the service's floating .catch (:94) must
        // settle in a microtask WITHOUT invoking its handler.
        addEntry.mockResolvedValue(undefined);
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('NPC caster hit: one hp_change entry, campaign byte, caster name in the target slot, exact key-set, clean console after flush', async () => {
        // Seraphine (NPC caster, in-summary) wards Grix (struck target). The
        // counterintuitive payload byte: targetName carries the CASTER ('Seraphine'),
        // never the struck creature — the full-set toEqual below IS the kill-census
        // (distinct fixture names make coincidence impossible).
        getDistanceFeet.mockReturnValue(42); // 42 <= 60: in-range; distance face is .test.js
        const casterPos = { gridX: 1, gridY: 2 };
        const targetPos = { gridX: 3, gridY: 4 };
        const seraphine = { name: 'Seraphine', currentHp: 18, maxHp: 24, position: casterPos };
        const grix = { name: 'Grix', position: targetPos };
        const bystander = { name: 'Harsk', currentHp: 22, maxHp: 22 }; // in summary, never logged
        const grixSnapshot = JSON.parse(JSON.stringify(grix)); // input purity
        const { reads, writes } = seedStore({ 'Grix|activeBuffs': bondBuff('Seraphine') });

        applyWardingBond(grix, { creatures: [seraphine, grix, bystander] }, campaignName, 9);

        await flushMicrotasks();

        // Call census: exactly ONE addEntry, arity 2 vs disk signature
        // addEntry(campaignName, entry), campaign byte in arg 0.
        expect(addEntry.mock.calls).toHaveLength(1);
        const [campaignArg, entry] = addEntry.mock.calls[0];
        expect(addEntry.mock.calls[0]).toHaveLength(2);
        expect(campaignArg).toBe(campaignName);

        // Exact key-set: no timestamp (deterministic without a fake-timer freeze),
        // no description/message/free-text field on hp_change (:75-94 disk truth).
        expect(Object.keys(entry)).toEqual(HP_KEYS);

        // Full-set payload, byte-by-byte — the family's strongest payload census.
        expect(entry).toEqual({
            type: 'hp_change',                 // entry-type key literal (:76)
            targetName: 'Seraphine',          // CASTER byte, never 'Grix' (:77)
            delta: -9,                        // -(18 - 9): signed damage (:74/:78)
            currentHp: 9,                     // post-mirror HP (:79)
            maxHp: 24,                        // from in-summary creature (NPC path :70)
            isHealing: false,               // derived delta > 0 (:87) — damage lane negative
            isUnconscious: false,           // newHp 9 > 0 (:88)
            abilityName: 'Warding Bond',    // service-owned literal (:89) — neither fixture
                                              // name shares a substring with it
        });

        // NPC lane state scoping (payload source): single buff-lookup read, zero writes
        // (caster HP mutates in place :66 — arithmetic VALUES are .damage's face).
        expect(reads).toEqual(['Grix|activeBuffs']);
        expect(writes).toEqual([]);
        expect(JSON.parse(JSON.stringify(grix))).toEqual(grixSnapshot); // target untouched

        // Real-Promise proof: after the bounded flush the floating .catch (:94) settled
        // WITHOUT firing — the rejection-console face is .errors, cited only.
        expect(consoleError.mock.calls).toEqual([]);
    });

    it('player caster hit: targetName and maxHp slots carry STORE bytes, not combatSummary decoys', async () => {
        // Kestrel is a type:'player' caster present in the summary with DECOY HP bytes
        // (77/21). The payload's maxHp must read 23 — the store's 'maxHitPoints' (:68-69)
        // — and currentHp must be 19 - 13 = 6, never a decoy arithmetic (77 - 13 = 64).
        getDistanceFeet.mockReturnValue(42);
        const staleSummaryCaster = { name: 'Kestrel', type: 'player', currentHp: 77, maxHp: 21 };
        const harsk = { name: 'Harsk' };
        const { reads, writes } = seedStore({
            'Harsk|activeBuffs': bondBuff('Kestrel'),
            'Kestrel|currentHitPoints': 19,
            'Kestrel|maxHitPoints': 23,
            'Kestrel|concentration': null, // read at :71-73; dc-stamp face is .concentration
        });

        applyWardingBond(harsk, { creatures: [staleSummaryCaster, harsk] }, campaignName, 13);

        await flushMicrotasks();

        // Read census: exactly these four store keys feed the row — the throwing fake
        // aborts on any unexpected read, and the exact array pins that every seeded key
        // WAS consulted (HP :149-151, maxHp/concentration :68-73).
        expect(reads).toEqual([
            'Harsk|activeBuffs',
            'Kestrel|currentHitPoints',
            'Kestrel|maxHitPoints',
            'Kestrel|concentration',
        ]);
        expect(writes).toEqual([['Kestrel', 'currentHitPoints', 6]]);

        expect(addEntry.mock.calls).toHaveLength(1);
        const [campaignArg, entry] = addEntry.mock.calls[0];
        expect(addEntry.mock.calls[0]).toHaveLength(2);
        expect(campaignArg).toBe(campaignName);
        // Player caster carries the canonical isPlayer stamp (source :93 — the log
        // renderer's downed copy reads it); NPC rows stay bare.
        expect(Object.keys(entry)).toEqual([...HP_KEYS, 'isPlayer']);
        expect(entry).toEqual({
            type: 'hp_change',
            targetName: 'Kestrel',          // slot = buff sourceCharacter byte (caster), :77
            delta: -13,                     // -(19 - 6): store-sourced HP, not decoy 77 (:74/:78)
            currentHp: 6,                   // 19 - 13 from the STORE (:150); decoy math gives 64
            maxHp: 23,                      // store maxHitPoints (:69); summary decoy was 21
            isHealing: false,
            isUnconscious: false,
            abilityName: 'Warding Bond',
            isPlayer: true,                 // caster type byte (player-victim stamp, :93)
        });
        expect(consoleError.mock.calls).toEqual([]); // success never fires the .catch arms
    });
});
