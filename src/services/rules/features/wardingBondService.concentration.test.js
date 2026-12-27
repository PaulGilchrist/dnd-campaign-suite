// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:58:50
// LANE: this file owns ONLY the concentration-DC face of wardingBondService.js:
//   (1) the stamp itself — shareWardingBondDamage :95-120: guard `concentration &&
//       sharedDamage > 0` (:95), formula Math.max(10, floor(sharedDamage/2)) (:96),
//       NPC leg IN-PLACE combatSummary mutation (:118 — the object the summary holds
//       keeps its identity, combatSummary-persisted like applyDamage.js:903-911),
//       player leg clone-write setRuntimeValue(casterName,'concentration',{...conc,dc})
//       (:115-116, store-first law, fix#349 #1425 — the dc PERSISTS and BROADCASTS;
//       raw in-place store mutation must never land);
//   (2) the falsy-concentration guard (:95 — null/undefined concentration stays
//       untouched while the mirror still lands);
//   (3) the player-leg concentration store-reject loud-CATCH arm (:116, fix#352(e) —
//       a rejected write surfaces in a microtask, silent strands die; .errors owns
//       the HP-write and strip-reject arms, this is the CONCENTRATION key's arm);
//   (4) the lethal-tick face: dc stamped BEFORE the drop-to-0 end (:95-120 precede
//       :122-124) + the exact em-dash end-description byte (:28 + reason :123) —
//       delegated here by .test.js, whose own lethal row toContain-only its copy.
// PRUNED 2026-12-12 — faces verified stronger elsewhere, DO NOT re-grow here:
//   NPC-lane store census (single buff-lookup read / zero writes) — .log.test.js
//     Seraphine row + .damage.test.js + .edgeCases.test.js (and the throwing fake
//     makes any unexpected store READ abort every row family-wide anyway);
//   hp_change envelope / delta / entry-type census — .log.test.js (full payload
//     bytes), .damage.test.js (maxHp fallback, isUnconscious + sign-convention
//     terminal row), .test.js SP-125 lethal row (drop-to-0 strip census — the
//     former .edgeCases sign-convention it.each was pruned 2026-12-12);
//   player-lane 4-key read census — .log.test.js Kestrel row (identical order,
//     decoy-HP fixture); the 0-concentration seed row — same truthiness branch as
//     the null/undefined rows at the :95 `concentration &&` guard;
//   lethal strip census / read order / [hp_change, ability_use] entry order /
//     drop-to-0 trigger byte — .test.js SP-125 lethal row (stronger PRESERVED_BUFF
//     fixture proves non-bond buffs survive the strip).
// Sibling lanes (verified by header scan, current source anchors): .test.js buff
//   gates :128-133 + distance gate/end :138-143 + SP-125 end envelopes; .damage
//   HP arithmetic / maxHp fallback / dead-caster gate; .log settled payload bytes;
//   .edgeCases -0 artifact / #1427 refuse arms / multi-buff;
//   .errors addEntry-rejection + HP-write/strip store-reject arms.
// DISK TEXT (both rulesets): public/data/spells.json + public/data/2024/spells.json
//   'Warding Bond' — concentration: false, duration '1 hour', "each time it takes
//   damage, you take the same amount of damage": the FULL mirror is the disk-RAW
//   byte (.damage/.log/.edgeCases pin it); the floor(dmg/2) DC stamped here is the
//   concentration-save-DC house seam on the caster's OTHER concentration.
// NO-CLOCK POLICY: zero timers / Date.now() gates here — the '1 hour' disk duration
//   is combat-scoped per policy and never counted down; the service's only Date.now()
//   is the endWardingBond break-log stamp (:29), owned by .test.js/.errors rows (this
//   file locates the end entry by type, never reads its timestamp).
// STUBS: argument-keyed STATEFUL store fake throws on unknown owner|key, wrong
//   campaign, arity drift (get=3/set=4); writeOverrides inject REAL Promise
//   rejections for the loud-CATCH arm; console.error spy restored afterEach;
//   vi.resetAllMocks + explicit re-seed per test (#1312). rangeCheck.js deliberately
//   REAL (family standard): isDistanceInRange(null) is lenient at rangeCheck.js:45.
// ZERO-DICE: damage arrives pre-rolled as the wardDamage parameter — no RNG here.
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

