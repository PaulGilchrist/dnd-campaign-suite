// @maintained-by-ai 2026-12-20
// W-MONK #44 — the Trickery Blessing confirm-leg duration clock
// (tricksterBlessingClock.js). The expirations barrel is mocked (the
// addExpiration spy is the observable), while the canonical parser
// (clauseDurationClock ← zoneDurationClock ← durationLadder) runs REAL —
// the derivation under test is the owner duration law's, not a mock's.
// The mock set mirrors buffHandler.basic-effects.test.js (the suite that
// proves this module graph loads side-effect-free under it).
//
// Disk anchors (public/data/classes.json + public/data/2024/classes.json):
// the 5e Trickery row's authored '1 hour' arms the canonical FINITE 600-
// round clock + 'rest' sweep marker (AGENTS.md 2026-11-29 ladder: ≥1 h
// <24 h — a short OR long rest drains it early, count maturity ends it at
// 1 hour, an initiative roll NEVER does); the 2024 row's 'long_rest'
// parses to NO clock (manual seam — the long-rest wipe is its ender).
// Both rows share the 'advantage_on_stealth' effect key — the one
// EFFECT_DELEGATES (buffHandler.js) fingerprint that opens the shared
// target-picker modal.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { armTricksterBlessingClock } from './tricksterBlessingClock.js';
import * as expirations from '../../rules/effects/expirations.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'TestCleric';
const TARGET = 'Ally1';
const BUFF = 'Blessing of the Trickster';

const arm = (overrides = {}) => armTricksterBlessingClock({
    casterName: CASTER,
    targetName: TARGET,
    buffName: BUFF,
    durationText: '1 hour',
    campaignName: CAMPAIGN,
    ...overrides,
});

describe('armTricksterBlessingClock', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("arms the canonical {600, 'rest'} clock for the 5e row's authored '1 hour'", () => {
        const clock = arm();

        expect(clock).toEqual({ rounds: 600, until: 'rest' });
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: TARGET,
            effects: [{ type: 'remove_active_buff', buffName: BUFF }],
            campaignName: CAMPAIGN,
            rounds: 600,
            until: 'rest',
        });
    });

    it.each([
        ["the 2024 row's 'long_rest' marker (manual seam — long-rest wipe is the ender)", 'long_rest'],
        ['indefinite text (MA-1215: never fabricate a clock)', 'until dispelled'],
        ['empty string', ''],
        ['undefined duration', undefined],
    ])('arms NO clock for %s', (_label, durationText) => {
        const clock = arm({ durationText });

        expect(clock).toBeNull();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it("accepts the fleet's underscore disk idiom ('1_hour' parses identically)", () => {
        expect(arm({ durationText: '1_hour' })).toEqual({ rounds: 600, until: 'rest' });
        expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 600, until: 'rest' }));
    });

    describe('disk anchors (both ruleset rows)', () => {
        const classes5e = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
        const classes2024 = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'));

        const trickery5e = () => {
            const cleric = classes5e.find(c => c.name === 'Cleric');
            const trickery = cleric.subclasses.find(sc => sc.name === 'Trickery');
            const level1 = trickery.class_levels.find(l => l.level === 1);
            return level1.features.find(f => f.name === BUFF);
        };
        const trickery2024 = () => {
            const cleric = classes2024.find(c => c.name === 'Cleric');
            const trickery = cleric.majors.find(m => m.name === 'Trickery Domain');
            return trickery.features.find(f => f.name === BUFF);
        };

        it('the 5e row carries the W-MONK #44 automation (2014 PHB: action, Touch, other than yourself, 1 hour)', () => {
            const feature = trickery5e();

            expect(feature).toBeDefined();
            expect(feature.automation).toEqual({
                type: 'temp_buff',
                effect: 'advantage_on_stealth',
                action: 'action',
                range: 'Touch',
                target: 'willing_creature',
                duration: '1 hour',
                casting_time: '1 action',
            });
            // The no-self restriction is book text on the row description
            // (2014 PHB p.62) + enforced by the picker's is2024 self-refusal
            // gate (SecondaryTargetModals.jsx, owner ruling W4(A)) — the
            // target token itself is the fleet's 'willing_creature' vocabulary.
            expect(feature.description).toContain('other than yourself');
        });

        it('the disk duration bytes drive the clock ruleset-neutrally: 5e arms, 2024 does not', () => {
            const auto5e = trickery5e().automation;
            const auto2024 = trickery2024().automation;

            // Both rows ride the ONE effect fingerprint → the shared
            // EFFECT_DELEGATES.advantage_on_stealth picker lane.
            expect(auto5e.effect).toBe('advantage_on_stealth');
            expect(auto2024.effect).toBe('advantage_on_stealth');

            arm({ durationText: auto5e.duration });
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
            expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 600, until: 'rest' }));

            vi.clearAllMocks();
            arm({ durationText: auto2024.duration });
            expect(expirations.addExpiration).not.toHaveBeenCalled();
        });
    });
});