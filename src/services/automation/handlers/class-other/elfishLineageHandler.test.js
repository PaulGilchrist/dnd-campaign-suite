// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:13:52
// elfishLineageHandler — unit seam map.
//
// The handler carries NO hand-copied lineage roster — the disk
// (public/data/2024/races.json Elfish Lineage automation options) is the ONE
// source; the fixtures here mirror the DISK option shape (cantrips array). The
// programmatic disk-edit sentinel is spellCalc2024-lineage.test.js, which reads
// races.json directly. The wizard-cantrip swap seam is WIRED (owner ruling
// 2026-12-27, PARITY): confirmElfisLineage seeds it from disk (High Elf:
// cantrips[0]), changeElfisLineageCantrip swaps it (validate-first), and
// getElfisLineageWizardCantrip reads the currently-known cantrip. The retired
// grant keys (_elfishLineageAbility/Cantrip/Level3/Level5), their getters, and
// getElfisLineageSelection are GONE (full-trace census: zero production
// readers — class E dead code).
//
// This file OWNS:
// - handle() router: modal when unselected; the wizard-cantrip swap modal when
//   an already-selected lineage carries a swap slot (the trait row IS the swap
//   entry); otherwise the popup with the subrace-authoritative lineage
//   (CLA-118: never a stale runtime value) and the full popup payload contract.
// - confirmElfisLineage(): disk-resolve of the chosen name against the
//   character's automation row; the selection write + the High Elf wizard-
//   cantrip seed (disk-sourced); LOUD zero-write refusal for names absent from
//   disk (no-fallback law); loud ability-clause omission when the disk option's
//   spellcastingAbility is unmappable.
// - getWizardCantripOptions(): the eligible replacement list — the disk Wizard
//   CANTRIPS (level 0 + Wizard on the row) via the cached dataLoader; honest []
//   on an empty disk face (never a fabricated menu).
// - getElfisLineageWizardCantrip() (read leg): the cantrip currently known in
//   the swap slot — seed-else-disk-baseline, null for a non-swap lineage /
//   corrupt face (validate-at-read against the disk options); a PRESENT-but-
//   corrupt seed logs LOUDLY and keeps the baseline (no-fallback loudness
//   parity with the grant leg's resolveWizardCantripSwapFace).
// - changeElfisLineageCantrip() (write leg — validate-first, no-fallback law):
//   refuses LOUDLY with zero writes unless the resolved lineage carries a swap
//   slot, the replacement is a non-empty string, it is a Wizard cantrip on disk,
//   and it differs from the known cantrip (book: "a different cantrip").
// - resolveElfishLineage() CLA-118 precedence: race.lineage > race.subrace.name
//   > legacy _elfishLineageSelection runtime key > null.
// - elfishLineageSpeedBonus() guards: trait gating (specialActions AND
//   passives lanes), Wood Elf only, absolute-speed guard, missing-speedBonus
//   console.error.
// - stampElfishLineageRuntime() CLA-118 wizard seam: ONE merged selection write
//   (ruling 5.5(1) — the subrace name IS the lineage name, no roster needed,
//   no disk validation at stamp time — the READ lanes validate against disk and
//   an unmatched name grants nothing, honestly); missing/non-string subrace
//   refuses LOUDLY with zero writes.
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
    getElfisLineageWizardCantrip,
    getWizardCantripOptions,
    resolveElfishLineage,
    elfishLineageSpeedBonus,
    stampElfishLineageRuntime,
} from './elfishLineageHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadSpellData: vi.fn(),
}));

const { getRuntimeValue, setRuntimeObject, setRuntimeValue } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);
const { loadSpellData } = await import('../../../ui/dataLoader.js');

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        ...overrides,
    };
}

// Mirrors the disk Elfish Lineage option shape (S305 FACE 1 cantrips array).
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

// Mirrors the 2024 Wizard-cantrip disk face the swap validates against: level 0
// + "Wizard" on the row. Fireball (level 3) and Druidcraft (non-Wizard) pin the
// two filter guards; the sort pins the display order.
const WIZARD_SPELLS = [
    { name: 'Druidcraft', level: 0, classes: ['Druid'] },
    { name: 'Fire Bolt', level: 0, classes: ['Wizard'] },
    { name: 'Minor Illusion', level: 0, classes: ['Bard', 'Sorcerer', 'Warlock', 'Wizard'] },
    { name: 'Prestidigitation', level: 0, classes: ['Wizard'] },
    { name: 'Fireball', level: 3, classes: ['Wizard'] },
];

