// @maintained-by-ai 2026-12-12
// MA-0374 / MA-0383: Beholder Eye Rays service — failed-save grants + the two
// end-of-turn repeat-save ladders. Every expectation is derived from the
// monsters.json ray rows (Beholder d10 table, DC 16; Beholder Zombie d4
// table, DC 14) — never hand-transcribed. One addExpiration clock per grant;
// the Paralyzed ladder carries the owner-law FINITE auto-success clock (disk
// "After 1 minute" ⇒ 10 rounds at 1 round = 6 seconds + the until:'combat'
// sweep marker); the Petrification ladder is the Restrained→Petrified
// two-stage whose repeat save owns the clock (no staging clock — never two
// racing); PC targets route through the queued save prompt. Non-ladder ray
// clocks pass their authored count through UNCHANGED and ride the owner
// duration ladder for their sweep class (sub-minute ⇒ plain finite NO
// marker; 1 min ⇒ 'combat'; 1 h ⇒ 'rest') — the classifier's exhaustive
// proof rides expirationQueue.test.js. d10/d4 dice selection and the
// saveProcessing dispatcher live in saveProcessing.eye-rays.test.js /
// MonsterCardHelpers.eye-rays.test.js — cited here, not re-run. Concentration
// boundary: neither ladder te is concentration; neither touches it. No
// wall-clock timers: repeats resolve only at the turn-end seam; each ray
// clock's SWEEP CLASS is derived from its authored count (clock_rounds:2 =
// plain finite, NO marker; sleep 10 = 1 minute ⇒ 'combat'; charm 600 =
// 1 hour ⇒ 'rest').
import { describe, it, expect, vi, beforeEach } from 'vitest';
import monsters from '../../../../public/data/monsters.json';

