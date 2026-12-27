// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:24:04
/**
 * ElementalAttunementModal — DURATION CLOCK lane (owner rulings Q1 + Q12,
 * 2026-11-29: Elemental Attunement = 10 MINUTES; prose, automation, engine
 * ALL match; universal elapsed-time ladder ⇒ class-2 {100,'combat'}).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): the commit seam moved
 * from the fabricated results-face Close to the book-true Activate (the self-imbue
 * has no results face), and the CLA-113 clear-list lost the DEAD elementalAttunementElement
 * row (the book commits to no element at activation). The clock law itself is UNCHANGED:
 * the arm rides the authored row through clauseDurationClock to the finite 100-round
 * 'combat'-class clock, and the release fires whichever-first, exactly once.
 *
 * Ownership map (siblings, do not duplicate — re-judged from CURRENT disk state
 * 2026-12-27):
 * - .deactivation.test.jsx — the exact CLA-113 arm payload (its exact-payload
 *   toEqual pins rounds:100, until:'combat', the ordered clear-list AND the
 *   absence of any expireOnCreatureName key) + the spend→flag→arm write ORDER
 *   + backdrop inertness.
 * - .summary.test.jsx — the ability_use expiration log row bytes (the disk-true
 *   row's exact full payload, custom action names, the no-roll census).
 * - .phase-flow.test.jsx — the Activate commit writes (spend/flag/event/close),
 *   the save-contract independence, + the double-tap exactly-once contract.
 * - .error-handling.test.jsx — the refusal family (corrupt FP / empty pool /
 *   already-active-at-commit) + rejection survival; the DURATION refusal is
 *   delegated HERE ("stronger there via the live-cell store" — its header).
 * - .test.jsx — mount purity + Cancel.
 * - turnStartEffects.elemental-attunement-incapacitated.test.js — the
 *   "or until Incapacitated" turn-start end clause (the other half of the
 *   book-true duration sentence).
 * - CharSpecialActions.elementalAttunement.test.jsx — the trigger face
 *   (open/commit/close) + the disk row's economy + B3 save-contract pins
 *   (cost/saveType/saveDc/saveAbility/duration bytes); its header delegates
 *   the clock DERIVATION to this lane.
 * - zoneDurationClock.test.js — clauseDurationClock parser semantics
 *   ('10_minutes' ⇒ {rounds:100, until:'combat'} is pinned THERE; this lane
 *   anchors only the disk→parser JOIN on the real row).
 * - expirationQueue.test.js — queue mechanics: round-seam maturity (held at
 *   appliedRound+expiryRounds−1, matures at exactly +expiryRounds, for EVERY
 *   marker class), per-seam 'combat' drains (newCombat/shortRest/longRest,
 *   once each, raw-arg capture + survivor rewrite), indeterminate shapes
 *   survive every seam.
 * - addExpiration.ba001-single-write.test.js / addExpiration.test.js — the
 *   stamped entry bytes (FINITE expiryRounds + until marker; expireOnCreatureName
 *   null default; no extra fields).
 * This lane owns:
 *   1. the DERIVATION proof — the arm rides the authored automation row
 *      through clauseDurationClock (a different authored duration must
 *      produce a different clock — proves nothing is hardcoded);
 *   2. LOUD refusal before any write when the row carries no parseable
 *      ≥1-minute duration (no-clock law; zero-write census);
 *   3. disk BY-name anchors: the 2024/classes.json EA row's book-true
 *      DURATION sentence + STR-save prose, the dead "1 minute" copy negative,
 *      and its EXACT disk enum parsing through the canonical parser to
 *      {100,'combat'}; plus the 5e classes.json absence (no counterpart to
 *      migrate);
 *   4. the WHICHEVER-FIRST, EXACTLY-ONCE release law on the real queue: the
 *      round seam matures the 100-round clock FIRING the full
 *      Epitome/Stride/Destructive-Stride clear-list once, and a later
 *      'combat' sweep seam is then a silent no-op (no double-fire).
 */
import { readFileSync } from 'node:fs';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (same cell-store idiom as .deactivation) + the queue
//    surface the whichever-first leg drives through the REAL expirationQueue ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
        setRuntimeObject: vi.fn(),
        getAllStoreKeys: vi.fn(() => []),
    };
});

// Modal arm recorder (deactivation idiom): the component's OWN args object.
vi.mock('../../../services/rules/effects/expirations.js', () => {
    const arms = [];
    return {
        arms,
        KEY: 'pendingExpirations',
        addExpiration: vi.fn(arm => { arms.push(arm); }),
    };
});

// Real expirationQueue.js (via the whichever-first imports) pulls
// clearExpirationEffects — recorded, not executed: per-type clear bytes
// are owned by the clearExpirationEffects*.test.js lanes (same posture as
// expirationQueue.test.js). The queue drains themselves run for real.
vi.mock('../../../services/rules/effects/clearExpirationEffects.js', () => ({
    clearExpirationEffects: vi.fn(),
    registerExpiryLegHandler: vi.fn(),
}));

