// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * Lane #864 — saveResultHandlers.js: the per-effect save-result handlers that
 * Initiative.jsx registers as listeners. This lane owns what a handler WRITES,
 * LOGS, and ADVANCES when a save result event arrives: counter bytes, terminal
 * outcomes (petrified / banished / spell-ends), targetEffects filtering with
 * exact resulting arrays, prompt clearing, and exact save_result description
 * bytes. No wall-clock timers exist here — prompts wait indefinitely (turn-based
 * mandate, app rule).
 *
 * Trigger → owner table:
 *   sendResult() service impls (fleshToStoneService, savePromptService)  → their own tests
 *   Save Success/Fail button dispatch in the UI                          → CreatureCard.prompts.test.jsx (#852, defers here at its line 7)
 *   dice roll flows (rollConditionSaveHandler)                           → rollConditionSaveHandler.test.jsx (#847)
 *   concentration roll/maintain/break flows                              → #833–#835 lane
 *   'save-result' event detail production / listener registration        → Initiative.jsx
 *   handler bodies: counter advance, terminal condition+te writes,
 *   prompt clear, exact log payloads                                     → THIS file
 *   queue-side class-5 drain predicate for residual petrified            → expirationQueue.test.js
 *     ("class-(5) indeterminate entries survive EVERY seam and every round
 *     tick" — stronger home; the duplicate leg here was removed 2026-12-11)
 *
 * 2026-12-11 pass (15 → 13 instances / 11 test bodies):
 *   • zero-write guard batteries consolidated into ONE describe.each over all
 *     three handlers (no guard scenario reaches tracker setup);
 *   • NBb-3 "3rd failure writes bare bytes ONLY" leg folded into the shared
 *     petrify test — both trackers now pin exactly three writes, no
 *     pendingExpirations lane, and zero clock keys in any payload;
 *   • the two #871 dedupe tests merged into ONE identity-exact battery (single
 *     exact-array assertion covering every near-miss dimension).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';
import {
    createFleshToStoneHandler,
    createPrismaticSprayIndigoHandler,
    createPrismaticSprayVioletHandler,
} from './saveResultHandlers.js';
import * as logService from '../../services/ui/logService.js';
import { clearFleshToStonePrompt } from '../../services/combat/conditions/savePromptService.js';

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({ id: 'log-entry-1' }),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    clearFleshToStonePrompt: vi.fn(),
}));

// Exactly the useRuntimeState surface the module graph under test imports:
// saveResultHandlers.js (get/set) + targetEffectsBucket.js (set/delete).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const NAME = 'Alice the Brave'; // multi-word name exercises key sanitization everywhere
const CASTER = 'Goblin';

const event = (targetName, result, campaignName = CAMPAIGN) => ({
    detail: { campaignName, targetName, result },
});

/** Zero-write honesty: no store writes, no logs, no prompt clears, no summary refresh. */
function expectNothingHappened() {
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(clearFleshToStonePrompt).not.toHaveBeenCalled();
    expect(setCombatSummary).not.toHaveBeenCalled();
}

let setCombatSummary;

/** Configure the runtime-store mock for a 3-save CON tracker (restrained → petrified). */
function setupTracker(tracker, saveDataOverride) {
    setCombatSummary = vi.fn();
    let saveData = { casterName: CASTER, dc: 15, successes: 0, failures: 0, ...saveDataOverride };
    // Counter writes round-trip so consecutive saves see prior progress.
    setRuntimeValue.mockImplementation((key, prop, value) => {
        if (key === 'campaign' && prop === tracker.trackingKey && value) {
            saveData = { ...saveData, ...value };
        }
    });
    getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === tracker.trackingKey) return saveData;
        if (key === NAME && prop === 'activeConditions') return ['restrained'];
        if (key === 'campaign' && prop === 'targetEffects') return [
            { target: NAME, effect: tracker.teEffect, source: CASTER },
            { target: 'Bob', effect: tracker.teEffect, source: CASTER },
        ];
        return null;
    });
}

// All three handler factories share the guard battery's signature; every guard
// scenario short-circuits before any tracker read, so one battery covers all.
const ALL_HANDLERS = [
    { label: 'flesh-to-stone', create: createFleshToStoneHandler },
    { label: 'prismatic-spray-indigo', create: createPrismaticSprayIndigoHandler },
    { label: 'prismatic-spray-violet', create: createPrismaticSprayVioletHandler },
];