describe('elfishLineageHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        loadSpellData.mockResolvedValue(WIZARD_SPELLS);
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

        // CLA-118: the popup reports the subrace-authoritative lineage, never a
        // stale runtime value — even when the character carries the disk row (a
        // non-swap Drow entry must NOT route to the swap modal), and the popup
        // carries the full payload contract.
        it('returns popup with the subrace-authoritative lineage, not the stale runtime value', async () => {
            getRuntimeValue.mockImplementation((_name, key) =>
                key === '_elfishLineageSelection' ? 'Wood Elf' : null
            );
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });

            const result = await handle(
                { name: 'Elfish Lineage', automation: { type: 'elfish_lineage', options: ELF_OPTIONS } },
                stats,
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Elfish Lineage');
            expect(result.payload.description).toBe('Elfish Lineage: Drow (already selected).');
            expect(result.payload.automation.type).toBe('elfish_lineage');
        });

        // High Elf (wizardCantripSwap): an already-selected swap lineage opens
        // the picker instead of the info popup — the trait row IS the swap entry.
        it('routes an already-selected High Elf to the wizard-cantrip swap modal', async () => {
            getRuntimeValue.mockImplementation((name, key) =>
                key === '_elfishLineageSelection' ? 'High Elf' : null
            );
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'High Elf' } } });

            const result = await handle(
                { name: 'Elfish Lineage', automation: { type: 'elfish_lineage', options: ELF_OPTIONS } },
                stats,
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('wizardCantripSwap');
            expect(result.payload.playerStats).toBe(stats);
            expect(result.payload.campaignName).toBe('test-campaign');
        });
    });

    describe('confirmElfisLineage', () => {
        it('stores the selection and composes the popup from the disk option', async () => {
            const result = await confirmElfisLineage(makeElfStats(), 'Drow', 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Elfish Lineage');
            // the disk short name maps to the canonical long name — never a
            // second hand-copied vocabulary.
            expect(result.payload.description).toBe('Selected Drow lineage. Spellcasting ability: Charisma.');
            // the popup's automation face carries the DISK options.
            expect(result.payload.automation.type).toBe('elfish_lineage');
            expect(result.payload.automation.options.map((o) => o.name)).toEqual(['Drow', 'High Elf', 'Wood Elf']);

            // S305 FACE 3: the selection is the ONE write — the retired grant
            // keys are never stamped.
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageSelection', 'Drow', 'test-campaign'
            );
        });

        it('seeds the High Elf wizard-cantrip swap from the disk cantrips face (never a hardcoded name)', async () => {
            const result = await confirmElfisLineage(makeElfStats(), 'High Elf', 'test-campaign');

            // S305 FACE 3: the swap lineage makes exactly TWO writes — the
            // selection + the disk-sourced seed; no retired grant key reappears.
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageSelection', 'High Elf', 'test-campaign'
            );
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

        // No-fallback loudness for the popup copy: an unmappable disk
        // spellcastingAbility logs LOUDLY and the description honestly OMITS
        // the ability clause — never a fabricated ability name.
        it('logs LOUDLY and omits the ability clause when the disk option carries an unmappable spellcastingAbility', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const stats = makeElfStats({
                automation: {
                    specialActions: [{
                        type: 'elfish_lineage', name: 'Elfish Lineage',
                        options: [{ name: 'Odd Elf', spellcastingAbility: 'FOO', cantrips: ['Druidcraft'] }],
                    }],
                },
            });

            const result = await confirmElfisLineage(stats, 'Odd Elf', 'test-campaign');

            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_elfishLineageSelection', 'Odd Elf', 'test-campaign');
            expect(result.payload.description).toBe('Selected Odd Elf lineage.');
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('refuses LOUDLY with zero writes for a name absent from disk', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmElfisLineage(makeElfStats(), 'Nonexistent', 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No lineage selected.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('getWizardCantripOptions', () => {
        it('returns the sorted Wizard cantrips only (level 0 + Wizard on the row)', async () => {
            const names = await getWizardCantripOptions(makeElfStats());
            // Druidcraft (non-Wizard) and Fireball (level 3) are filtered out.
            expect(names).toEqual(['Fire Bolt', 'Minor Illusion', 'Prestidigitation']);
        });

        it('returns an honest empty list when the spell disk yields nothing', async () => {
            loadSpellData.mockResolvedValue([]);
            expect(await getWizardCantripOptions(makeElfStats())).toEqual([]);
        });
    });

    describe('getElfisLineageWizardCantrip (read leg)', () => {
        it('returns the stamped seed when one is recorded', () => {
            getRuntimeValue.mockReturnValue('Fire Bolt');
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'High Elf' } } });
            expect(getElfisLineageWizardCantrip(stats, 'test-campaign')).toBe('Fire Bolt');
        });

        it('falls back to the disk baseline cantrip when the seed is unstamped', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'High Elf' } } });
            expect(getElfisLineageWizardCantrip(stats, 'test-campaign')).toBe('Prestidigitation');
        });

        // No-fallback loudness parity with the grant leg (spellCalc2024
        // resolveWizardCantripSwapFace): a PRESENT-but-corrupt seed must log
        // LOUDLY — never be indistinguishable from an unstamped one — and keep
        // the disk baseline (the sibling's fall-through, never a refusal). The
        // two corrupt shapes guard the two arms of the validity check: a
        // non-string fails the typeof arm, an empty string fails the trim arm.
        it.each([
            ['a non-string', 42],
            ['an empty string', ''],
        ])('logs LOUDLY and keeps the disk baseline when the seed is present-but-corrupt (%s)', (_label, corruptSeed) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(corruptSeed);
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'High Elf' } } });

            expect(getElfisLineageWizardCantrip(stats, 'test-campaign')).toBe('Prestidigitation');
            expect(errorSpy.mock.calls.some(c => String(c[0]).includes('corrupt wizard-cantrip swap seed'))).toBe(true);
            errorSpy.mockRestore();
        });

        it('returns null for a non-swap lineage (Drow carries no wizardCantripSwap)', () => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makeElfStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });
            expect(getElfisLineageWizardCantrip(stats, 'test-campaign')).toBeNull();
        });

        it('returns null when the character carries no Elfish Lineage entry', () => {
            getRuntimeValue.mockReturnValue(null);
            expect(getElfisLineageWizardCantrip(makePlayerStats(), 'test-campaign')).toBeNull();
        });

        it('logs LOUDLY and returns null when the swap option has no usable baseline cantrips face', () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(null);
            const stats = makeElfStats({
                race: { name: 'Elf', subrace: { name: 'High Elf' } },
                automation: {
                    specialActions: [{
                        type: 'elfish_lineage', name: 'Elfish Lineage',
                        options: [{ name: 'High Elf', spellcastingAbility: 'INT', wizardCantripSwap: true, cantrips: 'Prestidigitation' }],
                    }],
                },
            });
            expect(getElfisLineageWizardCantrip(stats, 'test-campaign')).toBeNull();
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('changeElfisLineageCantrip (write leg — validate-first)', () => {
        const highElf = () => makeElfStats({ race: { name: 'Elf', subrace: { name: 'High Elf' } } });

        it('stores the new wizard cantrip and returns confirmation (baseline → Fire Bolt)', async () => {
            getRuntimeValue.mockReturnValue(null); // unstamped seed → baseline Prestidigitation

            const result = await changeElfisLineageCantrip(highElf(), 'Fire Bolt', 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Wizard cantrip changed to Fire Bolt.');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestHero', '_elfishLineageWizardCantrip', 'Fire Bolt', 'test-campaign'
            );
        });

        it('refuses LOUDLY with zero writes for a character with no swap slot', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(null);
            const drow = makeElfStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });

            const result = await changeElfisLineageCantrip(drow, 'Fire Bolt', 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Wizard cantrip swap unavailable for this lineage.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        // The two invalid shapes guard the two arms of the replacement check: a
        // non-string fails the typeof arm, an empty string fails the trim arm.
        it.each([
            ['an empty string', ''],
            ['a non-string', 42],
        ])('refuses LOUDLY with zero writes for %s', async (_label, cantrip) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(null);

            const result = await changeElfisLineageCantrip(highElf(), cantrip, 'test-campaign');

            expect(result.payload.description).toBe('No replacement cantrip chosen.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('refuses LOUDLY with zero writes for a spell that is not a Wizard cantrip', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue(null);

            // Druidcraft is on the disk face but is a Druid cantrip, not Wizard.
            const result = await changeElfisLineageCantrip(highElf(), 'Druidcraft', 'test-campaign');

            expect(result.payload.description).toBe('"Druidcraft" is not a Wizard cantrip.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('refuses LOUDLY with zero writes when the replacement equals the known cantrip', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockReturnValue('Fire Bolt'); // already known Fire Bolt

            const result = await changeElfisLineageCantrip(highElf(), 'Fire Bolt', 'test-campaign');

            expect(result.payload.description).toBe('You already know Fire Bolt.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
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

        // The trait-row scan merges BOTH lanes; each case carries the row in
        // ONE lane only (the other key absent — the `|| []` arm), so a drop of
        // either spread fails its case.
        it.each(['specialActions', 'passives'])('returns 5 for a 2024 Wood Elf — the trait row is found in the %s lane', (lane) => {
            getRuntimeValue.mockReturnValue(null);
            const stats = makePlayerStats({
                race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } },
                automation: { [lane]: [{ type: 'elfish_lineage', options: [woodElfOption] }] },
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
        // Ruling 5.5(1): the subrace name IS the lineage option name — the stamp
        // is ONE merged write of the selection key with NO roster and NO disk
        // validation (the READ lanes — spellCalc2024 option lookup, speed-bonus
        // lane, Darkvision lane, getTraits — match the name against the disk
        // options; an unmatched name grants nothing, honestly). 'Moon Elf' pins
        // that absence: no disk option matches it, yet the stamp lands verbatim.
        it('stamps an off-disk name verbatim in ONE merged selection write (no roster, no disk validation)', () => {
            stampElfishLineageRuntime('ElfTest', 'Moon Elf', 'test-campaign');
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'ElfTest', { _elfishLineageSelection: 'Moon Elf' }, 'test-campaign'
            );
        });

        // The two invalid shapes guard the two arms of the name check: an empty
        // string fails the falsy arm, a non-string fails the typeof arm.
        it.each([
            ['empty string', ''],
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