// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 19:37:28
// gnomishLineageHandler — unit seam map.
//
// S305 FACE 3 (Class C unification): the handler carries NO hand-copied lineage
// roster — the disk (public/data/2024/races.json Gnomish Lineage automation
// options) is the ONE source. This file's fixtures mirror the DISK option shape
// (cantrips array + level1Spell — S293-corrected) so rule-data edits fail here
// on purpose. The retired runtime keys (_gnomishLineageAbility/Cantrip/Level3/
// Level5) and their getters are GONE (full-trace census: zero production
// readers — grants read the disk option via spellCalc2024). The Deep Gnome
// option is absent from disk AND from the handler (struck 2026-12-14, owner
// ruling B); its Darkvision honor lane lives in race-rules/2024.js and reads
// the runtime/race channels, never a roster.
//
// This file OWNS:
// - handle() router: modal with {action, playerStats, campaignName} payload when
//   unselected; popup with the full-string "(already selected)" composition when
//   a lineage is stored.
// - confirmGnomishLineage(): disk-resolve of the chosen name against the
//   character's automation row; the ONE live runtime-key write pin
//   (_gnomishLineageSelection); the popup's disk-sourced ability composition
//   (short name → canonical long-name mapper); LOUD zero-write refusals for
//   names absent from disk (no-fallback law) and for a missing trait row; the
//   unmappable-ability leg (selection still lands — the ability clause is
//   omitted and the gap logged, never fabricated).
//
// RETIRED PINS (2026-12-27, Class E lane #478 #31): the getter→key delegation
// tests (getGnomishLineageSelection) were removed with the export itself — the
// getter had ZERO production readers repo-wide (dead export). The ONE live
// runtime KEY string (_gnomishLineageSelection) stays pinned by the confirm
// write-lane test below; the key's production readers live in
// race-rules/2024.js (getTraits + the Deep Gnome Darkvision lane).
//
// Owned ELSEWHERE (do not re-pin here):
// - CharSpecialActions.gnomishLineage.test.jsx — modal open/confirm/cancel
//   routing with the real confirmGnomishLineage over an in-memory store.
// - useCharActionsAutomation.test.class-feature-modals.js — modal-state setter.
// - race-rules/2024.js — summary-line reads of _gnomishLineageSelection.
// - spellCalc2024-lineage.test.js — the disk-option grant lane (cantrips array
//   grants, ladder gating, ability stamps).
//
// Deterministic: pure functions over an in-memory runtime-store mock, no
// timers, no DOM, no network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
    handle,
    confirmGnomishLineage,
} from './gnomishLineageHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');

const campaignName = 'test-campaign';
const action = { name: 'Gnomish Lineage', automation: { type: 'gnomish_lineage' } };

// Mirrors the disk Gnomish Lineage option shape (S293-corrected + S305 FACE 1
// cantrips array) — rule-data edits fail here on purpose.
const GNOME_OPTIONS = [
    {
        name: 'Forest Gnome',
        spellcastingAbility: 'INT',
        cantrips: ['Minor Illusion'],
        level1Spell: 'Speak with Animals',
        level1SpellFreeCast: { uses: 'proficiency_bonus', recharge: 'long_rest' },
    },
    {
        name: 'Rock Gnome',
        spellcastingAbility: 'INT',
        cantrips: ['Mending', 'Prestidigitation'],
    },
];

function makePlayerStats(overrides = {}) {
    return {
        name: 'GnomeBoy',
        automation: {
            specialActions: [{ type: 'gnomish_lineage', name: 'Gnomish Lineage', options: GNOME_OPTIONS }],
        },
        ...overrides,
    };
}

describe('gnomishLineageHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('returns modal with payload when no lineage selected', async () => {
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('gnomishLineage');
            expect(result.payload).toEqual({
                action,
                playerStats: makePlayerStats(),
                campaignName,
            });
        });

        it('returns popup with stored lineage when already selected, full composition', async () => {
            getRuntimeValue.mockReturnValue('Forest Gnome');

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Gnomish Lineage');
            expect(result.payload.description).toBe('Gnomish Lineage: Forest Gnome (already selected).');
            expect(result.payload.automation).toEqual({ type: 'gnomish_lineage' });
        });
    });

    describe('confirmGnomishLineage', () => {
        it('stores the selection and composes the popup from the disk option', async () => {
            const stats = makePlayerStats();

            const result = await confirmGnomishLineage(stats, 'Forest Gnome', campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Gnomish Lineage');
            // the disk short name maps to the canonical long name — never a
            // second hand-copied vocabulary.
            expect(result.payload.description).toBe('Selected Forest Gnome lineage. Spellcasting ability: Intelligence.');
            // the popup's automation face carries the DISK options (the same
            // rows the chooser presented) — never a hand-copied roster.
            expect(result.payload.automation.type).toBe('gnomish_lineage');
            expect(result.payload.automation.options.map((o) => o.name)).toEqual(['Forest Gnome', 'Rock Gnome']);

            // S305 FACE 3: the selection is the ONE write — the retired grant
            // keys (ability/cantrip/level3/level5) are never stamped.
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith(stats.name, '_gnomishLineageSelection', 'Forest Gnome', campaignName);
        });

        // A disk option carrying no mappable spellcastingAbility: the selection
        // still lands (the name IS on the disk row), but the popup OMITS the
        // ability clause and the gap is logged — never fabricated.
        it('omits the ability clause and logs LOUDLY when the disk option carries no mappable spellcastingAbility', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const stats = makePlayerStats({
                automation: {
                    specialActions: [{
                        type: 'gnomish_lineage', name: 'Gnomish Lineage',
                        options: [{ name: 'Rock Gnome', cantrips: ['Mending', 'Prestidigitation'] }],
                    }],
                },
            });

            const result = await confirmGnomishLineage(stats, 'Rock Gnome', campaignName);

            expect(result.payload.description).toBe('Selected Rock Gnome lineage.');
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).toHaveBeenCalledWith(stats.name, '_gnomishLineageSelection', 'Rock Gnome', campaignName);
            errorSpy.mockRestore();
        });

        it.each([
            ['a name absent from disk', 'Nonexistent'],
            ['an empty-string name (falsy-fallback refusal)', ''],
        ])('refuses LOUDLY with zero writes for %s', async (_label, lineage) => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmGnomishLineage(makePlayerStats(), lineage, campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Gnomish Lineage');
            expect(result.payload.description).toBe('No lineage selected.');
            expect(result.payload.automation).toEqual({
                type: 'gnomish_lineage',
                options: expect.arrayContaining([
                    expect.objectContaining({ name: 'Forest Gnome' }),
                    expect.objectContaining({ name: 'Rock Gnome' }),
                ]),
            });
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('refuses LOUDLY with zero writes when the character carries no disk trait row', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await confirmGnomishLineage(
                makePlayerStats({ automation: {} }), 'Forest Gnome', campaignName
            );

            expect(result.payload.description).toBe('No lineage selected.');
            expect(result.payload.automation).toEqual({ type: 'gnomish_lineage', options: undefined });
            expect(errorSpy).toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });
});