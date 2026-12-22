// @maintained-by-ai 2026-10-15
// fiendishLegacyHandler — unit seam map.
//
// This file OWNS:
// - resolveFiendishLegacy() CLA-139 unified channel: subrace is authoritative
//   (runtime cache never consulted), runtime _fiendishLegacySelection is the
//   fallback for subrace-less Tieflings, null for non-Tieflings.
// - handle() router: popup with subrace-authoritative full-string composition
//   when already selected, fiendishLegacy modal when unselected.
// - confirmFiendishLegacy(): invalid-input guards (no write) for BOTH the
//   legacy and the player's spellcasting-ability choice (2024 PHB: choose
//   Intelligence/Wisdom/Charisma when selecting the legacy — never a
//   hardcoded Charisma) + one merged setRuntimeObject write per legacy —
//   the exact runtime keys every other suite mocks against live here.
// - stampFiendishLegacyRuntime() CLA-139 wizard seam: exact subrace-name match
//   (ruling 5.5(1) — the subrace name IS the legacy name, no suffix strip), one
//   merged write (legacy identity + grants ONLY — the ability is the player's
//   choice, never stamped by this seam), unknown-subrace console.error guard.
// - B1 wizard ability-choice seam: stampFiendishLegacyAbilityRuntime() (the
//   wizard's ability choice lands in the SAME key confirmFiendishLegacy writes;
//   membership validated against the exported book set, loud zero-write refusal)
//   + LEGACY_SPELLCASTING_ABILITIES (the exported vocabulary the wizard step
//   presents) + raceHasFiendishLegacy() (the step/validation gate predicate).
// - the five getters: API-contract pins (exact key delegation tables). No
//   production caller today — kept as the handler-lane getter contract
//   (same convention as elfish/gnomish/stonecunning).
//
// Owned ELSEWHERE (do not re-pin here):
// - FiendishLegacyModal.test.jsx — modal UI (mocks confirmFiendishLegacy).
// - useCharacterWizard.test.js — wizard POST-body seam through the stamp.
// - race-rules/2024.js resolveFiendishLegacyName — separate summary resolver.
//
// Deterministic: pure functions over an in-memory runtime-store mock, no
// timers, no DOM, no network. LEGACY_DATA below intentionally mirrors the
// handler's FIENDISH_LEGACIES so rule-data edits fail here on purpose.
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
    getFiendishLegacyCantrip,
    getFiendishLegacyLevel3Spell,
    getFiendishLegacyLevel5Spell,
} from './fiendishLegacyHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, key, _campaign) => {
        const keyValues = {
            '_fiendishLegacySelection': 'Infernal',
            '_fiendishLegacyAbility': 'Charisma',
            '_fiendishLegacyCantrip': 'Fire Bolt',
            '_fiendishLegacyLevel3': 'Hellish Rebuke',
            '_fiendishLegacyLevel5': 'Darkness',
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

// Mirrors handler FIENDISH_LEGACIES (races.json:880, 2024 Tiefling). The
// per-legacy spellcastingAbility field is GONE by design (2024 PHB: the
// player chooses Intelligence/Wisdom/Charisma when selecting the legacy) —
// the races.json:880 options carry no ability field either.
const LEGACY_DATA = {
    Infernal: {
        cantrip: 'Fire Bolt',
        level3: 'Hellish Rebuke',
        level5: 'Darkness',
    },
    Abyssal: {
        cantrip: 'Poison Spray',
        level3: 'Ray of Sickness',
        level5: 'Hold Person',
    },
    Chthonic: {
        cantrip: 'Chill Touch',
        level3: 'False Life',
        level5: 'Ray of Enfeeblement',
    },
};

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

    it.each(['Nonexistent', '', undefined])('returns error popup and writes nothing for invalid legacy %s', async (legacy) => {
        getRuntimeValue.mockReturnValue(null);
        // A VALID ability rides along so the LEGACY guard is the leg under test.
        const result = await confirmFiendishLegacy(makePlayerStats(), legacy, 'Charisma', campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Fiendish Legacy');
        expect(result.payload.description).toBe('No legacy selected.');
        expect(result.payload.automation.type).toBe('fiendish_legacy');
        expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    // 2024 PHB no-fallback law: the ability is the player's book choice — an
    // ability outside Intelligence/Wisdom/Charisma is refused loudly with ZERO
    // writes. The old hardcoded-Charisma leg is dead: there is no default.
    it.each(['Strength', 'Constitution', '', undefined])('returns error popup and writes nothing for invalid spellcasting ability %s', async (ability) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makePlayerStats(), 'Infernal', ability, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Fiendish Legacy');
        expect(result.payload.description).toBe('No spellcasting ability selected.');
        expect(result.payload.automation.type).toBe('fiendish_legacy');
        expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    it.each(Object.entries(LEGACY_DATA))('CLA-139: stores all runtime values for %s in ONE merged write, stamping the PLAYER-CHOSEN ability', async (legacy, data) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makePlayerStats(), legacy, 'Charisma', campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(`Selected ${legacy} legacy. Spellcasting ability: Charisma.`);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith(playerName, {
            '_fiendishLegacySelection': legacy,
            '_fiendishLegacyAbility': 'Charisma',
            '_fiendishLegacyCantrip': data.cantrip,
            '_fiendishLegacyLevel3': data.level3,
            '_fiendishLegacyLevel5': data.level5,
        }, campaignName);
    });

    // Mutant-discriminating against a hardcoded-Charisma regression: the stamped
    // ability + the popup copy carry the PLAYER's choice verbatim, whichever of
    // the book's three it is.
    it.each(['Intelligence', 'Wisdom', 'Charisma'])('stamps the player-chosen ability %s verbatim — never a hardcoded Charisma', async (ability) => {
        getRuntimeValue.mockReturnValue(null);
        const result = await confirmFiendishLegacy(makePlayerStats(), 'Infernal', ability, campaignName);

        expect(result.payload.description).toBe(`Selected Infernal legacy. Spellcasting ability: ${ability}.`);
        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith(playerName, {
            '_fiendishLegacySelection': 'Infernal',
            '_fiendishLegacyAbility': ability,
            '_fiendishLegacyCantrip': 'Fire Bolt',
            '_fiendishLegacyLevel3': 'Hellish Rebuke',
            '_fiendishLegacyLevel5': 'Darkness',
        }, campaignName);
    });
});

describe('stampFiendishLegacyRuntime (CLA-139 wizard seam)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('stamps legacy identity + grants in one merged write — NO ability key (the player\'s book choice, never fabricated here; a previously chosen ability survives the key-level merge) — the subrace name IS the legacy name (exact match, ruling 5.5(1); no suffix strip)', () => {
        stampFiendishLegacyRuntime('TieflingTest', 'Infernal', campaignName);

        expect(setRuntimeObject).toHaveBeenCalledTimes(1);
        expect(setRuntimeObject).toHaveBeenCalledWith('TieflingTest', {
            '_fiendishLegacySelection': 'Infernal',
            '_fiendishLegacyCantrip': 'Fire Bolt',
            '_fiendishLegacyLevel3': 'Hellish Rebuke',
            '_fiendishLegacyLevel5': 'Darkness',
        }, campaignName);
    });

    it('logs and skips unknown subraces', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        stampFiendishLegacyRuntime('TieflingTest', 'Moon Elf', campaignName);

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
    // key — pinned as a table so a renamed key fails here, once, clearly.
    it.each([
        ['getFiendishLegacySelection', '_fiendishLegacySelection', getFiendishLegacySelection, 'Infernal'],
        ['getFiendishLegacyAbility', '_fiendishLegacyAbility', getFiendishLegacyAbility, 'Charisma'],
        ['getFiendishLegacyCantrip', '_fiendishLegacyCantrip', getFiendishLegacyCantrip, 'Fire Bolt'],
        ['getFiendishLegacyLevel3Spell', '_fiendishLegacyLevel3', getFiendishLegacyLevel3Spell, 'Hellish Rebuke'],
        ['getFiendishLegacyLevel5Spell', '_fiendishLegacyLevel5', getFiendishLegacyLevel5Spell, 'Darkness'],
    ])('%s reads %s verbatim', (_label, key, getter, value) => {
        getRuntimeValue.mockReturnValue(value);
        expect(getter(makePlayerStats(), campaignName)).toBe(value);
        expect(getRuntimeValue).toHaveBeenCalledWith(playerName, key, campaignName);
    });
});
