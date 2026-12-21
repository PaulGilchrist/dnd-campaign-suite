// @maintained-by-ai 2026-12-13
// frightfulPresenceService UNIT lane (MA-0048 family): track — te envelope +
// ONE merged owner-law finite clock + tracked log byte-exact, #1368(c) re-arm
// dedup, bad-arg no-op guard, ≥1-minute producer guard, log-failure
// resilience; turn-END repeat consumer (MA-0048) — unarmed no-op, PC prompt
// lane (#1368(a) ability derived from the te bytes, never hardcoded), NPC
// auto-roll with the inclusive total==DC boundary, #1368(b) bonus keys the
// SAME ability (never the cross-ability fallback), success/failure legs; and
// the grantFrightfulPresenceImmunity emitter unit — 24h immunity te +
// DAY-SCALE clock + granted log + re-grant dedup — plus the sweep-class seam
// matrix (entryDrainsAtSweepSeam). Owner duration law (AGENTS.md restated
// 2026-11-29): 1 round = 6 seconds; the frightened face is a FINITE 10-round
// count + until:'combat'; the 24h immunity is a FINITE 14400-round count +
// until:'longRest' (drained ONLY by a long rest, count maturity, or a manual
// GM action — never an initiative roll or a short rest); `rounds: Infinity`
// RETIRED.
// Owned elsewhere — do not duplicate here: disk-row → arm end-to-end +
// duration_minutes forwarding — hooks/combat/saveProcessing.frightful-
// presence.test.js; Adult White / Ancient Black disk-row shapes —
// MonsterCardModal.{adult-white,ancient-black}-fp.test.jsx (those files cite
// this suite as the service-lane canon for arming / repeat-save / immunity);
// NB-1 delegation leg + reload-merge race + loud unregistered-fire —
// clearExpirationEffects.frightful-presence.test.js; finite-clock count
// maturity — expirationQueue.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { applyFrightfulPresenceTurnEnd, trackFrightfulPresence, grantFrightfulPresenceImmunity, FP_TE_EFFECT, FP_IMMUNITY_TE_EFFECT } from './frightfulPresenceService.js';

const runtimeStore = {};
const writes = [];
const logs = [];
const expirations = [];
const registered = [];
const listenerOpts = [];
let csCreatures = [];
let saveOutcome = { roll: 20, saveBonus: 5, total: 25, success: true };
let logFailure = null; const LOG_DOWN = new Error('log service down');
// Argument-keyed strict runtime: ANY unplanned read explodes (#1367 bar).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => {
        const k = `${name}.${key}`;
        if (!(k in runtimeStore)) throw new Error(`unexpected runtime read ${k}`);
        return runtimeStore[k];
    },
    setRuntimeValue: (name, key, value) => { const k = `${name}.${key}`; writes.push(k); runtimeStore[k] = value; return Promise.resolve(); },
    // Drain-to-evict: delete keeps the key SEEDED but null — the honest value
    // the real store answers for an absent key — and counts as one write seam.
    // Load-bearing: the real writeTargetEffectsBucket evicts an emptied te
    // bucket through it.
    deleteRuntimeKey: (name, key) => { const k = `${name}.${key}`; writes.push(k); runtimeStore[k] = null; return Promise.resolve(); },
}));
vi.mock('../../ui/logService.js', () => ({ addEntry: (_campaign, entry) => { logs.push(entry); return logFailure ? Promise.reject(LOG_DOWN) : Promise.resolve(); } }));
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: () => ({ creatures: csCreatures }),
}));
vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: (_campaign, opts) => {
        listenerOpts.push(opts);
        return { promise: Promise.resolve(saveOutcome) };
    },
}));
vi.mock('../effects/expirationQueue.js', () => ({ addExpiration: (entry) => { expirations.push(entry); } }));
vi.mock('../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: (_campaign, targetName, effectKey, source, extra = {}) => {
        registered.push({ targetName, effectKey, source, ...extra });
        // Real registerTargetEffect dedups target+effect+source (fix#93) and
        // WRITES campaign.targetEffects — mirror both so the service's #1368(c)
        // re-arm guard sees a live te exactly as production does.
        const list = runtimeStore['campaign.targetEffects'] || (runtimeStore['campaign.targetEffects'] = []);
        const te = { target: targetName, effect: effectKey, source, ...extra };
        const i = list.findIndex(x => x.target === targetName && x.effect === effectKey && x.source === source);
        if (i >= 0) list[i] = te; else list.push(te);
    },
}));

