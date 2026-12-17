// @maintained-by-ai 2026-12-12
// SP-008: Aura of Life RAW — "your Hit Point maximums can't be reduced"
// while in the aura. Covers the producer-side gate in applyHpMaxReduce
// (preGateHpMaxReduce → isAuraOfLifeHpMaxProtected, strict === true): the
// MA-1489 attack lane and MA-1547 save lane both ride this seam, and the
// 'hp_max_reduce_blocked' log is pinned HERE ONLY (sibling-grep verified).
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
    it('flag true: honest refusal on BOTH faces — zero-write budget, exact block log, no save-face log, no console.error', async () => {
        runtimeStore['ElderPaladin.auraOfLifeHpMaxProtected'] = true;

        const result = await call({ damage: 10, saveOutcome: 'failure' });

        expect(result).toBeNull();
        // zero-write budget: the fake records EVERY store write, so this
        // equals "nothing was touched"; the exact log array pins block-not-
        // refuse (saveOutcome present → no save-face log may leak).
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(consoleError).toHaveBeenCalledTimes(0);
        expect(logs).toEqual([blockLog('ElderPaladin', 10)]);
    });

    it('flag true for an NPC-class victim: gate is type-agnostic, cs four-key bytes untouched, storage channel silent', async () => {
        runtimeStore['Bravo.auraOfLifeHpMaxProtected'] = true;

        const result = await call({ target: NPC_ALLY, damage: 8 });

        expect(result).toBeNull();
        expect(cs.creatures[0]).toEqual({ name: 'Bravo', type: 'npc', maxHp: 22, currentHp: 18, maxHitPoints: 22, currentHitPoints: 18 });
        expect(storageSet).not.toHaveBeenCalled();
        expect(registered).toEqual([]);
        expect(logs).toEqual([blockLog('Bravo', 8)]);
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

describe('NaN-GATE family PART 2(3) — corrupt PC drain buckets (pcHpMaxDrainWrite guard)', () => {
    // The `|| 0` default sits INSIDE Number(), so a TRUTHY non-numeric bucket
    // ('abc'/{}/Infinity) coerces to NaN/Infinity — Math.min/Math.max RETURN NaN
    // — and the drain would write NaN into currentHitPoints/hpMaxReduction. (The
    // literal-NaN face is FALSY → `|| 0` coerces it to 0, so it never reaches the
    // guard and the clamp writes 0, not NaN — the guard's job is the truthy
    // non-finite buckets, hence only those three faces are pinned here.) The
    // refusal rides writeHpMaxDrain's refuse-before-write contract →
    // applyHpMaxReduce's refuseHpMaxReduce leg → ZERO writes, NO te-ledger stamp.
    // The finite drain-lands face is pinned by the 'non-boolean truthy flag' test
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
        // THE FIX: zero store writes, no te-ledger stamp (the drain is refused,
        // never partially applied).
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(consoleError).toHaveBeenCalledWith(
            '[hpMaxReduceService] Refusing HP-max drain write — stored bucket is not a finite number:',
            'ElderPaladin',
        );
        // The refusal rides writeHpMaxDrain's refuse-before-write contract →
        // the PC-corrupt face now names the defect (refuseHpMaxReduceCorrupt-
        // Buckets, log-accuracy dispatch 2026-12-16 — the old "max HP not
        // resolvable" copy misattributed a corrupt bucket). The
        // automationType census below is unchanged; the exact defect copy +
        // the NPC missing-row face's unchanged copy are pinned next.
        expect(logs.map(l => l.automationType)).toEqual(['hp_max_reduce_refused']);
    });

    it('corrupt-bucket refusal names the defect: exact corrupt-bucket copy (not the unresolvable-max copy)', async () => {
        runtimeStore['ElderPaladin.auraOfLifeHpMaxProtected'] = false; // gate abstains → drain proceeds
        runtimeStore['ElderPaladin.currentHitPoints'] = 'abc';

        const result = await call({ damage: 10 });

        expect(result).toBeNull();
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        // The pcHpMaxDrainWrite guard's loud error (pinned above) PLUS the
        // refusal leg's own defect-naming error — the leg no longer claims
        // "max HP not resolvable" for a corrupt bucket.
        expect(consoleError).toHaveBeenCalledWith(
            '[MA-1489] corrupt stored HP buckets for ElderPaladin — HP max drain not applied',
        );
        expect(logs).toEqual([{
            type: 'automation',
            automationType: 'hp_max_reduce_refused',
            characterName: 'Specter 1',
            abilityName: 'Life Drain',
            targetName: 'ElderPaladin',
            description: "Specter 1 Life Drain landed, but ElderPaladin's stored HP buckets are corrupt (not finite numbers) — drain not applied, nothing was written (GM-enforced).",
            timestamp: FIXED_TS,
        }]);
    });

    it('NPC missing-cs-row refusal keeps the EXISTING not-resolvable copy byte-identical (discriminator insurance)', async () => {
        // GhostAlly resolves baseMax from target.maxHp (22) but has NO cs row
        // → npcHpMaxDrainWrite's missing-row false — the NON-corrupt face of
        // the same leg, which must keep the original copy verbatim.
        runtimeStore['GhostAlly.auraOfLifeHpMaxProtected'] = false; // strict-store seed for the SP-008 read
        const result = await call({ target: { name: 'GhostAlly', type: 'npc', maxHp: 22 }, damage: 10 });

        expect(result).toBeNull();
        expect(writes).toEqual([]);
        expect(registered).toEqual([]);
        expect(consoleError).toHaveBeenCalledWith(
            '[MA-1489] max HP not resolvable for GhostAlly — HP max drain not applied',
        );
        expect(logs).toEqual([{
            type: 'automation',
            automationType: 'hp_max_reduce_refused',
            characterName: 'Specter 1',
            abilityName: 'Life Drain',
            targetName: 'GhostAlly',
            description: "Specter 1 Life Drain landed, but GhostAlly's Hit Point maximum is not resolvable — drain recorded advisory only (GM-enforced).",
            timestamp: FIXED_TS,
        }]);
    });
});