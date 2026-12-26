// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// fiendishLegacyHandler — unit seam map.
//
// S305 FACE 3 (Class C unification): the handler carries NO hand-copied legacy
// roster — the disk (public/data/2024/races.json Fiendish Legacy automation
// options) is the ONE source; confirm validates the chosen name against the
// character's disk row. This file's fixtures mirror the DISK option shape
// (cantrips array — S305 FACE 1) so rule-data edits fail here on purpose. The
// retired runtime keys (_fiendishLegacyCantrip/Level3/Level5) and their getters
// are GONE (full-trace census: zero production readers — grants read the disk
// option via spellCalc2024 + spellPreparationService's race-grant channel).
// The FiendishLegacyModal's own chooser copy (icons/descriptions) is a
// consumer-side residue REPORTED by S305 — unifying it to disk needs icon/
// description faces the disk does not author (feature-scale, owner item).
//
// This file OWNS:
// - resolveFiendishLegacy() CLA-139 unified channel: subrace is authoritative
//   (runtime cache never consulted), runtime _fiendishLegacySelection is the
//   fallback for subrace-less Tieflings, null for non-Tieflings.
// - handle() router: popup with subrace-authoritative full-string composition
//   when already selected, fiendishLegacy modal when unselected.
// - confirmFiendishLegacy(): disk-resolve of the chosen name + the player's
//   spellcasting-ability choice validation (2024 PHB: choose
//   Intelligence/Wisdom/Charisma when selecting the legacy — never a
//   hardcoded Charisma); LOUD zero-write refusal for names absent from disk;
//   ONE merged setRuntimeObject write (selection + ability) per confirm — the
//   exact runtime keys every other suite mocks against live here.
// - stampFiendishLegacyRuntime() CLA-139 wizard seam: the subrace name IS the
//   legacy name (ruling 5.5(1) — no roster needed); ONE merged selection write;
//   missing/non-string subrace refuses LOUDLY with zero writes. Grant-lane
//   validation of an unknown-but-string name lives at the READ lanes (an
//   unmatched name grants nothing, honestly). The ability is the player's
//   choice, never stamped by this seam.
// - B1 wizard ability-choice seam: stampFiendishLegacyAbilityRuntime() (the
//   wizard's ability choice lands in the SAME key confirmFiendishLegacy writes;
//   membership validated against the exported book set, loud zero-write refusal)
//   + LEGACY_SPELLCASTING_ABILITIES (the exported vocabulary the wizard step
//   presents) + raceHasFiendishLegacy() (the step/validation gate predicate).
// - the live getters (selection / ability): API-contract pins (exact key
//   delegation tables). No production caller today — kept as the handler-lane
//   getter contract for the LIVE keys (same convention as elfish/gnomish).
//
// Owned ELSEWHERE (do not re-pin here):
// - FiendishLegacyModal.test.jsx — modal UI (mocks confirmFiendishLegacy).
// - useCharacterWizard.test.js — wizard POST-body seam through the stamp.
// - race-rules/2024.js resolveFiendishLegacyName — separate summary resolver.
// - spellCalc2024-lineage.test.js — the disk-option grant lane (ability stamps).
//
// Deterministic: pure functions over an in-memory runtime-store mock, no
// timers, no DOM, no network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
    handle,
    confirmFiendishLegacy,
    resolveFiendishLegacy,
    stampFiendishLegacyRuntime,
    stampFiendishLegacyAbilityRuntime,
    raceHasFiendishLegacy,
    LEGACY_SPELLCASTING_ABILITIES,
    getFiendishLegacySelection,
    getFiendishLegacyAbility,
} from './fiendishLegacyHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, key, _campaign) => {
        const keyValues = {
            '_fiendishLegacySelection': 'Infernal',
            '_fiendishLegacyAbility': 'Charisma',
        };
        return keyValues[key] || null;
    }),
    setRuntimeObject: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeObject } = await import('../../../../hooks/runtime/useRuntimeState.js');

