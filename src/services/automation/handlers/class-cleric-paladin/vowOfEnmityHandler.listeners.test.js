// @maintained-by-ai 2026-11-26
// Deterministic: mocks the runtime-state, combat-context, and log seams at
// module boundaries; vi.resetModules per test gives each test a fresh module
// instance (fresh listener registry + fresh spy attachments). Listener
// lifecycle is FIXED (bug run2#1793): setupVowTransferListener REPLACES the
// prior listener on re-cast (no stacking) and each listener REMOVES ITSELF
// once the vow clears (no post-clear churn) — this lane pins the subscribe
// contract, the replace-on-recast census, one write-set per dispatch, and the
// self-removal. Listener assertions use full-shape ordered mock.calls censuses
// so any double-dispatch or extra write fails. Also pins the level/maxCharges/
// HP field-shape fallbacks shared by handle() and applyTargetChoice().
// Sibling lanes: vowOfEnmityHandler.test.js owns handle() entry;
// vowOfEnmityHandler.applyTargetChoice.test.js owns applyTargetChoice.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

const campaignName = 'test-campaign';

const vowBuff = { name: 'Vow of Enmity', effect: 'vow_of_enmity', duration: '1_minute', source: 'Paladin1' };
const blessBuff = { name: 'Bless', effect: 'bless', source: 'Cleric1' };
const markedBuff = { name: "Hunter's Mark", effect: 'hunters_mark', source: 'Ranger1' };

// The exact buff object activateVowOfEnmity() appends to the target store.
const activationBuff = {
    name: 'Vow of Enmity',
    effect: 'vow_of_enmity',
    duration: '1_minute',
    source: 'Paladin1',
};

// Imported fresh per test (see beforeEach) so spies attach to the same
// module instances the reloaded handler resolves.
let handle;
let applyTargetChoice;
let addEntry;
let runtimeState;
let damageUtils;
let state;

function makePlayerStats(overrides = {}) {
    return {
        name: 'Paladin1',
        level: 7,
        // Disk-shaped CD authorship (fixpass#1259): the retired terminal-2 no
        // longer fabricates a max — the fixture authors what disk data authors.
        class: {
            class_levels: [
                { level: 1 }, { level: 2 }, { level: 3 }, { level: 4 },
                { level: 5 }, { level: 6 }, { level: 7, channel_divinity: 2 },
            ],
        },
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Vow of Enmity',
        automation: { type: 'vow_of_enmity', ...overrides.automation },
        ...(overrides.name ? { name: overrides.name } : {}),
    };
}

// Fresh router state + spies. Per-name keyed entries win over plain-key
// fallbacks so attacker and target can hold different activeBuffs.
function setupRuntime(initial = {}) {
    state = { ...initial };
    vi.spyOn(runtimeState, 'getRuntimeValue').mockImplementation((targetName, key) => {
        const k = `${targetName}:${key}:${campaignName}`;
        if (k in state) return state[k];
        return key in state ? state[key] : null;
    });
    vi.spyOn(runtimeState, 'setRuntimeValue').mockImplementation(async (targetName, key, value) => {
        state[`${targetName}:${key}:${campaignName}`] = value;
        state[key] = value;
    });
    return state;
}

function mockCombat(context, target) {
    vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue(context);
    if (target !== undefined) {
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue(target);
    }
}

// Fire the event the combat summary dispatches when HP changes, then let the
// async listener settle.
async function dispatchSummaryUpdate() {
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    await new Promise(resolve => setTimeout(resolve, 50));
}

