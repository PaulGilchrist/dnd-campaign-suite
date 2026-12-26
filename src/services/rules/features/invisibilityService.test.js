// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// invisibilityService — REMOVE side of the invisibility-adjacent family.
// Reciprocal split with blurService.test.js: blur only triggers; removal bytes
// (buff / condition / campaign latch / log row) are owned HERE.
//
// Entry points: endInvisibilityOnHostileAction is a PURE FORWARDER (fixed hostile
// reason, pinned via the Invisibility golden path); endGreaterInvisibilityOnHostileAction
// was DELETED dead + anti-RAW (#1382 — Greater Invisibility never breaks on a hostile
// action), so the greater family drives its LIVE direct entry endGreaterInvisibility.
// Base exports are called directly by the initiative lane (useInitiativeEffects.js:274/:283,
// 'target rolled initiative') and rest lanes (restRules-shortRest.js:449/:456,
// restRules-longRest.js:354/:361, 'target finished a rest') — the direct-call lane is
// pinned by the validate test's retry.
//
// Key separation is load-bearing for RAW: the two latch prefixes + exact buff-name
// filters keep the foreign family's bytes alive when this one ends (consumers call
// the hostile forwarder liberally — handlePlainDamage, handleNpcSaveDamage,
// concentrationBonusAttackHandler.js:54, etc.), pinned per family as foreign-family
// and foreign-target survivors.
//
// Cloak/naturesVeil (cloakOfShadowsHandler.js:89, naturesVeilHandler.js:41) arm the
// shared `_activeInvisibility_<name>` latch CONDITION-ONLY (no 'Invisibility' buff),
// so the buff-absent skip test is the cloak-armed shape. Latch value content is
// unused (reader guard `if (!casterName) return`) — golden path arms a foreign name.
//
// Validate-first law (fix#349): a missing activeConditions array throws BEFORE any
// store write — abort mutates NOTHING; a repaired retry composes the FULL budget.
//
// Lane split: campaign te 'invisible' is armed by invisibilityShared.js with
// duration 'concentration' and removed by the concentration lane (concentrationService.js)
// — this module never touches te; the strict store fake THROWS on any campaign-key
// access outside the two invisibility latches. NO CLOCK: zero timers/expiry in
// invisibilityService.js — seam clears (initiative roll / rest) are owned by the
// calling lanes cited above.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const state = vi.hoisted(() => {
    const CAMPAIGNS = new Set(['test-campaign']);
    const TARGETS = new Set(['GnomeWizard']);
    const CAMPAIGN_KEY_PREFIXES = ['_activeInvisibility_', '_activeGreaterInvisibility_'];
    const TARGET_KEYS = new Set(['activeBuffs', 'activeConditions']);
    // pass-through store (no cloning): captured setRuntimeValue tuples keep identity
    // and deep-equal the seed snapshots, exactly like the real objects flowing
    // through the service
    const data = new Map();
    const path = (campaign, owner, key) => `${campaign}::${owner}::${key}`;
    const validate = (owner, key, campaign, verb) => {
        if (!CAMPAIGNS.has(campaign)) {
            throw new Error(`[fake-store] ${verb} on unknown campaign: ${campaign}`);
        }
        if (owner === 'campaign') {
            if (!CAMPAIGN_KEY_PREFIXES.some(p => typeof key === 'string' && key.startsWith(p))) {
                throw new Error(`[fake-store] ${verb} on unknown campaign key: ${key}`);
            }
        } else if (!TARGETS.has(owner) || !TARGET_KEYS.has(key)) {
            throw new Error(`[fake-store] ${verb} on unknown target/key: ${owner}.${key}`);
        }
    };
    return {
        reset: () => data.clear(),
        arm: (campaign, owner, key, value) => data.set(path(campaign, owner, key), value),
        peek: (campaign, owner, key) => data.get(path(campaign, owner, key)),
        get: (owner, key, campaign) => {
            validate(owner, key, campaign, 'read');
            return data.get(path(campaign, owner, key));
        },
        set: (owner, key, value, campaign) => {
            validate(owner, key, campaign, 'write');
            data.set(path(campaign, owner, key), value);
        },
        // mirrors buffToggle.getActiveBuffs exactly: runtime read + Array.isArray guard
        getBuffs: (owner, campaign) => {
            const buffs = data.get(path(campaign, owner, 'activeBuffs'));
            return Array.isArray(buffs) ? buffs : [];
        },
    };
});

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((owner, key, campaign) => state.get(owner, key, campaign)),
    setRuntimeValue: vi.fn((owner, key, value, campaign) => state.set(owner, key, value, campaign)),
}));