describe.each(ALL_HANDLERS)('$label handler guard battery', ({ create }) => {
    const combatSummary = { round: 1, creatures: [{ name: NAME, type: 'player' }] };

    beforeEach(() => {
        vi.clearAllMocks();
        setCombatSummary = vi.fn();
        // No tracking data under any key: even a well-formed event must not write.
        getRuntimeValue.mockImplementation(() => null);
    });

    it('writes nothing for invalid events (wrong campaign, no summary, no result, unknown creature, no tracking data)', async () => {
        const handler = create(CAMPAIGN, combatSummary, setCombatSummary);
        await handler(event(NAME, { success: true }, 'other-campaign'));
        await create(CAMPAIGN, null, setCombatSummary)(event(NAME, { success: true }));
        await handler(event(NAME, undefined));
        await handler(event('Bob', { success: true }));
        await handler(event(NAME, { success: true })); // valid shape, no tracking data
        expectNothingHappened();
    });
});

// Two structurally identical 3-save CON trackers; only keys, roll types, log bytes,
// and flesh's prompt clearing differ.
const CON_TRACKERS = [
    {
        label: 'flesh-to-stone',
        create: createFleshToStoneHandler,
        trackingKey: `_fleshToStone_${NAME.replace(/\s+/g, '_')}`,
        rollType: 'save-flesh-to-stone',
        teEffect: 'flesh_to_stone',
        clearsPrompt: true,
        midFailDesc: (n) => `${NAME} failed CON save against Flesh to Stone (${n}/3 failures needed).`,
        midSuccessDesc: (n) => `${NAME} succeeded on CON save against Flesh to Stone (${n}/3 successes needed).`,
        doneSuccessDesc: `${NAME} collected 3 successful saves against Flesh to Stone. The spell ends.`,
        doneFailDesc: `${NAME} failed 3 CON saves against Flesh to Stone and is turned to stone (Petrified).`,
        petrifiedNote: `${NAME} is Petrified by Flesh to Stone after failing 3 saves.`,
    },
    {
        label: 'prismatic-spray-indigo',
        create: createPrismaticSprayIndigoHandler,
        trackingKey: `_prismaticSprayIndigo_${NAME.replace(/\s+/g, '_')}`,
        rollType: 'save-prismatic-spray-indigo',
        teEffect: 'prismatic_spray_indigo',
        clearsPrompt: false,
        midFailDesc: (n) => `${NAME} failed CON save against Prismatic Spray Indigo ray (${n}/3 failures needed).`,
        midSuccessDesc: (n) => `${NAME} succeeded on CON save against Prismatic Spray Indigo ray (${n}/3 successes needed).`,
        doneSuccessDesc: `${NAME} collected 3 successful CON saves against Prismatic Spray (Indigo ray). Restrained ends.`,
        doneFailDesc: `${NAME} failed 3 CON saves against Prismatic Spray (Indigo ray) and is turned to stone (Petrified).`,
        petrifiedNote: `${NAME} is Petrified by Prismatic Spray after failing 3 saves.`,
    },
];

