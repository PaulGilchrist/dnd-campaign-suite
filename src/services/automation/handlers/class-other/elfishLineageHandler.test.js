// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// elfishLineageHandler — unit seam map.
//
// S305 FACE 3 (Class C unification): the handler carries NO hand-copied lineage
// roster — the disk (public/data/2024/races.json Elfish Lineage automation
// options) is the ONE source. This file's fixtures mirror the DISK option shape
// (cantrips array — S305 FACE 1) so rule-data edits fail here on purpose. The
// retired runtime keys (_elfishLineageAbility/Cantrip/Level3/Level5) and their
// getters are GONE (full-trace census: zero production readers — grants read
// the disk option via spellCalc2024). The wizard-cantrip swap seam keeps its
// disk-sourced seed on the confirm lane (High Elf: cantrips[0]).
//
// This file OWNS:
// - handle() router: modal when unselected, popup with subrace-authoritative
//   lineage when already selected (CLA-118: never a stale runtime value).
// - confirmElfisLineage(): disk-resolve of the chosen name against the
//   character's automation row; the selection write + the High Elf wizard-
//   cantrip seed (disk-sourced); LOUD zero-write refusal for names absent from
//   disk (no-fallback law).
// - changeElfisLineageCantrip(): the swap seam's write leg.
// - the live getters (selection / wizardCantrip) as getter→key delegation pins.
// - resolveElfishLineage() CLA-118 precedence: race.lineage > race.subrace.name
//   > legacy _elfishLineageSelection runtime key > null.
// - elfishLineageSpeedBonus() guards: trait gating (specialActions AND
//   passives lanes), Wood Elf only, absolute-speed guard, missing-speedBonus
//   console.error.
// - stampElfishLineageRuntime() CLA-118 wizard seam: ONE merged selection write
//   (ruling 5.5(1) — the subrace name IS the lineage name, no roster needed);
//   missing/non-string subrace refuses LOUDLY with zero writes. Grant-lane
//   validation of an unknown-but-string name lives at the READ lanes (an
//   unmatched name grants nothing, honestly).
//
// Owned ELSEWHERE (do not re-pin here):
// - charSummaryCalc.cla118-lineage-speed.test.js — sheet SPEED LINE arithmetic.
// - speedUtils.cla118-elfish-lineage.test.js — applyElfisLineageSpeed base
//   seeding (its channel-preference cases re-run this file's resolves).
// - spellCalc2024-lineage.test.js — the disk-option grant lane.
//
// Deterministic: pure functions over an in-memory runtime-store mock, no
// timers, no DOM, no network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
    handle,
    confirmElfisLineage,
    changeElfisLineageCantrip,
    resolveElfishLineage,
    elfishLineageSpeedBonus,
    stampElfishLineageRuntime,
    getElfisLineageSelection,
    getElfisLineageWizardCantrip,
} from './elfishLineageHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeObject, setRuntimeValue } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        ...overrides,
    };
}

// Mirrors the disk Elfish Lineage option shape (S305 FACE 1 cantrips array) —
// rule-data edits fail here on purpose.
const ELF_OPTIONS = [
    {
        name: 'Drow',
        spellcastingAbility: 'CHA',
        cantrips: ['Dancing Lights'],
        level3Spell: 'Faerie Fire',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Darkness',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        darkvisionRange: '120',
    },
    {
        name: 'High Elf',
        spellcastingAbility: 'INT',
        cantrips: ['Prestidigitation'],
        level3Spell: 'Detect Magic',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Misty Step',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        wizardCantripSwap: true,
    },
    {
        name: 'Wood Elf',
        spellcastingAbility: 'WIS',
        cantrips: ['Druidcraft'],
        level3Spell: 'Longstrider',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Pass Without Trace',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        speedBonus: 5,
    },
];

function makeElfStats(overrides = {}) {
    return makePlayerStats({
        race: { name: 'Elf' },
        automation: {
            specialActions: [{ type: 'elfish_lineage', name: 'Elfish Lineage', options: ELF_OPTIONS }],
        },
        ...overrides,
    });
}

