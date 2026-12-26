// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lane: the 'calm_emotions_end' expiration handler (SP-020 B5) in
 * clearExpirationEffects.js, dispatched via the public clearExpirationEffects
 * entry point (registry key in EXPIRATION_HANDLERS).
 *
 * Pinned here (exact payloads, no find()/some()/length>0):
 *  - caster-owned calm_emotions + indifferent targetEffects stripped as one
 *    exact surviving array; foreign-caster tes survive (scoping negative);
 *  - the 'Calm Emotions' immunity buff stripped from calm_emotions targets by
 *    name+source — a same-named buff from a DIFFERENT source survives — while
 *    unrelated buffs survive, and NO buff write when the target carries no
 *    matching buff (per-target write gate);
 *  - restoreSuppressedConditions called once per owned te, in stored order,
 *    with the te verbatim + campaignName (condition RESTORE semantics live in
 *    cleanupConcentrationEffects.test.js — this lane pins only the dispatch);
 *  - with the owned set empty (only a foreign te stands: every target saved,
 *    or a re-fire after the concentration break already swept the te) the
 *    te/buff/restore/log legs short-circuit and the foreign bucket is never
 *    rewritten; the concentration leg writes ONLY when the caster still holds
 *    THIS spell's concentration (already-null → idempotent zero writes; a
 *    different spell's concentration → untouched);
 *  - full log bytes for automationType 'calm_emotions_ended'.
 *
 * 'charmed'/'dominated' condition-clear types are the
 * condition-expiry-log lane (delegated from additional_types) —
 * this handler never touches activeConditions, pinned via exact write arrays.
 * The drain-to-evict law of writeTargetEffectsBucket (empty surviving bucket
 * → deleteRuntimeKey) is pinned in the bucket's many consumer lanes, not here.
 * No timers: Date.now() inside the mocked log payloads is benign.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const runtimeWrites = [];
const logs = [];
const storageWrites = [];
const restoreCalls = [];
const combatSummaryRef = { cs: null };

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: vi.fn((name, key, value, campaignName) => {
        runtimeWrites.push([name, key, value, campaignName]);
        runtimeStore[`${name}.${key}`] = value;
        return Promise.resolve();
    }),
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
    default: { getName: (val) => String(val) },
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: (_campaign, entry) => { logs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: () => combatSummaryRef.cs,
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    breakConcentration: vi.fn(),
    cleanupConcentrationEffects: vi.fn(),
    restoreSuppressedConditions: (effect, campaignName) => {
        restoreCalls.push([effect, campaignName]);
    },
}));