const k2 = (name, key) => `${name}.${key}`;
const CAMPAIGN = 'test-campaign';
const DRACOLICH = 'Adult Blue Dracolich 1';
const WHITE = 'Adult White Dragon 1';
const TARGET = 'ElderPaladin';
const ARMED_TE = { target: TARGET, effect: FP_TE_EFFECT, source: DRACOLICH, condition: 'frightened', saveType: 'Wisdom', dc: 18, duration: '1_minute', autoSuccessMinutes: 1, until: 'combat' };
const seed = (entries) => Object.assign(runtimeStore, entries);
const teFor = (t) => (runtimeStore['campaign.targetEffects'] || []).find(te => te.effect === FP_TE_EFFECT && te.target === t);
const immunityFor = (t) => registered.find(r => r.effectKey === FP_IMMUNITY_TE_EFFECT && r.targetName === t);
const logWith = (prop, value) => logs.find(l => l[prop] === value);

beforeEach(() => {
    vi.restoreAllMocks();
    Object.keys(runtimeStore).forEach(k => delete runtimeStore[k]);
    [writes, logs, expirations, registered, listenerOpts].forEach(a => { a.length = 0; });
    csCreatures = [];
    saveOutcome = { roll: 20, saveBonus: 5, total: 25, success: true };
    logFailure = null;
});
afterEach(() => { vi.restoreAllMocks(); });

describe('trackFrightfulPresence (arm lane, MA-0048)', () => {
    it('failed-save arming writes ONE te envelope + ONE merged owner-law finite clock (rounds: 10 + until:combat marker — strip te + Frightened, then immunity-grant leg) + ONE tracked log, byte-exact', async () => {
        seed({ 'campaign.targetEffects': [] }); // re-arm guard read (#1368c) — fresh arm on empty te
        await trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveType: 'Wisdom', saveDc: 18 });
        expect(registered).toEqual([{ targetName: TARGET, effectKey: FP_TE_EFFECT, source: DRACOLICH, condition: 'frightened', saveType: 'Wisdom', dc: 18, duration: '1_minute', autoSuccessMinutes: 1, until: 'combat' }]);
        expect(expirations).toEqual([{ attackerName: DRACOLICH, targetName: TARGET, campaignName: CAMPAIGN, rounds: 10, until: 'combat', effects: [
            { type: 'remove_target_effect', effectKey: FP_TE_EFFECT, source: DRACOLICH, target: TARGET },
            { type: 'condition', condition: 'frightened' },
            { type: 'frightful_presence_immunity_grant' },
        ] }]);
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'frightful_presence_tracked', characterName: TARGET, sourceName: DRACOLICH, abilityName: 'Frightful Presence' });
        expect(logs[0].description).toBe("ElderPaladin is Frightened by Adult Blue Dracolich 1's Frightful Presence (DC 18) — repeats the save at the end of each of its turns (auto-succeeds after 1 minute — lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier), then ElderPaladin is immune to Adult Blue Dracolich 1's Frightful Presence for 24 hours (14400 rounds; a long rest ends it early).");
        expect(typeof logs[0].timestamp).toBe('number');
        expect(writes).toEqual([]); // te/clock exit via mocked seams; zero raw store writes
    });
    it('#1368(c) re-arm dedup: repeat trigger vs a live same-source te arms NOTHING — zero new te writes, zero duplicate clocks, zero logs; first-trigger envelope byte-intact; a DIFFERENT source still arms its own te + clock', async () => {
        seed({ 'campaign.targetEffects': [] });
        const arm = () => trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveType: 'Wisdom', saveDc: 18 });
        await arm(); // trigger 1 arms te + clock (pre-fix trigger 2 appended a second clock)
        const firstTe = teFor(TARGET);
        await arm(); // trigger 2 (FP re-used next round vs the same frightened target)
        await arm(); // trigger 3
        expect(registered).toHaveLength(1);
        expect(expirations).toHaveLength(1); // pre-fix: 3 stacked clocks each firing its own immunity-grant leg at expiry
        expect(logs.filter(l => l.automationType === 'frightful_presence_tracked')).toHaveLength(1);
        expect(teFor(TARGET)).toEqual(firstTe);
        // distinct source = distinct RAW effect — must still arm
        await trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: WHITE, targetName: TARGET, saveType: 'Charisma', saveDc: 14 });
        expect(registered).toHaveLength(2);
        expect(expirations).toHaveLength(2);
        expect(runtimeStore['campaign.targetEffects']).toHaveLength(2);
    });
    it('guards real tables: missing campaign/attacker/target or nullish saveDc (pre-fix rows carry no save_dc) arms NOTHING, logs nothing, writes nothing', async () => {
        const bad = [
            {},
            { campaignName: CAMPAIGN },
            { attackerName: DRACOLICH },
            { campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET }, // saveDc missing
            { campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveDc: null },
            { campaignName: '', attackerName: DRACOLICH, targetName: TARGET, saveDc: 18 }, // falsy campaign
        ];
        for (const arg of bad) await trackFrightfulPresence(arg);
        expect([registered, expirations, logs, writes]).toEqual([[], [], [], []]);
    });
    it('log-service failure cannot desync the arm: te + clock still written once, identical Error surfaced with exact console prefix, promise resolves', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        logFailure = LOG_DOWN;
        seed({ 'campaign.targetEffects': [] });
        await expect(trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveType: 'Wisdom', saveDc: 18 })).resolves.toBeUndefined();
        expect(registered).toHaveLength(1);
        expect(expirations).toHaveLength(1);
        expect(errSpy).toHaveBeenCalledWith('[frightfulPresenceService:tracked]', LOG_DOWN);
    });
    it('loud producer-contract guard: a missing/invalid/sub-minute autoSuccessMinutes throws BEFORE any state write — zero te, zero clocks, zero logs, zero writes; console.error fires first', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const bad of [0, -5, 0.5, 'two', null, NaN]) {
            await expect(trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveType: 'Wisdom', saveDc: 18, autoSuccessMinutes: bad })).rejects.toThrow('trackFrightfulPresence requires autoSuccessMinutes >= 1 — never a fabricated round clock');
        }
        expect(errSpy).toHaveBeenCalledWith('[frightfulPresenceService] refusing to arm frightful_presence without a ≥1-minute authored duration (finite count at 1 round = 6 seconds + until:combat marker) — got', 0);
        expect([registered, expirations, logs, writes]).toEqual([[], [], [], []]);
    });
    it('sweep-class matrix (owner duration law): the frightened clock is a FINITE 10-round until:combat entry (a new initiative roll drains it); the immunity clock is a FINITE 14400-round until:longRest entry (NEVER an initiative roll or a short rest — longRest seam, count maturity, or manual GM only)', async () => {
        const { entryDrainsAtSweepSeam } = await vi.importActual('../effects/expirationQueue.js');
        seed({ 'campaign.targetEffects': [] });
        await trackFrightfulPresence({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, saveType: 'Wisdom', saveDc: 18 });
        expect(expirations[0]).toMatchObject({ rounds: 10, until: 'combat' }); // exact 10 also disproves the retired Infinity sentinel
        await grantFrightfulPresenceImmunity({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, reason: 'effect ended' });
        expect(expirations[1]).toMatchObject({ rounds: 14400, until: 'longRest' }); // day-scale class — NOT 'combat', NOT absent
        // expirationQueue.js SWEEP_CLASS_SEAMS: longRest: ['longRest']
        expect(entryDrainsAtSweepSeam(expirations[0], 'newCombat')).toBe(true);
        expect(entryDrainsAtSweepSeam(expirations[1], 'newCombat')).toBe(false);
        expect(entryDrainsAtSweepSeam(expirations[1], 'shortRest')).toBe(false);
        expect(entryDrainsAtSweepSeam(expirations[1], 'longRest')).toBe(true);
    });
});