beforeEach(async () => {
    // Fresh module instance per test: fresh vowTransferListeners registry and
    // fresh spy attachments. Listeners from activation-only tests remain
    // attached to the persistent jsdom window but resolve against the prior
    // module's restored real seams (getCombatContext fails leniently to null),
    // so they never touch this test's census spies.
    vi.resetModules();
    vi.restoreAllMocks();
    ({ handle, applyTargetChoice } = await import('./vowOfEnmityHandler.js'));
    runtimeState = await import('../../../../hooks/runtime/useRuntimeState.js');
    damageUtils = await import('../../../rules/combat/damageUtils.js');
    ({ addEntry } = await import('../../../ui/logService.js'));
    addEntry.mockResolvedValue({});
    addEntry.mockClear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

// ─── Fallbacks shared by handle() and applyTargetChoice() ───

describe('vowOfEnmityHandler fallbacks', () => {

    it('handle: level undefined with empty class_levels → no level match → refuses loudly with zero writes, never a fabricated 2 (B5-13, fixpass#1259)', async () => {
        setupRuntime(); // no stored charges → currentCharges = maxCharges = 0 (absent authorship)
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const ps = { name: 'Paladin1', level: undefined, class: { class_levels: [] } };
            const result = await handle(makeAction(), ps, campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Vow of Enmity',
                    automationType: 'vow_of_enmity',
                    description: 'No Channel Divinity charges remaining.',
                    automation: { type: 'vow_of_enmity' },
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[vowOfEnmity] Refusing Channel Divinity max — class row authors no channel_divinity charges:',
                'Paladin1', undefined,
            );
            // The retired terminal 2 fabricated an activation + spend here; the
            // honest absence halts before ANY write.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // W13=A: the honest absence rides the standard exhaustion refusal row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'vow_of_enmity_refused',
                reason: 'no_channel_divinity_charges',
            }));
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('applyTargetChoice: stored charges null → maxCharges from channel_divinity', async () => {
        setupRuntime();

        const ps = makePlayerStats({
            level: 3,
            class: { class_levels: [{ level: 3, channel_divinity: 3 }] },
        });
        const result = await applyTargetChoice(makeAction(), ps, campaignName, 'Orc');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'Vow of Enmity activated against Orc. (2 Channel Divinity charges remaining).',
        );
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'channelDivinityCharges', 2, campaignName],
            ['Paladin1', 'vowOfEnmityTarget', 'Orc', campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', true, campaignName],
            ['Orc', 'activeBuffs', [activationBuff], campaignName],
        ]);
    });

    it('free reactivation for every defeated-HP shape with ZERO charge writes', async () => {
        // Branches of `currentHp ?? hit_points?.current ?? 0` in
        // resolveVowReactivation plus the same-target-name description arm.
        setupRuntime({ vowOfEnmityTarget: 'Goblin', vowOfEnmityCostPaid: true, activeBuffs: [] });
        mockCombat(
            { creatures: [{ name: 'Goblin', hit_points: { current: 0 } }, { name: 'Orc', currentHp: 10 }] },
            { name: 'Orc' },
        );
        const viaHitPoints = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(viaHitPoints.payload.description).toBe(
            'Vow of Enmity reactivated against Orc. Transferred from Goblin. Previous target defeated — no Channel Divinity cost.',
        );

        setupRuntime({ vowOfEnmityTarget: 'Goblin', vowOfEnmityCostPaid: true, activeBuffs: [] });
        mockCombat(
            { creatures: [{ name: 'Goblin' }, { name: 'Orc', currentHp: 10 }] },
            { name: 'Orc' },
        );
        const viaFallback = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(viaFallback.payload.description).toBe(
            'Vow of Enmity reactivated against Orc. Transferred from Goblin. Previous target defeated — no Channel Divinity cost.',
        );

        // Same target name: no "Transferred" clause at all.
        setupRuntime({ vowOfEnmityTarget: 'Goblin', vowOfEnmityCostPaid: true, activeBuffs: [] });
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 0 }] }, { name: 'Goblin' });
        const sameTarget = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(sameTarget.payload.description).toBe(
            'Vow of Enmity reactivated against Goblin. Previous target defeated — no Channel Divinity cost.',
        );

        // Zero-write census across all three free reactivations.
        expect(runtimeState.setRuntimeValue.mock.calls.every(c => c[1] !== 'channelDivinityCharges')).toBe(true);
    });

    it('cost message: plural, singular, and depleted charge counts', async () => {
        setupRuntime({ channelDivinityCharges: 3, activeBuffs: [] });
        mockCombat({ creatures: [{ name: 'Goblin' }] }, { name: 'Goblin' });
        const plural = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(plural.payload.description).toBe(
            'Vow of Enmity activated against Goblin. (2 Channel Divinity charges remaining).',
        );

        setupRuntime({ channelDivinityCharges: 2, activeBuffs: [] });
        const singular = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(singular.payload.description).toBe(
            'Vow of Enmity activated against Goblin. (1 Channel Divinity charge remaining).',
        );

        setupRuntime({ channelDivinityCharges: 1, activeBuffs: [] });
        const depleted = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(depleted.payload.description).toBe(
            'Vow of Enmity activated against Goblin. (Channel Divinity depleted).',
        );
    });

    it('logs error to console when addEntry rejects (activation still succeeds)', async () => {
        setupRuntime({ channelDivinityCharges: 2, activeBuffs: [] });
        mockCombat({ creatures: [{ name: 'Goblin' }] }, { name: 'Goblin' });
        addEntry.mockRejectedValue(new Error('log failed'));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(
            '[vowOfEnmity] Error logging:',
            expect.any(Error),
        );
    });
});

