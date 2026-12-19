// @maintained-by-ai 2026-12-11
/**
 * EyebiteEffectModal — PLAYER SAVE lane (prompt dispatch, the save-result listener
 * lifecycle, and handleSaveResult resolution: fail / suppress / pass).
 *
 * Ownership map (siblings — do not duplicate here):
 * - .test.jsx                    — effect list render, effect→target navigation, target filtering,
 *                                  skip/cancel, custom featureName render, stage-one mount
 *                                  purity (zero calls, zero armed listeners, inert dispatch).
 *                                  No save resolution there.
 * - .npc-save.test.jsx          — NPC auto-roll math AND all three condition mappings (the
 *                                  per-effect data pin lives THERE; each branch below is
 *                                  effect-agnostic template substitution, so one effect per
 *                                  branch is the minimum here), immunity gate aura-logging
 *                                  arm, 'monster'/type-less routing, store bookkeeping,
 *                                  inertness on that seam. The immunity gate's shared
 *                                  byte-exact rows are pinned HERE (the gate runs BEFORE
 *                                  the lane split — the npc-save side keeps only its
 *                                  aura-logging arm), plus the player-lane consequences:
 *                                  no prompt, dead listener, stats-source pick.
 * - .save-dismissed.test.jsx    — the save-dismissed drain lane (pending-prompt only).
 * This lane owns: exact sendSavePrompt payload, LIVE store resolution of a dispatched
 * save-result (fail appends, pass writes nothing, the aura-suppression arm :59-82 in
 * resolveFailedPlayerSave — pinned nowhere else), byte-exact log rows with a frozen
 * Date.now, exact promptId reuse
 * (guid minted once), the ?? 0 roll/total defaults, the listener lifetime (registers ONLY
 * while pending — the shared effect :508-522 never arms on the NPC lane because
 * pendingPrompts stays empty; dead after resolve and after unmount), garbage inertness,
 * Done-after-failure, immune-player consequence.
 *
 * FIXED (fixpass#507, 2026-12-17 — the three former source FLAGs; the pins below are
 * flipped to the fixed behavior and regression-tested):
 * - Face 1 (was :289-414, tail :413): the pending prompt is now claimed SYNCHRONOUSLY
 *   BEFORE any await (ConcentrationPromptModal rollingPromptIdsRef claim idiom —
 *   claimedPromptIdsRef, jsx :409-415). Two save-results for one promptId inside one
 *   flush resolve ONCE: the duplicate dies at the claim guard. The tail drain (:469)
 *   still runs — it drives the listener unregistration.
 * - Face 2 (was :314): the fail-arm `await getAuraConditionImmunities` (now :52-58, in
 *   the extracted resolveFailedPlayerSave :49-127 — module-level for the ESLint
 *   complexity cap) is GUARDED with the ShieldBashChoiceModal catch-release idiom. A
 *   rejection fails LOUD (console.error), releases the claim — the prompt stays pending,
 *   a re-dispatch is retryable, never wedged (#488R reject law) — and aborts before any
 *   further write. Never fail-open (applying the condition on a failed lookup would
 *   fabricate the immunity answer). A never-settling lookup still parks at the await
 *   (no timers on this seam), but the claim HOLDS: a re-dispatch stays inert instead of
 *   racing a second concurrent resolution.
 * - Face 3 (was :195-204): the cast-time PENDING row (now :298-312) is distinguishable
 *   from an answered fail — `success: null` (never false) + timestamp.
 *
 * FIXED (fixpass#728, 2026-12-18 — W3(a) sibling batch; the pins below are
 * flipped to the fixed behavior):
 * - The log descriptions that hard-coded the literal 'Eyebite' now interpolate
 *   featureName (ability_use / pending / save_result / condition rows — the
 *   former FLAG face; the custom-featureName test pins every row, flipped below).
 *   The immunity gate delegates to the shared logCastPreamble — its shared rows
 *   (byte-pinned here) ride the one preamble shape.
 * - ANSWERED 'save_result' rows now carry `timestamp` (the fleet idiom —
 *   TashasLaughter save_result rows stamp); the cast-time PENDING row keeps its
 *   fixpass#507 face-3 shape (success: null + timestamp).
 *
 * Anti-vacuity: LIVE runtime store (a never-issued commit is a missing cell, not a
 * call-recorder echo); LIVE rollback mutators moving lastAttack/results inspected directly;
 * Date.now frozen (FROZEN_TS); utils.guid pinned to PROMPT_ID and minted exactly once —
 * resolution must REUSE it, never mint fresh; rollD20 mocked but must NEVER roll here;
 * frozen summary/aura fixtures handed back by identity; role-scoped queries; wait-on-DOM
 * before dispatch; fresh vi.fn onClose per render; afterEach mockReset + re-arm (never
 * clearAllMocks); no bare setTimeout — no timers of any kind on this seam.
 */
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import EyebiteEffectModal from './EyebiteEffectModal.jsx';

