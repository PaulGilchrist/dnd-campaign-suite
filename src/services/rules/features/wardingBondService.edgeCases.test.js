// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: this .edgeCases file owns ONLY the three #1425/#1426/#1427 byte families
// (re-trimmed 2026-12-12 to the minimum strong set — see PRUNED below):
//   1) Zero-shape delta artifact + zero-swallow duty: zero-shaped damage still WRITES
//      (NPC caster mutates in place) and still EMITS the hp_change entry carrying
//      delta -0 — Object.is is the explicit discriminator for that byte; the
//      renderer's fourth arm (LogHpHealingEntry 'No HP Change') decides DISPLAY, the
//      service must still emit. Input 0 and input -0 take the IDENTICAL path (-0 < 0
//      is false at the gate; the artifact is minted by the -(oldHp - newHp) math at
//      :74, not by the input), so ONE row pins the family.
//   2) #1427 refuse verdict (gates at shareWardingBondDamage :47-54): non-finite
//      wardDamage and negative wardDamage -> LOUD console.error + ZERO writes, ZERO
//      logs, caster intact — both caster lanes witnessed (NPC in-place :66, player
//      store :63). RAW (both rulesets' spells.json): "each time it takes damage, you
//      take the same amount of damage" — the bond mirrors DAMAGE, never heals; the
//      pre-fix bytes (uncapped heal past maxHp, NaN poison, silent string folds) are
//      now structurally impossible. Producer census: sole caller applyDamage.js
//      dispatches only under wardDamage > 0 — invalid arrivals are upstream
//      programming errors, so refuse loud, never clamp-fold.
//   3) Multi-buff first-match (:130 find + :131 guard): array order ALONE decides the
//      winner — swap the order, the winner flips (both caster lanes witnessed); a
//      leading warding_bond lacking sourceCharacter shadow-blocks every valid bond
//      behind it (QUIRK, honest pin — report-only).
// RE-TRIMMED 2026-12-25 (marker refresh — no behavioral rows added or removed):
//   Negative-damage NPC + player rows CONSOLIDATED into ONE lane-parameterized table
//     (same `wardDamage < 0` gate branch; the player row GAINED the message
//     discriminator it lacked). Stale DEAD-CODE CITE removed: the second
//     isDistanceInRange guard it cited no longer exists in the source (.test.js:25
//     records its removal). Stale line cites fixed (applyDamage producer gate is
//     :1382 -> dispatch :1300; player HP lookup is :146-148).
// PRUNED 2026-12-12 (covered stronger elsewhere — DO NOT re-grow):
//   Sign-convention it.each ([17,5,12,-5]/[10,10,0,-10]/[10,25,0,-10]): the ordinary
//     mirror's delta -5 + isHealing:false is pinned in the .damage maxHp-fallback
//     full envelope; the terminal clamp's delta = ACTUAL loss + isUnconscious:true in
//     the .damage terminal row; the drop-to-0 strip census + entry order in the
//     .test.js SP-125 lethal row; player payload bytes in .log. The
//     isHealing === (delta > 0) formula mirror was tautological (source :87 computes
//     exactly that). The two terminal rows also contradicted this lane's NO-CLOCK
//     claim (they execute endWardingBond's Date.now() break log). LEDGER NOTE: the
//     .damage.test.js:17-18 header still delegates the overkill/exact-drop rows HERE
//     — orchestrator to re-anchor that citation (reported, not edited).
//   -0-INPUT row — behaviorally identical to the 0 row (same gate branch, same math,
//     same -0 delta out).
//   [5,-3] negative row — same `wardDamage < 0` branch as the landmark [5,-10].
//   Remaining invalid-input shapes (undefined/Infinity/'three') — same non-finite
//     gate branch as the three kept rows, which are the shapes that discriminate the
//     strict Number.isFinite gate against its plausible weakenings (typeof-only lets
//     NaN through; global isFinite() coerces null to 0; pre-coerced Number() folds
//     '5' into real mirrored damage).
//   The Object.is(5-5,-0) control + HP_KEYS key-set line — a language fact /
//     subsumed by the full-set toEqual (a stray timestamp key would fail it).
// Sibling lanes (verified by header scan, NEVER re-grown here):
//   .test.js        — buff-lookup gates :128-133 (single-buff no-source row included),
//                     distance gate/end :138-143, SP-125 end envelopes + lethal strip
//   .damage.test.js — maxHp-fallback envelope, terminal isUnconscious + actual-loss
//                     delta, dead-caster gate (:149-151)
//   .concentration  — dc stamp :95-120, lethal-end em-dash byte, player clone-write
//   .log            — hp_change payload/message bytes field-by-field (both caster lanes)
//   .errors         — collaborator failure arms ('[wardingBond] Error:' etc.)
// NO-CLOCK: zero timers, zero Date.now() gates. Every VALID row here is non-terminal
// (newHp > 0) and every INVALID row dies at the gate before any write, so
// endWardingBond (:6-31 — the service's only Date.now(), break-log stamp :29) never
// executes in this lane; hp_change envelopes carry no timestamp key, so full-set
// toEqual is deterministic with no fake-timer freeze.
// ZERO-DICE: damage arrives pre-rolled as the wardDamage parameter; no RNG here.
// STANDARDS: argument-keyed STATEFUL store fake throws on unknown owner|key, wrong
// campaign, arity drift (get=3/set=4); read-order + write-budget exact censuses;
// full-set envelopes; vi.resetAllMocks + explicit re-seed per test; console.error spy
// restored afterEach; no bare toHaveBeenCalled()/objectContaining on mutation claims.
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
// Same fake shape as the sibling .damage/.concentration lanes so the family behaves
// identically under audit. Unseeded loser-caster keys make "only the winner is read"
// non-vacuous: production reading them THROWS here.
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

