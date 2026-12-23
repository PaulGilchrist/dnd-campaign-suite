// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => {
    // Mirrors the real KEY ('pendingExpirations', turnStartEffects.js:17)
    return { KEY: 'pendingExpirations' };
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
import { processExpirationList, entryDrainsAtSweepSeam } from '../../../rules/effects/expirationQueue.js';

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

function makeAction(automation = {}, metaCtx = {}) {
    return {
        name: 'Warding Bond',
        // Class A #1082: the disk warding_bond automation authors "1 hour"
        // (BOTH rulesets) and the confirm lane threads it through — the default
        // now mirrors that healthy production byte instead of leaning on the
        // retired handler-side `|| '1 hour'` fabrication (now a refusal face).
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
    });

    it('Class A #1082: refuses with zero writes when the automation carries no duration (the retired `|| \'1 hour\'` fabrication is DELETED)', async () => {
        // validate-first guard at the TOP of handle() — before target resolution
        // and before ANY store write. S98/#1163 post-spend re-shape: handle() IS
        // the applier and the live dispatch (useCustomHandlers
        // handleWardingBondConfirm) pays the slot via consumeWardingBondSlot
        // BEFORE the executeHandler dispatch that reaches this guard, so the
        // W13=A "Nothing spent." refusal row would be a FALSE claim
        // (#1119/#1157/#1163 doctrine) — the guard mints NO log row. The
        // fabricated '1 hour' never launders onto the target/caster buff rows.
        // Strongest form: addEntry NOT called + exact console.error.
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
          // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
          // guard writes NOTHING (cast log AND refusal log both absent).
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

        expect(result.payload.description).toContain(`Warding Bond activated on ${targetName}`);
        // Fallback resolution still wrote both buff stores
        expect(buffWrites(targetName)).toHaveLength(1);
        expect(buffWrites(casterName)).toHaveLength(1);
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

    it('clears stale warding-bond expirations and re-registers fresh rest-class clocks on recast (single merged write)', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations') {
                return [
                    { target: targetName, effects: [{ type: 'remove_active_buff', buffName: 'Warding Bond' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
                    { target: casterName, effects: [{ type: 'remove_active_buff', buffName: 'Warding Bond' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
                    { target: 'Other', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 10, expireOnCreatureName: null },
                ];
            }
            if (name === targetName) return [{ effect: 'warding_bond' }];
            return [];
        });
        getCurrentCombatRound.mockReturnValue(2);

        await handle(makeAction({}, makeMetaCtx()), makePlayerStats(), campaignName, null);

        const keyWrites = expirationWrites();
        // ONE merged write — cleanup + fresh clocks together (§6-#18: sequential
        // adds race because each POST wholesale-replaces the char store)
        expect(keyWrites).toHaveLength(1);
        const entries = keyWrites[0][2];
        expect(entries).toHaveLength(3);
        // stale ward clocks gone, foreign clock kept, two fresh clocks added
        expect(entries.filter(e => (e.effects || []).some(ef => ef.buffName === 'Warding Bond'))).toHaveLength(2);
        expect(entries.every(e => !(e.effects || []).some(ef => ef.buffName === 'Warding Bond' && e.appliedRound === 1))).toBe(true);
        expect(entries.some(e => e.target === 'Other')).toBe(true);
        expect(entries.filter(e => e.target === targetName || e.target === casterName)
            .every(e => e.expiryRounds === 600 && e.until === 'rest' && e.appliedRound === 2)).toBe(true);
    });

    it('arms FINITE 600-round rest-class backstop clocks for both creatures that the real queue matures at +600 and rest seams claim early', async () => {
        getRuntimeValue.mockReturnValue([]);

        await handle(makeAction({}, makeMetaCtx()), makePlayerStats(), campaignName, null);

        const keyWrites = expirationWrites();
        expect(keyWrites).toHaveLength(1);
        const armed = keyWrites[0][2];
        expect(armed.map(e => e.target)).toEqual([targetName, casterName]);
        armed.forEach(e => {
            // Owner duration law (AGENTS.md 2026-11-29): disk authors "1 hour"
            // ⇒ FINITE 600 rounds (1 round = 6 seconds) ⇒ 'rest' class derived
            // via sweepClassForRounds; no expireOnCreatureName anchor
            // (CLA-345 anchor-first-turn drain). Raw enders (0 HP / >60 ft)
            // live in wardingBondService, untouched.
            expect(e.expiryRounds).toBe(600);
            expect(e.until).toBe('rest');
            expect(e.expireOnCreatureName).toBeNull();
            expect(e.appliedRound).toBe(1);
            expect(e.effects).toEqual([expect.objectContaining({ type: 'remove_active_buff', buffName: 'Warding Bond' })]);
        });

        // Wire format: the REAL queue holds them silent through 600 and clears
        // both exactly at 601 (queue semantics owned by expirationQueue.test.js;
        // this leg proves the handler's clocks are processable, not inert).
        expect(processExpirationList(armed, 600, casterName, campaignName, 'Nobody'))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(processExpirationList(armed, 601, casterName, campaignName, 'Nobody'))
            .toEqual({ processed: [], expiredCount: 2, changed: true });
        // Rest seams claim the ward before its count matures; an initiative roll never does
        expect(entryDrainsAtSweepSeam(armed[0], 'newCombat')).toBe(false);
        expect(entryDrainsAtSweepSeam(armed[0], 'shortRest')).toBe(true);
        expect(entryDrainsAtSweepSeam(armed[0], 'longRest')).toBe(true);
    });

    it('honors an automation-supplied duration override on both buff sides', async () => {
        getRuntimeValue.mockReturnValue([]);

        await handle(makeAction({ duration: '1_hour' }, makeMetaCtx()), makePlayerStats(), campaignName, null);

        expect(buffWrites(targetName)[0][2][0].duration).toBe('1_hour');
        expect(buffWrites(casterName)[0][2][0].duration).toBe('1_hour');
    });
});