// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-311 Share Spells share-chain lane: owns ONLY the service->handler COMPOSITION seam — the disk-fronted
// 2024 Ranger/Beast Master Share Spells passive -> service-built action -> real handler propagating the
// caster's self-spell targetEffect onto the companion. Owned HERE, nowhere else: sole-producer disk
// fronting (2024 row; 5e zero rows), spell-object identity live-through dispatch, the disk range through
// the real rangeToFeet into the gate, end-to-end outcome (shared te + stamp + log + popup), the zero-spend
// range denial, and idempotent re-share (the te shape the share WRITES is the shape the dedupe READS).
// Trigger gates + the exact action envelope live in primalCompanionSpellShareService.test.js; handler
// branches (guard popups, caster-effect match window, dedupe mechanics, exact commit/log/popup envelopes)
// live in primalCompanionSpellShareHandler.test.js — never re-grow them here. No dice rolled; no clocks
// stored (duration mirrors the caster te verbatim). Propagation is one hop caster->companion: the
// caster-effect filter (te.target === playerName) makes companion effects never re-chain.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { triggerPrimalCompanionSpellShare } from './primalCompanionSpellShareService.js';
import { handle } from '../../automation/handlers/class-ranger/primalCompanionSpellShareHandler.js';

// ---- disk fronting (read programmatically, both rulesets) -------------------------------------------
// Sole producer of this lane: public/data/2024/classes.json -> Ranger > majors[0] Beast Master >
// 'Share Spells' (level 15, passive, 30_ft). 5e public/data/classes.json: zero rows (pinned below).
function findShareSpellRows(file) {
    const classes = JSON.parse(readFileSync(file, 'utf8'));
    const rows = [];
    for (const cls of classes) {
        for (const major of cls.majors ?? []) {
            for (const feature of major.features ?? []) {
                if (feature.automation?.type === 'primal_companion_spell_share') {
                    rows.push({ className: cls.name, majorName: major.name, feature });
                }
            }
        }
    }
    return rows;
}

const SHARE_ROW = findShareSpellRows('public/data/2024/classes.json')[0];
const SHARE_RANGE = SHARE_ROW.feature.automation.range; // '30_ft'
const SHARE_RANGE_FT = Number.parseInt(SHARE_RANGE, 10); // 30 — disk decides reachability

const CAMPAIGN = 'test-campaign';
const CASTER = 'FeyRanger';
const COMPANION_TYPE = 'Beast of the Land';
const COMPANION = `Primal Companion (${COMPANION_TYPE})`;

// Passive shape as the loader flattens it (service reads range/casting_time/description off the passive).
const SHARE_PASSIVE = {
    type: SHARE_ROW.feature.automation.type,
    name: SHARE_ROW.feature.name,
    description: SHARE_ROW.feature.description,
    level: SHARE_ROW.feature.level,
    range: SHARE_RANGE,
    casting_time: SHARE_ROW.feature.automation.casting_time,
    hasAutomation: true,
};

// Spell verbatim from public/data/spells.json: its disk level/range are what clear the service's
// cantrip and self-range gates for this lane's trigger spell.
const SPELLS = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const PWT_SPELL = SPELLS.find(s => s.name === 'Pass Without Trace');

// Caster te seeded exactly as passWithoutTraceService.js produces it; the handler matches it via
// spellEffectKey('Pass Without Trace') = 'pass_without_trace' prefix.
const CASTER_TE = {
    target: CASTER,
    effect: 'pass_without_trace_bonus',
    source: CASTER,
    slotLevel: 3,
    duration: 'concentration',
    bonusExpression: '+10',
};
const SUMMON_TE = { target: COMPANION, source: CASTER, effect: 'summoned' };
const SHARED_TE = { ...CASTER_TE, target: COMPANION, sharedBy: 'Share Spells' };
const FINAL_TE = [SUMMON_TE, CASTER_TE, SHARED_TE];

// ---- strict fakes (argument-keyed, throw on anything unexpected) ---------------------------------
const store = {};
let writes = [];
let rangeGateOpen = true;

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    // real getRuntimeValue signature is 2-arg; the 3rd campaignName callers pass is ignored by production code
    getRuntimeValue: vi.fn((name, key) => {
        if (typeof name !== 'string' || typeof key !== 'string') {
            throw new Error(`store fake: bad read args (${String(name)}, ${String(key)})`);
        }
        const ck = `${name}.${key}`;
        if (!(ck in store)) {
            throw new Error(`store fake: unknown read ${ck}`);
        }
        return store[ck];
    }),
    setRuntimeValue: vi.fn((name, key, value, campaignName) => {
        if (typeof name !== 'string' || typeof key !== 'string' || value === undefined) {
            throw new Error(`store fake: bad write ${String(name)}.${String(key)} (arity 4 required)`);
        }
        if (campaignName !== CAMPAIGN) {
            throw new Error(`store fake: write ${name}.${key} for off-target campaign ${String(campaignName)}`);
        }
        writes.push([name, key]);
        store[`${name}.${key}`] = value;
        return Promise.resolve();
    }),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn((campaignName, entry) => {
        if (campaignName !== CAMPAIGN || !entry || entry.type !== 'automation') {
            throw new Error(`log fake: unexpected addEntry(${String(campaignName)})`);
        }
        return Promise.resolve();
    }),
}));

vi.mock('../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn((player, target, feet) => {
        if (typeof player !== 'string' || typeof target !== 'string' || typeof feet !== 'number') {
            throw new Error('rangeCheck fake: expected (player, target, feet:number)');
        }
        return Promise.resolve(rangeGateOpen);
    }),
}));

