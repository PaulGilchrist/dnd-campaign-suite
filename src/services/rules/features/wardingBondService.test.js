// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: base face of the wardingBondService family — owns (a) the buff-lookup gate
// BLOCK census (source :128-133: every input shape that must stop before any distance,
// damage, write, or log), (b) the distance gate boundary (:138-143: 60 ft stays bonded,
// 61 ft ends; null-distance leniency is INTENTIONAL — :139 comment + rangeCheck.js
// `dist == null || dist <= rangeFt`), and (c) the SP-125 end envelopes (separation-end
// description bytes + lethal-end trigger/entry-order/strip census — bond ends ONLY via
// those two explicit triggers, no turn-start/clock strip).
// TRIMMED 2026-12-25 (12 -> 8 rows; branch coverage unchanged, duplicate instances cut):
//   gate rows 7 -> 4: 'empty array' + 'other effects only' + the space-separator decoy
//     all ride the SAME :130 find-miss branch as the kept near-miss decoy, which is
//     strictly stronger — its valid sourceCharacter also catches any-effect /
//     case-insensitive predicate weakening that a plain miss row cannot (a miss row
//     passes even if the predicate ignored effect entirely, because :131's source
//     clauses would still block). Kept rows now map 1:1 to guard branches: :129
//     Array.isArray-false (null), :130 exact effect match, :131 missing-source clause,
//     :131 self-sourced clause.
//   distance rows 3 -> 2: dropped 'both-unpositioned' — behaviorally identical to the
//     target-absent null row (both reach :140 with distance null and the bond holds;
//     the REAL getDistanceFeet also answers null for missing positions, so the
//     call-vs-never-called census there is internal wiring, not behavior). KEPT
//     target-absent: it is the ONLY row that catches :138 ternary-guard removal
//     (absent creature -> native TypeError across the sync-void boundary).
// Sibling faces, cited never re-grown here:
//   .damage        — HP arithmetic, maxHp fallback, dead-caster (casterHp>0) gate
//   .concentration — dc stamp values, exact lethal em-dash description byte
//   .log           — settled hp_change payload bytes
//   .errors        — rejection console arms, native synchronous-throw propagation
//   .edgeCases     — '-0' delta artifact, invalid-wardDamage refuse gates, multi-buff
//                    first-match/swap census (gate rows here are SINGLE-buff)
// STUBS: argument-keyed STATEFUL store fake throws on unknown owner|key, wrong campaign,
// arity drift — unseeded caster keys make gate-BLOCK rows non-vacuous (any read past
// :128 throws). addEntry is a plain vi.fn() re-seeded mockResolvedValue(undefined) per
// test (vitest clearAllMocks RETAINS implementations). rangeCheck.js is deliberately
// UNMOCKED (real comparator is the family standard); only getDistanceFeet is mocked.
// NO-CLOCK: the only timer is vi.useFakeTimers on the separation-end row to freeze the
// Date.now() log stamp (benign determinism); the lethal row asserts a typeof sentinel.
// SOURCE QUIRKS (report-only, no in-lane rows): :150 passes combatSummary to
// shareWardingBondDamage whose :33 destructure ignores it (dead parameter). The
// former dead second isDistanceInRange guard was REMOVED from the source
// 2026-12-15 (feb9829ee); its false domain had been consumed at :140.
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

// rangeCheck.js deliberately UNMOCKED — real isDistanceInRange is the family standard
// (lenient null). Only getDistanceFeet is mocked, as every sibling does.
vi.mock('../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
}));

const campaignName = 'TestCampaign';

// LANE-DISTINCT FIXTURES (siblings consumed the usual names/numbers): caster Thessa
// 64/80, mirror damage 6, boundary 60/61, target Grul, bystander Nyssa 12/12, lethal
// pair 4/9, preserved-buff byte 'aegis_mark'.
const CASTER = 'Thessa';
const TARGET = 'Grul';
const PRESERVED_BUFF = { effect: 'aegis_mark', sourceCharacter: CASTER };

