// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0248: Ancient Silver Dragon Paralyzing Breath (paralyzingBreathService —
// PRODUCER lane, MA-0068 staged-sleep shape / MA-0102 weakening sibling): the
// first failed CON save stages Incapacitated + the paralyzing_staged te (NO
// caster concentration, NO damage-wake consumer); the turn-END seam
// (navigationHandlers applyOutgoingTurnEndPasses) repeats the CON save — a
// first fail escalates Incapacitated → Paralyzed on the OWNER-LAW finite
// clock (AGENTS.md 2026-11-29: 1 round = 6 seconds — the te's authored
// paralyzed_minutes × 10 = 10 rounds, carrying the until:'combat' sweep
// marker; maturity OR sweep, whichever hits first — `rounds: Infinity` is
// RETIRED; the retired CLA-334 minutes×10 laundering and its
// DEFAULT_PARALYZED_ROUNDS fabrication stay DELETED — the count is DERIVED
// from the transported authored minutes, a transport missing its bytes
// throws LOUD), every
// later repeat save ends the whole effect on a success (>= tie boundary
// pinned). Disk canon is read PROGRAMMATICALLY from
// public/data/monsters.json (no transcribed tables): Ancient Silver Dragon
// Paralyzing Breath save_dc 24 / save_type "Constitution" /
// staged_paralysis.paralyzed_minutes 1 (Adult Silver Dragon DC 20 is the
// near-miss twin: NO staged_paralysis — never stages here).
//
// #1295/#1390 CLASS fix#343 (multi-dragon te collision): writers always
// carried te.source (stageEffect :73 + the escalation remove_target_effect
// payload); readers NOW match effect+target+SOURCE (registry identity law
// registerTargetEffect :1508-1509, fix#112 weakeningBreath precedent). A
// second Ancient Silver Dragon re-staging the SAME target COEXISTS as its own
// ladder — no more silent takeover of the first dragon's envelope, and every
// mutation triple-matches so no collateral edits. Turn-END returns
// { handled, results[] } — one {source, success, roll, total} row per source
// instance (navigationHandlers caller ignores the value; these pins own it).
// Legacy/sourceless te: REFUSED — the turn-END never ladders a te without
// source and console.errors it loudly (producers never omit it; the staging
// dedup refuses to merge one: strict === survives it as its own row).
//
// Quirk pins preserved per-instance: a sparse GM-added te with NO dc is
// REFUSED LOUDLY (F25 census 2026-12-21 — the retired dc ?? 24 fabrication was
// wrong for the Silver Dragon Wyrmling's book 13; zero writes, no roll), while
// a dc-bearing sparse te falls back to the 'Paralyzing Breath' label / the
// rules-defined 1-minute authored duration
// (escalation clocks the finite 10-round owner-law count — sparse or
// not, the retired laundered numeric is never re-armed); the stage gate is strict lowercase
// 'paralyzed' (a capital-'Paralyzed' stage rides the stage-1 escalate leg)
// while condition filtering is case-INsensitive (lower(), applyCondition); a
// combat-summary miss means +0 saveBonus; the PC prompt envelope ??0-swallow
// logs "rolled 0 + 0 = 0". No wall-clock in this lane (no Date.now/setTimeout/
// setInterval anywhere in paralyzingBreathService.js).
//
// OWNERSHIP: this file owns the service staging + turn-END ladder legs. The
// picker→service wiring (stageParalysisTargets call args) is owned by
// SaveAttackAoeModal.staged-paralysis.test.jsx (it MOCKS this service), the
// registry bytes by targetEffectDefinitions.test.js, the disk row transport by
// MonsterCardModal.paralyzing-breath.test.jsx — not duplicated here.
//
// 2026-12-25 audit pass (re-maintain): ownership re-verified against all
// sibling files; every block re-classified KEEP (each pins a distinct
// falsifiable branch — producer envelope/dedup, NPC ladder walk incl. the
// con-vs-wis trap and >= tie boundary, PC prompt leg + ??0 quirk, both
// no-fallbacks refusal guards, sparse-te quirk legs, inert negative, log-
// rejection resilience, two-dragon independence, sourceless refusal, orphan
// re-stage, minute-derivation law, transport refusal it.each). One trim: the
// inert-negative fixture dropped 2 redundant sibling effect-keys (one === gate,
// two twins suffice). OBSERVATION (report-only, not a test gap): the
// options.skipSync plumbing at paralyzingBreathService.js:301/307 is never
// passed true by any caller — the sole production seam (navigationHandlers.js:
// 303) calls with no options — dead plumbing per the no-legacy/dead-code
// policy; no test pins it because no behavior depends on it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import {
    stageParalysisTargets,
    applyParalyzingBreathTurnEnd,
    PARALYZING_STAGED_TE,
} from './paralyzingBreathService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';

