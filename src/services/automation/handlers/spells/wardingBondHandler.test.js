// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', async () => {
    // Pin the REAL store key at its source module (turnStartEffects.js) —
    // never a hand-mirrored literal that can drift silently.
    const { KEY } = await import('../../../rules/effects/turnStartEffects.js');
    return { KEY };
});

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
}));

import { handle } from './wardingBondHandler.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { processExpirationList } from '../../../rules/effects/expirationQueue.js';

const campaignName = 'TestCampaign';
const casterName = 'Paladin1';
const targetName = 'Ally1';

// Exact resistance list stamped by the handler's ALL_DAMAGES. Disk law:
// "resistance to ALL damage" — all 13 canonical types (damageUtils.js
// DAMAGE_TYPES, incl. 'force'); a missing type lets that damage bypass the ward.
const ALL_DAMAGES = [
    'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
    'piercing', 'poison', 'slashing', 'thunder',
    'necrotic', 'psychic', 'radiant'
];

const makePlayerStats = () => ({ name: casterName, level: 5 });

// Mirrors the healthy production byte: the disk warding_bond automation
// authors "1 hour" (BOTH rulesets) and the confirm lane threads it through —
// never lean on a handler-side `|| '1 hour'` fabrication (a refusal face).
function makeAction(automation = {}, metaCtx = {}) {
    return {
        name: 'Warding Bond',
        automation: { type: 'warding_bond', duration: '1 hour', ...automation },
        metaCtx,
    };
}

const makeMetaCtx = () => ({ wardingBondTargetName: targetName });

// Filter-first lookup of activeBuffs writes (never positional on the raw call list)
const buffWrites = (name) =>
    setRuntimeValue.mock.calls.filter(c => c[0] === name && c[1] === 'activeBuffs' && c[3] === campaignName);
const expirationWrites = () =>
    setRuntimeValue.mock.calls.filter(c => c[0] === casterName && c[1] === 'pendingExpirations' && c[3] === campaignName);

// ─── handle ───