const runtimeStore = {};
const logs = [];
const expirations = [];

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`] ?? null,
    setRuntimeValue: (name, key, value) => {
        runtimeStore[`${name}.${key}`] = value;
        return Promise.resolve();
    },
    // Drain-to-evict: the last-row drain removes the key from the mirror
    // (the law itself is pinned in targetEffectsBucket.test.js).
    deleteRuntimeKey: vi.fn((name, key) => { delete runtimeStore[`${name}.${key}`]; }),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: (_campaign, entry) => { logs.push(entry); return Promise.resolve(); },
}));

let csCreatures = [];
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: () => ({ creatures: csCreatures }),
    loadCombatSummary: async () => ({ creatures: csCreatures }),
}));

let nextSaveResolve = null;
vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { nextSaveResolve = resolve; });
        return { promise, promptId: 'prompt-1' };
    },
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: (arg) => { expirations.push(arg); },
    // Mirror of the real universal elapsed-time ladder classifier
    // (expirationQueue.js sweepClassForRounds) — its exhaustive proof rides
    // expirationQueue.test.js; this suite only pins what the service derives
    // for its own ray clocks (2 ⇒ null, 10 ⇒ 'combat', 600 ⇒ 'rest').
    sweepClassForRounds: (rounds) => {
        if (!Number.isFinite(rounds)) return undefined;
        if (rounds < 10) return undefined;
        if (rounds < 600) return 'combat';
        if (rounds < 14400) return 'rest';
        return 'longRest';
    },
}));

import { applyEyeRayFailedGrants, applyEyeRaysTurnEnd, EYE_RAY_PARALYZED_TE, EYE_RAY_PETRIFYING_TE } from './beholderEyeRayService.js';

const C = 'test-campaign';
const BH = 'Beholder 1';
const ZB = 'Beholder Zombie 1';
const T = 'HexWarlock';

const list = Array.isArray(monsters) ? monsters : monsters.monsters;
function rayRow(monsterName) {
    const row = (list.find(m => m.name === monsterName)?.actions || []).find(a => Array.isArray(a.rays) && a.rays.length >= 2);
    if (!row) throw new Error(`monsters.json: ${monsterName} has no authored rays[] row`);
    return row;
}
function pickRay(row, key) {
    const ray = row.rays.find(r => r.key === key);
    if (!ray) throw new Error(`monsters.json: ${key} ray missing from ${row.name} row`);
    return ray;
}
// The monster-card seam stamps the row DC onto the picked ray before the
// failed-save call (same shape as saveProcessing.eye-rays.test.js).
function ctxRay(row, ray) {
    return { ...ray, save_dc: row.save_dc };
}

const BH_ROW = rayRow('Beholder');    // d10 table, DC 16
const ZOMBIE_ROW = rayRow('Beholder Zombie'); // d4 table, DC 14

function tes() {
    return runtimeStore['campaign.targetEffects'] || [];
}
function activeConditions() {
    return runtimeStore[`${T}.activeConditions`] || [];
}
function effectKeys(effects) {
    return effects.map(e => `${e.type}|${e.effectKey ?? e.condition}`).sort();
}
function reset() {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    logs.length = 0;
    expirations.length = 0;
    csCreatures = [];
}

async function stage(ray, attacker = BH, row = BH_ROW) {
    await applyEyeRayFailedGrants({ campaignName: C, attackerName: attacker, targetName: T, ray: ctxRay(row, ray) });
}

// Every expectation on this disk ray row is derived from the row itself:
// exact te set = te_grants, ONE clock whose rounds and effect list match
// clock_rounds / te_grants / conditions, ladder branches per ladder field.
async function assertRayGrant(row, ray, attacker) {
    await stage(ray, attacker, row);
    const teKeys = tes().filter(te => te.target === T).map(te => te.effect).sort();

    if (ray.ladder === 'paralyzed') {
        expect(activeConditions()).toEqual(['paralyzed']);
        expect(teKeys).toEqual([EYE_RAY_PARALYZED_TE]);
        expect(tes().find(te => te.effect === EYE_RAY_PARALYZED_TE)).toMatchObject({
            source: attacker, dc: row.save_dc, saveType: 'CON', stage: 'paralyzed',
        });
        expect(expirations).toHaveLength(1);
        // Owner-law reversion 2026-11-29: disk "After 1 minute, it succeeds
        // automatically" ⇒ FINITE 10 rounds (1 minute at 1 round = 6
        // seconds) + until:'combat' marker. Strongest form: full-payload
        // toEqual with raw-arg capture (a missing until:'combat' byte can
        // never slip through — toMatchObject let one before).
        expect(expirations[0]).toEqual({
            attackerName: attacker,
            targetName: T,
            campaignName: C,
            rounds: 10,
            until: 'combat',
            effects: [
                { type: 'condition', condition: 'paralyzed' },
                { type: 'remove_target_effect', effectKey: EYE_RAY_PARALYZED_TE, source: attacker, target: T },
            ],
        });
        expect(logs.some(e => e.type === 'condition' && e.condition === 'Paralyzed' && /Paralyzing Ray/.test(e.sourceAbility))).toBe(true);
    } else if (ray.ladder === 'petrification') {
        expect(activeConditions()).toEqual(['restrained']);
        expect(teKeys).toEqual([EYE_RAY_PETRIFYING_TE]);
        expect(tes().find(te => te.effect === EYE_RAY_PETRIFYING_TE)).toMatchObject({
            source: attacker, dc: row.save_dc, saveType: 'CON', stage: 'restrained',
        });
        expect(expirations).toHaveLength(0); // repeat save owns the clock — never two racing
        expect(logs.some(e => e.type === 'condition' && e.condition === 'Restrained' && /Petrification Ray/.test(e.sourceAbility))).toBe(true);
    } else {
        expect(teKeys).toEqual([...(ray.te_grants || [])].sort());
        expect(activeConditions()).toEqual([]); // plain condition legs ride the standard seam
        for (const te of tes().filter(te => te.target === T)) {
            expect(te.saveType).toBe(String(ray.save_ability).toUpperCase());
        }
        if (ray.te_grants?.includes('telekinetic_movement')) {
            expect(tes().find(te => te.effect === 'telekinetic_movement').value).toBe(30);
        }
        const hasClock = Number(ray.clock_rounds) > 0;
        expect(expirations).toHaveLength(hasClock ? 1 : 0);
        if (hasClock) {
            // Law-true disk counts pass through UNCHANGED (charm 600 = 1 h ×
            // 600, sleep 10 = 1 min × 10 at 1 round = 6 seconds) and the
            // SWEEP CLASS is derived from the authored count: clock_rounds:2
            // sub-minute rows ride PLAIN FINITE clocks with NO marker
            // (expirationQueue.js SWEEP_CLASS_SEAMS: no class = drains at no
            // sweep seam); the 1-minute sleep row carries 'combat'; the
            // 1-hour charm row carries 'rest' (≥1h <24h).
            const rounds = Number(ray.clock_rounds);
            const expectedUntil = rounds < 10 ? null : rounds < 600 ? 'combat' : rounds < 14400 ? 'rest' : 'longRest';
            expect(expirations[0]).toMatchObject({ attackerName: attacker, targetName: T, campaignName: C, rounds, until: expectedUntil });
            if (expectedUntil === null) {
                expect('until' in expirations[0]).toBe(true); // caller passes the null verdict explicitly
                expect(expirations[0].until).toBeNull();
            }
            const expected = [
                ...(ray.te_grants || []).map(effectKey => ({ type: 'remove_target_effect', effectKey })),
                ...(ray.conditions || []).map(condition => ({ type: 'condition', condition })),
            ];
            expect(effectKeys(expirations[0].effects)).toEqual(effectKeys(expected));
            expect(expirations[0].effects.every(e => e.type !== 'remove_target_effect' || (e.source === attacker && e.target === T))).toBe(true);
        }
    }
}

beforeEach(reset);

describe('MA-0374/MA-0383 applyEyeRayFailedGrants — every ray on both disk tables', () => {
    it('Beholder d10 + Beholder Zombie d4: exact te grants, conditions, and ONE clock per authored row (DC 16 / DC 14)', async () => {
        expect(BH_ROW.rays).toHaveLength(10);
        expect(ZOMBIE_ROW.rays).toHaveLength(4);
        for (const [row, attacker] of [[BH_ROW, BH], [ZOMBIE_ROW, ZB]]) {
            for (const ray of row.rays) {
                reset();
                await assertRayGrant(row, ray, attacker);
            }
        }
    });

    it('ray-less / target-less calls are inert', async () => {
        const slowing = ctxRay(BH_ROW, pickRay(BH_ROW, 'slowing'));
        await applyEyeRayFailedGrants({ campaignName: C, attackerName: BH, targetName: null, ray: slowing });
        await applyEyeRayFailedGrants({ campaignName: C, attackerName: BH, targetName: T, ray: null });
        await applyEyeRayFailedGrants({ campaignName: C, attackerName: BH, targetName: T });
        expect(tes()).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(logs).toHaveLength(0);
    });
});

describe('MA-0374 applyEyeRaysTurnEnd ladders', () => {
    function npc(con) {
        csCreatures = [{ name: T, type: 'monster', saveBonuses: { con: con } }];
    }

    it('no staged te → not handled', async () => {
        expect((await applyEyeRaysTurnEnd(C, T)).handled).toBe(false);
        expect(logs).toHaveLength(0);
    });

    it('paralyzing ladder vs NPC: fail holds Paralyzed; next-turn success sheds te + condition', async () => {
        await stage(pickRay(BH_ROW, 'paralyzing'));
        npc(-20); // roll(1-20) − 20 < DC 16: deterministic fail
        const fail = await applyEyeRaysTurnEnd(C, T);
        expect(fail).toMatchObject({ handled: true, success: false });
        expect(fail.roll).toBeGreaterThanOrEqual(1);
        expect(fail.roll).toBeLessThanOrEqual(20);
        expect(fail.total).toBe(fail.roll - 20);
        expect(tes().some(te => te.effect === EYE_RAY_PARALYZED_TE)).toBe(true);
        expect(activeConditions()).toContain('paralyzed');
        expect(logs.some(e => e.type === 'save_result' && e.rollType === 'save-paralyzing-repeat' && !e.success && e.saveDc === BH_ROW.save_dc)).toBe(true);

        logs.length = 0;
        npc(20); // roll + 20 ≥ DC 16: deterministic success
        const win = await applyEyeRaysTurnEnd(C, T);
        expect(win).toMatchObject({ handled: true, success: true });
        expect(win.total).toBe(win.roll + 20);
        expect(tes().some(te => te.effect === EYE_RAY_PARALYZED_TE)).toBe(false);
        expect(activeConditions()).not.toContain('paralyzed');
        expect(logs.some(e => e.type === 'condition' && e.action === 'removed' && e.condition === 'Paralyzed')).toBe(true);
    });

    it('petrification ladder: failed repeat save escalates Restrained → Petrified; successful one sheds Restrained', async () => {
        await stage(pickRay(BH_ROW, 'petrification'));
        npc(-20);
        const fail = await applyEyeRaysTurnEnd(C, T);
        expect(fail).toMatchObject({ handled: true, success: false });
        expect(activeConditions()).toEqual(['petrified']);
        expect(tes().some(te => te.effect === EYE_RAY_PETRIFYING_TE)).toBe(false);
        expect(logs.some(e => e.type === 'condition' && e.condition === 'Petrified')).toBe(true);
        expect(logs.some(e => e.type === 'save_result' && e.rollType === 'save-petrification-repeat' && !e.success && e.saveDc === BH_ROW.save_dc)).toBe(true);

        // Fresh staging — the failed repeat retired the ladder (te cleared).
        reset();
        await stage(pickRay(BH_ROW, 'petrification'));
        npc(20);
        const win = await applyEyeRaysTurnEnd(C, T);
        expect(win).toMatchObject({ handled: true, success: true });
        expect(activeConditions()).toEqual([]);
        expect(tes().some(te => te.effect === EYE_RAY_PETRIFYING_TE)).toBe(false);
        expect(logs.some(e => e.type === 'condition' && e.action === 'removed' && e.condition === 'Restrained')).toBe(true);
    });

    it('PC repeat saves route through the queued prompt: beholder DC 16 success sheds, zombie DC 14 fail holds', async () => {
        await stage(pickRay(BH_ROW, 'paralyzing'));
        csCreatures = [{ name: T, type: 'player' }];
        const winPromise = applyEyeRaysTurnEnd(C, T);
        nextSaveResolve({ roll: 19, saveBonus: 5, success: true });
        expect(await winPromise).toMatchObject({ handled: true, success: true, roll: 19, total: 24 });
        const promptRow = logs.find(e => e.type === 'ability_use' && e.description.includes(`repeats its Constitution save (DC ${BH_ROW.save_dc})`));
        expect(promptRow.promptId).toBe('prompt-1');
        expect(tes().some(te => te.effect === EYE_RAY_PARALYZED_TE)).toBe(false);

        reset();
        await stage(pickRay(ZOMBIE_ROW, 'paralyzing'), ZB, ZOMBIE_ROW);
        csCreatures = [{ name: T, type: 'player' }];
        logs.length = 0;
        const failPromise = applyEyeRaysTurnEnd(C, T);
        nextSaveResolve({ roll: 3, saveBonus: 0, success: false });
        expect(await failPromise).toMatchObject({ handled: true, success: false, roll: 3, total: 3 });
        const saveRow = logs.find(e => e.type === 'save_result' && e.rollType === 'save-paralyzing-repeat');
        expect(saveRow).toMatchObject({ saveDc: ZOMBIE_ROW.save_dc, saveType: 'CON', success: false });
        expect(activeConditions()).toContain('paralyzed');
    });
});

// F25 census 2026-12-21 (no-fallbacks law): the retired `?? 16` backstops on
// this lane were FABRICATIONS — eye-ray rows author per-monster statblock DCs
// on the action row (Gazer 12 / Spectator 12 / Beholder Zombie 14 / Beholder
// 16 / Death Tyrant 17 / Elemental Cataclysm 23); a fabricated 16 was wrong
// for every monster but the Beholder. A missing save_dc is now refused LOUDLY
// at BOTH consumption points (grant + turn-end) — zero writes, no guessed DC.
describe('F25 census flips — missing save_dc refusals (no fabricated DC 16)', () => {
    it('grant leg: a ray with NO save_dc refuses the Paralyzed ladder — ZERO te/condition/clock/log writes, loud console.error naming the ray', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const para = pickRay(BH_ROW, 'paralyzing'); // the ray itself carries no save_dc — the ROW does
        await applyEyeRayFailedGrants({ campaignName: C, attackerName: BH, targetName: T, ray: para });

        expect(tes()).toHaveLength(0);
        expect(activeConditions()).toEqual([]);
        expect(expirations).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[beholderEyeRayService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO save_dc'))).toBe(true);
        err.mockRestore();
    });

    it('grant leg: a ray with NO save_dc refuses the Petrification ladder — ZERO te/condition/clock/log writes, loud console.error naming the ray', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const petr = pickRay(BH_ROW, 'petrification');
        await applyEyeRayFailedGrants({ campaignName: C, attackerName: BH, targetName: T, ray: petr });

        expect(tes()).toHaveLength(0);
        expect(activeConditions()).toEqual([]);
        expect(expirations).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[beholderEyeRayService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO save_dc'))).toBe(true);
        err.mockRestore();
    });

    it('turn-end leg: a staged te with NO dc refuses its repeat save — handled:false, ZERO new writes/logs/prompt, condition + te untouched, loud console.error', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        // Stage the real ladder, then drop the dc byte (the sparse-GM / lost-
        // transport shape the retired `?? 16` used to paper over).
        await stage(pickRay(BH_ROW, 'paralyzing'));
        const [te] = tes();
        const dcLess = { ...te };
        delete dcLess.dc;
        runtimeStore['campaign.targetEffects'] = [dcLess];
        logs.length = 0;
        csCreatures = [{ name: T, type: 'monster', saveBonuses: { con: 20 } }]; // would SUCCEED at any DC — proves no roll happened

        const res = await applyEyeRaysTurnEnd(C, T);

        expect(res).toEqual({ handled: false });
        expect(logs).toHaveLength(0);
        expect(activeConditions()).toContain('paralyzed'); // condition untouched by the refusal
        expect(tes()[0]).toBe(dcLess); // te byte-untouched (same reference — no mutation, no rewrite)
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[beholderEyeRayService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO dc'))).toBe(true);
        err.mockRestore();
    });
});