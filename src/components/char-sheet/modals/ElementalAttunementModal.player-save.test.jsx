// @maintained-by-ai 2026-12-18
/**
 * ElementalAttunementModal — PLAYER SAVE RESOLUTION lane (queuePlayerSavePrompt dispatch +
 * the 'save-result' window listener contract: live bus anchor + direct event dispatch, unique
 * promptIds, exact damage/effect commits through LIVE stores).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx  — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as rendered, non-mutation.
 * - .phase-flow.test.jsx      — element→targets→processing→summary transitions, DC math,
 *                                map-overlay loading, overlay click-to-close guard, pending→summary
 *                                gate master chain (this lane consumes the gate, never re-pins it).
 * - .npc-save.test.jsx        — NPC save math, NPC store writes, NPC log rows, persistAndNotify
 *                                order (its pending-gated player fixtures prove PROCESSING; this lane
 *                                owns the RESOLUTION behind the gate).
 * - .summary.test.jsx         — onClose invocation, expiration log DESCRIPTION text variants.
 * - .deactivation.test.jsx    — handleResultsClose commit payloads, §39 single-clock order,
 *                                double-commit defect pin, inertness. Close is NEVER clicked here.
 * - .error-handling.test.jsx  — NPC addEntry/loadMapData/addExpiration REJECTION lanes and the
 *                                unguarded .then pins. PER ITS HEADER: the player addEntry rejection
 *                                lanes ('Error logging player save:' / 'Error logging player effect:')
 *                                stay OWNED HERE, pinned below with commit-survival through live
 *                                cells. (Their header cites this file's ':290-340' — stale; the
 *                                rejection lane now sits at the file bottom.)
 * - .save-dismissed.test.jsx  — the 'save-dismissed' drain lane. This lane NEVER dispatches it.
 * This lane owns: the exact prompt payloads per element branch (damage / speed_reduction), unique
 * promptIds, save-result resolution — exact 'roll' and 'ability_use' log rows, exact HP writes
 * THROUGH the live summary fixture (half on save / full on fail), speed_reduction written through
 * the live store on the TARGET's key, the Thunder player-side push te (Wave 7(a) — canonical
 * campaign-bucket registerTargetEffect lane + the `if (!success)` gate), the pending-gate per
 * promptId (out-of-order dispatch), junk/unknown-promptId drops, listener teardown on unmount,
 * and the player addEntry rejection lanes.
 *
 * TRIMMED (2026-12-13 audit):
 * - Lightning arm of the DISPATCH it.each — REMOVED, the describe is now a single Fire `it`:
 *   the arm's only unique byte was the '1d8' formula at the queue call site, and that data
 *   constant is pinned end-to-end by siblings (.elemental-data pins the picker note derived
 *   from elementData.damage; .summary's Lightning resolution line renders r.formula — the same
 *   field, :108). Family canon (.npc-save header): Lightning shares Fire's exact damage branch,
 *   only data constants differ. The Fire arm still pins rollExpression at the queue call site.
 * STRENGTHENED (2026-12-13):
 * - Cold append test → 2-arm it.each: added the DEDUPE edge (target already carries
 *   speed_reduction → the guard at :294-297 re-writes the array UNCHANGED, no duplicate).
 *   Unpinned family-wide before this pass (npc-save's Cold arm seeds an empty list).
 *
 * TRIMMED (2026-11-27 audit, same-branch deletions with rationale):
 * - 'two player targets get unique pinned promptIds' test — FOLDED INTO the out-of-order gate
 *   test below (identical 2-target fixture + identical sequential Math.random pins): the gate
 *   test's exact 2-call sendSavePrompt toEqual is a strictly STRONGER byte-pin of the same
 *   payloads and promptId uniqueness than the deleted waitFor-count-then-inspect.
 * - Lightning arm of the damage-resolution it.each — '1d8' element→dice bytes are already
 *   pinned by the Lightning DISPATCH arm (rollExpression('1d8') + exact prompt payload); the
 *   resolution SHAPE is pinned by the Fire fail/save arms. Nothing weaker, one fewer render.
 * - CreatureSelectionModal mock — PURGED (#1911/#1974 unreachable-modal method): this lane
 *   always passes activeOverlay, so phase goes targets→processing and the creatureSelection
 *   mount is structurally unreachable. Its import chain (spellOverlayService → mapsService /
 *   combatData / useRuntimeState) resolves entirely onto already-mocked paths, so the real
 *   module import is inert.
 * - combatData mock key `setCombatSummaryCache` — PURGED phantom (#1910): the component
 *   imports getCombatSummary ONLY; nothing in this file touches the cache setter.
 *
 * FIXED (Wave 7(a), owner ruling 2026-12-18 — was: FLAG 'Thunder push has NO player-side
 * IMPLEMENTATION', adjudicated 2026-12-14 and pinned-not-fixed in the Thunder arm): the
 * PLAYER chain (queuePlayerSavePrompt → save-result → applyAttunementSaveDamage/Effect)
 * implemented damage + speed_reduction ONLY — the NPC face got its push chain in the
 * 2026-12-14 Thunder dispatch fix (.npc-save FIXED note: resolveNpcPushResult composes
 * damage + applyNpcPush), but PLAYER targets never received Thunder's 10 ft push. The owner
 * ruled W7(a) BUILD THE PLAYER-SIDE PUSH RESOLVER: the player face now wires the SAME
 * canonical registerTargetEffect push lane as the NPC face's applyNpcPush (fixpass#35 —
 * precedents WM-006 applyPushMastery + CLA-393 wrathOfTheSeaHandler) via applyPlayerPush,
 * gated on the FAILED save and applied AFTER the damage — the adjudicated damage-first
 * ordering STANDS (reordering would route Thunder into the speed_reduction lane and
 * silently drop its 1d6). The Thunder arm below pins the completed feature: the failed save
 * lands the 1d6 AND the canonical campaign-bucket push te (exact row, live cell — the
 * .npc-save Thunder pin idiom); the saved arm pins the `if (!success)` push gate.
 * FIXED (run2#1977 — ElementalAttunementModal player save-result listener integrity, THREE
 * legs in ONE dispatch 2026-12-15; each leg re-verified live at current component bytes first,
 * each honest pin below flipped to the FIXED behavior — never deleted):
 * - LEG (a) FIXED — DOUBLE-ROLL/divergence GONE: applyAttunementSaveDamage no longer re-rolls
 *   rollExpression for the log's `rolls`; the log row AND the damage math consume the SAME
 *   event-echoed rawDamage (the queue rolled ONCE at prompt time — SavePromptModal
 *   buildResultDispatchDetail round-trips current.rawDamage). Fleet canon: the four named
 *   condition-lane siblings (greaseAreaSaveHandler/sleetStormHandler/webAreaSaveHandler/
 *   reactionSaveHealHandler) all echo the event's fields (never re-roll);
 *   useLoggedDiceRollEventHandlers.buildSaveDamageLogData echoes the queue record's
 *   rolls+total as ONE consistent set; DivineSparkModal echoes its single roll everywhere.
 *   rolls [rawDamage] (the queue formulas are single-die, modifier-free — 1d10/1d8/1d6),
 *   total rawDamage, modifier 0 — the row can no longer contradict itself ([5] rolled,
 *   total 8). The .summary face pin ([8] = 8) flips with it.
 * - LEG (b) FIXED — `detail.rawDamage ?? 0` REMOVED (no-fallback doctrine: the fabricated
 *   zero is gone and must never return as a ??-chain). A damage-branch save-result WITHOUT
 *   the echo REFUSES loudly: named console.error + 'elemental_attunement_refused' log row
 *   (this file's own refusal-row pattern, the duration-abort lane) + neutral refused result
 *   row + prompt drain (the save-dismissed drain discipline) — zero damage writes, the
 *   processing gate still opens. The Cold effect lane queues NO rawDamage by design and is
 *   untouched by the guard (its normal-resolution pins below prove the guard does not misfire).
 * - LEG (c) FIXED — a save-result arriving while getCombatSummary is null is no longer
 *   silently DROPPED after the promptId lookup: same loud refusal shape (the guard stays
 *   PRE-BRANCH — its defect position — so BOTH the damage and effect lanes refuse rather
 *   than strand). The prompt can never strand pending forever with no log.
 * - ElementalAttunementModal.jsx:652-673,728 — inline styles (picker + resolved note): the
 *   same no-inline-styles flag as .deactivation/.elemental-data lanes (their headers cite the
 *   corrected ':652-671,728' / ':652-667,728'); inherited, not fixed here.
 * FIXED (fixpass#645, 2026-12-18 — DOUBLE-RESISTANCE): applyAttunementSaveDamage passed the
 * LOCALLY PRE-REDUCED finalDamage with `ignoreResistance:false` → the engine RE-APPLIED
 * resistance (applyDamage.js:1302) → a resistant target was halved TWICE (floor(raw/4)
 * applied) while the log row and summary line claimed floor(raw/2) (#628 claim-mismatch
 * face). Flipped to the SaveAttackAoeModal convention (:151/:260 — pre-reduced +
 * `ignoreResistance:true`); the 3 convention arg pins flipped with it. Harness: the
 * applyDamageToTarget stub is now the same ENGINE-CONTRACT MIRROR as .npc-save (runs the REAL
 * resistance function over the incoming value unless ignoreResistance — no restated rule
 * logic); the lane's identity resistance mock gains a harness escape hatch
 * (__realComputeDamageAfterResistancesWithDetails) so the new RESISTANT-target regression
 * re-arms the REAL local math for its test (the afterEach re-arms the identity default).
 *
 * FLAKE HARDENING (2026-11-27, family flush canon #1922/#1970/#1976 — the load-sensitivity fix
 * is assert-the-settled-state-after-an-explicit-flush, not poll-and-hope): every waitFor that
 * polled SYNCHRONOUS state — the save-result listener registration, the 2-target pending rows,
 * addEntry call bytes, live-cell condition writes, the live applyDamage HP movement, and the
 * rejection-lane console.error — is replaced by `await act(async () => {})` microtask+effect
 * flushes followed by DIRECT asserts. The only remaining polling primitives are findByText
 * (the overlay→processing .then microtask) and findByRole('Close') (the passive
 * pending→summary transition), both riding the pinned 3000ms budget below.
 *
 * Anti-vacuity: live runtime store (cells inspected directly — a never-issued commit is a missing
 * cell, not a call-recorder echo); LIVE applyDamage mutates the ONE by-identity combat fixture so
 * HP movement is proven on the summary itself; frozen Date.now pins promptIds and timestamps
 * exactly ('{ts}-i' / '{ts}-r' from pinned Math.random 0.5/0.75 — dice AND ids are deterministic);
 * exact full log rows field-by-field (the mock.calls toEqual is itself the count+payload pin —
 * no separate toHaveBeenCalled() preamble); exact full-line summary text; role-scoped queries;
 * frozen inputs; fresh vi.fn onClose per render; mockReset + re-arm per test; ONE addEventListener
 * spy pair (no shadowing re-spies); no bare setTimeout, no timers of any kind on this seam.
 */