describe('applyFrightfulPresenceTurnEnd (MA-0048 turn-END consumer)', () => {
    it('unarmed target → { handled: false } with zero writes, logs, prompts, clocks', async () => {
        seed({ 'campaign.targetEffects': [] });
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: false });
        expect([writes, logs, listenerOpts, expirations, registered]).toEqual([[], [], [], [], []]);
    });
    // F25 census 2026-12-21 FLIP (no-fallbacks law): the retired `?? 18` was a
    // FABRICATION on this MULTI-monster lane — FP disk rows author per-monster
    // statblock DCs (Adult White 14 / Adult Black 17 / Tarrasque 17 / Dracolich
    // 18 / Ancient White 18 / Ancient Black 21 / Adult Gold 21 / Smaug 22 /
    // Tiamat 26); 18 matched only Dracolich + Ancient White. A dc-less te is a
    // data hole: REFUSE the repeat save LOUDLY, zero writes.
    it('F25 flip: a dc-less te is REFUSED LOUDLY — handled:false, ZERO writes/logs/prompts/clocks, te + condition byte-untouched, loud console.error naming the missing dc', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        csCreatures = [{ name: TARGET, type: 'npc', saveBonuses: { wis: -2 } }]; // would succeed at DC 18 — proves no roll happened
        const dcLess = { ...ARMED_TE };
        delete dcLess.dc;
        seed({ 'campaign.targetEffects': [dcLess], [k2(TARGET, 'activeConditions')]: ['frightened'] });

        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: false });
        expect([writes, logs, listenerOpts, expirations, registered]).toEqual([[], [], [], [], []]);
        expect(runtimeStore[k2(TARGET, 'activeConditions')]).toEqual(['frightened']); // condition untouched
        expect(teFor(TARGET)).toBe(dcLess); // te byte-untouched (same reference — no mutation, no rewrite)
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[frightfulPresenceService]'));
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('carries NO dc'))).toBe(true);
    });
    it('PC success: exact WIS prompt (dcSuccess none), sheds Frightened + strips te (write budget exactly those two keys), registers 24h immunity te + clock, logs save-fp-repeat / condition removed / granted', async () => {
        csCreatures = [{ name: TARGET, type: 'player' }];
        seed({ 'campaign.targetEffects': [ARMED_TE], [k2(TARGET, 'activeConditions')]: ['frightened'] });
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: true, success: true, roll: 20, total: 25 });
        expect(listenerOpts).toEqual([{ targetName: TARGET, saveType: 'WIS', saveDc: 18, dcSuccess: 'none', condition: 'Frightful Presence (repeat save)' }]);
        expect(runtimeStore[k2(TARGET, 'activeConditions')]).toEqual([]);
        expect(teFor(TARGET)).toBeUndefined();
        expect(immunityFor(TARGET)).toEqual({ targetName: TARGET, effectKey: FP_IMMUNITY_TE_EFFECT, source: DRACOLICH, duration: '24_hours', rounds: 14400, until: 'longRest' });
        expect(expirations).toEqual([{ attackerName: DRACOLICH, targetName: TARGET, campaignName: CAMPAIGN, rounds: 14400, until: 'longRest', effects: [{ type: 'remove_target_effect', effectKey: FP_IMMUNITY_TE_EFFECT, source: DRACOLICH, target: TARGET }] }]);
        expect(writes).toEqual([k2(TARGET, 'activeConditions'), 'campaign.targetEffects']);
        expect(logWith('rollType', 'save-fp-repeat')).toMatchObject({ type: 'save_result', characterName: DRACOLICH, targetName: TARGET, success: true, roll: 20, saveBonus: 5, total: 25, saveDc: 18, saveType: 'Wisdom' });
        expect(logWith('action', 'removed')).toMatchObject({ type: 'condition', characterName: TARGET, condition: 'Frightened', reason: 'Frightful Presence ends (repeat save succeeded)', sourceName: DRACOLICH });
        expect(logWith('automationType', 'frightful_presence_immunity_granted').description).toBe("ElderPaladin is immune to Adult Blue Dracolich 1's Frightful Presence for the next 24 hours (14400 rounds; a long rest ends it early) — repeat save succeeded.");
    });
    it('PC failure keeps Frightened + te byte-intact: zero store writes, zero clocks, zero immunity registrations, remains-Frightened wording', async () => {
        csCreatures = [{ name: TARGET, type: 'player' }];
        seed({ 'campaign.targetEffects': [ARMED_TE], [k2(TARGET, 'activeConditions')]: ['frightened'] });
        saveOutcome = { roll: 4, saveBonus: 5, success: false };
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: true, success: false, roll: 4, total: 9 });
        expect(runtimeStore[k2(TARGET, 'activeConditions')]).toEqual(['frightened']);
        expect(teFor(TARGET)).toEqual(ARMED_TE);
        expect([registered, expirations, writes]).toEqual([[], [], []]);
        expect(logWith('rollType', 'save-fp-repeat').description).toBe("ElderPaladin failed its repeat Wisdom save (DC 18, rolled 4 + 5 = 9) — remains Frightened.");
    });
    it('NPC auto-roll: no PC prompt, saveBonuses.wis mapped, inclusive boundary total == DC succeeds and ends the effect', async () => {
        csCreatures = [{ name: TARGET, type: 'npc', saveBonuses: { wis: -2 } }];
        seed({ 'campaign.targetEffects': [ARMED_TE], [k2(TARGET, 'activeConditions')]: ['frightened'] });
        vi.spyOn(Math, 'random').mockReturnValue(0.99); // roll 20 + (-2) = 18 == DC 18
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: true, success: true, roll: 20, total: 18 });
        expect(listenerOpts).toEqual([]);
        expect(runtimeStore[k2(TARGET, 'activeConditions')]).toEqual([]);
        expect(teFor(TARGET)).toBeUndefined();
        expect(immunityFor(TARGET)).toMatchObject({ rounds: 14400 });
    });
    it('#1368(b) bonus killer: over a Charisma te the NPC auto-roll pays saveBonuses.cha — NEVER the wis value (pre-fix ?? saveBonuses?.wis cross-ability fallback returned 99; pin is cha-keyed)', async () => {
        csCreatures = [{ name: TARGET, type: 'npc', saveBonuses: { wis: 99, cha: 2 } }];
        seed({ 'campaign.targetEffects': [{ ...ARMED_TE, source: WHITE, saveType: 'Charisma', dc: 14 }], [k2(TARGET, 'activeConditions')]: ['frightened'] });
        vi.spyOn(Math, 'random').mockReturnValue(0); // roll 1 + 2 = 3 < DC 14
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: true, success: false, roll: 1, total: 3 });
        const repeat = logWith('rollType', 'save-fp-repeat');
        expect(repeat).toMatchObject({ saveType: 'Charisma', saveDc: 14, saveBonus: 2, roll: 1, total: 3, success: false });
        expect(repeat.description).toBe("ElderPaladin failed its repeat Charisma save (DC 14, rolled 1 + 2 = 3) — remains Frightened.");
        expect([registered, expirations]).toEqual([[], []]); // failure leg stays write-free
    });
    it('#1368(a) prompt ability derives from the te bytes: a Charisma te asks CHA (pre-fix hardcoded WIS made the PC roll the wrong save)', async () => {
        csCreatures = [{ name: TARGET, type: 'player' }];
        seed({ 'campaign.targetEffects': [{ ...ARMED_TE, source: WHITE, saveType: 'Charisma', dc: 14 }], [k2(TARGET, 'activeConditions')]: ['frightened'] });
        expect(await applyFrightfulPresenceTurnEnd(CAMPAIGN, TARGET)).toEqual({ handled: true, success: true, roll: 20, total: 25 });
        // SavePromptModal renders (saveType).toUpperCase() and rolls
        // saveBonuses[normalizeSaveType(saveType).toLowerCase()] — 'CHA' →
        // CHARISMA label + cha bonus (pre-fix 'WIS' made the PC roll Wisdom).
        expect(listenerOpts).toEqual([{ targetName: TARGET, saveType: 'CHA', saveDc: 14, dcSuccess: 'none', condition: 'Frightful Presence (repeat save)' }]);
        expect(logWith('rollType', 'save-fp-repeat')).toMatchObject({ saveType: 'Charisma', saveDc: 14, success: true });
    });
});

