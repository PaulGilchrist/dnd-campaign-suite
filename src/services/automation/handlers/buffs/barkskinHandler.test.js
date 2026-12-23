// @maintained-by-ai 2026-12-18
// barkskinHandler contract: selection popup shape, the RULESET-AWARE AC-floor
// gate — 5e floor 16 ("can't be less than 16") / 2024 floor 17, owner ruling
// W5(a) SESSION 25 (with the combat-summary AC fallback for EB-joined
// combatants, SP-013), buff registration/duration clock, and campaign log
// entries (the log line speaks the TRUE floor per ruleset). Re-application to
// a target that already has Barkskin is a NO-OP (triage #15 re-application
// family): no clock re-arm, no log row, no "gained" count — the popup states
// the honest no-effect. Duration law
// (AGENTS.md, 1 round = 6 s): disk durations 'Up to 1 hour' (5e) / '1 hour'
// (2024) ⇒ finite 600 rounds + until:'rest'; '10 minutes' ⇒ 100/'combat';
// sub-minute 'N rounds' stays a plain finite countdown; unparseable ⇒ NO
// clock armed (designed-immortal — the buff stands until manual removal,
// no dead hold entry is written). AC-floor arithmetic lives in
// targetAcComputation.test.js; confirm-lane wiring in
// useCustomHandlers.barkskin.test.js. rangeToFeet is a pure function and is
// used UNMOCKED (Touch ⇒ 8 ft per MELEE_RANGE_FT, '60 feet' ⇒ 60).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyBarkskin, isBarkskinActive } from './barkskinHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    // Read by the real-queue seam regression below (real addExpiration
    // anchors appliedRound at the current round).
    getCurrentCombatRound: vi.fn(() => 1),
}));

const campaignName = 'test-campaign';
const mapName = 'test-map';

function makePlayerStats(overrides = {}) {
    return { name: 'TestWizard', level: 5, ...overrides };
}

function makeAction(overrides = {}) {
    return {
        name: 'Barkskin',
        spell: { range: 'Touch', duration: 'Up to 1 hour', ...overrides.spell },
        automation: { type: 'barkskin', ...overrides.automation },
    };
}

function applyFor({ action = makeAction(), targetNames, characters, playerStats = makePlayerStats() }) {
    return applyBarkskin({
        action,
        playerStats,
        campaignName,
        targetNames,
        characters,
    });
}

function defaultApplyMocks() {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReset();
    useRuntimeState.setRuntimeValue.mockReset();
    expirations.addExpiration.mockReset();
    logService.addEntry.mockReset();
    combatData.getCombatSummary.mockReset();
}

// ─── handle ───

