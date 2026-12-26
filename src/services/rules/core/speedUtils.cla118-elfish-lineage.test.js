// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-118 unit lane for speedUtils.applyElfisLineageSpeed ONLY: the seed
// arithmetic (base = playerStats.speed ?? race.speed), the zero-bonus
// passthrough, and the no-base error branch. The real elfishLineageSpeedBonus
// handler runs here (unmocked), so the 30 → 35 seam is pinned end-to-end.
// Cited-by / ownership split:
// - elfishLineageHandler.test.js — resolveElfishLineage precedence
//   (subrace > stale runtime; runtime fallback) and every
//   elfishLineageSpeedBonus() guard (trait gating, non-Wood-Elf,
//   5e absolute subrace speed, missing speedBonus).
// - speedUtils.cla201-race-speed-fold.test.js — applySpeedIncreasePassives
//   fold + no-base guard, resolveHalfSpeedFeet.
// - rules-playerStats-senses-speed.test.js (#1259) — the +5 grant
//   end-to-end through rules.getPlayerStats (handler mocked there).
// - charSummaryCalc.cla118-lineage-speed.test.js — the sheet display lane
//   (getBaseSpeed arithmetic + display guard); it delegates the bonus to the
//   handler, so the rules-layer fold lives only here.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

import { applyElfisLineageSpeed } from './speedUtils.js';

const woodElfTraitRow = {
    type: 'elfish_lineage',
    options: [
        { name: 'Drow', spellcastingAbility: 'CHA', cantrips: ['Dancing Lights'], level3Spell: 'Faerie Fire', level5Spell: 'Darkness', darkvisionRange: '120' },
        { name: 'High Elf', spellcastingAbility: 'INT', cantrips: ['Prestidigitation'], level3Spell: 'Detect Magic', level5Spell: 'Misty Step', wizardCantripSwap: true },
        { name: 'Wood Elf', spellcastingAbility: 'WIS', cantrips: ['Druidcraft'], level3Spell: 'Longstrider', level5Spell: 'Pass Without Trace', speedBonus: 5 },
    ],
};

const elfStats = (overrides = {}) => ({
    name: 'ElfTest',
    speed: undefined,
    race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf' } },
    automation: { passives: [], specialActions: [woodElfTraitRow] },
    ...overrides,
});

describe('applyElfisLineageSpeed (CLA-118)', () => {

    it.each([
        // Both rungs of the seed ladder `playerStats.speed ?? race.speed`:
        // a summary speed (e.g. a magic-item layer) must outrank the race
        // JSON base — reading the wrong side of `??` shows 35, not 45 — and
        // with no summary speed the race JSON base still carries the grant.
        ['seeds the +5 from the race JSON base when the summary carries no speed', undefined, 35],
        ['seeds from the summary speed when present, never the race JSON base', 40, 45],
    ])('%s', (_case, summarySpeed, expected) => {
        expect(applyElfisLineageSpeed(elfStats({ speed: summarySpeed }), { campaignName: 'test-campaign' })).toBe(expected);
    });

    it('hands the summary speed back as-is when the bonus guard denies the grant', () => {
        // Discriminating fixture: the summary carries NO speed while the race
        // JSON carries base 30 — the `!bonus` early return must hand back
        // playerStats.speed (undefined: honest passthrough, never fabricated).
        // A fall-through bug would compute base ?? race.speed = 30 and hand
        // back a speed the summary never carried. (The guard truth table
        // lives in elfishLineageHandler.test.js; here only the speedUtils
        // branch matters.)
        const stats = elfStats({ race: { name: 'Elf', speed: 30, subrace: { name: 'Drow' } } });
        expect(applyElfisLineageSpeed(stats, { campaignName: 'test-campaign' })).toBeUndefined();
    });

    it('logs an error and leaves speed undefined when there is no base speed to grant onto', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const stats = elfStats({ race: { name: 'Elf', subrace: { name: 'Wood Elf' } } });
        expect(applyElfisLineageSpeed(stats, { campaignName: 'test-campaign' })).toBeUndefined();
        expect(spy).toHaveBeenCalled();
        spy.mockRestore();
    });
});
