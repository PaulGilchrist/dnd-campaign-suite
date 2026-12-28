// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// SP-128 cast lane: expeditiousRetreatService.triggerExpeditiousRetreat body.
// Owns "cast stamp + grant flag" (delegated VERBATIM by dashHandler.test.js:5-6
// "cast stamp + grant flag → rules/features/expeditiousRetreatService.test.js"
// and turnStartEffects.expeditious-retreat-dash-offer.test.js:12-13, and named
// "cast lane expeditiousRetreatService" by concentrationService.sp128-er-purge.test.js:15).
// Pinned here, byte-exact: name gate (early-return BEFORE any lookup), concentration
// stamp + DC formula, persisted grant flag write (literal 'expeditiousRetreatActive' —
// consumers inline-duplicate this string: turnStartEffects.js:607, dashHandler.js:21,
// concentrationService.js:168, CharBonusActions.jsx:731; the former exported ER_*
// constants had NO repo importer and were excised/demoted to module-local mirrors in
// the #1359 dead-export batch, so tests pin literals, not exports, as the wire contract),
// turnStartEffects offer append (preserve-other-entries + dedupe + non-array
// sanitize), spell log, popup envelope.
// Writes are 4-arg cast-origin POSTs (no skipSync — by design, service.js:33-36: no te
// marker; the persisted flag is authoritative). Disk canon: spells.json + 2024/spells.json
// both "Expeditious Retreat", level 1, concentration, up to 10 min → combat-scoped flag,
// NO wall-clock duration stored by this service (#no-timers). Outside-combat cast still
// stamps the grant (#cs-null leg). Dash execution → dashHandler lane; re-offer seam →
// turnStartEffects offer lane; purge → sp128-er-purge lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerExpeditiousRetreat } from './expeditiousRetreatService.js';

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
    default: {
        set: vi.fn(),
    },
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

import { getCombatSummary } from '../../encounters/combatData.js';
import { addConcentration } from '../../combat/concentration/concentrationService.js';
import { addEntry } from '../../ui/logService.js';
import storage from '../../ui/storage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'TestCampaign';
const MAP = 'testMap';
const CASTER = 'Wizard';
const SPELL_ARGS = { name: 'Expeditious Retreat', level: 1 };

function cast(stats = { name: CASTER, proficiency: 2, abilities: [{ name: 'Constitution', totalScore: 10, bonus: 0 }] }) {
    return triggerExpeditiousRetreat(SPELL_ARGS, {}, stats, CAMPAIGN, MAP);
}