import { render, screen, fireEvent, act, cleanup, configure } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Flake hardening (registered ⚠ bugs.md:552 'Lightning failure' exact-roll-row; sightings
// #158/#161/#163/#168, batch183/184 fix era) ──
// Mechanism chain, exhaustively eliminated before pinning: (1) RNG is NOT live on this seam —
// every die is mocked (the diceRoller vi.mock below) or event-echo-fed (detail.rawDamage),
// promptIds are frozen (Math.random 0.5 / Date.now FROZEN_TS in beforeEach), and the modal's
// only raw-Math.random d20 (ElementalAttunementModal.jsx:396) is on the NPC branch,
// unreachable for type:'player' targets; fix#169's unseeded siblings never execute here.
// (2) Cross-file leak structurally impossible — vitest default forks pool gives this file its own
// process/module registry; setup.js externals are inert mocks; no disk path (addEntry /
// persistAndNotify / loadMapData are lane-mocked). (3) Wall-clock: no game timers on this seam.
// SOLE live mechanism: React passive-effect flush starvation under full-suite CPU contention.
// Archived stall bytes: batch183 :473 waitFor expired at 1023ms, batch184 :533 at 1020ms,
// batch161 file 1425ms. PRIMARY fix (2026-11-27 flush canon): sync-settled state is asserted
// DIRECTLY after an explicit `await act(async () => {})` flush — no polling budget involved.
// The live-listener anchor (saveResultBusLive) makes the save-result event un-losable. The
// remaining findBy calls still ride a budget, so pin 3000ms (3x observed worst 1.6s, bounded,
// far below the 5000ms test timeout) instead of the 1s default: a wrong or missing commit
// still fails byte-exact, it merely gets patience, not slack.
configure({ asyncUtilTimeout: 3000 });

// ── Live runtime store (anti-vacuous): condition/push writes land here; cells inspected directly ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
        // Wave 7(a): the player-side push resolver loads the REAL
        // targetEffectDefinitions → targetEffectsBucket chain, whose empty-bucket
        // evict branch imports deleteRuntimeKey. This lane never empties the bucket
        // (the push te is a one-row append), so it stays uncalled — declared so the
        // mock stays store-faithful to the module surface instead of a missing-export
        // undefined (.npc-save precedent).
        deleteRuntimeKey: vi.fn(),
    };
});

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