describe('barkskinHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Ally1' }] });
    });

    it('returns target selection popup with creature list and barkskin_target_selection type', async () => {
        combatData.getCombatSummary.mockReturnValue({
            creatures: [{ name: 'Ally1' }, { name: 'Ally2' }, { name: 'TestWizard' }],
        });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('barkskin_target_selection');
        expect(result.payload.name).toBe('Barkskin');
        expect(result.payload.creatureTargets).toEqual(['Ally1', 'Ally2', 'TestWizard']);
        expect(result.payload.duration).toBe('Up to 1 hour');
        expect(result.payload.range).toBe('Touch');
        expect(result.payload.rangeFt).toBe(8);
        expect(result.payload.attackerPos).toBeNull();
    });

    it('rides the authored range/duration through; a MISSING range REFUSES (Class A #1110 — the retired Touch default is DELETED) and a MISSING duration is LOUD null (no fabricated "Up to 1 hour")', async () => {
        // Class A #1110 (S35 — the #1092 range-guard fleet twin): the bare/corrupt
        // face (no range) REFUSES — the retired `|| 'Touch'` tail fabricated the
        // book range onto the picker; the row is the sole author (owner lineage
        // #1092 S16: a book-true default is still a fabrication). Duration has
        // NO default: the B5-13 no-fallback law — the fabricated 'Up to 1 hour'
        // is edition-wrong for the 2024 row ('1 hour'), so a missing byte is
        // LOUD and rides as null (honest absence in the payload; the popup
        // lane is metadata-only for this field — the picker reads
        // creatureTargets).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // Corrupt face: no range → refusal popup + loud console.error + refusal
        // row, ZERO writes (the picker never opens).
        const bare = await handle({ name: 'Barkskin', automation: { type: 'barkskin' } }, makePlayerStats(), campaignName, null);
        expect(bare).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Barkskin',
                description: "Barkskin refused: the spell row's range could not be resolved. Nothing spent.",
            },
        });
        expect(errSpy).toHaveBeenCalledWith(
            '[barkskinHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
            undefined,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'barkskin_refused',
            reason: 'range_missing',
        }));

        // Healthy control: range authored but duration missing → duration rides
        // as LOUD null (the MA-1215 leg), range rides verbatim. (Literal action
        // — makeAction's spell spread would keep the default duration.)
        const noDuration = await handle({ name: 'Barkskin', spell: { range: 'Touch' }, automation: { type: 'barkskin' } }, makePlayerStats(), campaignName, null);
        expect(noDuration.payload.range).toBe('Touch');
        expect(noDuration.payload.duration).toBeNull();
        expect(noDuration.payload.rangeFt).toBe(8);

        // Explicit spell: the authored range/duration ride through, '60 feet' ⇒ 60 ft.
        const explicit = await handle(makeAction({ spell: { range: '60 feet', duration: '8 hours' } }), makePlayerStats(), campaignName, null);
        expect(explicit.payload.range).toBe('60 feet');
        expect(explicit.payload.duration).toBe('8 hours');
        expect(explicit.payload.rangeFt).toBe(60);
        errSpy.mockRestore();
    });

    it('resolves attackerPos when mapName is provided, null when unresolved', async () => {
        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
        expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestWizard');

        targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: null });
        const unresolved = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(unresolved.payload.attackerPos).toBeNull();
    });

    it('returns empty creatureTargets when combat summary is missing or has no creatures', async () => {
        for (const summary of [null, { creatures: [] }]) {
            combatData.getCombatSummary.mockReturnValue(summary);
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('barkskin_target_selection');
            expect(result.payload.creatureTargets).toEqual([]);
        }
    });
});

// ─── applyBarkskin ───

