// @maintained-by-ai 2026-11-29
/**
 * ElementalAttunementModal — DURATION CLOCK lane (owner rulings Q1 + Q12,
 * 2026-11-29: Elemental Attunement = 10 MINUTES; prose, automation, engine
 * ALL match; universal elapsed-time ladder ⇒ class-2 {100,'combat'}).
 *
 * Ownership map (siblings, do not duplicate):
 * - .deactivation.test.jsx — the exact CLA-113 clear-list payload + write
 *   ORDER + double-fire defect pin (its raw-arg capture now pins
 *   {rounds:100, until:'combat'}, no expireOnCreatureName key).
 * - .summary.test.jsx — onClose invocation + expiration log copy VARIANTS.
 * This lane owns:
 *   1. the DERIVATION proof — the arm rides the authored automation row
 *      through clauseCombatScopedDuration (a different authored duration must
 *      produce a different clock — proves nothing is hardcoded);
 *   2. LOUD refusal before any write when the row carries no parseable
 *      ≥1-minute duration (no-clock law; zero-write census);
 *   3. disk BY-name anchors: 2024/classes.json EA row (description 10-minute
 *      prose + automation.duration '10_minutes'), the 5e classes.json
 *      absence, and the parser passing through the EXACT disk enum;
 *   4. the release-clock DRAIN MATRIX on the real expirationQueue: the armed
 *      shape matures at appliedRound+100 (NOT at +99), no longer drains on
 *      the monk's own next turn (retired creature anchor), and drains at
 *      every 'combat' seam (newCombat / shortRest / longRest) FIRING the full
 *      Epitome/Stride/Destructive-Stride clear-list on each end path.
 */
import { readFileSync } from 'node:fs';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (same cell-store idiom as .deactivation) + the queue
//    surface the DRAIN MATRIX legs drive through the REAL expirationQueue ──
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

// Real expirationQueue.js (via zoneDurationClock + the drain-matrix imports)
// pulls clearExpirationEffects — recorded, not executed: per-type clear bytes
// are owned by the clearExpirationEffects*.test.js lanes (same posture as
// expirationQueue.test.js). The queue drains themselves run for real.
vi.mock('../../../services/rules/effects/clearExpirationEffects.js', () => ({
    clearExpirationEffects: vi.fn(),
    registerExpiryLegHandler: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...await importOriginal(),
    computeDamageAfterSave: vi.fn((damage, success, dcSuccess) => {
        if (dcSuccess === 'half') return success ? Math.floor(damage / 2) : damage;
        return damage;
    }),
    computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(() => []),
}));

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

vi.mock('./shared/AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
    default: vi.fn(() => null),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import { clearExpirationEffects } from '../../../services/rules/effects/clearExpirationEffects.js';
import { addExpiration, processExpirationList, sweepCombatScopedExpirations } from '../../../services/rules/effects/expirationQueue.js';
import { clauseCombatScopedDuration } from '../../../services/rules/effects/zoneDurationClock.js';

const { cells } = runtime;
const { arms } = expirations;
const KEY = 'pendingExpirations';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row: featureCategorizationUtils buildItemSummary carries
// {name, description, automation} with the JSON automation object VERBATIM,
// so the modal sees automation.duration === '10_minutes' exactly as authored.
const DISK_AUTOMATION = Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', casting_time: '1 bonus action' });
const baseAction = Object.freeze({ name: 'Elemental Attunement', automation: DISK_AUTOMATION });
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    proficiency: 3,
    abilities: Object.freeze([
        Object.freeze({ name: 'Strength', bonus: 2 }),
        Object.freeze({ name: 'Dexterity', bonus: 4 }),
        Object.freeze({ name: 'Constitution', bonus: 1 }),
        Object.freeze({ name: 'Intelligence', bonus: 0 }),
        Object.freeze({ name: 'Wisdom', bonus: 1 }),
        Object.freeze({ name: 'Charisma', bonus: 0 }),
    ]),
});

const combatFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Goblin1', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: Object.freeze({ dex: 2 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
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

// Element→processing→summary on the overlay path (synchronous, no save prompt).
async function armToSummary(element = 'Fire', props = {}) {
    const utils = render(<ElementalAttunementModal {...makeProps({ activeOverlay: { type: 'sphere' }, ...props })} />);
    fireEvent.click(utils.getByRole('button', { name: new RegExp(`^${element}`) }));
    const closeBtn = await utils.findByRole('button', { name: /Close/ });
    return { ...utils, closeBtn };
}