vi.mock('./shared/SecondaryTargetModal.jsx', () => {
    return {
        default: vi.fn(({ title, targets, onTargetSelected, onSkip, description, confirmLabel, confirmIcon }) => {
            const firstTargetName = targets.length > 0 ? (targets[0].name || targets[0].value) : null;
            return (
                <div data-testid="secondary-target-modal">
                    <span data-testid="stm-title">{title}</span>
                    <span data-testid="stm-icon">{confirmIcon}</span>
                    <span data-testid="stm-description">{description}</span>
                    <span data-testid="stm-confirmLabel">{confirmLabel}</span>
                    <span data-testid="stm-targetCount">{targets.length}</span>
                    <button
                        onClick={() => onTargetSelected(firstTargetName)}
                        data-testid="stm-confirm"
                        type="button"
                    >
                        {confirmLabel}
                    </button>
                    <button onClick={onSkip} data-testid="stm-skip" type="button">
                        Skip
                    </button>
                    {targets.map((t, i) => (
                        <span key={i} data-testid={`stm-target-${i}`}>{t.name || t.value}</span>
                    ))}
                </div>
            );
        }),
    };
});

// ── Live runtime store (anti-vacuous): condition/targetEffects resolution writes land here;
//    cells are inspected directly ──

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

// LIVE rollback recorder: lastAttack/results are moved by these mutators and read back
// directly — "recorded" is proven on the store itself, not on a call-args echo.
vi.mock('../../../services/automation/common/damageRollback.js', () => {
    const rollback = { lastAttack: null, results: [] };
    return {
        rollback,
        storeSpellLastAttack: vi.fn((campaign, attack) => { rollback.lastAttack = { campaign, attack }; }),
        addTargetResult: vi.fn((campaign, result) => { rollback.results.push({ campaign, result }); }),
    };
});

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// rollD20 must NEVER roll on this lane — the player answers their own save.
vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve({ immunities: [], immunitySources: {} })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../../services/automation/common/damageRollback.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as automationService from '../../../services/combat/automation/automationService.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import * as auraService from '../../../services/combat/auras/auraConditionImmunity.js';
import utils from '../../../services/ui/utils.js';

const { cells, getRuntimeValue } = runtime;
const { rollback } = damageRollback;

const PLAYER = 'Elf Mage';
const CASTER = 'Witch1';
const CAMPAIGN = 'test-campaign';
const SAVE_DC = 13;
const PROMPT_ID = 'test-guid-123'; // utils.guid pinned
const FROZEN_TS = 1737000000000;
const DEFAULT_AURA = Object.freeze({ immunities: Object.freeze([]), immunitySources: Object.freeze({}) });

// One effect pins the lane; the three-way condition mapping itself is pinned in
// .npc-save.test.jsx (the branches below are effect-agnostic template substitution).
const ASLEEP = { label: 'Asleep', key: 'asleep', condition: 'unconscious' };

// ── Fixtures (frozen; handed back by identity so assertions prove THIS creature was used) ──

function makePlayer({ type = 'player', saveBonuses = { wis: 1 } } = {}) {
    const p = { name: PLAYER, type };
    if (saveBonuses) p.saveBonuses = Object.freeze(saveBonuses);
    return Object.freeze(p);
}

function summaryOf(...creatures) {
    return Object.freeze({ creatures: Object.freeze(creatures) });
}

// Fresh vi.fn per render (house rule: no shared module-level onClose).
function makeProps(overrides = {}) {
    return {
        combatSummary: summaryOf(makePlayer()),
        attackerName: CASTER,
        saveDc: SAVE_DC,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Eyebite',
        rangeFeet: 60,
        // Owner duration law (2026-11-29): the handler threads the authored '1_minute'
        // clock bytes (FINITE 10 rounds at 1 round = 6 s + until:'combat' marker).
        durationRounds: 10,
        expirationUntil: 'combat',
        ...overrides,
    };
}