describe.each(CON_TRACKERS)('$label save-result handler', (tracker) => {
    const combatSummary = { round: 1, creatures: [{ name: NAME, type: 'player' }] };

    beforeEach(() => {
        vi.clearAllMocks();
        setupTracker(tracker);
    });

    it('advances the counter only on non-terminal saves, under the sanitized key', async () => {
        const handler = tracker.create(CAMPAIGN, combatSummary, setCombatSummary);

        await handler(event(NAME, { success: false }));
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign', tracker.trackingKey,
            { casterName: CASTER, dc: 15, successes: 0, failures: 1 }, CAMPAIGN);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            characterName: CASTER,
            rollType: tracker.rollType,
            targetName: NAME,
            saveDc: 15,
            saveType: 'CON',
            success: false,
            description: tracker.midFailDesc(1),
        }));

        await handler(event(NAME, { success: true }));
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign', tracker.trackingKey,
            { casterName: CASTER, dc: 15, successes: 1, failures: 1 }, CAMPAIGN);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            success: true,
            description: tracker.midSuccessDesc(1),
        }));

        // Non-terminal saves touch ONLY the counter: no conditions, no targetEffects, no prompt clear.
        expect(setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(clearFleshToStonePrompt).not.toHaveBeenCalled();
        expect(setCombatSummary).toHaveBeenCalledTimes(2);
        expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
    });

    it('ends the spell on the 3rd success: conditions cleared, tracking nulled, other targets preserved', async () => {
        setupTracker(tracker, { successes: 2 });
        const handler = tracker.create(CAMPAIGN, combatSummary, setCombatSummary);

        await handler(event(NAME, { success: true }));

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, NAME, 'activeConditions', [], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects',
            [{ target: 'Bob', effect: tracker.teEffect, source: CASTER }], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(3, 'campaign', tracker.trackingKey, null, CAMPAIGN);
        if (tracker.clearsPrompt) {
            expect(clearFleshToStonePrompt).toHaveBeenCalledWith(CAMPAIGN, NAME);
        } else {
            expect(clearFleshToStonePrompt).not.toHaveBeenCalled();
        }
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            rollType: tracker.rollType,
            targetName: NAME,
            saveType: 'CON',
            success: true,
            description: tracker.doneSuccessDesc,
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: NAME,
            condition: 'Restrained',
        }));
        expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
    });

    it('petrifies on the 3rd failure: restrained removed, petrified applied, tracking nulled, no clock armed', async () => {
        setupTracker(tracker, { failures: 2 });
        const handler = tracker.create(CAMPAIGN, combatSummary, setCombatSummary);

        await handler(event(NAME, { success: false }));

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, NAME, 'activeConditions', ['petrified'], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects',
            [{ target: 'Bob', effect: tracker.teEffect, source: CASTER }], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(3, 'campaign', tracker.trackingKey, null, CAMPAIGN);
        // Class-5 petrification ruling (2026-11-29): the residual statue arms NO
        // clock — exactly the three documented writes, no pendingExpirations lane,
        // and no until/expiryRounds/rounds key in ANY payload (manual GM action is
        // the only drain).
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(setRuntimeValue.mock.calls.some(call => call[1] === 'pendingExpirations')).toBe(false);
        expect(JSON.stringify(setRuntimeValue.mock.calls)).not.toMatch(/until|expiryRounds|"rounds"/);
        expect(logService.addEntry).toHaveBeenCalledTimes(3);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            rollType: tracker.rollType,
            targetName: NAME,
            saveType: 'CON',
            success: false,
            description: tracker.doneFailDesc,
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: NAME,
            condition: 'Restrained',
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: NAME,
            condition: 'Petrified',
            note: tracker.petrifiedNote,
        }));
        expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
    });
});

