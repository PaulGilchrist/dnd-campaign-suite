// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Lane: buffToggle.js contract tests over the REAL runtime store — the stored
// buff-entry shape is owned here (protectionFromEvilAndGoodHandler.test.js
// delegates it), plus exact-name matching, corrupted-state guards, and the
// shared pre-pay disclosure leaf. fetch is mocked at the network edge only.
// No standalone getActiveBuffs lane: its passthrough is exercised via
// isBuffActive delegation and store read-backs; its non-array guard via the
// hasBuffEffect empty-store case. Deterministic; no app churn expected.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { clearRuntimeState, setRuntimeValue as setRuntimeProp, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { computeToggledBuffs, toggleBuff, getActiveBuffs, isBuffActive, hasBuffEffect, recastToggleOffDisclosure, RECAST_TOGGLE_OFF_DISCLOSURE } from './buffToggle.js';

// ── Helpers ─────────────────────────────────────────────────────

function resetRuntime() {
    for (const key of getAllStoreKeys()) {
        clearRuntimeState(key);
    }
}

// Sparse on purpose: every omitted field rides the `|| default` fallback in
// computeToggledBuffs, so all makeAuto consumers exercise the defaults path.
function makeAuto(overrides = {}) {
    return { effect: 'sample_effect', duration: '1 minute', ...overrides };
}

// ── Tests ───────────────────────────────────────────────────────

beforeEach(() => {
    vi.restoreAllMocks();
    resetRuntime();
    vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
    });
});

describe('computeToggledBuffs', () => {
    it('computes both toggle directions from the given array without mutating it (SP-094 atomic-writer contract)', () => {
        const existing = [{ name: 'Bless', effect: '+1 saves' }];

        const deactivation = computeToggledBuffs(existing, 'Bless', makeAuto(), 'caster');
        expect(deactivation).toMatchObject({ isActive: false, wasActive: true });
        expect(deactivation.buffs).toHaveLength(0);
        expect(existing).toEqual([{ name: 'Bless', effect: '+1 saves' }]); // input array untouched

        const activation = computeToggledBuffs([], 'Shield', makeAuto({ effect: '+2 AC' }), 'caster');
        expect(activation).toMatchObject({ isActive: true, wasActive: false });
        expect(activation.buffs).toHaveLength(1);
        expect(activation.buffs[0]).toMatchObject({ name: 'Shield', effect: '+2 AC', sourceCharacter: 'caster' });
    });
});

describe('toggleBuff', () => {
    const campaign = 'TestCampaign';

    it('toggles on then off: returns the activation/deactivation transitions and mirrors them into the store', () => {
        clearRuntimeState('fighter');
        const auto = makeAuto({ effect: '+2 AC', duration: 'concentration' });

        const on = toggleBuff('fighter', 'Shield', auto, campaign);
        expect(on).toMatchObject({ isActive: true, wasActive: false, targetName: 'fighter' });
        expect(getActiveBuffs('fighter', campaign).map(b => b.name)).toEqual(['Shield']);

        const off = toggleBuff('fighter', 'Shield', auto, campaign);
        expect(off).toMatchObject({ isActive: false, wasActive: true });
        expect(off.buffs).toHaveLength(0);
        expect(getActiveBuffs('fighter', campaign)).toHaveLength(0);
    });

    it('uses targetName instead of playerName when provided, defaults to playerName for undefined and empty string', () => {
        clearRuntimeState('ally-char');
        const auto = makeAuto({ effect: 'bless' });
        const result = toggleBuff('caster', 'Bless', auto, campaign, 'ally-char');

        expect(result.targetName).toBe('ally-char');
        expect(getActiveBuffs('ally-char', campaign)).toHaveLength(1);
        expect(getActiveBuffs('caster', campaign)).toHaveLength(0); // buff lands on the resolved target only

        clearRuntimeState('rogue');
        const result2 = toggleBuff('rogue', 'Cunning Action', makeAuto({ effect: 'stealth' }), campaign);
        expect(result2.targetName).toBe('rogue');

        clearRuntimeState('bard');
        const result3 = toggleBuff('bard', 'Inspiration', makeAuto({ effect: 'inspire' }), campaign, '');
        expect(result3.targetName).toBe('bard');
    });

    it('stores the exact buff-entry contract: full key mapping, and safe defaults for omitted auto fields', () => {
        clearRuntimeState('full-buff-char');

        toggleBuff('full-buff-char', 'Full Buff', {
            effect: '+3 to saves',
            duration: '1 hour',
            enemies_disadvantage_saves: ['str', 'dex'],
            distance: '60 ft.',
            extendedDistance: '120 ft.',
            blocksSpellcasting: true,
            flySpeed: 30,
            hover: true,
            seeInvisibleRange: 60,
            narrowSpace: true,
            casting_time: '1 action',
            resistanceTypes: ['fire', 'cold'],
            acBonus: 3,
            saveBonus: 2,
        }, campaign);

        expect(getActiveBuffs('full-buff-char', campaign)[0]).toEqual({
            name: 'Full Buff',
            effect: '+3 to saves',
            duration: '1 hour',
            enemiesDisadvantageSaves: ['str', 'dex'],
            distance: '60 ft.',
            extendedDistance: '120 ft.',
            sourceCharacter: 'full-buff-char',
            blocksSpellcasting: true,
            flySpeed: 30,
            hover: true,
            seeInvisibleRange: 60,
            narrowSpace: true,
            castingTime: '1 action',
            resistanceTypes: ['fire', 'cold'],
            acBonus: 3,
            saveBonus: 2,
        });

        // Omitted auto fields must fall back to safe defaults — consumers read
        // these unconditionally (arithmetic, iteration), so undefined would poison them.
        toggleBuff('full-buff-char', 'Sparse Buff', { effect: 'bare', duration: 'instant' }, campaign);
        expect(getActiveBuffs('full-buff-char', campaign)[1]).toEqual({
            name: 'Sparse Buff',
            effect: 'bare',
            duration: 'instant',
            enemiesDisadvantageSaves: [],
            distance: '',
            extendedDistance: '',
            sourceCharacter: 'full-buff-char',
            blocksSpellcasting: false,
            flySpeed: null,
            hover: false,
            seeInvisibleRange: null,
            narrowSpace: false,
            castingTime: '',
            resistanceTypes: [],
            acBonus: 0,
            saveBonus: 0,
        });
    });

    describe('edge cases — corrupted stored state', () => {
        // One truthy and one falsy non-array: together they pin the Array.isArray
        // guard against both a `value || []` regression and a plain passthrough.
        it.each([
            ['a non-array string', 'not-an-array'],
            ['null', null],
        ])('treats a corrupted activeBuffs value (%s) as an empty list', (_label, value) => {
            const charKey = 'corrupt-toggle';
            clearRuntimeState(charKey);
            setRuntimeProp(charKey, 'activeBuffs', value, campaign);

            const result = toggleBuff(charKey, 'FixIt', makeAuto({ effect: 'fix' }), campaign);

            expect(result.isActive).toBe(true);
            expect(result.buffs).toHaveLength(1);
            expect(result.buffs[0]).toMatchObject({ name: 'FixIt', effect: 'fix' });
        });
    });
});