const campaignName = 'test-campaign';
const CASTER = 'Ancient Silver Dragon 1';
const CASTER2 = 'Ancient Silver Dragon 2';
const T1 = 'Thug 1';
const T2 = 'Thug 2';

// Disk canon, programmatic (drift-proof): the same #755 combat-scoped bytes
// MonsterCardModal stagedParalysisForAction transports at picker-arm time
// (paralyzed_minutes rides VERBATIM — the retired minutes×10 seam is gone).
const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const dragonRow = (Array.isArray(monsters) ? monsters : (monsters.monsters || Object.values(monsters)))
    .find(m => m.name === 'Ancient Silver Dragon');
const breathRow = [...(dragonRow.multi_actions || []), ...(dragonRow.actions || [])]
    .find(a => a.name === 'Paralyzing Breath');
const DISK_DC = breathRow.save_dc; // 24
const DISK_MINUTES = Number(breathRow.staged_paralysis.paralyzed_minutes); // 1

// Byte mirror of stageEffect()'s producer envelope — the real caller
// (SaveAttackAoeModal.applyStagedParalysisSave) passes exactly these
// disk-driven values: save_type 'Constitution' → te saveType 'CON'.
function stagedTe(overrides = {}) {
    return {
        target: T1,
        effect: PARALYZING_STAGED_TE,
        source: CASTER,
        condition: 'incapacitated',
        stage: 'incapacitated',
        dc: DISK_DC,
        saveType: 'CON',
        duration: 'staged_until_repeat_save',
        label: 'Paralyzing Breath',
        logLabel: 'Paralyzing Breath',
        paralyzedMinutes: DISK_MINUTES,
        until: 'combat',
        ...overrides,
    };
}

// ── Strict argument-keyed STATEFUL runtime store fake ─────────────────────
// Throws on any unexpected campaign, owner/key pairing, or unseeded prompt —
// no silent undefined branches. Reads return structural clones (real store
// fidelity); writes land in the store so reads-after-writes are honest,
// recurrence-provable state, and every write is budget-recorded with its
// skipSync POSITION.
let store, cs, writes, logs, prompts, expirations;

const jclone = (v) => JSON.parse(JSON.stringify(v)); // store values are JSON-safe