describe('elfishLineageHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('returns modal when no lineage is selected', async () => {
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(
                { name: 'Elfish Lineage', description: 'Choose an elfish lineage.', automation: { type: 'elfish_lineage' } },
                makePlayerStats(),
                'test-campaign',
                'test-map'
            );

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('elfishLineage');
            expect(result.payload.action.name).toBe('Elfish Lineage');
            expect(result.payload.playerStats).toEqual(makePlayerStats());
            expect(result.payload.campaignName).toBe('test-campaign');
        });

        it('returns popup with info when lineage is already selected', async () => {
            getRuntimeValue.mockReturnValue('Drow');

            const result = await handle(
                { name: 'Elfish Lineage', automation: { type: 'elfish_lineage' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Elfish Lineage: Drow (already selected).');
            expect(result.payload.automation.type).toBe('elfish_lineage');
        });

        // CLA-118: popup reports the subrace-authoritative lineage, never a
        // stale runtime value.
        it('reports the subrace-authoritative lineage, not the stale runtime value', async () => {
            getRuntimeValue.mockReturnValue('Wood Elf');
            const stats = makePlayerStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });
            const result = await handle({ name: 'Elfish Lineage', automation: { type: 'elfish_lineage' } }, stats, 'test-campaign', null);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Elfish Lineage: Drow (already selected).');
        });
    });

    describe('confirmElfisLineage', () => {
        it.each(ELF_OPTIONS.map(o => o.name))('stores the selection for %s and composes the popup from the disk option', async (lineage) => {
            const result = await confirmElfisLineage(makeElfStats(), lineage, 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Elfish Lineage');
            // the disk short name maps to the canonical long name — never a
            // second hand-copied vocabulary.
            const expectedAbility = { Drow: 'Charisma', 'High Elf': 'Intelligence', 'Wood Elf': 'Wisdom' }[lineage];
            expect(result.payload.description).toBe(`Selected ${lineage} lineage. Spellcasting ability: ${expectedAbility}.`);
            // the popup's automation face carries the DISK options.
            expect(result.payload.automation.type).toBe('elfish_lineage');
            expect(result.payload.automation.options.map((o) => o.name)).toEqual(['Drow', 'High Elf', 'Wood Elf']);

            // S305 FACE 3: the selection is the write (plus the High Elf swap
            // seed) — the retired grant keys are never stamped.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageSelection', lineage, 'test-campaign'
            );
        });

        it('seeds the High Elf wizard-cantrip swap from the disk cantrips face (never a hardcoded name)', async () => {
            const result = await confirmElfisLineage(makeElfStats(), 'High Elf', 'test-campaign');

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageWizardCantrip', 'Prestidigitation', 'test-campaign'
            );
            expect(result.payload.description).toContain('Selected High Elf lineage');
        });

        it('refuses the swap seed LOUDLY (zero seed writes) when wizardCantripSwap rides a corrupt cantrips face', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const stats = makeElfStats({
                automation: {
                    specialActions: [{
                        type: 'elfish_lineage', name: 'Elfish Lineage',
                        options: [{ name: 'High Elf', spellcastingAbility: 'INT', wizardCantripSwap: true, cantrips: 'Prestidigitation' }],
                    }],
                },
            });

            await confirmElfisLineage(stats, 'High Elf', 'test-campaign');

            // the selection still lands (the name IS on the disk row here); the
            // corrupt cantrips face refuses ONLY its seed — loudly.
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_elfishLineageSelection', 'High Elf', 'test-campaign');
            expect(setRuntimeValue.mock.calls.some(c => c[1] === '_elfishLineageWizardCantrip')).toBe(false);
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it.each(['Nonexistent', '', undefined])('refuses LOUDLY with zero writes for a name absent from disk (%s)', async (lineage) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmElfisLineage(makeElfStats(), lineage, 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No lineage selected.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('changeElfisLineageCantrip', () => {
        it('stores the new wizard cantrip and returns confirmation', async () => {
            const result = await changeElfisLineageCantrip(makePlayerStats(), 'Fire Bolt', 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Wizard cantrip changed to Fire Bolt.');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageWizardCantrip', 'Fire Bolt', 'test-campaign'
            );
        });
    });

    describe('runtime getters', () => {
        // Each getter is a one-line delegation to getRuntimeValue on its exact
        // key — pinned as a table so a renamed key fails here, once, clearly.
        // The retired grant-key getters (ability/cantrip/level3/level5) are gone
        // with the roster (S305 FACE 3).
        it.each([
            ['getElfisLineageSelection', getElfisLineageSelection, '_elfishLineageSelection'],
            ['getElfisLineageWizardCantrip', getElfisLineageWizardCantrip, '_elfishLineageWizardCantrip'],
        ])('%s reads %s verbatim', (_label, getter, key) => {
            getRuntimeValue.mockReturnValue('SENTINEL');
            expect(getter(makePlayerStats(), 'test-campaign')).toBe('SENTINEL');
            expect(getRuntimeValue).toHaveBeenCalledWith('TestHero', key, 'test-campaign');
        });
    });

    describe('resolveElfishLineage (CLA-118 precedence)', () => {
        it('prefers race.lineage over subrace and runtime', () => {
            getRuntimeValue.mockReturnValue('Wood Elf');
            const stats = makePlayerStats({ race: { name: 'Elf', lineage: 'High Elf', subrace: { name: 'Drow' } } });
            expect(resolveElfishLineage(stats, 'test-campaign')).toBe('High Elf');
        });

        it('prefers race.subrace over a stale runtime selection', () => {
            getRuntimeValue.mockReturnValue('Wood Elf');
            const stats = makePlayerStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });
            expect(resolveElfishLineage(stats, 'test-campaign')).toBe('Drow');
        });

        it('falls back to the runtime selection when no subrace is persisted', () => {
            getRuntimeValue.mockReturnValue('Wood Elf');
            expect(resolveElfishLineage(makePlayerStats({ race: { name: 'Elf' } }), 'test-campaign')).toBe('Wood Elf');
        });

        it('returns null when no channel carries a lineage', () => {
            getRuntimeValue.mockReturnValue(null);
            expect(resolveElfishLineage(makePlayerStats(), 'test-campaign')).toBeNull();
        });
    });

    describe('elfishLineageSpeedBonus (CLA-118)', () => {
        const woodElfOption = { name: 'Wood Elf', spellcastingAbility: 'Wisdom', cantrips: ['Druidcraft'], level3Spell: 'Longstrider', level5Spell: 'Pass Without Trace', speedBonus: 5 };

        it('returns 5 for a 2024 Wood Elf resolved via subrace with no runtime key', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } },
                automation: { specialActions: [{ type: 'elfish_lineage', options: [woodElfOption] }] },
            });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(5);
        });

        it('finds the trait row in the passives lane too', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } },
                automation: { specialActions: [], passives: [{ type: 'elfish_lineage', options: [woodElfOption] }] },
            });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(5);
        });

        it('returns 0 when the resolved lineage is not Wood Elf', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Drow' } },
                automation: { specialActions: [{ type: 'elfish_lineage', options: [woodElfOption] }] },
            });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(0);
        });

        it('returns 0 when the character lacks the elfish_lineage trait', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({ race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } }, automation: {} });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(0);
        });

        it('returns 0 when the 5e subrace JSON already carries the absolute speed', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf', speed: 35 } },
                automation: { specialActions: [{ type: 'elfish_lineage', options: [woodElfOption] }] },
            });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(0);
        });

        it('logs an error and returns 0 when the Wood Elf option lacks speedBonus', () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } },
                automation: { specialActions: [{ type: 'elfish_lineage', options: [{ name: 'Wood Elf', cantrips: ['Druidcraft'] }] }] },
            });
            expect(elfishLineageSpeedBonus(stats, 'test-campaign')).toBe(0);
            expect(spy).toHaveBeenCalled();
            spy.mockRestore();
        });
    });

    describe('stampElfishLineageRuntime (CLA-118 wizard seam)', () => {
        it('writes the ONE live key (selection) in one merged write — the subrace name IS the lineage (ruling 5.5(1); no roster needed)', () => {
            stampElfishLineageRuntime('ElfTest', 'Drow', 'test-campaign');
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const [name, patch, campaign] = setRuntimeObject.mock.calls[0];
            expect(name).toBe('ElfTest');
            expect(campaign).toBe('test-campaign');
            expect(patch).toEqual({
                _elfishLineageSelection: 'Drow',
            });
        });

        it('stamps a string subrace name even when no disk option matches it — the READ lanes validate against disk (an unmatched name grants nothing, honestly)', () => {
            // S305 FACE 3: the roster-dependent "unknown subrace" refusal is
            // retired with the roster; the stamp reflects what the wizard
            // persisted, and every grant lane (spellCalc2024 option lookup,
            // speed-bonus lane, Darkvision lane, getTraits) matches the name
            // against the disk options at READ time — no match = no grant.
            stampElfishLineageRuntime('ElfTest', 'Moon Elf', 'test-campaign');
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            expect(setRuntimeObject).toHaveBeenCalledWith('ElfTest', { _elfishLineageSelection: 'Moon Elf' }, 'test-campaign');
        });

        it.each([
            ['empty string', ''],
            ['undefined', undefined],
            ['null', null],
            ['non-string', 42],
        ])(
            'logs an error and writes nothing for a missing/invalid subrace name (%s)', (label, value) => {
                const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
                stampElfishLineageRuntime('ElfTest', value, 'test-campaign');
                expect(setRuntimeObject).not.toHaveBeenCalled();
                expect(spy).toHaveBeenCalled();
                spy.mockRestore();
            }
        );
    });
});