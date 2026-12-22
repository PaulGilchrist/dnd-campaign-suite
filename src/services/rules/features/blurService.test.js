// @maintained-by-ai 2026-12-12
// blurService lane contract — triggerBlur is an ENVELOPE PRODUCER, not a
// miss-chance calculator: the disadvantage mechanic is consumed elsewhere
// (contextBuilder-sync.js te.effect === 'blur lookup, ConditionEffectBadges.jsx,
// rest sweeps, useInitiativeEffects expiry). This file pins what the service
// owns: the case-insensitive name gate, the two storage writes (4-arg
// positional, NO skipSync 5th arg — user-initiated cast, not an SSE echo; the
// campaign targetEffects READ omits campaignName — #1340 exact-envelope
// discipline), the log row (fix#353: ACTUAL cast level — Class A B5-13:
// metaCtx.slotLevel > spell.level, both-nullish is a LOUD refusal, no
// disk-base fabrication), the self-clamp
// (disk range 'Self' on BOTH rulesets — metaCtx.targetName is IGNORED),
// replace semantics, non-array store tolerance, and log-failure swallow.
// Fixtures are disk-derived (#1339) against the Blur disk rows. Siblings:
// invisibilityService/seeInvisibilityService own the REMOVE side of the
// invisibility-adjacent family (no overlap — blur has no removal export);
// spellCastService.noformula-* mocks triggerBlur away (dispatch only).
// te-row slotLevel stamping stays with the SP-11 family (log-truth scope only).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';
import { getEffectDefinition } from '../../combat/conditions/targetEffectDefinitions.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { triggerBlur } from './blurService.js';

const CAMPAIGN = 'TestCampaign';
const MAP = 'testMap';
const CASTER = { name: 'Wizard' };

// Disk-derived fixtures — never hand-transcribed (#1339).
const DISK_BLUR = spells5e.find(s => s.name === 'Blur');
const DISK_BLUR_2024 = spells2024.find(s => s.name === 'Blur');
// Registry-read key: the stamped effect key must come from the registry.
const BLUR_KEY = getEffectDefinition('blur').effect;
// The buff duration literal mirrors the 2024 disk row verbatim.
const BUFF_DURATION = DISK_BLUR_2024.duration;

const buffRow = (target, source = CASTER.name) => ({
    name: 'Blur',
    effect: 'blur',
    duration: BUFF_DURATION,
    source,
});
const teRow = (target, source = CASTER.name) => ({
    target,
    source,
    effect: BLUR_KEY,
    duration: 'concentration',
});

const POPUP = (target) => ({
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Blur',
        automationType: 'blur',
        description: `<b>Blur</b><br/>${target} has <b>Disadvantage on attack rolls against them</b> for 1 minute (concentration). Creatures with Blindsight or Truesight are immune to this effect.`,
    },
});

const LOG_ROW = {
    type: 'spell',
    characterName: CASTER.name,
    targetName: CASTER.name,
    spellName: 'Blur',
    spellLevel: DISK_BLUR.level,
    description: 'Wizard casts Blur on themself. Creatures without Blindsight or Truesight have Disadvantage on attack rolls against them for 1 minute.',
    timestamp: expect.any(Number),
};

// No metaCtx default here — null/undefined must reach the service's
// `metaCtx?.` guard unfiltered (a helper default would make those cases vacuous).
// The default spell carries the disk level: Class A B5-13 — the slot guard
// refuses a level-less row, so the lightweight envelope is disk-faithful.
function emptyStores() {
    getRuntimeValue.mockReturnValue([]);
}

