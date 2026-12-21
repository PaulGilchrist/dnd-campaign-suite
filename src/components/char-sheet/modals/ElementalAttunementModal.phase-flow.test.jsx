// @maintained-by-ai 2026-12-13
/**
 * ElementalAttunementModal — PHASE-FLOW lane (the element→targets→processing→summary→close
 * state machine, proven through observable UI: each transition asserts the previous phase's
 * controls are GONE, so a stuck or skipped phase fails here, not silently.
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx  — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as rendered: exact picker
 *                                labels/icons, verbatim selection description/note per element.
 * - .test.jsx (main)          — element-phase header/instruction text, Cancel button, skip/cancel,
 *                                element-phase overlay click-guard (the processing-phase guard is here).
 * - .npc-save.test.jsx        — NPC save math, live store writes, exact log rows, persistAndNotify
 *                                order, exact summary result-line text, Thunder dead-code pin.
 * - .player-save.test.jsx     — save prompt payloads, save-result event handling, listener lifecycle.
 * - .summary.test.jsx         — expiration log DESCRIPTION variants. (onClose-on-Close is NOT
 *                                delegated here: pinned by this lane's full-chain test ("onClose
 *                                fires exactly once per tap") + .deactivation's duplicate-clock
 *                                FLAG test — summary trimmed its arm-level onClose pin.)
 * - .deactivation.test.jsx    — handleResultsClose commit payloads, §39 single-clock order,
 *                                exactly-once double-tap contract (payload side), inertness.
 * This lane owns ONLY the transitions: the full chain in one test with previous-control-gone
 * checks at every seam; the overlay auto-advance seam (no-mapName skip + commit + terminal-done
 * UI in one test); the exact processing-phase line (save type + DC, which is DC MATH —
 * owned here); the map-overlay loading seam (with mapName); the overlay click-to-close guard;
 * the no-combat-summary un-stranding pins (fixpass⚠#354 — were stranding pins), the
 * zero-target overlay Cancel-surface pin
 * (fixpass#352 — was a stranding FLAG); and the pending→summary gate.
 *
 * TRIMMED (subsumed by .elemental-data.test.jsx, per its header :41-42): "passes correct save
 * type to CreatureSelectionModal per element" and the two "element-specific notes" toContain
 * tests — the elemental-data lane pins those description/note strings byte-exact per element,
 * so fragment-matching here only weakens the same contract. The target-count/selection-content
 * evidence is likewise exact-pinned there; this lane keeps only the selection-appears/picker-
 * gone transition.
 * CONSOLIDATED (2026-11-27 pass): the standalone "auto-advances processing→summary" test and
 * the "skips map loading when no mapName" test folded into the commit-seam test — all three
 * walked the identical element→Fire→(overlay, no mapName)→summary path; one test now pins
 * auto-advance, the no-load skip, the live-store commit, and the surviving-summary UI.
 * The DC-matrix trimmed "missing Wisdom"/"empty abilities" toContain twins of "undefined
 * abilities": all three hit the same `|| 0` branch (jsx:323).
 * TRIMMED (2026-12-13 pass; no test lost coverage, mock surface + duplicate assertions shrunk):
 * - applyDamage mirror overrides computeDamageAfterSave / computeDamageAfterResistancesWithDetails
 *   — PURGED (#1977 mirror-mock canon, same purge as .summary/.npc-save/.player-save): the REAL
 *   functions are byte-identical on every fixture here (only Fire resolves damage in this lane;
 *   dcSuccess:'half' both ways; every fixture has empty resistances/immunities so the details fn
 *   passes rawDamage through). The live-HP-mutating applyDamageToTarget stub STAYS — harness
 *   engine, not a rules mirror (.summary/.npc-save precedent).
 * - combatData mock key `setCombatSummaryCache` — PURGED phantom (#1910; the component imports
 *   getCombatSummary ONLY — same purge as .summary/.npc-save/.player-save).
 * - CreatureSelectionModal mock KEPT (carry-in audit 2026-12-13): unlike the purged sibling
 *   lanes, renders here WITHOUT activeOverlay are real — the full-chain and no-summary tests
 *   drive the targets→creatureSelection branch (jsx:459-472), so the mock is reachable and
 *   load-bearing. Do NOT purge on the sibling precedent alone.
 * - Duplicate assertion trims: Fire prompt-payload bytes → .player-save's exact toEqual pins
 *   (queuePlayerSavePrompt dispatch lane); pending-row exact text → .player-save; summary result
 *   row NAMES → the byte-exact .npc-save/.summary pins (this lane keeps the row COUNT as
 *   transition evidence). The committed-STATE view (cells) stays here by mutual delegation —
 *   .deactivation's flag-order pin cites it, and .deactivation owns the payload/order side.
 * - FLAKE FIXED (2026-12-13, measured ~1-in-6 before): the full-chain test's all-NPC fixture
 *   resolved in a microtask, racing the auto-summary flip past the processing-face assertion;
 *   the chain fixture is now one NPC + one player so the pending gate holds processing STABLY
 *   (the DC-matrix idiom), and BOTH save-result dispatch sites carry the .player-save flush
 *   canon (`await act` before dispatch — CI #183/#184 dead-bus race).
 *
 * FIXED (2026-12-14; cross-note owned by .deactivation.test.jsx — cite by test name, not
 * line number): the component NOW renders null after commit — the auto-summary effect gate
 * is `phase === 'processing'` (it used to be `!phase.startsWith('summary')`, which also
 * matched 'done' and flipped 'done' back to 'summary', so the results face + Close button
 * SURVIVED onClose). 'done' is terminal; the commit-seam test below pins the terminal state
 * and the exactly-once double-tap payload contract lives in the deactivation lane.
 * FIXED (fixpass#352, 2026-12-16; was a FLAG in this lane): the zero-target overlay no longer
 * strands — the resolve effect still requires selectedTargets.size > 0 (so still no results,
 * no note, no summary, no Close), but the processing face now surfaces the file's OWN dismissal
 * idiom on exactly that dead-end condition: the element phase's Cancel (handleSkip → onClose).
 * The mid-resolution overlay click-guard is unchanged. Pinned below.
 * FIXED (fixpass⚠#354, 2026-12-16; family face 1 — were stranding pins in this lane): a NULL
 * combat summary no longer strands the targets phase — the fleet null-safe degradation (the
 * SleepModal/MistyWandererModal empty-roster idiom) applies on BOTH arms: no-overlay degrades
 * to the picker's OWN zero-target face (Skip/Escape exit), overlay flows the null to
 * getAffectedCreatures' own guard (aoeService.js:19 — zero-hit shape) landing on the
 * fixpass#352 Cancel face. Pinned below (both arms).
 *
 * Anti-vacuity: live runtime store (commit lands on cells, inspected directly); ONE frozen
 * fixture per scenario handed back by identity; exact full-line phase text; role-scoped
 * queries; Math.random pinned (d20 = floor(r*20)+1 = 11); fresh vi.fn onClose per render;
 * mockReset + re-arm per test; findBy idiom; no bare setTimeout, no wall-clock waits.
 */
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (anti-vacuous): the commit flags must LAND, not just be called ──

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

