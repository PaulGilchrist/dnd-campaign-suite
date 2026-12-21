// @maintained-by-ai 2026-12-19
/**
 * ElementalAttunementModal — DEACTIVATION lane (handleResultsClose seam only).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx                 — element-phase render/mount purity, element-phase overlay-click
 *                               inertness, Cancel and Skip each fire onClose once and commit
 *                               NOTHING (no flags, no clock, no log) — the cancel/skip inertness
 *                               contract lives THERE, not here.
 * - .elemental-data.test.jsx  — ELEMENT_DATA structure integrity, non-mutation on render.
 * - .duration-clock.test.jsx  — duration DERIVATION from the disk row (parser single-source
 *                               proof, loud refusal before any write, disk anchors) and the
 *                               release-clock drain matrix on the real expirationQueue.
 * - .phase-flow.test.jsx      — element→target→processing→summary transitions, DC math,
 *                               map-overlay loading, processing overlay click-to-close guard.
 * - .npc-save.test.jsx        — NPC save resolution (rolls, speed_reduction/push writes on the
 *                               NPC's store, processing 'roll'/'ability_use' log content), persistAndNotify.
 * - .player-save.test.jsx     — save prompts, save-result event handling, listener lifecycle.
 * - .save-dismissed.test.jsx  — save-dismissed listener, neutral row, drain-to-summary.
 * - .summary.test.jsx         — onClose invocation, expiration log DESCRIPTION text variants
 *                               (custom action names / elements, stringContaining depth).
 * - .error-handling.test.jsx  — addEntry/loadMapData/addExpiration rejection survival + the
 *                               W10(a) stranding exits + the #744-family leg (2) admin-clear
 *                               external stranding (fixpass#816).
 * This lane owns: the deactivation commit — the exact live-store flag writes, the ONE merged
 * CLA-113 expiration payload (§39 — sequential clocks race; a single addExpiration carries every
 * epitome/stride key), activation-before-clock write ORDER through the live store, the single
 * expiration log entry, summary-face backdrop inertness, inertness on mid-processing unmount,
 * and the exactly-once double-tap contract (the FIXED double-fire defect).
 *
 * Round-seam semantics (owner duration law, 2026-11-29 Q1 ruling): the arm is a
 * FINITE 100-round clock (10 minutes at 1 round = 6 seconds) carrying the
 * 'combat' sweep class — it matures at a round seam (expireStaleEffects) OR
 * drains EARLIER at a sweep seam (roller's initiative roll, short/long rest),
 * whichever hits first. The retired next-turn creature-anchor
 * (rounds: Infinity + expireOnCreatureName) is gone; there is no setTimeout
 * anywhere on this seam.
 *
 * FLAG (component, not fixed here — cites verified against jsx as of fixpass#816, 2026-12-19):
 * - ElementalAttunementModal.jsx:505,1159-1177 — inline styles in the "All targets resolved"
 *   note and the element picker violate the no-inline-styles house rule.
 * - ElementalAttunementModal.jsx:142,346 — raw `<strong>${targetName}</strong>` HTML embedded in
 *   log entries; XSS safety depends entirely on downstream log-render sanitization of combat names.
 * FIXED (stranding faces — the pre-#744 FLAG cites below described them as live/open; they are
 * NOT; comment-only refresh, the pins were always valid):
 * - The map-path async IIFE's catch used to log-and-ABANDON (phase 'targets' stranded, no exit)
 *   — W10(a) face 2 raised the ERROR SCREEN (Retry/Cancel); the IIFE (jsx:808+) now catches into
 *   the mapLoadError state. The residual unmount-setState exposure (no cancellation flag) is a
 *   React-18 no-op (post-unmount setState never warns or fires).
 * - The resolve .then used to strand on ANY throw (old cite :478-481) — W10(a) face 3 made
 *   resolveAllSavesAndDamage outcome-discriminated with NO rejection path (jsx:649+), and the
 *   .then (jsx:880+) routes 'failed'/'noCombat' to the terminal failure face.
 * - The admin-clear external stranding (GM clear/delete mid-prompt — the #744-family residual):
 *   fixpass#816 — the prompt-retire-echo lane (campaigns-admin.js publishPromptRetireEchoes,
 *   now also on campaign DELETE) refuses the stranded prompt + raises the terminal failure face;
 *   the pins live in the .error-handling lane.
 * FIXED (2026-12-14, was FLAGGED as the DOUBLE-COMMIT defect): the auto-summary effect gate
 * was `!phase.startsWith('summary')`, which also matched 'done' — setPhase('done') instantly
 * re-armed summary, the Close button survived the commit, and a second tap (handleResultsClose
 * had no self-guard) re-committed a DUPLICATE expiration + flag writes + log. The fix guards the
 * effect with `phase === 'processing'` AND self-guards handleResultsClose on `phase !== 'summary'`;
 * 'done' is now terminal and the double-tap single-commit contract is pinned below.
 */
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (anti-vacuous): writes land, reads reflect, so the
//    activation→arm ordering and the inertness contracts are checked against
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
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./shared/AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
}));

// This lane drives the overlay path (no creature-selection face), so the selection
// modal is never rendered here — stub keeps the import graph isolated from its store.
vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
    default: vi.fn(() => null),
}));

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';

const { cells } = runtime;
const { arms } = expirations;

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row (public/data/2024/classes.json Elemental Attunement):
// handleResultsClose parses automation.duration into the owner-law clock.
const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', casting_time: '1 bonus action', saveDc: 'ability', saveAbility: 'WIS' }),
});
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