// Argument-keyed STATEFUL store fake. Throws on unknown owner|key, wrong campaign,
// arity drift at this service's call sites (getRuntimeValue/3, setRuntimeValue/4).
// Unseeded caster keys make "the gate stopped before the caster was ever read"
// non-vacuous: any leak PAST :128 THROWS here.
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
// around fire-and-forget store/log calls are async. 10 fixed ticks, no timers.
const flushMicrotasks = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('wardingBondService base lane — buff-lookup gates (:128-133) block before any distance, damage, write, or log', () => {
    let consoleError;

    beforeEach(() => {
        // vitest: resetAllMocks strips implementations retained by clearAllMocks —
        // every fake is re-seeded explicitly per test.
        vi.resetAllMocks();
        addEntry.mockResolvedValue(undefined); // REAL Promise — floating .catch settles
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    // Every row must BLOCK at :128-133: the throwing store fake proves the target buff
    // lookup is the ONLY read ever attempted (caster keys unseeded — any leak throws),
    // getDistanceFeet is never reached, zero writes, zero log entries, clean console.
    // Rows map 1:1 to guard branches: :129 Array.isArray (null = production store miss),
    // :130 exact effect match — the near-miss decoy CARRIES a valid sourceCharacter so
    // it also fails any-effect/case-insensitive predicate weakening (a plain miss row
    // would pass those, blocked downstream by :131 instead), :131 both clauses
    // (missing sourceCharacter, self-sourced). SINGLE-buff shapes only — the multi-buff
    // first-match/swap census is .edgeCases and is deliberately not duplicated here.
    it.each([
        // label, buffs value at 'Grul|activeBuffs'
        ['store miss returns null (production useRuntimeState silent-null)', null],
        ['near-miss latch decoy with a valid source: exact effect match, not case-insensitive or any-effect', [{ effect: 'WARDING_BOND', sourceCharacter: CASTER }]],
        ['bond without sourceCharacter', [{ effect: 'warding_bond' }]],
        ['self-sourced bond (source === struck creature)', [{ effect: 'warding_bond', sourceCharacter: TARGET }]],
    ])('gate BLOCKS on %s', (_label, buffs) => {
        // Distance pre-seeded: if the gate leaked, getDistanceFeet WOULD return 47 and
        // the mirror WOULD fire — the exact censuses below catch any such leak.
        getDistanceFeet.mockReturnValue(47);
        const thessa = { name: CASTER, currentHp: 64, maxHp: 80, position: { x: 1, y: 1 } };
        const grul = { name: TARGET, position: { x: 2, y: 1 } };
        const { reads, writes } = seedStore({ [`${TARGET}|activeBuffs`]: buffs });

        applyWardingBond(grul, { creatures: [thessa, grul] }, campaignName, 6);

        expect(reads).toEqual(['Grul|activeBuffs']);
        expect(getDistanceFeet.mock.calls).toEqual([]);
        expect(writes).toEqual([]);
        expect(thessa.currentHp).toBe(64); // mirror never fired
        expect(addEntry.mock.calls).toEqual([]);
        expect(consoleError.mock.calls).toEqual([]);
    });
});

describe('wardingBondService base lane — distance gate (:138-143): bond HOLDS on the 60-ft boundary and on lenient null distance', () => {
    let consoleError;

    beforeEach(() => {
        vi.resetAllMocks();
        addEntry.mockResolvedValue(undefined);
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    // Null distance is INTENTIONAL leniency (source :139 comment; rangeCheck.js
    // `dist == null || dist <= rangeFt`). Rows: the EXACT in-side boundary 60 via the
    // REAL comparator (out-side 61 is pinned in the end describe below — it
    // discriminates <= from <), and the null path via the :138 `casterCreature &&
    // targetCreature` short-circuit — target absent from the summary, so getDistanceFeet
    // is NEVER called. 60 is the in-side of the boundary; the former 'both-unpositioned'
    // row was trimmed 2026-12-25 (same :140 null outcome; call census is internal
    // wiring — see header). Arithmetic VALUES are .damage's face — the 58 byte here is
    // only the gate-pass witness.
    it.each([
        ['EXACT boundary 60 ft stays bonded (in-side, real :138-143 + rangeCheck leniency)', 60, 'measured'],
        ['null distance — target absent from summary: :138 short-circuit, feet never called', null, 'target-absent'],
    ])('gate PASSES at %s — bond buffs survive, zero strips (SP-125 no premature end)', async (_label, feet, shape) => {
        getDistanceFeet.mockReturnValue(feet);
        const thessa = { name: CASTER, currentHp: 64, maxHp: 80 };
        const grul = { name: TARGET };
        if (shape === 'measured') {
            thessa.position = { x: 1, y: 1 };
            grul.position = { x: 2, y: 1 };
        }
        const bystander = { name: 'Nyssa', currentHp: 12, maxHp: 12 };
        const grulSnapshot = JSON.parse(JSON.stringify(grul)); // input purity
        const creatures = shape === 'target-absent'
            ? [thessa, bystander] // grul absent -> targetCreature undefined -> null dist
            : [thessa, grul, bystander];
        const { reads, writes } = seedStore({ [`${TARGET}|activeBuffs`]: bondBuff(CASTER) });

        applyWardingBond(grul, { creatures }, campaignName, 6);

        await flushMicrotasks(); // REAL settled Promise — .catch never fires

        if (shape === 'measured') {
            expect(getDistanceFeet.mock.calls).toEqual([[thessa.position, grul.position]]);
        } else {
            expect(getDistanceFeet.mock.calls).toEqual([]);
        }
        expect(thessa.currentHp).toBe(58); // gate passed -> FULL mirror executed
        expect(JSON.parse(JSON.stringify(grul))).toEqual(grulSnapshot);
        expect(bystander.currentHp).toBe(12); // survivor scoping — mirror hits caster only
        // SP-125 negative witness: a held bond strips NOTHING.
        expect(reads).toEqual(['Grul|activeBuffs']);
        expect(writes).toEqual([]);
        // Exactly ONE entry and it is NOT an end entry; payload bytes are .log's face.
        expect(addEntry.mock.calls).toHaveLength(1);
        expect(addEntry.mock.calls[0]).toHaveLength(2);
        expect(addEntry.mock.calls[0][0]).toBe(campaignName);
        expect(addEntry.mock.calls.map(c => c[1].type)).toEqual(['hp_change']);
        expect(consoleError.mock.calls).toEqual([]); // success never fires the .catch arms
    });
});

describe('wardingBondService base lane — bond ENDS (:140-142 separation, :122-124 lethal) — SP-125 end envelopes', () => {
    let consoleError;

    beforeEach(() => {
        vi.resetAllMocks();
        addEntry.mockResolvedValue(undefined);
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
        vi.useRealTimers();
    });

    it('EXACT boundary out-side: 61 ft ends the bond — no mirror damage, full-set ability_use envelope byte-pinned under a frozen clock, both strip tuples land preserving other buffs', async () => {
        // Real (unmocked) rangeCheck.js comparator: isDistanceInRange(61, 60) === false
        // consumes :140 -> endWardingBond(:141) -> return; caster HP must be untouched.
        // Fake clock freezes the :29 Date.now() stamp for byte determinism (benign);
        // the lethal trigger's em-dash description is .concentration's face.
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-21T12:34:56Z'));
        getDistanceFeet.mockReturnValue(61);
        const thessa = { name: CASTER, currentHp: 64, maxHp: 80, position: { x: 0, y: 0 } };
        const grul = { name: TARGET, position: { x: 5, y: 1 } };
        const { reads, writes } = seedStore({
            [`${TARGET}|activeBuffs`]: [...bondBuff(CASTER), PRESERVED_BUFF],
            [`${CASTER}|activeBuffs`]: bondBuff(CASTER),
        });

        applyWardingBond(grul, { creatures: [thessa, grul] }, campaignName, 6);

        await flushMicrotasks();

        expect(getDistanceFeet.mock.calls).toEqual([[thessa.position, grul.position]]);
        expect(thessa.currentHp).toBe(64); // NO mirror damage — the bond ended instead (:142)

        // Read order :128 -> endWardingBond(:7 -> :20) — exact census.
        expect(reads).toEqual([
            'Grul|activeBuffs',
            'Grul|activeBuffs',
            'Thessa|activeBuffs',
        ]);
        // Strip tuples (:18/:22): bond removed, NON-bond buffs preserved byte-exact
        // (target+caster pattern pinned once, here — cited by .damage/.concentration).
        expect(writes).toEqual([
            ['Grul', 'activeBuffs', [PRESERVED_BUFF]],
            ['Thessa', 'activeBuffs', []],
        ]);

        // FULL-SET end envelope (no objectContaining):
        expect(addEntry.mock.calls).toHaveLength(1);
        const [campaignArg, entry] = addEntry.mock.calls[0];
        expect(addEntry.mock.calls[0]).toHaveLength(2);
        expect(campaignArg).toBe(campaignName);
        expect(Object.keys(entry)).toEqual(['type', 'characterName', 'abilityName', 'description', 'timestamp']);
        expect(entry).toEqual({
            type: 'ability_use',
            characterName: 'Thessa', // caster byte (:26), not the struck creature
            abilityName: 'Warding Bond', // service-owned literal (:27)
            description: 'Warding Bond ends — Grul separated from Thessa by more than 60 feet.', // :28 + :141 interpolation, exact — THIS lane owns the separation description
            timestamp: Date.UTC(2026, 9, 21, 12, 34, 56), // frozen :29 stamp
        });
        expect(consoleError.mock.calls).toEqual([]); // success never fires the .catch arms
    });

    it('SP-125 lethal end (:122-124): caster drop-to-0 appends the ability_use entry AFTER the hp_change entry; strips land on both stores — em-dash description byte cited to .concentration, not cloned', async () => {
        // Trigger witness bytes only: 4 - 9 clamps to 0 at :60 (clamp arithmetic and the
        // isUnconscious byte are .damage's face). The exact lethal em-dash string is
        // .concentration's — this row discriminates the TRIGGER via the reason tail and
        // the ENTRY ORDER (hp_change first: damage landed, then end), vs the separation
        // row above (single ability_use, no damage). Fixtures are lane-distinct so even
        // the shared census shape cannot mask a regression.
        getDistanceFeet.mockReturnValue(47);
        const thessa = { name: CASTER, currentHp: 4, maxHp: 80, position: { x: 1, y: 1 } };
        const grul = { name: TARGET, position: { x: 2, y: 1 } };
        const grulSnapshot = JSON.parse(JSON.stringify(grul)); // input purity
        const { reads, writes } = seedStore({
            [`${TARGET}|activeBuffs`]: [...bondBuff(CASTER), PRESERVED_BUFF],
            [`${CASTER}|activeBuffs`]: bondBuff(CASTER),
        });

        applyWardingBond(grul, { creatures: [thessa, grul] }, campaignName, 9);

        await flushMicrotasks();

        expect(thessa.currentHp).toBe(0); // trigger condition byte (drop-to-0)
        expect(JSON.parse(JSON.stringify(grul))).toEqual(grulSnapshot);

        expect(reads).toEqual([
            'Grul|activeBuffs',
            'Grul|activeBuffs',
            'Thessa|activeBuffs',
        ]);
        expect(writes).toEqual([
            ['Grul', 'activeBuffs', [PRESERVED_BUFF]],
            ['Thessa', 'activeBuffs', []],
        ]);

        expect(addEntry.mock.calls.map(c => c[1].type)).toEqual(['hp_change', 'ability_use']);
        const [campaignArg, endEntry] = addEntry.mock.calls[1];
        expect(campaignArg).toBe(campaignName);
        expect(addEntry.mock.calls[1]).toHaveLength(2);
        expect(Object.keys(endEntry)).toEqual(['type', 'characterName', 'abilityName', 'description', 'timestamp']);
        expect(endEntry.type).toBe('ability_use');
        expect(endEntry.characterName).toBe(CASTER);
        expect(endEntry.abilityName).toBe('Warding Bond');
        // Cited, not cloned (.concentration owns the exact em-dash byte):
        expect(endEntry.description).toContain('dropped to 0 hit points');
        expect(typeof endEntry.timestamp).toBe('number'); // NO-CLOCK type-sentinel only
        expect(consoleError.mock.calls).toEqual([]); // rejection-console face is .errors
    });
});