// The REAL expirationQueue reads getCurrentCombatRound (round-seam maturity) —
// kept armed so the queue lane runs against a deterministic round.
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as logService from '../../../services/ui/logService.js';
import { clearExpirationEffects } from '../../../services/rules/effects/clearExpirationEffects.js';
import { addExpiration, processExpirationList, sweepCombatScopedExpirations } from '../../../services/rules/effects/expirationQueue.js';
import { clauseDurationClock } from '../../../services/rules/effects/zoneDurationClock.js';

const { cells } = runtime;
const { arms } = expirations;
const KEY = 'pendingExpirations';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row: featureCategorizationUtils buildItemSummary carries
// {name, description, automation} with the JSON automation object VERBATIM,
// so the modal sees automation.duration === '10_minutes' exactly as authored.
const DISK_AUTOMATION = Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' });
const baseAction = Object.freeze({ name: 'Elemental Attunement', automation: DISK_AUTOMATION });
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

// The book-true commit seam: ONE synchronous Activate click (the self-imbue has
// no phases, no targets, no saves — the retired armToSummary walked the fabricated
// element→processing→summary chain). Seed the stored Focus Points bucket first —
// the commit spends exactly 1.
function activateWithFP(props = {}, fp = 5) {
    cells.set(`${PLAYER}|focusPoints`, fp);
    const utils = render(<ElementalAttunementModal {...makeProps(props)} />);
    fireEvent.click(utils.getByRole('button', { name: 'Activate' }));
    return utils;
}

afterEach(() => {
    cleanup();
    cells.clear();
    arms.length = 0;
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    runtime.getAllStoreKeys.mockReset().mockReturnValue([]);
    expirations.addExpiration.mockReset().mockImplementation(arm => { arms.push(arm); });
    clearExpirationEffects.mockReset();
    logService.addEntry.mockReset().mockResolvedValue(undefined);
});

// ── 3. Disk BY-name anchors (single canonical authority) ──

describe('Elemental Attunement duration — disk anchors (BY-name)', () => {
    function find2024EARow() {
        const classes = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'));
        let hit = null;
        const walk = (o) => {
            if (hit || !o || typeof o !== 'object') return;
            if (Array.isArray(o)) { o.forEach(walk); return; }
            if (o.name === 'Elemental Attunement' && o.automation?.type === 'elemental_attunement') { hit = o; return; }
            Object.values(o).forEach(walk);
        };
        walk(classes);
        return hit;
    }

    it('2024/classes.json EA row is book-true (owner ruling 6.5, verified 2026-12-21 against the 2024 PHB): the FULL duration sentence (10 minutes OR Incapacitated) + the STR-save prose, the fabricated "1 minute" copy is dead, and the row\'s exact disk enum rides clauseDurationClock to {rounds:100, until:"combat"}', () => {
        const row = find2024EARow();
        expect(row, '2024 Elemental Attunement automation row').not.toBeNull();
        // Book-true DURATION sentence — BOTH clauses (the "or until Incapacitated"
        // half is the turn-start end-clause's anchor, pinned behaviourally by
        // turnStartEffects.elemental-attunement-incapacitated.test.js; the disk
        // sentence itself is anchored here). The economy/save-contract bytes
        // (cost/saveType/saveDc/saveAbility/duration) are the trigger lane's B3
        // pin — CharSpecialActions.elementalAttunement.test.jsx — not re-walked.
        expect(row.description).toContain('The energy lasts for 10 minutes or until you have the Incapacitated condition.');
        // The feature's canonical save PROSE (book-true: the Elemental Strikes
        // Strength save — fixpass#1058: the book-true ACTIVATION rolls no save, so
        // this contract is the per-hit benefit's, not an activation input).
        expect(row.description).toContain('Strength saving throw');
        // The fabricated digest copy is dead.
        expect(row.description).not.toContain('The effects last for 1 minute.');
        // The disk→parser JOIN on the real row (the parser semantics for the
        // '10_minutes' enum byte itself are zoneDurationClock.test.js's pin; the
        // toEqual below ALSO pins the byte — a re-authored duration reddens here).
        expect(clauseDurationClock(row.automation.duration)).toEqual({ rounds: 100, until: 'combat' });
    });

    it('5e classes.json carries NO elemental_attunement automation row (no 5e counterpart to migrate)', () => {
        const classes = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
        const types = [];
        const walk = (o) => {
            if (!o || typeof o !== 'object') return;
            if (typeof o.type === 'string') types.push(o.type);
            Object.values(o).forEach(walk);
        };
        walk(classes);
        expect(types).not.toContain('elemental_attunement');
    });
});

// ── 1./2. Modal arm lanes ──