const campaignName = 'test-campaign';
const playerName = 'Warlock1';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 3,
        race: { name: 'Tiefling', subrace: null },
        ...overrides,
    };
}

// Mirrors the disk Fiendish Legacy option shape (S305 FACE 1 cantrips array;
// races.json:918, 2024 Tiefling). The per-legacy spellcastingAbility field is
// GONE by design (2024 PHB: the player chooses Intelligence/Wisdom/Charisma
// when selecting the legacy) — the races.json options carry no ability field
// either.
const TIEFLING_OPTIONS = [
    {
        name: 'Abyssal',
        cantrips: ['Poison Spray'],
        level3Spell: 'Ray of Sickness',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Hold Person',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
    },
    {
        name: 'Chthonic',
        cantrips: ['Chill Touch'],
        level3Spell: 'False Life',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Ray of Enfeeblement',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
    },
    {
        name: 'Infernal',
        cantrips: ['Fire Bolt'],
        level3Spell: 'Hellish Rebuke',
        level3SpellFreeCast: { uses: 1, recharge: 'long_rest' },
        level5Spell: 'Darkness',
        level5SpellFreeCast: { uses: 1, recharge: 'long_rest' },
    },
];

function makeTieflingStats(overrides = {}) {
    return makePlayerStats({
        automation: {
            specialActions: [{ type: 'fiendish_legacy', name: 'Fiendish Legacy', options: TIEFLING_OPTIONS }],
        },
        ...overrides,
    });
}

describe('resolveFiendishLegacy (CLA-139 unified channel)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('subrace is authoritative and beats a stale runtime selection', () => {
        getRuntimeValue.mockReturnValue('Infernal');
        const stats = makePlayerStats({ race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } });
        expect(resolveFiendishLegacy(stats, campaignName)).toBe('Abyssal');
        expect(getRuntimeValue).not.toHaveBeenCalled();
    });

    it('runtime selection refines when the Tiefling has no subrace', () => {
        getRuntimeValue.mockReturnValue('Infernal');
        expect(resolveFiendishLegacy(makePlayerStats(), campaignName)).toBe('Infernal');
        expect(getRuntimeValue).toHaveBeenCalledWith(playerName, '_fiendishLegacySelection', campaignName);
    });

    it('returns null for non-Tieflings', () => {
        getRuntimeValue.mockReturnValue('Infernal');
        const stats = makePlayerStats({ race: { name: 'Elf', subrace: { name: 'Drow' } } });
        expect(resolveFiendishLegacy(stats, campaignName)).toBeNull();
    });
});

describe('fiendishLegacyHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const action = { name: 'Fiendish Legacy', automation: { type: 'fiendish_legacy' } };

    it.each([
        // runtime-channel selection (no subrace persisted)
        ['Infernal', makePlayerStats(), 'Infernal'],
        // CLA-139: subrace-authoritative, never the stale runtime value
        ['Abyssal', makePlayerStats({ race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } }), 'Infernal'],
    ])('reports %s legacy (already selected) popup, full composition', async (legacy, stats, runtimeValue) => {
        getRuntimeValue.mockReturnValue(runtimeValue);

        const result = await handle(action, stats, campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Fiendish Legacy');
        expect(result.payload.description).toBe(`Fiendish Legacy: ${legacy} (already selected).`);
        expect(result.payload.automation).toEqual({ type: 'fiendish_legacy' });
    });

    it('returns modal when no legacy is selected', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await handle(action, makePlayerStats(), campaignName, null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('fiendishLegacy');
        expect(result.payload.action).toBe(action);
        expect(result.payload.playerStats).toBeInstanceOf(Object);
        expect(result.payload.campaignName).toBe(campaignName);
    });
});

