// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// bewitchingMagicHandler — behavioral coverage. CLA-037: Bewitching Magic is an
// unlimited free Misty Step rider; it must NEVER read or write the foreign
// `_Steps_of_the_Fey_freeCastCount` counter. handle() is deterministic over
// mocked getRuntimeValue/getCombatContext/addEntry (the refusal row flows through
// the real refusalLog.js helper into the mocked addEntry). Auto-trigger gating
// (school/slot/casting-time pre-dispatch) is owned by postCastRiderService.test.js
// with executeHandler mocked; the modal lane by StepsOfTheFeyTauntModal.bewitching
// .test.jsx, which delegates payload shape here. No cross-file duplication.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './bewitchingMagicHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const { getRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { addEntry } = await import('../../../ui/logService.js');

const campaignName = 'test-campaign';
const playerName = 'TestWarlock';

const goblinCreature = { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 10 };
const warlockCreature = { name: playerName, type: 'player', currentHp: 20, maxHp: 20 };

function makeAction(overrides = {}) {
    return {
        name: 'Bewitching Magic',
        automation: { type: 'bewitching_magic', casting_time: 'passive' },
        ...overrides,
    };
}

function setupManualAttack(lastAttack) {
    getRuntimeValue.mockImplementation((_name, key) => (key === 'lastAttack' ? lastAttack : null));
    getCombatContext.mockResolvedValue({ creatures: [goblinCreature, warlockCreature] });
}

function stepsCounterReads() {
    return getRuntimeValue.mock.calls.filter(c => String(c[1]).includes('Steps_of_the_Fey'));
}

// Fleet refusal rows (W13=A conversion, fixpass#804): automationType is the
// <feature-slug>_refused token; the machine reason sits in the `reason` field.
function refusalEntries() {
    return addEntry.mock.calls
        .map(c => c[1])
        .filter(e => e && e.automationType === 'bewitching_magic_refused');
}

describe('bewitchingMagicHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('manual lane refuses a non-qualifying lastAttack cast with one fleet refusal row', async () => {
        const cases = [
            { lastAttack: null, reason: 'no_recent_spell', why: 'no qualifying spell cast' },
            { lastAttack: { attackerName: 'Goblin', spellSchool: 'enchantment' }, reason: 'no_recent_spell', why: 'no qualifying spell cast' },
            { lastAttack: { attackerName: playerName, spellSchool: 'evocation' }, reason: 'wrong_spell_school', why: 'evocation' },
            { lastAttack: { attackerName: playerName }, reason: 'wrong_spell_school', why: 'unknown' },
        ];
        for (const { lastAttack, reason, why } of cases) {
            setupManualAttack(lastAttack);
            addEntry.mockClear();

            const result = await handle(makeAction(), { name: playerName }, campaignName, 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('enchantment or illusion');
            const rows = refusalEntries();
            expect(rows).toHaveLength(1);
            expect(rows[0].reason).toBe(reason);
            expect(rows[0].description).toContain(why);
        }
    });

    it('auto lane trusts the action school: qualifying opens the modal without touching the runtime store, non-qualifying refuses', async () => {
        const ok = await handle(makeAction({ autoTrigger: true, school: 'Illusion' }), { name: playerName }, campaignName, 'map');
        expect(ok.type).toBe('modal');
        expect(getRuntimeValue).not.toHaveBeenCalled();

        addEntry.mockClear();
        const refused = await handle(makeAction({ autoTrigger: true, school: 'Transmutation' }), { name: playerName }, campaignName, 'map');
        expect(refused.type).toBe('popup');
        expect(refusalEntries()[0].reason).toBe('wrong_spell_school');
        expect(refusalEntries()[0].description).toContain('not an enchantment or illusion');
    });

    it('resolves the school from spellSchool first, damageSchool as fallback, case-insensitively', async () => {
        // Each case would REFUSE if its resolution path broke (priority, fallback,
        // or case-folding), so a modal return is the discriminating assertion.
        const cases = [
            { attackerName: playerName, spellSchool: 'enchantment', damageSchool: 'evocation' },
            { attackerName: playerName, damageSchool: 'enchantment' },
            { attackerName: playerName, spellSchool: 'ENCHANTMENT' },
        ];
        for (const lastAttack of cases) {
            setupManualAttack(lastAttack);
            const result = await handle(makeAction(), { name: playerName }, campaignName, 'map');
            expect(result.type).toBe('modal');
        }
    });

    it('returns the CLA-037 unlimited modal in both lanes and never touches the Steps of the Fey counter', async () => {
        setupManualAttack({ attackerName: playerName, spellSchool: 'illusion' });

        const manual = await handle(makeAction(), { name: playerName }, campaignName, 'map');
        const auto = await handle(makeAction({ autoTrigger: true, school: 'Enchantment' }), { name: playerName }, campaignName, 'map');

        for (const result of [manual, auto]) {
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('stepsOfTheFeyTaunt');
            expect(result.payload.mode).toBe('bewitchingMagic');
            expect(result.payload.unlimited).toBe(true);
            expect(result.payload.freeCastCountKey).toBeUndefined();
            expect(result.payload.newCount).toBeUndefined();
        }
        expect(stepsCounterReads()).toHaveLength(0);
    });

    it('filters the caster out of eligible targets', async () => {
        setupManualAttack({ attackerName: playerName, spellSchool: 'enchantment' });

        const result = await handle(makeAction(), { name: playerName }, campaignName, 'map');

        expect(result.payload.targets).toHaveLength(1);
        expect(result.payload.targets[0].name).toBe('Goblin');
    });

    it('degrades to an empty target list when combat context is null', async () => {
        setupManualAttack({ attackerName: playerName, spellSchool: 'enchantment' });
        getCombatContext.mockResolvedValue(null);

        const result = await handle(makeAction(), { name: playerName }, campaignName, 'map');

        expect(result.type).toBe('modal');
        expect(result.payload.targets).toEqual([]);
    });
});