function clickQuietly(el) {
    // The loud-refusal leg THROWS out of handleResultsClose by design; native
    // dispatch reports listener errors instead of rethrowing, so absorb both
    // shapes and assert the observable census (writes/arms/log) instead.
    try { fireEvent.click(el); } catch (_e) { /* pinned via arms/cells below */ }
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
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    combatData.getCurrentCombatRound.mockReset().mockReturnValue(1);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
});

beforeEach(() => {
    combatData.getCombatSummary.mockReturnValue(combatFixture);
    aoeService.getAffectedCreatures.mockReturnValue([{ creature: combatFixture.creatures[0] }]);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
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

    it('2024/classes.json EA row is internally consistent: prose AND automation both say 10 minutes (Q1 ruling; no "1 minute" residue)', () => {
        const row = find2024EARow();
        expect(row, '2024 Elemental Attunement automation row').not.toBeNull();
        expect(row.description).toContain('The effects last for 10 minutes.');
        expect(row.description).not.toContain('The effects last for 1 minute.');
        expect(row.automation.duration).toBe('10_minutes');
    });

    it('the canonical parser passes the EXACT disk enum through to the class-2 law shape {100,combat}', () => {
        const row = find2024EARow();
        expect(clauseCombatScopedDuration(row.automation.duration)).toEqual({ rounds: 100, until: 'combat' });
    });

    it('5e classes.json carries NO elemental_attunement automation row (no 5e counterpart to migrate)', () => {
        const classes = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
        const types = [];
        const walk = (o) => {
            if (!o || typeof o !== 'object') return;
            if (Array.isArray(o)) { o.forEach(walk); return; }
            if (typeof o.type === 'string') types.push(o.type);
            Object.values(o).forEach(walk);
        };
        walk(classes);
        expect(types).not.toContain('elemental_attunement');
    });
});

// ── 1./2. Modal arm lanes ──

describe('ElementalAttunementModal — duration-clock arm', () => {
    it('Close arms the canonical class-2 clock DERIVED from the disk row: {rounds:100, until:"combat"} and NO expireOnCreatureName key', async () => {
        const { closeBtn } = await armToSummary('Fire');
        clickQuietly(closeBtn);

        expect(arms).toHaveLength(1);
        const arm = arms[0];
        // Strongest-form raw-arg capture: 10 min × 10 rounds/min + the
        // universal ladder class for ≥1 min <1 h.
        expect(arm.rounds).toBe(100);
        expect(arm.until).toBe('combat');
        // The retired next-turn creature anchor NEVER rides a finite+marker arm.
        expect(Object.keys(arm)).not.toContain('expireOnCreatureName');
        // Shared lifecycle kept (owner Q1(3)): the clear-list still ends
        // Stride/Epitome/Destructive Stride with the manifestation.
        const clearedKeys = arm.effects.filter(e => e.type === 'clear_runtime_value').map(e => e.key);
        expect(clearedKeys).toEqual(expect.arrayContaining([
            'elementalAttunementActive', 'elementalAttunementElement',
            'elementalEpitomeActive', 'epitomeResistanceType', 'epitomeEmpoweredUsedRound',
            'destructiveStrideActive', 'destructiveStrideDamageType', '_Destructive_Stride_usedRound',
        ]));
        expect(arm.effects.filter(e => e.type === 'remove_active_buff').map(e => e.buffName).sort())
            .toEqual(['Destructive Stride', 'Elemental Epitome', 'Stride of the Elements']);

        // Log copy is duration-true, derived from the authored row (Q9).
        const expirationLogs = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(expirationLogs).toEqual([[CAMPAIGN, {
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
            description: `${PLAYER}'s <strong>Elemental Attunement (Fire)</strong> lasts 10 minutes.`,
        }]]);
    });

    it('DERIVATION proof: a re-authored automation row re-shapes the clock (parser is the single source, nothing hardcoded)', async () => {
        const action = Object.freeze({ ...baseAction, automation: Object.freeze({ ...DISK_AUTOMATION, duration: '1_minute' }) });
        const { closeBtn } = await armToSummary('Fire', { action });
        clickQuietly(closeBtn);

        expect(arms).toHaveLength(1);
        expect(arms[0].rounds).toBe(10);
        expect(arms[0].until).toBe('combat');
        const expirationLogs = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(expirationLogs[0][1].description).toContain('lasts 1 minute.');
    });

    it.each([
        ['no automation at all', Object.freeze({ name: 'Elemental Attunement' })],
        ['sub-minute authored duration', Object.freeze({ ...baseAction, automation: Object.freeze({ ...DISK_AUTOMATION, duration: '3_rounds' }) })],
    ])('LOUD refusal before ANY write when the row carries %s (no fabricated clock, zero-write census)', async (_label, action) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const props = makeProps({ activeOverlay: { type: 'sphere' }, action });
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        const closeBtn = await screen.findByRole('button', { name: /Close/ });
        clickQuietly(closeBtn);

        expect(errSpy).toHaveBeenCalledWith(
            '[ElementalAttunementModal] Elemental Attunement automation row carries no parseable ≥1-minute duration — refusing to stamp state or arm a clock',
            { actionName: 'Elemental Attunement', duration: action.automation?.duration },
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
        expect(refusalEntry.description).toContain(`authored duration byte: ${JSON.stringify(action.automation?.duration ?? null)}`);
        expect(refusalEntry.description).toContain('No effect applied');
        // Zero STATE writes: no flags, no clock, no ability_use expiration
        // log, no close.
        expect(cells.size).toBe(0);
        expect(arms).toEqual([]);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([]);
        expect(props.onClose).not.toHaveBeenCalled();
        await act(async () => {});
    });
});

