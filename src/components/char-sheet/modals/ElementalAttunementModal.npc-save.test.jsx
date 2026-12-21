// @maintained-by-ai 2026-12-18
/**
 * ElementalAttunementModal — NPC SAVE RESOLUTION lane (resolveAllSavesAndDamage NPC branch).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx (main)          — mount contract (+ mount purity), element-phase inertness,
 *                               Cancel/Skip onClose contracts.
 * - .elemental-data.test.jsx  — ELEMENT_DATA/ELEMENT_DESCRIPTIONS as rendered, non-mutation.
 * - .phase-flow.test.jsx      — element→targets→processing→summary transitions, DC math,
 *                               map-overlay loading, overlay click-to-close guard, stranding pins.
 * - .player-save.test.jsx     — save prompts, save-result event handling, listener lifecycle.
 * - .save-dismissed.test.jsx  — save-dismissed drain lane (neutral row + save_dismissed log).
 * - .summary.test.jsx         — onClose invocation on Close, expiration log DESCRIPTION variants,
 *                               and the OTHER four single-target result lines (Cold-saved,
 *                               Lightning-failed, Thunder-saved, Fire-failed).
 * - .deactivation.test.jsx    — handleResultsClose commit payloads, §39 single-clock order,
 *                               double-commit defect pin, inertness. Close is NEVER clicked here.
 * - .duration-clock.test.jsx  — duration derivation from the disk row + release-clock drain matrix.
 * - .error-handling.test.jsx  — every addEntry/loadMapData/addExpiration REJECTION lane and the
 *                               unguarded .then pins (commit survival under a rejecting log is
 *                               delegated there; this lane asserts the happy-path payloads).
 * This lane owns NPC save math (pinned d20, missing-bonus default at jsx:393, pass/fail
 * threshold INCLUDING the DC-tie >= semantics at jsx:398), the exact store writes THROUGH LIVE
 * cells/summary (full damage applied / half on save / speed_reduction written once / appended to
 * existing / never on saves), the exact log rows ('roll' save-damage and 'ability_use' — full
 * field-by-field, timestamp frozen), the exact single-target summary-phase result lines
 * (Fire-saved, Cold-failed), and persistAndNotify identity + write order (in-memory HP mutation
 * lands BEFORE persist).
 * Lightning is NOT armed here: it shares Fire's exact damage branch (only data constants differ)
 * and its 1d8/lightning mapping is pinned as rendered data by .elemental-data and as a rendered
 * Failed row by .summary — re-running the identical branch would add no branch coverage.
 *
 * TRIMMED/CONSOLIDATED (this pass, 2026-12-13, 11→10 cases; restated mocks → real math):
 * - The 'summary phase result lines' it.each walked the IDENTICAL path to the Fire-saved and
 *   Cold-failed resolution tests (same fixture, same seed, same click) and asserted only a
 *   different surface — CONSOLIDATED into those two tests via expectSingleSummaryRow(); both
 *   pins survive and each test now proves the whole click→log→store→rendered-line chain.
 * - computeDamageAfterSave / computeDamageAfterResistancesWithDetails hand-rolled mirrors
 *   REMOVED (.summary/.save-dismissed precedent): the REAL implementations are byte-identical
 *   on this component's dcSuccess:'half' path (applyDamage.js:99-109, :80-97), so importOriginal
 *   supplies them; only the live HP-mutating applyDamageToTarget stub remains (harness engine,
 *   not a rules mirror).
 * - combatData `setCombatSummaryCache` PURGED (phantom #1910 — the component imports
 *   getCombatSummary only; same purge as .summary/.player-save).
 * - CreatureSelectionModal mock PURGED (#1911/#1974 unreachable-modal method — every render
 *   passes activeOverlay, so targets auto-advance to 'processing' and the creatureSelection
 *   mount is structurally unreachable; the real import chain is inert — same purge as
 *   .summary/.player-save).
 * - DC-tie arm ADDED to the saved pair: `saveTotal >= saveDc` (jsx:398) was only pinned at
 *   21-vs-12 and 1-vs-12, so a `>` mutation would have passed both; 11+1 = 12 exactly is the
 *   only pin that catches it (5e: a tie beats the DC).
 * - Cold-failed's duplicate `summary.creatures[0].currentHp` pin dropped — seedNpc returns the
 *   creature INSIDE the frozen summary; `npc.currentHp` already pins the same object.
 *
 * FIXED (2026-12-14, Thunder dispatch fix + fixpass#35 canonical-push rewiring — was: FLAG
 * dead code, pinned not fixed):
 * - ElementalAttunementModal.jsx NPC dispatch USED TO run `elementData?.damage` BEFORE the
 *   `effect` dispatch, so every element WITH damage — including Thunder (effect:'push') — routed
 *   through resolveNpcDamageResult and the push chain (resolveNpcPushDamage, applyNpcPush,
 *   resolveNpcPushResult) NEVER fired: a failed NPC CON save took the 1d6 and silently lost the
 *   10 ft push. The dispatch now runs `effect` FIRST (resolveNpcEffectResult → push /
 *   speed_reduction; an unrecognised effect falls through to damage), so Thunder resolves through
 *   resolveNpcPushResult — damage + applyNpcPush composed in one lane.
 * - fixpass#35 (this pass): applyNpcPush USED TO write the push record to a DEAD KEY in a
 *   NON-CANONICAL SHAPE — `setRuntimeValue(targetName, 'targetEffects', …)` on a PER-CREATURE
 *   key whose only reader app-wide was this modal, entry `{target, direction, distance, source,
 *   feature}` with NO `effect:'push'` key — the record landed but no downstream consumer read
 *   it. It now rides the CANONICAL push lane: `registerTargetEffect(campaignName, target,
 *   'push', actionName, {value, movedDistanceFt, duration:'instant'})` (the REGISTERED 'push'
 *   key; precedents WM-006 weaponMasteryHandler applyPushMastery + CLA-393
 *   wrathOfTheSeaHandler), which lands the te row in the CAMPAIGN 'targetEffects' bucket —
 *   consumed by computeConditionEffects' EARLY push handler (effects.pushEffect /
 *   pushDistance = te.value || 10) and the badge lane. The Thunder arm below asserts the FIXED
 *   behavior: the failed save lands the damage AND the canonical campaign-bucket push te; the
 *   saved arm pins the `if (!success)` push gate (half damage, zero store writes).
 *
 * FIXED (fixpass#645, 2026-12-18 — DOUBLE-RESISTANCE): resolveNpcDamageResult /
 * resolveNpcPushResult passed the LOCALLY PRE-REDUCED finalDamage with
 * `ignoreResistance:false` → the engine RE-APPLIED resistance (applyDamage.js:1302) → a
 * resistant target was halved TWICE (floor(raw/4) applied) while the log row and summary line
 * claimed floor(raw/2) (#628 claim-mismatch face). Flipped to the SaveAttackAoeModal
 * convention (:151/:260 — pre-reduced + `ignoreResistance:true`); the 4 convention arg pins
 * flipped with it. The applyDamageToTarget stub is now an ENGINE-CONTRACT MIRROR: it runs the
 * REAL computeDamageAfterResistancesWithDetails (importOriginal — no restated rule logic) over
 * the incoming value unless the caller set ignoreResistance, so the new RESISTANT-target
 * regressions prove halve-ONCE behaviorally: reverting the convention makes the mirror halve
 * the pre-reduced value AGAIN (HP moves by floor(raw/4) — RED).
 * FIXED (W8(a) owner ruling 2026-12-18 — Elemental Absorption vs save damage): the
 * convention gained TWO legs. (1) Every apply on this lane now carries the
 * `preResistanceRawDamage` marker (the instance value BEFORE the lane's own
 * pre-reduction) — the engine's consumeElementalAbsorptionOnApply sees/consumes on save
 * damage (the RAW "when you take damage" reading; ignoreResistance:true produces no
 * 'resistant' detail, so the marker is what the consumer sees). (2) The lane FOLDS the
 * armed elemental_absorption (MA-0681) instance-resistance into its OWN local
 * pre-reduction (addElementalAbsorptionResistances — the engine's NPC fold twin), so a
 * save instance is halved exactly ONCE as the attack lane's canonical pipeline halves it
 * (resistance never stacks). The 6 convention arg pins flipped with the marker field;
 * the armed fold is pinned below. The consume itself (stamp strip + honest log) is
 * engine-side — pinned in applyDamage.elemental-absorption.test.js.
 *
 * Anti-vacuity: live runtime store (cells inspected directly — a never-issued commit is a missing
 * cell, not a call-recorder echo); live applyDamage mock mutates the ONE by-identity combat
 * fixture so "damage applied / none" is proven on the summary itself; REAL damage math via
 * importOriginal (no restated rule logic); exact full log rows with a frozen Date.now timestamp
 * (an extra or missing field flips the pin); Math.random pinned (d20 = floor(r*20)+1);
 * role-scoped queries; frozen inputs; fresh vi.fn onClose per render; no bare setTimeout, no
 * timers of any kind on this seam.
 */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