describe('wardingBondHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCurrentCombatRound.mockReturnValue(1);
    });

    it('refuses with an info popup and writes nothing when no target can be resolved', async () => {
        getCombatSummary.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Warding Bond');
        expect(result.payload.description).toBe('No target selected. Choose a willing creature within range.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('Class A #1082: refuses with zero writes when the automation carries no duration (the retired `|| \'1 hour\'` fabrication is DELETED)', async () => {
        // Validate-first guard at the TOP of handle() — before target resolution
        // and before ANY store write. Post-spend doctrine (S98/#1163): handle() IS
        // the applier and the live dispatch pays the slot BEFORE reaching this
        // guard, so a "Nothing spent." refusal row would be a FALSE claim — the
        // guard mints NO log row and the fabricated '1 hour' never launders onto
        // the buff rows. Strongest form: addEntry NOT called + exact console.error.
        getRuntimeValue.mockReturnValue([]);
        const corruptAction = { name: 'Warding Bond', automation: { type: 'warding_bond' }, metaCtx: makeMetaCtx() };

        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(corruptAction, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Warding Bond');
            expect(result.payload.description).toContain('refused');
            expect(result.payload.description).toContain('— zero writes.');
            expect(errSpy).toHaveBeenCalledWith(
                '[wardingBondHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
                corruptAction,
            );
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });

    it('activates the ward: success popup, exact linked buff pair on both creatures, ability_use log', async () => {
        getRuntimeValue.mockReturnValue([]);

        const result = await handle(makeAction({}, makeMetaCtx()), makePlayerStats(), campaignName, null);

        // User-facing confirmation
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.automationType).toBe('warding_bond');
        expect(result.payload.description).toBe(
            'Warding Bond activated on Ally1. While within 60 feet, they gain +1 AC, +1 to saving throws, and resistance to all damage. You take the same damage they take.'
        );

        // Target side: full 13-type resistance list + bonuses + link back to caster
        expect(buffWrites(targetName)).toHaveLength(1);
        expect(buffWrites(targetName)[0][2]).toEqual([{
            name: 'Warding Bond',
            effect: 'warding_bond',
            duration: '1 hour',
            resistanceTypes: ALL_DAMAGES,
            acBonus: 1,
            saveBonus: 1,
            sourceCharacter: casterName,
        }]);

        // Caster side: bond relationship only (no combat bonuses)
        expect(buffWrites(casterName)).toHaveLength(1);
        expect(buffWrites(casterName)[0][2]).toEqual([{
            name: 'Warding Bond',
            effect: 'warding_bond',
            duration: '1 hour',
            sourceCharacter: casterName,
            bondTarget: targetName,
        }]);

        // Every automation logs
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Warding Bond',
            targetName,
            description: 'Paladin1 cast Warding Bond on Ally1.',
        }));
    });

    it('falls back to the combat-context target when metaCtx carries none', async () => {
        getCombatSummary.mockReturnValue({});
        getTargetFromAttacker.mockReturnValue({ name: targetName });
        getRuntimeValue.mockReturnValue([]);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        // Resolution alone proves the fallback ran: metaCtx is empty, so the
        // combat context is the ONLY source of the named target (the buff-write
        // shape itself is pinned by the happy-path test).
        expect(getTargetFromAttacker).toHaveBeenCalled();
        expect(result.payload.description).toContain(`Warding Bond activated on ${targetName}`);
    });

    it.each([
        [targetName, 'target'],
        [casterName, 'caster'],
    ])('recast replaces a stale bond on the %s store (siblings kept, break logged)', async (storeName) => {
        getRuntimeValue.mockImplementation((name, key) =>
            (name === storeName && key === 'activeBuffs')
                ? [{ effect: 'warding_bond', bondTarget: targetName }, { effect: 'bless' }]
                : []);

        await handle(makeAction({}, makeMetaCtx()), makePlayerStats(), campaignName, null);

        // Exactly one bond buff on EACH creature after recast (stale bond replaced, no stacking)
        for (const final of [buffWrites(targetName).pop(), buffWrites(casterName).pop()]) {
            expect(final[2].filter(b => b.effect === 'warding_bond')).toHaveLength(1);
        }
        // The stale store's sibling buff survives untouched
        expect(buffWrites(storeName).pop()[2].some(b => b.effect === 'bless')).toBe(true);
        // Recast-on-bonded logs the previous bond ending
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            description: expect.stringContaining('ends the previous Warding Bond'),
        }));
    });

    it('recast clears stale ward clocks and re-arms ONE merged write of fresh finite 600-round rest-class backstops the real queue can mature', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations') {
                return [
                    { target: targetName, effects: [{ type: 'remove_active_buff', buffName: 'Warding Bond' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
                    { target: casterName, effects: [{ type: 'remove_active_buff', buffName: 'Warding Bond' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
                    { target: 'Other', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 700, expireOnCreatureName: null },
                ];
            }
            if (name === targetName) return [{ effect: 'warding_bond' }];
            return [];
        });
        getCurrentCombatRound.mockReturnValue(2);

        await handle(makeAction({}, makeMetaCtx()), makePlayerStats(), campaignName, null);

        // ONE merged write — cleanup + fresh clocks together (§6-#18: sequential
        // adds race because each POST wholesale-replaces the char store)
        const keyWrites = expirationWrites();
        expect(keyWrites).toHaveLength(1);
        const entries = keyWrites[0][2];
        expect(entries).toHaveLength(3);
        // stale ward clocks gone (round-1), foreign clock kept, two fresh ward clocks added
        expect(entries.filter(e => (e.effects || []).some(ef => ef.buffName === 'Warding Bond'))).toHaveLength(2);
        expect(entries.every(e => !(e.effects || []).some(ef => ef.buffName === 'Warding Bond' && e.appliedRound === 1))).toBe(true);
        expect(entries.some(e => e.target === 'Other')).toBe(true);
        // Fresh clocks: FINITE 600-round backstop (owner duration law 2026-11-29:
        // 1 hour at 1 round = 6s) + the 'rest' sweep class derived off the same
        // count, NO creature anchor (CLA-345 anchor-first-turn drain), stamped at
        // the current round seam.
        const fresh = entries.filter(e => e.target === targetName || e.target === casterName);
        expect(fresh).toHaveLength(2);
        fresh.forEach(e => {
            expect(e.expiryRounds).toBe(600);
            expect(e.until).toBe('rest');
            expect(e.expireOnCreatureName).toBeNull();
            expect(e.appliedRound).toBe(2);
            expect(e.effects).toEqual([expect.objectContaining({ type: 'remove_active_buff', buffName: 'Warding Bond' })]);
        });

        // Processability leg: the REAL queue holds these silent one round short of
        // maturity and clears BOTH ward clocks exactly at appliedRound + 600
        // (queue semantics owned by expirationQueue.test.js; this leg proves the
        // handler's clocks are processable, not inert).
        expect(processExpirationList(entries, 601, casterName, campaignName, 'Nobody'))
            .toEqual({ processed: entries, expiredCount: 0, changed: false });
        const matured = processExpirationList(entries, 602, casterName, campaignName, 'Nobody');
        expect(matured.expiredCount).toBe(2);
        expect(matured.changed).toBe(true);
        expect(matured.processed).toEqual([expect.objectContaining({ target: 'Other' })]);
    });

    it('honors an automation-supplied duration override on both buff sides', async () => {
        getRuntimeValue.mockReturnValue([]);

        await handle(makeAction({ duration: '1_hour' }, makeMetaCtx()), makePlayerStats(), campaignName, null);

        expect(buffWrites(targetName)[0][2][0].duration).toBe('1_hour');
        expect(buffWrites(casterName)[0][2][0].duration).toBe('1_hour');
    });
});
