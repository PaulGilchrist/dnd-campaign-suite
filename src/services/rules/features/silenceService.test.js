// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * silenceService — VERBAL-gate identity reads, zone membership geometry, and
 * the silenced targetEffects producer lanes.
 * Lane map:
 *   - Zone membership geometry is owned HERE, delegated from
 *     applyDamage.silence.test.js ("Zone membership geometry is owned by
 *     silenceService.test.js").
 *   - Zone STORE WRITES (silenceCaster/silenceCenter/silenceRadius triple):
 *     SilenceModal.test.jsx. clear_silence_zone expiry seam:
 *     clearExpirationEffects_additional_types.test.js. Zone round maturation:
 *     zoneDurationClock.test.js; turn-END repeat saves: repeatSaveService.test.js.
 *   - Cast-popup parsers (numeric-first size, feet/mile tokens, LOUD refuse):
 *     modalSpells.js parity mirror owns that law (modalSpells.silenceSize.test.js).
 *   - te bucket writes route through writeTargetEffectsBucket (canonical home —
 *     targetEffectsBucket.test.js owns the drain-to-evict law); this lane pins
 *     its own producer compliance: full drain DELETES the key, never an `[]` ghost.
 * The runtime fake is the campaign-scoping tripwire: EVERY read must carry the
 * exact campaign, and 'combatSummary' may NEVER be read through the runtime
 * store — it belongs to campaign-scoped combatData.getCombatSummary.
 * NO-CLOCK: duration is a constant string on the trigger envelope; membership
 * rides the silenceCaster strict-true flag + concentration te. Zero dice —
 * Silence has no saving throw.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    isSilenceActive,
    getSilenceSource,
    isCreatureInSilenceZone,
    addSilencedTarget,
    removeSilencedTargets,
} from './silenceService.js';

const CAMPAIGN = 'test-campaign';
const ALLOWED_CAMPAIGNS = new Set([CAMPAIGN]);

// STATEFUL argument-keyed runtime fake.
const runtimeState = new Map(); // `${owner}|${key}` -> value

function seed(owner, key, value) {
    runtimeState.set(`${owner}|${key}`, value);
}

function getRuntimeValueSpy(...args) {
    if (args.length > 3) throw new Error(`runtime fake: >3-arg read ${args[0]}/${args[1]}`);
    const [owner, key, campaignName] = args;
    if (!ALLOWED_CAMPAIGNS.has(campaignName)) {
        throw new Error(`runtime fake: read must carry the exact campaign, got "${campaignName}"`);
    }
    if (key === 'combatSummary') {
        // combatSummary must NEVER be read through the runtime store —
        // campaign-scoped combatData.getCombatSummary only.
        throw new Error('runtime fake: combatSummary must be read via combatData.getCombatSummary');
    }
    const pair = `${owner}|${key}`;
    return runtimeState.has(pair) ? runtimeState.get(pair) : null; // real getRuntimeValue defaults missing keys to null
}

const setRuntimeValueSpy = vi.fn();
const deleteRuntimeKeySpy = vi.fn();

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (...args) => getRuntimeValueSpy(...args),
    setRuntimeValue: (...args) => setRuntimeValueSpy(...args),
    deleteRuntimeKey: (...args) => deleteRuntimeKeySpy(...args),
}));

// getDistanceFeet stays mocked: hex-distance math belongs to rangeValidation.test.js.
// isDistanceInRange is PURE — run REAL (exact-boundary verdict comes from the
// repo-owned comparator).
vi.mock('../combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
}));

// Campaign-scoped combatData fake: every read must carry CAMPAIGN exactly;
// OFF-target campaigns bleed-throw.
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

const { getDistanceFeet } = await import('../combat/rangeValidation.js');
const { getCombatSummary } = await import('../../encounters/combatData.js');

let summaryCacheValue = null; // stands in for cachedCombatSummaries.get(campaignName)
function seedSummary(value) {
    summaryCacheValue = value;
}

beforeEach(() => {
    vi.resetAllMocks();
    summaryCacheValue = null;
    runtimeState.clear();
    getCombatSummary.mockImplementation((campaignName) => {
        if (!ALLOWED_CAMPAIGNS.has(campaignName)) {
            throw new Error(`combatData fake: unexpected campaign "${campaignName}"`);
        }
        return summaryCacheValue;
    });
    setRuntimeValueSpy.mockImplementation((owner, key, value, campaignName) => {
        if (owner !== 'campaign' || key !== 'targetEffects') {
            throw new Error(`runtime fake: unexpected write ${owner}/${key}`);
        }
        if (!ALLOWED_CAMPAIGNS.has(campaignName)) {
            throw new Error(`runtime fake: unexpected campaign "${campaignName}"`);
        }
        runtimeState.set(`${owner}|${key}`, value);
    });
    deleteRuntimeKeySpy.mockImplementation((owner, key, campaignName) => {
        if (owner !== 'campaign' || key !== 'targetEffects') {
            throw new Error(`runtime fake: unexpected delete ${owner}/${key}`);
        }
        if (!ALLOWED_CAMPAIGNS.has(campaignName)) {
            throw new Error(`runtime fake: unexpected campaign "${campaignName}"`);
        }
        runtimeState.delete(`${owner}|${key}`);
    });
});