// ── Mocks ──

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...await importOriginal(),
    // Harness engine only (rules mirrors purged — #1977 canon, see header): the REAL
    // computeDamageAfterSave / …ResistancesWithDetails are byte-identical on these fixtures.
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

// KEPT (not purged like the sibling lanes): this lane renders WITHOUT activeOverlay, so the
// targets→creatureSelection branch is reachable and the full-chain test drives this face.
// Wave B stub-contract update (injection-wave-triage §2): the stub mirrors the production
// sanitizeHtml-wrapped description/note sinks (CreatureSelectionModal.jsx Wave B #14/#43)
// so tests mirror the new contract.
vi.mock('./shared/CreatureSelectionModal.jsx', async () => {
    const { sanitizeHtml } = await import('../../../services/ui/sanitize.js');
    return {
        default: vi.fn(({ title, icon, targets, description, note, confirmLabel, confirmIcon: _ci, onConfirm, onSkip }) => (
            <div className="sp-overlay" onClick={onSkip}>
                <div className="sp-modal" onClick={e => e.stopPropagation()}>
                    <div data-testid="creature-selection-modal">
                        <span data-testid="cs-modal-title">{title}</span>
                        <span data-testid="cs-modal-icon">{icon}</span>
                        <span data-testid="cs-modal-target-count">{targets.length}</span>
                        {description && <div data-testid="cs-modal-description" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />}
                        {note && <div data-testid="cs-modal-note" dangerouslySetInnerHTML={{ __html: sanitizeHtml(note) }} />}
                        <button data-testid="cs-confirm-btn" onClick={() => onConfirm(targets.map(t => t.name))} disabled={targets.length === 0}>
                            {confirmLabel || 'Confirm'}
                        </button>
                        <button data-testid="cs-skip-btn" onClick={onSkip}>Skip</button>
                    </div>
                </div>
            </div>
        )),
    };
});