// LIVE applyDamage: mutates the fixture's currentHp so "damage applied / halved / zero"
// is proven on the summary object itself, not on a call-args echo. fixpass#645: the stub is
// an ENGINE-CONTRACT MIRROR — it runs the REAL resistance function over the incoming value
// unless the caller set ignoreResistance (applyDamage.js:1302), same as .npc-save.
vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => {
    const original = await importOriginal();
    return {
        ...original,
        // Harness escape hatch (fixpass#645): the REAL resistance math, so the
        // RESISTANT-target regression can re-arm this lane's identity mock below with the
        // real implementation per-test — no restated rule logic. The component never reads
        // this export.
        __realComputeDamageAfterResistancesWithDetails: original.computeDamageAfterResistancesWithDetails,
        computeDamageAfterSave: vi.fn((damage, success, dcSuccess) => {
            if (dcSuccess === 'half') return success ? Math.floor(damage / 2) : damage;
            return damage;
        }),
        // Identity on this lane's empty-resistance fixtures (the pre-#645 harness default);
        // the RESISTANT-target regression re-arms the real implementation for its test.
        computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
        // Engine-contract mirror (fixpass#645): the REAL engine re-runs the resistance math
        // over the incoming value unless the caller sets ignoreResistance (applyDamage.js:1302).
        // This stub runs the SAME real resistance function (no restated rule logic) so the
        // halve-ONCE convention is proven behaviorally: pre-reduced + true halves once;
        // pre-reduced + false halves twice (the RESISTANT-target regression catches the
        // revert on the HP face).
        applyDamageToTarget: vi.fn((summary, targetName, damage, damageTypes, opts = {}) => {
            const creature = summary?.creatures?.find(c => c.name === targetName);
            if (!creature) return;
            const res = original.computeDamageAfterResistancesWithDetails({
                rawDamage: damage,
                damageTypes,
                resistances: creature.resistances || [],
                immunities: creature.immunities || [],
                ignoreResistance: opts.ignoreResistance ?? false,
            });
            creature.currentHp = Math.max(0, creature.currentHp - res.finalDamage);
        }),
    };
});

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(() => []),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./shared/AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
}));

// CreatureSelectionModal is NOT mocked (2026-11-27 purge of the unreachable-modal mock):
// every render here passes activeOverlay, so phase jumps targets→processing and the
// creatureSelection mount can never occur. The real module's import chain lands entirely
// on paths this file already mocks, so importing it is inert.

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../services/rules/combat/applyDamage.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';

const { cells } = runtime;
const { applyDamageToTarget } = applyDamage;

// ── Fixtures (frozen where the component must not mutate; creature HP stays mutable —
//    the live applyDamage mock moves it) ──

const PLAYER = 'Monk1'; // the attuning monk (attacker); prompt sourceName
const CAMPAIGN = 'test-campaign';
const OVERLAY = Object.freeze({ type: 'sphere' });
const FROZEN_TS = 1737000000000;
// Pinned Math.random → promptId suffix is exact: (0.5).toString(36).slice(2,9)==='i',
// (0.75)→'r'. promptIds therefore equal `${FROZEN_TS}-i` / `${FROZEN_TS}-r`.
const PROMPT_ID_1 = `${FROZEN_TS}-i`;
const PROMPT_ID_2 = `${FROZEN_TS}-r`;

// DC = 8 + WIS 1 + PROF 3 = 12 (DC math owned by .phase-flow — consumed as given here).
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

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        activeOverlay: OVERLAY,
        ...overrides,
    };
}

function makePlayer(name, currentHp, dexSave, resistances = []) {
    return { name, type: 'player', currentHp, maxHp: currentHp, saveBonuses: { dex: dexSave }, resistances, immunities: [] };
}

// ONE summary per test, handed back by identity; exact-arg/identity assertions prove the
// component consumed THIS fixture and mutated THESE creatures.
function seedPlayers(...players) {
    const summary = Object.freeze({ creatures: Object.freeze(players) });
    combatData.getCombatSummary.mockReturnValue(summary);
    aoeService.getAffectedCreatures.mockReturnValue(players.map(c => ({ creature: c })));
    return summary;
}