describe('isBuffActive', () => {
    const campaign = 'TestCampaign';

    it('finds the correct buff among many active buffs', () => {
        clearRuntimeState('multi-char');
        setRuntimeProp('multi-char', 'activeBuffs', [
            { name: 'Haste', effect: '+speed' },
            { name: 'Bless', effect: '+1' },
            { name: 'Shield', effect: '+2 AC' },
        ], campaign);

        expect(isBuffActive('multi-char', 'Bless', campaign)).toBe(true);
        expect(isBuffActive('multi-char', 'Invisibility', campaign)).toBe(false);
    });
});

describe('hasBuffEffect', () => {
    const campaign = 'TestCampaign';

    it('CLA-394: matches by effect key (not buff name), and is safe on an empty/missing store', () => {
        clearRuntimeState('zealot-target');
        setRuntimeProp('zealot-target', 'activeBuffs', [
            { name: 'Zealous Presence', effect: 'advantage_attacks_and_saves' },
            { name: 'Haste', effect: '+speed' },
        ], campaign);

        expect(hasBuffEffect('zealot-target', 'advantage_attacks_and_saves', campaign)).toBe(true);
        expect(hasBuffEffect('zealot-target', 'no_such_effect', campaign)).toBe(false);

        clearRuntimeState('empty-target');
        expect(hasBuffEffect('empty-target', 'advantage_attacks_and_saves', campaign)).toBe(false);
    });
});

describe('recastToggleOffDisclosure — shared toggleBuff pre-pay disclosure leaf', () => {
    const campaign = 'TestCampaign';

    it('appends the shared disclosure only while that exact buff name is active', () => {
        clearRuntimeState('globe-caster');
        expect(recastToggleOffDisclosure('globe-caster', 'Globe of Invulnerability', campaign)).toBe('');

        setRuntimeProp('globe-caster', 'activeBuffs', [
            { name: 'Antimagic Field', effect: 'antimagic_field' },
        ], campaign);
        // A foreign active buff never trips another buff name (per-name authority)
        expect(recastToggleOffDisclosure('globe-caster', 'Globe of Invulnerability', campaign)).toBe('');
        expect(recastToggleOffDisclosure('globe-caster', 'Antimagic Field', campaign)).toBe(` ${RECAST_TOGGLE_OFF_DISCLOSURE}`);
    });

    it('the shared sentence discloses both the end-it semantics and the spend (no undisclosed deactivation)', () => {
        expect(RECAST_TOGGLE_OFF_DISCLOSURE).toMatch(/currently active/i);
        expect(RECAST_TOGGLE_OFF_DISCLOSURE).toMatch(/re-cast ends it/i);
        expect(RECAST_TOGGLE_OFF_DISCLOSURE).toMatch(/slot is still expended/i);
    });
});