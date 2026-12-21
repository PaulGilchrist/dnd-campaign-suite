// @maintained-by-ai 2026-12-13
/**
 * ElementalAttunementModal — SUMMARY SECTION lane (jsx:736-773 rendering + the Close commit
 * DESCRIPTION variant). This lane owns what only the summary view can show: the per-element
 * summary VARIANT lines (Fire-saved and Cold-failed exact lines are npc-save's; the Cold-saved,
 * Lightning-failed, Thunder-saved and Fire-failed lines — plus the CON DC banner variant — are
 * owned here), multi-target AGGREGATE rows (row order, success/fail className mapping on the
 * summary rows, mixed pass/fail NOT sorted), and the mixed NPC+player aggregation (NPCs always
 * land above an awaited player — resolution order, not selection order — pinned as a product
 * note). The expiration log DESCRIPTION VARIANT (custom action name ⇒ hardcoded default
 * description) is owned here; the default-Fire payload is deactivation's, and onClose-on-Close
 * is .phase-flow's/.deactivation's (consolidated 2026-12-13 — see TRIMMED).
 *
 * HARNESS (stated per .player-save run2#1977 handoff): every element arm here reaches the summary
 * through the NPC branch — creatures are type:'npc', resolved in-flight during processing
 * (d20 draw at jsx:396), never via a dispatched 'save-result' event. So the Fire-failed line
 * pinned below ('Goblin1: Failed (d20 2+-1 = 1). … 5 fire damage') does NOT collide with
 * .player-save's PLAYER Fire-failed line (rendered off an event echo for type:'player'):
 * same template, different branch and different exact bytes. This lane consumes player-save
 * resolution MECHANISM only (one awaited prompt in the aggregation pin).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .elemental-data.test.jsx  — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as rendered, non-mutation.
 * - .test.jsx (main)          — element-phase header/instruction text, Cancel button, skip/cancel.
 * - .phase-flow.test.jsx      — master chain transitions with previous-control-gone checks, DC
 *                               MATH (DC 12 consumed as given here), processing-phase exact line,
 *                               Fire 'Save DC 12 DEX' banner in transition, pending→summary gate,
 *                               surviving-summary commit seam, zero-target stranding.
 * - .aoe-results exact lines  — pinned in .npc-save/.player-save lanes (single-target exact
 *                               result lines); this lane reuses their numbers ONLY where the pin is
 *                               aggregate ORDER, never to re-pin a lone line.
 * - .npc-save.test.jsx        — NPC save math, live store writes, exact log rows, persistAndNotify
 *                               order, and the exact single-target summary lines 'Goblin1: Saved
 *                               (d20 19+2 = 21). 1d10 fire: 1d10 [5] = 5 → 2 fire damage' and
 *                               'Goblin1: Failed (d20 11+-10 = 1) — speed reduced by 15 ft.'
 *                               (pinned by test name in its "damage elements — saved" it.each and
 *                               "Cold speed_reduction — failed save" test — the old ':435-436'
 *                               line pin went stale after run2#3413).
 * - .player-save.test.jsx     — prompt payloads, save-result event handling, listener lifecycle,
 *                               double-roll divergence. Its player addEntry rejection lanes live
 *                               in ITS bottom describe "player addEntry rejection lanes (owned here
 *                               per .error-handling delegation)" (name-cited; the old '~:758' line
 *                               pin went stale). The stale ':290-340' cite for them in
 *                               .error-handling's header is report-only, not this file.
 * - .deactivation.test.jsx    — handleResultsClose commit payloads, §39 single-clock order, the
 *                               default-Fire expiration log payload (its "attunement flags go live
 *                               in the store BEFORE the clock is armed" test — name-cited; the old
 *                               ':267-277' line pin went stale), double-commit defect pin,
 *                               inertness, and onClose-on-Close (its duplicate-clock FLAG test).
 * - .error-handling.test.jsx  — addEntry/loadMapData/addExpiration rejection survival.
 *
 * TRIMMED (2026-11-27 audit; no test lost coverage, mock surface shrunk):
 * - CreatureSelectionModal mock — PURGED (#1911/#1974/#1977 unreachable-modal method): every
 *   render passes activeOverlay, so the targets effect auto-selects (jsx:416-473) and the
 *   creatureSelection mount (jsx:686-697) is structurally unreachable. Its real import chain
 *   (spellOverlayService → already-mocked paths) is inert — .player-save proved the same purge.
 * - combatData mock key `setCombatSummaryCache` — PURGED phantom (#1910): the component imports
 *   getCombatSummary ONLY; nothing here touches the cache setter.
 * - applyDamage mirror overrides `computeDamageAfterSave` / `computeDamageAfterResistancesWithDetails`
 *   — PURGED (#1977 mirror-mock canon, real builders). The stubs re-implemented the real rules;
 *   the REAL functions are byte-identical on every fixture here (all damage elements use
 *   dcSuccess:'half'; every creature has empty resistances/immunities, so the details fn passes
 *   rawDamage through). The live-HP-mutating `applyDamageToTarget` stub STAYS — it is a harness
 *   engine (by-fixture movement proving aggregate damage), not a rules mirror; the real fn carries
 *   5-arg store/log behavior this lane deliberately keeps out.
 *
 * TRIMMED (2026-12-13 audit; 9 cases → 7, no coverage lost):
 * - Close lane CONSOLIDATED from 3 it.each arms (Cold, Thunder, renamed-Lightning) to ONE
 *   renamed-action arm. onClose-on-summary-Close is already pinned by .phase-flow's full-chain
 *   test ("onClose fires exactly once per tap") and .deactivation's duplicate-clock FLAG test —
 *   the arm-level onClose assertion was redundant. The default-name × non-Fire description arms
 *   added nothing: element interpolation into the description is proven by the retained arm
 *   (Lightning), and the default action name × Fire payload is .deactivation's pin.
 * - VACUOUS by-identity pins REMOVED: `getCombatSummary.mock.results[...].toBe(summary)` and the
 *   `.every(r => r.value === summary)` check are trivially true under `mockReturnValue` (every
 *   call returns the same object whatever the component does). The REAL identity proof is the
 *   HP assertions: the live applyDamageToTarget stub mutates only the summary object the
 *   component actually passed, so a clone/re-fetch would fail those pins.
 *
 * FLAG (product note, owned here as the aggregation lane; line refs re-verified against current
 * component bytes 2026-12-13):
 * - ElementalAttunementModal.jsx:747 — summary rows render in results-array order, which is
 *   RESOLUTION order: NPCs (resolved during processing) always appear ABOVE players (appended
 *   when their save-result event lands), regardless of selection order. A player selected first
 *   is listed last. Pinned below; product fix: order rows by selection order if that matters.
 * - ElementalAttunementModal.jsx:632-633 — expiration description hardcodes 'Elemental
 *   Attunement' even when the action has a custom name (abilityName carries action.name); the
 *   pair can silently drift. The renamed-action arm below pins the actual behavior.
 *
 * Anti-vacuity: live runtime store (cells inspected); live applyDamageToTarget stub mutates the
 * ONE by-identity combat fixture so aggregate HP movement is proven on the summary itself;
 * REAL computeDamageAfterSave/Resistances run (rule math is not restated here); Math.random
 * pinned (d20 = floor(r*20)+1 at jsx:396; promptId draw at jsx:226 consumes the earlier value —
 * sequential Once pins account for it) so every roll total in every exact line is deterministic;
 * Date.now frozen; exact full-line text; exact row className mapping; role-scoped queries; fresh
 * vi.fn onClose per render; mockReset + re-arm per test; findBy only for genuine async seams
 * (overlay→processing .then, pending→summary passive gate) — all SYNC-settled state asserted
 * directly; captured promptId dispatched directly; no bare setTimeout, no wall-clock waits.
 */