function clickElement(element) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${element}`) }));
}

async function clickElementAndWaitForPrompt(element) {
    clickElement(element);
    // Legitimately async: the prompt queue lands via the processing-effect .then
    // microtask (ElementalAttunementModal.jsx:478), so the row rides findByText.
    await screen.findByText(/Waiting for save roll/);
    // Anti-lost-event anchor: flush any still-pending passive effect, then assert the
    // bus is LIVE before dispatching (never poll-and-hope: saveResultBusLive is sync
    // bookkeeping, #1976 direct-assert method).
    await act(async () => {});
    expect(saveResultBusLive()).toBeGreaterThan(0);
}

function dispatchSaveResult(detail) {
    return act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });
}

function pendingRows() {
    return Array.from(document.querySelectorAll('.abjure-result-pending'));
}

// ── save-result bus registration anchor (flake fix CI #183 / #184) ──
// The modal registers its 'save-result' listener in a passive effect keyed on
// pendingPrompts (ElementalAttunementModal.jsx:485-548; add/remove at :542-546). Under full-suite CPU contention
// findByText can resolve BEFORE that passive flush lands, so dispatchSaveResult hit a bus
// nobody listened on: the prompt stayed pending forever and the count-anchored waitFors
// timed out (observed victims: Thunder damage lane, Cold speed_reduction append lane).
// Spying add/removeEventListener (pass-through) gives a live-listener anchor: dispatch
// only once the bus demonstrably has a receiver. Assertions are unchanged — every commit
// call-count pin and exact-byte check still runs at the same strength, just re-anchored
// onto state bytes with the call pins folded in immediately after settle.
let addSpy, removeSpy;

function saveResultBusLive() {
    return addSpy.mock.calls.filter(([type]) => type === 'save-result').length
        - removeSpy.mock.calls.filter(([type]) => type === 'save-result').length;
}

// ── Setup / teardown ──

beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // promptId suffix 'i' (second prompt: 0.75 → 'r')
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS); // promptId prefix AND log timestamps
    // Pass-through spies: record (do not intercept) the modal's save-result registration so
    // saveResultBusLive() can gate dispatch (flake fix CI #183/#184 — see anchor above).
    addSpy = vi.spyOn(window, 'addEventListener');
    removeSpy = vi.spyOn(window, 'removeEventListener');
});

// House rule: mockReset (not clearAllMocks/resetAllMocks) + re-arm; live cells wiped;
// Math/Date spies restored.
afterEach(() => {
    cleanup();
    cells.clear();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    // fixpass#645: the identity resistance default is re-armed per test (the
    // RESISTANT-target regression swaps in the REAL implementation for its test only).
    applyDamage.computeDamageAfterResistancesWithDetails.mockReset().mockImplementation(({ rawDamage }) => ({ finalDamage: rawDamage }));
    const liveApply = applyDamageToTarget.getMockImplementation();
    applyDamageToTarget.mockReset().mockImplementation(liveApply);
    savePromptService.sendSavePrompt.mockReset();
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    persistAndNotify.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal — player save resolution', () => {

    describe('save prompt dispatch (queuePlayerSavePrompt)', () => {
        // TRIMMED (2026-12-13): the Lightning arm of the old it.each — only unique byte was the
        // '1d8' formula, a data constant pinned end-to-end by .elemental-data (picker note) and
        // .summary (Lightning resolution line); Lightning shares Fire's exact damage branch
        // (.npc-save header canon). Fire pins the branch + the rollExpression call site.
        it('Fire queues ONE prompt with the rolled rawDamage and exact fields, persists once, writes nothing early', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            // Exact full payload — rawDamage is present (damage branch) and equal to the pinned roll.
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([[CAMPAIGN, {
                promptId: PROMPT_ID_1,
                targetName: 'Player1',
                saveType: 'DEX',
                saveDc: 12,
                sourceName: PLAYER,
                rawDamage: 5,
            }]]);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
            // Resolution is DEFERRED behind the prompt: no damage, no store writes, one persist
            // of the SAME summary (the player lane must still persist the encounter state).
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(p1.currentHp).toBe(20);
            expect(cells.size).toBe(0);
            expect(persistAndNotify.mock.calls).toEqual([[summary, CAMPAIGN]]);
            // The prompt shows in the processing lane while it waits.
            expect(pendingRows()).toHaveLength(1);
            expect(pendingRows()[0].textContent).toBe('Player1: Waiting for save roll...');
        });

        it('Cold queues the effect prompt with NO rawDamage key at all (speed_reduction branch)', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Cold');

            // toEqual (not toMatchObject): the rawDamage KEY must be ABSENT, not undefined-ish.
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([[CAMPAIGN, {
                promptId: PROMPT_ID_1,
                targetName: 'Player1',
                saveType: 'DEX',
                saveDc: 12,
                sourceName: PLAYER,
            }]]);
            // Cold rolls no dice.
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        });

        // TRIMMED (2026-11-27): the standalone "two player targets get unique pinned
        // promptIds" test folded into the out-of-order gate test below — same 2-target
        // fixture, same sequential Math.random pins; its exact 2-call payload toEqual is a
        // stronger byte-pin of payload + id-uniqueness than a waitFor-count-then-inspect.
    });

    describe('save-result resolution — damage path (applyAttunementSaveDamage)', () => {
        it.each([
            {
                element: 'Fire', formula: '1d10', damageType: 'fire',
                detail: { success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 5 },
                saveResult: 'failure', finalDamage: 5, expectedHp: 15, preResistanceRawDamage: 5,
                line: 'Player1: Failed (d20 5+3 = 8). 1d10 fire: 1d10 [5] = 5 → 5 fire damage',
            },
            {
                element: 'Fire', formula: '1d10', damageType: 'fire',
                detail: { success: true, roll: 15, saveBonus: 3, total: 18, rawDamage: 5 },
                saveResult: 'success', finalDamage: 2, expectedHp: 18, preResistanceRawDamage: 2,
                line: 'Player1: Saved (d20 15+3 = 18). 1d10 fire: 1d10 [5] = 5 → 2 fire damage',
            },
            // TRIMMED (2026-11-27): Lightning arm removed — its '1d8'→dice + payload bytes
            // are pinned by the Lightning DISPATCH arm; resolution shape is pinned by Fire.
        ])('$element $saveResult: exact roll row, exact applyDamage opts, HP moved THROUGH the live fixture', async ({ element, formula, damageType, detail, saveResult, finalDamage, expectedHp, preResistanceRawDamage, line }) => {
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt(element);

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', ...detail });

            // Exact full row of the damage resolver — every field, frozen timestamp. The
            // handler commits SYNCHRONOUSLY inside the dispatched event (act has already
            // flushed), so this toEqual is itself the one-call count+payload pin (#1922:
            // no-op waitFor preamble deleted).
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'dex',
                saveDc: 12,
                saveResult,
                saveRoll: detail.roll,
                saveBonus: detail.saveBonus,
                saveRawRolls: [detail.roll],
                timestamp: FROZEN_TS,
                formula,
                rolls: [5],
                total: detail.rawDamage,
                modifier: 0,
                damageType,
                finalDamage,
            }]]);
            // Damage applied through the live mutator: exact call args (characters = the player
            // creatures of the summary) AND the HP that actually moved on the fixture.
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', finalDamage, [damageType], {
                campaignName: CAMPAIGN, characters: [p1], ignoreResistance: true, preResistanceRawDamage, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(p1.currentHp).toBe(expectedHp);
            // No conditions on a damage element; target's condition cell stays unwritten.
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            // The prompt is consumed and the exact summary line renders behind the gate.
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe(line);
        });

        it('FIXED (leg a): the event rawDamage is the SINGLE source — the log row echoes it; no re-roll, no self-contradiction', async () => {
            // (run2#1977 leg a — was: 'FLAG pinned: the log can contradict its own re-rolled
            // dice') Feed an echo (8) that differs from the mocked queue dice (5): the resolver
            // consumes the echo for BOTH the math AND the log — rolls [8] = total 8, consistent.
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 8 });

            // rolls:[8] is the ECHO projection — NOT a fresh re-roll; total/finalDamage come
            // from the SAME echo. The row cannot contradict itself anymore.
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 5,
                saveBonus: 3,
                saveRawRolls: [5],
                timestamp: FROZEN_TS,
                formula: '1d10',
                rolls: [8],
                total: 8,
                modifier: 0,
                damageType: 'fire',
                finalDamage: 8,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', 8, ['fire'], {
                campaignName: CAMPAIGN, characters: [p1], ignoreResistance: true, preResistanceRawDamage: 8, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(p1.currentHp).toBe(12); // 20 − echo(8), full on a failed save
            // The dice rolled EXACTLY ONCE — at the queue. The resolver rolls NOTHING
            // (the regression guard against re-introducing the resolve-time re-roll).
            expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
            // The summary face re-displays the SAME echo — self-consistent [8] = 8
            // (the .summary lane owns the NPC-mix face; this is the player-only face).
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.textContent).toBe('Player1: Failed (d20 5+3 = 8). 1d10 fire: 1d10 [8] = 8 → 8 fire damage');
        });

        // fixpass#645 (DOUBLE-RESISTANCE regression — mutant-discriminating, the
        // applyAttunementSaveDamage site): a RESISTANT target's damage must halve ONCE. This
        // lane's identity resistance mock is re-armed with the REAL
        // computeDamageAfterResistancesWithDetails for this test (the harness escape hatch —
        // no restated rule logic), so the local pre-reduction actually halves: 5 → 2. The
        // pre-reduced 2 must ride with ignoreResistance:true (the SaveAttackAoeModal
        // :151/:260 convention); the engine-contract mirror must NOT halve again. Revert the
        // convention (ignoreResistance:false) and the mirror halves the pre-reduced 2 again →
        // HP 19 instead of 18 AND the arg pin flips — RED on both faces.
        it('fire-resistant player (failed save): halves ONCE — the pre-reduced 2 rides with ignoreResistance:true, HP moves exactly the claimed 2', async () => {
            applyDamage.computeDamageAfterResistancesWithDetails.mockImplementation(applyDamage.__realComputeDamageAfterResistancesWithDetails);
            const p1 = makePlayer('Player1', 20, 3, ['fire']);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 5 });

            // Exact full row — the log claims the halve-ONCE number (#628 discipline: the log
            // cannot claim more than the engine applies).
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 5,
                saveBonus: 3,
                saveRawRolls: [5],
                timestamp: FROZEN_TS,
                formula: '1d10',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'fire',
                finalDamage: 2,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', 2, ['fire'], {
                campaignName: CAMPAIGN, characters: [p1], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            // HP moved exactly the halve-ONCE amount: 20 − 2 = 18 (the mirror's second halve
            // under the reverted convention would land 19 — the behavioral RED).
            expect(p1.currentHp).toBe(18);
            // The summary face claims the SAME applied number.
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe('Player1: Failed (d20 5+3 = 8). 1d10 fire: 1d10 [5] = 5 → 2 fire damage');
        });

        it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): single damage apply, single log row, HP moved exactly once', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            const detail = { promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 8 };
            await act(async () => {
                window.dispatchEvent(new CustomEvent('save-result', { detail }));
                // The second dispatch of the ONE flush shares the SAME stale
                // pendingPrompts snapshot (React has not re-rendered) — without
                // the claim guard it passes the same findIndex and double-
                // resolves: a SECOND damage apply, log row and result row.
                window.dispatchEvent(new CustomEvent('save-result', { detail }));
            });

            // Resolved EXACTLY once: one log row, one apply leg, HP moved once.
            expect(logService.addEntry.mock.calls).toHaveLength(1);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
                type: 'roll',
                rollType: 'save-damage',
                targetName: 'Player1',
                saveResult: 'failure',
                finalDamage: 8,
            });
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', 8, ['fire'], expect.anything());
            expect(p1.currentHp).toBe(12); // 20 − 8, full on a failed save — EXACTLY once

            // The tail ran: one summary line, and a post-flush dispatch is inert.
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            await dispatchSaveResult(detail);
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(p1.currentHp).toBe(12);
        });

        it('FIXED (leg b): a save-result with NO rawDamage echo REFUSES loudly — refusal row, ZERO fabricated damage, prompt drained', async () => {
            // (run2#1977 leg b — was: 'FLAG pinned: resolves to ZERO damage despite the 1d10
            // the prompt promised') The old `detail.rawDamage ?? 0` silently zeroed the commit.
            // The echo-missing damage result now REFUSES: named console.error + the
            // elemental_attunement_refused row + a neutral refused result row that drains the
            // prompt — no strand, no fabricated zero, no damage write.
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: 3, total: 8 });

            // Exact named refusal console message + the offending promptId for diagnosis.
            expect(consoleSpy).toHaveBeenCalledWith(
                '[ElementalAttunementModal] Elemental Attunement (Fire) refused for Player1 — the save result carried no rawDamage echo (the 1d10 prompt\'s rolled damage never arrived). No effect applied — no damage written.',
                { promptId: PROMPT_ID_1 }
            );
            // Exact refusal row — the file's own refusal-row pattern (type 'automation' +
            // automationType '<slug>_refused'), the save-lane row vocabulary (targetName/
            // saveType/saveDc), ONE row and nothing else.
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'DEX',
                saveDc: 12,
                description: 'Elemental Attunement (Fire) refused for Player1 — the save result carried no rawDamage echo (the 1d10 prompt\'s rolled damage never arrived). No effect applied — no damage written.',
                timestamp: FROZEN_TS,
            }]]);
            // ZERO damage: the promised 1d10 never lands — HP untouched, no conditions.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(p1.currentHp).toBe(20);
            expect(cells.size).toBe(0);
            // NOT stranded: the prompt drained, the gate opened, and the honest
            // "Save refused — no effect." line renders on the summary face.
            expect(pendingRows()).toHaveLength(0);
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe('Player1: Save refused — no effect.');
        });

        // Wave 7(a) — the player-side push resolver (was: the documented-gap FLAG arm;
        // header FIXED note). The player face STAYS damage-first (adjudicated 2026-12-14):
        // applyAttunementSaveDamage lands the 1d6, then applyPlayerPush wires the 10 ft
        // push through the canonical registerTargetEffect lane on the FAILED save — the
        // same lane/shape as the NPC face's applyNpcPush (.npc-save Thunder arm) and the
        // fleet's save-effect push lanes (CLA-393 wrathOfTheSeaHandler, SaveAttackAoeModal).
        it('Thunder: failed save lands the 1d6 AND the canonical campaign-bucket push te (Wave 7(a) player-side push resolver)', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Thunder');

            // Queued WITHOUT the effect: same damage-branch payload shape as Fire/Lightning
            // (Thunder carries damage, so the queue's damage branch — rawDamage — is the one
            // it has always taken; the push rides the save-result face).
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([[CAMPAIGN, {
                promptId: PROMPT_ID_1,
                targetName: 'Player1',
                saveType: 'CON',
                saveDc: 12,
                sourceName: PLAYER,
                rawDamage: 5,
            }]]);

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: -10, total: -5, rawDamage: 5 });

            // Flake fix (CI #183) + flush canon (2026-11-27): the live applyDamage mock
            // mutates the fixture SYNCHRONOUSLY inside the dispatched handler, already
            // flushed by dispatchSaveResult's act — direct asserts, no polling.
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', 5, ['thunder'], {
                campaignName: CAMPAIGN, characters: [p1], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(p1.currentHp).toBe(15);
            // THE FLIPPED PIN (Wave 7(a) — was: 'targetEffects NEVER appears — a documented
            // product gap'): the failed CON save now OWES its 10 ft push. applyPlayerPush
            // rides the CANONICAL registerTargetEffect lane: the REGISTERED 'push' te row
            // lands in the CAMPAIGN 'targetEffects' bucket — the lane
            // computeConditionEffects' EARLY push handler (te.value || 10) and the badge
            // lane read. Source = the feature name; value/movedDistanceFt = the authored
            // effectValue '10' as a NUMBER; duration 'instant'. Written through the REAL
            // registerTargetEffect (read-findIndex-merge + writeTargetEffectsBucket) onto
            // the live cells — the stored row is inspected directly, not a call-recorder
            // echo (.npc-save Thunder pin idiom, byte-identical shape).
            const pushEffect = {
                target: 'Player1',
                effect: 'push',
                source: 'Elemental Attunement',
                duration: 'instant',
                value: 10,
                movedDistanceFt: 10,
            };
            expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [pushEffect], CAMPAIGN, true);
            expect(cells.get('campaign|targetEffects')).toEqual([pushEffect]);
            expect(cells.size).toBe(1);
        });

        it('Thunder: saved save takes HALF damage and NO push te — the `if (!success)` push gate holds (Wave 7(a))', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            const summary = seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Thunder');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: true, roll: 15, saveBonus: 3, total: 18, rawDamage: 5 });

            // Half on save (dcSuccess 'half'): 20 − 2 = 18, through the live mutator.
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player1', 2, ['thunder'], {
                campaignName: CAMPAIGN, characters: [p1], ignoreResistance: true, preResistanceRawDamage: 2, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(p1.currentHp).toBe(18);
            // The push gate: a saved target is pushed NOWHERE — zero store writes.
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
        });
    });

    describe('save-result resolution — Cold speed_reduction (applyAttunementSaveEffect)', () => {
        it('failed save: exact ability_use row AND the condition lands on the TARGET key in the LIVE store, zero damage', async () => {
            const p1 = makePlayer('Player1', 20, -10);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Cold');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: -10, total: -5 });

            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                description: 'Elemental Attunement (Cold) on <strong>Player1</strong>: failed DEX save (DC 12). Speed reduced by 15 ft.',
                saveRoll: 5,
                saveBonus: -10,
                saveTotal: -5,
                saveDc: 12,
                saveResult: 'failure',
            }]]);
            // The condition write landed in the LIVE cell — on the TARGET's key, not the
            // attuning monk's, and nothing else was written.
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith('Player1', 'activeConditions', ['speed_reduction'], CAMPAIGN);
            expect(cells.get('Player1|activeConditions')).toEqual(['speed_reduction']);
            expect(cells.has(`${PLAYER}|activeConditions`)).toBe(false);
            expect(cells.size).toBe(1);
            // Cold deals no damage: no applyDamage, no dice, HP untouched.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(p1.currentHp).toBe(20);
            // Exact failed-save summary line behind the pending gate.
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe('Player1: Failed (d20 5+-10 = -5) — speed reduced by 15 ft.');
        });

        it.each([
            {
                label: 'appends speed_reduction AFTER existing conditions — others survive byte-exact',
                seed: ['prone', 'restrained'],
                expected: ['prone', 'restrained', 'speed_reduction'],
            },
            {
                // STRENGTHENED (2026-12-13): the dedupe guard (jsx:294-297) — a target already
                // carrying speed_reduction gets the array re-written UNCHANGED, no duplicate.
                label: 'already carries speed_reduction — the guard re-writes unchanged, NO duplicate',
                seed: ['speed_reduction'],
                expected: ['speed_reduction'],
            },
        ])('failed save: $label', async ({ seed, expected }) => {
            const p1 = makePlayer('Player1', 20, -10);
            cells.set('Player1|activeConditions', seed);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Cold');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: -10, total: -5 });

            // Flake fix (CI #184) + flush canon (2026-11-27): the cell write is SYNCHRONOUS
            // in the dispatched handler (mocked setRuntimeValue writes the Map inline) and
            // the act flush already ran — assert the live bytes directly, calls folded in.
            expect(cells.get('Player1|activeConditions')).toEqual(expected);
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith('Player1', 'activeConditions', expected, CAMPAIGN);
        });

        it('saved: NO condition lands in the LIVE store and the exact saved ability_use row is logged', async () => {
            const p1 = makePlayer('Player1', 20, 10);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Cold');

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: true, roll: 15, saveBonus: 10, total: 25 });

            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                description: 'Elemental Attunement (Cold) on <strong>Player1</strong>: saved DEX save (DC 12). No effect.',
                saveRoll: 15,
                saveBonus: 10,
                saveTotal: 25,
                saveDc: 12,
                saveResult: 'success',
            }]]);
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.textContent).toBe('Player1: Saved (d20 15+10 = 25) — no effect.');
        });
    });

    describe('save-result listener contract', () => {
        it('ignores a save-result with an unknown promptId — prompt stays pending, zero commits', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            await dispatchSaveResult({ promptId: 'nonexistent-id', targetName: 'Player1', success: true, roll: 15, saveBonus: 3, total: 18, rawDamage: 5 });

            // Still exactly the original prompt, still waiting; nothing resolved.
            expect(screen.getByText(/Waiting for save roll/)).toBeInTheDocument();
            expect(pendingRows()).toHaveLength(1);
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(p1.currentHp).toBe(20);
        });

        it.each([
            { label: 'no detail at all', detail: undefined },
            { label: 'detail without promptId', detail: { targetName: 'Player1', success: true, roll: 15, saveBonus: 3, total: 18, rawDamage: 5 } },
        ])('ignores a junk save-result event ($label) — no crash, prompt stays pending', async ({ detail }) => {
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');

            await dispatchSaveResult(detail);

            expect(screen.getByText(/Waiting for save roll/)).toBeInTheDocument();
            expect(pendingRows()).toHaveLength(1);
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
        });

        it.each([
            // The guard stays PRE-BRANCH (its defect position) — BOTH lanes refuse rather
            // than strand. The Fire arm is the damage shape (echo present); the Cold arm is
            // the effect shape (NO rawDamage by design — the (b) guard cannot misfire there,
            // and the (c) guard must still catch the null summary instead of dropping it).
            { label: 'damage-branch (Fire, echo present)', element: 'Fire', detail: { success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 5 } },
            { label: 'effect-branch (Cold, no echo by design)', element: 'Cold', detail: { success: false, roll: 5, saveBonus: -10, total: -5 } },
        ])('FIXED (leg c): a $label save-result arriving while getCombatSummary is null REFUSES loudly — prompt drained, no strand', async ({ element, detail }) => {
            // (run2#1977 leg c — was: 'FLAG pinned: silently dropped — prompt stays pending
            // forever') The old early-return stranded the prompt with no log. Now: named
            // console.error + refusal row + neutral refused result row + prompt drain.
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt(element);

            combatData.getCombatSummary.mockReturnValue(null); // summary vanishes before the save lands
            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', ...detail });

            const refusalMessage = `Elemental Attunement (${element}) refused for Player1 — the combat summary was unavailable when the save result arrived. No effect applied — no damage written.`;
            expect(consoleSpy).toHaveBeenCalledWith(`[ElementalAttunementModal] ${refusalMessage}`, { promptId: PROMPT_ID_1 });
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                targetName: 'Player1',
                saveType: 'DEX',
                saveDc: 12,
                description: refusalMessage,
                timestamp: FROZEN_TS,
            }]]);
            // Zero writes: no damage, no conditions, HP untouched.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(p1.currentHp).toBe(20);
            // NOT stranded: the prompt drained, the gate opened, the honest refusal line
            // renders on the summary face.
            expect(pendingRows()).toHaveLength(0);
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe('Player1: Save refused — no effect.');
        });

        it('pending-gate per promptId: out-of-order resolution commits ONLY the matching target; second save completes the summary', async () => {
            const p1 = makePlayer('Player1', 10, -10);
            const p2 = makePlayer('Player2', 8, 3);
            const summary = seedPlayers(p1, p2);
            // Sequential pinned randoms so the two promptIds are exact and distinct.
            const rolls = [0.5, 0.75];
            vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');
            // Flush canon (2026-11-27): the prompt queue lands via the processing-effect
            // .then microtask (jsx:477) and the save-result listener registers in the same
            // passive flush — one explicit act-flush settles BOTH, then assert sync bytes
            // directly (replaces the old two-waitFor poll pair, CI #183/#184 anchor kept).
            await act(async () => {});
            expect(pendingRows()).toHaveLength(2);
            expect(saveResultBusLive()).toBeGreaterThan(0); // listener LIVE before dispatch
            // Folded payload pin (subsumes the trimmed unique-promptIds test): exact 2-call
            // payloads with distinct pinned ids — count + bytes + uniqueness in one toEqual.
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([
                [CAMPAIGN, { promptId: PROMPT_ID_1, targetName: 'Player1', saveType: 'DEX', saveDc: 12, sourceName: PLAYER, rawDamage: 5 }],
                [CAMPAIGN, { promptId: PROMPT_ID_2, targetName: 'Player2', saveType: 'DEX', saveDc: 12, sourceName: PLAYER, rawDamage: 5 }],
            ]);

            // Resolve Player2 FIRST (id '...-r'): only Player2 commits; Player1 stays pending.
            await dispatchSaveResult({ promptId: PROMPT_ID_2, targetName: 'Player2', success: true, roll: 15, saveBonus: 3, total: 18, rawDamage: 5 });

            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, expect.objectContaining({
                targetName: 'Player2', saveResult: 'success', finalDamage: 2,
            })]]);
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Player2', 2, ['fire'], expect.objectContaining({ attackerName: PLAYER }));
            expect(p2.currentHp).toBe(6); // 8 − halved 2
            expect(p1.currentHp).toBe(10); // untouched — the gate holds
            expect(pendingRows()).toHaveLength(1);
            expect(pendingRows()[0].textContent).toBe('Player1: Waiting for save roll...');

            // Player1's save lands: both resolved, the gate opens, exact lines in dispatch order.
            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: -10, total: -5, rawDamage: 5 });

            await screen.findByRole('button', { name: /Close/ });
            expect(pendingRows()).toHaveLength(0);
            expect(p1.currentHp).toBe(5); // 10 − full 5
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(2);
            expect(results.textContent).toBe(
                'Player2: Saved (d20 15+3 = 18). 1d10 fire: 1d10 [5] = 5 → 2 fire damage' +
                'Player1: Failed (d20 5+-10 = -5). 1d10 fire: 1d10 [5] = 5 → 5 fire damage'
            );
        });

        it('listener is removed on unmount; a save arriving after unmount commits nothing', async () => {
            const p1 = makePlayer('Player1', 20, 3);
            seedPlayers(p1);

            const { unmount } = render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt('Fire');
            expect(saveResultBusLive()).toBe(1); // exactly the live registration this test unmounts

            unmount();
            // ONE spy pair (#1926): the shared removeEventListener spy's add−remove delta
            // proves teardown — stronger than the old shadowing re-spy + any-Function match,
            // which an earlier effect re-run could also satisfy.
            expect(saveResultBusLive()).toBe(0);

            logService.addEntry.mockClear();
            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 5 });
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(p1.currentHp).toBe(20);
        });
    });

    describe('player addEntry rejection lanes (owned here per .error-handling delegation)', () => {
        it.each([
            {
                element: 'Fire',
                label: 'damage path',
                consoleMsg: '[ElementalAttunementModal] Error logging player save:',
                detail: { success: false, roll: 5, saveBonus: 3, total: 8, rawDamage: 5 },
                line: 'Player1: Failed (d20 5+3 = 8). 1d10 fire: 1d10 [5] = 5 → 5 fire damage',
                assertCommit: (p1) => {
                    // The log failed, but the HP write survived exactly as on the happy path.
                    expect(p1.currentHp).toBe(15);
                    expect(logService.addEntry).toHaveBeenCalledTimes(1);
                },
            },
            {
                element: 'Cold',
                label: 'effect path',
                consoleMsg: '[ElementalAttunementModal] Error logging player effect:',
                detail: { success: false, roll: 5, saveBonus: -10, total: -5 },
                line: 'Player1: Failed (d20 5+-10 = -5) — speed reduced by 15 ft.',
                assertCommit: (p1) => {
                    // The log failed, but the condition landed byte-exact in the LIVE cell.
                    expect(cells.get('Player1|activeConditions')).toEqual(['speed_reduction']);
                    expect(cells.size).toBe(1);
                    expect(p1.currentHp).toBe(20);
                    expect(logService.addEntry).toHaveBeenCalledTimes(1);
                },
            },
        ])('addEntry rejection ($label): logs the exact error with identity, the commit survives, the prompt is still consumed', async ({ element, consoleMsg, detail, assertCommit, line }) => {
            const err = new Error('network error');
            logService.addEntry.mockRejectedValue(err);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const p1 = makePlayer('Player1', 20, element === 'Cold' ? -10 : 3);
            seedPlayers(p1);

            render(<ElementalAttunementModal {...makeProps()} />);
            await clickElementAndWaitForPrompt(element);

            await dispatchSaveResult({ promptId: PROMPT_ID_1, targetName: 'Player1', ...detail });
            // Drain the addEntry .catch microtask, then assert settled bytes directly
            // (flush canon — the old consoleSpy/pendingRows waitFors polled sync state).
            await act(async () => {});

            // Exact full console message AND the exact rejected Error instance (identity, not any).
            expect(consoleSpy).toHaveBeenCalledWith(consoleMsg, err);
            assertCommit(p1);
            // The pending prompt is removed despite the failed log, and the exact result line
            // still renders — the game-state commit is complete, only the log was lost.
            expect(pendingRows()).toHaveLength(0);
            await screen.findByRole('button', { name: /Close/ });
            const results = document.querySelector('.aoe-results');
            expect(results.children).toHaveLength(1);
            expect(results.textContent).toBe(line);
        });
    });
});