describe('confirmFiendishLegacy', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(['Nonexistent', '', undefined])('refuses LOUDLY with zero writes for a legacy absent from disk (%s)', async (legacy) => {
        getRuntimeValue.mockReturnValue(null);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // A VALID ability rides along so the LEGACY guard is the leg under test.
        const result = await confirmFiendishLegacy(makeTieflingStats(), legacy, 'Charisma', campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Fiendish Legacy');
        expect(result.payload.description).toBe('No legacy selected.');
        expect(result.payload.automation.type).toBe('fiendish_legacy');
        expect(errorSpy).toHaveBeenCalled();
        expect(setRuntimeObject).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    // 2024 PHB no-fallback law: the ability is the player's book choice — an
    // ability outside Intelligence/Wisdom/Charisma is refused loudly with ZERO
    // writes. The old hardcoded-Charisma leg is dead: there is no default.
    it.each(['Strength', 'Constitution', '', undefined])('returns error popup and writes nothing for invalid spellcasting ability %s', async (ability) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makeTieflingStats(), 'Infernal', ability, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Fiendish Legacy');
        expect(result.payload.description).toBe('No spellcasting ability selected.');
        expect(result.payload.automation.type).toBe('fiendish_legacy');
        expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    it.each(TIEFLING_OPTIONS.map(o => o.name))('CLA-139: stores selection + the PLAYER-CHOSEN ability for %s in ONE merged write (the retired grant keys are never stamped)', async (legacy) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makeTieflingStats(), legacy, 'Charisma', campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(`Selected ${legacy} legacy. Spellcasting ability: Charisma.`);
        // the popup's automation face carries the DISK options.
        expect(result.payload.automation.options.map((o) => o.name)).toEqual(['Abyssal', 'Chthonic', 'Infernal']);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith(playerName, {
            '_fiendishLegacySelection': legacy,
            '_fiendishLegacyAbility': 'Charisma',
        }, campaignName);
    });

    // Mutant-discriminating against a hardcoded-Charisma regression: the stamped
    // ability + the popup copy carry the PLAYER's choice verbatim, whichever of
    // the book's three it is.
    it.each(['Intelligence', 'Wisdom', 'Charisma'])('stamps the player-chosen ability %s verbatim — never a hardcoded Charisma', async (ability) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makeTieflingStats(), 'Infernal', ability, campaignName);

        expect(result.payload.description).toBe(`Selected Infernal legacy. Spellcasting ability: ${ability}.`);
        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith(playerName, {
            '_fiendishLegacySelection': 'Infernal',
            '_fiendishLegacyAbility': ability,
        }, campaignName);
    });
});

describe('stampFiendishLegacyRuntime (CLA-139 wizard seam)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('stamps the ONE live key (selection) in one merged write — NO ability key (the player\'s book choice, never fabricated here; a previously chosen ability survives the key-level merge) — the subrace name IS the legacy name (exact match, ruling 5.5(1); no suffix strip, no roster needed)', () => {
        stampFiendishLegacyRuntime('TieflingTest', 'Infernal', campaignName);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith('TieflingTest', {
            '_fiendishLegacySelection': 'Infernal',
        }, campaignName);
    });

    it('stamps a string subrace name even when no disk option matches it — the READ lanes validate against disk (an unmatched name grants nothing, honestly)', () => {
        // S305 FACE 3: the roster-dependent "unknown subrace" refusal is retired
        // with the roster; the stamp reflects what the wizard persisted, and
        // every grant lane (spellCalc2024, spellPreparationService, the
        // resistance map) matches the name against the disk at READ time.
        stampFiendishLegacyRuntime('TieflingTest', 'Moon Elf', campaignName);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith('TieflingTest', { _fiendishLegacySelection: 'Moon Elf' }, campaignName);
    });

    it.each([
        ['empty string', ''],
        ['undefined', undefined],
        ['null', null],
        ['non-string', 42],
    ])('logs an error and writes nothing for a missing/invalid subrace name (%s)', (label, value) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        stampFiendishLegacyRuntime('TieflingTest', value, campaignName);

        expect(setRuntimeObject).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });
});