describe('isSilenceActive / getSilenceSource (VERBAL-gate identity reads)', () => {
    it('isSilenceActive: strict === true only — truthy near-misses are not activation', () => {
        seed('Caster', 'silenceCaster', true);
        expect(isSilenceActive('Caster', CAMPAIGN)).toBe(true);

        for (const nearMiss of ['true', 1, {}, [], 'yes', null]) {
            seed('Caster', 'silenceCaster', nearMiss);
            expect(isSilenceActive('Caster', CAMPAIGN)).toBe(false);
        }
    });

    it('getSilenceSource: first exact lowercase "silence" buff row wins; case/effect near-misses and absent stores return null', () => {
        seed('Target', 'activeBuffs', [
            { effect: 'Silence', sourceCharacter: 'WrongCase' },
            { effect: 'silenced', sourceCharacter: 'WrongByte' },
        ]);
        expect(getSilenceSource('Target', CAMPAIGN)).toBeNull();

        seed('Target', 'activeBuffs', [
            { effect: 'invisibility', sourceCharacter: 'Ally2' },
            { effect: 'silence', sourceCharacter: 'Ally1' },
            { effect: 'silence', sourceCharacter: 'Second' },
            { effect: 'silence' }, // first match wins even when later rows also match
        ]);
        expect(getSilenceSource('Target', CAMPAIGN)).toBe('Ally1');

        seed('Target', 'activeBuffs', null);
        expect(getSilenceSource('Target', CAMPAIGN)).toBeNull();
        seed('Target', 'activeBuffs', []);
        expect(getSilenceSource('Target', CAMPAIGN)).toBeNull();
    });
});