function npcCaster(name, hp, maxHp) {
    const caster = { name, type: 'npc', currentHp: hp };
    if (maxHp !== undefined) caster.maxHp = maxHp;
    return caster;
}

describe('wardingBondService edge cases — -0 delta artifact, invalid-wardDamage refuse gates, multi-buff first-match', () => {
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

    it('zero damage is not swallowed: caster HP still written, hp_change still emitted with delta -0', () => {
        // Zero passes the #1427 gate (Number.isFinite true, dmg < 0 false) and coerces
        // to +0 in the HP math (Math.max(0, 17-0)=17) while the delta byte minted the
        // -0 artifact at :74. 0-swallow verdict: NOT swallowed — the entry still emits
        // (the renderer decides neutral 'No HP Change' display, never the service).
        getDistanceFeet.mockReturnValue(30);
        const paladin = npcCaster('Paladin', 17, 20); // distinct from result 17-vs-10
        const goblin = { name: 'Goblin' };
        const { reads, writes } = seedStore({
            'Goblin|activeBuffs': [{ effect: 'warding_bond', sourceCharacter: 'Paladin' }],
        });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, 0);

        expect(paladin.currentHp).toBe(17); // value pin (NaN poison would fail here)
        expect(reads).toEqual(['Goblin|activeBuffs']); // NPC lane: single store read
        expect(writes).toEqual([]); // NPC caster mutates in place, never the store
        expect(addEntry).toHaveBeenCalledTimes(1);
        const entry = addEntry.mock.calls[0][1];
        expect(Object.is(entry.delta, -0)).toBe(true); // THE -0 artifact byte, explicit discriminator
        // Full-set envelope — exact key-set (NO timestamp key, so toEqual is
        // deterministic with no fake-timer freeze):
        expect(entry).toEqual({
            type: 'hp_change',
            targetName: 'Paladin',
            delta: -0,
            currentHp: 17,
            maxHp: 20,
            isHealing: false, // sign-derived: -0 > 0 is false (source :87)
            isUnconscious: false,
            abilityName: 'Warding Bond',
        });
        expect(consoleError).not.toHaveBeenCalled();
    });

    it.each([
        // #1427(c) LOUD-REFUSE rows (fix#5 refuse-shape in the damage executor :47-50):
        // non-finite wardDamage no longer poisons HP/stores with NaN — share-ward
        // returns with ZERO writes and ZERO logs, after nothing but the read-only buff
        // lookup. The three kept shapes discriminate the strict Number.isFinite gate
        // against its plausible weakenings: NaN (typeof-only gates let it through),
        // null (global isFinite() coerces it to 0 into a -0 artifact entry — fix#39
        // strict-presence-before-coercion), '5' (pre-coerced Number() would silently
        // fold a string into real mirrored damage).
        ['NaN', NaN],
        ['null', null],
        ['numeric string', '5'],
    ])('invalid wardDamage %# (%s): loud refuse — no write, no log, caster intact', (_label, dmg) => {
        getDistanceFeet.mockReturnValue(30);
        const paladin = npcCaster('Paladin', 17, 20);
        const goblin = { name: 'Goblin' };
        const { reads, writes } = seedStore({
            'Goblin|activeBuffs': [{ effect: 'warding_bond', sourceCharacter: 'Paladin' }],
        });

        applyWardingBond(goblin, { creatures: [paladin, goblin] }, campaignName, dmg);

        expect(paladin.currentHp).toBe(17); // untouched — NaN poison impossible now
        expect(reads).toEqual(['Goblin|activeBuffs']); // read-only lookup; executor gate precedes every write
        expect(writes).toEqual([]);
        expect(addEntry).not.toHaveBeenCalled(); // no NaN-carrying envelope
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(String(consoleError.mock.calls[0][0])).toContain('non-finite'); // branch discriminator
    });

    it.each([
        // Landmark pre-fix byte (now structurally impossible): 5 HP / -10 damage HEALED
        // the caster UNCAPPED to 15 on a maxHp-10 caster and logged POSITIVE delta with
        // isHealing:false. Post-fix the `wardDamage < 0` gate (:51-54) refuses before
        // any math — RAW (both rulesets) mirrors DAMAGE, never heals. Producer census:
        // applyDamage dispatches only wardDamage > 0 (:1382 -> :1300), so negatives are
        // upstream errors. ONE gate branch, BOTH caster lanes witnessed: NPC keeps its
        // in-place HP byte; the player lane proves the read-only HP lookup (:146-148)
        // precedes the gate by design and the store is NEVER written (pre-fix store
        // byte ['Wizard','currentHitPoints',15] impossible).
        {
            label: 'NPC caster: in-place HP untouched, bond intact',
            lane: 'npc',
        },
        {
            label: 'player caster: store stays clean — no uncapped heal write',
            lane: 'player',
        },
    ])('negative damage (NEVER heals) — $label', ({ lane }) => {
        getDistanceFeet.mockReturnValue(30);
        const caster = lane === 'npc' ? npcCaster('Paladin', 5, 10) : { name: 'Wizard', type: 'player' };
        const goblin = { name: 'Goblin' };
        const seed = { 'Goblin|activeBuffs': [{ effect: 'warding_bond', sourceCharacter: caster.name }] };
        const expectedReads = ['Goblin|activeBuffs'];
        if (lane === 'player') {
            seed['Wizard|currentHitPoints'] = 5;
            expectedReads.push('Wizard|currentHitPoints'); // read-only lookup; gate stops right after
        }
        const { data, reads, writes } = seedStore(seed);

        applyWardingBond(goblin, { creatures: [caster, goblin] }, campaignName, -10);

        const hpAfter = lane === 'npc' ? caster.currentHp : data.get('Wizard|currentHitPoints');
        expect(hpAfter).toBe(5); // no heal byte (pre-fix captured 15 > maxHp 10)
        expect(reads).toEqual(expectedReads);
        expect(writes).toEqual([]); // no buff strips, no HP writes — bond survives intact
        expect(addEntry).not.toHaveBeenCalled(); // contradiction entry cannot exist
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(String(consoleError.mock.calls[0][0])).toContain('negative damage is not damage'); // branch discriminator
    });

    it.each([
        // Selection census (:130 Array.prototype.find + :131 guard): array order alone
        // decides the winner — no canonical key, no tie-break. Wizard is typed 'player'
        // only to make the bytes discriminable: Paladin wins as in-place NPC mutation,
        // Wizard wins as an exact store-write tuple.
        {
            label: 'Paladin listed first wins (in-place NPC mutation)',
            winner: 'Paladin',
            buffs: () => [
                { effect: 'shield' },
                { effect: 'warding_bond', sourceCharacter: 'Paladin' },
                { effect: 'warding_bond', sourceCharacter: 'Wizard' },
            ],
        },
        {
            label: 'swapped array order flips the winner (store write census)',
            winner: 'Wizard',
            buffs: () => [
                { effect: 'shield' },
                { effect: 'warding_bond', sourceCharacter: 'Wizard' },
                { effect: 'warding_bond', sourceCharacter: 'Paladin' },
            ],
        },
        {
            label: 'leading warding_bond WITHOUT sourceCharacter shadow-blocks the valid bond behind it',
            winner: null, // :131 !sourceCharacter -> whole apply returns
            buffs: () => [
                { effect: 'warding_bond' },
                { effect: 'warding_bond', sourceCharacter: 'Paladin' },
            ],
        },
    ])('multi-buff first-match — $label', ({ buffs, winner }) => {
        getDistanceFeet.mockReturnValue(30);
        const paladin = npcCaster('Paladin', 20, 20);
        const wizard = { name: 'Wizard', type: 'player' };
        const goblin = { name: 'Goblin' };
        // Loser-caster store keys deliberately UNSEEDED: the fake throws if production
        // crosses the first-match shadow. Blocked row reads nothing past the lookup.
        const seed = { 'Goblin|activeBuffs': buffs() };
        if (winner === 'Wizard') {
            seed['Wizard|currentHitPoints'] = 20;
            seed['Wizard|maxHitPoints'] = 30;
            seed['Wizard|concentration'] = null; // read at :71-73; dc-stamp face is .concentration
        }
        const { reads, writes } = seedStore(seed);

        applyWardingBond(goblin, { creatures: [paladin, wizard, goblin] }, campaignName, 5);

        if (winner === null) {
            // :130 find locks onto the malformed first entry; :131 aborts the WHOLE
            // apply — the valid second bond never fires (QUIRK, report-only).
            expect(reads).toEqual(['Goblin|activeBuffs']);
            expect(writes).toEqual([]);
            expect(paladin.currentHp).toBe(20); // untouched bystander
            expect(addEntry).not.toHaveBeenCalled();
        } else if (winner === 'Wizard') {
            // Swapped order: Wizard (player path) takes the full 5 mirror via store.
            expect(paladin.currentHp).toBe(20); // loser bystander untouched
            expect(reads).toEqual([
                'Goblin|activeBuffs',
                'Wizard|currentHitPoints',
                'Wizard|maxHitPoints',
                'Wizard|concentration',
            ]);
            expect(writes).toEqual([['Wizard', 'currentHitPoints', 15]]); // store tuple byte
            expect(addEntry).toHaveBeenCalledTimes(1);
            const entry = addEntry.mock.calls[0][1];
            expect(entry.targetName).toBe('Wizard');
            expect(entry.delta).toBe(-5); // full mirror, winner is the caster
            expect(entry.currentHp).toBe(15);
        } else {
            // Original order: first-match entry is {shield-skipped, Paladin}.
            expect(paladin.currentHp).toBe(15); // winner byte
            expect(reads).toEqual(['Goblin|activeBuffs']); // loser store never touched
            expect(writes).toEqual([]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            const entry = addEntry.mock.calls[0][1];
            expect(entry.targetName).toBe('Paladin');
            expect(entry.delta).toBe(-5);
            expect(entry.currentHp).toBe(15);
        }
        expect(consoleError).not.toHaveBeenCalled();
    });
});