// Argument-keyed STATEFUL store fake. Throws on unknown owner|key, wrong campaign,
// or arity drift at this service's call sites (getRuntimeValue/3, setRuntimeValue/4).
// getRuntimeValue returns the LIVE stored reference — production useRuntimeState.js
// does the same, which is what lets the NPC leg mutate concentration in place
// without a write-back (:118).
function seedStore(initial, writeOverrides = {}) {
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
        const override = writeOverrides[`${owner}|${key}`];
        if (override) return override(); // REAL-PROMISE inject: awaited by the service's fix#352(e) loud-CATCH arm
        data.set(`${owner}|${key}`, value);
    });
    return { reads, writes, data };
}

function bondBuff(casterName) {
    return [{ effect: 'warding_bond', sourceCharacter: casterName }];
}

function withinRange30() {
    getDistanceFeet.mockReturnValue(30);
}

describe('wardingBondService concentration DC stamp (:95-120, fix#349 store-first + fix#352(e) reject arm)', () => {
    let consoleError;

    beforeEach(() => {
        // vitest 4: resetAllMocks strips implementations retained by clearAllMocks —
        // every fake below is re-seeded explicitly per test (bond state never persists).
        vi.resetAllMocks();
        addEntry.mockResolvedValue(undefined);
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    // NPC caster riding inside combatSummary: concentration is read from — and
    // mutated on — the caster creature object (:73, :118), never the store. High HP
    // keeps every row non-terminal so endWardingBond stays out. Each row pins a
    // different clause of the :95-96 guard+formula; the zero-write pin proves the
    // in-place mutation is the NPC leg's ONLY persist; the damage-arithmetic and
    // full store-census faces belong to .damage/.log/.edgeCases (the throwing fake
    // aborts any row whose code path touches an unseeded store key).
    it.each([
        // dmg, seeded dc, expected dc, why
        [0, 15, 15, 'sharedDamage > 0 guard (:95) blocks the stamp'],
        [5, 15, 10, 'clamped to 10, OVERWRITING the higher seed dc — Math.max is against 10, not the existing dc'],
        [25, 15, 12, 'odd half floored: floor(25/2) = 12 (disk text silent on dc; floor byte is the pin)'],
        [100, 10, 50, 'no cap — computed half may EXCEED the existing dc (no min-against-seed)'],
    ])('after %i shared damage: dc %i -> %i (%s)', (dmg, seedDc, expectedDc) => {
        withinRange30();
        const conc = { dc: seedDc };
        const paladin = { name: 'Paladin', currentHp: 999, maxHp: 999, concentration: conc };
        const goblin = { name: 'Goblin' };
        const { writes } = seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, dmg);

        expect(paladin.concentration).toBe(conc); // same object mutated in place — no replacement, no store leg
        expect(conc.dc).toBe(expectedDc);
        expect(writes).toEqual([]); // the NPC leg never writes the store — in-place IS the persist
    });

    // The :95 `concentration &&` guard: a falsy concentration object is skipped —
    // no stamp, no crash — while the mirror itself still lands (the 0-seed shape
    // is the same truthiness branch, pruned). Store census is .log/.edgeCases's face.
    it('falsy concentration (null/undefined) is untouched while the mirror still lands', () => {
        withinRange30();
        const goblin = { name: 'Goblin' };

        for (const seed of [null, undefined]) {
            const paladin = { name: 'Paladin', currentHp: 999, maxHp: 999, concentration: seed };
            seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });

            applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 5);

            expect(paladin.concentration, `seed ${String(seed)}`).toBe(seed);
            expect(paladin.currentHp, `seed ${String(seed)}`).toBe(994); // mirror ran; only the stamp skipped
        }
    });

    // fix#349 #1425 dc-write-goes-through-store arm — RETIRES the old QUIRK PIN
    // ('stamps dc on the LIVE store concentration object and never writes the key
    // back'): the player leg now clone-writes { ...concentration, dc } through
    // setRuntimeValue (store-first law, the sleetStormHandler.js idiom cited at
    // :98-101), so the dc PERSISTS and BROADCASTS. The live seeded object must stay
    // untouched — raw in-place store mutation alone must never land. The caster is
    // ABSENT from combatSummary -> casterIsPlayer via the `!casterCreature` clause
    // (:148; .log's Kestrel row covers the type:'player' clause); null distance
    // stays in range (real rangeCheck.js:45 leniency).
    it('player caster: dc write goes through the store as a clone — setRuntimeValue(concentration) carries the new dc, live object untouched', () => {
        withinRange30();
        const goblin = { name: 'Goblin' };
        const conc = { dc: 15 };
        const { writes } = seedStore({
            'Goblin|activeBuffs': bondBuff('Paladin'),
            'Paladin|currentHitPoints': 100,
            'Paladin|maxHitPoints': 200,
            'Paladin|concentration': conc,
        });

        applyWardingBond(goblin, { creatures: [goblin] }, campaignName, 45);

        expect(conc.dc).toBe(15); // LIVE store object NEVER mutated in place
        // Writes: currentHitPoints (:63) then the concentration clone carrying
        // dc = floor(45/2) = 22 — the pre-fix silent-drift byte (no write-back) is
        // dead; the key now persists with the full concentration shape.
        expect(writes).toEqual([
            ['Paladin', 'currentHitPoints', 55],
            ['Paladin', 'concentration', { dc: 22 }],
        ]);
    });

    // fix#352(e) arm: the player-leg concentration write (:115-116) is
    // fire-and-forget RETAINED (fix#349(d)) but carries a loud-CATCH — a rejected
    // store write surfaces in a microtask, silent strands die.
    it('store-reject arm: rejected concentration write logs loudly, never strands silent (fix#352(e))', async () => {
        withinRange30();
        const goblin = { name: 'Goblin' };
        const conc = { dc: 15 };
        const errC = new Error('concentration store down');
        const { writes, data } = seedStore(
            {
                'Goblin|activeBuffs': bondBuff('Paladin'),
                'Paladin|currentHitPoints': 100,
                'Paladin|maxHitPoints': 200,
                'Paladin|concentration': conc,
            },
            { 'Paladin|concentration': () => Promise.reject(errC) },
        );

        applyWardingBond(goblin, { creatures: [goblin] }, campaignName, 45);

        // Sync census: both write ATTEMPTS recorded; a REAL Promise rejects only in
        // a microtask, so the shared console spy is still clean here.
        expect(writes).toEqual([
            ['Paladin', 'currentHitPoints', 55],
            ['Paladin', 'concentration', { dc: 22 }],
        ]);
        expect(consoleError.mock.calls).toEqual([]);

        for (let i = 0; i < 10; i++) await Promise.resolve(); // bounded flush (#1401 form)
        expect(consoleError.mock.calls).toEqual([['[wardingBond] caster concentration store reject:', errC]]);
        expect(consoleError.mock.calls[0][1]).toBe(errC); // identical instance #1385
        expect(data.get('Paladin|concentration')).toBe(conc); // stranded honesty: the new dc lives only in the refused copy
    });

    // The lethal face this lane owns: the dc stamp still lands on the killing blow
    // (:95-120 run BEFORE the drop-to-0 end at :122-124), and the exact em-dash
    // end-description byte delegated here by .test.js. The end entry is located by
    // TYPE — the [hp_change, ability_use] order census and the strip tuples are
    // .test.js SP-125's face, not re-grown.
    it('lethal mirror damage still stamps dc, and the end entry carries the exact em-dash description', () => {
        withinRange30();
        const conc = { dc: 15 };
        const paladin = { name: 'Paladin', currentHp: 3, maxHp: 10, concentration: conc };
        const goblin = { name: 'Goblin' };
        seedStore({
            'Goblin|activeBuffs': bondBuff('Paladin'),
            'Paladin|activeBuffs': bondBuff('Paladin'), // endWardingBond strips the caster too
        });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 25);

        expect(conc.dc).toBe(12); // floor(25/2) — stamped even though the bond ends this tick
        const endEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use');
        expect(endEntry).toBeDefined(); // the end ran at all (trigger bytes are .test.js's face)
        expect(endEntry.description).toBe(
            'Warding Bond ends — Paladin dropped to 0 hit points.' // em dash byte-exact (:28 + reason :123)
        );
    });
});