describe('barkskinHandler.applyBarkskin', () => {
    beforeEach(defaultApplyMocks);

    it('returns null for null, empty, or non-array targetNames', async () => {
        for (const targetNames of [null, [], 'not-an-array']) {
            expect(await applyFor({ targetNames, characters: [] })).toBeNull();
        }
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('applies barkskin buff to a target below the 5e AC floor of 16 (registers buff, expiration, log — the log speaks the true 5e floor)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });

        expect(result).not.toBeNull();
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Barkskin');
        expect(result.payload.automation).toEqual({ type: 'barkskin' });
        expect(result.payload.description).toContain('1 target(s) gained Barkskin');
        expect(result.payload.description).toContain('Ally1');

        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'TestWizard' })]), campaignName);
        // Owner duration law: the disk duration 'Up to 1 hour' is ≥1 hour ⇒
        // FINITE hours×600 = 600 rounds + the ladder class until:'rest'.
        expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestWizard', targetName: 'Ally1', effects: expect.arrayContaining([expect.objectContaining({ type: 'remove_active_buff', buffName: 'Barkskin' })]), campaignName, rounds: 600, until: 'rest' });
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining("TestWizard cast Barkskin on Ally1. Target's AC becomes 16.") });
    });

    it('5e caster (default rules): skips targets with AC >= 16 (boundary inclusive) with no side effects', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            targetNames: ['Ally1', 'Ally2'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 16 } }, { name: 'Ally2', computedStats: { armorClass: 20 } }],
        });
        expect(result.payload.description).toContain('Barkskin failed on all 2 target(s)');
        expect(result.payload.description).toContain('they already have AC 16 or higher');
        expect(result.payload.description).toContain('Ally1 (AC 16)');
        expect(result.payload.description).toContain('Ally2 (AC 20)');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('2024 caster: skips targets with AC >= 17 (boundary inclusive) with no side effects', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            playerStats: makePlayerStats({ rules: '2024' }),
            targetNames: ['Ally1', 'Ally2'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 17 } }, { name: 'Ally2', computedStats: { armorClass: 20 } }],
        });
        expect(result.payload.description).toContain('Barkskin failed on all 2 target(s)');
        expect(result.payload.description).toContain('they already have AC 17 or higher');
        expect(result.payload.description).toContain('Ally1 (AC 17)');
        expect(result.payload.description).toContain('Ally2 (AC 20)');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it.each([
        ['5e (default floor 16)', undefined, 15, 16],
        ['2024 (floor 17)', '2024', 16, 17],
    ])('floor boundary: %s — AC one below the floor applies and the log speaks the true floor', async (_label, rules, ac, floor) => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const result = await applyFor({
            playerStats: makePlayerStats({ rules }),
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: ac } }],
        });
        expect(result.payload.description).toContain('1 target(s) gained Barkskin');
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining(`Target's AC becomes ${floor}.`),
        }));
    });

    it('resolves target AC from computedStats, armorClass, combat summary, or the default 10', async () => {
        // Every AC source below lands under the ruleset AC floor (5e 16 /
        // 2024 17 — the default caster is 5e), so the buff applies; the cases
        // pin the resolution chain (computedStats → direct armorClass →
        // absent-from-characters default 10) without crashing on empty/null
        // character lists.
        const cases = [
            ['computedStats.armorClass', [{ name: 'Ally1', computedStats: { armorClass: 14 } }]],
            ['direct armorClass fallback', [{ name: 'Ally1', armorClass: 15 }]],
            ['no AC info (defaults to 10)', [{ name: 'Ally1' }]],
            ['empty characters list', []],
            ['null characters list', null],
        ];
        for (const [label, characters] of cases) {
            useRuntimeState.getRuntimeValue.mockReturnValue([]);
            useRuntimeState.setRuntimeValue.mockClear();
            const result = await applyFor({ targetNames: ['Ally1'], characters });
            expect(result.payload.description, label).toContain('1 target(s) gained Barkskin');
            expect(result.payload.description, label).toContain('Ally1');
            expect(useRuntimeState.setRuntimeValue, label).toHaveBeenCalledTimes(1);
            expect(useRuntimeState.setRuntimeValue, label).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' })]), campaignName);
        }
    });

    it('re-application to a target that already has Barkskin has NO side effects (name match, effect value irrelevant)', async () => {
        for (const existing of [
            [{ name: 'Barkskin', effect: 'barkskin' }],
            [{ name: 'Barkskin', effect: 'other_effect' }],
        ]) {
            vi.clearAllMocks();
            useRuntimeState.getRuntimeValue.mockReturnValue(existing);
            const result = await applyFor({
                targetNames: ['Ally1'],
                characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
            });
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            // Triage #15 re-application family: no expiry-clock re-arm and no
            // log row for the existing-buff target.
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            // Not counted as "gained" — the popup states the honest no-effect.
            expect(result.payload.description).not.toContain('gained');
            expect(result.payload.description).toContain('Barkskin has no effect on Ally1');
            expect(result.payload.description).toContain('the target already has Barkskin');
        }
    });

    it('mixed cast: the existing-buff target gets NO clock/log/gained claim while the fresh target keeps the full legs', async () => {
        // S73: keyed (name, key) mock — the former sequential
        // mockReturnValueOnce pair was read-ORDER fragile: the S73
        // clock-replace-on-stamp drop leg adds a caster-store
        // (pendingExpirations) read per fresh stamp, which consumed Ally2's
        // queued buff list and stamped Ally2 as fresh (mutant). The keyed
        // shape answers every read explicitly — target activeBuffs AND the
        // caster's clock store (no lingering clock here — the drop leg is an
        // honest no-op for this pin) — immune to read ordering.
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'activeBuffs') {
                if (name === 'Ally2') return [{ name: 'Barkskin', effect: 'barkskin' }]; // already has it
                return [];                                                              // Ally1 — fresh
            }
            return [];
        });
        const result = await applyFor({
            targetNames: ['Ally1', 'Ally2'],
            characters: [
                { name: 'Ally1', computedStats: { armorClass: 14 } },
                { name: 'Ally2', computedStats: { armorClass: 15 } },
            ],
        });
        // The gained claim covers ONLY the fresh target — Ally2 is excluded
        // from the applied list (mutant: restoring the re-application count
        // would list Ally2 and add a second clock/log for it).
        expect(result.payload.description).toContain('1 target(s) gained Barkskin from a cast: Ally1.');
        expect(result.payload.description).toContain('Barkskin has no effect on Ally2');
        // One buff write, one clock, one log row — all for Ally1 only.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), campaignName);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Ally1' }));
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('cast Barkskin on Ally1'),
        }));
    });

    it('applies to multiple targets, skips high AC, logs each applied target only', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValueOnce([]).mockReturnValueOnce([]).mockReturnValueOnce([]);
        const result = await applyFor({
            targetNames: ['Ally1', 'Ally2', 'Ally3'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }, { name: 'Ally2', computedStats: { armorClass: 20 } }, { name: 'Ally3', computedStats: { armorClass: 15 } }],
        });
        expect(result.payload.description).toContain('2 target(s) gained Barkskin');
        expect(result.payload.description).toContain('Ally1');
        expect(result.payload.description).toContain('Ally3');
        expect(result.payload.description).toContain('Barkskin would not improve');
        expect(result.payload.description).toContain('Ally2 (AC 20)');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), campaignName);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally3', 'activeBuffs', expect.any(Array), campaignName);
        // One log entry per applied target; nothing for skipped targets.
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining('TestWizard cast Barkskin on Ally1') });
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, { type: 'ability_use', characterName: 'TestWizard', abilityName: 'Barkskin', description: expect.stringContaining('TestWizard cast Barkskin on Ally3') });
    });

    it('preserves existing buffs when appending Barkskin', async () => {
        const existingBuffs = [{ name: 'Mage Armor', effect: 'mage_armor', baseAc: 13 }, { name: 'Shield', effect: 'shield' }];
        useRuntimeState.getRuntimeValue.mockReturnValue(existingBuffs);
        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        const buffsArg = useRuntimeState.setRuntimeValue.mock.calls[0][2];
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Mage Armor', effect: 'mage_armor' }));
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Shield', effect: 'shield' }));
        expect(buffsArg).toContainEqual(expect.objectContaining({ name: 'Barkskin', effect: 'barkskin' }));
    });

    it('stamps the authored duration text on the buff and parses the clock (≥1min finite+marker, sub-minute finite rounds:N)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        // Owner duration law flip table (AGENTS.md, 1 round = 6 s): ≥1-minute
        // durations ride clauseDurationClock's FINITE minutes×10 / hours×600
        // conversion + the ladder class (≥1m <1h 'combat', ≥1h <24h 'rest');
        // "N rounds" stays a plain finite countdown. The unparseable face
        // arms NO clock at all — pinned in the no-arm test below.
        for (const [duration, clock] of [
            ['1 hour', { rounds: 600, until: 'rest' }],
            ['Up to 1 hour', { rounds: 600, until: 'rest' }],
            ['10 minutes', { rounds: 100, until: 'combat' }],
            ['2 rounds', { rounds: 2, until: null }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue([]);
            await applyFor({
                action: { name: 'Barkskin', spell: { duration }, automation: { type: 'barkskin' } },
                targetNames: ['Ally1'],
                characters: [{ name: 'Ally1', computedStats: { armorClass: 9 } }],
            });
            expect(expirations.addExpiration, duration).toHaveBeenLastCalledWith(expect.objectContaining({ targetName: 'Ally1', ...clock }));
            const buffsArg = useRuntimeState.setRuntimeValue.mock.calls.at(-1)[2];
            expect(buffsArg.find((b) => b.name === 'Barkskin').duration, duration).toBe(duration);
        }
    });

    it('unparseable duration arms NO clock (designed-immortal — buff still stamped, no dead Infinity hold)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        // Designed-immortal dead-hold ruling (backlog :367 / fixpass#30):
        // the former rounds:undefined pin wrote addExpiration's DEAD never-
        // maturing Infinity hold (no creature anchor, no sweep marker —
        // store pollution). A designed-immortal buff arms NO clock; the buff
        // application itself still lands (precedent: monsterSummon.js
        // armDurationClockIfEnforced).
        await applyFor({
            action: { name: 'Barkskin', spell: { duration: 'Custom duration' }, automation: { type: 'barkskin' } },
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 9 } }],
        });
        // STRONGEST no-arm form: zero expiry entries for the unparseable face.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // The buff application itself still lands: the stamp carries the
        // authored duration and the cast is logged (designed-immortal —
        // stands until manual removal).
        const buffsArg = useRuntimeState.setRuntimeValue.mock.calls.at(-1)[2];
        expect(buffsArg.find((b) => b.name === 'Barkskin').duration).toBe('Custom duration');
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestWizard',
            abilityName: 'Barkskin',
            description: expect.stringContaining('TestWizard cast Barkskin on Ally1'),
        }));
    });

    it.each([
        ['missing', {}],
        ['null', { duration: null }],
        ['empty string', { duration: '' }],
        ['whitespace-only', { duration: '   ' }],
        ['non-string', { duration: 3600 }],
    ])('B5-13 no-fallback: %s duration is LOUD — buff stamped with duration null, NO clock, cast still logged', async (_label, spellFields) => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = await applyFor({
            action: { name: 'Barkskin', spell: { ...spellFields }, automation: { type: 'barkskin' } },
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 9 } }],
        });
        // STRONGEST no-fabrication form: the stamp carries null — never the
        // former `|| 'Up to 1 hour'` fallback (edition-wrong for the 2024
        // row, a fabricated claim on the buff roster).
        const buffsArg = useRuntimeState.setRuntimeValue.mock.calls.at(-1)[2];
        expect(buffsArg.find((b) => b.name === 'Barkskin').duration).toBeNull();
        // STRONGEST no-arm form: zero expiry entries — the fabricated duration
        // must not fabricate the 600-round 'rest' clock either (a null rides
        // parseBarkskinDurationExpiry to its null face by construction).
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // LOUD — and the designed-immortal face still lands: the buff stands
        // until manual removal and the cast is logged.
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[barkskin]'));
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestWizard',
            abilityName: 'Barkskin',
            description: expect.stringContaining('TestWizard cast Barkskin on Ally1'),
        }));
        expect(result.payload.description).toContain('1 target(s) gained Barkskin');
        errSpy.mockRestore();
    });

    it.each([
        ['5e (default)', undefined, 16],
        ['2024', '2024', 17],
    ])('SP-013: skips an EB-joined combatant at the %s floor (combat-summary AC %i) absent from characters', async (_label, rules, ac) => {
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Knight', type: 'npc', ac }] });
        const result = await applyFor({ targetNames: ['Knight'], characters: [], playerStats: makePlayerStats({ rules }) });
        expect(result.payload.description).toContain('Barkskin failed on all 1 target(s)');
        expect(result.payload.description).toContain(`Knight (AC ${ac})`);
        expect(result.payload.description).toContain(`AC ${ac} or higher`);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('handles activeBuffs being null (not set)', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        const result = await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }],
        });
        expect(result).not.toBeNull();
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.arrayContaining([expect.objectContaining({ name: 'Barkskin' })]), campaignName);
    });
});

