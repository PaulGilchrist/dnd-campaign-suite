// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// LANE: this .errors file owns ONLY the failure arms of applyWardingBond's collaborator
// call sites — which collaborator fails, which arm catches, and what state is stranded
// when it does. Family map (siblings own the rest; verified by header scan):
//   .test.js        — buff-lookup gates (:128-133), distance gate/end (:138-146), SP-125
//                     end envelopes (61-ft row pins hp_change NEVER attempted + strips land)
//   .damage.test.js — HP arithmetic (:47-70), envelope VALUES, caster-hp-0 gate (:152)
//   .concentration  — dc stamp VALUES (:95-120) AND the concentration store-reject arm
//                     (:116, its :194 row) — not re-tested here
//   .log            — hp_change payload/message bytes field-by-field
//   .edgeCases      — '-0' delta, negative/NaN wardDamage refusal gates (:47-54),
//                     multi-buff first-match
//   .errors (HERE)  — addEntry-rejection console arms, throw-vs-reject discrimination,
//                     rollback-free partial-state pins, fire-and-forget store hazards.
// Console prefixes, copied byte-exact from source (wardingBondService.js):
//   '[wardingBond] Error:'                            -> :94  (hp_change .catch)
//   '[wardingBond] Break log error:'                  -> :30  (ability_use .catch)
//   '[wardingBond] target activeBuffs store reject:'  -> :19
//   '[wardingBond] caster activeBuffs store reject:'  -> :23
//   '[wardingBond] caster currentHitPoints store reject:' -> :64
// This is the ONLY lane that exercises the break prefix.
//
// COLLABORATOR-FAILURE TABLE (arms verified against current source; the service contains
// ZERO try/catch — rejections are caught ONLY by the .catch arms below):
// | collaborator      | site                       | failure shape     | arm |
// | addEntry hp_change| :75-94                     | Promise rejection | .catch :94 -> console (microtask, NOT sync) |
// | addEntry break    | :24-30                     | Promise rejection | .catch :30 -> console |
// | addEntry          | :75 / :24                  | SYNCHRONOUS throw | native throw; console UNTOUCHED — the .catch chain is never constructed |
// | getRuntimeValue   | :128/:7/:20/:69/:72/:150   | sync throw        | native throw; nothing logged, nothing written |
// | getDistanceFeet   | :138                       | sync throw        | native throw (real rangeCheck.js unmocked in gate rows) |
// | setRuntimeValue   | :18/:22/:63/:115           | sync throw        | native throw; write ATTEMPT recorded, no rollback — the Promise.resolve WRAP sits AROUND the call, so a sync throw escapes before any arm exists |
// | setRuntimeValue   | :18/:22/:63/:115           | rejection         | loud-CATCH arms -> '[wardingBond] <key> store reject:' (microtask). Fire-and-forget RETAINED (no awaits); failures are named, never rolled back, never retried. |
//
// FALSIFYING LAW (rejection does NOT abort the mirror): when a log rejects, caster HP is
// already mutated/in-place or written, post-log steps still run (concentration dc stamp,
// lethal endWardingBond — break log still ATTEMPTED), and both buff-strip writes land
// byte-exact with zero rollback. Caller boundary (applyDamage.js:935, inside
// handleWardedDamageEvents, 'do not reorder' sequence): applyWardingBond is sync-void and
// returns undefined even when logs reject — rejections are fully swallowed at :30/:94 and
// never surface across :935. A SYNCHRONOUS collaborator throw propagates natively across
// :935 and truncates every downstream event in that sequence.
//
// DETERMINISM: vi.clearAllMocks (vitest RETAINS implementations) + every row re-seeds
// resolve-vs-reject EXPLICITLY via fakeAddEntry/seedStore — rejection stubs never leak
// across rows; no mockReturnValueOnce chains. console.error spy restored in afterEach.
// FLUSH: the only async legs are the floating .catch arms — real Promises reject in
// microtasks; fixed 20-tick drain is the complete bounded flush. NO-CLOCK: grep
// setTimeout/setInterval on the service = ZERO hits; rejection paths schedule no retry —
// addEntry census never grows after flush, asserted per row. The only Date.now() (:29) is
// the break log stamp — never byte-read here.
// STANDARDS: argument-keyed STATEFUL store fake throws on unknown owner|key, wrong
// campaign, arity drift (get=3, set=4 — this service writes exactly 4 args); addEntry fake
// throws on arity != 2 or wrong campaign; read-order + write-budget EXACT censuses;
// console censuses are full [prefix, Error-instance] tuples with toBe identity — no
// stringContaining, no bare toHaveBeenCalled()/objectContaining/expect.any on any
// log/mutation claim; input purity (target creature snapshot).
// QUIRK SCAN (cite, don't re-test): :144-146 second isDistanceInRange guard is dead code
// (base lane header); the :70 '(casterCreature.maxHp || 10)' fallback and the :47-54
// wardDamage refusal gates live in the damage/edgeCases lanes. Golden ERROR-shaped inputs
// that reach THIS face: rejected Promises and synchronous throws from collaborators —
// the shapes no sibling injects. ZERO-DICE: no RNG in this module; damage arrives pre-rolled.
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