// Dispatch fake mirrors the automation/index.js registration; unknown types THROW so any drift in the
// service-built automation.type is loud, never silently swallowed.
vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn((action, playerStats, campaignName) => {
        if (campaignName !== CAMPAIGN) {
            throw new Error(`dispatch fake: off-target campaign ${String(campaignName)}`);
        }
        if (action?.automation?.type !== 'primal_companion_spell_share') {
            throw new Error(`dispatch fake: unregistered automation type ${String(action?.automation?.type)}`);
        }
        return Promise.resolve(handle(action, playerStats, campaignName));
    }),
}));

const { addEntry } = await import('../../ui/logService.js');
const { isWithinRange } = await import('../../rules/combat/rangeCheck.js');
const { executeHandler } = await import('../../automation/index.js');

function makePlayerStats() {
    return { name: CASTER, automation: { passives: [SHARE_PASSIVE] } };
}

function trigger() {
    return triggerPrimalCompanionSpellShare(PWT_SPELL, { slotLevel: CASTER_TE.slotLevel }, makePlayerStats(), CAMPAIGN, null);
}

describe('CLA-311 Share Spells dispatch chain (self-spell cast -> companion effect)', () => {
    beforeEach(() => {
        vi.clearAllMocks(); // keeps factory-supplied implementations; call records cleared
        writes = [];
        rangeGateOpen = true;
        for (const k of Object.keys(store)) delete store[k];
        store[`${CASTER}.primalCompanionType`] = COMPANION_TYPE;
        store[`${CASTER}.primalCompanionAlive`] = true;
        store['campaign.targetEffects'] = [{ ...SUMMON_TE }, { ...CASTER_TE }];
    });

    it('disk fronting: 2024 Ranger/Beast Master level 15 is the sole Share Spells producer; 5e disk has zero rows', () => {
        expect(readFileSync('public/data/classes.json', 'utf8')).not.toContain('primal_companion_spell_share');
        const rows = findShareSpellRows('public/data/2024/classes.json');
        expect(rows).toHaveLength(1);
        expect(rows[0].className).toBe('Ranger');
        expect(rows[0].majorName).toBe('Beast Master');
        expect(rows[0].feature.name).toBe('Share Spells');
        expect(rows[0].feature.level).toBe(15);
        expect(rows[0].feature.automation).toEqual({
            type: 'primal_companion_spell_share',
            range: '30_ft',
            casting_time: 'passive',
        });
        // spell-side trigger row: disk level 2 / Self — the two facts that clear the service's
        // cantrip and self-range gates for this lane's trigger spell
        expect(PWT_SPELL.level).toBe(2);
        expect(PWT_SPELL.range).toBe('Self');
    });

    it('a confirmed self-spell cast mirrors the caster te onto the companion: spell identity live-through dispatch, disk range at the gate, full outcome', async () => {
        const spellBefore = JSON.stringify(PWT_SPELL);
        const result = await trigger();

        // service->handler seam: the exact spell object the caster cast arrives at the real handler by identity
        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler.mock.calls[0][0].spell).toBe(PWT_SPELL);

        // disk range -> real rangeToFeet -> gate: (caster, companion, 30)
        expect(isWithinRange).toHaveBeenCalledWith(CASTER, COMPANION, SHARE_RANGE_FT);

        // end-to-end outcome: summon row and caster row untouched, shared te appended with provenance,
        // stamp set (the strict store fake already rejects off-target/undefined writes)
        expect(store['campaign.targetEffects']).toEqual(FINAL_TE);
        expect(store[`${CASTER}.lastSpellShare`]).toBe('Pass Without Trace');

        // log fires once through the chain (exact envelope owned by the handler lane)
        expect(addEntry).toHaveBeenCalledTimes(1);

        // user-visible popup flows back through the service untouched
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(`${PWT_SPELL.name} shared with ${COMPANION}.`);

        // inputs never mutated across the chain
        expect(JSON.stringify(PWT_SPELL)).toBe(spellBefore);
    });

    it('range gate closed: the denial popup flows back through the service intact and nothing is written or logged', async () => {
        rangeGateOpen = false;

        const result = await trigger();

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(`${COMPANION} is more than ${SHARE_RANGE_FT} feet away. Spell not shared.`);
        // zero-spend census: refusal leaves the store and log untouched
        expect(writes).toEqual([]);
        expect(addEntry).not.toHaveBeenCalled();
        expect(store['campaign.targetEffects']).toEqual([{ ...SUMMON_TE }, { ...CASTER_TE }]);
    });

    it('re-sharing the same spell replaces the chain-produced te instead of duplicating it', async () => {
        await trigger();
        const firstStore = JSON.parse(JSON.stringify(store['campaign.targetEffects']));
        vi.clearAllMocks(); // clear dispatch/log call records for the second hop; store and range gate persist
        writes = [];

        const secondResult = await trigger();

        // chain-produced te (target=companion, source=caster) is found and replaced in place — never re-appended
        expect(store['campaign.targetEffects']).toEqual(firstStore);
        expect(store['campaign.targetEffects']).toHaveLength(3);
        expect(secondResult.payload.description).toBe(`${PWT_SPELL.name} shared with ${COMPANION}.`);
        // the second share still commits both writes (a silent no-op would leave writes empty)
        expect(writes).toEqual([
            ['campaign', 'targetEffects'],
            [CASTER, 'lastSpellShare'],
        ]);
    });
});