// ── Byte-exact row builders (frozen ts; EVERY row stamps — the answered
//    save_result rows carry the timestamp since fixpass#728, matching the
//    pending row's fixpass#507 face-3 shape. Descriptions interpolate the
//    feature name — the hard-coded 'Eyebite' literal face is fixed.) ──

const attackFor = (dc = SAVE_DC) => ({
    casterName: CASTER,
    spellName: 'Eyebite',
    saveType: 'WIS',
    saveDc: dc,
    attackScope: 'single',
});

const abilityUseRow = (label, condLabel, dc = SAVE_DC, feature = 'Eyebite') => ({
    type: 'ability_use',
    characterName: CASTER,
    abilityName: feature,
    description: `${CASTER} casts ${feature} (${label})! ${PLAYER} must make a WIS save (DC ${dc}) or gain the ${condLabel} condition.`,
    timestamp: FROZEN_TS,
});

const pendingRow = (label, dc = SAVE_DC, feature = 'Eyebite') => ({
    type: 'save_result',
    characterName: CASTER,
    rollType: 'save-eyebite',
    targetName: PLAYER,
    saveDc: dc,
    saveType: 'WIS',
    // fixpass#507 face 3: PENDING is not FAILED — success: null (never the
    // answered-fail's false) + the timestamp make this row distinguishable.
    success: null,
    description: `${PLAYER} must make a WIS save (DC ${dc}) against ${feature} (${label})...`,
    timestamp: FROZEN_TS,
});

const saveResultRow = (success, label, dc = SAVE_DC, feature = 'Eyebite') => ({
    type: 'save_result',
    characterName: CASTER,
    rollType: 'save-eyebite',
    targetName: PLAYER,
    saveDc: dc,
    saveType: 'WIS',
    success,
    description: `${PLAYER} ${success ? 'succeeded on' : 'failed'} WIS save against ${feature} (${label}).`,
    timestamp: FROZEN_TS,
});

const conditionRow = (condLabel, feature = 'Eyebite') => ({
    type: 'condition',
    action: 'applied',
    characterName: PLAYER,
    condition: condLabel,
    reason: `${feature} spell`,
    note: `${PLAYER} gains the ${condLabel} condition from ${feature}.`,
    timestamp: FROZEN_TS,
});

const failPopup = (condLabel) => `${PLAYER} failed on WIS save against Eyebite. ${PLAYER} gains the ${condLabel} condition.`;
const auraFailPopup = (condLabel) => `${PLAYER} failed on WIS save against Eyebite. Immune to ${condLabel} (aura) — unaffected.`;
const successPopup = `${PLAYER} succeeded on WIS save against Eyebite. Unaffected.`;
const immunePopup = (condition) => `${PLAYER} is immune to ${condition} and automatically succeeds on WIS save against Eyebite. Unaffected.`;

// ── Flow helpers ──