import { render, screen, fireEvent, cleanup, configure } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// Flake hardening (same mechanism as the registered player-save flake, bugs.md:552): dice here
// are fully pinned (rollExpression mocked, sequential Math.random d20 per case) and forks-pool
// isolation excludes cross-file leaks — the live risk is passive-effect flush starvation vs the
// DEFAULT 1000ms findBy budget. Witnessed RED under contention this window: full modals-slice
// run 4/10, this file 1240ms, 1 failed (gate expired just past its 1s budget). Pin 3000ms
// (3x observed stall, bounded): exact-byte assertions unchanged, patience only.
configure({ asyncUtilTimeout: 3000 });

// ── Live runtime store (anti-vacuous): commits land here, cells inspected directly ──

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

// LIVE save/resistance math runs from the REAL module (no mirror stubs — see TRIMMED header);
// only applyDamageToTarget is stubbed, as a live HP-mutator so aggregate damage landing on
// MULTIPLE creatures is proven on the summary fixture itself, not on a call-args echo.
vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...await importOriginal(),
    applyDamageToTarget: vi.fn((summary, targetName, damage) => {
        const creature = summary?.creatures?.find(c => c.name === targetName);
        if (creature) creature.currentHp = Math.max(0, creature.currentHp - damage);
    }),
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

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../services/rules/combat/applyDamage.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';

