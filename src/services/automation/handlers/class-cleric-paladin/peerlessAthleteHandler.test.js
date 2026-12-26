// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Peerless Athlete self-buff activation contract: already-active guard, Channel Divinity
// charge spending (stored charges win; class-level max sourcing with fallbacks), the
// W13=A refusal row, activeBuffs append, duration passthrough/default, expiration, and
// logging resilience. Deterministic — all dependencies mocked, no timers, no DOM.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './peerlessAthleteHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');
const { addEntry } = await import('../../../ui/logService.js');

const campaignName = 'test-campaign';

// The buff object the handler appends for a default '1_hour' automation duration.
const PEERLESS_BUFF = { name: 'Peerless Athlete', effect: 'peerless_athlete', duration: '1_hour' };

function makePlayerStats({ channelDivinity = 2, classSpecificCharges = null } = {}) {
    const class_levels = Array.from({ length: 6 }, (_, i) => {
        const entry = { level: i + 1 };
        if (i + 1 === 6) {
            if (channelDivinity != null) entry.channel_divinity = channelDivinity;
            if (classSpecificCharges != null) entry.class_specific = { channel_divinity_charges: classSpecificCharges };
        }
        return entry;
    });
    return { name: 'TestCleric', level: 6, class: { class_levels } };
}

function makeAction(overrides = {}) {
    return {
        name: 'Peerless Athlete',
        automation: {
            type: 'peerless_athlete',
            duration: '1_hour',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function mockRuntime({ active = false, charges = 2, activeBuffs = [] } = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'peerlessAthleteActive') return active;
        if (key === 'activeBuffs') return activeBuffs;
        if (key === 'channelDivinityCharges') return charges;
        return null;
    });
}

describe('peerlessAthleteHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns an info popup without touching runtime state when already active', async () => {
        mockRuntime({ active: true });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe('Peerless Athlete is already active.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses with an info popup and a W13=A refusal row when charges are 0, spending nothing', async () => {
        mockRuntime({ charges: 0 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'peerless_athlete_refused',
            reason: 'no_channel_divinity_charges',
            characterName: 'TestCleric',
            abilityName: 'Peerless Athlete',
            description: 'Peerless Athlete refused: no Channel Divinity charges remaining. Nothing spent.',
        }));
    });

    // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and the spend wrote NaN into the runtime store.
    // Validate-first: loud console.error, the exhaustion popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a W13=A exhaustion row). Finite
    // faces untouched.
    // Two distinct corrupt faces of Number.isFinite: NaN (via a non-numeric
    // coercion) and Infinity (non-finite but numeric). Other corrupt shapes
    // ({}, literal NaN) coerce through the SAME NaN face as 'abc' — no extra cases.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
        mockRuntime({ charges: corrupt });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Peerless Athlete',
                    automationType: 'peerless_athlete',
                    description: 'No Channel Divinity charges remaining.',
                    automation: makeAction().automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[peerlessAthleteHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
                'TestCleric', corrupt,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('finite coercion faces are untouched: a numeric-string bucket still decrements by exactly one, silently', async () => {
        // The guard checks FINITENESS, not typeof — '2' coerces finite and must
        // ride the historical path exactly (no over-refusal).
        mockRuntime({ charges: '2' });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'channelDivinityCharges', 1, campaignName);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('spends a charge, appends the buff to existing activeBuffs, schedules expiration, and logs', async () => {
        mockRuntime({ activeBuffs: [{ name: 'Existing Buff', effect: 'existing' }] });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe(
            'Peerless Athlete activated! You have Advantage on Strength (Athletics) and Dexterity (Acrobatics) checks, and Long/High Jump distance +10 feet for 1 hour.'
        );
        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'channelDivinityCharges', 1, campaignName);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'peerlessAthleteActive', true, campaignName);
        // Exact array: existing buffs preserved in order, new buff appended with its full shape.
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestCleric',
            'activeBuffs',
            [{ name: 'Existing Buff', effect: 'existing' }, PEERLESS_BUFF],
            campaignName,
        );
        // Owner duration law (1 round = 6 s): 1 hour = 600 rounds with the
        // DERIVED sweep class 'rest' (sweepClassForRounds(600)) — a short or
        // long rest clears the buff early; an initiative roll never does.
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestCleric',
            targetName: 'TestCleric',
            effects: [{ type: 'peerless_athlete_end' }],
            campaignName,
            rounds: 600,
            until: 'rest',
        });
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestCleric',
            abilityName: 'Peerless Athlete',
            description: expect.stringContaining('activated Peerless Athlete'),
        }));
    });

    it('treats a non-array activeBuffs runtime value as empty', async () => {
        mockRuntime({ activeBuffs: 'not-an-array' });

        await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'activeBuffs', [PEERLESS_BUFF], campaignName);
    });

    it.each([
        ['uses the automation duration when provided', 'until_end_of_turn', 'until_end_of_turn'],
        ['defaults to 1_hour when the automation duration is falsy', null, '1_hour'],
    ])('buff duration: %s', async (_label, autoDuration, expectedDuration) => {
        mockRuntime();

        await handle(makeAction({ automation: { duration: autoDuration } }), makePlayerStats(), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestCleric',
            'activeBuffs',
            [{ name: 'Peerless Athlete', effect: 'peerless_athlete', duration: expectedDuration }],
            campaignName,
        );
    });

    it.each([
        // Stored charges win over the class max (class max is 2 here; writing 2 proves
        // the stored 3 was used, not the class value).
        ['spends stored charges, which win over the class max', makePlayerStats(), 3, 2],
        ['uses class-level channel_divinity as the max when nothing is stored', makePlayerStats({ channelDivinity: 5 }), null, 4],
        ['falls back to class_specific.channel_divinity_charges', makePlayerStats({ channelDivinity: null, classSpecificCharges: 4 }), null, 3],
    ])('charge sourcing: %s', async (_label, stats, stored, expectedRemaining) => {
        mockRuntime({ charges: stored });

        await handle(makeAction(), stats, campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'channelDivinityCharges', expectedRemaining, campaignName);
    });

    // B5-13 falsifier (fixpass#1259): the retired `?? 2` default FABRICATED 2
    // charges on rows that author none. Absent authorship must refuse loudly —
    // never a silent 2, never a spend write.
    it('refuses loudly with zero writes when the class row authors no channel-divinity charges — never a fabricated 2', async () => {
        mockRuntime({ charges: null });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats({ channelDivinity: null }), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[peerlessAthleteHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:',
                'TestCleric',
                6,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A: the honest absence rides the standard exhaustion refusal row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'peerless_athlete_refused',
                reason: 'no_channel_divinity_charges',
            }));
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('respects an AUTHORED channel_divinity: 0 (?? not ||) — refuses with zero writes and never falls through to class_specific', async () => {
        // The `||` falsy quirk is FIXED: authored 0 is no longer absent, so the
        // class_specific 4 does NOT win — the ?? chain respects the authored 0 →
        // max 0 → refusal, zero spend (disk-shaped 2024 Cleric L1).
        mockRuntime({ charges: null });

        const result = await handle(makeAction(), makePlayerStats({ channelDivinity: 0, classSpecificCharges: 4 }), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (owner ruling 2026-11-30): table-visible refusal row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'peerless_athlete_refused',
            reason: 'no_channel_divinity_charges',
        }));
    });

    it('still returns the activation popup when the log entry rejects', async () => {
        mockRuntime();
        addEntry.mockRejectedValueOnce(new Error('log failed'));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('activated!');
    });
});
