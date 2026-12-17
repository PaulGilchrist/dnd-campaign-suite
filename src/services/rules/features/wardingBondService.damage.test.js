// @maintained-by-ai 2026-12-12
// LANE: wardingBondService.js — the HP-arithmetic faces NO sibling owns (pruned to the
// minimum 2026-12-12): (1) NPC caster whose summary creature LACKS maxHp — the hp_change
// envelope's maxHp slot falls back to 10 (`(casterCreature.maxHp || 10)`; no sibling seeds
// a maxHp-less caster); (2) the terminal overkill mirror — clamps to 0, delta = ACTUAL
// loss, and carries the family's ONLY isUnconscious:true envelope byte (grep-verified:
// every sibling hp_change row is non-terminal); (3) the caster-already-at-0 gate — mirror
// skipped entirely, zero writes/logs. Face (3) is explicitly delegated HERE by
// applyDamage.warding-bond.test.js:15-16 ("dead-caster casterHp>0 gate —
// wardingBondService.damage.test.js").
// PRUNED 2026-12-12 — faces verified stronger elsewhere, DO NOT re-grow here:
//   Full-mirror arithmetic ("you take the SAME amount of damage", both spells.json;
//     sharedDamage === wardDamage, never /2) — .log.test.js Seraphine row pins the full
//     hp_change payload byte-for-byte (exact key-set + caster-name kill-literals);
//     .test.js gate-pass rows witness 64-6=58; applyDamage.warding-bond.test.js pins the
//     end-to-end mirror (raw 11 -> caster 5).
//   Overkill-clamp / exact-drop arithmetic rows — .edgeCases.test.js sign-convention
//     it.each ([17,5,12,-5] / [10,10,0,-10] / [10,25,0,-10]).
//   Terminal strip census on drop-to-0 — .test.js SP-125 lethal row (PRESERVED_BUFF
//     proves non-bond buffs survive the strip) + .concentration lethal row (em-dash
//     description byte).
//   Player-caster store-read paths (store beats stale summary HP; isPlayer stamp; 4-key
//     read census; write tuple; caster-absent-from-summary mirror) — .log.test.js Kestrel
//     decoy row (decoy 77/21 vs store 19/23, exact key order) + .concentration player row.
//   Success-path console-clean census — .log/.test.js/.edgeCases pin empty console behind
//     a bounded microtask flush.
// FAMILY MAP: .test.js buff gates / distance gate / SP-125 ends; .concentration dc stamp;
//   .log payload bytes; .edgeCases -0 / negative / NaN / multi-buff; .errors collaborator
//   failures. NOTE: family service-line anchors re-anchored 2026-12-17 — the
//   2026-12-15 dead-guard removal (feb9829ee) shifted applyWardingBond's tail;
//   current: clamp :60, dead-caster gate :149-151, caster read paths :145-148,
//   hp_change envelope :75-94, distance gate/end :138-143. The pre-prune .damage
//   faces delegation tangle (.damage PRUNED overkill rows ↔ .edgeCases pruned
//   sign-convention it.each — the cited table exists in neither file) stays
//   REPORTED for an ownership ruling, not re-anchored here.
// STUBS: argument-keyed STATEFUL store fake throws on unknown owner|key, wrong campaign,
//   or arity drift (get=3/set=4) — unseeded caster keys make every census non-vacuous.
//   addEntry re-seeded mockResolvedValue(undefined) per test; console.error spy restored
//   afterEach. ZERO-DICE (damage arrives pre-rolled as the wardDamage parameter); NO-CLOCK
//   (hp_change entries carry no timestamp key; the only Date.now() is the break-log stamp
//   on the terminal row — never byte-read here).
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
// Same fake shape as the sibling .concentration/.log lanes so the family behaves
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

describe('wardingBondService damage lane — maxHp-fallback envelope, terminal isUnconscious byte, dead-caster gate', () => {
    let consoleError;

    beforeEach(() => {
        // vitest 4: resetAllMocks strips implementations retained by clearAllMocks —
        // every fake is re-seeded explicitly per test (bond state never persists).
        vi.resetAllMocks();
        addEntry.mockResolvedValue(undefined);
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('NPC caster WITHOUT maxHp in combatSummary: hp_change envelope maxHp falls back to 10', () => {
        // Provenance pin: same arithmetic as the .edgeCases sign-convention row
        // (17 - 5 = 12) but the summary creature carries NO maxHp — the envelope byte
        // maxHp: 10 can only come from `(casterCreature.maxHp || 10)`, never from a
        // store read (the reads census proves the NPC lane touches no caster keys).
        getDistanceFeet.mockReturnValue(30);
        const paladin = { name: 'Paladin', currentHp: 17 }; // no maxHp — the fallback face
        const goblin = { name: 'Goblin' };
        const { reads, writes } = seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 5);

        expect(paladin.currentHp).toBe(12); // full mirror executed in place
        expect(reads).toEqual(['Goblin|activeBuffs']); // buff lookup is the ONLY store touch
        expect(writes).toEqual([]); // NPC caster mutates in place, never the store
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1]).toEqual({
            type: 'hp_change',
            targetName: 'Paladin',
            delta: -5,
            currentHp: 12,
            maxHp: 10, // fallback byte — the creature has no maxHp; nothing else was read
            isHealing: false,
            isUnconscious: false,
            abilityName: 'Warding Bond',
        });
    });

    it('terminal mirror (overkill): clamps to 0, delta is the ACTUAL loss, isUnconscious true', () => {
        // The family's ONLY pin of the terminal hp_change byte isUnconscious: true —
        // every sibling envelope row is non-terminal. 20 damage on 14 HP: newHp clamps
        // to 0 and delta is -14 (actual loss), NOT -20 (raw damage). The strip/end
        // structure itself belongs to .test.js SP-125 + .concentration — not re-grown.
        getDistanceFeet.mockReturnValue(30);
        const paladin = { name: 'Paladin', currentHp: 14, maxHp: 28 };
        const goblin = { name: 'Goblin' };
        seedStore({
            'Goblin|activeBuffs': bondBuff('Paladin'),
            'Paladin|activeBuffs': bondBuff('Paladin'), // endWardingBond strips the caster too
        });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 20);

        expect(paladin.currentHp).toBe(0);
        expect(addEntry.mock.calls[0][1]).toEqual({
            type: 'hp_change',
            targetName: 'Paladin',
            delta: -14, // ACTUAL HP lost, not the raw 20 — the clamp is honest
            currentHp: 0,
            maxHp: 28,
            isHealing: false,
            isUnconscious: true, // drop-to-0 byte — sole family pin (grep-verified)
            abilityName: 'Warding Bond',
        });
    });

    it('caster already at 0 HP: mirror skipped entirely — zero writes, zero log entries, clean console', () => {
        // Non-vacuous via census: the throwing fake proves no read past the buff lookup,
        // and no write/log/console leg exists. Explicitly delegated to this lane by
        // applyDamage.warding-bond.test.js:15-16 (dead-caster gate).
        getDistanceFeet.mockReturnValue(30);
        const paladin = { name: 'Paladin', currentHp: 0, maxHp: 10 };
        const goblin = { name: 'Goblin' };
        const { reads, writes } = seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 5);

        expect(paladin.currentHp).toBe(0);
        expect(reads).toEqual(['Goblin|activeBuffs']); // gate stopped before any caster leg
        expect(writes).toEqual([]);
        expect(addEntry).not.toHaveBeenCalled();
        expect(consoleError).not.toHaveBeenCalled(); // nothing async was ever scheduled
    });
});