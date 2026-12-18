// @maintained-by-ai 2026-12-18
// Regression pin (fixpass#579 — the #576 audit-dup census's ONE dispatchable
// residual, NEW class "unguarded unmount-first non-idempotent append"):
// useAttackDamageResolution handleAttackRiderOptionSelect — the attack-rider
// options chooser host face (InlineChoiceModals.jsx:133, a plain inline label
// button with NO modal-side latch). UNMOUNT-FIRST: setModalState clears the
// lane BEFORE the _brutalStrike flag awaits + the writeTargetEffectsBucket
// APPENDS, so a same-tick double dispatch re-enters against the stale closure
// and DOUBLE-APPENDS the targetEffects row (double target push / double
// speed-reduction). NOT an addEntry row and NOT the #570 lane's idempotent
// buff-merge nuance — the append is non-idempotent, so the census class stands
// on its own. The lane-keyed module-level WeakSet carrier
// (attackRiderOptionInFlight, keyed on the modalPayload) is the guard: claimed
// synchronously AFTER the validate-before-mutate + BEFORE the first await,
// released in finally on settle (#510-#512 hygiene). HOLDS per #519/#528 —
// no catch leg: the host unmounts before dispatch, so no observable settle
// exists to release against.
// Shape: the hook is invoked as a PLAIN function (the lane's test-home
// convention — useAttackDamageResolution.optionSelect.test.js), so the
// double-press rides the #520-M5 handler-level form: two synchronous
// dispatches against the SAME payload object with the first await hung,
// BEFORE any settle — the same-tick window that raw-dispatchEvent pins on
// DOM-mounted faces (#511/#521; #553 harness nuance: React suppresses
// synthetic clicks on re-rendered/disabled faces, so the deferred-promise
// window is the reachable lane and is pinned honestly here).
// Mutant-discriminating both ways: remove the claim → the second dispatch
// re-appends (test 1 RED, mid-flight pin included); swap the WeakSet for a
// plain boolean ref → the fresh-payload re-arm leg (test 2) RED — a second
// deliberate lane during the first await would be wedged. A finally that
// never releases → test 3 RED.
// Mocks mirror the lane's test-home file verbatim (the proven stub set for
// this hook's unmocked transitive graph — steps/index.js & co.).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

// Direct imports of the hook plus transitive-graph pins (steps/index.js is
// loaded unmocked; these stubs keep its subtree deterministic and side-effect-free).
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(),
    evaluateAutoExpression: vi.fn(),
    hasTwoWeaponFighting: vi.fn(),
}));

