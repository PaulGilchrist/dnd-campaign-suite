// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-008: Aura of Life RAW — "your Hit Point maximums can't be reduced"
// while in the aura. Covers the producer-side gate in applyHpMaxReduce
// (preGateHpMaxReduce → isAuraOfLifeHpMaxProtected, strict === true): the
// MA-1489 attack lane and MA-1547 save lane both ride this seam, and the
// 'hp_max_reduce_blocked' log is pinned HERE ONLY (sibling-grep verified).
// This file is ALSO the sole home of the drain-refusal family copy —
// 'hp_max_reduce_refused' (corrupt-bucket + not-resolvable faces) is
// pinned HERE ONLY (sibling-grep verified).
//
// Generic drain-core numerics (PC stamps, currentHp clamp, ledger shape,
// 'until_cured', zero face, lethal clamp) already live in the sibling
// producer lanes — handlePlainDamage.ma1489-life-drain.test.js and
// saveProcessing.ma1547-draining-kiss.test.js both run the REAL core — so
// this file's drain legs exist only to prove the gate ABSTAINS (non-boolean
// flag → no block), not to re-pin the drain. The one drain artifact pinned
// here only: the W22=A condition note copy (buildHpMaxReduceNote — player
// clause, "no rest ends it automatically").
//
// Aura-family lane map: expiry CLEAR (flag purge) —
// effects/clearExpirationEffects.aura-of-life.test.js (#1289); flag grant —
// automation/handlers/buffs/auraOfLifeHandler.test.js; damage internals —
// auraDamageService.test.js (#1284); saveDc producer —
// features/holyAuraService.test.js (#1376); manual refund —
// features/hpMaxReduceManualEnd.test.js. te key 'hp_max_reduce' is the
// ledger this core registers; 'aura_of_life' is stamped/cleared by the aura
// handler + #1289 lanes, never here.
//
// NO-CLOCK: CLEAN — blocked path writes nothing (zero-write budget pinned);
// ledger duration is the flag string 'until_cured' (GM-enforced), no
// countdowns, no timers; Date.now log stamps ride fake clocks only.
// Store fake is strict + argument-keyed (#1372 form): unknown reads and
// wrong-campaign calls THROW — unseeded keys are a tripwire, never seeded
// defensively. console.error zero-call pinned as a regression canary:
// refuseHpMaxReduce belongs to unresolvable-base inputs, never the block leg.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const CAMPAIGN = 'test-campaign';
const FIXED_TS = 1760000000000;

const runtimeStore = {};
const writes = [];
const logs = [];
const registered = [];

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key, campaign) => {
        if (campaign !== undefined && campaign !== CAMPAIGN) {
            throw new Error(`wrong-campaign read: ${campaign}`);
        }
        const k = `${name}.${key}`;
        if (!(k in runtimeStore)) throw new Error(`unexpected runtime read ${k}`);
        return runtimeStore[k];
    },
    setRuntimeValue: (name, key, value, campaign) => {
        if (campaign !== CAMPAIGN) throw new Error(`wrong-campaign write: ${campaign}`);
        writes.push({ name, key, value });
        runtimeStore[`${name}.${key}`] = value;
        return Promise.resolve();
    },
}));

const storageSet = vi.fn();
vi.mock('../../ui/storage.js', () => ({
    default: { set: (...args) => storageSet(...args) },
}));

const applyDamageToTarget = vi.fn().mockResolvedValue(undefined);
vi.mock('../combat/applyDamage.js', () => ({
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: (campaign, target, effect, source, extra) => { registered.push({ campaign, target, effect, source, extra }); },
}));

import { applyHpMaxReduce } from './hpMaxReduceService.js';

const PALADIN = { name: 'ElderPaladin', type: 'player' };
const NPC_ALLY = { name: 'Bravo', type: 'npc' };
const SPECTER = { name: 'Specter 1', type: 'monster' };
const cs = {
    creatures: [{ name: 'Bravo', type: 'npc', maxHp: 22, currentHp: 18, maxHitPoints: 22, currentHitPoints: 18 }],
};

function call({ target = PALADIN, damage, attackerName = SPECTER.name, saveOutcome } = {}) {
    return applyHpMaxReduce({
        attackName: 'Life Drain',
        target,
        damage,
        combatSummary: cs,
        characters: [],
        campaignName: CAMPAIGN,
        attackerName,
        logEntry: (entry) => logs.push(entry),
        ...(saveOutcome ? { saveOutcome } : {}),
    });
}

