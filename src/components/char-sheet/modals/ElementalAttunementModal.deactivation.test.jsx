// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — ACTIVATION COMMIT lane (deactivation payload; fixpass#1058
 * flip: the seam moved from the fabricated results-face Close to the book-true Activate).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): the shipped modal stamped the
 * attunement flags only AFTER a fabricated area-manifestation resolved (element picker →
 * saves → damage → results → Close). The book-true Elemental Attunement (PHB 2024,
 * Warrior of the Elements, pp. 106-107) is a SELF-IMBUE: Activate spends 1 Focus Point and
 * stamps the state directly — no phases, no targets, no saves. The DEAD
 * elementalAttunementElement stamp is gone (the book commits to no element at activation —
 * Elemental Strikes choose the damage type per hit), and with it its clear-list row.
 *
 * This lane owns: the activation commit — the exact live-store writes (the 1-FP spend +
 * the active flag), the ONE merged CLA-113 expiration payload (§39 — sequential clocks
 * race; a single addExpiration carries every epitome/stride key), spend/flag-before-clock
 * write ORDER through the live store, the single expiration log entry, backdrop inertness
 * of the activation face, and the exactly-once double-tap contract (the FIXED double-fire
 * defect discipline carries over from the retired results-face).
 *
 * Round-seam semantics (owner duration law, 2026-11-29 Q1 ruling): the arm is a
 * FINITE 100-round clock (10 minutes at 1 round = 6 seconds) carrying the
 * 'combat' sweep class — it matures at a round seam (expireStaleEffects) OR
 * drains EARLIER at a sweep seam (roller's initiative roll, short/long rest),
 * whichever hits first. There is no setTimeout anywhere on this seam.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (anti-vacuous): writes land, reads reflect, so the
//    spend→flag→arm ordering and the inertness contracts are checked against
//    state that actually exists, not static null-returning mocks. ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
    };
});

// Recorder for addExpiration: keeps the component's OWN args object — no shape
// mirroring of expirationQueue's entry builder, so nothing here can drift from prod.
vi.mock('../../../services/rules/effects/expirations.js', () => {
    const arms = [];
    return {
        arms,
        KEY: 'pendingExpirations',
        addExpiration: vi.fn(arm => { arms.push(arm); }),
    };
});

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as logService from '../../../services/ui/logService.js';

const { cells } = runtime;
const { arms } = expirations;

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row (public/data/2024/classes.json Elemental Attunement):
// handleActivate parses automation.duration into the owner-law clock.
const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>',
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

// Seed the stored Focus Points bucket (5 stored → the commit spends exactly 1) and
// drive the ONE synchronous commit seam.
function activateSeeded(props = {}, fp = 5) {
    cells.set(`${PLAYER}|focusPoints`, fp);
    const utils = render(<ElementalAttunementModal {...makeProps(props)} />);
    fireEvent.click(utils.getByRole('button', { name: 'Activate' }));
    return utils;
}

// House rule: mockReset (not clearAllMocks) + re-arm defaults; live cells wiped per test.
afterEach(() => {
    cleanup();
    cells.clear();
    arms.length = 0;
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    expirations.addExpiration.mockReset().mockImplementation(arm => { arms.push(arm); });
    logService.addEntry.mockReset().mockResolvedValue(undefined);
});

// ── Tests ──