// ─── setupVowTransferListener ───

describe('vowOfEnmityHandler setupVowTransferListener', () => {

    // Activate a vow against Goblin so the listener is registered, then wipe
    // the activation writes so post-dispatch census assertions see only the
    // listener's writes.
    async function registerVow(initial = {}) {
        const state = setupRuntime({ channelDivinityCharges: 1, ...initial });
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 5 }] }, { name: 'Goblin' });
        await handle(makeAction(), makePlayerStats(), campaignName);
        runtimeState.setRuntimeValue.mockClear();
        // fix#354(b): expose the store so arms can corrupt it post-activation.
        return state;
    }

    it('activation subscribes exactly one combat-summary-updated window listener', async () => {
        // Subscribe contract: one activation adds exactly one listener.
        // The re-cast test below pins replacement (no stacking).
        setupRuntime({ channelDivinityCharges: 2, activeBuffs: [] });
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 5 }] }, { name: 'Goblin' });
        const addSpy = vi.spyOn(window, 'addEventListener');

        await handle(makeAction(), makePlayerStats(), campaignName);

        expect(addSpy).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith('combat-summary-updated', expect.any(Function));
    });

    it('re-cast replaces the prior listener instead of stacking: one live listener, one clear write-set', async () => {
        // Fixed lifecycle (bug run2#1793): pre-fix every activation stacked
        // another permanent listener, so one dispatch re-ran the whole clear
        // write-set per stacked listener. The add/remove census pins the
        // replace; the both-targets-dead dispatch census proves only ONE
        // listener survives (stacked listeners would double the writes).
        setupRuntime({
            channelDivinityCharges: 2,
            'Paladin1:activeBuffs:test-campaign': [],
            'Goblin:activeBuffs:test-campaign': [],
            'Orc:activeBuffs:test-campaign': [],
        });
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 5 }] }, { name: 'Goblin' });
        const addSpy = vi.spyOn(window, 'addEventListener');
        const removeSpy = vi.spyOn(window, 'removeEventListener');

        await handle(makeAction(), makePlayerStats(), campaignName);
        expect(addSpy).toHaveBeenCalledTimes(1);
        expect(removeSpy).not.toHaveBeenCalled();

        // Second activation transfers the vow to Orc: the Goblin listener
        // must be detached, not stacked beneath the new one.
        mockCombat(
            { creatures: [{ name: 'Goblin', currentHp: 5 }, { name: 'Orc', currentHp: 10 }] },
            { name: 'Orc' },
        );
        await handle(makeAction(), makePlayerStats(), campaignName);
        expect(addSpy).toHaveBeenCalledTimes(2);
        expect(removeSpy).toHaveBeenCalledTimes(1);
        expect(removeSpy).toHaveBeenCalledWith('combat-summary-updated', addSpy.mock.calls[0][1]);

        runtimeState.setRuntimeValue.mockClear();
        // Both targets at 0 HP: only the live (Orc) listener fires — exactly
        // one clear write-set, no Goblin leg.
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 0 }, { name: 'Orc', currentHp: 0 }] });
        await dispatchSummaryUpdate();

        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
            ['Paladin1', 'activeBuffs', [], campaignName],
            ['Orc', 'activeBuffs', [], campaignName],
        ]);
    });

    it('clears vow and filters vow_of_enmity from attacker and target buffs, preserving unrelated buffs', async () => {
        // fix#354(b) sites 3+4 valid-arms: validate-first keeps filter+write
        // VERBATIM. Full ordered census — one write-set per dispatch.
        await registerVow({
            'Paladin1:activeBuffs:test-campaign': [vowBuff, blessBuff],
            'Goblin:activeBuffs:test-campaign': [markedBuff],
        });

        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 0 }] });
        await dispatchSummaryUpdate();

        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
            ['Paladin1', 'activeBuffs', [blessBuff], campaignName],
            ['Goblin', 'activeBuffs', [markedBuff], campaignName],
        ]);
    });

    it('clears ONCE then self-removes: hit_points.current shape fires a single clear set; later dispatches write nothing', async () => {
        // Pins the listener's `currentHp ?? hit_points?.current ?? 0` fallback
        // chain (middle arm here) AND its lifecycle: after the clear legs run
        // the listener detaches itself, so later SSE dispatches while the
        // ex-target sits at 0 HP are silent. Pre-fix (no removal handle) each
        // later dispatch re-ran the full clear write-set — the churn defect.
        const addSpy = vi.spyOn(window, 'addEventListener');
        const removeSpy = vi.spyOn(window, 'removeEventListener');
        await registerVow({ 'Paladin1:activeBuffs:test-campaign': [vowBuff] });
        const expectedWrites = [
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
            ['Paladin1', 'activeBuffs', [], campaignName],
            ['Goblin', 'activeBuffs', [], campaignName],
        ];

        mockCombat({ creatures: [{ name: 'Goblin', hit_points: { current: 0 } }] });
        await dispatchSummaryUpdate();
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual(expectedWrites);
        expect(removeSpy).toHaveBeenCalledWith('combat-summary-updated', addSpy.mock.calls[0][1]);

        // Listener is gone: the missing-HP shape (which reads as 0 HP via the
        // final `?? 0` arm) no longer re-runs the clear legs.
        runtimeState.setRuntimeValue.mockClear();
        mockCombat({ creatures: [{ name: 'Goblin' }] });
        await dispatchSummaryUpdate();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('a fresh registration re-arms after self-removal: missing-HP shape (final ?? 0 arm) clears exactly once', async () => {
        // The final `?? 0` arm of the HP fallback chain: a target present in
        // combat with no HP fields reads as 0 HP. Also proves the post-clear
        // detach does not poison re-activation — the new vow gets a new
        // listener and fires exactly one clear set.
        setupRuntime({ channelDivinityCharges: 2, 'Paladin1:activeBuffs:test-campaign': [vowBuff] });
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 5 }] }, { name: 'Goblin' });
        await handle(makeAction(), makePlayerStats(), campaignName);
        runtimeState.setRuntimeValue.mockClear();

        mockCombat({ creatures: [{ name: 'Goblin' }] });
        await dispatchSummaryUpdate();

        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
            ['Paladin1', 'activeBuffs', [], campaignName],
            ['Goblin', 'activeBuffs', [], campaignName],
        ]);
    });

    it('FLIPPED #1348 (fix#354(b) sites 3+4/4): missing activeBuffs stores are LOUD-refused with ZERO writes — no more tolerant-clobber []', async () => {
        // Pre-fix pinned quirk: the two listener legs coerced invalid stores
        // (`Array.isArray(x) ? x : []` leg 1, `|| []` leg 2) and WROTE [] over
        // them — clobbering concurrent writes and churning no-ops (fix#170
        // census, fix#337S stamp ledger :1817). Validate-first idiom per
        // invisibilityService.js:20-35 (fix#349(a)) + fix#352: invalid store ->
        // console.error naming the data defect, store untouched.
        // Stores are corrupted AFTER registerVow: handle()'s activation leg
        // re-stamps the target's activeBuffs, pre-corruption fixtures die.
        const state = await registerVow();
        state['Paladin1:activeBuffs:test-campaign'] = null;
        state['Goblin:activeBuffs:test-campaign'] = null;

        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 0 }] });
        await dispatchSummaryUpdate();

        expect(consoleSpy).toHaveBeenCalledTimes(2);
        expect(consoleSpy).toHaveBeenCalledWith(
            '[vowOfEnmity] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:',
            'Paladin1', null,
        );
        expect(consoleSpy).toHaveBeenCalledWith(
            '[vowOfEnmity] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:',
            'Goblin', null,
        );
        // Full census: only the vow-completes-on-death latch clears land; both
        // activeBuffs legs wrote nothing.
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
        ]);
    });

    it('non-array truthy attacker store never blocks the valid target clear (per-leg independent guards, fix#354(b))', async () => {
        await registerVow({
            'Paladin1:activeBuffs:test-campaign': 'corrupt',
            'Goblin:activeBuffs:test-campaign': [vowBuff, markedBuff],
        });

        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 0 }] });
        await dispatchSummaryUpdate();

        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(
            '[vowOfEnmity] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:',
            'Paladin1', 'corrupt',
        );
        // Full census: refused attacker leg absent, valid leg rewrites verbatim
        // (vow markers stripped, foreign buff kept) in source order.
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
            ['Paladin1', 'vowOfEnmityTarget', null, campaignName],
            ['Paladin1', 'vowOfEnmityCostPaid', null, campaignName],
            ['Goblin', 'activeBuffs', [markedBuff], campaignName],
        ]);
    });

    it('does nothing when combat context is null', async () => {
        await registerVow();

        mockCombat(null);
        await dispatchSummaryUpdate();

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('does nothing while target is alive or absent from combat', async () => {
        await registerVow();

        mockCombat({ creatures: [{ name: 'Orc', currentHp: 10 }] });
        await dispatchSummaryUpdate();

        mockCombat({ creatures: [{ name: 'Goblin', currentHp: 3 }] });
        await dispatchSummaryUpdate();

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
});