const blockLog = (targetName, damage) => ({
    type: 'automation',
    automationType: 'hp_max_reduce_blocked',
    characterName: targetName,
    sourceName: SPECTER.name,
    abilityName: 'Life Drain',
    description: `${targetName}'s Hit Point maximum can't be reduced — protected by Aura of Life (Necrotic drain of ${damage} blocked on the maximum; GM-enforced RAW).`,
    timestamp: FIXED_TS,
});

let consoleError;

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: FIXED_TS });
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    writes.length = 0;
    logs.length = 0;
    registered.length = 0;
    // explicit re-seed (#1312): only the keys the legs here may legally read.
    runtimeStore['campaign.targetEffects'] = [];
    runtimeStore['ElderPaladin.hitPoints'] = 40;
    runtimeStore['ElderPaladin.currentHitPoints'] = 35; // > newMax 30 — clamp bait
    runtimeStore['ElderPaladin.hpMaxReduction'] = null; // real-store unseeded null (#1137)
});

afterEach(() => {
    vi.useRealTimers();
    consoleError.mockRestore();
});

describe('SP-008 Aura of Life blocks HP max reduction (preGate seam)', () => {
    // One execution path (preGate → block log → null), two input faces:
    // the PC victim carries a saveOutcome (the MA-1547 save lane rides the
    // same seam — the exact log array proves no save-face log leaks), the
    // NPC victim proves the gate is type-agnostic and mutates NOTHING on
    // the NPC side (cs four-key bytes + the storage channel stay silent —
    // a successful NPC drain would mutate both).
    it.each([
        ['a PC victim on the SAVE face', PALADIN, 10, 'failure'],
        ['an NPC-class victim on the ATTACK face', NPC_ALLY, 8, null],
    ])('flag true for %s: honest refusal — zero-write budget, exact block log, cs/storage untouched, no console.error', async (_label, target, damage, saveOutcome) => {
        runtimeStore[`${target.name}.auraOfLifeHpMaxProtected`] = true;

        const result = await call({ target, damage, saveOutcome });

        expect(result).toBeNull();
        // zero-write budget: the fake records EVERY store write, so this
        // equals "nothing was touched"; the exact log array pins block-not-
        // refuse (saveOutcome present → no save-face log may leak).
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(storageSet).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledTimes(0);
        expect(cs.creatures[0]).toEqual({ name: 'Bravo', type: 'npc', maxHp: 22, currentHp: 18, maxHitPoints: 22, currentHitPoints: 18 });
        expect(logs).toEqual([blockLog(target.name, damage)]);
    });

    it("non-boolean truthy flag (string 'true') is NOT protected: gate abstains (=== true) and the drain lands with its full artifact set", async () => {
        runtimeStore['ElderPaladin.auraOfLifeHpMaxProtected'] = 'true';

        const ledger = await call({ damage: 10 });

        expect(ledger).toEqual({ baseMax: 40, reduced: 10, max: 30 });
        // ordered write budget: clamp 35 → 30, null + 10 → 10 (#1137 coercion).
        expect(writes).toEqual([
            { name: 'ElderPaladin', key: 'hitPoints', value: 30 },
            { name: 'ElderPaladin', key: 'currentHitPoints', value: 30 },
            { name: 'ElderPaladin', key: 'hpMaxReduction', value: 10 },
        ]);
        expect(registered).toEqual([{
            campaign: CAMPAIGN,
            target: 'ElderPaladin',
            effect: 'hp_max_reduce',
            source: SPECTER.name,
            extra: { baseMax: 40, reduced: 10, max: 30, duration: 'until_cured' },
        }]);
        // W22=A note copy pinned HERE ONLY (siblings pin only the loose
        // registry description): no rest auto-ender + player refund clause.
        expect(logs).toEqual([{
            type: 'condition',
            action: 'applied',
            characterName: 'ElderPaladin',
            condition: 'Max HP Reduced',
            reason: 'Life Drain — max HP 40 → 30 (−10, equal to damage taken)',
            note: "ElderPaladin's Hit Point maximum decreased by 10 — persists until cured, no rest ends it automatically (Greater Restoration can restore early; GM badge ✕ refunds any victim); dies if the maximum reaches 0.",
            timestamp: FIXED_TS,
        }]);
        expect(applyDamageToTarget).not.toHaveBeenCalled(); // damage resolves upstream, never here
        expect(consoleError).toHaveBeenCalledTimes(0);
    });

    it('zero damage pre-gates BEFORE protection: legacy zero log, not block log', async () => {
        runtimeStore['ElderPaladin.auraOfLifeHpMaxProtected'] = true;

        const result = await call({ damage: 0 });

        expect(result).toBe('zero');
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(logs.map(l => l.automationType)).toEqual(['hp_max_reduce']);
    });
});