// Frozen combat summary: getCombatSummary returns this same object on every read, so
// the overlay→processing flow resolves the one NPC save against state it cannot mutate.
const combatFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Goblin1', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: Object.freeze({ dex: 2 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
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

function renderModal(props = {}) {
    return render(<ElementalAttunementModal {...makeProps(props)} />);
}

// Drive element→processing→summary. Overlay path is synchronous (no mapName),
// so no pendingPrompts and no save-result listener involved.
async function armToSummary(element = 'Fire', props = {}) {
    const utils = renderModal({ activeOverlay: { type: 'sphere' }, ...props });
    fireEvent.click(utils.getByRole('button', { name: new RegExp(`^${element}`) }));
    const closeBtn = await utils.findByRole('button', { name: /Close/ });
    return { ...utils, closeBtn };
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
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    mapsService.loadMapData.mockReset().mockResolvedValue(null);
    persistAndNotify.mockReset();
});

beforeEach(() => {
    combatData.getCombatSummary.mockReturnValue(combatFixture);
    aoeService.getAffectedCreatures.mockReturnValue([
        { creature: combatFixture.creatures[0] },
    ]);
    // Deterministic NPC save: roll = floor(0.5*20)+1 = 11, +dex 2 = 13 >= DC 12 → success.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

// ── Tests ──

describe('ElementalAttunementModal — deactivation commit (handleResultsClose)', () => {

    it('Close commits ONE expiration carrying the exact CLA-113 clear-list payload', async () => {
        const { closeBtn } = await armToSummary('Fire');
        fireEvent.click(closeBtn);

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
            // Ordered clear-list: activation pair + Stride buff, then the CLA-113
            // epitome/stride leak closures. Exact depth AND byte shape — nothing extra,
            // nothing reordered.
            effects: [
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
            ],
        });
    });

    it('attunement flags go live in the store BEFORE the clock is armed, and exactly ONE expiration log rides the commit', async () => {
        const { closeBtn } = await armToSummary('Fire');
        fireEvent.click(closeBtn);

        // Exact full four-arg writes through the store (its write lane IS the cells
        // map; the committed-state view is pinned by .phase-flow.test.jsx:351-352).
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        expect(runtime.setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'elementalAttunementElement', 'Fire', CAMPAIGN);

        // §39 ordering through the live store: both flag writes precede the arm, so the
        // clock never expires against state that was never set.
        const flagOrders = runtime.setRuntimeValue.mock.invocationCallOrder;
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(expirations.addExpiration.mock.invocationCallOrder[0]).toBeGreaterThan(Math.max(...flagOrders));

        // Expiration log: exactly ONE ability_use entry, full payload exact (text VARIANTS
        // per custom action names/elements → owned by .summary.test.jsx). The Fire processing
        // 'roll' log is npc-save lane's — filtered out, not duplicated here.
        const expirationLogs = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(expirationLogs).toEqual([[CAMPAIGN, {
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
            description: 'Monk1\'s <strong>Elemental Attunement (Fire)</strong> lasts 10 minutes.',
        }]]);
    });

    it('the summary face has no backdrop dismissal — a backdrop click commits nothing; Close is the only exit', async () => {
        const props = makeProps({ activeOverlay: { type: 'sphere' } });
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        await screen.findByText('Elemental Attunement (Fire) — Results');

        // Same idiom as the processing-face guard in .phase-flow.test.jsx: click the
        // .sp-overlay backdrop itself. The summary face wires NO dismiss handler on
        // either the overlay or the modal (jsx:738-739), so the click is inert.
        fireEvent.click(document.querySelector('.sp-overlay'));

        expect(props.onClose).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(arms).toEqual([]);
        expect(screen.getByRole('button', { name: /Close/ })).toBeInTheDocument();
    });

    it('Close is EXACTLY-ONCE: the "done" phase never re-arms summary, and a double-tap commits ONE expiration, ONE flag pair, ONE log', async () => {
        const props = makeProps({ activeOverlay: { type: 'sphere' } });
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        const closeBtn = await screen.findByRole('button', { name: /Close/ });

        fireEvent.click(closeBtn);

        // First tap commits the full payload exactly once.
        expect(arms).toHaveLength(1);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2); // the exact flag pair
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // FIXED (was the pinned DEFECT — jsx auto-summary effect matched 'done' via
        // `!phase.startsWith('summary')` and flipped back to 'summary', so the Close
        // button SURVIVED the commit): 'done' is now TERMINAL — the gate is
        // `phase === 'processing'`, so the results face and its Close button are GONE.
        expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();

        // Double-tap contract: the stale reference (detached when 'done' rendered null)
        // commits NOTHING further — plus the handler self-guard (`phase !== 'summary'`)
        // makes any re-entrant call inert. ONE expiration, ONE flag pair, ONE log, ONE onClose.
        fireEvent.click(closeBtn);
        expect(arms).toHaveLength(1);
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toHaveLength(1);
    });

    it('unmounting mid-processing never commits deactivation — no flags, no armed clock', async () => {
        const utils = renderModal({ activeOverlay: { type: 'sphere' } });
        fireEvent.click(utils.getByRole('button', { name: /^Fire/ }));
        // Unmount while the resolve promise chain is still in flight (no Close seen).
        utils.unmount();
        // Flush the pending microtask chain (no wall-clock waits — no-timers architecture).
        await act(async () => {});

        expect(arms).toEqual([]);
        expect(cells.has(`${PLAYER}|elementalAttunementActive`)).toBe(false);
        expect(cells.has(`${PLAYER}|elementalAttunementElement`)).toBe(false);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([]);
    });
});