async function selectAndConfirm(effectLabel) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${effectLabel}`) }));
    // Register-before-dispatch: wait for the target stage in the DOM, then confirm inside an
    // async act so resolveSave's awaits AND the pendingPrompts effect (listener registration)
    // are flushed before the caller dispatches a save-result.
    const confirm = await screen.findByTestId('stm-confirm');
    await act(async () => {
        fireEvent.click(confirm);
    });
}

async function dispatchSaveResult(detail) {
    await act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });
}

const FAIL_DETAIL = Object.freeze({ promptId: PROMPT_ID, success: false, roll: 5, total: 6 });
const PASS_DETAIL = Object.freeze({ promptId: PROMPT_ID, success: true, roll: 12, total: 13 });

// ── Setup / teardown ──

beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
});

// House rule: mockReset (not clearAllMocks/resetAllMocks) + re-arm; live cells wiped.
afterEach(() => {
    cleanup();
    cells.clear();
    rollback.lastAttack = null;
    rollback.results.length = 0;
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockImplementation((key, prop) => cells.get(`${key}|${prop}`) ?? null);
    runtime.setRuntimeValue.mockReset().mockImplementation((key, prop, value) => { cells.set(`${key}|${prop}`, value); return Promise.resolve(); });
    damageRollback.storeSpellLastAttack.mockReset().mockImplementation((campaign, attack) => { rollback.lastAttack = { campaign, attack }; });
    damageRollback.addTargetResult.mockReset().mockImplementation((campaign, result) => { rollback.results.push({ campaign, result }); });
    expirations.addExpiration.mockReset();
    diceRoller.rollD20.mockReset().mockReturnValue(15);
    automationService.playerIsImmuneToCondition.mockReset().mockReturnValue(false);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    savePromptService.sendSavePrompt.mockReset();
    savePromptService.sendSaveResult.mockReset();
    utils.guid.mockReset().mockReturnValue(PROMPT_ID);
    auraService.getAuraConditionImmunities.mockReset().mockResolvedValue(DEFAULT_AURA);
    auraService.auraCoversCondition.mockReset().mockReturnValue(false);
    auraService.logAuraConditionImmunity.mockReset();
});

describe('EyebiteEffectModal — player save prompt & resolution', () => {

    describe('prompt dispatch', () => {
        it('prompt dispatch: exact sendSavePrompt payload, cast preamble only, zero resolution writes', async () => {
            const player = makePlayer();
            const props = makeProps({ combatSummary: summaryOf(player) });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label);

            // The player rolls themselves: no d20, no auto result on this seam.
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
            expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();

            // Exactly one prompt, exact payload, pinned promptId minted exactly once.
            expect(utils.guid).toHaveBeenCalledTimes(1);
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([[CAMPAIGN, {
                promptId: PROMPT_ID, targetName: PLAYER, saveType: 'WIS', saveDc: SAVE_DC, sourceName: CASTER,
            }]]);

            // Cast preamble stores the attack once (live recorder holds it); nothing resolves yet.
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor()]]);
            expect(rollback.lastAttack).toEqual({ campaign: CAMPAIGN, attack: attackFor() });
            expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
            expect(rollback.results).toEqual([]);
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(cells.size).toBe(0);

            // CLA-019 gate rode the flow: immunities ARRAY into the gate, playerStats is the
            // summary creature BY IDENTITY (characters=[] → fallback), inert default aura.
            expect(auraService.getAuraConditionImmunities.mock.calls).toEqual([[{ targetName: PLAYER, characters: props.characters }]]);
            expect(automationService.playerIsImmuneToCondition).toHaveBeenCalledTimes(1);
            expect(automationService.playerIsImmuneToCondition.mock.calls[0][0]).toEqual({
                conditionKey: ASLEEP.condition,
                playerStats: player,
                getRuntimeValue,
                campaignName: CAMPAIGN,
                auraImmunities: DEFAULT_AURA.immunities,
            });
            expect(automationService.playerIsImmuneToCondition.mock.calls[0][0].playerStats).toBe(player);
            expect(auraService.logAuraConditionImmunity).not.toHaveBeenCalled();

            // Exactly two cast rows, byte-exact: ability_use + the pending save_result.
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
            ]);

            // Awaiting the player's answer: no popup, modal stays open, onClose untouched.
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            expect(props.onClose).not.toHaveBeenCalled();
        });

        it('immune player: gate short-circuits — NO prompt issued, exact immune rows, onClose once, listener never registered', async () => {
            automationService.playerIsImmuneToCondition.mockReturnValue(true);
            const props = makeProps();
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label);

            // The player-lane consequence: immunity beats the prompt entirely.
            expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
            expect(utils.guid).not.toHaveBeenCalled();
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
            expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();

            // Gate preamble (the shared gate byte-exact rows — pinned in this lane): one rollback
            // store, one 'immune' target result, zero store writes.
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor()]]);
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'immune', roll: 0, total: 0, conditions: [], appliedDamage: 0,
            }]]);
            expect(cells.size).toBe(0);

            // Gate consulted the aura channel but no aura covered → no aura log.
            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledTimes(1);
            expect(auraService.auraCoversCondition.mock.calls).toEqual([[DEFAULT_AURA, 'unconscious']]);
            expect(auraService.logAuraConditionImmunity).not.toHaveBeenCalled();

            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, {
                    type: 'save_result',
                    characterName: CASTER,
                    rollType: 'save-eyebite',
                    targetName: PLAYER,
                    saveDc: SAVE_DC,
                    saveType: 'WIS',
                    success: true,
                    description: `${PLAYER} is immune to unconscious and automatically succeeds on the save against Eyebite (Asleep).`,
                    // fixpass#728: the answered (auto-resolved) row stamps.
                    timestamp: FROZEN_TS,
                }],
            ]);

            expect(await screen.findByText(immunePopup('unconscious'))).toBeInTheDocument();
            expect(props.onClose).toHaveBeenCalledTimes(1);

            // pendingPrompts stayed empty → listener never registered: the pinned promptId is dead.
            await dispatchSaveResult(FAIL_DETAIL);
            expect(logService.addEntry.mock.calls).toHaveLength(2);
            expect(rollback.results).toHaveLength(1);
        });

        it('characters fixture: the gate receives the computedStats object and the characters array BY IDENTITY', async () => {
            const computedStats = Object.freeze({ wisdomSave: 1, wits: 'elf' });
            const characters = Object.freeze([Object.freeze({ name: PLAYER, computedStats })]);
            const props = makeProps({ characters });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm('Panicked');

            expect(auraService.getAuraConditionImmunities.mock.calls[0][0].characters).toBe(characters);
            expect(automationService.playerIsImmuneToCondition).toHaveBeenCalledTimes(1);
            expect(automationService.playerIsImmuneToCondition.mock.calls[0][0].playerStats).toBe(computedStats);

            // Not immune (default): the prompt still rides out exactly once, nothing resolves.
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
            expect(cells.size).toBe(0);
            expect(rollback.results).toEqual([]);
        });
    });

    describe('save-result resolution', () => {
        it('failed save: LIVE store append, exact rollback, four byte-exact rows, popup; Done closes exactly once', async () => {
            const props = makeProps();
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label);

            // Listener-alive proof: exact pinned promptId resolves on THIS lane.
            await dispatchSaveResult(FAIL_DETAIL);

            // LIVE store: exactly the cells this branch should have written — no more, no less.
            expect(Array.from(cells.keys()).sort()).toEqual([`${PLAYER}|activeConditions`, 'campaign|targetEffects']);
            expect(cells.get(`${PLAYER}|activeConditions`)).toEqual([ASLEEP.condition]);
            const entry = { target: PLAYER, effect: `eyebite_${ASLEEP.key}`, source: CASTER, condition: ASLEEP.condition, duration: 'concentration' };
            expect(cells.get('campaign|targetEffects')).toEqual([entry]);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([
                [PLAYER, 'activeConditions', [ASLEEP.condition], CAMPAIGN],
                ['campaign', 'targetEffects', [entry], CAMPAIGN],
            ]);
            expect(expirations.addExpiration).toHaveBeenCalledWith({
                attackerName: CASTER, targetName: PLAYER, effects: [{ type: ASLEEP.condition, condition: ASLEEP.condition }], campaignName: CAMPAIGN,
                rounds: 10, until: 'combat',
            });

            // Rollback: stored at cast AND at resolution (twice, identical attack) — one exact
            // failure target result on the LIVE recorder.
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor()], [CAMPAIGN, attackFor()]]);
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'failure', roll: FAIL_DETAIL.roll, total: FAIL_DETAIL.total, conditions: [ASLEEP.condition], appliedDamage: 0,
            }]]);
            expect(rollback.results).toHaveLength(1);
            expect(rollback.results[0].result.total).toBe(FAIL_DETAIL.total);

            // PromptId REUSED (guid minted once); no auto-roll machinery on this lane.
            expect(utils.guid).toHaveBeenCalledTimes(1);
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
            expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();

            // Suppression consulted but uncovered: default aura at cast AND resolution, no aura log.
            expect(auraService.getAuraConditionImmunities.mock.calls).toEqual([
                [{ targetName: PLAYER, characters: props.characters }],
                [{ targetName: PLAYER, characters: props.characters }],
            ]);
            expect(auraService.auraCoversCondition.mock.calls).toEqual([[DEFAULT_AURA, ASLEEP.condition]]);
            expect(auraService.logAuraConditionImmunity).not.toHaveBeenCalled();

            // Every row, byte-exact, in order, nothing extra.
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
                [CAMPAIGN, saveResultRow(false, ASLEEP.label)],
                [CAMPAIGN, conditionRow('Unconscious')],
            ]);

            // Popup is terminal: stays open until Done, then closes exactly once.
            expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();
            expect(props.onClose).not.toHaveBeenCalled();
            const done = await screen.findByRole('button', { name: 'Done' });
            fireEvent.click(done);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        it('passed save: nothing written anywhere, single success target-result, exact rows + popup', async () => {
            const props = makeProps();
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label);
            await dispatchSaveResult(PASS_DETAIL);

            // A passed save must not touch the LIVE store or the expiration service at all.
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(cells.size).toBe(0);
            expect(expirations.addExpiration).not.toHaveBeenCalled();

            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'success', roll: PASS_DETAIL.roll, total: PASS_DETAIL.total, conditions: [], appliedDamage: 0,
            }]]);
            expect(rollback.results).toHaveLength(1);

            // Resolution of a PASS never re-consults the aura channel (fail branch only).
            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledTimes(1);
            expect(auraService.auraCoversCondition).not.toHaveBeenCalled();

            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
                [CAMPAIGN, saveResultRow(true, ASLEEP.label)],
            ]);

            expect(await screen.findByText(successPopup)).toBeInTheDocument();
            expect(props.onClose).not.toHaveBeenCalled();
        });

        it('failed save with aura-covered condition (:59-82 suppression in resolveFailedPlayerSave): save fails, condition NEVER lands, suppression logged, popup says aura-immune', async () => {
            const aura = Object.freeze({
                immunities: Object.freeze(['unconscious']),
                immunitySources: Object.freeze({ unconscious: 'Paladin1' }),
            });
            auraService.getAuraConditionImmunities.mockResolvedValue(aura);
            auraService.auraCoversCondition.mockImplementation((auraImmunities, conditionKey) =>
                (auraImmunities?.immunities || []).includes(String(conditionKey).toLowerCase()));
            const props = makeProps();
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label); // gate stays open (immune=false) → prompt issued
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);

            await dispatchSaveResult(FAIL_DETAIL);

            // Suppression logged ONCE with the resolved aura BY IDENTITY.
            expect(auraService.logAuraConditionImmunity).toHaveBeenCalledTimes(1);
            expect(auraService.logAuraConditionImmunity.mock.calls[0][0]).toEqual({
                campaignName: CAMPAIGN, targetName: PLAYER, conditionKey: 'unconscious', auraImmunities: aura, sourceAbility: 'Eyebite',
            });
            expect(auraService.logAuraConditionImmunity.mock.calls[0][0].auraImmunities).toBe(aura);
            expect(auraService.auraCoversCondition.mock.calls).toEqual([[aura, 'unconscious']]);

            // The condition NEVER lands: no store cells, no expiration, no condition row.
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(cells.size).toBe(0);
            expect(expirations.addExpiration).not.toHaveBeenCalled();

            // The save STILL failed for rollback purposes — with EMPTY conditions.
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'failure', roll: 5, total: 6, conditions: [], appliedDamage: 0,
            }]]);

            // Exactly three rows: the condition row is suppressed.
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
                [CAMPAIGN, saveResultRow(false, ASLEEP.label)],
            ]);

            expect(await screen.findByText(auraFailPopup('Unconscious'))).toBeInTheDocument();

            // Prompt was still consumed at the tail (:469): re-dispatch is dead.
            await dispatchSaveResult(FAIL_DETAIL);
            expect(logService.addEntry.mock.calls).toHaveLength(3);
            expect(auraService.logAuraConditionImmunity).toHaveBeenCalledTimes(1);
            expect(props.onClose).not.toHaveBeenCalled();
        });

        it('failed save without roll/total: ?? 0 defaults land byte-exact on the rollback result', async () => {
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);
            await dispatchSaveResult({ promptId: PROMPT_ID, success: false });

            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'failure', roll: 0, total: 0, conditions: ['unconscious'], appliedDamage: 0,
            }]]);
            expect(rollback.results).toHaveLength(1);
            expect(cells.get(`${PLAYER}|activeConditions`)).toEqual(['unconscious']);
            expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();
        });

        it('aura lookup never settles: resolution parks at the guarded await and the claim HOLDS — a re-dispatch stays inert (no second concurrent resolution; fixpass#507 face 2)', async () => {
            // A never-settling lookup parks everything after the guarded await;
            // unlike the pre-fix strand, the claim ledger keeps any re-dispatch
            // from racing a SECOND concurrent resolution (the face-1 window).
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);
            auraService.getAuraConditionImmunities.mockImplementationOnce(() => new Promise(() => {}));
            await dispatchSaveResult(FAIL_DETAIL);

            // Parked at the guarded await: only the cast rows and the attempt's
            // preamble store survived. Nothing after the lookup ran (no timers
            // on this seam — the adjudication waits indefinitely).
            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledTimes(2);
            expect(cells.size).toBe(0);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
            expect(damageRollback.storeSpellLastAttack.mock.calls).toEqual([[CAMPAIGN, attackFor()], [CAMPAIGN, attackFor()]]);
            expect(auraService.auraCoversCondition).not.toHaveBeenCalled();
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
            ]);
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            expect(rollback.results).toEqual([]);

            // The claim HOLDS for the in-flight attempt: even with a healthy
            // lookup re-armed, the re-dispatch is inert — at most ONE in-flight
            // resolution per promptId.
            auraService.getAuraConditionImmunities.mockImplementation(() => Promise.resolve(DEFAULT_AURA));
            await dispatchSaveResult(FAIL_DETAIL);

            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledTimes(2);
            expect(cells.size).toBe(0);
            expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
            expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledTimes(2);
            expect(logService.addEntry.mock.calls).toHaveLength(2);
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            expect(rollback.results).toEqual([]);
        });

        it('aura lookup REJECTS in the fail arm: loud console.error, claim released, zero resolution writes — a healthy re-dispatch fully resolves (fixpass#507 face 2 regression)', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const auraError = new Error('aura service down');
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);
            // Armed AFTER the cast gate consumed its healthy lookup: the
            // rejection lands on the fail-arm resolution lookup.
            auraService.getAuraConditionImmunities.mockRejectedValueOnce(auraError);
            await dispatchSaveResult(FAIL_DETAIL);

            // Fails LOUD — the rejection no longer escapes the never-catching
            // handler unhandled at the fire-and-forget listener call-site.
            expect(errSpy).toHaveBeenCalledWith(
                '[EyebiteEffectModal] Aura immunity lookup failed — resolution aborted; the prompt stays pending for re-dispatch:',
                auraError,
            );

            // Zero resolution writes: the abort lands before any further write,
            // and the refused attempt recorded nothing to roll back.
            expect(cells.size).toBe(0);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
            expect(rollback.results).toEqual([]);
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
            ]);
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledTimes(2); // cast + the refused attempt

            // Claim released (#488R reject law — retryable, never wedged): a
            // healthy re-dispatch fully resolves.
            await dispatchSaveResult(FAIL_DETAIL);

            expect(cells.get(`${PLAYER}|activeConditions`)).toEqual(['unconscious']);
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, {
                targetName: PLAYER, saveResult: 'failure', roll: 5, total: 6, conditions: ['unconscious'], appliedDamage: 0,
            }]]);
            expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledTimes(3);
            expect(auraService.getAuraConditionImmunities).toHaveBeenCalledTimes(3);
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
                [CAMPAIGN, saveResultRow(false, ASLEEP.label)],
                [CAMPAIGN, conditionRow('Unconscious')],
            ]);
            expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();
            expect(rollback.results).toHaveLength(1);
        });
    });

    describe('listener lifecycle, garbage input and double-fire', () => {
        it('garbage dispatch (null / no promptId / unknown promptId) is inert and does NOT consume the pending prompt', async () => {
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);
            const rowsBefore = logService.addEntry.mock.calls.slice();

            await dispatchSaveResult(null);
            await dispatchSaveResult({ success: false, roll: 1, total: 1 });
            await dispatchSaveResult({ promptId: 'nonexistent-guid', success: false, roll: 1, total: 1 });

            expect(logService.addEntry.mock.calls).toEqual(rowsBefore);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
            expect(cells.size).toBe(0);
            expect(damageRollback.addTargetResult.mock.calls).toEqual([]);
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

            // The slot is still open: the pinned promptId resolves normally afterwards.
            await dispatchSaveResult(FAIL_DETAIL);
            expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();
            expect(cells.get(`${PLAYER}|activeConditions`)).toEqual(['unconscious']);
        });

        it('two matching save-results in ONE flush resolve ONCE (fixpass#507 face 1): the claim guard kills the duplicate before any await — single rows, single target-result, single targetEffects entry; post-flush dispatch is dead', async () => {
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);

            await act(async () => {
                window.dispatchEvent(new CustomEvent('save-result', { detail: FAIL_DETAIL }));
                window.dispatchEvent(new CustomEvent('save-result', { detail: FAIL_DETAIL }));
            });

            // Resolved EXACTLY once: one activeConditions append, ONE targetEffects
            // entry (the old duplicate stacked an exact second entry), one
            // resolution preamble store.
            expect(cells.get(`${PLAYER}|activeConditions`)).toEqual(['unconscious']);
            const entry = { target: PLAYER, effect: 'eyebite_asleep', source: CASTER, condition: 'unconscious', duration: 'concentration' };
            expect(cells.get('campaign|targetEffects')).toEqual([entry]);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([
                [PLAYER, 'activeConditions', ['unconscious'], CAMPAIGN],
                ['campaign', 'targetEffects', [entry], CAMPAIGN],
            ]);

            // One target result, one resolution row pair, two rollback stores total
            // (cast + the single resolution), one prompt.
            const failResult = { targetName: PLAYER, saveResult: 'failure', roll: 5, total: 6, conditions: ['unconscious'], appliedDamage: 0 };
            expect(damageRollback.addTargetResult.mock.calls).toEqual([[CAMPAIGN, failResult]]);
            expect(rollback.results).toHaveLength(1);
            expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledTimes(2);
            expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
            expect(utils.guid).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious')],
                [CAMPAIGN, pendingRow(ASLEEP.label)],
                [CAMPAIGN, saveResultRow(false, ASLEEP.label)],
                [CAMPAIGN, conditionRow('Unconscious')],
            ]);
            expect(await screen.findByText(failPopup('Unconscious'))).toBeInTheDocument();

            // Tail ran: pendingPrompts emptied → listener unregistered → further dispatch is dead.
            const rowsAfter = logService.addEntry.mock.calls.slice();
            await dispatchSaveResult(FAIL_DETAIL);
            await dispatchSaveResult(PASS_DETAIL);
            expect(logService.addEntry.mock.calls).toEqual(rowsAfter);
            expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
        });

        it('listener dies after resolve and after unmount: late matching dispatches resolve nothing', async () => {
            render(<EyebiteEffectModal {...makeProps()} />);
            await selectAndConfirm(ASLEEP.label);
            await dispatchSaveResult(PASS_DETAIL);
            await screen.findByText(successPopup);

            const rowsAfter = logService.addEntry.mock.calls.slice();

            // Pending queue empty → effect cleanup unregistered the listener.
            await dispatchSaveResult(FAIL_DETAIL);
            expect(logService.addEntry.mock.calls).toEqual(rowsAfter);
            expect(rollback.results).toHaveLength(1);
            expect(cells.size).toBe(0);
            expect(screen.getByText(successPopup)).toBeInTheDocument();

            // Unmount: even a fresh pending-shaped dispatch resolves nothing.
            cleanup();
            await dispatchSaveResult({ promptId: PROMPT_ID, success: false, roll: 1, total: 1 });
            expect(logService.addEntry.mock.calls).toEqual(rowsAfter);
            expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
            expect(runtime.setRuntimeValue.mock.calls).toEqual([]);
        });
    });

    describe('popup interactions', () => {
        it('custom featureName: prompt payload carries no featureName; EVERY row interpolates it (fixpass#728 — the hard-coded literal face is fixed)', async () => {
            const props = makeProps({ featureName: 'Dread Glare' });
            render(<EyebiteEffectModal {...props} />);
            await selectAndConfirm(ASLEEP.label);
            await dispatchSaveResult(FAIL_DETAIL);

            // The save-prompt protocol has no featureName field at all — the
            // prompt identifies the save by type/DC/source.
            expect(savePromptService.sendSavePrompt.mock.calls).toEqual([[CAMPAIGN, {
                promptId: PROMPT_ID, targetName: PLAYER, saveType: 'WIS', saveDc: SAVE_DC, sourceName: CASTER,
            }]]);

            // abilityName AND every description ride featureName (the former
            // hard-coded-'Eyebite' FLAG face, flipped).
            expect(logService.addEntry.mock.calls).toEqual([
                [CAMPAIGN, abilityUseRow(ASLEEP.label, 'Unconscious', SAVE_DC, 'Dread Glare')],
                [CAMPAIGN, pendingRow(ASLEEP.label, SAVE_DC, 'Dread Glare')],
                [CAMPAIGN, saveResultRow(false, ASLEEP.label, SAVE_DC, 'Dread Glare')],
                [CAMPAIGN, conditionRow('Unconscious', 'Dread Glare')],
            ]);

            expect(await screen.findByText(`${PLAYER} failed on WIS save against Dread Glare. ${PLAYER} gains the Unconscious condition.`)).toBeInTheDocument();
        });
    });
});