describe('HP-max drain refusal family — corrupt buckets + unresolvable max (zero writes, defect-naming copy)', () => {
    // NaN-GATE family PART 2(3) (pcHpMaxDrainWrite guard): the `|| 0`
    // default sits INSIDE Number(), so a TRUTHY non-numeric bucket
    // ('abc'/{}/Infinity) coerces to NaN/Infinity — Math.min/Math.max
    // RETURN NaN with a NaN argument — and the drain would write NaN into
    // currentHitPoints/hpMaxReduction. The Infinity face pins the OTHER
    // failure mode: without the guard it would be silently laundered into
    // a plausible write instead of refused. (The literal-NaN face is FALSY
    // → `|| 0` coerces it to 0, so it never reaches the guard and the
    // clamp writes 0, not NaN — hence only these three faces are pinned.)
    // The refusal rides writeHpMaxDrain's refuse-before-write contract →
    // ZERO writes, NO te-ledger stamp, and BOTH loud errors: the guard's
    // own + the defect-naming refusal leg's (the leg must NOT claim "max HP
    // not resolvable" for a corrupt bucket — log-accuracy dispatch
    // 2026-12-16; family law: corrupt ≠ unresolvable). The finite
    // drain-lands face is pinned by the 'non-boolean truthy flag' test
    // above + the sibling producer lanes. Finiteness, not typeof.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['an infinite number', Infinity],
    ])('refuses the PC drain with zero writes + no ledger when currentHitPoints is %s', async (_label, corrupt) => {
        runtimeStore['ElderPaladin.auraOfLifeHpMaxProtected'] = false; // gate abstains → drain proceeds
        runtimeStore['ElderPaladin.currentHitPoints'] = corrupt;

        const result = await call({ damage: 10 });

        expect(result).toBeNull();
        // THE FIX: zero store writes, no te-ledger stamp (the drain is
        // refused, never partially applied).
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(consoleError).toHaveBeenCalledWith(
            '[hpMaxReduceService] Refusing HP-max drain write — stored bucket is not a finite number:',
            'ElderPaladin',
        );
        expect(consoleError).toHaveBeenCalledWith(
            '[MA-1489] corrupt stored HP buckets for ElderPaladin — HP max drain not applied',
        );
        expect(logs).toEqual([{
            type: 'automation',
            automationType: 'hp_max_reduce_refused',
            characterName: SPECTER.name,
            abilityName: 'Life Drain',
            targetName: 'ElderPaladin',
            description: "Specter 1 Life Drain landed, but ElderPaladin's stored HP buckets are corrupt (not finite numbers) — drain not applied, nothing was written (GM-enforced).",
            timestamp: FIXED_TS,
        }]);
    });

    // The not-resolvable copy's BOTH trigger faces, one parameterized test
    // (discriminator insurance — the copy must stay byte-identical and the
    // corrupt-bucket guard must NEVER fire here): (a) a PC whose hitPoints
    // BASE bucket is corrupt — resolveHpMaxBase's integer validation
    // refuses BEFORE the drain-write guard runs (exactly ONE console.error,
    // the "not resolvable" copy); (b) an NPC whose baseMax resolves from
    // target.maxHp (22) but has NO cs row — npcHpMaxDrainWrite's
    // missing-row false.
    it.each([
        ['a PC whose hitPoints base bucket is corrupt', PALADIN, { 'ElderPaladin.hitPoints': 'abc' }],
        ['an NPC with no cs row (GhostAlly)', { name: 'GhostAlly', type: 'npc', maxHp: 22 }, {}],
    ])('unresolvable max — %s: not-resolvable copy, zero writes, no ledger', async (_label, target, seeds) => {
        runtimeStore[`${target.name}.auraOfLifeHpMaxProtected`] = false; // strict-store seed for the SP-008 read
        Object.assign(runtimeStore, seeds);

        const result = await call({ target, damage: 10 });

        expect(result).toBeNull();
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(storageSet).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledTimes(1); // the base face refuses BEFORE the drain guard — one error only
        expect(consoleError).toHaveBeenCalledWith(
            `[MA-1489] max HP not resolvable for ${target.name} — HP max drain not applied`,
        );
        expect(logs).toEqual([{
            type: 'automation',
            automationType: 'hp_max_reduce_refused',
            characterName: SPECTER.name,
            abilityName: 'Life Drain',
            targetName: target.name,
            description: `${SPECTER.name} Life Drain landed, but ${target.name}'s Hit Point maximum is not resolvable — drain recorded advisory only (GM-enforced).`,
            timestamp: FIXED_TS,
        }]);
    });
});