const CAMPAIGN = 'TestCampaign';
const HP_PREFIX = '[wardingBond] Error:';
const BREAK_PREFIX = '[wardingBond] Break log error:';
const HP_STORE_PREFIX = '[wardingBond] caster currentHitPoints store reject:';
const TARGET_STRIP_PREFIX = '[wardingBond] target activeBuffs store reject:';
const CASTER_STRIP_PREFIX = '[wardingBond] caster activeBuffs store reject:';

// Exact key-sets copied from source literal order (:75-94 / :24-30). Values are the
// damage/log lanes' face; key census here only identifies WHICH entry each arm saw.
const HP_KEYS = ['type', 'targetName', 'delta', 'currentHp', 'maxHp', 'isHealing', 'isUnconscious', 'abilityName'];
// Player-victim rows carry the canonical isPlayer stamp LAST (ZA 2026-11-23
// type-split); NPC-caster rows keep the bare HP_KEYS shape.
const HP_KEYS_PLAYER = [...HP_KEYS, 'isPlayer'];
const BREAK_KEYS = ['type', 'characterName', 'abilityName', 'description', 'timestamp'];

// Complete bounded microtask flush (fixed ticks; no timers exist in the service).
const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
};

// Argument-keyed STATEFUL store fake. Throws on unknown owner|key, wrong campaign,
// arity drift (get=3/set=4). writeOverrides inject per-'owner|key' behavior AFTER
// the write attempt is recorded: () => Promise|throw. Same fake shape as the
// maintained siblings/.damage lane so the family behaves identically under audit.
function seedStore(initial, writeOverrides = {}) {
    const data = new Map(Object.entries(initial));
    const reads = [];
    const writes = [];
    getRuntimeValue.mockImplementation(function (owner, key, campaign) {
        if (arguments.length !== 3) {
            throw new Error(`getRuntimeValue arity drift: ${arguments.length} args`);
        }
        if (campaign !== CAMPAIGN) {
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
        if (campaign !== CAMPAIGN) {
            throw new Error(`setRuntimeValue wrong campaign: ${campaign}`);
        }
        writes.push([owner, key, value]);
        const override = writeOverrides[`${owner}|${key}`];
        if (override) return override();
        data.set(`${owner}|${key}`, value);
    });
    return { reads, writes, data };
}

// addEntry fake with REAL Promise semantics (a thenable stub would fire .catch handlers
// synchronously on success paths — a mis-model this lane deletes). Types listed in
// rejectByType reject with the given (distinct, identity-tagged) Error instance;
// all other types resolve.
function fakeAddEntry(rejectByType = {}) {
    addEntry.mockImplementation(function (campaign, entry) {
        if (arguments.length !== 2) {
            throw new Error(`addEntry arity drift: ${arguments.length} args`);
        }
        if (campaign !== CAMPAIGN) {
            throw new Error(`addEntry wrong campaign: ${campaign}`);
        }
        if (rejectByType[entry.type]) {
            return Promise.reject(rejectByType[entry.type]);
        }
        return Promise.resolve();
    });
}

// addEntry attempt census: [campaign, entry type, exact key-set] — no values, no
// objectContaining, full census (vacuity guard).
const logAttempts = () => addEntry.mock.calls.map(([campaign, entry]) => [campaign, entry.type, Object.keys(entry)]);

function bondBuff(sourceCharacter) {
    return [{ effect: 'warding_bond', sourceCharacter }];
}

function expectNativeThrow(fn, err) {
    let thrown;
    try {
        fn();
    } catch (e) {
        thrown = e;
    }
    expect(thrown).toBe(err); // same instance crosses :935 untouched by any catch
}

describe('wardingBondService errors lane — addEntry rejection console arms and collaborator failure discrimination', () => {
    let consoleError;

    beforeEach(() => {
        vi.clearAllMocks();
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => { });
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('hp_change rejection logs exactly one prefixed console leg in a MICROTASK while every synchronous mutation stays rolled-in', async () => {
        // NPC caster in the summary: :66 mutates in place BEFORE the rejecting log (:75).
        const casterPos = { x: 0, y: 0 };
        const targetPos = { x: 4, y: 0 };
        const caster = { name: 'Paladin', type: 'monster', currentHp: 30, maxHp: 30, position: casterPos, concentration: { dc: 10 } };
        const goblin = { name: 'Goblin', position: targetPos };
        const goblinSnapshot = JSON.parse(JSON.stringify(goblin));
        const store = seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });
        const errH = new Error('log failure');
        getDistanceFeet.mockReturnValue(30);
        fakeAddEntry({ hp_change: errH });

        const ret = applyWardingBond(goblin, { creatures: [caster, goblin] }, CAMPAIGN, 25);
        expect(ret).toBeUndefined(); // sync-void across applyDamage.js:935

        // Synchronous census: the rejection is NOT yet observable — a real Promise
        // cannot call .catch handlers synchronously.
        expect(consoleError.mock.calls).toEqual([]);
        expect(logAttempts()).toEqual([[CAMPAIGN, 'hp_change', HP_KEYS]]);
        expect(getDistanceFeet.mock.calls).toEqual([[casterPos, targetPos]]);
        // Falsifying half: first log rejects, mirror state stands.
        expect(caster.currentHp).toBe(5);
        expect(JSON.parse(JSON.stringify(goblin))).toEqual(goblinSnapshot); // input purity
        expect(store.writes).toEqual([]); // NPC path never writes the store
        expect(store.reads).toEqual(['Goblin|activeBuffs']);
        // Post-log steps still run despite the pending rejection (:118 order sentinel).
        expect(caster.concentration.dc).toBe(12);

        await flush();
        expect(consoleError.mock.calls).toEqual([[HP_PREFIX, errH]]);
        expect(consoleError.mock.calls[0][1]).toBe(errH); // identical instance
        expect(addEntry.mock.calls.length).toBe(1); // no retry after rejection (NO-CLOCK)
    });

    it('lethal mirror with BOTH logs rejecting: console census is [mirror, break] in source order; HP write and both buff strips are rollback-free', async () => {
        // Player caster: store-write path (:63) + lethal end (:122-124) exercising both
        // prefixes in one flow — the only row that pins the :30 break prefix pairing.
        const caster = { name: 'Paladin', type: 'player', position: { x: 0, y: 0 } };
        const goblin = { name: 'Goblin', position: { x: 1, y: 0 } };
        const store = seedStore({
            'Goblin|activeBuffs': bondBuff('Paladin'),
            'Paladin|currentHitPoints': 4,
            'Paladin|maxHitPoints': 12,
            'Paladin|concentration': null,
            'Paladin|activeBuffs': [{ effect: 'warding_bond', sourceCharacter: 'Goblin' }, { effect: 'bless' }],
        });
        const errH = new Error('mirror log failure');
        const errB = new Error('break log failure');
        getDistanceFeet.mockReturnValue(30);
        fakeAddEntry({ hp_change: errH, ability_use: errB });

        applyWardingBond(goblin, { creatures: [caster, goblin] }, CAMPAIGN, 4);

        // Synchronous census: two entries attempted, in source order; console still empty.
        expect(logAttempts()).toEqual([
            [CAMPAIGN, 'hp_change', HP_KEYS_PLAYER],
            [CAMPAIGN, 'ability_use', BREAK_KEYS],
        ]);
        expect(consoleError.mock.calls).toEqual([]);
        // Exact read-order census: gate -> share reads -> end reads.
        expect(store.reads).toEqual([
            'Goblin|activeBuffs',
            'Paladin|currentHitPoints',
            'Paladin|maxHitPoints',
            'Paladin|concentration',
            'Goblin|activeBuffs',
            'Paladin|activeBuffs',
        ]);
        // Zero-rollback proof: HP 0 + both strips landed byte-exact BEFORE the
        // rejections even settle; the bond cannot survive the break-log failure.
        expect(store.writes).toEqual([
            ['Paladin', 'currentHitPoints', 0],
            ['Goblin', 'activeBuffs', []],
            ['Paladin', 'activeBuffs', [{ effect: 'bless' }]],
        ]);

        await flush();
        expect(consoleError.mock.calls).toEqual([
            [HP_PREFIX, errH],
            [BREAK_PREFIX, errB],
        ]);
        expect(consoleError.mock.calls[0][1]).toBe(errH);
        expect(consoleError.mock.calls[1][1]).toBe(errB);
        expect(addEntry.mock.calls.length).toBe(2);
        expect(store.writes.length).toBe(3); // no retry, no extra strip (NO-CLOCK)
    });

    it('synchronous throws from any collaborator propagate NATIVELY across :935 — console untouched on every arm', () => {
        const casterPos = { x: 0, y: 0 };
        const targetPos = { x: 4, y: 0 };

        // A) bond read :128 throws: first line of the function; nothing has run.
        const errA = new Error('store read down');
        getRuntimeValue.mockImplementation(() => { throw errA; });
        fakeAddEntry({});
        expectNativeThrow(() => applyWardingBond({ name: 'Goblin', position: targetPos }, { creatures: [] }, CAMPAIGN, 5), errA);
        expect(addEntry.mock.calls).toEqual([]);
        vi.clearAllMocks();

        // B) getDistanceFeet :138 throws: gate read succeeded, distance never returns.
        const errB = new Error('distance down');
        const storeB = seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });
        getDistanceFeet.mockImplementation(() => { throw errB; });
        fakeAddEntry({});
        expectNativeThrow(() => applyWardingBond({ name: 'Goblin', position: targetPos }, { creatures: [{ name: 'Paladin', type: 'monster', currentHp: 10, position: casterPos }, { name: 'Goblin', position: targetPos }] }, CAMPAIGN, 5), errB);
        expect(storeB.reads).toEqual(['Goblin|activeBuffs']);
        expect(storeB.writes).toEqual([]);
        expect(addEntry.mock.calls).toEqual([]);
        vi.clearAllMocks();

        // C) setRuntimeValue HP write :63 throws: attempt recorded, log never reached
        // (:75 sits after :63) — the Promise.resolve WRAP is placed AROUND the call, so
        // a synchronous throw escapes before any .catch arm exists.
        const errC = new Error('hp write down');
        const storeC = seedStore(
            {
                'Goblin|activeBuffs': bondBuff('Paladin'),
                'Paladin|currentHitPoints': 4,
                'Paladin|maxHitPoints': 12,
                'Paladin|concentration': null,
            },
            { 'Paladin|currentHitPoints': () => { throw errC; } },
        );
        getDistanceFeet.mockReturnValue(30); // clearAllMocks RETAINS impls — re-seed after row B's throw
        fakeAddEntry({});
        expectNativeThrow(() => applyWardingBond({ name: 'Goblin', position: targetPos }, { creatures: [{ name: 'Paladin', type: 'player', position: casterPos }, { name: 'Goblin', position: targetPos }] }, CAMPAIGN, 4), errC);
        expect(storeC.writes).toEqual([['Paladin', 'currentHitPoints', 0]]); // stranded attempt, no rollback possible
        expect(storeC.data.get('Paladin|currentHitPoints')).toBe(4); // store still OLD value
        expect(addEntry.mock.calls).toEqual([]);
        vi.clearAllMocks();

        // D) addEntry throws SYNCHRONOUSLY (:75): the golden throw-vs-reject
        // discriminator — the .catch chain is never constructed, console untouched,
        // yet the :66 in-place HP mutation is already rolled in.
        const errD = new Error('log service exploded');
        const caster = { name: 'Paladin', type: 'monster', currentHp: 30, maxHp: 30, position: casterPos, concentration: null };
        const goblin = { name: 'Goblin', position: targetPos };
        seedStore({ 'Goblin|activeBuffs': bondBuff('Paladin') });
        getDistanceFeet.mockReturnValue(30);
        addEntry.mockImplementation(() => { throw errD; });
        expectNativeThrow(() => applyWardingBond(goblin, { creatures: [caster, goblin] }, CAMPAIGN, 25), errD);
        expect(caster.currentHp).toBe(5);

        // All four arms are synchronous throws: no Promise ever rejects, so the console
        // stays untouched — the discriminator against every rejection row above.
        expect(consoleError.mock.calls).toEqual([]);
    });

    it('store-reject loud-CATCH arm: a rejected HP write is surfaced, stranded-store honesty stays (optimistic log bytes, old store value)', async () => {
        // The HP write is fire-and-forget (no await) but wrapped in a loud .catch:
        // a rejection is NAMED, never silent-unhandled and never rolled back.
        const errS = new Error('hp write rejected');
        const caster = { name: 'Paladin', type: 'player', position: { x: 0, y: 0 } };
        const goblin = { name: 'Goblin', position: { x: 1, y: 0 } };
        const store = seedStore(
            {
                'Goblin|activeBuffs': bondBuff('Paladin'),
                'Paladin|currentHitPoints': 10,
                'Paladin|maxHitPoints': 20,
                'Paladin|concentration': null,
            },
            {
                'Paladin|currentHitPoints': () => Promise.reject(errS),
            },
        );
        fakeAddEntry({});
        getDistanceFeet.mockReturnValue(30);

        applyWardingBond(goblin, { creatures: [caster, goblin] }, CAMPAIGN, 3);

        // Mirror continued past the failed write: hp_change attempted with optimistic
        // bytes 7/-3 while the store stays at 10 (stranded optimistic state).
        expect(logAttempts()).toEqual([[CAMPAIGN, 'hp_change', HP_KEYS_PLAYER]]);
        expect(addEntry.mock.calls[0][1]).toMatchObject({ currentHp: 7, delta: -3 });
        expect(store.data.get('Paladin|currentHitPoints')).toBe(10);
        expect(consoleError.mock.calls).toEqual([]); // REAL Promise: the arm is a microtask

        await flush();
        expect(consoleError.mock.calls).toEqual([[HP_STORE_PREFIX, errS]]); // LOUD now, never silent
        expect(consoleError.mock.calls[0][1]).toBe(errS); // identical instance
    });

    // Fire-and-forget RETAINED for the endWardingBond strips (:18/:22); each
    // store-reject names ITS key. Zero-rollback law stands — the optimistic break log
    // lands while both strips stay stranded, but the failure is LOUD, never silent.
    it('lethal player caster with BOTH activeBuffs strips rejecting: [target, caster] arms fire in write order; strips stay stranded, log optimistic', async () => {
        const caster = { name: 'Paladin', type: 'player', position: { x: 0, y: 0 } };
        const goblin = { name: 'Goblin', position: { x: 1, y: 0 } };
        const errT = new Error('target strip rejected');
        const errC = new Error('caster strip rejected');
        const store = seedStore(
            {
                'Goblin|activeBuffs': bondBuff('Paladin'),
                'Paladin|currentHitPoints': 4,
                'Paladin|maxHitPoints': 12,
                'Paladin|concentration': null,
                'Paladin|activeBuffs': [{ effect: 'warding_bond', sourceCharacter: 'Goblin' }, { effect: 'bless' }],
            },
            {
                'Goblin|activeBuffs': () => Promise.reject(errT),
                'Paladin|activeBuffs': () => Promise.reject(errC),
            },
        );
        fakeAddEntry({});
        getDistanceFeet.mockReturnValue(30);

        applyWardingBond(goblin, { creatures: [caster, goblin] }, CAMPAIGN, 4);

        // Sync: HP write resolves and lands; the two strip attempts reject in microtasks.
        expect(store.writes).toEqual([
            ['Paladin', 'currentHitPoints', 0],
            ['Goblin', 'activeBuffs', []],
            ['Paladin', 'activeBuffs', [{ effect: 'bless' }]],
        ]);
        expect(consoleError.mock.calls).toEqual([]);
        expect(logAttempts()).toEqual([
            [CAMPAIGN, 'hp_change', HP_KEYS_PLAYER],
            [CAMPAIGN, 'ability_use', BREAK_KEYS],
        ]);

        await flush();
        expect(consoleError.mock.calls).toEqual([
            [TARGET_STRIP_PREFIX, errT],
            [CASTER_STRIP_PREFIX, errC],
        ]);
        expect(consoleError.mock.calls[0][1]).toBe(errT);
        expect(consoleError.mock.calls[1][1]).toBe(errC);
        expect(store.data.get('Goblin|activeBuffs')).toEqual(bondBuff('Paladin')); // stranded — zero rollback law stands
        expect(store.data.get('Paladin|activeBuffs')).toEqual([{ effect: 'warding_bond', sourceCharacter: 'Goblin' }, { effect: 'bless' }]);
        expect(store.data.get('Paladin|currentHitPoints')).toBe(0); // the successful write DID land
    });
});