describe('expeditiousRetreatService.triggerExpeditiousRetreat', () => {
    let cs;
    let dispatchSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        // explicit re-seed (clearAllMocks preserves implementations from prior tests)
        cs = { creatures: [{ name: CASTER }] };
        getCombatSummary.mockReturnValue(cs);
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockResolvedValue(undefined);
        addEntry.mockResolvedValue({});
        dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    });

    afterEach(() => {
        dispatchSpy.mockRestore();
    });

    it('casts in-combat: stamps concentration, grant flag, offer, log, popup — exact bytes', async () => {
        const result = await triggerExpeditiousRetreat(
            { name: 'ExpEdItIoUs ReTrEaT' }, {}, { name: CASTER, proficiency: 2, spellAbilities: { saveDc: 15 }, abilities: [{ name: 'Constitution', totalScore: 10, bonus: 0 }] }, CAMPAIGN, MAP,
        );

        // Exact-bytes grant writes below pin the wire literals directly — the lane
        // contract is literals, not symbols (see header).
        // SP-103 canonical: the concentration DC IS the caster's spell-save DC —
        // the cached builder value (15) rides verbatim (the retired invented
        // 8+PB+CON formula is struck — Class A, gated item 2).
        expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, 'Expeditious Retreat', 15);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
        expect(dispatchSpy).toHaveBeenCalledTimes(1);
        expect(dispatchSpy.mock.calls[0][0]).toEqual(expect.objectContaining({ type: 'combat-summary-updated' }));

        // ordered, exact grant writes: flag true FIRST, then offer append onto empty store;
        // 4-arg cast-origin writes (no skipSync) — asserted by exact-arity toEqual above
        expect(setRuntimeValue.mock.calls).toEqual([
            [CASTER, 'expeditiousRetreatActive', true, CAMPAIGN],
            [CASTER, 'turnStartEffects', [{ type: 'expeditious_retreat_dash_offer' }], CAMPAIGN],
        ]);

        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'spell',
            characterName: CASTER,
            targetName: CASTER,
            spellName: 'Expeditious Retreat',
            spellLevel: 1,
            description: 'Wizard casts Expeditious Retreat on themself. They can take the Dash action as a bonus action on each of their turns until concentration breaks.',
            timestamp: expect.any(Number),
        });

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Expeditious Retreat',
                automationType: 'expeditious_retreat',
                description: '<b>Expeditious Retreat</b><br/>Wizard has <b>Concentration</b> — can take the Dash action as a bonus action on each of their turns. A <b>Dash (Expeditious Retreat)</b> row is now offered in your Bonus Actions on every turn until the spell ends.',
            },
        });
    });

    describe('name gate (zero side effects, early-return before lookups)', () => {
        // Exact-match only. The superstring row pins that a name merely CONTAINING
        // the target is refused (no `includes` tolerance); the missing-name row
        // pins the `(spell.name || '')` guard. Other near-miss spellings ('Blur',
        // 'expeditious retreats') take the identical single-comparison path.
        it.each([
            [{ name: 'not expeditious retreat' }, 'superstring containing the exact name'],
            [{}, 'no name property'],
        ])('returns null and touches nothing for %s (%s)', async (spell) => {
            const result = await triggerExpeditiousRetreat(spell, {}, { name: CASTER, proficiency: 2, abilities: [{ name: 'Constitution', totalScore: 10, bonus: 0 }] }, CAMPAIGN, MAP);

            expect(result).toBeNull();
            expect(getCombatSummary).not.toHaveBeenCalled();
            expect(addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(dispatchSpy).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('concentration DC: SP-103 canonical — the cached spell-save DC rides verbatim; a corrupt row refuses loudly (Class A, gated item 2)', () => {
        // The retired invented 8+PB+CON formula (and its `|| 2` tail) is struck:
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence is corrupt-only → loud refusal, ZERO stamp.
        it('refuses to stamp a fabricated concentration DC on a row without a cached saveDc', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await cast(); // default stats: no spellAbilities

                expect(addConcentration).not.toHaveBeenCalled();
                expect(errorSpy).toHaveBeenCalled();
                // The grant + log + popup legs still land (the stamp refusal is
                // scoped to the concentration face).
                expect(setRuntimeValue).toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });
    });

    it('outside combat (no combatSummary): skips concentration lane but STILL stamps grant + logs + returns popup', async () => {
        getCombatSummary.mockReturnValue(null);

        const result = await cast();

        expect(addConcentration).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        // the grant stamp does NOT depend on combat state
        expect(setRuntimeValue.mock.calls).toEqual([
            [CASTER, 'expeditiousRetreatActive', true, CAMPAIGN],
            [CASTER, 'turnStartEffects', [{ type: 'expeditious_retreat_dash_offer' }], CAMPAIGN],
        ]);
        expect(addEntry).toHaveBeenCalled();
        expect(result.type).toBe('popup');
    });

    it('offer append: preserves other entries, dedupes an existing offer (tolerating null/junk), sanitizes non-array stored value', async () => {
        // stored array WITHOUT an ER offer → appended after the existing entries,
        // never replacing them (a replace-mutation would pass the other two phases)
        getRuntimeValue.mockImplementation((_n, key) =>
            key === 'turnStartEffects'
                ? [{ type: 'steady_aim_clear' }]
                : null,
        );

        await cast();

        expect(setRuntimeValue.mock.calls).toEqual([
            [CASTER, 'expeditiousRetreatActive', true, CAMPAIGN],
            [CASTER, 'turnStartEffects', [{ type: 'steady_aim_clear' }, { type: 'expeditious_retreat_dash_offer' }], CAMPAIGN],
        ]);

        // existing ER offer among junk entries → deduped; flag stamp is the only write
        setRuntimeValue.mockClear();
        getRuntimeValue.mockImplementation((_n, key) =>
            key === 'turnStartEffects'
                ? [{ type: 'steady_aim_clear' }, null, { type: 'expeditious_retreat_dash_offer' }]
                : null,
        );

        await cast();

        expect(setRuntimeValue.mock.calls).toEqual([
            [CASTER, 'expeditiousRetreatActive', true, CAMPAIGN],
        ]);

        // non-array garbage stored value → replaced with a fresh one-offer array
        setRuntimeValue.mockClear();
        getRuntimeValue.mockReturnValue('oops');

        await cast();

        expect(setRuntimeValue.mock.calls).toEqual([
            [CASTER, 'expeditiousRetreatActive', true, CAMPAIGN],
            [CASTER, 'turnStartEffects', [{ type: 'expeditious_retreat_dash_offer' }], CAMPAIGN],
        ]);
    });

    it('log rejection is swallowed with exact console.error prefix; cast still completes', async () => {
        const consoleErrSpy = vi.spyOn(console, 'error');
        addEntry.mockRejectedValue(new Error('DB error'));

        const result = await cast();

        expect(result.type).toBe('popup');
        expect(setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(consoleErrSpy).toHaveBeenCalledWith('[expeditiousRetreat] Error logging:', new Error('DB error'));
        consoleErrSpy.mockRestore();
    });
});