describe('ElementalAttunementModal — activation commit (Activate)', () => {

    it('Activate commits ONE expiration carrying the exact CLA-113 clear-list payload — the DEAD element clear row is gone (fixpass#1058)', () => {
        activateSeeded();

        // ONE clock (§39); target/attacker both the owner.
        expect(arms).toHaveLength(1);
        expect(arms[0]).toEqual({
            attackerName: PLAYER,
            targetName: PLAYER,
            campaignName: CAMPAIGN,
            // Strongest-form raw-arg capture (Q1 ruling): the modal derives the
            // arm off the disk-true automation row through clauseDurationClock
            // — FINITE 100 rounds + 'combat' class; NO expireOnCreatureName key
            // (the next-turn creature-anchor is RETIRED — never pair the marker
            // with an Infinity/anchor hold).
            rounds: 100,
            until: 'combat',
            // Ordered clear-list: the active-flag clear + Stride buff, then the
            // CLA-113 epitome/stride leak closures. Exact depth AND byte shape —
            // nothing extra, nothing reordered. The book-true attunement stamps NO
            // element, so there is NO elementalAttunementElement clear (one canonical
            // shape — the no-legacy law).
            effects: [
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'elementalAttunementActive' },
                { type: 'remove_active_buff', buffName: 'Stride of the Elements' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'elementalEpitomeActive' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'epitomeResistanceType' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'epitomeEmpoweredUsedRound' },
                { type: 'remove_active_buff', buffName: 'Elemental Epitome' },
                { type: 'remove_active_buff', buffName: 'Destructive Stride' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'destructiveStrideActive' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: 'destructiveStrideDamageType' },
                { type: 'clear_runtime_value', creatureName: PLAYER, key: '_Destructive_Stride_usedRound' },
            ],
        });
    });

    it('the spend + flag go live in the store BEFORE the clock is armed, and exactly ONE expiration log rides the commit', () => {
        activateSeeded();

        // Exact full four-arg writes through the store: the 1-FP spend (5 → 4) and
        // the active flag. The DEAD element stamp is NEVER written (the retired lane
        // wrote elementalAttunementElement 'Fire' — the book commits to no element).
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'focusPoints', 4, CAMPAIGN);
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        expect(runtime.setRuntimeValue).not.toHaveBeenCalledWith(PLAYER, 'elementalAttunementElement', expect.anything(), CAMPAIGN);
        expect(cells.get(`${PLAYER}|focusPoints`)).toBe(4);
        expect(cells.get(`${PLAYER}|elementalAttunementActive`)).toBe(true);
        expect(cells.has(`${PLAYER}|elementalAttunementElement`)).toBe(false);

        // §39 ordering through the live store: both writes precede the arm, so the
        // clock never expires against state that was never set.
        const writeOrders = runtime.setRuntimeValue.mock.invocationCallOrder;
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(expirations.addExpiration.mock.invocationCallOrder[0]).toBeGreaterThan(Math.max(...writeOrders));

        // Expiration log: exactly ONE ability_use entry, full payload exact (text
        // VARIANTS per custom action names → owned by .summary.test.jsx). The element
        // suffix is GONE (the retired face printed "Elemental Attunement (Fire)").
        const expirationLogs = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(expirationLogs).toEqual([[CAMPAIGN, {
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
            description: 'Monk1\'s <strong>Elemental Attunement</strong> lasts 10 minutes.',
        }]]);
    });

    it('the activation face has no backdrop dismissal — a backdrop click commits nothing; Activate is the only commit exit', () => {
        cells.set(`${PLAYER}|focusPoints`, 5);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        // Same idiom as the base lane's guard: click the .sp-overlay backdrop itself.
        // The activation face wires NO dismiss handler on the overlay or the modal.
        fireEvent.click(document.querySelector('.sp-overlay'));

        expect(props.onClose).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(arms).toEqual([]);
        expect(screen.getByRole('button', { name: 'Activate' })).toBeInTheDocument();
    });

    it('Activate is EXACTLY-ONCE: a stale double-tap commits ONE spend, ONE flag, ONE expiration, ONE log — the store never double-charges', () => {
        cells.set(`${PLAYER}|focusPoints`, 5);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);
        const activateBtn = screen.getByRole('button', { name: 'Activate' });

        fireEvent.click(activateBtn);

        // First tap commits the full payload exactly once — and the STORE shows it:
        // 5 − 1 = 4 (a double-spend would read 3).
        expect(arms).toHaveLength(1);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(cells.get(`${PLAYER}|focusPoints`)).toBe(4);
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // Double-tap contract: the committedRef self-guard makes the stale second tap
        // inert — ONE expiration, ONE spend (the store still reads 4), ONE flag, ONE
        // log, ONE onClose.
        fireEvent.click(activateBtn);
        expect(arms).toHaveLength(1);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(cells.get(`${PLAYER}|focusPoints`)).toBe(4);
        expect(cells.get(`${PLAYER}|elementalAttunementActive`)).toBe(true);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toHaveLength(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('unmounting without activating never commits — no spend, no flags, no armed clock', () => {
        cells.set(`${PLAYER}|focusPoints`, 5);
        const mounted = render(<ElementalAttunementModal {...makeProps()} />);
        // Unmount before any Activate (the Cancel path funnels through onClose →
        // the host's state flip → unmount; nothing on the face commits by itself).
        mounted.unmount();

        expect(arms).toEqual([]);
        expect(cells.has(`${PLAYER}|elementalAttunementActive`)).toBe(false);
        expect(cells.get(`${PLAYER}|focusPoints`)).toBe(5); // untouched — no spend
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([]);
    });
});