function cast(metaCtx, stats = CASTER, spell = { name: DISK_BLUR.name, level: DISK_BLUR.level }) {
    return triggerBlur(spell, metaCtx, stats, CAMPAIGN, MAP);
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('triggerBlur — name gate', () => {
    // Real-disk near-misses + substring and nameless spells: the exact-match
    // gate rejects with zero side effects.
    it.each([
        ['real spell', { name: 'Fire Bolt' }],
        ['substring, not equal', { name: 'Blur Edge' }],
        ['nameless spell', {}],
    ])('returns null with zero side effects for %s', async (_label, spell) => {
        const result = await cast({}, CASTER, spell);

        expect(result).toBeNull();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('matches "BLUR" case-insensitively and stamps canonical rows', async () => {
        emptyStores();

        const result = await cast({}, CASTER, { name: 'BLUR', level: DISK_BLUR.level });

        expect(result).toEqual(POPUP(CASTER.name));
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, CASTER.name, 'activeBuffs', [buffRow(CASTER.name)], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', [teRow(CASTER.name)], CAMPAIGN);
    });
});

describe('triggerBlur — self cast pins the full write/log/popup envelopes', () => {
    // The three metaCtx shapes all resolve the target to the caster: `{}`
    // exercises the happy path, null/undefined the `metaCtx?.` guard.
    it.each([
        ['empty metaCtx', {}],
        ['null metaCtx', null],
        ['undefined metaCtx', undefined],
    ])('reads both stores, writes buff + targetEffect positionally, logs, returns popup (%s)', async (_label, metaCtx) => {
        emptyStores();

        const result = await cast(metaCtx);

        // READ signatures: buff read is target-scoped with campaign; the
        // campaign targetEffects read omits campaignName (exact arity pin).
        expect(getRuntimeValue).toHaveBeenNthCalledWith(1, CASTER.name, 'activeBuffs', CAMPAIGN);
        expect(getRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects');

        // WRITE signatures: 4-arg positional, no skipSync 5th arg.
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, CASTER.name, 'activeBuffs', [buffRow(CASTER.name)], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', [teRow(CASTER.name)], CAMPAIGN);

        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, LOG_ROW);
        expect(result).toEqual(POPUP(CASTER.name));
    });

    // fix#353 (#1341): disk range 'Self' on BOTH rulesets — a pipeline-carried
    // metaCtx.targetName is CLAMPED; non-caster landing is structurally impossible.
    it('fix#353 self-clamp: metaCtx.targetName is IGNORED — writes, log and popup all resolve the caster', async () => {
        emptyStores();

        const result = await cast({ targetName: 'Fighter' });

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, CASTER.name, 'activeBuffs', [buffRow(CASTER.name)], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', [teRow(CASTER.name)], CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, LOG_ROW);
        expect(result).toEqual(POPUP(CASTER.name));
    });
});

describe('triggerBlur — fix#353 upcast level ladder (log reads the ACTUAL cast level)', () => {
    // Class A B5-13: metaCtx.slotLevel > spell.level; both-nullish is a LOUD
    // refusal (the retired `|| 2` disk-base tail is pinned as refusal below).
    const loggedLevel = async (metaCtx, spell) => {
        emptyStores();
        await cast(metaCtx, CASTER, spell);
        const entry = addEntry.mock.calls[addEntry.mock.calls.length - 1][1];
        return entry.spellLevel;
    };

    it('metaCtx.slotLevel wins over an envelope spell.level', async () => {
        expect(await loggedLevel({ slotLevel: 3 }, { name: DISK_BLUR.name, level: 6 })).toBe(3);
    });

    it('spell.level passes through when metaCtx carries no slotLevel', async () => {
        expect(await loggedLevel({}, { name: DISK_BLUR.name, level: 5 })).toBe(5);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, ZERO writes
    // (the retired `|| 2` tail logged the disk base level for a level-less row).
    it('throws (and logs exact prefix) when slot level is absent everywhere — no disk-base fabrication', async () => {
        emptyStores();
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(cast({}, CASTER, { name: DISK_BLUR.name })).rejects.toThrow('slot level is required for blur');
        expect(spy).toHaveBeenCalledWith('[blurService] triggerBlur: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe('triggerBlur — replace semantics (one Blur row per spell)', () => {
    it('drops every prior Blur buff (any caster) and own-targetEffect rows (any target), preserving all other rows by identity; fix#353: the new row lands on the CASTER even when the pipeline carries metaCtx.targetName', async () => {
        const mageArmor = { name: 'Mage Armor', effect: 'mage_armor', duration: '8 hours', source: CASTER.name };
        const otherCasterBlur = { name: 'Blur', effect: 'blur', duration: BUFF_DURATION, source: 'Sorcerer' };
        getRuntimeValue.mockImplementationOnce(() => [otherCasterBlur, mageArmor]);

        const otherBlur = teRow('OtherTarget', 'Sorcerer');
        const unrelated = { target: 'Fighter', source: 'Druid', effect: 'some_other_effect', duration: '1_hour' };
        // Own stale row on a DIFFERENT target: re-casting moves the caster's Blur —
        // onto the caster (self-clamp), never onto the pipeline targetName.
        getRuntimeValue.mockImplementationOnce(() => [teRow('OldTarget'), otherBlur, unrelated]);

        await cast({ targetName: 'Fighter' });

        const buffs = setRuntimeValue.mock.calls[0][2];
        expect(buffs).toHaveLength(2);
        expect(buffs[0]).toBe(mageArmor); // unrelated buff preserved by identity
        expect(buffs[1]).toEqual(buffRow(CASTER.name)); // other caster's Blur dropped by name

        const tes = setRuntimeValue.mock.calls[1][2];
        expect(tes).toHaveLength(3);
        expect(tes[0]).toBe(otherBlur); // other caster's blur preserved by identity
        expect(tes[1]).toBe(unrelated); // unrelated effect preserved by identity
        expect(tes[2]).toEqual(teRow(CASTER.name)); // own stale OldTarget row replaced, self-clamped
    });
});

describe('triggerBlur — non-array storage is treated as empty', () => {
    // Both rows of the Array.isArray guard: SP-019 clean-change-data null and
    // a wrong-typed value (any non-array takes the identical branch).
    it.each([
        ['null', null],
        ['non-array', 'oops'],
    ])('writes exactly one buff and one targetEffect when both stores hold %s', async (_label, stored) => {
        getRuntimeValue.mockReturnValue(stored);

        const result = await cast({});

        expect(result).toEqual(POPUP(CASTER.name));
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, CASTER.name, 'activeBuffs', [buffRow(CASTER.name)], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', [teRow(CASTER.name)], CAMPAIGN);
    });
});

describe('triggerBlur — log failure is swallowed, not propagated', () => {
    it('still writes state and returns popup when addEntry rejects, logging the exact console.error', async () => {
        emptyStores();
        const err = new Error('log down');
        addEntry.mockRejectedValueOnce(err);
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await cast({});

        expect(result).toEqual(POPUP(CASTER.name));
        expect(setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(spy).toHaveBeenCalledWith('[blur] Error logging:', err);
        spy.mockRestore();
    });
});