// ── Live runtime store (anti-vacuous): condition writes land here; cells inspected directly ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
    const cells = new Map();
    const read = (key, prop) => cells.get(`${key}|${prop}`) ?? null;
    const write = (key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); };
    return {
        cells,
        getRuntimeValue: vi.fn(read),
        setRuntimeValue: vi.fn(write),
        // The modal's canonical push lane loads the REAL targetEffectDefinitions →
        // targetEffectsBucket chain, whose empty-bucket evict branch imports
        // deleteRuntimeKey. This lane never empties the bucket (the push te is a
        // one-row append), so it stays uncalled — declared so the mock stays
        // store-faithful to the module surface instead of a missing-export undefined.
        deleteRuntimeKey: vi.fn(),
    };
});

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

// LIVE applyDamageToTarget only: it mutates the fixture's currentHp so "damage applied /
// half / none" is proven on the summary object itself, not on a call-args echo. fixpass#645:
// the stub is an ENGINE-CONTRACT MIRROR — it runs the REAL resistance function over the
// incoming value unless the caller set ignoreResistance (applyDamage.js:1302), so the
// halve-ONCE convention is proven behaviorally, not just on the arg echo. The REAL
// computeDamageAfterSave / computeDamageAfterResistancesWithDetails / normalizeSaveType stand
// in via importOriginal — they are byte-identical on this component's dcSuccess:'half' path,
// so restating them here would be over-mocking (.summary/.save-dismissed precedent).
vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => {
    const original = await importOriginal();
    return {
        ...original,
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

// CreatureSelectionModal is NOT mocked (2026-12-13 purge, same as .summary/.player-save):
// every render here passes activeOverlay, so phase jumps targets→processing and the
// creatureSelection mount can never occur. The real module's import chain lands entirely
// on paths this file already mocks, so importing it is inert.

// ── Re-import mocked modules ──

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../services/rules/combat/applyDamage.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';

const { cells } = runtime;
const { applyDamageToTarget } = applyDamage;

// ── Fixtures (frozen where the component must not mutate; creature HP stays mutable —
//    the live applyDamage mock moves it) ──

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';
const NPC = 'Goblin1';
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

// ONE summary per test, handed back by identity; exact-arg/identity assertions prove the
// component consumed THIS fixture and mutated THIS creature.
function seedNpc({ saveBonuses = { dex: -10, con: -10 }, currentHp = 7, omitSaveBonuses = false, resistances = [] } = {}) {
    const npc = { name: NPC, type: 'npc', currentHp, maxHp: 7, resistances, immunities: [] };
    if (!omitSaveBonuses) npc.saveBonuses = saveBonuses;
    const summary = Object.freeze({ creatures: Object.freeze([npc]) });
    combatData.getCombatSummary.mockReturnValue(summary);
    aoeService.getAffectedCreatures.mockReturnValue(summary.creatures.map(c => ({ creature: c })));
    return { npc, summary };
}

function clickElement(element) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${element}`) }));
}

// The summary phase renders exactly ONE row per target with the success/fail class; the Close
// button exists ONLY in the summary phase, so finding it gates the phase transition.
async function expectSingleSummaryRow(cls, text) {
    await screen.findByRole('button', { name: /Close/ });
    const rows = Array.from(document.querySelector('.aoe-results').children);
    expect(rows).toHaveLength(1);
    expect(rows[0].className).toBe(cls);
    expect(rows[0].textContent).toBe(text);
}

// ── Setup / teardown ──

beforeEach(() => {
    // Save roll = floor(r*20)+1: 0.5 → 11 (fails DC 12 with -10 or with the 0 default;
    // TIES at exactly DC 12 with +1 at 0.5 — jsx:398 is >=; passes with +2 at 0.9 → 19).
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
    runtime.deleteRuntimeKey.mockReset();
    diceRoller.rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    const liveApply = applyDamageToTarget.getMockImplementation();
    applyDamageToTarget.mockReset().mockImplementation(liveApply);
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    persistAndNotify.mockReset();
});

// ── Tests ──

describe('ElementalAttunementModal — NPC save resolution', () => {

    describe('damage elements — failed saves', () => {
        it.each([
            { label: 'Fire (dex save)', element: 'Fire', seed: {}, saveBonus: -10, saveType: 'dex', formula: '1d10', damageType: 'fire' },
            { label: 'Fire, NPC missing saveBonuses (defaults to 0)', element: 'Fire', seed: { omitSaveBonuses: true }, saveBonus: 0, saveType: 'dex', formula: '1d10', damageType: 'fire' },
        ])('$label: full damage THROUGH the live summary, exact roll row, no effect writes', async ({ element, seed, saveBonus, saveType, formula, damageType }) => {
            const { npc, summary } = seedNpc(seed);

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement(element);

            // Exact full row of the damage resolver (resolveNpcDamageResult) — every field.
            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType,
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 11,
                saveBonus,
                saveRawRolls: [11],
                timestamp: FROZEN_TS,
                formula,
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType,
                finalDamage: 5,
            }]]);
            // Damage applied UNHALVED through the live mutator: exact call args AND the moved HP.
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 5, [damageType], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(2);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith(formula);
            // The damage branch writes NOTHING to the store: no conditions, no targetEffects —
            // the live cells are the proof, not a call echo.
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
        });

        // B4-1 fleet sweep (fixpass#728 PLAYER-check canon, ruling 2026-12-20):
        // ONLY an exact 'player' type takes the player-prompt branch. The former
        // `type === 'npc'` allowlist misrouted 'monster'-typed AND type-less
        // creatures into the PLAYER prompt (the #560-traced quirk) — these two
        // arms pin the fixed routing: both auto-roll on the MONSTER branch (the
        // failed Fire save lands damage through the live mutator) and NO prompt
        // is sent.
        it.each([
            { label: 'a "monster"-typed creature', makeCreature: () => ({ name: 'Monster M', type: 'monster', currentHp: 7, maxHp: 7, resistances: [], immunities: [], saveBonuses: { dex: -10 } }) },
            { label: 'a type-less creature', makeCreature: () => ({ name: 'Mystery M', currentHp: 7, maxHp: 7, resistances: [], immunities: [], saveBonuses: { dex: -10 } }) },
        ])('routing: $label auto-rolls on the MONSTER branch — damage lands, no prompt', async ({ makeCreature }) => {
            const target = makeCreature();
            const summary = Object.freeze({ creatures: Object.freeze([target]) });
            combatData.getCombatSummary.mockReturnValue(summary);
            aoeService.getAffectedCreatures.mockReturnValue(summary.creatures.map(c => ({ creature: c })));

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');

            // The monster branch fired: the failed save (11 - 10 = 1 < DC 12)
            // landed the full 1d10 (=5) damage through the live mutator, and NO
            // player prompt was sent.
            await waitFor(() => expect(target.currentHp).toBe(2));
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, target.name, 5, ['fire'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(sendSavePrompt).not.toHaveBeenCalled();
        });

        // fixpass#645 (DOUBLE-RESISTANCE regression — mutant-discriminating, the
        // resolveNpcDamageResult site): a RESISTANT target's damage must halve ONCE. The modal
        // pre-reduces locally (the REAL computeDamageAfterResistancesWithDetails via
        // importOriginal) and rides the value with ignoreResistance:true (the SaveAttackAoeModal
        // :151/:260 convention), so the engine-contract mirror above must NOT halve again.
        // Revert the convention (ignoreResistance:false) and the mirror halves the pre-reduced
        // 2 AGAIN → HP moves by floor(2/2)=1 (7−1=6) AND the arg pin flips — RED on both faces.
        it('fire-resistant NPC (failed save): halves ONCE — the pre-reduced 2 rides with ignoreResistance:true, HP moves exactly the claimed 2', async () => {
            const { npc, summary } = seedNpc({ resistances: ['fire'] });

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            // Exact full row — the log claims the halve-ONCE number (#628 discipline: the log
            // cannot claim more than the engine applies).
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 11,
                saveBonus: -10,
                saveRawRolls: [11],
                timestamp: FROZEN_TS,
                formula: '1d10',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'fire',
                finalDamage: 2,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 2, ['fire'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            // HP moved exactly the halve-ONCE amount: 7 − 2 = 5 (the mirror's second halve
            // under the reverted convention would land 6 — the behavioral RED).
            expect(npc.currentHp).toBe(5);
            await expectSingleSummaryRow('abjure-result-fail', 'Goblin1: Failed (d20 11+-10 = 1). 1d10 fire: 1d10 [5] = 5 → 2 fire damage');
        });

        // W8(a) owner ruling (2026-12-18) — the save lane FOLDS the armed Elemental
        // Absorption (MA-0681) instance-resistance into its OWN pre-reduction: an armed
        // Fire-absorbing NPC takes the save instance HALVED (the fold — resistance never
        // stacks, so the halve is exactly ONCE), and the apply rides the folded value with
        // the preResistanceRawDamage marker (the PRE-fold instance value) so the engine's
        // absorption consumer sees/consumes. The consume itself (stamp strip + honest log)
        // is pinned engine-side in applyDamage.elemental-absorption.test.js — this file's
        // stub is the harness engine mirror, not the rules consumer.
        it('armed Elemental Absorption (MA-0681): the save instance folds HALVED locally and rides the preResistanceRawDamage marker', async () => {
            cells.set(`${NPC}|activeBuffs`, [{ effect: 'elemental_absorption', resistanceTypes: ['Fire'] }]);
            const { npc, summary } = seedNpc();

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            // The fold halved the failed-save 5 → 2 ONCE; the marker carries the PRE-fold
            // instance value (the absorption consumer's honest raw), NOT the folded 2.
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 2, ['fire'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(5); // 7 − 2, through the live mutator
            // The log row claims the folded number (#628 discipline: claim ≤ applied).
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 11,
                saveBonus: -10,
                saveRawRolls: [11],
                timestamp: FROZEN_TS,
                formula: '1d10',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'fire',
                finalDamage: 2,
            }]]);
            await expectSingleSummaryRow('abjure-result-fail', 'Goblin1: Failed (d20 11+-10 = 1). 1d10 fire: 1d10 [5] = 5 → 2 fire damage');
        });
    });

    // Thunder — the FIXED effect-before-damage dispatch (was: the dead-code FLAG arm inside the
    // damage it.each above, pinned as "push silently dropped"). resolveNpcPushResult composes
    // damage + push in one lane; applyNpcPush rides the canonical registerTargetEffect lane —
    // the te row lands in the CAMPAIGN 'targetEffects' bucket (fixpass#35 rewiring; was: a dead
    // per-creature key write in a non-canonical shape no consumer ever read).
    describe('Thunder — effect-before-damage dispatch (FIXED)', () => {
        it('failed save: full 1d6 damage AND the canonical campaign-bucket push te land, exact roll row, exact summary line', async () => {
            const { npc, summary } = seedNpc();

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Thunder');

            // Exact full row of the push resolver (resolveNpcPushResult) — byte-identical in
            // shape to the damage resolver's row, every field.
            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'con',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 11,
                saveBonus: -10,
                saveRawRolls: [11],
                timestamp: FROZEN_TS,
                formula: '1d6',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'thunder',
                finalDamage: 5,
            }]]);
            // Damage applied UNHALVED through the live mutator: exact call args AND the moved HP.
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 5, ['thunder'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(2);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6');
            // THE FLIPPED PIN (fixpass#35 canonical-push rewiring; was: the dead per-creature
            // key write): the failed CON save OWES its 10 ft push — the CANONICAL
            // registerTargetEffect write lands the REGISTERED 'push' te row in the CAMPAIGN
            // 'targetEffects' bucket, the lane computeConditionEffects' EARLY push handler
            // (te.value || 10) and the badge lane read. Source = the feature name (CLA-393 /
            // WM-006 convention); value/movedDistanceFt = the authored effectValue '10' as a
            // NUMBER; duration 'instant'. Written through the REAL registerTargetEffect
            // (read-findIndex-merge + writeTargetEffectsBucket) onto the live cells — the
            // stored row is inspected directly, not a call-recorder echo.
            const pushEffect = {
                target: NPC,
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
            // The whole click→log→store→rendered-line chain: the failed row renders the damage
            // template (the push record is a store write, not a summary-line field).
            await expectSingleSummaryRow('abjure-result-fail', 'Goblin1: Failed (d20 11+-10 = 1). 1d6 thunder: 1d6 [5] = 5 → 5 thunder damage');
        });

        it('saved save: HALF damage and NO push te write — the `if (!success)` push gate holds', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.9); // roll 19 + con 2 = 21 ≥ DC 12
            const { npc, summary } = seedNpc({ saveBonuses: { dex: -10, con: 2 } });

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Thunder');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'con',
                saveDc: 12,
                saveResult: 'success',
                saveRoll: 19,
                saveBonus: 2,
                saveRawRolls: [19],
                timestamp: FROZEN_TS,
                formula: '1d6',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'thunder',
                finalDamage: 2,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 2, ['thunder'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 2, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(5);
            // The push gate: a saved target is pushed NOWHERE — zero store writes.
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
        });

        // fixpass#645 (DOUBLE-RESISTANCE regression — mutant-discriminating, the
        // resolveNpcPushResult site): the push lane's damage pre-reduces via
        // resolveNpcPushDamage and must ride the value with ignoreResistance:true — the
        // engine-contract mirror halves a thunder-resistant target ONCE. Revert the convention
        // and the mirror halves the pre-reduced 2 again → HP 6 + the arg pin flips — RED.
        // The push gate is UNAFFECTED by the convention flip: the failed save still owes its
        // canonical campaign-bucket push te.
        it('thunder-resistant NPC (failed save): the push lane halves ONCE — damage 2 + ignoreResistance:true, push te still lands', async () => {
            const { npc, summary } = seedNpc({ resistances: ['thunder'] });

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Thunder');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'con',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 11,
                saveBonus: -10,
                saveRawRolls: [11],
                timestamp: FROZEN_TS,
                formula: '1d6',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'thunder',
                finalDamage: 2,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 2, ['thunder'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 5, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(5);
            const pushEffect = {
                target: NPC,
                effect: 'push',
                source: 'Elemental Attunement',
                duration: 'instant',
                value: 10,
                movedDistanceFt: 10,
            };
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [pushEffect], CAMPAIGN, true);
            expect(cells.get('campaign|targetEffects')).toEqual([pushEffect]);
            expect(cells.size).toBe(1);
            await expectSingleSummaryRow('abjure-result-fail', 'Goblin1: Failed (d20 11+-10 = 1). 1d6 thunder: 1d6 [5] = 5 → 2 thunder damage');
        });
    });

    describe('damage elements — saved', () => {
        it.each([
            { label: 'Fire saved, comfortable pass (d20 19 + dex 2 = 21)', random: 0.9, roll: 19, dexBonus: 2, total: 21 },
            { label: 'Fire saved, DC TIE passes (d20 11 + dex 1 = 12 — >= at jsx:398)', random: 0.5, roll: 11, dexBonus: 1, total: 12 },
        ])('$label: HALF damage through the live summary, exact roll row, zero store writes, exact summary line', async ({ random, roll, dexBonus, total }) => {
            vi.spyOn(Math, 'random').mockReturnValue(random);
            const { npc, summary } = seedNpc({ saveBonuses: { dex: dexBonus, con: -10 } });

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Fire');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'roll',
                characterName: PLAYER,
                rollType: 'save-damage',
                name: 'Elemental Attunement',
                targetName: NPC,
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'success',
                saveRoll: roll,
                saveBonus: dexBonus,
                saveRawRolls: [roll],
                timestamp: FROZEN_TS,
                formula: '1d10',
                rolls: [5],
                total: 5,
                modifier: 0,
                damageType: 'fire',
                finalDamage: 2,
            }]]);
            expect(applyDamageToTarget).toHaveBeenCalledWith(summary, NPC, 2, ['fire'], {
                campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 2, attackerName: PLAYER, suppressHpLog: false,
            });
            expect(npc.currentHp).toBe(5);
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            await expectSingleSummaryRow('abjure-result-success', `Goblin1: Saved (d20 ${roll}+${dexBonus} = ${total}). 1d10 fire: 1d10 [5] = 5 → 2 fire damage`);
        });
    });

    describe('Cold speed_reduction', () => {
        it('failed save: writes exactly [speed_reduction] to the LIVE store, exact ability_use row, zero damage, exact summary line', async () => {
            const { npc } = seedNpc();

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Cold');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                description: 'Elemental Attunement (Cold) on <strong>Goblin1</strong>: failed DEX save (DC 12). Speed reduced by 15 ft.',
                saveRoll: 11,
                saveBonus: -10,
                saveTotal: 1,
                saveDc: 12,
                saveResult: 'failure',
            }]]);
            // The condition write landed in the LIVE cell — exact, one key, one entry.
            expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith(NPC, 'activeConditions', ['speed_reduction'], CAMPAIGN);
            expect(cells.get(`${NPC}|activeConditions`)).toEqual(['speed_reduction']);
            expect(cells.size).toBe(1);
            // Cold deals no damage: the summary is untouched, applyDamageToTarget never runs.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(npc.currentHp).toBe(7);
            await expectSingleSummaryRow('abjure-result-fail', 'Goblin1: Failed (d20 11+-10 = 1) — speed reduced by 15 ft.');
        });

        it('saved: NO condition is written to the LIVE store and logs the saved ability_use row', async () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.9); // roll 19 + dex 2 = 21 ≥ DC 12
            const { npc } = seedNpc({ saveBonuses: { dex: 2, con: -10 } });

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Cold');

            await waitFor(() => expect(logService.addEntry).toHaveBeenCalled());
            expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, {
                type: 'ability_use',
                characterName: PLAYER,
                abilityName: 'Elemental Attunement',
                description: 'Elemental Attunement (Cold) on <strong>Goblin1</strong>: saved DEX save (DC 12). No effect.',
                saveRoll: 19,
                saveBonus: 2,
                saveTotal: 21,
                saveDc: 12,
                saveResult: 'success',
            }]]);
            expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
            expect(cells.size).toBe(0);
            expect(npc.currentHp).toBe(7);
        });

        it.each([
            { initial: ['speed_reduction'], expected: ['speed_reduction'] },
            { initial: ['prone', 'restrained'], expected: ['prone', 'restrained', 'speed_reduction'] },
        ])('failed save with existing conditions $initial: exactly ONE write of $expected — no duplication, others byte-exact', async ({ initial, expected }) => {
            cells.set(`${NPC}|activeConditions`, [...initial]);
            seedNpc();

            render(<ElementalAttunementModal {...makeProps()} />);
            clickElement('Cold');

            await waitFor(() => expect(runtime.setRuntimeValue).toHaveBeenCalled());
            // Behavior-level: whatever the array identity, the LIVE cell ends up exactly right
            // and exactly ONE commit carried it (an extra re-write would flip the count).
            expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtime.setRuntimeValue).toHaveBeenCalledWith(NPC, 'activeConditions', expected, CAMPAIGN);
            expect(cells.get(`${NPC}|activeConditions`)).toEqual(expected);
            expect(cells.size).toBe(1);
        });
    });

    it('persistAndNotify: ONE persist of the SAME summary object, AFTER in-memory damage landed', async () => {
        const { npc, summary } = seedNpc();
        let hpAtPersist = null;
        persistAndNotify.mockImplementationOnce(() => { hpAtPersist = npc.currentHp; });

        render(<ElementalAttunementModal {...makeProps()} />);
        clickElement('Fire');

        await screen.findByRole('button', { name: /Close/ });
        expect(persistAndNotify).toHaveBeenCalledTimes(1);
        expect(persistAndNotify.mock.calls[0][0]).toBe(summary);
        expect(persistAndNotify.mock.calls[0][1]).toBe(CAMPAIGN);
        // Write order: the damage mutated the summary BEFORE persist made it durable
        // (the non-atomic window is pinned by .error-handling; order proven here).
        expect(hpAtPersist).toBe(2);
    });
});