// ─── isBarkskinActive ───

describe('barkskinHandler.isBarkskinActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReset();
    });

    it('returns true when a Barkskin/barkskin buff is present, alone or among others', () => {
        for (const buffs of [
            [{ name: 'Barkskin', effect: 'barkskin', duration: '1_hour' }],
            [{ name: 'Shield', effect: 'shield' }, { name: 'Barkskin', effect: 'barkskin' }, { name: 'Haste', effect: 'haste' }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(true);
        }
    });

    it('returns false when name or effect does not match', () => {
        for (const buffs of [
            [{ name: 'Stone Skin', effect: 'barkskin' }],
            [{ name: 'Barkskin', effect: 'mage_armor' }],
        ]) {
            useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(false);
        }
    });

    it('returns false when activeBuffs is empty, null, non-array, or junk-filled', () => {
        for (const stored of [[], null, 'not-an-array', ['string', 42, { name: 'Shield', effect: 'shield' }]]) {
            useRuntimeState.getRuntimeValue.mockReturnValue(stored);
            expect(isBarkskinActive('Ally1', campaignName)).toBe(false);
        }
    });
});

// DURATION POLICY regression (wardingBondHandler twin): feed the PRODUCED
// stamp through the REAL expirationQueue consumer — 'Up to 1 hour' ⇒ 600
// rounds, class 'rest' matures exactly at appliedRound + 600, SURVIVES a new
// initiative roll, and drains at the rest seams (lane C).
describe('barkskin owner-law finite+marker clock (duration-law regression)', () => {
    it('matures at appliedRound + 600 (not before), SURVIVES newCombat, and drains at the short-rest seam', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
        // Fresh array PER READ (a shared mockReturnValue([]) instance would
        // let the handler's buffs.push bleed into the queue's own read).
        useRuntimeState.getRuntimeValue.mockImplementation(() => []);

        await applyFor({
            targetNames: ['Ally1'],
            characters: [{ name: 'Ally1', computedStats: { armorClass: 12 } }],
        });

        const args = expirations.addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(600);
        expect(args.until).toBe('rest');

        // Producer args feed the real queue (runtime store mocked;
        // getCurrentCombatRound mock anchors appliedRound at 1).
        queue.addExpiration(args);
        const armed = useRuntimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: 'Ally1', appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null,
        });

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // 1 + 600 = 601 is the maturity seam: round 600 is still armed.
        expect(queue.processExpirationList(armed, 600, 'TestWizard', campaignName, 'Ally1'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        // The round seam matures the finite clock exactly at 601.
        const matured = queue.processExpirationList(armed, 601, 'TestWizard', campaignName, 'Ally1');
        expect(matured.expiredCount).toBe(1);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([]);

        useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
            (name === 'TestWizard' && key === 'pendingExpirations' ? armed : []));
        // Drain matrix (universal elapsed-time ladder, lane C): 'rest' class
        // SURVIVES a new initiative roll / board clear, drains at a rest.
        expect(queue.entryDrainsAtSweepSeam(armed[0], 'newCombat')).toBe(false);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestWizard' })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestWizard', seam: 'shortRest' })).toBe(1);
        expect(useRuntimeState.setRuntimeValue.mock.calls
            .filter(c => c[1] === 'pendingExpirations')
            .at(-1)[2]).toEqual([]);
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast arms a
// SECOND clock and the older one matures first — stripping the fresh buff. The
// fix: drop the (buff, target) entry BEFORE arming (the foresight re-grant-
// hygiene shape). Ruling pins: re-grant after early consumption → exactly ONE
// live clock; FULL duration on the fresh arm ('Up to 1 hour' ⇒ 600/'rest');
// foreign (other buff name) AND sibling-target clocks survive byte-identical;
// no lingering entry ⇒ zero-write no-op (idempotent).
describe('barkskinHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's clock still rides the caster's pendingExpirations.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Barkskin' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        const SIBLING_CLOCK = { target: 'Ally3', effects: [{ type: 'remove_active_buff', buffName: 'Barkskin' }], appliedRound: 2, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === 'TestWizard') return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyFor({ targetNames: ['Ally1'], characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }] });

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestWizard', 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], campaignName);
        // The fresh arm: exactly ONE addExpiration carrying the FULL duration
        // (owner law: 'Up to 1 hour' ⇒ 600 rounds + 'rest' ladder class).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestWizard',
            targetName: 'Ally1',
            effects: [{ type: 'remove_active_buff', buffName: 'Barkskin' }],
            campaignName,
            rounds: 600,
            until: 'rest',
        });
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === 'TestWizard') return stored;
                return [];
            });

            await applyFor({ targetNames: ['Ally1'], characters: [{ name: 'Ally1', computedStats: { armorClass: 14 } }] });

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'TestWizard', 'pendingExpirations', expect.any(Array), campaignName);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});