describe('prismatic-spray-violet save-result handler', () => {
    const combatSummary = { round: 1, creatures: [{ name: NAME, type: 'player' }] };
    const trackingKey = `_prismaticSprayViolet_${NAME.replace(/\s+/g, '_')}`;
    const BANISHMENT = {
        effect: 'banishment',
        target: NAME,
        source: CASTER,
        duration: 'Concentration, up to 1 minute',
        permanent: false,
    };

    beforeEach(() => {
        vi.clearAllMocks();
        setCombatSummary = vi.fn();
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === trackingKey) return { casterName: CASTER, dc: 15 };
            if (key === NAME && prop === 'activeConditions') return ['blinded'];
            if (key === 'campaign' && prop === 'targetEffects') return [
                { target: NAME, effect: 'prismatic_spray_violet', source: CASTER },
                { target: 'Bob', effect: 'prismatic_spray_violet', source: CASTER },
            ];
            return null;
        });
    });

    it('ends blindness on a WIS save success: blinded removed, other targets preserved, no banishment', async () => {
        const handler = createPrismaticSprayVioletHandler(CAMPAIGN, combatSummary, setCombatSummary);

        await handler(event(NAME, { success: true }));

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, NAME, 'activeConditions', [], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects',
            [{ target: 'Bob', effect: 'prismatic_spray_violet', source: CASTER }], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(3, 'campaign', trackingKey, null, CAMPAIGN);
        expect(clearFleshToStonePrompt).not.toHaveBeenCalled();
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            rollType: 'save-prismatic-spray-violet',
            targetName: NAME,
            saveDc: 15,
            saveType: 'WIS',
            success: true,
            description: `${NAME} succeeded on WIS save against Prismatic Spray (Violet ray). Blindness ends.`,
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: NAME,
            condition: 'Blinded',
        }));
        expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
    });

    it('banishes on a WIS save failure: incapacitated applied, exact banishment effect replaces the ray entry, other targets preserved', async () => {
        const handler = createPrismaticSprayVioletHandler(CAMPAIGN, combatSummary, setCombatSummary);

        await handler(event(NAME, { success: false }));

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, NAME, 'activeConditions', ['incapacitated'], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects',
            [{ target: 'Bob', effect: 'prismatic_spray_violet', source: CASTER }, BANISHMENT], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(3, 'campaign', trackingKey, null, CAMPAIGN);
        expect(logService.addEntry).toHaveBeenCalledTimes(4);
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'save_result',
            rollType: 'save-prismatic-spray-violet',
            targetName: NAME,
            saveDc: 15,
            saveType: 'WIS',
            success: false,
            description: `${NAME} failed WIS save against Prismatic Spray (Violet ray) and is banished to another plane of existence.`,
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: NAME,
            condition: 'Blinded',
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: NAME,
            condition: 'Incapacitated',
        }));
        expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'ability_use',
            characterName: CASTER,
            abilityName: 'Prismatic Spray (Violet ray)',
        }));
        expect(setCombatSummary).toHaveBeenCalledWith(combatSummary);
    });

    // #871 pin: on save FAILURE the handler swaps this target's ray te for a fresh
    // banishment te. The dedupe must be banishment-identity-exact (effect+target+
    // source), so ONE pass with every near-miss row present proves the whole
    // matrix: same-caster effects of OTHER classes (hunter's-mark-shaped), other
    // casters' banishments, same-caster banishments on OTHER targets, and other
    // targets' rays all survive byte-intact in seed order; only the stale
    // (NAME, CASTER, 'banishment') triple is replaced by the fresh te.
    it('#871: failed-save dedupe is identity-exact — every near-miss te survives byte-intact, stale duplicate replaced', async () => {
        const rayOnBob = { target: 'Bob', effect: 'prismatic_spray_violet', source: CASTER };
        const huntersMark = { target: NAME, effect: 'hunters_mark', source: CASTER, duration: 'concentration' };
        const otherCasterBanishmentOnName = { effect: 'banishment', target: NAME, source: 'OtherCaster', duration: 'Concentration, up to 1 minute', permanent: false };
        const myBanishmentOnBob = { effect: 'banishment', target: 'Bob', source: CASTER, duration: 'Concentration, up to 1 minute', permanent: false };
        const staleBanishmentOnName = { ...BANISHMENT, duration: 'stale duplicate, must be replaced' };

        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === trackingKey) return { casterName: CASTER, dc: 15 };
            if (key === NAME && prop === 'activeConditions') return ['blinded'];
            if (key === 'campaign' && prop === 'targetEffects') return [
                { target: NAME, effect: 'prismatic_spray_violet', source: CASTER }, // this save's ray: removed
                rayOnBob,                    // wrong target: survives
                huntersMark,                 // wrong effect: survives
                otherCasterBanishmentOnName, // wrong source: survives
                myBanishmentOnBob,           // same source, wrong target: survives
                staleBanishmentOnName,       // exact triple: replaced by the fresh te
            ];
            return null;
        });

        const handler = createPrismaticSprayVioletHandler(CAMPAIGN, combatSummary, setCombatSummary);
        await handler(event(NAME, { success: false }));

        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', [
            rayOnBob,
            huntersMark,
            otherCasterBanishmentOnName,
            myBanishmentOnBob,
            BANISHMENT,
        ], CAMPAIGN);
    });
});

/**
 * NBb-3 (lane D 2026-11-29) — PETRIFICATION-RULING DATA-AUTHORITY LEG: the
 * residual Petrified produced by the flesh-to-stone repeat-save ladder must be
 * CLASS 5 (indeterminate "until cured" — no clock, NO sweep marker, manual GM
 * action only; AGENTS.md Duration policy + the 2026-11-29 petrification
 * ruling). BY-name disk law pinned here is the premise both behavior legs rely
 * on (the handler leg — 3rd failure arms no clock — lives in the shared
 * petrify test above; the queue-drain leg is owned by expirationQueue.test.js):
 *   • 5e  public/data/spells.json   Flesh to Stone: duration 'Up to 1 minute',
 *     concentration: true  → the ceiling is 1 minute (generic concentration
 *     lane, class 'combat' at 10 rounds);
 *   • 2024 public/data/2024/spells.json: duration 'Concentration, up to 1
 *     minute', concentration: true — same ceiling.
 * The ceiling bounds the CONCENTRATION only; after three failed saves the
 * statue is permanent until a GM (or dispel/cure) ends it.
 */
describe('NBb-3 — petrification data authority: Flesh to Stone disk rows', () => {
    it('both rulesets cap at 1 minute of concentration; neither row authors any petrification duration', () => {
        const row5e = spells5e.find(s => s.name === 'Flesh to Stone');
        const row24 = spells2024.find(s => s.name === 'Flesh to Stone');
        expect(row5e.duration).toBe('Up to 1 minute');
        expect(row5e.concentration).toBe(true);
        expect(row24.duration).toBe('Concentration, up to 1 minute');
        expect(row24.concentration).toBe(true);
        for (const row of [row5e, row24]) {
            expect(JSON.stringify(row)).not.toMatch(/petrified_(hours|rounds|minutes)/);
        }
    });
});