// ── B1 — 2024 Tiefling Fiendish-Legacy ability choice ──
// 2024 PHB: "Intelligence, Wisdom, or Charisma is your spellcasting ability for
// the spells you cast with this trait (choose the ability when you select the
// legacy)." The wizard's ability-choice step (WizardStepSubrace) collected the
// player's book choice; stampFiendishLegacyAbilityRuntime stamps it into the
// SAME runtime key confirmFiendishLegacy writes — one canonical channel.
describe('stampFiendishLegacyAbilityRuntime (B1 wizard ability-choice seam)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(['Intelligence', 'Wisdom', 'Charisma'])('stamps the book choice %s into the ability key verbatim', (ability) => {
        stampFiendishLegacyAbilityRuntime('TieflingTest', ability, campaignName);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith('TieflingTest', {
            '_fiendishLegacyAbility': ability,
        }, campaignName);
    });

    it.each(['Strength', 'Dexterity', 'CHA', '', undefined])('refuses LOUDLY with zero writes for non-book ability %s (no-fallback law — never fabricate, never default)', (ability) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        stampFiendishLegacyAbilityRuntime('TieflingTest', ability, campaignName);

        expect(setRuntimeObject).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('the exported vocabulary IS the book set — the wizard step presents exactly what this seam validates (one source, no second hand-copied list)', () => {
        expect(LEGACY_SPELLCASTING_ABILITIES).toEqual(['Intelligence', 'Wisdom', 'Charisma']);
    });
});

describe('raceHasFiendishLegacy (B1 step/validation gate)', () => {
    // The gate reads RAW race rows (the wizard's racesData feed — the active
    // ruleset's races.json). The 2024 Tiefling is the only disk row carrying
    // the trait (data census); the 5e Tiefling row carries NO automation —
    // the gate is inherently ruleset-scoped (the 2014 book fixes Charisma).
    it('true for the 2024 Tiefling row shape, false for the 5e row shape and everything else', () => {
        expect(raceHasFiendishLegacy({
            name: 'Tiefling',
            traits: [{ name: 'Fiendish Legacy', automation: { type: 'fiendish_legacy', options: [] } }],
        })).toBe(true);
        expect(raceHasFiendishLegacy({ name: 'Tiefling', traits: [{ name: 'Infernal Legacy', automation: null }] })).toBe(false);
        expect(raceHasFiendishLegacy({ name: 'Goliath', traits: [] })).toBe(false);
        expect(raceHasFiendishLegacy(undefined)).toBe(false);
        expect(raceHasFiendishLegacy({})).toBe(false);
    });

    it('tolerates array-shaped automation faces (the collector tolerance — automationCollector.js:160)', () => {
        expect(raceHasFiendishLegacy({
            traits: [{ automation: [{ type: 'temp_buff' }, { type: 'fiendish_legacy' }] }],
        })).toBe(true);
    });
});

describe('runtime getters', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Each getter is a one-line delegation to getRuntimeValue on its exact
    // key — pinned as a table so a renamed key fails here, once, clearly. The
    // retired grant-key getters (cantrip/level3/level5) are gone with the
    // roster (S305 FACE 3).
    it.each([
        ['getFiendishLegacySelection', '_fiendishLegacySelection', getFiendishLegacySelection, 'Infernal'],
        ['getFiendishLegacyAbility', '_fiendishLegacyAbility', getFiendishLegacyAbility, 'Charisma'],
    ])('%s reads %s verbatim', (_label, key, getter, value) => {
        getRuntimeValue.mockReturnValue(value);
        expect(getter(makePlayerStats(), campaignName)).toBe(value);
        expect(getRuntimeValue).toHaveBeenCalledWith(playerName, key, campaignName);
    });
});