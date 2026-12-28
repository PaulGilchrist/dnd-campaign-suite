// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// Press/write side of the Sanctuary lane. handle() is the automation/index.js
// registry entry for type 'sanctuary' (targetEffects write + expiration anchor,
// manifest-verified live 2026-10-08); endSanctuary() is the self-break removal,
// live at useLoggedDiceRollAttack.js:52, contextBuilder-sync.js:57 and
// spellCastService/execution/index.js:575.
// The WIS-save prompt consumption seam is owned by
// hooks/combat/handlers/handleSanctuarySave.test.js (distinct module, inline
// te lookup — never imports this handler's queries); every other sibling file
// only mocks endSanctuary (call-seam coverage), so this file is the sole
// behavioral coverage of the handler internals.
// isSanctuaryActive / getSanctuaryTarget have no direct production caller
// (re-export only via automation/index.js:635) — one table-driven pin each.
// Breaks at event seams only: rounds: undefined, expireOnCreatureName anchor —
// never a minutes×N clock (no-timers policy; '1 minute' is combat-scoped).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import {
    handle,
    isSanctuaryActive,
    endSanctuary,
    getSanctuaryTarget,
} from './sanctuaryHandler.js';

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const casterName = 'Cleric1';
const targetName = 'Rogue1';

function makeAction(automation = {}, metaCtx = {}) {
    return {
        name: 'Sanctuary',
        automation: { type: 'sanctuary', ...automation },
        metaCtx,
    };
}

const cast = (saveDc) => handle(
    makeAction({}, { targetName }),
    { name: casterName, spellAbilities: { saveDc } },
    campaignName,
    null,
);

// The setRuntimeValue('campaign', 'targetEffects', ...) write, or undefined.
const effectWrite = () =>
    setRuntimeValue.mock.calls.findLast(c => c[0] === 'campaign' && c[1] === 'targetEffects');

afterEach(() => {
    vi.restoreAllMocks();
});

// ─── handle ───

describe('sanctuaryHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('writes the sanctuary targetEffect with the exact runtime call shape', async () => {
        getRuntimeValue.mockReturnValue([]);

        await cast(13);

        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
        // 4-arg write: ('campaign', 'targetEffects', list, campaignName).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
            target: targetName,
            effect: 'sanctuary',
            source: casterName,
            duration: '1 minute',
            saveDc: 13,
        }], campaignName);
    });

    it('refuses the cast with a loud error popup and ZERO targetEffects writes when spellAbilities.saveDc is missing (Class A, gated item 2)', async () => {
        getRuntimeValue.mockReturnValue([]);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(makeAction({}, { targetName }), { name: casterName, proficiency: 3 }, campaignName, null);

        // The retired `|| 8 + (proficiency || 2)` default FABRICATED 8 + 3 = 11
        // onto a corrupt row — the builder caches spellAbilities.saveDc for
        // EVERY spellcaster, so absence is corrupt-only → loud refusal popup,
        // ZERO targetEffects writes (no fabricated-DC stamp ever lands).
        expect(errorSpy).toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Cast refused');
    });

    it('replaces the caster\'s own row in place; pushes alongside other casters\' rows', async () => {
        // Replace leg: same target+source → in-place swap, neighbour untouched.
        getRuntimeValue.mockReturnValue([
            { target: targetName, effect: 'sanctuary', source: 'Cleric2', duration: '1 minute', saveDc: 12 },
            { target: targetName, effect: 'sanctuary', source: casterName, duration: '1 minute', saveDc: 10 },
        ]);
        await cast(15);
        const replaced = effectWrite()[2];
        expect(replaced).toHaveLength(2);
        expect(replaced[0].source).toBe('Cleric2');
        expect(replaced[0].saveDc).toBe(12);
        expect(replaced[1].source).toBe(casterName);
        expect(replaced[1].saveDc).toBe(15);

        // Push leg: same target, different source → appended, never replaced
        // (isolates the source leg of the replace-key).
        getRuntimeValue.mockReturnValue([
            { target: targetName, effect: 'sanctuary', source: 'Cleric2', duration: '1 minute', saveDc: 12 },
        ]);
        await cast(15);
        const pushed = effectWrite()[2];
        expect(pushed).toHaveLength(2);
        expect(pushed[1].source).toBe(casterName);
        expect(pushed[1].saveDc).toBe(15);
    });

    it('returns popup with exact automation_info contract and mechanics description', async () => {
        getRuntimeValue.mockReturnValue([]);

        const result = await cast(13);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Sanctuary');
        expect(result.payload.targetName).toBe(targetName);
        expect(result.payload.automationType).toBe('sanctuary');
        expect(result.payload.description).toBe(
            'Sanctuary activated on Rogue1 — creatures targeting Rogue1 with attacks or damaging spells must succeed on a WIS save or lose the attack/spell. Spell ends if Rogue1 attacks, casts a spell, or deals damage.'
        );
    });

    it('resolves targetName from metaCtx, falling back to Unknown', async () => {
        getRuntimeValue.mockReturnValue([]);

        const named = await handle(makeAction({}, { targetName: 'Barbarian1' }), { name: casterName, spellAbilities: { saveDc: 13 } }, campaignName, null);
        expect(named.payload.targetName).toBe('Barbarian1');
        expect(named.payload.description).toContain('Barbarian1');

        const fallback = await handle(makeAction(), { name: casterName, spellAbilities: { saveDc: 13 } }, campaignName, null);
        expect(fallback.payload.targetName).toBe('Unknown');
        expect(effectWrite()[2][0].target).toBe('Unknown');
    });

    it('logs an ability_use entry with the exact cast description', async () => {
        getRuntimeValue.mockReturnValue([]);

        await cast(13);

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Sanctuary',
            description: 'Cleric1 casts Sanctuary on Rogue1. Creatures targeting Rogue1 with attacks or damaging spells must succeed on a WIS save or lose the attack/spell.',
            timestamp: expect.any(Number),
        }));
    });

    it('anchors expiration on the warded target with no round clock', async () => {
        getRuntimeValue.mockReturnValue([]);

        await cast(13);

        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: casterName,
            targetName,
            effects: [{ type: 'remove_target_effect', effectKey: 'sanctuary', source: casterName }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: targetName,
        });
    });
});