describe('isCreatureInSilenceZone', () => {
    it('inactive caster: false with everything downstream never consulted', () => {
        seed('Caster', 'silenceCaster', false);
        seed('campaign', 'targetEffects', [
            { target: 'Target', effect: 'silenced', source: 'Caster' },
        ]);

        expect(isCreatureInSilenceZone('Target', 'Caster', CAMPAIGN)).toBe(false);
        expect(getCombatSummary).not.toHaveBeenCalled();
    });

    it('manual-picker te membership admits the exact triple; near-misses and the no-center arm fall through to caster-only', () => {
        seed('Caster', 'silenceCaster', true);
        seed('Caster', 'silenceCenter', null);
        seed('campaign', 'targetEffects', [
            { target: 'Target', effect: 'silenced', source: 'Caster', duration: 'concentration' },
        ]);
        expect(isCreatureInSilenceZone('Target', 'Caster', CAMPAIGN)).toBe(true);

        // near-miss te rows: wrong source, wrong-case effect, wrong target,
        // registry name confusion ('silence' buff vs 'silenced' te) — none admit.
        for (const row of [
            { target: 'Target', effect: 'silenced', source: 'OtherCaster' },
            { target: 'Target', effect: 'Silenced', source: 'Caster' },
            { target: 'Other', effect: 'silenced', source: 'Caster' },
            { target: 'Target', effect: 'silence', source: 'Caster' },
        ]) {
            seed('campaign', 'targetEffects', [row]);
            expect(isCreatureInSilenceZone('Target', 'Caster', CAMPAIGN)).toBe(false);
        }

        // no-center point model: membership is the caster themselves — nobody else.
        seed('campaign', 'targetEffects', []);
        expect(isCreatureInSilenceZone('Caster', 'Caster', CAMPAIGN)).toBe(true);
        expect(isCreatureInSilenceZone('Ally', 'Caster', CAMPAIGN)).toBe(false);
    });

    it('grid geometry: 20ft boundary IN / 25ft OUT, JSON-string and object centers, players+creatures union, string radius coerced', () => {
        // handler canonical center form: JSON string (silenceHandler resolveSilenceCenter)
        seed('Caster', 'silenceCaster', true);
        seed('campaign', 'targetEffects', []);
        seed('Caster', 'silenceCenter', JSON.stringify({ gridX: 5, gridY: 5 }));
        seedSummary({
            players: [{ name: 'Caster', gridX: 5, gridY: 5 }],
            creatures: [
                { name: 'Near', gridX: 6, gridY: 5 },
                { name: 'Edge', gridX: 9, gridY: 5 },
                { name: 'Far', gridX: 10, gridY: 5 },
            ],
        });
        getDistanceFeet
            .mockReturnValueOnce(5)
            .mockReturnValueOnce(20)
            .mockReturnValueOnce(25);

        expect(isCreatureInSilenceZone('Near', 'Caster', CAMPAIGN)).toBe(true);
        expect(isCreatureInSilenceZone('Edge', 'Caster', CAMPAIGN)).toBe(true); // exact boundary: real comparator 20<=20
        expect(isCreatureInSilenceZone('Far', 'Caster', CAMPAIGN)).toBe(false);
        // geometry is centered on the STORED center, measured to the target's grid point
        expect(getDistanceFeet).toHaveBeenCalledWith({ gridX: 5, gridY: 5 }, { gridX: 6, gridY: 5 });

        // center stored as plain object is also handled; players-array lookup
        seed('Caster', 'silenceCenter', { gridX: 5, gridY: 5 });
        seedSummary({
            players: [{ name: 'Player1', gridX: 6, gridY: 5 }],
            creatures: [],
        });
        getDistanceFeet.mockReturnValueOnce(5);
        expect(isCreatureInSilenceZone('Player1', 'Caster', CAMPAIGN)).toBe(true);

        // radius stored as numeric string '25': far at 25ft now IN
        seed('Caster', 'silenceRadius', '25');
        seedSummary({
            players: [],
            creatures: [{ name: 'Far', gridX: 10, gridY: 5 }],
        });
        getDistanceFeet.mockReturnValueOnce(25);
        expect(isCreatureInSilenceZone('Far', 'Caster', CAMPAIGN)).toBe(true);
    });

    it('default radius 20 when radius key absent; unplaced/unknown targets and missing summary are false', () => {
        seed('Caster', 'silenceCaster', true);
        seed('campaign', 'targetEffects', []);
        seed('Caster', 'silenceCenter', JSON.stringify({ gridX: 5, gridY: 5 }));
        seedSummary({
            players: [{ name: 'Edge', gridX: 9, gridY: 5 }],
            creatures: [{ name: 'Unplaced' }],
        });
        getDistanceFeet.mockReturnValue(20); // exactly the DEFAULT radius

        expect(isCreatureInSilenceZone('Edge', 'Caster', CAMPAIGN)).toBe(true);
        expect(isCreatureInSilenceZone('Unplaced', 'Caster', CAMPAIGN)).toBe(false); // no grid coords
        expect(isCreatureInSilenceZone('Ghost', 'Caster', CAMPAIGN)).toBe(false); // not in summary

        seedSummary(null); // campaign cache miss
        expect(isCreatureInSilenceZone('Edge', 'Caster', CAMPAIGN)).toBe(false);
    });

    it('stored-summary JSON string parses; malformed summary warns and reads as no-zone', () => {
        seed('Caster', 'silenceCaster', true);
        seed('campaign', 'targetEffects', []);
        seed('Caster', 'silenceCenter', JSON.stringify({ gridX: 5, gridY: 5 }));
        seedSummary(JSON.stringify({
            players: [],
            creatures: [{ name: 'Near', gridX: 6, gridY: 5 }],
        }));
        getDistanceFeet.mockReturnValue(5);
        expect(isCreatureInSilenceZone('Near', 'Caster', CAMPAIGN)).toBe(true);

        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        seedSummary('{oops');
        expect(isCreatureInSilenceZone('Near', 'Caster', CAMPAIGN)).toBe(false);
        expect(consoleWarn).toHaveBeenCalledWith(
            '[silence] Stored combat summary unavailable:',
            expect.any(SyntaxError),
        );
        consoleWarn.mockRestore();
    });

    it('malformed center string: LOUD console.error then no-center arm; parseable-but-centerless is the same arm, silently', () => {
        seed('Caster', 'silenceCaster', true);
        seed('campaign', 'targetEffects', []);
        seed('Caster', 'silenceCenter', '{oops');
        seedSummary({ players: [], creatures: [{ name: 'Near', gridX: 6, gridY: 5 }] });

        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        // no-center arm: caster stands at the zone center — nobody else joins.
        expect(isCreatureInSilenceZone('Target', 'Caster', CAMPAIGN)).toBe(false);
        expect(isCreatureInSilenceZone('Caster', 'Caster', CAMPAIGN)).toBe(true);
        expect(consoleError).toHaveBeenCalledWith(
            '[silence] Corrupt stored silenceCenter (producer resolveSilenceCenter always JSON.stringify) — no-center arm:',
            expect.any(SyntaxError),
        );
        // geometry never ran: distance untouched, summary never consulted
        expect(getDistanceFeet).not.toHaveBeenCalled();
        expect(getCombatSummary).not.toHaveBeenCalled();

        // JSON-parseable-but-centerless string falls in the same honest arm —
        // parse succeeded, so NOT corruption: no error.
        consoleError.mockClear();
        seed('Caster', 'silenceCenter', '{}');
        expect(isCreatureInSilenceZone('Target', 'Caster', CAMPAIGN)).toBe(false);
        expect(isCreatureInSilenceZone('Caster', 'Caster', CAMPAIGN)).toBe(true);
        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});

describe('addSilencedTarget (modal confirm lane, SilenceModal.jsx)', () => {
    it('appends the concentration row without mutating the input store; a null store seeds a fresh one', () => {
        const survivor = { target: 'Goblin', effect: 'silenced', source: 'WizardGirl' };
        const inputArray = [survivor];
        seed('campaign', 'targetEffects', inputArray);

        addSilencedTarget('ClericBoy', 'Orc', CAMPAIGN);

        const expected = [
            survivor,
            { target: 'Orc', effect: 'silenced', source: 'ClericBoy', duration: 'concentration' },
        ];
        const written = runtimeState.get('campaign|targetEffects');
        expect(written).toEqual(expected);
        // input purity: copy-then-push, survivor row identity preserved
        expect(inputArray).toEqual([survivor]);
        expect(written[0]).toBe(survivor);

        // null store seeds a fresh one-element array
        seed('campaign', 'targetEffects', null);
        addSilencedTarget('ClericBoy', 'Goblin', CAMPAIGN);
        expect(runtimeState.get('campaign|targetEffects')).toEqual([
            { target: 'Goblin', effect: 'silenced', source: 'ClericBoy', duration: 'concentration' },
        ]);
    });

    it('same target+effect+source overwrites IN PLACE (never appends a dupe); other-source row survives', () => {
        const otherSource = { target: 'Goblin', effect: 'silenced', source: 'WizardGirl' };
        seed('campaign', 'targetEffects', [
            otherSource,
            { target: 'Goblin', effect: 'silenced', source: 'ClericBoy', duration: 'stale' },
        ]);

        addSilencedTarget('ClericBoy', 'Goblin', CAMPAIGN);

        expect(runtimeState.get('campaign|targetEffects')).toEqual([
            otherSource,
            { target: 'Goblin', effect: 'silenced', source: 'ClericBoy', duration: 'concentration' },
        ]);
    });
});

describe('removeSilencedTargets (clear lane, silenceHandler)', () => {
    it('returns REMOVED names and writes survivors — other-source and other-effect rows survive', () => {
        const survivor = { target: 'Wizard', effect: 'silenced', source: 'OtherCaster' };
        seed('campaign', 'targetEffects', [
            { target: 'Goblin', effect: 'silenced', source: 'ClericBoy' },
            survivor,
            { target: 'Orc', effect: 'silenced', source: 'ClericBoy' },
            { target: 'Rat', effect: 'frightened', source: 'ClericBoy' },
        ]);

        const removed = removeSilencedTargets('ClericBoy', CAMPAIGN);

        expect(removed).toEqual(['Goblin', 'Orc']);
        // frightened-from-same-caster is a NEAR-MISS survivor — only the
        // silenced+source pair is drained.
        expect(runtimeState.get('campaign|targetEffects')).toEqual([
            survivor,
            { target: 'Rat', effect: 'frightened', source: 'ClericBoy' },
        ]);
        expect(setRuntimeValueSpy).toHaveBeenCalledTimes(1); // one whole-bucket broadcast
    });

    it('write budget: no matches -> ZERO writes; null store -> []; full drain -> key DELETED, never an [] ghost', () => {
        seed('campaign', 'targetEffects', [
            { target: 'Goblin', effect: 'silenced', source: 'OtherCaster' },
            { target: 'Orc', effect: 'frightened', source: 'ClericBoy' },
        ]);
        expect(removeSilencedTargets('ClericBoy', CAMPAIGN)).toEqual([]);
        expect(setRuntimeValueSpy).not.toHaveBeenCalled();
        expect(deleteRuntimeKeySpy).not.toHaveBeenCalled();

        seed('campaign', 'targetEffects', null);
        expect(removeSilencedTargets('ClericBoy', CAMPAIGN)).toEqual([]);
        expect(setRuntimeValueSpy).not.toHaveBeenCalled();

        // drain-to-evict law (targetEffectsBucket canonical home): emptying the
        // bucket DELETEs the key outright — an `[]` ghost write is forbidden.
        seed('campaign', 'targetEffects', [
            { target: 'Goblin', effect: 'silenced', source: 'ClericBoy' },
        ]);
        expect(removeSilencedTargets('ClericBoy', CAMPAIGN)).toEqual(['Goblin']);
        expect(deleteRuntimeKeySpy).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValueSpy).not.toHaveBeenCalled();
        expect(runtimeState.has('campaign|targetEffects')).toBe(false);
    });
});