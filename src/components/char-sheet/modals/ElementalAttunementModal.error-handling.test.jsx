// @maintained-by-ai 2026-12-19
/**
 * ElementalAttunementModal — ERROR-HANDLING lane.
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx  — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as rendered, non-mutation.
 * - .phase-flow.test.jsx      — element→targets→processing→summary transitions, DC math,
 *                                map-overlay happy-path loading, overlay click-to-close guard.
 * - .npc-save.test.jsx        — NPC save resolution math INCLUDING the Thunder dead-code pin
 *                                (:212-224: damage routes through the damage branch, no
 *                                'targetEffects' cell, zero store writes — push silently dropped),
 *                                condition log CONTENT, persistAndNotify.
 * - .player-save.test.jsx     — save prompts, save-result event handling INCLUDING the player
 *                                addEntry rejection logs ('Error logging player
 *                                save:'/'Error logging player effect:' and pending-prompt removal
 *                                when logging fails) and malformed/unknown-promptId junk events.
 * - .summary.test.jsx         — onClose invocation, expiration log DESCRIPTION text variants.
 * - .deactivation.test.jsx    — handleResultsClose commit payloads, §39 single-clock order,
 *                                double-commit defect pin, mid-processing unmount inertness.
 * This lane owns ONLY failure behavior: every in-flight addEntry .catch lane the component can
 * actually reach (NPC save / speed reduction / expiration / attunement refusal / resolution
 * failure) proves the caught log rejection never strands or rolls back the game-state commit;
 * and the W10(a) stranding exits (owner ruling 2026-12-18) — the map-load ERROR SCREEN (Retry
 * re-loads / Cancel exits cleanly / zero partial writes), the resolve-failure face (the dice-throw
 * and persist-throw exits), the orphaned-player-prompt drain, the TOCTOU noCombat exit, and the
 * resolve-Retry re-run — with the Promise.prototype.then guard proving the resolve chain can no
 * longer reject unhandled (the guard records NOTHING on the flipped arms — the strongest form).
 * PLUS the #744-family leg (2) residual (fixpass#816, owner ruling Q14 2026-12-19): the
 * admin-clear external stranding — the prompt-retire-echo detection + terminal failure face.
 *
 * DELETED (subsumed elsewhere): the prior single mega-test "handles logging, map loading, and
 * expiration errors without crashing" — its speed-reduction case is subsumed by the parameterised
 * NPC log-rejection lane (Fire arm also covers the previously untested 'Error logging NPC save:'
 * catch), its expiration case by the dedicated expiration lane (now also asserting the commit
 * survives through the LIVE store, which the mega-test never checked), and its map case by the
 * map lane (then pinning the stranded null render + no-retry + zero-partial-writes that the
 * mega-test skipped — superseded by the W10(a) error-screen pins below). Also DELETED: the
 * Thunder log-rejection arm — under a rejected log Thunder
 * takes the byte-identical Fire path (elementData.damage → resolveNpcDamageResult → the same
 * 'Error logging NPC save:' catch), and the Thunder push-drop dead-code pin it also carried
 * already lives in its strongest form in .npc-save.test.jsx (:212-224, happy-path store
 * evidence). Two prior lanes shared one test, so a mid-test consoleSpy/mock bleed could mask
 * regressions; each lane now runs with its own fresh mocks and its own rejection guard.
 *
 * Anti-vacuity: live runtime store (writes land, cells inspected directly — a rolled-back or
 * never-issued commit shows as a missing cell, not a call-recorder echo); ONE frozen combat
 * fixture handed back by identity so exact-arg assertions prove consumption; every console.error
 * asserted with its exact full-line prefix AND the exact rejected Error instance (identity, not
 * expect.any); role-scoped queries; no bare setTimeout.
 *
 * FIXED — W10(a) owner ruling (2026-12-18; the former FLAG pins flipped same-change, this
 * lane's header above cites them):
 * - MAP-LOAD STRANDING (was: the IIFE catch logged and ABANDONED — phase 'targets' rendered
 *   null, no error feedback, no retry, no exit): the catch now raises the ruled ERROR SCREEN —
 *   the copy states what happened + that nothing was applied (the load is the manifestation's
 *   FIRST step — the zero-partial-writes census is re-proved); Retry re-runs the load via the
 *   attempt-counter dep (the player owns the retry loop — no auto-retry, no timer), Cancel is
 *   the file's dismissal idiom. Pinned: error screen / Retry re-loads / Cancel exits cleanly.
 * - RESOLVE .then STRANDING (was: ANY throw in resolveAllSavesAndDamage rejected UNHANDLED —
 *   'processing' stranded with size > 0, results never committed): the function now catches its
 *   own failure and returns a DISCRIMINATED outcome ('resolved' / 'failed' / 'noCombat'), so the
 *   chain has NO rejection path — the guard below sees NOTHING on both arms. The failure face
 *   is TERMINAL (the summary gate is blocked while resolveFailure is set): honest note + Cancel,
 *   Retry ONLY on a zero-progress failure (a retry can never double-apply damage or re-send
 *   prompts); the Resolve-Retry re-run is pinned. The TOCTOU variant (combat cleared between
 *   enumeration and resolve — the old graceful empty return that left the results>0 gate never
 *   firing) is the declared 'noCombat' outcome, pinned.
 * - ORPHANED PLAYER PROMPTS (was: prompts sent server-side before the throw never entered
 *   pendingPrompts → the player's SavePromptModal result had no listener and went nowhere):
 *   the failure handler COMMITS the partial progress — the sent prompts get the LIVE
 *   save-result listener and resolve through the normal lane; Cancel is gated on the prompts
 *   draining (closing earlier would re-orphan them). Pinned end-to-end.
 * OPEN RESIDUAL (engine-level, NOT this file's lane): results/persist are not atomic —
 * applyDamageToTarget mutates the summary before persistAndNotify runs, so a persist failure
 * leaves in-memory damage unpersisted. The failure face + the refusal-family log row now
 * DISCLOSE the failure (the persist-arm pin proves the window is no longer disguised as a
 * clean summary), but closing the window itself needs an engine-level persist-order change.
 * fixpass#816 (Q14 2026-12-19) re-traced this residual: it EXCEEDS the lane fence (the
 * persist-order seam lives in the engine's apply/persist lane, outside this modal + tests)
 * and the backlog line itself frames it as needing an owner ruling — STOP+reported with the
 * options, NOT forced (the trace-first mandate).
 * FIXED (fixpass#816, #744-family leg 2 — the admin-clear external stranding): the
 * admin-clear lane null-echoes every live savePrompt-* key before the wipe
 * (publishPromptRetireEchoes — clear-change-data + full-reset; campaign DELETE now rides
 * the same seam). The echo retires SavePromptModal's queued prompt SILENTLY — no producer
 * event — so pendingPrompts used to strand forever on "Waiting for save roll..." with NO
 * exit (the external-clear face of the #744 family: a GM clear/delete mid-prompt left the
 * player a prompt whose underlying state was gone). The modal now detects a null echo
 * naming a PENDING prompt and exits honestly (mirror #744): refuse-drain (refusal row +
 * per-prompt log row), the TERMINAL failure face (no summary, no attunement flags/clock),
 * Cancel-only (progress exists — the zero-progress Retry doctrine). A normal resolve can
 * NEVER false-positive (the drain runs synchronously on the window event BEFORE the
 * clearPrompt DELETE publishes the trailing echo). Pinned: the core face, the post-drain-
 * echo inertness (the false-positive falsifier), and the multi-prompt single-face drain.
 * REMOVED (stale): the Thunder dead-code FLAG — the effect-before-damage dispatch + canonical
 * registerTargetEffect push lane landed 2026-12-14; the FIXED behavior is pinned in
 * .npc-save.test.jsx.
 */
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (anti-vacuous): failed logs must roll NOTHING back and
//    successful lanes must leave the store untouched — checked on cells, not calls. ──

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