// ─── isSanctuaryActive ───
// Public API surface (re-exported via automation/index.js); no direct
// production caller — one table-driven pin for the target+effect+source
// predicate.

describe('isSanctuaryActive', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('is true only when target+effect+source all match; false otherwise', () => {
        const cases = [
            [[{ target: 'Goblin', effect: 'faerie_fire', source: casterName },
              { target: targetName, effect: 'sanctuary', source: casterName },
              { target: targetName, effect: 'bless', source: casterName }], true],
            [[{ target: 'Goblin', effect: 'sanctuary', source: casterName }], false],           // wrong target
            [[{ target: targetName, effect: 'sanctuary', source: 'Cleric2' }], false],          // wrong source
            [[{ target: targetName, effect: 'shield', source: casterName }], false],            // wrong effect
            [[], false],
            [null, false],
        ];
        for (const [store, expected] of cases) {
            getRuntimeValue.mockReturnValue(store);
            expect(isSanctuaryActive(targetName, casterName, campaignName)).toBe(expected);
        }
    });
});

// ─── endSanctuary ───

describe('endSanctuary', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('filters exactly the matching target+effect+source triple before writing (filter-first)', () => {
        getRuntimeValue.mockReturnValue([
            { target: targetName, effect: 'sanctuary', source: casterName },
            { target: targetName, effect: 'sanctuary', source: 'Cleric2' },
            { target: targetName, effect: 'bless', source: 'Cleric2' },
            { target: 'Goblin', effect: 'faerie_fire', source: casterName },
        ]);

        endSanctuary(casterName, targetName, campaignName, 'Target attacked');

        const written = effectWrite()[2];
        expect(written).toHaveLength(3);
        expect(written.some(te => te.effect === 'sanctuary' && te.source === casterName)).toBe(false);
        expect(written.some(te => te.effect === 'sanctuary' && te.source === 'Cleric2')).toBe(true);
        expect(written.some(te => te.effect === 'bless')).toBe(true);
        expect(written.some(te => te.effect === 'faerie_fire')).toBe(true);
    });

    it('returns null and writes nothing when there is no match', () => {
        for (const store of [null, [], [{ target: 'Goblin', effect: 'sanctuary', source: 'Cleric2' }]]) {
            getRuntimeValue.mockReturnValue(store);
            expect(endSanctuary(casterName, targetName, campaignName, 'test')).toBeNull();
        }
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('on a match: popup contract, condition-removed log with the break reason, and drain-to-evict write', () => {
        getRuntimeValue.mockReturnValue([
            { target: targetName, effect: 'sanctuary', source: casterName },
        ]);

        const result = endSanctuary(casterName, targetName, campaignName, 'Target attacked');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Sanctuary');
        expect(result.payload.targetName).toBe(targetName);
        expect(result.payload.description).toBe('Rogue1 is no longer warded by Sanctuary. Target attacked');

        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Sanctuary',
            reason: 'Sanctuary ended',
            note: 'Target attacked',
            timestamp: expect.any(Number),
        }));

        // drain-to-evict: the last sanctuary row DELETEs the campaign key —
        // the emptied bucket is never POSTed as [] (branch unit-covered in
        // targetEffectsBucket.test.js; pinned here as handler→bucket integration).
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(effectWrite()).toBeUndefined();
    });
});

// ─── getSanctuaryTarget ───
// Public API surface (re-exported via automation/index.js); no direct
// production caller — one table-driven pin for the caster's first target.

describe('getSanctuaryTarget', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns the caster\'s first sanctuary target among noise; null otherwise', () => {
        const cases = [
            [[{ target: 'Goblin', effect: 'faerie_fire', source: casterName },
              { target: targetName, effect: 'sanctuary', source: casterName },
              { target: 'Orc', effect: 'sanctuary', source: casterName }], targetName],
            [null, null],
            [[], null],
            [[{ target: targetName, effect: 'shield', source: casterName }], null],       // wrong effect
            [[{ target: targetName, effect: 'sanctuary', source: 'Cleric2' }], null],     // wrong caster
        ];
        for (const [store, expected] of cases) {
            getRuntimeValue.mockReturnValue(store);
            expect(getSanctuaryTarget(casterName, campaignName)).toBe(expected);
        }
    });
});