describe('grantFrightfulPresenceImmunity (emitter unit; production entries = turn-END success leg + NB-1 expiry leg)', () => {
    it('writes the 24h immunity te (14400 rounds, until:longRest) + matching clock + granted log interpolating the reason; a same-source re-grant writes NOTHING (no duplicate clock/log); a distinct source still grants', async () => {
        seed({ 'campaign.targetEffects': [] }); // re-arm guard read (#1368c mirror)
        await grantFrightfulPresenceImmunity({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, reason: 'repeat save succeeded' });
        expect(registered).toEqual([{ targetName: TARGET, effectKey: FP_IMMUNITY_TE_EFFECT, source: DRACOLICH, duration: '24_hours', rounds: 14400, until: 'longRest' }]);
        expect(expirations).toEqual([{ attackerName: DRACOLICH, targetName: TARGET, campaignName: CAMPAIGN, rounds: 14400, until: 'longRest', effects: [{ type: 'remove_target_effect', effectKey: FP_IMMUNITY_TE_EFFECT, source: DRACOLICH, target: TARGET }] }]);
        expect(logs).toHaveLength(1);
        expect(logWith('automationType', 'frightful_presence_immunity_granted').description).toBe("ElderPaladin is immune to Adult Blue Dracolich 1's Frightful Presence for the next 24 hours (14400 rounds; a long rest ends it early) — repeat save succeeded.");
        // #1368(c) mirror: a live same-source immunity te means its 14400-round
        // clock is already armed — re-granting must append nothing.
        await grantFrightfulPresenceImmunity({ campaignName: CAMPAIGN, attackerName: DRACOLICH, targetName: TARGET, reason: 'effect ended' });
        expect(registered).toHaveLength(1);
        expect(expirations).toHaveLength(1);
        expect(logs).toHaveLength(1);
        await grantFrightfulPresenceImmunity({ campaignName: CAMPAIGN, attackerName: WHITE, targetName: TARGET, reason: 'effect ended' });
        expect(registered).toHaveLength(2);
        expect(expirations).toHaveLength(2);
        expect(runtimeStore['campaign.targetEffects']).toHaveLength(2);
    });
});