const { cells } = runtime;
const { applyDamageToTarget } = applyDamage;

// ── Fixtures (frozen where the component must not mutate; creature HP stays mutable —
//    the live applyDamageToTarget stub moves it) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';
const OVERLAY = Object.freeze({ type: 'sphere' });
const FROZEN_TS = 1737000000000;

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

// ONE summary per test, handed back by identity; the overlay auto-selects in list order,
// so this lane controls aggregate ordering at its source.
function seedCreatures(creatures) {
    const summary = Object.freeze({ creatures: Object.freeze(creatures) });
    combatData.getCombatSummary.mockReturnValue(summary);
    aoeService.getAffectedCreatures.mockReturnValue(summary.creatures.map(c => ({ creature: c })));
    return summary;
}

function npc(name, saveBonuses, currentHp = 7) {
    return { name, type: 'npc', currentHp, maxHp: currentHp, saveBonuses: { dex: -10, con: -10, ...saveBonuses }, resistances: [], immunities: [] };
}

function clickElement(element) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${element}`) }));
}

function summaryRows() {
    return Array.from(document.querySelectorAll('.aoe-results > div'));
}

// Close exists ONLY in the summary phase — finding it gates the transition (owned by .phase-flow;
// consumed here as the entry condition into the summary section).
async function openSummary(element) {
    clickElement(element);
    return screen.findByRole('button', { name: /Close/ });
}

// ── Setup / teardown ──

beforeEach(() => {
    // Default d20 = floor(0.5*20)+1 = 11 (fails DC 12 with the -10 default bonuses);
    // arms override with pinned per-scenario values.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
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
    const liveApply = applyDamageToTarget.getMockImplementation();
    applyDamageToTarget.mockReset().mockImplementation(liveApply);
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    savePromptService.sendSavePrompt.mockReset();
    persistAndNotify.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal summary section', () => {
    describe('per-element summary variant lines (the ones npc-save does NOT pin)', () => {
        // Fire-SAVED and Cold-FAILED exact lines are .npc-save's; every arm below is a variant
        // nothing else pins: Cold-saved, Lightning-failed, Thunder-saved (+CON banner), Fire-failed.
        // All arms render through the NPC branch (see HARNESS header) — type:'npc', resolved
        // during processing, no save-result event.
        it.each([
            {
                element: 'Cold', saveBonuses: { dex: 2 }, random: 0.9, cls: 'abjure-result-success',
                banner: 'Save DC 12 DEX',
                line: 'Goblin1: Saved (d20 19+2 = 21) — no effect.',
            },
            {
                element: 'Lightning', saveBonuses: { dex: -10 }, random: 0.3, cls: 'abjure-result-fail',
                banner: 'Save DC 12 DEX',
                line: 'Goblin1: Failed (d20 7+-10 = -3). 1d8 lightning: 1d8 [5] = 5 → 5 lightning damage',
            },
            {
                // Thunder routes through the damage template (push is dead code — pinned by
                // .npc-save); the CON save banner VARIANT is owned here.
                element: 'Thunder', saveBonuses: { con: 4 }, random: 0.75, cls: 'abjure-result-success',
                banner: 'Save DC 12 CON',
                line: 'Goblin1: Saved (d20 16+4 = 20). 1d6 thunder: 1d6 [5] = 5 → 2 thunder damage',
            },
            {
                element: 'Fire', saveBonuses: { dex: -1 }, random: 0.05, cls: 'abjure-result-fail',
                banner: 'Save DC 12 DEX',
                line: 'Goblin1: Failed (d20 2+-1 = 1). 1d10 fire: 1d10 [5] = 5 → 5 fire damage',
            },
        ])('$element renders the exact $cls row: $line', async ({ element, saveBonuses, random, cls, banner, line }) => {
            vi.spyOn(Math, 'random').mockReturnValue(random);
            seedCreatures([npc('Goblin1', saveBonuses)]);

            render(<ElementalAttunementModal {...makeProps()} />);
            await openSummary(element);

            expect(screen.getByText(`Elemental Attunement (${element}) — Results`)).toBeInTheDocument();
            expect(screen.getByText(banner)).toBeInTheDocument();
            const rows = summaryRows();
            expect(rows).toHaveLength(1);
            expect(rows[0].className).toBe(cls);
            expect(rows[0].textContent).toBe(line);
            expect(document.querySelector('.abjure-result-pending')).toBeNull();
        });
    });

    describe('multi-target aggregate rows', () => {
        it('renders one row per resolved NPC in SELECTION order, mixed pass/fail unsorted, with exact per-row text and class', async () => {
            // Overlay auto-selects [Goblin1, Goblin2]; the d20 queue consumes Math.random in that
            // same iteration order: Goblin1 0.9 → 19 (19+2 = 21 ≥ 12 SAVED, half = 2),
            // Goblin2 0.05 → 2 (2+-1 = 1 < 12 FAILED, full 5). Halving is REAL
            // computeDamageAfterSave('half'), not a stubbed echo.
            vi.spyOn(Math, 'random').mockReturnValueOnce(0.9).mockReturnValueOnce(0.05);
            const summary = seedCreatures([
                npc('Goblin1', { dex: 2 }),
                npc('Goblin2', { dex: -1 }),
            ]);

            render(<ElementalAttunementModal {...makeProps()} />);
            await openSummary('Fire');

            const rows = summaryRows();
            expect(rows.map(r => r.className)).toEqual(['abjure-result-success', 'abjure-result-fail']);
            expect(rows.map(r => r.textContent)).toEqual([
                'Goblin1: Saved (d20 19+2 = 21). 1d10 fire: 1d10 [5] = 5 → 2 fire damage',
                'Goblin2: Failed (d20 2+-1 = 1). 1d10 fire: 1d10 [5] = 5 → 5 fire damage',
            ]);
            // Aggregate damage landed on the LIVE fixture: half on save, full on fail.
            expect(summary.creatures.find(c => c.name === 'Goblin1').currentHp).toBe(5);
            expect(summary.creatures.find(c => c.name === 'Goblin2').currentHp).toBe(2);
        });

        it('FLAG: NPC rows always aggregate ABOVE an awaited player — rows follow resolution order, not selection order', async () => {
            // Selection order is [Player1, Goblin1] (overlay list order, preserved by the Set),
            // but the NPC resolves during processing and the player only lands when its
            // save-result event arrives — so the summary lists Goblin1 FIRST.
            // Sequential draws: promptId (jsx:226) consumes 0.5, the NPC d20 (jsx:396) draws 0.9.
            vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.9);
            const player = { name: 'Player1', type: 'player', currentHp: 20, maxHp: 20, saveBonuses: {}, resistances: [], immunities: [] };
            const summary = seedCreatures([player, npc('Goblin1', { dex: 5 })]);

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');

            // Behind the pending gate (mechanism owned by .phase-flow/.player-save): consume it.
            // ONE prompt is the fixture anchor; the promptId is captured ONLY to address the
            // event — payload SHAPE is .player-save's, not re-pinned here.
            expect(await screen.findByText('Waiting for save roll...', { selector: 'em' })).toBeInTheDocument();
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
            const [, prompt] = savePromptService.sendSavePrompt.mock.calls[0];

            // Player FAILS with the event's rawDamage echo (8): full damage, no halving.
            fireEvent(window, new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, roll: 3, total: 5, saveBonus: 2, success: false, rawDamage: 8 },
            }));

            await screen.findByRole('button', { name: /Close/ });

            const rows = summaryRows();
            // FIXED (run2#1977 leg a): the Player1 row is now SELF-CONSISTENT — '[8] = 8':
            // the summary re-displays the ECHOED rawDamage for BOTH the dice and the total
            // (the resolver no longer re-rolls at resolve time; .player-save owns the
            // log-side pin + the roll-count guard). Was: '[5] = 8' — this face re-displaying
            // the double-roll contradiction (rolls re-rolled from the mocked die, total from
            // the event echo). The Goblin1 row is the NPC lane — untouched by the fix.
            expect(rows.map(r => r.textContent)).toEqual([
                'Goblin1: Saved (d20 19+5 = 24). 1d10 fire: 1d10 [5] = 5 → 2 fire damage',
                'Player1: Failed (d20 3+2 = 5). 1d10 fire: 1d10 [8] = 8 → 8 fire damage',
            ]);
            expect(rows.map(r => r.className)).toEqual(['abjure-result-success', 'abjure-result-fail']);
            // Aggregate damage on the LIVE fixture: NPC halved on save (7−2), player full on fail (20−8).
            // These HP pins are ALSO the by-identity proof: the stub mutates only the summary object
            // the component itself passed — a clone or re-fetch would leave them unmoved.
            expect(summary.creatures.find(c => c.name === 'Goblin1').currentHp).toBe(5);
            expect(summary.creatures.find(c => c.name === 'Player1').currentHp).toBe(12);
            // The resolved player is retired from the pending list — the aggregate has no ghosts.
            expect(document.querySelector('.abjure-result-pending')).toBeNull();
        });
    });

    describe('close from summary — expiration log DESCRIPTION variant', () => {
        // The DEFAULT Fire expiration payload AND onClose-on-Close are siblings' pins
        // (.deactivation "attunement flags go live…" test; .phase-flow full-chain / .deactivation
        // FLAG test). This lane owns the one variant nothing else pins: a CUSTOM action name.
        // FLAG (jsx:632-633): abilityName carries the custom name while the description
        // hardcodes 'Elemental Attunement' — the pair can silently drift; pinned as rendered.
        // Element interpolation is proven here (Lightning); the default-name × Fire bytes are
        // .deactivation's — the old Cold/Thunder it.each arms re-walked the same template path.
        it('Close logs the exact expiration row: custom abilityName, hardcoded default description', async () => {
            seedCreatures([npc('Goblin1', {})]);
            const customAction = Object.freeze({ name: 'Storm Soul Manifestation', automation: baseAction.automation });

            render(<ElementalAttunementModal {...makeProps({ action: customAction })} />);
            const closeBtn = await openSummary('Lightning');
            fireEvent.click(closeBtn);

            // Exactly ONE ability_use row (same filter idiom as .deactivation); the description
            // is BYTE-exact including the interpolated element and the hardcoded default name.
            expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Storm Soul Manifestation',
                description: `${PLAYER}'s <strong>Elemental Attunement (Lightning)</strong> lasts 10 minutes.`,
            }]]);
        });
    });
});