// ── 4. Release-clock drain matrix on the REAL queue ──

describe('Elemental Attunement release clock — drain matrix (real expirationQueue)', () => {
    const EA_EFFECTS = () => ([
        { type: 'clear_runtime_value', creatureName: PLAYER, key: 'elementalAttunementActive' },
        { type: 'clear_runtime_value', creatureName: PLAYER, key: 'elementalAttunementElement' },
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

    // Arm exactly the shape the modal emits (its raw args are pinned above).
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

    it('stores the canonical finite+marker bytes (expiryRounds 100, until combat, null creature anchor)', () => {
        const entry = armEAReleaseClock();
        expect(entry.expiryRounds).toBe(100);
        expect(entry.until).toBe('combat');
        expect(entry.expireOnCreatureName).toBeNull();
    });

    it('matures at appliedRound+100 and NOT before (10-minute clock, never a wall clock)', () => {
        const entry = armEAReleaseClock();
        const list = [entry];
        // One round short of maturity: survives at the round seam.
        const early = processExpirationList(list, entry.appliedRound + 99, PLAYER, CAMPAIGN, PLAYER);
        expect(early.expiredCount).toBe(0);
        expect(clearExpirationEffects).not.toHaveBeenCalled();
        // Maturity seam: drains once, firing the FULL Epitome/Stride release.
        const matured = processExpirationList(early.processed, entry.appliedRound + 100, PLAYER, CAMPAIGN, PLAYER);
        expect(matured.expiredCount).toBe(1);
        expect(matured.processed).toEqual([]);
        expectFullReleaseFired();
    });

    it('RETIRED next-turn drain: the monk becoming active one round later never expires the 10-minute clock (creature anchor gone)', () => {
        const entry = armEAReleaseClock();
        const { expiredCount } = processExpirationList([entry], entry.appliedRound + 1, PLAYER, CAMPAIGN, PLAYER);
        expect(expiredCount).toBe(0);
        expect(clearExpirationEffects).not.toHaveBeenCalled();
    });

    it.each(['newCombat', 'shortRest', 'longRest'])("'combat' class drains early at the %s seam, firing the full Epitome/Stride clear-list", (seam) => {
        armEAReleaseClock();
        expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: PLAYER, seam })).toBe(1);
        expectFullReleaseFired();
        // Entry is gone — a second sweep at any seam is a no-op (exactly once).
        expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: PLAYER, seam })).toBe(0);
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        expect(cells.get(`${PLAYER}|${KEY}`)).toEqual([]);
    });

    it('a round-matured entry is already gone before any later sweep sees it (whichever-first, once)', () => {
        const entry = armEAReleaseClock();
        const matured = processExpirationList([entry], entry.appliedRound + 100, PLAYER, CAMPAIGN, PLAYER);
        expect(matured.expiredCount).toBe(1);
        // Feed the SURVIVOR list back as the store: nothing left to sweep.
        cells.set(`${PLAYER}|${KEY}`, matured.processed);
        clearExpirationEffects.mockClear();
        expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: PLAYER, seam: 'shortRest' })).toBe(0);
        expect(clearExpirationEffects).not.toHaveBeenCalled();
    });
});