// fix#10r spread: un-mocked applyDamage exports stay real for the unmocked
// steps/index.js transitive graph (partial-mock Proxy holes hazard).
vi.mock('../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...(await importOriginal()),
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

// fix#10r spread: automation/index (real, via applyDamage) reads `handle`
// from this module — partial-mock Proxy hole eval-throw (CalmEmotions precedent).
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', async (importOriginal) => ({
    ...(await importOriginal()),
    executeAttackRiderManeuver: vi.fn(),
    applyManeuveringAllyGrant: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const CHAR = 'TestFighter';
const CAMPAIGN = 'test-campaign';
const TARGET = 'Goblin';

// Fresh deps per mount — nothing shared between tests.
function Harness(overrides = {}) {
    const deps = {
        playerStats: { name: CHAR },
        campaignName: CAMPAIGN,
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage: vi.fn(),
        setModalState: vi.fn(),
        setPendingDamage: vi.fn(),
        resumeRef: { current: null },
        ...overrides,
    };
    return { api: useAttackDamageResolution(deps), deps };
}

const brutalStrike = (...options) => ({
    name: 'Brutal Strike',
    automation: { options },
});

// First-listed decoy (lane-home convention): the resolver must match on
// optionName, not position.
const DECOY = { name: 'Decoy First Option', effect: 'unknown_effect' };

// Both append faces the census names: push_15ft (the :733 write) and
// speed_reduction (the :749 write). Test 1 pins the push face; test 2's lane
// B rides the speed_reduction face through the same carrier.
const KNOCK_BACK = { name: 'Knock Back', effect: 'push_15ft' };
const SLOW = { name: 'Slow', effect: 'speed_reduction', value: '10_ft_until_end_of_turn' };

const PUSH_ROW = { target: TARGET, source: CHAR, option: 'Knock Back', effect: 'push', value: 15, duration: 'instant' };
const SLOW_ROW = { target: TARGET, source: CHAR, option: 'Slow', effect: 'speed_reduction', value: '10_ft_until_end_of_turn', duration: 'until_start_of_next_turn' };

// Faithful store (#1517-null-canon — lane-home convention): reads reflect
// exactly what writes minted; unwritten keys stay dark (null on read).
function faithfulStore() {
    const store = new Map();
    getRuntimeValue.mockImplementation((key, prop) => store.get(`${key}:${prop}`) ?? null);
    setRuntimeValue.mockImplementation((key, prop, value) => { store.set(`${key}:${prop}`, value); });
    return store;
}

describe('useAttackDamageResolution - handleAttackRiderOptionSelect in-flight latch', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('a same-tick double dispatch appends the targetEffects row EXACTLY ONCE — the second dispatch stands down, and the claim releases on settle (never wedged)', async () => {
        const payload = {
            maneuver: brutalStrike(DECOY, KNOCK_BACK),
            targetName: TARGET,
            description: 'Test description',
        };
        const store = faithfulStore();
        // Hang the FIRST flag await (_brutalStrikeActive): the dispatch is
        // provably still in flight when the second dispatch lands — and the
        // flag write lands with the settle, not before.
        let settleActive;
        setRuntimeValue.mockImplementationOnce((key, prop, value) => new Promise((resolve) => {
            settleActive = () => { store.set(`${key}:${prop}`, value); resolve(); };
        }));

        const { api, deps } = Harness();

        const first = api.handleAttackRiderOptionSelect('Knock Back', payload);
        // The second entry runs BEFORE the first settles — SAME payload object,
        // the claim holds it out. Mutant (no claim): both dispatches run the
        // unmount-first body and the push_15ft branch appends TWICE (the
        // census class: a double target push).
        const second = api.handleAttackRiderOptionSelect('Knock Back', payload);
        await second; // stands down on the claim — resolves while the first hangs
        // Mid-flight census: the hung dispatch is the only in-flight work —
        // nothing appended yet (no-claim mutant: the second append already
        // landed here, red before the settle).
        expect(store.has('campaign:targetEffects')).toBe(false);

        // Settle the hung flag await; the single dispatch completes.
        settleActive();
        await first;

        // ONE unmount, ONE flag pair, ONE append — byte-exact single row.
        expect(deps.setModalState).toHaveBeenCalledTimes(1);
        expect(deps.setModalState).toHaveBeenCalledWith({ attackRiderOptionsModal: null });
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, CHAR, '_brutalStrikeActive', true, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, CHAR, '_brutalStrikeEffects', ['Knock Back'], CAMPAIGN);
        expect(store.get('campaign:targetEffects')).toEqual([PUSH_ROW]);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Brutal Strike',
            description: 'Test description Goblin pushed 15 feet. Selected: Knock Back.',
        });
    });

    it('a second deliberate lane during the first await is its own key — both commits land (lane-keyed carrier; a plain boolean ref would wedge lane B)', async () => {
        // Lane A: Knock Back (push_15ft face) — hangs at its first flag await.
        // Lane B: Slow (speed_reduction face) — the census's documented
        // reachable second lane: a subsequent attack's maneuver chooser
        // replaces the slot with a FRESH modalPayload while A is mid-flight.
        const payloadA = {
            maneuver: brutalStrike(DECOY, KNOCK_BACK),
            targetName: TARGET,
            description: 'Lane A',
        };
        const payloadB = {
            maneuver: brutalStrike(DECOY, SLOW),
            targetName: TARGET,
            description: 'Lane B',
        };
        const store = faithfulStore();
        let settleA;
        setRuntimeValue.mockImplementationOnce((key, prop, value) => new Promise((resolve) => {
            settleA = () => { store.set(`${key}:${prop}`, value); resolve(); };
        }));

        const { api, deps } = Harness();

        const firstA = api.handleAttackRiderOptionSelect('Knock Back', payloadA);
        // B commits FULLY while A hangs — its own flags + its own append onto
        // the (still empty) bucket. Mutant (plain boolean ref, #561's shape):
        // the ref is still held by A's in-flight dispatch, so B stands down
        // here and its row NEVER lands — a concurrent second use silently
        // dropped. The lane-keyed WeakSet claims B independently.
        await api.handleAttackRiderOptionSelect('Slow', payloadB);

        expect(store.get('campaign:targetEffects')).toEqual([SLOW_ROW]);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Brutal Strike',
            description: "Lane B Goblin's speed reduced by 10 feet. Selected: Slow.",
        });

        // Settle A: it reads the bucket (now holding B's row) and appends —
        // both rows land, in commit order. The carrier never wedged A either.
        settleA();
        await firstA;

        expect(store.get('campaign:targetEffects')).toEqual([SLOW_ROW, PUSH_ROW]);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(2);
        expect(deps.setPopupHtml).toHaveBeenNthCalledWith(2, {
            type: 'automation_info',
            name: 'Brutal Strike',
            description: 'Lane A Goblin pushed 15 feet. Selected: Knock Back.',
        });
    });

    it('the settle releases the claim — a fresh dispatch against the same lane object commits again (never wedged)', async () => {
        const payload = {
            maneuver: brutalStrike(DECOY, KNOCK_BACK),
            targetName: TARGET,
            description: 'Test description',
        };
        const store = faithfulStore();
        const { api, deps } = Harness();

        await api.handleAttackRiderOptionSelect('Knock Back', payload);
        expect(store.get('campaign:targetEffects')).toEqual([PUSH_ROW]);

        // The finally released the claim — the lane is retryable, never wedged
        // (#510-#512 honest-unlatch law). Production builds a FRESH payload
        // per chooser open (free by construction, and the WeakSet never
        // accumulates), so the same-object re-dispatch is the harness device
        // that makes the settle release itself observable — the #570
        // second-test pattern. Mutant (a claim that never releases): the
        // second dispatch stands down and the second row NEVER lands.
        await api.handleAttackRiderOptionSelect('Knock Back', payload);
        expect(store.get('campaign:targetEffects')).toEqual([PUSH_ROW, PUSH_ROW]);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(2);
    });
});