vi.mock('../../ui/storage.js', () => ({
    __esModule: true,
    default: {
        set: (key, value, campaign) => { storageWrites.push([key, value, campaign]); },
    },
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Divine_Cleric';

const calmImmunityTe = {
    target: 'Bandit 1',
    effect: 'calm_emotions',
    mode: 'immunity',
    source: CASTER,
    suppressedConditions: ['frightened'],
    dc: 17,
    duration: 'concentration',
};

const indifferentTe = {
    target: 'Bandit Captain 1',
    effect: 'indifferent',
    source: CASTER,
    dc: 17,
    duration: 'concentration',
};

const foreignTe = {
    target: 'Other 1',
    effect: 'calm_emotions',
    source: 'RivalCaster',
    duration: 'concentration',
};

// Same name AND effect as the caster's immunity buff, foreign source: the
// strip is name+source scoped, so this one must survive.
const rivalCalmBuff = { name: 'Calm Emotions', effect: 'calm_emotions', sourceCharacter: 'RivalCaster' };

const calmEndLog = {
    type: 'automation',
    automationType: 'calm_emotions_ended',
    characterName: CASTER,
    description: 'Calm Emotions ends — its authored 1 minute matured (10 rounds at 1 round = 6 seconds), or an earlier seam drained it (a new combat, a rest, or concentration loss); immunity lifts, suppressed conditions resume, and Indifferent attitudes return to normal.',
};

function emptyRuntime() {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    runtimeStore['campaign.targetEffects'] = [];
    runtimeWrites.length = 0;
    logs.length = 0;
    storageWrites.length = 0;
    restoreCalls.length = 0;
    combatSummaryRef.cs = null;
}

beforeEach(emptyRuntime);

describe('calm_emotions_end expiration (SP-020 B5)', () => {
    it('strips caster-owned tes and immunity buff, restores suppressed conditions, releases concentration, logs once', () => {
        runtimeStore['campaign.targetEffects'] = [calmImmunityTe, indifferentTe, foreignTe];
        runtimeStore['Bandit 1.activeBuffs'] = [
            { name: 'Calm Emotions', effect: 'calm_emotions', sourceCharacter: CASTER },
            rivalCalmBuff,
            { name: 'Bless', sourceCharacter: 'Other' },
        ];
        runtimeStore['Bandit 1.activeConditions'] = ['poisoned'];
        combatSummaryRef.cs = { creatures: [{ name: CASTER, concentration: { spell: 'Calm Emotions' } }] };

        clearExpirationEffects([{ type: 'calm_emotions_end', source: CASTER }], CASTER, CASTER, CAMPAIGN);

        // One restore per owned te, in stored order, te verbatim + campaign.
        expect(restoreCalls).toEqual([
            [calmImmunityTe, CAMPAIGN],
            [indifferentTe, CAMPAIGN],
        ]);
        // Buff strip on the calm_emotions target only, scoped by name+source:
        // the rival caster's same-named immunity buff survives. The indifferent
        // target carries no buffs, so its activeBuffs stays unwritten (write
        // gate — an ungated strip would write [] there and break this array).
        expect(runtimeWrites).toEqual([
            ['Bandit 1', 'activeBuffs', [rivalCalmBuff, { name: 'Bless', sourceCharacter: 'Other' }], CAMPAIGN],
            ['campaign', 'targetEffects', [foreignTe], CAMPAIGN],
        ]);
        // activeConditions untouched — this handler never strips conditions directly.
        expect(runtimeStore['Bandit 1.activeConditions']).toEqual(['poisoned']);
        // Concentration released with the mutated summary persisted verbatim.
        expect(combatSummaryRef.cs).toEqual({ creatures: [{ name: CASTER, concentration: null }] });
        expect(storageWrites).toEqual([['combatSummary', combatSummaryRef.cs, CAMPAIGN]]);
        // Exactly one log entry, full bytes (timestamp is the only free field).
        expect(logs).toHaveLength(1);
        expect(logs[0]).toEqual({ ...calmEndLog, timestamp: expect.any(Number) });
    });

    it.each([
        {
            label: 'caster still holds the Calm Emotions concentration — it is released and persisted',
            cs: { creatures: [{ name: CASTER, concentration: { spell: 'Calm Emotions' } }] },
            expectedSummary: { creatures: [{ name: CASTER, concentration: null }] },
            persists: true,
        },
        {
            label: 'concentration already broken (idempotent re-fire) — zero writes anywhere',
            cs: { creatures: [{ name: CASTER, concentration: null }] },
            expectedSummary: { creatures: [{ name: CASTER, concentration: null }] },
            persists: false,
        },
        {
            label: 'caster concentrating on a DIFFERENT spell — that concentration is untouched',
            cs: { creatures: [{ name: CASTER, concentration: { spell: 'Spirit Guardians' } }] },
            expectedSummary: { creatures: [{ name: CASTER, concentration: { spell: 'Spirit Guardians' } }] },
            persists: false,
        },
    ])('owned set empty (only a foreign te stands) — $label', ({ cs, expectedSummary, persists }) => {
        runtimeStore['campaign.targetEffects'] = [foreignTe];
        combatSummaryRef.cs = cs;

        clearExpirationEffects([{ type: 'calm_emotions_end', source: CASTER }], CASTER, CASTER, CAMPAIGN);

        // te/buff/restore/log legs all short-circuit on the empty owned set;
        // the foreign bucket is never rewritten.
        expect(runtimeWrites).toEqual([]);
        expect(restoreCalls).toEqual([]);
        expect(logs).toEqual([]);
        expect(runtimeStore['campaign.targetEffects']).toEqual([foreignTe]);
        // Concentration leg: writes only for THIS spell's live concentration.
        expect(combatSummaryRef.cs).toEqual(expectedSummary);
        expect(storageWrites).toEqual(persists ? [['combatSummary', expectedSummary, CAMPAIGN]] : []);
    });
});