function assertScope(owner, key, campaign, op) {
    if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on ${op}`);
    const ok = owner === 'campaign' ? key === 'targetEffects' : key === 'activeConditions';
    if (!ok) throw new Error(`[test-fake] unexpected ${op} ${owner}.${key} (no concentration/damage reads allowed in this lane)`);
}

beforeEach(() => {
    vi.resetAllMocks();
    store = { campaign: { targetEffects: [] } };
    cs = { creatures: [] };
    writes = [];
    logs = [];
    prompts = [];
    expirations = [];

    getRuntimeValue.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'read');
        const bucket = store[owner];
        return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
    });
    setRuntimeValue.mockImplementation((owner, key, value, campaign, skipSync) => {
        assertScope(owner, key, campaign, 'write');
        if (!Array.isArray(value)) throw new Error(`[test-fake] write ${owner}.${key} must be an array, got ${typeof value}`);
        if (!store[owner]) store[owner] = {};
        store[owner][key] = jclone(value);
        writes.push({ owner, key, value: jclone(value), skipSync });
        return Promise.resolve();
    });
    // Drain-to-evict: the last-row drain DELETEs the key — the store mirror
    // faithfully loses the bucket (reads answer null; consumers guard with a
    // falsy fallback); the mutation census records the evict as an empty entry.
    deleteRuntimeKey.mockImplementation((owner, key, campaign) => {
        assertScope(owner, key, campaign, 'delete');
        if (store[owner]) delete store[owner][key];
        writes.push({ owner, key, value: [], skipSync: false });
        return Promise.resolve();
    });
    addEntry.mockImplementation((campaign, entry) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on addEntry`);
        logs.push(jclone(entry));
        return Promise.resolve();
    });
    getCombatSummary.mockImplementation((campaign) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCombatSummary`);
        return cs;
    });
    // Player legs must seed their prompt outcome explicitly — an unseeded
    // repeat-save prompt is a test bug, so THROW instead of hang.
    createSaveListener.mockImplementation(() => {
        throw new Error('[test-fake] unexpected save prompt — seed createSaveListener first');
    });
    // Raw reference (NOT jclone): the escalation clock is a raw-arg capture,
    // so a missing until:'combat' byte can never slip through a JSON clone.
    addExpiration.mockImplementation((entry) => { expirations.push(entry); });
});

afterEach(() => {
    vi.restoreAllMocks(); // always release Math.random + console spies
});

const dice = (x) => vi.spyOn(Math, 'random').mockReturnValue(x); // roll = floor(x*20)+1
const tuples = (from = 0) => writes.slice(from).map(w => [w.owner, w.key, w.value, w.skipSync]);

describe('MA-0248 paralyzingBreathService (producer staging + turn-END ladder)', () => {
    it('stages a byte-exact te per failed target (source carried, skipSync budget audited); a same-source re-stage REPLACES its own ladder; a DIFFERENT-source re-stage on the SAME target COEXISTS — two ladders, two DCs, no takeover (fix#343 flips the #1295 takeover pin)', async () => {
        store[T1] = { activeConditions: ['poisoned'] }; // pre-existing condition survives the append

        const staged = await stageParalysisTargets(campaignName, CASTER, [T1, T2], DISK_DC, {
            saveType: breathRow.save_type, // disk 'Constitution' → abbreviation lookup is the LIVE branch
            label: breathRow.name,
            logLabel: breathRow.name,
            paralyzedMinutes: DISK_MINUTES,
            until: 'combat',
        });

        expect(staged).toEqual([T1, T2]);
        expect(store[T1].activeConditions).toEqual(['poisoned', 'incapacitated']);
        expect(store[T2].activeConditions).toEqual(['incapacitated']);
        expect(store.campaign.targetEffects).toEqual([stagedTe(), stagedTe({ target: T2 })]);
        // Exact producer key-set (no fabricated concentration/damage keys).
        expect(Object.keys(store.campaign.targetEffects[0])).toEqual([
            'target', 'effect', 'source', 'condition', 'stage', 'dc', 'saveType', 'duration', 'label', 'logLabel', 'paralyzedMinutes', 'until',
        ]);
        // Write budget: per-target condition writes explicit skipSync:false,
        // the single te write omits skipSync (undefined) — position-audited.
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['poisoned', 'incapacitated'], false],
            [T2, 'activeConditions', ['incapacitated'], false],
            ['campaign', 'targetEffects', [stagedTe(), stagedTe({ target: T2 })], undefined],
        ]);

        // Second dragon breathes the SAME target: source-matched existingIdx
        // (fix#343) — CASTER2's ladder is its OWN row; CASTER1's te on T2 is
        // untouched (pre-fix: silent takeover, flipped honestly here). Same-
        // SOURCE re-stage still replaces (ladder reset) — pinned next.
        const w0 = writes.length;
        const restaged = await stageParalysisTargets(campaignName, CASTER2, [T2], DISK_DC, {
            saveType: breathRow.save_type, label: breathRow.name, logLabel: breathRow.name, paralyzedMinutes: DISK_MINUTES, until: 'combat',
        });
        expect(restaged).toEqual([T2]);
        expect(store.campaign.targetEffects).toEqual([stagedTe(), stagedTe({ target: T2 }), stagedTe({ target: T2, source: CASTER2 })]);
        expect(tuples(w0)).toEqual([
            [T2, 'activeConditions', ['incapacitated'], false], // applyCondition always re-writes (dedupe via lower()-filter, then append)
            ['campaign', 'targetEffects', [stagedTe(), stagedTe({ target: T2 }), stagedTe({ target: T2, source: CASTER2 })], undefined],
        ]);

        // Same-source re-stage still REPLACES (one te per target+effect+source
        // — registry law registerTargetEffect :1508-1509), at the new dc.
        const w1 = writes.length;
        await stageParalysisTargets(campaignName, CASTER2, [T2], DISK_DC + 1, {
            saveType: breathRow.save_type, label: breathRow.name, logLabel: breathRow.name, paralyzedMinutes: DISK_MINUTES, until: 'combat',
        });
        expect(store.campaign.targetEffects).toEqual([stagedTe(), stagedTe({ target: T2 }), stagedTe({ target: T2, source: CASTER2, dc: DISK_DC + 1 })]);
        expect(tuples(w1)).toEqual([
            [T2, 'activeConditions', ['incapacitated'], false],
            ['campaign', 'targetEffects', [stagedTe(), stagedTe({ target: T2 }), stagedTe({ target: T2, source: CASTER2, dc: DISK_DC + 1 })], undefined],
        ]);
        expect(logs).toHaveLength(0);       // staging itself is silent (the modal lane owns roll/grant logs)
        expect(expirations).toHaveLength(0); // clocks register only at the escalation seam
    });

    it('NPC ladder walk on one live te: CON repeat consumes saveBonuses.con not wis; fail escalates with ONE disk-canonical clock; stays are write-inert; >= tie success strips everything', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4, wis: 9 } }];
        const unrelated = { target: T2, effect: 'frightened', source: 'Hobgoblin 1' };
        store.campaign.targetEffects = [stagedTe(), unrelated];
        store[T1] = { activeConditions: ['incapacitated'] };

        // Turn-end 1 — failed stage-1 repeat save. rolled 15 + CON 4 = 19 < 24
        // (a WIS-consuming bug would tie 15 + 9 = 24 and falsely END here).
        dice(0.7);
        const r1 = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(r1).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 15, total: 19 }] });
        const escalated = stagedTe({ stage: 'paralyzed', condition: 'paralyzed' });
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [escalated, unrelated], false],
            [T1, 'activeConditions', [], false],           // Incapacitated stripped…
            [T1, 'activeConditions', ['paralyzed'], false], // …then Paralyzed applied (live-store order)
        ]);
        expect(expirations).toEqual([{
            attackerName: CASTER,
            targetName: T1,
            effects: [
                { type: 'condition', condition: 'paralyzed' },
                { type: 'remove_target_effect', effectKey: PARALYZING_STAGED_TE, source: CASTER, target: T1 },
            ],
            campaignName,
            rounds: DISK_MINUTES * 10, // owner law: authored 1 minute at 1 round = 6 seconds
            until: 'combat',
        }]);
        expect(logs).toEqual([
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-paralyzing-repeat', targetName: T1,
                saveDc: DISK_DC, saveType: 'CON', success: false, roll: 15, total: 19, saveBonus: 4,
                description: `${T1} failed its repeat Constitution save (DC ${DISK_DC}, rolled 15 + 4 = 19) — becomes Paralyzed.`,
            },
            {
                type: 'condition', action: 'applied', characterName: T1, condition: 'Paralyzed',
                reason: 'Paralyzing Breath (failed repeat save)', sourceName: CASTER,
                note: `${T1} is Paralyzed. It repeats the save at the end of each of its turns, ending the effect on itself on a success; after ${DISK_MINUTES} minute${DISK_MINUTES === 1 ? '' : 's'} it succeeds automatically (lasts ${DISK_MINUTES * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
            },
        ]);

        // Turn-end 2 — fail while Paralyzed: keeps it, ZERO writes, ZERO second clock.
        const w = writes.length, l = logs.length;
        dice(0);
        const r2 = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(r2).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 1, total: 5 }] });
        expect(writes).toHaveLength(w);
        expect(expirations).toHaveLength(1);
        expect(logs.slice(l)).toEqual([{
            type: 'save_result', characterName: CASTER, rollType: 'save-paralyzing-repeat', targetName: T1,
            saveDc: DISK_DC, saveType: 'CON', success: false, roll: 1, total: 5, saveBonus: 4,
            description: `${T1} failed its repeat Constitution save (DC ${DISK_DC}, rolled 1 + 4 = 5) — remains Paralyzed (auto-succeeds after ${DISK_MINUTES} minute${DISK_MINUTES === 1 ? '' : 's'} — lasts ${DISK_MINUTES * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
        }]);
        expect(store.campaign.targetEffects).toEqual([escalated, unrelated]);

        // Turn-end 3 — rolled 20 + 4 = 24: exact >= tie boundary ends the WHOLE
        // ladder (a > bug would stay Paralyzed): te spliced, unrelated survives.
        const w2 = writes.length;
        dice(0.999);
        const r3 = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(r3).toEqual({ handled: true, results: [{ source: CASTER, success: true, roll: 20, total: 24 }] });
        expect(tuples(w2)).toEqual([
            ['campaign', 'targetEffects', [unrelated], false],
            [T1, 'activeConditions', [], false],
        ]);
        expect(logs.at(-1)).toEqual({
            type: 'condition', action: 'removed', characterName: T1, condition: 'Paralyzed',
            reason: 'Paralyzing Breath ends (repeat save succeeded)', sourceName: CASTER,
        });
        expect(expirations).toHaveLength(1); // still the single escalation clock
    });

    it('PC leg: CON repeat prompt carries the full disk-shaped envelope (dc_success "none"); a numeric-less success outcome ??0-swallow logs "rolled 0 + 0 = 0" and still strips te + Incapacitated', async () => {
        cs.creatures = [{ name: 'HexWarlock', type: 'player' }];
        store.campaign.targetEffects = [stagedTe({ target: 'HexWarlock' })];
        store['HexWarlock'] = { activeConditions: ['incapacitated'] };
        createSaveListener.mockImplementation((campaign, opts) => {
            prompts.push({ campaign, opts });
            return { promptId: 'paralysis-repeat', promise: Promise.resolve({ success: true }) };
        });

        const result = await applyParalyzingBreathTurnEnd(campaignName, 'HexWarlock');

        expect(prompts).toEqual([{
            campaign: campaignName,
            opts: {
                targetName: 'HexWarlock', saveType: 'CON', saveDc: DISK_DC,
                dcSuccess: 'none', sourceName: CASTER, condition: 'Paralyzing Breath (repeat save)',
            },
        }]);
        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: true, roll: 0, total: 0 }] });
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [], false],
            ['HexWarlock', 'activeConditions', [], false],
        ]);
        expect(logs).toEqual([
            {
                type: 'ability_use', characterName: CASTER, abilityName: 'Paralyzing Breath',
                description: `HexWarlock repeats its Constitution save (DC ${DISK_DC}) at the end of its turn.`,
                promptId: 'paralysis-repeat',
            },
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-paralyzing-repeat', targetName: 'HexWarlock',
                saveDc: DISK_DC, saveType: 'CON', success: true, roll: 0, total: 0, saveBonus: 0,
                description: `HexWarlock succeeded on its repeat Constitution save (DC ${DISK_DC}, rolled 0 + 0 = 0) — Paralyzing Breath ends.`,
            },
            {
                type: 'condition', action: 'removed', characterName: 'HexWarlock', condition: 'Incapacitated',
                reason: 'Paralyzing Breath ends (repeat save succeeded)', sourceName: CASTER,
            },
        ]);
        expect(expirations).toHaveLength(0);
    });

    // F25 census 2026-12-21 FLIP (no-fallbacks law): the retired `?? 24` was a
    // FABRICATION on this MULTI-monster lane — the two staged_paralysis disk
    // rows author per-monster statblock DCs (Silver Dragon Wyrmling 13 /
    // Ancient Silver Dragon 24, both book-verified); 24 was wrong for the
    // wyrmling. A dc-less te is a data hole: REFUSE that ladder LOUDLY, zero
    // writes — the strongest form pins BOTH arms (refusal here + the
    // capital-stage/label-default legs surviving on a dc-bearing te below).
    it('F25 flip: a dc-less te is REFUSED LOUDLY — handled:false (fully-refused pass adjudicated NOTHING), ZERO writes/logs/expirations/prompts (no roll even made), te + conditions byte-untouched, sibling ladder collateral-safe, loud console.error naming the missing dc', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        cs.creatures = [{ name: T2, type: 'npc', saveBonuses: { con: -1 } }]; // T1 absent — irrelevant: a refusal rolls nothing
        const sparse = { target: T1, effect: PARALYZING_STAGED_TE, source: CASTER, condition: 'Paralyzed', stage: 'Paralyzed', saveType: 'CON' };
        const otherLadder = stagedTe({ target: T2, source: CASTER2, dc: 20 }); // Adult Silver DC 20 near-miss rides CASTER2
        store.campaign.targetEffects = [sparse, otherLadder];
        store[T1] = { activeConditions: ['Paralyzed'] };

        const result = await applyParalyzingBreathTurnEnd(campaignName, T1); // NO dice — a refusal rolls nothing

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(prompts).toHaveLength(0);
        expect(store.campaign.targetEffects).toEqual([sparse, otherLadder]); // both te byte-untouched
        expect(store[T1].activeConditions).toEqual(['Paralyzed']); // condition untouched
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[paralyzingBreathService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO dc'))).toBe(true);
    });

    it('dc-bearing sparse te: capital-"Paralyzed" stage rides the stage-1 escalate leg (STRICT lowercase stage gate — OPPOSITE the sleep twin) with the default label fallbacks, and the escalation clocks the owner-law FINITE count from the rules-defined 1 minute (both staged_paralysis disk rows author paralyzed_minutes: 1 ⇒ 10 rounds + the until:combat marker — never a laundered ?? 10 hardcode, never Infinity); combat-summary miss = +0; another dragon\'s te is collateral-safe', async () => {
        cs.creatures = [{ name: T2, type: 'npc', saveBonuses: { con: -1 } }]; // T1 absent → ?? 0
        const sparse = { target: T1, effect: PARALYZING_STAGED_TE, source: CASTER, condition: 'Paralyzed', stage: 'Paralyzed', saveType: 'CON', dc: DISK_DC };
        const otherLadder = stagedTe({ target: T2, source: CASTER2, dc: 20 }); // Adult Silver DC 20 near-miss rides CASTER2
        store.campaign.targetEffects = [sparse, otherLadder];
        store[T1] = { activeConditions: ['Paralyzed'] };

        dice(0.5); // roll 11 + 0 = 11 < 24 → fail
        const result = await applyParalyzingBreathTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 11, total: 11 }] });
        // Escalate spread preserves ONLY the authored keys — no fabricated dc/label/duration bytes.
        expect(store.campaign.targetEffects).toEqual([
            { ...sparse, stage: 'paralyzed', condition: 'paralyzed' },
            otherLadder,
        ]);
        expect(tuples()).toEqual([
            ['campaign', 'targetEffects', [{ ...sparse, stage: 'paralyzed', condition: 'paralyzed' }, otherLadder], false],
            // One condition write only: removeCondition('incapacitated') is inert
            // (length unchanged on ['Paralyzed']), applyCondition('paralyzed') strips
            // the capital-P variant case-insensitively and re-appends lowercase.
            [T1, 'activeConditions', ['paralyzed'], false],
        ]);
        expect(expirations).toEqual([{
            attackerName: CASTER,
            targetName: T1,
            effects: [
                { type: 'condition', condition: 'paralyzed' },
                { type: 'remove_target_effect', effectKey: PARALYZING_STAGED_TE, source: CASTER, target: T1 },
            ],
            campaignName,
            rounds: 10, // sparse te: rules-defined 1-minute authored count × 10 — never a laundered hardcode, never Infinity
            until: 'combat',
        }]);
        expect(logs).toEqual([
            {
                type: 'save_result', characterName: CASTER, rollType: 'save-paralyzing-repeat', targetName: T1,
                saveDc: DISK_DC, saveType: 'CON', success: false, roll: 11, total: 11, saveBonus: 0, // authored dc + label defaults
                description: `${T1} failed its repeat Constitution save (DC ${DISK_DC}, rolled 11 + 0 = 11) — becomes Paralyzed.`,
            },
            {
                type: 'condition', action: 'applied', characterName: T1, condition: 'Paralyzed',
                reason: 'Paralyzing Breath (failed repeat save)', sourceName: CASTER,
                note: `${T1} is Paralyzed. It repeats the save at the end of each of its turns, ending the effect on itself on a success; after 1 minute it succeeds automatically (lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
            },
        ]);
        expect(prompts).toHaveLength(0); // NPC auto-roll leg — never a player prompt
    });

    it('no paralyzing_staged te for THIS target — handled:false exact, fully inert beside sibling te keys and a wrong-target paralyzing row', async () => {
        store.campaign.targetEffects = [
            // The two closest shape twins (same staged-ladder family, same
            // source-carrying rows) prove the effect-key gate is a strict
            // === match, not a family-wide sweep; the last row proves the
            // target gate (right key, WRONG target must not adjudicate).
            { target: T1, effect: 'sleep_staged', source: CASTER },
            { target: T1, effect: 'weakening_breath', source: 'Adult Gold Dragon 1' },
            { target: T2, effect: PARALYZING_STAGED_TE, source: CASTER2 },
        ];

        const result = await applyParalyzingBreathTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(expirations).toHaveLength(0);
        expect(prompts).toHaveLength(0);
        expect(store.campaign.targetEffects).toHaveLength(3); // every row byte-untouched
    });

    it('addEntry rejection never breaks the ladder: log failures are swallowed (console.error, no throw) and the escalation still commits', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4 } }];
        store.campaign.targetEffects = [stagedTe()];
        store[T1] = { activeConditions: ['incapacitated'] };
        const err = new Error('log-boom');
        addEntry.mockImplementation(() => Promise.reject(err));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        dice(0);

        const result = await applyParalyzingBreathTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 1, total: 5 }] });
        expect(consoleSpy).toHaveBeenCalled(); // log failures are reported, never rethrown into the ladder
        expect(store.campaign.targetEffects[0]).toEqual(stagedTe({ stage: 'paralyzed', condition: 'paralyzed' }));
        expect(store[T1].activeConditions).toEqual(['paralyzed']);
        expect(expirations).toHaveLength(1); // mechanics complete even when every log POST fails
    });

    // fix#343 falsifiability arm (i): a SECOND dragon's ladder on the SAME
    // target does NOT hijack the FIRST dragon's ladder — each distinct-source
    // te adjudicates at its OWN dc, escalates its OWN te row, registers its
    // OWN clock, and a save success strips ONLY its own instance (fix#112
    // precedent). Pre-fix: the source-blind find/findIndex edited the FIRST
    // row for every outcome and the re-stage silently moved the ladder.
    it('fix#343 two-dragon same-target: CASTER1(dc24) + CASTER2(dc20) ladder independently — turn 1 both fail and escalate their OWN te rows with a clock each; turn 2 roll 20: dc24 FAILS (stays), dc20 succeeds on the >= tie and strips ONLY its own row; shared Paralyzed condition stays held by CASTER1 (sibling guard)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        const ladder1 = stagedTe({ dc: 24 }); // CASTER
        const ladder2 = stagedTe({ source: CASTER2, dc: 20 }); // SAME target T1
        store.campaign.targetEffects = [ladder1, ladder2];
        store[T1] = { activeConditions: ['incapacitated'] };

        // Turn-end 1: dice(0.45) → roll floor(0.45*20)+1 = 10, bonus 0.
        // CASTER1 10 < 24 fail → escalates its row; CASTER2 10 < 20 fail →
        // escalates its own row. Two te writes, two clocks, zero takeover.
        const w0 = writes.length;
        dice(0.45);
        const r = await applyParalyzingBreathTurnEnd(campaignName, T1);
        const esc1 = stagedTe({ dc: 24, stage: 'paralyzed', condition: 'paralyzed' });
        const esc2 = stagedTe({ source: CASTER2, dc: 20, stage: 'paralyzed', condition: 'paralyzed' });
        expect(r).toEqual({
            handled: true,
            results: [
                { source: CASTER, success: false, roll: 10, total: 10 },
                { source: CASTER2, success: false, roll: 10, total: 10 },
            ],
        });
        expect(store.campaign.targetEffects).toEqual([esc1, esc2]);
        expect(expirations).toHaveLength(2); // one clock per source, never shared
        expect(expirations[0].attackerName).toBe(CASTER);
        expect(expirations[1].attackerName).toBe(CASTER2);
        expect(tuples(w0)).toEqual([
            // CASTER escalates idx0; CASTER2 still rides 'incapacitated' in the
            // SAME fresh-read array → sibling guard HOLDS the stored condition
            // (no [] write), Paralyzed is appended beside it.
            ['campaign', 'targetEffects', [esc1, ladder2], false],
            [T1, 'activeConditions', ['incapacitated', 'paralyzed'], false],
            // CASTER2 escalates its own idx; with no ladder left riding
            // 'incapacitated', the guard releases and it is stripped; its own
            // applyCondition('paralyzed') re-canonicalizes the row (append always writes).
            ['campaign', 'targetEffects', [esc1, esc2], false],
            [T1, 'activeConditions', ['paralyzed'], false],
            [T1, 'activeConditions', ['paralyzed'], false],
        ]);
        expect(logs.map(l => [l.type, l.characterName, l.saveDc ?? null, l.sourceName ?? null])).toEqual([
            ['save_result', CASTER, 24, null],
            ['condition', T1, null, CASTER],
            ['save_result', CASTER2, 20, null],
            ['condition', T1, null, CASTER2],
        ]);

        // Turn-end 2: dice(0.999) → roll 20, bonus 0.
        // CASTER1: 20 < 24 fail while Paralyzed → stays, ZERO writes.
        // CASTER2: 20 >= 20 tie SUCCESS → strips ONLY its own row; the shared
        // 'paralyzed' condition STAYS held by CASTER1 (siblingHoldsStage).
        const w2 = writes.length;
        dice(0.999);
        const r2 = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(r2.results).toEqual([
            { source: CASTER, success: false, roll: 20, total: 20 },
            { source: CASTER2, success: true, roll: 20, total: 20 },
        ]);
        expect(store.campaign.targetEffects).toEqual([esc1]); // NO collateral strip
        expect(tuples(w2)).toEqual([
            ['campaign', 'targetEffects', [esc1], false], // ONLY CASTER2's te removed
        ]);
        expect(store[T1].activeConditions).toEqual(['paralyzed']); // CASTER1 still paralyzes T1
        expect(expirations).toHaveLength(2); // no new clocks
        expect(logs.at(-1)).toEqual({
            type: 'condition', action: 'removed', characterName: T1, condition: 'Paralyzed',
            reason: 'Paralyzing Breath ends (repeat save succeeded)', sourceName: CASTER2,
        });
    });

    // fix#343 falsifiability arm (iii): a sourceless te (no te.source) is REFUSED
    // LOUDLY — never laddered, never hijacked. Producers never omit source, so a
    // sourceless row is an orphan a GM must resolve; the turn-END console.errors and
    // leaves it inert (handled:false when it is the ONLY row; skipped beside sourced rows).
    it('fix#343 sourceless te: REFUSED loudly — handled:false on a lone orphan, skipped beside sourced ladders, never edited', async () => {
        const orphan = { target: T1, effect: PARALYZING_STAGED_TE, condition: 'incapacitated', stage: 'incapacitated', dc: 24, saveType: 'CON' }; // NO source
        store.campaign.targetEffects = [orphan];
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const lone = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(lone).toEqual({ handled: false });
        expect(consoleSpy.mock.calls.map(c => c[0])).toContain(
            `[paralyzingBreathService] sourceless ${PARALYZING_STAGED_TE} te on ${T1} — refusing to adjudicate its ladder`
        );
        expect(store.campaign.targetEffects).toEqual([orphan]); // untouched
        expect(writes).toHaveLength(0);
        expect(expirations).toHaveLength(0);

        // Beside a sourced ladder: the sourced row adjudicates, the orphan survives untouched.
        consoleSpy.mockClear();
        store.campaign.targetEffects = [orphan, stagedTe({ source: CASTER2, dc: 20 })];
        store[T1] = { activeConditions: ['incapacitated'] };
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        dice(0.999); // roll 20 + 0 = 20 >= 20 → CASTER2 succeeds
        const mixed = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(mixed).toEqual({ handled: true, results: [{ source: CASTER2, success: true, roll: 20, total: 20 }] });
        expect(store.campaign.targetEffects).toEqual([orphan]); // orphan survives, CASTER2 stripped
        // The surviving orphan declares stage-1 → the sibling guard HOLDS the
        // stored 'incapacitated' (refused ladder = refused condition cleanup).
        expect(store[T1].activeConditions).toEqual(['incapacitated']);
        expect(consoleSpy.mock.calls).toEqual([
            [`[paralyzingBreathService] sourceless ${PARALYZING_STAGED_TE} te on ${T1} — refusing to adjudicate its ladder`],
        ]);
    });

    // fix#343 staging leg (iii): the source-matched dedup REFUSES to absorb a
    // sourceless row — a dragon staging beside an orphan APPENDS its own ladder
    // (strict ===, #1517 one-sided-null survives). Same-source replacement is
    // pinned in the main staging test above.
    it('fix#343 staging leg: a sourceless orphan te survives a re-stage as its OWN row (strict === refuses the merge)', async () => {
        const orphan = { target: T1, effect: PARALYZING_STAGED_TE, condition: 'incapacitated', stage: 'incapacitated', dc: 99 }; // NO source
        store.campaign.targetEffects = [orphan];

        await stageParalysisTargets(campaignName, CASTER, [T1], DISK_DC, { saveType: 'CON', label: 'Paralyzing Breath', logLabel: 'Paralyzing Breath', paralyzedMinutes: DISK_MINUTES, until: 'combat' });
        expect(store.campaign.targetEffects).toEqual([orphan, stagedTe({ source: CASTER })]);
    });

    // OWNER DURATION LAW proof (2026-11-29): the escalation clock is DERIVED
    // from the te's AUTHORED minutes at 1 round = 6 seconds — a 3-minute
    // transport arms exactly 30 raw-arg rounds carrying the until:'combat'
    // sweep marker (never a laundered constant, never Infinity, and no
    // wall-clock byte: the entry carries only a round count, which advances
    // only at round seams).
    it('escalation count derives from the authored minutes (3 minutes ⇒ raw-arg rounds 30 + until:combat marker; finite, never Infinity, never a wall-clock expiry byte)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        await stageParalysisTargets(campaignName, CASTER, [T1], DISK_DC, {
            saveType: 'CON', label: 'Paralyzing Breath', logLabel: 'Paralyzing Breath', paralyzedMinutes: 3, until: 'combat',
        });
        const w0 = writes.length;
        dice(0); // roll 1 + 0 < 24 → escalate
        const r = await applyParalyzingBreathTurnEnd(campaignName, T1);
        expect(r).toEqual({ handled: true, results: [{ source: CASTER, success: false, roll: 1, total: 1 }] });
        expect(expirations).toHaveLength(1);
        const args = expirations[0]; // raw reference — not a JSON clone
        expect(args.rounds).toBe(30);
        expect(Number.isFinite(args.rounds)).toBe(true);
        expect(args.until).toBe('combat');
        expect(Object.keys(args).filter(k => /^(expiresAt|timestamp|time|deadline|wallClock)$/i.test(k))).toEqual([]); // no wall-clock byte
        expect(logs.some(l => l.note === `${T1} is Paralyzed. It repeats the save at the end of each of its turns, ending the effect on itself on a success; after 3 minutes it succeeds automatically (lasts 30 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`)).toBe(true);
        expect(writes.length).toBeGreaterThan(w0); // state actually moved at the turn seam
    });

    // Lane-1 no-fallbacks producer contract: stageParalysisTargets throws LOUD
    // and stages NOTHING (zero writes, conditions untouched) when the combat-
    // duration transport bytes are absent/invalid — the retired
    // DEFAULT_PARALYZED_ROUNDS = 10 fabrication is dead at this seam.
    it.each([
        ['transport absent entirely', {}],
        ['sentinel present but minutes absent', { until: 'combat' }],
        ['sub-minute byte — a finite clock is not implemented at this seam (loud refusal is the pinned conservative contract; if a <1-minute paralysis row is ever authored, grow this seam deliberately)', { until: 'combat', paralyzedMinutes: 0 }],
        ['wrong until marker with otherwise-valid minutes', { until: 'day', paralyzedMinutes: 1 }],
    ])('stageParalysisTargets with %s rejects loudly and writes ZERO state', async (_label, options) => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(stageParalysisTargets(campaignName, CASTER, [T1], DISK_DC, options))
            .rejects.toThrow(/until: "combat", paralyzedMinutes/);
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining(`refusing to stage ${PARALYZING_STAGED_TE} without the combat-scoped transport`),
            options,
        );
        expect(store[T1]).toBeUndefined(); // never half-staged Incapacitated
        expect(store.campaign.targetEffects).toEqual([]);
        expect(writes).toHaveLength(0);
        expect(expirations).toHaveLength(0);
    });
});