describe('ElementalAttunementModal — duration-clock arm', () => {
    // The default-row arm payload ({rounds:100, until:'combat'}, ordered
    // clear-list, NO expireOnCreatureName key) is .deactivation's exact-payload
    // pin, and the ability_use log bytes are .summary's — not re-walked here.

    it('DERIVATION proof: a re-authored automation row re-shapes the clock (parser is the single source, nothing hardcoded)', () => {
        const action = Object.freeze({ ...baseAction, automation: Object.freeze({ ...DISK_AUTOMATION, duration: '1_minute' }) });
        activateWithFP({ action });

        expect(arms).toHaveLength(1);
        expect(arms[0].rounds).toBe(10);
        expect(arms[0].until).toBe('combat');
        const expirationLogs = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(expirationLogs[0][1].description).toContain('lasts 1 minute.');
    });

    it('LOUD refusal before ANY write when the row carries a sub-minute duration (no fabricated clock, zero-write census)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const action = Object.freeze({ ...baseAction, automation: Object.freeze({ ...DISK_AUTOMATION, duration: '3_rounds' }) });
        // No FP seed: the duration refusal fires BEFORE the FP read, so the store
        // census stays empty — the refusal path writes NOTHING.
        const props = makeProps({ action });
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Elemental Attunement refused — the automation row carries no parseable ≥1-minute duration (authored duration byte: "3_rounds"). No effect applied — no Focus Point spent, no state stamped, no clock armed.',
        );
        // EAQ-2 (owner ruling 2026-11-29): the refusal is ALSO a user-visible
        // campaign log row — the established '<slug>_refused' automation-row
        // pattern naming the feature, the authored duration byte, and "no
        // effect applied". This log row is the ONLY write on the path.
        const refusalLogs = logService.addEntry.mock.calls
            .filter(([, e]) => e.automationType === 'elemental_attunement_refused');
        expect(refusalLogs).toHaveLength(1);
        const [refusalCampaign, refusalEntry] = refusalLogs[0];
        expect(refusalCampaign).toBe(CAMPAIGN);
        expect(refusalEntry).toMatchObject({
            type: 'automation',
            automationType: 'elemental_attunement_refused',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
        });
        expect(refusalEntry.description).toContain('Elemental Attunement refused');
        expect(refusalEntry.description).toContain('authored duration byte: "3_rounds"');
        expect(refusalEntry.description).toContain('No effect applied');
        // Zero STATE writes: no flags, no spend, no clock, no ability_use expiration
        // log, no close.
        expect(cells.size).toBe(0);
        expect(arms).toEqual([]);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([]);
        expect(props.onClose).not.toHaveBeenCalled();
    });
});

// ── 4. Release clock — WHICHEVER-FIRST, EXACTLY-ONCE on the REAL queue ──

describe('Elemental Attunement release clock — whichever-first, exactly once (real expirationQueue)', () => {
    // fixpass#1058: the DEAD elementalAttunementElement clear row is gone — the
    // book-true attunement stamps no element, so the release list carries no clear
    // for it (one canonical shape; the no-legacy law).
    const EA_EFFECTS = () => ([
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
    ]);

    // Arm exactly the shape the modal emits (its raw args are .deactivation's
    // exact-payload pin). The entry lands in the live cells store via the REAL
    // addExpiration, so the drain legs read back what was actually written.
    function armEAReleaseClock() {
        addExpiration({
            attackerName: PLAYER,
            targetName: PLAYER,
            effects: EA_EFFECTS(),
            campaignName: CAMPAIGN,
            rounds: 100,
            until: 'combat',
        });
        return cells.get(`${PLAYER}|${KEY}`)[0];
    }

    function expectFullReleaseFired() {
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        const [effects, target, owner] = clearExpirationEffects.mock.calls[0];
        expect(target).toBe(PLAYER);
        expect(owner).toBe(PLAYER);
        expect(effects).toEqual(EA_EFFECTS());
    }

    it('the round seam matures the 100-round clock and fires the FULL Epitome/Stride release ONCE; a later \'combat\' sweep seam is then a silent no-op (whichever-first, no double-fire)', () => {
        const entry = armEAReleaseClock();
        const matured = processExpirationList([entry], entry.appliedRound + 100, PLAYER, CAMPAIGN, PLAYER);
        expect(matured.expiredCount).toBe(1);
        expect(matured.processed).toEqual([]);
        expectFullReleaseFired();

        // The production round-seam caller rewrites the store with the survivor
        // list (here: empty). A 'combat'-class sweep arriving AFTER maturity
        // finds nothing — the release fires exactly once, on whichever seam
        // hit first (owner duration law: round maturity OR a sweep seam; the
        // canonical sweep seam is the roller's own new initiative roll).
        cells.set(`${PLAYER}|${KEY}`, matured.processed);
        clearExpirationEffects.mockClear();
        const writesAtSweep = runtime.setRuntimeValue.mock.calls.length;
        expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: PLAYER, seam: 'newCombat' })).toBe(0);
        expect(clearExpirationEffects).not.toHaveBeenCalled();
        // Zero-sweep silence: no store rewrite either (queue-lane byte parity).
        expect(runtime.setRuntimeValue.mock.calls).toHaveLength(writesAtSweep);
    });
});