// ── Re-import mocked modules ──

import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import * as mapsService from '../../../services/maps/mapsService.js';

const { cells } = runtime;

// ── Fixtures (frozen — the component may not mutate its inputs) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';
const OVERLAY = Object.freeze({ type: 'sphere' });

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

// Same-object identity per scenario: every getCombatSummary read returns THIS fixture.
const goblinFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Goblin1', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: Object.freeze({ dex: 2 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
});
// Chain fixture: one NPC + one player. The NPC resolves in-flight while the player's prompt
// holds the processing face STABLY — an all-NPC chain resolves in a microtask and races the
// auto-summary flip (measured flake ~1-in-6 runs; same stable-processing idiom the
// DC-matrix describe uses).
const chainFixture = Object.freeze({
    creatures: Object.freeze([
        goblinFixture.creatures[0],
        Object.freeze({ name: 'Player1', type: 'player', currentHp: 10, maxHp: 10, saveBonuses: Object.freeze({ dex: 3 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
    ]),
});
const playerFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: 'Player1', type: 'player', currentHp: 10, maxHp: 10, saveBonuses: Object.freeze({ dex: 3 }), resistances: Object.freeze([]), immunities: Object.freeze([]) }),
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

// ── House lifecycle: cleanup + mockReset (not clearAllMocks) + re-arm defaults ──

afterEach(() => {
    cleanup();
    cells.clear();
    vi.restoreAllMocks();
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    savePromptService.sendSavePrompt.mockReset();
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    mapsService.loadMapData.mockReset().mockResolvedValue(null);
});

beforeEach(() => {
    // Deterministic NPC d20: floor(0.5*20)+1 = 11 (+dex 2 = 13 >= DC 12 → success; +dex 0 → fail).
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    combatData.getCombatSummary.mockReturnValue(goblinFixture);
});

// ── Tests ──

describe('ElementalAttunementModal phase flow', () => {

    describe('full chain element→selection→processing→summary→close', () => {
        it('walks the whole state machine in order — every transition removes the previous phase\'s controls', async () => {
            combatData.getCombatSummary.mockReturnValue(chainFixture);
            const props = makeProps();
            render(<ElementalAttunementModal {...props} />);

            // PHASE 1 'element': picker + instruction + Cancel are live.
            expect(screen.getByText('Choose the element for your manifestation:')).toBeInTheDocument();
            const fireBtn = screen.getByRole('button', { name: /^Fire/ });

            // TRANSITION element→creatureSelection (no overlay: synchronous enumeration of the summary).
            fireEvent.click(fireBtn);
            expect(await screen.findByTestId('creature-selection-modal')).toBeInTheDocument();
            // Previous phase's controls are GONE — the picker cannot coexist with selection.
            expect(screen.queryByRole('button', { name: /^Cold/ })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^Fire/ })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^Lightning/ })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^Thunder/ })).not.toBeInTheDocument();
            expect(screen.queryByText('Choose the element for your manifestation:')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
            // The enumeration consumed the fixture's two creatures.
            expect(screen.getByTestId('cs-modal-target-count').textContent).toBe('2');

            // TRANSITION creatureSelection→processing on Activate. The player target holds
            // the processing face STABLY behind the pending gate (no auto-summary race).
            fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
            expect(await screen.findByText('Resolving DEX saving throws (DC 12)...')).toBeInTheDocument();
            expect(screen.getByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();
            expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();

            // TRANSITION processing→summary once the outstanding player save resolves.
            const [, prompt] = savePromptService.sendSavePrompt.mock.calls[0];
            // Flush canon (.player-save CI #183/#184): the save-result listener registers in
            // a passive effect keyed on pendingPrompts — flush it before dispatching or the
            // event hits a bus nobody listens on (measured flake without this flush).
            await act(async () => {});
            fireEvent(window, new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, roll: 20, total: 23, saveBonus: 3, success: true, rawDamage: 5 },
            }));
            const summaryHeader = await screen.findByText('Elemental Attunement (Fire) — Results');
            expect(summaryHeader).toBeInTheDocument();
            expect(screen.getByText('Save DC 12 DEX')).toBeInTheDocument();
            // Previous phase's controls are GONE.
            expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
            expect(screen.queryByText('Waiting for save roll...', { selector: 'em' })).not.toBeInTheDocument();
            // Both fixture targets surfaced as result rows (COUNT is the transition evidence;
            // exact row bytes/names are the .npc-save/.summary lanes' byte-pins).
            const resultLines = document.querySelectorAll('.aoe-results > div');
            expect(resultLines).toHaveLength(2);

            // TRANSITION summary→close: onClose fires exactly once per tap.
            fireEvent.click(screen.getByRole('button', { name: /Close/ }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });
    });

    describe('processing→summary seam', () => {
        it('overlay with no mapName auto-advances to summary, commits through the LIVE store on Close — terminal "done": the results face and Close are GONE after the commit', async () => {
            aoeService.getAffectedCreatures.mockReturnValue([{ creature: goblinFixture.creatures[0] }]);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // AUTO-ADVANCE: no Activate, no keyboard — the pendingPrompts===0 && results>0
            // effect alone flips the phase. The no-mapName branch skips the map load and
            // enumerates against empty player/item lists.
            expect(await screen.findByText('Elemental Attunement (Fire) — Results')).toBeInTheDocument();
            expect(mapsService.loadMapData).not.toHaveBeenCalled();
            expect(aoeService.getAffectedCreatures).toHaveBeenCalledWith(OVERLAY, [], [], goblinFixture);
            // Transient processing-phase controls retired with their phase (the volatile
            // "All targets resolved." note is pinned by its ABSENCE here).
            expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
            expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();
            // Auto-advance alone never closes.
            expect(props.onClose).not.toHaveBeenCalled();

            // CLOSE COMMITS FOR REAL: activation flags land in the live store.
            fireEvent.click(screen.getByRole('button', { name: /Close/ }));
            expect(cells.get(`${PLAYER}|elementalAttunementActive`)).toBe(true);
            expect(cells.get(`${PLAYER}|elementalAttunementElement`)).toBe('Fire');
            expect(props.onClose).toHaveBeenCalledTimes(1);

            // FIXED (was PINNED SURVIVING BEHAVIOR): the auto-summary effect gate is now
            // `phase === 'processing'`, so 'done' is TERMINAL — it no longer flips back to
            // 'summary' and the results view + its Close button are GONE after the commit.
            // The exactly-once double-tap payload contract is pinned in .deactivation.
            expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
        });

        it('summary stays behind the pending gate while a player save is outstanding, and opens the moment it resolves', async () => {
            combatData.getCombatSummary.mockReturnValue(playerFixture);
            aoeService.getAffectedCreatures.mockReturnValue([{ creature: playerFixture.creatures[0] }]);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // Pending: waiting row renders, no summary, no escape hatch while gated
            // (exact pending-row bytes are .player-save's pin).
            expect(await screen.findByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();
            expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();

            // Resolve the ONE prompt the component actually sent (payload bytes are
            // .player-save's exact pins; here we only need its own promptId identity).
            const [, prompt] = savePromptService.sendSavePrompt.mock.calls[0];
            // Flush canon (.player-save CI #183/#184): listener registers in a passive
            // effect — flush before dispatching or the event hits a dead bus.
            await act(async () => {});
            fireEvent(window, new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, roll: 20, total: 23, saveBonus: 3, success: true },
            }));

            // Last prompt cleared → summary phase raises, pending row is gone.
            expect(await screen.findByText('Elemental Attunement (Fire) — Results')).toBeInTheDocument();
            expect(screen.queryByText('Waiting for save roll...', { selector: 'em' })).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Close/ })).toBeInTheDocument();
        });

        it('processing overlay click cannot close the modal mid-resolution', async () => {
            combatData.getCombatSummary.mockReturnValue(playerFixture);
            aoeService.getAffectedCreatures.mockReturnValue([{ creature: playerFixture.creatures[0] }]);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));
            expect(await screen.findByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();

            fireEvent.click(document.querySelector('.sp-overlay'));

            expect(props.onClose).not.toHaveBeenCalled();
            // Still exactly the processing phase — nothing advanced, nothing closed.
            expect(screen.getByText('Resolving DEX saving throws (DC 12)...')).toBeInTheDocument();
        });

        it('FIXED (was FLAG): a zero-hit overlay no longer strands — the dead-end processing face surfaces Cancel (onClose once, zero writes); no results, no note, no Close', async () => {
            aoeService.getAffectedCreatures.mockReturnValue([]);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // Targets empty → resolve effect never fires (needs selectedTargets.size > 0):
            // the face is STILL the unchanged processing face with nothing resolving.
            expect(await screen.findByText('Resolving DEX saving throws (DC 12)...')).toBeInTheDocument();
            expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();
            expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
            // The processing face's OWN list renders zero rows (the old pin queried the
            // summary's .abjure-results container, which never exists on this face — the
            // migration pins the list that actually renders here).
            expect(document.querySelectorAll('.abjure-results-list > div')).toHaveLength(0);
            // The un-stranding (fixpass#352): the file's OWN dismissal idiom — the element
            // phase's Cancel (handleSkip → onClose) — renders on exactly the dead-end
            // condition, and the mid-resolution overlay click-guard STILL holds: the
            // explicit Cancel is the only exit from the dead-end face.
            expect(props.onClose).not.toHaveBeenCalled();
            fireEvent.click(document.querySelector('.sp-overlay'));
            expect(props.onClose).not.toHaveBeenCalled();
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            // Nothing actually happened under the hood — anti-echo: zero logs, zero store
            // writes (Cancel is a pure dismissal — the picker-Cancel contract in .test.jsx).
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('processing-phase DC math and save type', () => {
        const wis = bonus => Object.freeze({ name: 'Wisdom', bonus });

        // Each row proves a distinct term/branch of DC = 8 + Wisdom bonus + proficiency
        // (jsx:322-324). The three shapes that hit the same `|| 0` Wisdom default branch
        // (missing Wisdom, empty array, undefined abilities) collapse to ONE row.
        it.each([
            { label: 'default Wisdom 1 + proficiency 3', element: 'Fire', abilities: basePlayerStats.abilities, proficiency: 3, line: 'Resolving DEX saving throws (DC 12)...' },
            { label: 'Thunder routes a CON save at the same DC', element: 'Thunder', abilities: basePlayerStats.abilities, proficiency: 3, line: 'Resolving CON saving throws (DC 12)...' },
            { label: 'Wisdom 5 raises the DC to 16', element: 'Fire', abilities: Object.freeze([wis(5)]), proficiency: 3, line: 'Resolving DEX saving throws (DC 16)...' },
            { label: 'proficiency 5 raises the DC to 14', element: 'Fire', abilities: Object.freeze([wis(1)]), proficiency: 5, line: 'Resolving DEX saving throws (DC 14)...' },
            { label: 'unresolvable Wisdom defaults its bonus to 0', element: 'Fire', abilities: undefined, proficiency: 3, line: 'Resolving DEX saving throws (DC 11)...' },
        ])('processing line is exact for $label', async ({ element, abilities, proficiency, line }) => {
            const playerStats = Object.freeze({ ...basePlayerStats, abilities, proficiency });
            // Player target holds the modal in 'processing' behind the pending-save gate, so
            // the processing view renders STABLY — no race against the auto-summary flip frame.
            combatData.getCombatSummary.mockReturnValue(playerFixture);
            aoeService.getAffectedCreatures.mockReturnValue([{ creature: playerFixture.creatures[0] }]);
            renderModal({ activeOverlay: OVERLAY, playerStats });
            fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${element}`) }));

            // Exact full processing line — the DC math rendered, not a /DC \\d+/ fragment.
            expect(await screen.findByText(line)).toBeInTheDocument();
            expect(screen.getByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();
        });
    });

    // owner ruling 6.5 (2026-12-21) — the DC-contract lane. computeAttunementSaveDc
    // reads the row's saveDc contract via the canonical buildSaveDc (the single
    // source the spell/maneuver handlers ride); an UNRESOLVABLE contract refuses
    // LOUDLY at the validate-first seam — the refusal face REPLACES every phase,
    // so the phase machine never advances, no save is rolled, and nothing is
    // written. That kills the null→0 silent-success laundering (a null DC in the
    // `saveTotal >= saveDc` comparison coerces to 0 → every save passes). The
    // positive "resolves from the row contract" face is pinned by the DC-matrix
    // above: the migrated fixtures carry saveDc:'ability' + saveAbility:'WIS' and
    // the rendered DC is 8 + Wisdom + proficiency through buildSaveDc.
    describe('save DC contract (owner ruling 6.5)', () => {
        const tokenlessAutomation = Object.freeze({ name: 'Elemental Attunement', automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', casting_time: '1 bonus action' }) });
        const noAutomation = Object.freeze({ name: 'Elemental Attunement' });

        it.each([
            ['tokenless automation (no saveDc contract)', tokenlessAutomation],
            ['no automation at all', noAutomation],
        ])('unresolvable save DC contract (%s) → loud console.error + refusal face, no picker, zero writes — the null→0 laundering is dead', async (_label, action) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const props = makeProps({ action });
            render(<ElementalAttunementModal {...props} />);

            // LOUD refusal: the validate-first guard disclosed the unresolvable contract.
            expect(errSpy).toHaveBeenCalledWith(
                '[ElementalAttunementModal] Elemental Attunement automation row carries no resolvable save DC contract — refusing to compute a DC (expected saveDc: \'ability\' + saveAbility)',
                expect.objectContaining({ actionName: 'Elemental Attunement' }),
            );
            // The refusal face REPLACES the element picker — the phase machine never advances.
            expect(screen.getByText(/carries no resolvable save DC contract/)).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^Fire/ })).not.toBeInTheDocument();
            expect(screen.queryByText('Choose the element for your manifestation:')).not.toBeInTheDocument();
            // Zero writes + no rolls: the null DC never reaches any save comparison.
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            // Cancel is the honest exit — once, still zero writes.
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expect(cells.size).toBe(0);
        });
    });

    describe('map-overlay loading seam', () => {
        it('loads map data by exact campaign+name and drives the resolved map targets into processing', async () => {
            const mapData = Object.freeze({
                players: Object.freeze([Object.freeze({ name: 'Player1', gridX: 5, gridY: 5 })]),
                placedItems: Object.freeze([]),
            });
            combatData.getCombatSummary.mockReturnValue(playerFixture);
            mapsService.loadMapData.mockResolvedValue(mapData);
            aoeService.getAffectedCreatures.mockReturnValue([{ creature: playerFixture.creatures[0] }]);
            renderModal({ mapName: 'test-map', activeOverlay: OVERLAY });
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            expect(await screen.findByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();
            expect(document.querySelector('.abjure-result-pending')).toHaveTextContent('Player1: Waiting for save roll...');
            expect(mapsService.loadMapData).toHaveBeenCalledWith(CAMPAIGN, 'test-map');
            // The AOE consumed the LOADED map object's players, not an empty default.
            expect(aoeService.getAffectedCreatures).toHaveBeenCalledWith(OVERLAY, mapData.players, [], playerFixture);
        });
    });

    describe('targets phase without a combat summary', () => {
        it('FIXED (was stranding pin): the no-overlay arm degrades to the picker\'s OWN empty-roster face — Skip (onClose once, zero writes) is the exit', async () => {
            combatData.getCombatSummary.mockReturnValue(null);
            const props = makeProps();
            render(<ElementalAttunementModal {...props} />);

            expect(screen.getByText('Choose the element for your manifestation:')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // The picker is still gone (element→targets→creatureSelection transitioned) and
            // nothing resolving renders — the stranding pin's face assertions survive; the
            // null fallback render is gone with them.
            expect(screen.queryByText('Choose the element for your manifestation:')).not.toBeInTheDocument();
            expect(screen.queryByText('Resolving DEX saving throws (DC 12)...')).not.toBeInTheDocument();
            // FIXED (fixpass⚠#354, family face 1 — was: phase 'targets' stranded, the
            // fallback rendered null, onClose never fired, and the parent's modal state
            // stayed stuck open): the fleet null-safe degradation (SleepModal:23 /
            // MistyWandererModal:15 idiom) enumerates an EMPTY roster — the picker's OWN
            // zero-target face renders with the exits it already ships ("No targets
            // available." copy + inert Activate + Skip/Escape), byte-identical to the
            // existing empty-board behavior.
            expect(await screen.findByTestId('creature-selection-modal')).toBeInTheDocument();
            expect(screen.getByTestId('cs-modal-target-count').textContent).toBe('0');
            expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled();
            // The un-stranding contract: the picker's Skip — the file's dismissal idiom
            // (handleCreatureSelectionSkip → onClose) — is the exit, exactly once, with
            // zero writes (pure dismissal — the picker-Cancel contract in .test.jsx).
            expect(props.onClose).not.toHaveBeenCalled();
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        });

        it('FIXED (was stranding pin): the overlay arm flows the null summary to getAffectedCreatures — its own zero-hit contract lands on the fixpass#352 Cancel face', async () => {
            combatData.getCombatSummary.mockReturnValue(null);
            aoeService.getAffectedCreatures.mockReturnValue([]);
            const props = makeProps({ activeOverlay: OVERLAY });
            render(<ElementalAttunementModal {...props} />);

            fireEvent.click(screen.getByRole('button', { name: /^Fire/ }));

            // FIXED (family face 1, overlay arm): the redundant bail is gone — the
            // enumeration authority is consulted WITH the null summary and its own guard
            // (aoeService.js:19 — !combatSummary?.creatures ⇒ []) is the declared
            // null-cs contract, returning the zero-hit shape.
            expect(await screen.findByText('Resolving DEX saving throws (DC 12)...')).toBeInTheDocument();
            expect(aoeService.getAffectedCreatures).toHaveBeenCalledWith(OVERLAY, [], [], null);
            // The zero-hit dead-end is EXACTLY fixpass#352's adjudicated condition: nothing
            // resolves (the resolve effect stays gated on selectedTargets.size > 0), no
            // results, no note, no Close — and the Cancel is the exit, once, zero writes.
            expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();
            expect(screen.queryByText('Elemental Attunement (Fire) — Results')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
            expect(props.onClose).not.toHaveBeenCalled();
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        });
    });
});