// Recorder for addExpiration: the expiration-log rejection must not skip the clock arming.
vi.mock('../../../services/rules/effects/expirations.js', () => {
    const arms = [];
    return {
        arms,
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

// fixpass#816 (#744-family leg 2): the modal's prompt-retire-echo detection
// rides the ONE shared campaign SSE connection via Subscriber — mocked here
// so the lane can DRIVE the cleared-key echo (the established
// subscribeToSSE handler-capture idiom). Lanes that never fire the handler
// render inertly through the mock.
vi.mock('../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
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

vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
    default: vi.fn(({ targets, onConfirm, onSkip }) => (
        <div className="sp-overlay">
            <div className="sp-modal">
                <button onClick={() => onConfirm(targets.map(t => t.name))} disabled={targets.length === 0}>Activate</button>
                <button onClick={onSkip}>Skip</button>
            </div>
        </div>
    )),
}));

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import { subscribeToSSE } from '../../../services/ui/sseClient.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';

const { cells } = runtime;
const { arms } = expirations;

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';
const OVERLAY = { type: 'sphere' };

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

// DC = 8 + WIS 1 + PROF 3 = 12; Math.random pinned to 0.5 → save roll 11.
// Goblin fails every save (dex -10, con -10): 11 + (-10) = 1 < 12.
const NPC_GOBLIN = Object.freeze({
    name: 'Goblin1',
    type: 'npc',
    currentHp: 7,
    maxHp: 7,
    saveBonuses: Object.freeze({ dex: -10, con: -10 }),
    resistances: Object.freeze([]),
    immunities: Object.freeze([]),
});

// ONE frozen summary by identity: exact-arg/identity assertions prove the component
// consumed THIS fixture, not a mock echoing its own input.
const combatNpc = Object.freeze({ creatures: Object.freeze([NPC_GOBLIN]) });

// Orphaned-prompt fixture: ONE player + ONE NPC, player FIRST — the loop queues
// the player's prompt (its queue-time damage roll consumes the pinned
// rollExpression), then the NPC's damage roll throws: the exact orphaned-prompt
// position (sendSavePrompt already fired server-side when the throw happens).
const combatWithPlayer = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Player1', type: 'player', currentHp: 10, maxHp: 10, saveBonuses: Object.freeze({ dex: 3 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
        NPC_GOBLIN,
    ]),
});