vi.mock('../../automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn((owner, campaign) => state.getBuffs(owner, campaign)),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../automation/common/buffToggle.js';
import { addEntry } from '../../ui/logService.js';
import {
    endInvisibility,
    endInvisibilityOnHostileAction,
    endGreaterInvisibility,
} from './invisibilityService.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'GnomeWizard';
const HOSTILE_REASON = 'target made a hostile action (attack roll, dealt damage, or cast a spell)';
// Real direct-call reason of the LIVE greater lane (restRules-shortRest.js:456,
// restRules-longRest.js:361; initiative twin useInitiativeEffects.js:283).
const REST_REASON = 'target finished a rest';

// Real disk/code names: Invisibility lv2 / Greater Invisibility lv4, both
// concentration ('Up to 1 hour' / 'Up to 1 minute', 5e disk text). Buff names are
// the exact filter tokens (invisibilityService.js:5-6, mirrored by the handlers).
const FAMILIES = [
    {
        label: 'Invisibility',
        invoke: (target, campaign) => endInvisibilityOnHostileAction(target, campaign),
        reason: HOSTILE_REASON,
        remove: endInvisibility,
        buff: { name: 'Invisibility', effect: 'invisible', duration: 'Concentration, up to 1 hour' },
        buffName: 'Invisibility',
        foreignBuff: { name: 'GreaterInvisibility', effect: 'invisible', duration: 'Concentration, up to 1 minute' },
        latchKey: name => `_activeInvisibility_${name}`,
        foreignLatchKey: name => `_activeGreaterInvisibility_${name}`,
        abilityName: 'Invisibility',
    },
    {
        label: 'GreaterInvisibility',
        // #1382: hostile-action forwarder deleted (anti-RAW); the lane drives the
        // LIVE direct entry with its real rest-lane reason.
        invoke: (target, campaign) => endGreaterInvisibility(target, campaign, REST_REASON),
        reason: REST_REASON,
        remove: endGreaterInvisibility,
        buff: { name: 'GreaterInvisibility', effect: 'invisible', duration: 'Concentration, up to 1 minute' },
        buffName: 'GreaterInvisibility',
        foreignBuff: { name: 'Invisibility', effect: 'invisible', duration: 'Concentration, up to 1 hour' },
        latchKey: name => `_activeGreaterInvisibility_${name}`,
        foreignLatchKey: name => `_activeInvisibility_${name}`,
        abilityName: 'Greater Invisibility',
    },
];

const SURVIVING_BUFF = { name: 'Bless', effect: 'bless' };

let consoleSpy;

beforeEach(() => {
    vi.resetAllMocks();
    state.reset();
    // explicit re-seed after resetAllMocks (#1312) — fake impls restored
    getRuntimeValue.mockImplementation((owner, key, campaign) => state.get(owner, key, campaign));
    setRuntimeValue.mockImplementation((owner, key, value, campaign) => state.set(owner, key, value, campaign));
    getActiveBuffs.mockImplementation((owner, campaign) => state.getBuffs(owner, campaign));
    addEntry.mockImplementation(() => Promise.resolve());
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe.each(FAMILIES)('$label removal ($buffName)', ({
    invoke,
    reason,
    remove,
    buff,
    buffName,
    foreignBuff,
    latchKey,
    foreignLatchKey,
    abilityName,
}) => {
    it('unarmed latch short-circuits: no buff read, no writes, no log', () => {
        // latch key simply unset — the real not-armed shape; state stays untouched
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [buff, SURVIVING_BUFF]);
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['invisible', 'blinded']);

        expect(invoke(TARGET, CAMPAIGN)).toBeUndefined();

        expect(getActiveBuffs).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(state.peek(CAMPAIGN, TARGET, 'activeBuffs')).toEqual([buff, SURVIVING_BUFF]);
        expect(state.peek(CAMPAIGN, TARGET, 'activeConditions')).toEqual(['invisible', 'blinded']);
    });

    it('strips own buff + every case-variant of the condition + latch in one exact write budget; near-miss buff, foreign family and foreign target survive', () => {
        // near-miss: lowercase buff name must survive the EXACT-match filter
        const nearMissBuff = { name: buffName.toLowerCase(), effect: 'invisible' };
        state.arm(CAMPAIGN, 'campaign', latchKey(TARGET), 'Alchemist'); // truthy latch, content unused
        state.arm(CAMPAIGN, 'campaign', foreignLatchKey(TARGET), 'Alchemist');
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [buff, foreignBuff, nearMissBuff, SURVIVING_BUFF]);
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['INVISIBLE', 'Invisible', 'invisible', 'blinded']);
        // foreign target fully armed — must survive byte-identical
        state.arm(CAMPAIGN, 'ElfRanger', 'activeBuffs', [buff, foreignBuff]);
        state.arm(CAMPAIGN, 'ElfRanger', 'activeConditions', ['invisible']);
        state.arm(CAMPAIGN, 'campaign', latchKey('ElfRanger'), 'Alchemist');

        invoke(TARGET, CAMPAIGN);

        // full-set write budget: exactly 3 tuples, order pinned, each 4-arg
        // positional (no skipSync 5th arg — asserted by toEqual); nothing else written
        expect(setRuntimeValue.mock.calls).toEqual([
            [TARGET, 'activeBuffs', [foreignBuff, nearMissBuff, SURVIVING_BUFF], CAMPAIGN],
            [TARGET, 'activeConditions', ['blinded'], CAMPAIGN],
            ['campaign', latchKey(TARGET), null, CAMPAIGN],
        ]);
        // committed state
        expect(state.peek(CAMPAIGN, TARGET, 'activeBuffs')).toEqual([foreignBuff, nearMissBuff, SURVIVING_BUFF]);
        expect(state.peek(CAMPAIGN, TARGET, 'activeConditions')).toEqual(['blinded']);
        expect(state.peek(CAMPAIGN, 'campaign', latchKey(TARGET))).toBeNull();
        // foreign-family latch survives (RAW: greater never breaks on invis removal)
        expect(state.peek(CAMPAIGN, 'campaign', foreignLatchKey(TARGET))).toBe('Alchemist');
        // other-target-keep: ElfRanger bytes byte-identical survivors
        expect(state.peek(CAMPAIGN, 'ElfRanger', 'activeBuffs')).toEqual([buff, foreignBuff]);
        expect(state.peek(CAMPAIGN, 'ElfRanger', 'activeConditions')).toEqual(['invisible']);
        expect(state.peek(CAMPAIGN, 'campaign', latchKey('ElfRanger'))).toBe('Alchemist');
        // log: exactly once, exact shape
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: TARGET,
            abilityName,
            description: `${abilityName} ends for ${TARGET}: ${reason}.`,
        });
    });

    it('buff-absent (cloak/naturesVeil armed shape): no activeBuffs write, condition + latch still stripped', () => {
        state.arm(CAMPAIGN, 'campaign', latchKey(TARGET), TARGET);
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [SURVIVING_BUFF]);
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['invisible', 'blinded']);

        invoke(TARGET, CAMPAIGN);

        expect(setRuntimeValue.mock.calls).toEqual([
            [TARGET, 'activeConditions', ['blinded'], CAMPAIGN],
            ['campaign', latchKey(TARGET), null, CAMPAIGN],
        ]);
        expect(state.peek(CAMPAIGN, TARGET, 'activeBuffs')).toEqual([SURVIVING_BUFF]);
    });

    it('condition-absent (no invisible condition): no activeConditions write, buff + latch stripped', () => {
        state.arm(CAMPAIGN, 'campaign', latchKey(TARGET), TARGET);
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [buff, SURVIVING_BUFF]);
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['blinded']);

        invoke(TARGET, CAMPAIGN);

        expect(setRuntimeValue.mock.calls).toEqual([
            [TARGET, 'activeBuffs', [SURVIVING_BUFF], CAMPAIGN],
            ['campaign', latchKey(TARGET), null, CAMPAIGN],
        ]);
        expect(state.peek(CAMPAIGN, TARGET, 'activeConditions')).toEqual(['blinded']);
    });

    it('missing activeConditions (key unset): throws with ZERO writes; repaired retry composes the FULL budget; cleared-latch re-fire is inert', () => {
        state.arm(CAMPAIGN, 'campaign', latchKey(TARGET), TARGET);
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [buff, SURVIVING_BUFF]);
        // activeConditions key intentionally unset — the real missing-array shape

        expect(() => invoke(TARGET, CAMPAIGN)).toThrow('Expected array, got undefined');
        expect(consoleSpy).toHaveBeenCalledWith('[invisibilityService] Missing array:', undefined);
        // validate-first abort (fix#349): the throw PRECEDES every store write —
        // abort = ZERO writes, latch still armed, nothing pre-spent for the retry
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(state.peek(CAMPAIGN, TARGET, 'activeBuffs')).toEqual([buff, SURVIVING_BUFF]);
        expect(state.peek(CAMPAIGN, 'campaign', latchKey(TARGET))).toBe(TARGET);
        expect(addEntry).not.toHaveBeenCalled();

        // GM repairs the store; the direct-call lane (restRules-shortRest.js:449 /
        // restRules-longRest.js:354) retries and composes the FULL removal budget
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['invisible', 'blinded']);
        remove(TARGET, CAMPAIGN, REST_REASON);

        expect(setRuntimeValue.mock.calls).toEqual([
            [TARGET, 'activeBuffs', [SURVIVING_BUFF], CAMPAIGN],
            [TARGET, 'activeConditions', ['blinded'], CAMPAIGN],
            ['campaign', latchKey(TARGET), null, CAMPAIGN],
        ]);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: TARGET,
            abilityName,
            description: `${abilityName} ends for ${TARGET}: ${REST_REASON}.`,
        });

        // latch now null (falsy — the post-clear shape): a re-fire short-circuits
        // with zero new writes
        const budgetAfter = setRuntimeValue.mock.calls.length;
        invoke(TARGET, CAMPAIGN);
        expect(setRuntimeValue.mock.calls).toHaveLength(budgetAfter);
    });

    it('addEntry rejection is swallowed with exact console.error identity; removal bytes still committed', async () => {
        state.arm(CAMPAIGN, 'campaign', latchKey(TARGET), TARGET);
        state.arm(CAMPAIGN, TARGET, 'activeBuffs', [buff]);
        state.arm(CAMPAIGN, TARGET, 'activeConditions', ['invisible']);
        const logError = new Error('log write failed');
        addEntry.mockRejectedValueOnce(logError);

        invoke(TARGET, CAMPAIGN);
        await Promise.resolve(); // flush the service's .catch microtask

        expect(consoleSpy).toHaveBeenCalledWith('[invisibilityService:log-error]', logError);
        expect(state.peek(CAMPAIGN, 'campaign', latchKey(TARGET))).toBeNull();
        expect(state.peek(CAMPAIGN, TARGET, 'activeBuffs')).toEqual([]);
        expect(state.peek(CAMPAIGN, TARGET, 'activeConditions')).toEqual([]);
    });
});