// External-clear fixtures (fixpass#816, #744-family leg 2): ONE player target
// only — the resolve commits with the prompt outstanding (zero result rows),
// the exact "Waiting for save roll..." position an admin clear strands. And a
// TWO-player board for the multi-prompt single-face drain.
const combatPlayerOnly = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Player1', type: 'player', currentHp: 10, maxHp: 10, saveBonuses: Object.freeze({ dex: 3 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
});

const combatTwoPlayers = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Player1', type: 'player', currentHp: 10, maxHp: 10, saveBonuses: Object.freeze({ dex: 3 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
        Object.freeze({ name: 'Player2', type: 'player', currentHp: 12, maxHp: 12, saveBonuses: Object.freeze({ con: 1 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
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

function seedOverlayCombat(fixture) {
    combatData.getCombatSummary.mockReturnValue(fixture);
    aoeService.getAffectedCreatures.mockReturnValue(fixture.creatures.map(c => ({ creature: c })));
}

// ── Rejection guard for the flipped pins (W10(a) resolve chain).
//    Vitest 5 runs tests in a separate realm: process/window 'unhandledrejection'
//    listeners registered from test code never fire (verified live), and any truly
//    unhandled rejection fails the whole run at vitest's collector. So the guard is
//    a scope-limited Promise.prototype.then patch, armed ONLY around the pinned flows:
//    chains that pass NO rejection handler get a recording no-op injected. The OLD
//    pins armed it to capture the exact unhandled rejection of the unguarded .then;
//    the FIXED resolve chain has NO rejection path (the outcome-discriminated
//    resolveAllSavesAndDamage catches its own failure and returns the partial
//    progress), so the guard now records NOTHING — `expect(rejections).toEqual([])`
//    on each arm is the flip's strongest form. The component's own .catch lanes pass
//    through untouched. ──

let rejections;
let originalThen = null;

function armUnguardedThenGuard() {
    rejections = [];
    originalThen = Promise.prototype.then;
    Promise.prototype.then = function (onFulfilled, onRejected) {
        if (typeof onRejected === 'function') return originalThen.call(this, onFulfilled, onRejected);
        return originalThen.call(this, onFulfilled, err => { if (!rejections.includes(err)) rejections.push(err); });
    };
}

function disarmUnguardedThenGuard() {
    if (originalThen) {
        Promise.prototype.then = originalThen;
        originalThen = null;
    }
}

beforeEach(() => {
    // Deterministic NPC save roll: floor(0.5*20)+1 = 11.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

// House rule: mockReset (not clearAllMocks) + re-arm defaults; live cells wiped; spies restored.
afterEach(() => {
    disarmUnguardedThenGuard();
    cleanup();
    cells.clear();
    arms.length = 0;
    rejections = [];
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    expirations.addExpiration.mockReset().mockImplementation(arm => { arms.push(arm); });
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    mapsService.loadMapData.mockReset().mockResolvedValue(null);
    savePromptService.sendSavePrompt.mockReset();
    subscribeToSSE.mockReset().mockReturnValue(() => {});
    persistAndNotify.mockReset();
    applyDamageToTarget.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal — error handling', () => {

    describe('in-flight addEntry rejections: the log fails, the commit survives', () => {
        it.each([
            {
                element: 'Fire',
                consoleMessage: '[ElementalAttunementModal] Error logging NPC save:',
                assertCommitSurvived: () => {
                    // Damage still applied with exact args, against the identity-seeded summary.
                    expect(applyDamageToTarget).toHaveBeenCalledWith(combatNpc, 'Goblin1', 5, ['fire'], {
                        campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
                    });
                    expect(persistAndNotify.mock.calls[0][0]).toBe(combatNpc);
                    expect(persistAndNotify).toHaveBeenCalledWith(combatNpc, CAMPAIGN);
                },
            },
            {
                element: 'Cold',
                consoleMessage: '[ElementalAttunementModal] Error logging speed reduction:',
                assertCommitSurvived: () => {
                    // The failed write still landed in the LIVE store — no rollback.
                    expect(runtime.setRuntimeValue).toHaveBeenCalledWith('Goblin1', 'activeConditions', ['speed_reduction'], CAMPAIGN);
                    expect(cells.get('Goblin1|activeConditions')).toEqual(['speed_reduction']);
                },
            },
            // Thunder deliberately NOT an arm: under a rejected log it takes the byte-identical
            // Fire path (elementData.damage → resolveNpcDamageResult → the same 'Error logging
            // NPC save:' catch), and its push-drop dead-code pin lives in .npc-save.test.jsx
            // (:212-224). A third arm here would duplicate both.
        ])('$element: a rejected log logs the exact one-line error, then resolution commits and summary opens', async ({ element, consoleMessage, assertCommitSurvived }) => {
            const err = new Error('log-service down');
            logService.addEntry.mockRejectedValue(err);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedOverlayCombat(combatNpc);

            render(<ElementalAttunementModal {...makeProps({ activeOverlay: OVERLAY })} />);
            fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${element}`) }));

            await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith(consoleMessage, err));
            // The .catch swallowed THIS rejection (identity) and the flow completed:
            // results committed → auto-summary → Close available.
            await screen.findByRole('button', { name: /Close/ });
            assertCommitSurvived();
            // Proof the .catch swallowed THIS exact rejection: if it regressed, the rejection
            // would surface unhandled and vitest 5 fails the whole run at its collector
            // (test-realm listeners verified live to be unable to suppress it).
        });

        it('expiration log rejection: the deactivation commit still lands flags, ONE clock, and onClose', async () => {
            const err = new Error('log-service down');
            // Isolate the lane: the Fire processing 'roll' log resolves; only the expiration
            // ability_use log rejects.
            logService.addEntry.mockImplementation((campaign, entry) =>
                entry.type === 'ability_use' ? Promise.reject(err) : Promise.resolve());
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedOverlayCombat(combatNpc);

            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            const closeBtn = await screen.findByRole('button', { name: /Close/ });
            fireEvent.click(closeBtn);

            await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Error logging expiration:', err));
            // Deactivation is NOT gated on its log: exact flag writes live in the store,
            // the clock is armed once, and the modal closed (payload SHAPE → .deactivation lane).
            expect(cells.get(`${PLAYER}|elementalAttunementActive`)).toBe(true);
            expect(cells.get(`${PLAYER}|elementalAttunementElement`)).toBe('Fire');
            expect(arms).toHaveLength(1);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        it('attunement-refusal log rejection: the caught error is logged and the loud abort keeps zero writes (Close never fires)', async () => {
            const err = new Error('log-service down');
            // Isolate the lane: only the refusal row (type 'automation') rejects; the
            // Fire processing 'roll' log resolves.
            logService.addEntry.mockImplementation((campaign, entry) =>
                entry.type === 'automation' ? Promise.reject(err) : Promise.resolve());
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedOverlayCombat(combatNpc);

            const props = makeProps({
                activeOverlay: OVERLAY,
                // Data hole: no parseable ≥1-minute duration → loud abort before any write.
                action: Object.freeze({
                    name: 'Elemental Attunement',
                    automation: Object.freeze({ type: 'elemental_attunement', casting_time: '1 bonus action', saveDc: 'ability', saveAbility: 'WIS' }),
                }),
            });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            const closeBtn = await screen.findByRole('button', { name: /Close/ });
            fireEvent.click(closeBtn);

            await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Error logging attunement refusal:', err));
            // The refusal catch (jsx:602) swallows the log rejection so the Close handler can
            // never crash the sheet on a data hole. The abort itself (zero writes, no clock,
            // no Close) is owned by .duration-clock; here we prove the rejection changes none
            // of it.
            expect(cells.size).toBe(0);
            expect(arms).toHaveLength(0);
            expect(props.onClose).not.toHaveBeenCalled();
        });
    });

    it('FIXED (was FLAG, W10(a) face 2): loadMapData rejection raises the ERROR SCREEN — exact console error, Retry + Cancel, zero partial writes', async () => {
        const err = new Error('map load failed');
        mapsService.loadMapData.mockRejectedValue(err);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedOverlayCombat(combatNpc);

        render(<ElementalAttunementModal {...makeProps({ mapName: 'test-map', activeOverlay: OVERLAY })} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

        await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Error loading map data:', err));
        // The console identity proves the try/catch claimed the rejection — had it not,
        // vitest 5 would fail this whole run with an unhandled rejection at its collector.
        // Exactly ONE attempt with exact args: the error screen waits for the player
        // (no auto-retry, no timer — the No-Game-Timers constitution).
        expect(mapsService.loadMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.loadMapData).toHaveBeenCalledWith(CAMPAIGN, 'test-map');
        // FIXED (was: phase 'targets' rendered null — the invisible stranded view): the
        // ruled error screen renders — what happened + what the player can do.
        expect(screen.getByText('The map "test-map" could not be loaded. Elemental Attunement cannot determine which creatures are inside the manifestation area.')).toBeInTheDocument();
        expect(screen.getByText('Nothing has been applied — no saves were rolled and no effects were written. Retry to attempt the load again, or cancel to close without applying anything.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Nothing downstream of the failed load fired — the failed read wrote no partial state.
        expect(aoeService.getAffectedCreatures).not.toHaveBeenCalled();
        expect(persistAndNotify).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(cells.size).toBe(0);
    });

    it('FIXED (was FLAG, W10(a) face 2): the error screen\'s Retry RE-LOADS the map — exact args, a second failure returns to the error screen', async () => {
        const err = new Error('map load failed');
        mapsService.loadMapData.mockRejectedValue(err);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedOverlayCombat(combatNpc);

        render(<ElementalAttunementModal {...makeProps({ mapName: 'test-map', activeOverlay: OVERLAY })} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        await screen.findByRole('button', { name: /Retry/ });
        expect(mapsService.loadMapData).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));

        await waitFor(() => expect(mapsService.loadMapData).toHaveBeenCalledTimes(2));
        expect(mapsService.loadMapData).toHaveBeenNthCalledWith(2, CAMPAIGN, 'test-map');
        // The second attempt failed the same way: the error screen is back — the player
        // owns the retry loop, one attempt per click.
        expect(screen.getByText('The map "test-map" could not be loaded. Elemental Attunement cannot determine which creatures are inside the manifestation area.')).toBeInTheDocument();
        expect(consoleSpy).toHaveBeenCalledTimes(2);
        // Still zero partial writes across both attempts.
        expect(persistAndNotify).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(cells.size).toBe(0);
    });

    it('FIXED (was FLAG, W10(a) face 2): the error screen\'s Cancel exits cleanly — onClose once, zero writes', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('map load failed'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        seedOverlayCombat(combatNpc);

        const props = makeProps({ mapName: 'test-map', activeOverlay: OVERLAY });
        render(<ElementalAttunementModal {...props} />);
        fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
        await screen.findByRole('button', { name: /Retry/ });

        expect(props.onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        // Pure dismissal — the failed load applied nothing (the screen's own claim).
        expect(persistAndNotify).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(cells.size).toBe(0);
    });

    // Both resolve-throw arms share the SAME flip mechanism (the outcome-discriminated
    // resolveAllSavesAndDamage has NO rejection path — the guard records NOTHING) and the
    // same failure-face assertions; they differ only in the injection point and the
    // progress-state consequence. The old pin asserted the exact unhandled rejection here;
    // the flip's strongest form is the empty recording + the honest exit.
    const diceErr = new Error('dice service unavailable');
    const persistErr = new Error('persist failed');

    describe('FIXED (was FLAG, W10(a) face 3): a resolve throw exits honestly — the failure face replaces the stranded Resolving view', () => {
        it.each([
            {
                label: 'dice throws before the first target write — zero-progress failure',
                injectFailure: () => diceRoller.rollExpression.mockImplementation(() => { throw diceErr; }),
                expectedConsoleError: diceErr,
                expectedNote: 'An error interrupted the resolution. No saves were rolled.',
                expectedFailureLog: 'Elemental Attunement (Fire) resolution failed — an unexpected error interrupted the save resolution (dice service unavailable). No saves were rolled. No summary was committed and no attunement flags or duration clock were stamped.',
                retryOffered: true,
                expectedRowRows: 0,
                assertAfterExit: () => {
                    // The throw hit resolveNpcDamageResult BEFORE applyDamage/persist: zero
                    // partial writes to store or summary; the failure row is the ONLY log
                    // write — the table-visible disclosure.
                    expect(applyDamageToTarget).not.toHaveBeenCalled();
                    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
                    expect(cells.size).toBe(0);
                    expect(logService.addEntry).toHaveBeenCalledTimes(1);
                },
            },
            {
                label: 'persist throws AFTER full progress — the resolved row stands, Retry is refused',
                injectFailure: () => persistAndNotify.mockImplementation(() => { throw persistErr; }),
                expectedConsoleError: persistErr,
                expectedNote: 'An error interrupted the resolution. Saves resolved before the failure stand — the campaign log records them.',
                expectedFailureLog: 'Elemental Attunement (Fire) resolution failed — an unexpected error interrupted the save resolution (persist failed). Partial progress committed before the failure — 1 result row(s), 0 prompt(s). Resolved saves stand, sent prompts resolve normally, and targets without a result row were not resolved. No summary was committed and no attunement flags or duration clock were stamped.',
                retryOffered: false,
                expectedRowRows: 1,
                assertAfterExit: () => {
                    // The save resolved fully before the persist throw: the damage apply and
                    // its log row STAND. The OPEN RESIDUAL (in-memory not persisted) is
                    // DISCLOSED by the failure face — never disguised as a clean summary.
                    expect(applyDamageToTarget).toHaveBeenCalledWith(combatNpc, 'Goblin1', 5, ['fire'], {
                        campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
                    });
                    expect(logService.addEntry).toHaveBeenCalledTimes(2);
                    expect(logService.addEntry.mock.calls[0][1].rollType).toBe('save-damage');
                },
            },
        ])('$label', async ({ injectFailure, expectedConsoleError, expectedNote, expectedFailureLog, retryOffered, expectedRowRows, assertAfterExit }) => {
            injectFailure();
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedOverlayCombat(combatNpc);

            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            // Guard armed across the whole flow: it records NOTHING — the resolve chain
            // has no rejection path anymore.
            armUnguardedThenGuard();
            try {
                fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

                // FIXED (was: 'Resolving…' stranded forever, results never committed):
                // the failure face replaces the Resolving line — the honest note.
                expect(await screen.findByText(expectedNote)).toBeInTheDocument();
                expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
                expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();
                // The failure is disclosed: exact console identity + the refusal-family row.
                await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Save resolution failed:', expectedConsoleError));
                const failureRow = logService.addEntry.mock.calls.find(([type, entry]) => type === CAMPAIGN && entry.automationType === 'elemental_attunement_refused');
                expect(failureRow[1].description).toBe(expectedFailureLog);
                // The terminal failure face: NO summary ever raises (the gate is blocked),
                // no Close exists; the pre-failure result rows render on the face.
                expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
                expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
                expect(document.querySelectorAll('.abjure-results-list > div')).toHaveLength(expectedRowRows);
                // Cancel is the exit (no prompts pending); Retry ONLY on zero progress —
                // a retry can never double-apply damage or re-send prompts.
                expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
                if (retryOffered) {
                    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument();
                } else {
                    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
                }
                assertAfterExit();
                // The chain never rejected — the guard recorded NOTHING across the flow.
                expect(rejections).toEqual([]);
                // Cancel exits cleanly.
                fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
                expect(props.onClose).toHaveBeenCalledTimes(1);
                expect(rejections).toEqual([]);
            } finally {
                disarmUnguardedThenGuard();
            }
        });
    });

    it('FIXED (W10(a) face 3): the failure face\'s Retry RE-RUNS the resolve — a second throw returns to the failure face (no strand, no unhandled rejection)', async () => {
        diceRoller.rollExpression.mockImplementation(() => { throw diceErr; });
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedOverlayCombat(combatNpc);

        render(<ElementalAttunementModal {...makeProps({ activeOverlay: OVERLAY })} />);
        armUnguardedThenGuard();
        try {
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            expect(await screen.findByText('An error interrupted the resolution. No saves were rolled.')).toBeInTheDocument();
            expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);

            fireEvent.click(screen.getByRole('button', { name: /Retry/ }));

            await waitFor(() => expect(diceRoller.rollExpression).toHaveBeenCalledTimes(2));
            // The second attempt threw the same way: the failure face is back — the player
            // owns the retry loop, one attempt per click (no auto-retry, no timer).
            expect(screen.getByText('An error interrupted the resolution. No saves were rolled.')).toBeInTheDocument();
            expect(consoleSpy).toHaveBeenCalledTimes(2);
            expect(rejections).toEqual([]);
        } finally {
            disarmUnguardedThenGuard();
        }
    });

    it('FIXED (W10(a) rider): a resolve throw AFTER a player prompt was sent leaves the prompt LIVE — the failure face commits it, the save result resolves through the normal lane, Cancel appears only once it drains', async () => {
        // Player target first (its prompt queues), NPC target second (its damage roll
        // throws): the exact orphaned-prompt position — sendSavePrompt already fired
        // server-side when the throw happens.
        const orphanErr = new Error('engine failed mid-loop');
        diceRoller.rollExpression
            .mockImplementationOnce(() => ({ total: 5, rolls: [5], modifier: 0 }))
            .mockImplementation(() => { throw orphanErr; });
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedOverlayCombat(combatWithPlayer);

        const props = makeProps({ activeOverlay: OVERLAY });
        render(<ElementalAttunementModal {...props} />);
        armUnguardedThenGuard();
        try {
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // The failure face: the sent prompt is committed to pendingPrompts — the
            // LIVE save-result listener registers for it (the orphaned-prompt fix).
            const failureNote = 'An error interrupted the resolution. Saves already prompted resolve normally — their results apply when rolled.';
            expect(await screen.findByText(failureNote)).toBeInTheDocument();
            expect(document.querySelector('.abjure-result-pending')).toHaveTextContent('Player1: Waiting for save roll...');
            await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Save resolution failed:', orphanErr));
            // The orphaned prompt got its server-side prompt with the rolled rawDamage.
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith(CAMPAIGN, {
                promptId: expect.any(String), targetName: 'Player1', saveType: 'DEX', saveDc: 12, sourceName: PLAYER, rawDamage: 5,
            });
            // NO exit while the prompt is outstanding — closing now would unmount the
            // listener and re-orphan the prompt (the exact defect the rider fixes).
            expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();

            // The player rolls the save — the result resolves through the NORMAL lane
            // (flush canon: the listener registers in a passive effect — flush before dispatch).
            const [, promptData] = savePromptService.sendSavePrompt.mock.calls[0];
            await act(async () => {});
            fireEvent(window, new CustomEvent('save-result', {
                detail: { promptId: promptData.promptId, targetName: 'Player1', success: false, roll: 5, saveBonus: -3, total: 2, rawDamage: 5 },
            }));

            // The echoed rawDamage is the single source: 5 fire damage applied to Player1,
            // the prompt drained, the resolved row renders on the failure face.
            await waitFor(() => expect(applyDamageToTarget).toHaveBeenCalledWith(combatWithPlayer, 'Player1', 5, ['fire'], {
                campaignName: CAMPAIGN, characters: [combatWithPlayer.creatures[0]], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            }));
            expect(screen.queryByText('Waiting for save roll...', { selector: 'em' })).not.toBeInTheDocument();
            // The failure face is TERMINAL (the gate is blocked): the note stands, the
            // exits appear only now that the prompt drained (Cancel yes; Retry stays
            // refused — promptCount > 0 at outcome time, so a retry would re-send).
            expect(screen.getByText(failureNote)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
            expect(rejections).toEqual([]);

            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expect(rejections).toEqual([]);
        } finally {
            disarmUnguardedThenGuard();
        }
    });

    it('FIXED (W10(a) face 3, TOCTOU variant): combat cleared between enumeration and resolve — the declared noCombat outcome exits honestly (no strand)', async () => {
        // Enumeration sees the roster (mockReturnValueOnce); the resolve reads the
        // default null — the admin-clear seam between the two reads. The OLD graceful
        // empty return resolved with zero results/prompts and left the results>0
        // summary gate never firing (the strand); the outcome now declares it.
        combatData.getCombatSummary.mockReturnValueOnce(combatNpc);
        aoeService.getAffectedCreatures.mockReturnValue(combatNpc.creatures.map(c => ({ creature: c })));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const props = makeProps({ activeOverlay: OVERLAY });
        render(<ElementalAttunementModal {...props} />);
        armUnguardedThenGuard();
        try {
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            expect(await screen.findByText('The combat state was unavailable when the resolution began — combat may have ended or been cleared. No saves were rolled.')).toBeInTheDocument();
            expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
            await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] Save resolution failed — no combat summary at resolve time.'));
            // The refusal-family disclosure row (exact bytes).
            const failureRow = logService.addEntry.mock.calls.find(([type, entry]) => type === CAMPAIGN && entry.automationType === 'elemental_attunement_refused');
            expect(failureRow[1].description).toBe('Elemental Attunement (Fire) resolution failed — the combat state was unavailable when the resolution began (combat may have ended or been cleared). No saves were rolled. No summary was committed and no attunement flags or duration clock were stamped.');
            // Zero progress → Retry + Cancel both offered; nothing was written.
            expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(rejections).toEqual([]);
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
        } finally {
            disarmUnguardedThenGuard();
        }
    });

    // ── fixpass#816 (#744-family leg 2): admin-clear external stranding.
    //    The admin-clear lane null-echoes every live savePrompt-* key before
    //    the wipe (campaigns-admin.js publishPromptRetireEchoes; campaign
    //    DELETE now rides the same seam). SavePromptModal retires its queued
    //    prompt on that echo SILENTLY — no producer event — so pendingPrompts
    //    used to strand forever on "Waiting for save roll..." with NO exit.
    //    The modal now detects a null echo naming a PENDING prompt and exits
    //    honestly (mirror #744): refuse-drain + TERMINAL failure face +
    //    Cancel-only. The detection's false-positive guard is the
    //    pending-membership check — the post-drain pins below prove it. ──
    describe('FIXED (fixpass#816, #744-family leg 2): admin-clear external stranding — the prompt-retire echo exits honestly instead of stranding', () => {
        const EXTERNAL_CLEAR_NOTE = 'The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect. The manifestation did not complete — no summary is shown and no attunement flags or duration clock were stamped.';

        it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL failure face — no summary, no stamp, Cancel-only', async () => {
            seedOverlayCombat(combatPlayerOnly);
            const props = makeProps({ activeOverlay: OVERLAY });
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            render(<ElementalAttunementModal {...props} />);

            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            // The prompt queues and the detection Subscriber registers (the
            // processing phase is the only phase that can hold pendingPrompts).
            await waitFor(() => expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1));
            await waitFor(() => expect(subscribeToSSE).toHaveBeenCalledTimes(1));
            const [, promptData] = savePromptService.sendSavePrompt.mock.calls[0];
            expect(document.querySelector('.abjure-result-pending')).toHaveTextContent('Player1: Waiting for save roll...');

            // The GM admin-clears mid-prompt: the retire seam null-echoes the
            // prompt's exact key (the per-promptId shape is the ONLY shape
            // this modal produces).
            const handler = subscribeToSSE.mock.calls.at(-1)[1];
            act(() => {
                handler({ key: `change-${CAMPAIGN}-savePrompt-Player1-${promptData.promptId}`, data: null });
            });

            // The stranded prompt is refused: the "Waiting..." row is gone,
            // the honest refusal row stands in its place (the file's own
            // row-census idiom — the row text carries the target name).
            expect(screen.queryByText('Waiting for save roll...', { selector: 'em' })).not.toBeInTheDocument();
            const resultRows = document.querySelectorAll('.abjure-results-list > div');
            expect(resultRows).toHaveLength(1);
            expect(resultRows[0]).toHaveTextContent('Player1: Save refused — no effect');
            // The TERMINAL failure face: the honest note, no summary, no Close
            // (the gate is blocked — an incomplete manifestation never stamps).
            expect(screen.getByText(EXTERNAL_CLEAR_NOTE)).toBeInTheDocument();
            expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
            // Cancel-only: progress exists (promptCount ≥ 1 at detection) — a
            // retry could re-apply damage or re-send prompts (the landed
            // zero-progress Retry doctrine).
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
            // The console disclosure (exact line).
            expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] External clear detected — the save prompt for Player1 can no longer be answered; refusing the stranded prompt.');
            // The durable record — EXACTLY two rows (the per-prompt refusal +
            // the aggregate face disclosure), exact bytes, save-lane row
            // vocabulary (the player-save lane's refusal-row shape).
            expect(logService.addEntry).toHaveBeenCalledTimes(2);
            const refusalRow = logService.addEntry.mock.calls.find(([type, entry]) => type === CAMPAIGN && entry.description.startsWith('Elemental Attunement (Fire) refused for Player1'));
            expect(refusalRow[1]).toMatchObject({
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'DEX',
                saveDc: 12,
                description: 'Elemental Attunement (Fire) refused for Player1 — the campaign state was cleared or deleted externally while the save prompt was in flight — the prompt can no longer be answered. No effect applied — no damage written.',
            });
            const aggregateRow = logService.addEntry.mock.calls.find(([type, entry]) => type === CAMPAIGN && entry.description.startsWith('Elemental Attunement (Fire) — the campaign'));
            expect(aggregateRow[1]).toMatchObject({
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                description: 'Elemental Attunement (Fire) — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No summary was committed and no attunement flags or duration clock were stamped.',
            });
            // Zero game-state writes — the refusal wrote the log and NOTHING
            // else: no damage, no attunement flags, no clock.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(arms).toEqual([]);
            // Cancel exits cleanly — the player is never stranded.
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution', async () => {
            seedOverlayCombat(combatPlayerOnly);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);

            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            await waitFor(() => expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1));
            const [, promptData] = savePromptService.sendSavePrompt.mock.calls[0];

            // The player rolls — the result resolves through the NORMAL lane
            // (flush canon: the listener registers in a passive effect — flush
            // before dispatch). The drain runs SYNCHRONOUSLY on the window
            // event, before SavePromptModal's clearPrompt DELETE could publish
            // the cleared-key echo (submitResultAndClear dispatches :375 →
            // clearPrompt :393) — the promptId is already out of
            // pendingPrompts when the echo arrives.
            await act(async () => {});
            fireEvent(window, new CustomEvent('save-result', {
                detail: { promptId: promptData.promptId, targetName: 'Player1', success: false, roll: 5, saveBonus: -3, total: 2, rawDamage: 5 },
            }));
            await waitFor(() => expect(applyDamageToTarget).toHaveBeenCalledTimes(1));
            // The healthy resolution stands: the summary gate opened.
            await screen.findByRole('button', { name: /Close/ });

            // The trailing hygiene echo for the SAME key arrives (the prompt's
            // key DELETE — every client's Roll-Done publishes it).
            const handler = subscribeToSSE.mock.calls.at(-1)[1];
            act(() => {
                handler({ key: `change-${CAMPAIGN}-savePrompt-Player1-${promptData.promptId}`, data: null });
            });

            // INERT: the summary face still shows the NORMAL resolved row —
            // no refusal row, no failure face, no extra log rows. The
            // membership check (the promptId already drained) is the
            // falsifier: without it EVERY healthy resolve would false-positive
            // into the external-clear face.
            expect(document.querySelector('.aoe-results')).toHaveTextContent('Failed');
            expect(document.querySelector('.aoe-results')).not.toHaveTextContent('refused');
            expect(screen.queryByText(/cleared or deleted externally/)).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Close/ })).toBeInTheDocument();
            expect(logService.addEntry.mock.calls.filter(([, entry]) => entry.type === 'automation')).toEqual([]);
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        });

        it('two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
            seedOverlayCombat(combatTwoPlayers);
            const props = makeProps({ activeOverlay: OVERLAY });
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            // Sequential pinned randoms so the two promptIds are distinct
            // (the player-save lane's idiom): the globally pinned 0.5 would
            // give BOTH prompts the same suffix — two prompts sharing a
            // promptId drain together (the refuse drain filters by promptId),
            // which is not this scenario.
            const rolls = [0.5, 0.75];
            vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
            render(<ElementalAttunementModal {...props} />);

            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            await waitFor(() => expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(2));
            const [, prompt1] = savePromptService.sendSavePrompt.mock.calls[0];
            const [, prompt2] = savePromptService.sendSavePrompt.mock.calls[1];

            const handler = subscribeToSSE.mock.calls.at(-1)[1];
            // Echo 1 — Player1's key: refuse P1, raise the face.
            act(() => {
                handler({ key: `change-${CAMPAIGN}-savePrompt-Player1-${prompt1.promptId}`, data: null });
            });
            expect(document.querySelector('.abjure-results-list > div')).toHaveTextContent('Player1: Save refused — no effect');
            // Echo 2 — Player2's key: refuse P2; the face (and its aggregate
            // row) is raised EXACTLY ONCE — the synchronous ref gate survives
            // the flush (the claimedPromptIdsRef same-flush doctrine).
            act(() => {
                handler({ key: `change-${CAMPAIGN}-savePrompt-Player2-${prompt2.promptId}`, data: null });
            });

            // Both stranded prompts are refused; both rows render.
            const resultRows = document.querySelectorAll('.abjure-results-list > div');
            expect(resultRows).toHaveLength(2);
            expect(resultRows[0]).toHaveTextContent('Player1: Save refused — no effect');
            expect(resultRows[1]).toHaveTextContent('Player2: Save refused — no effect');
            expect(screen.queryByText('Waiting for save roll...', { selector: 'em' })).not.toBeInTheDocument();
            // The terminal face: Cancel-only, no summary, no Retry.
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
            // The log: exactly THREE rows — two per-prompt refusals + ONE
            // aggregate face disclosure (never doubled).
            expect(logService.addEntry).toHaveBeenCalledTimes(3);
            const aggregateRows = logService.addEntry.mock.calls.filter(([type, entry]) => type === CAMPAIGN && entry.description.startsWith('Elemental Attunement (Fire) — the campaign'));
            expect(aggregateRows).toHaveLength(1);
            const refusalRows = logService.addEntry.mock.calls.filter(([type, entry]) => type === CAMPAIGN && entry.description.startsWith('Elemental Attunement (Fire) refused for Player'));
            expect(refusalRows).toHaveLength(2);
            // Console disclosures — TWO per detection: the detection line
            // (exact, below) + the refusal-result line refusePlayerSaveResolution
            // already owns (its exact shape is the player-save lane's pin).
            expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] External clear detected — the save prompt for Player1 can no longer be answered; refusing the stranded prompt.');
            expect(consoleSpy).toHaveBeenCalledWith('[ElementalAttunementModal] External clear detected — the save prompt for Player2 can no longer be answered; refusing the stranded prompt.');
            expect(consoleSpy).toHaveBeenCalledTimes(4);
        });
    });
});
